import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { verifyToken } from '../utils/jwt.js';
import { pool } from '../db.js';

/**
 * WebSocket realtime server that replaces MXInsta Realtime.
 *
 * Channel naming matches the frontend's api.channel() calls:
 *  - presence:global              → presence + typing broadcast
 *  - live-signal-{liveId}         → WebRTC signaling broadcast
 *  - live-presence-{liveId}       → presence (viewer count)
 *  - postgres_changes equivalents are handled via NOTIFY/LISTEN on the DB side
 *    and forwarded to subscribed sockets (likes-*, comments-*, messages-*,
 *    notifications-changes, conversations-updates, live-chat-*, live-bans-*).
 */

interface ClientMeta {
  ws: WebSocket;
  userId: string | null;
  channels: Set<string>;
  presenceKeys: Map<string, { key: string; data: any }>;
}

export class RealtimeServer {
  private wss: WebSocketServer;
  private clients = new Map<WebSocket, ClientMeta>();
  // channel -> set of sockets
  private channelSubs = new Map<string, Set<WebSocket>>();
  // presence: channel -> key -> data
  private presenceState = new Map<string, Map<string, { data: any; socket: WebSocket }>>();

  constructor(server: Server) {
    this.wss = new WebSocketServer({ server, path: '/realtime' });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
    this.setupPostgresListener();
  }

  private handleConnection(ws: WebSocket, req: any) {
    const meta: ClientMeta = { ws, userId: null, channels: new Set(), presenceKeys: new Map() };
    this.clients.set(ws, meta);

    // Auth from query token or sec-websocket-protocol
    const url = new URL(req.url || '', 'http://localhost');
    const token = url.searchParams.get('token');
    if (token) {
      try {
        const payload = verifyToken(token);
        meta.userId = payload.sub;
      } catch {
        // unauthenticated — allowed for public channels
      }
    }

    ws.on('message', (raw) => this.handleMessage(ws, raw.toString()));
    ws.on('close', () => this.handleDisconnect(ws));
    ws.on('error', () => this.handleDisconnect(ws));
  }

  private handleMessage(ws: WebSocket, raw: string) {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const meta = this.clients.get(ws);
    if (!meta) return;

    const { type, channel, event, payload } = msg;

    if (type === 'subscribe') {
      this.subscribe(ws, channel);
    } else if (type === 'unsubscribe') {
      this.unsubscribe(ws, channel);
    } else if (type === 'broadcast') {
      // Send to all other subscribers of the channel
      this.broadcast(channel, event, payload, ws);
    } else if (type === 'presence') {
      const action = msg.action; // 'track' | 'untrack' | 'sync'
      if (action === 'track') {
        this.presenceTrack(ws, channel, payload);
      } else if (action === 'untrack') {
        this.presenceUntrack(ws, channel);
      }
      // 'sync' is automatic — we push state on track/untrack
    }
  }

  private handleDisconnect(ws: WebSocket) {
    const meta = this.clients.get(ws);
    if (!meta) return;
    // Remove from all channels
    for (const ch of meta.channels) {
      this.channelSubs.get(ch)?.delete(ws);
      this.presenceUntrack(ws, ch);
    }
    this.clients.delete(ws);
  }

  private subscribe(ws: WebSocket, channel: string) {
    const meta = this.clients.get(ws);
    if (!meta) return;
    meta.channels.add(channel);
    if (!this.channelSubs.has(channel)) this.channelSubs.set(channel, new Set());
    this.channelSubs.get(channel)!.add(ws);
  }

  private unsubscribe(ws: WebSocket, channel: string) {
    const meta = this.clients.get(ws);
    if (!meta) return;
    meta.channels.delete(channel);
    this.channelSubs.get(channel)?.delete(ws);
    this.presenceUntrack(ws, channel);
  }

  private broadcast(channel: string, event: string, payload: any, excludeWs?: WebSocket) {
    const subs = this.channelSubs.get(channel);
    if (!subs) return;
    const msg = JSON.stringify({ type: 'broadcast', channel, event, payload });
    for (const ws of subs) {
      if (ws === excludeWs) continue;
      if (ws.readyState === WebSocket.OPEN) ws.send(msg);
    }
  }

  private presenceTrack(ws: WebSocket, channel: string, payload: any) {
    const meta = this.clients.get(ws);
    if (!meta) return;
    const key = payload?.key || meta.userId || `anon-${Math.random().toString(36).slice(2)}`;
    if (!this.presenceState.has(channel)) this.presenceState.set(channel, new Map());
    this.presenceState.get(channel)!.set(key, { data: payload, socket: ws });
    meta.presenceKeys.set(channel, { key, data: payload });
    this.sendPresenceSync(channel);
  }

  private presenceUntrack(ws: WebSocket, channel: string) {
    const meta = this.clients.get(ws);
    if (!meta) return;
    const tracked = meta.presenceKeys.get(channel);
    if (tracked) {
      this.presenceState.get(channel)?.delete(tracked.key);
      meta.presenceKeys.delete(channel);
      this.sendPresenceSync(channel);
    }
  }

  private sendPresenceSync(channel: string) {
    const state = this.presenceState.get(channel);
    if (!state) return;
    const subs = this.channelSubs.get(channel);
    if (!subs) return;
    const presence: Record<string, any[]> = {};
    for (const [key, val] of state) {
      presence[key] = [val.data];
    }
    const msg = JSON.stringify({ type: 'presence', channel, event: 'sync', payload: presence });
    for (const ws of subs) {
      if (ws.readyState === WebSocket.OPEN) ws.send(msg);
    }
  }

  /**
   * Push a postgres_changes-style event to all subscribers of a channel.
   * Called from the LISTEN handler when a DB NOTIFY fires.
   */
  pushDbChange(channel: string, event: string, row: any) {
    const subs = this.channelSubs.get(channel);
    if (!subs) return;
    const msg = JSON.stringify({ type: 'postgres_changes', channel, event, payload: { new: row } });
    for (const ws of subs) {
      if (ws.readyState === WebSocket.OPEN) ws.send(msg);
    }
  }

  /**
   * Set up LISTEN on postgres NOTIFY channels.
   * The app emits NOTIFY on inserts (likes, comments, messages, notifications, live chat, live bans)
   * and we forward to the corresponding WS channel subscribers.
   */
  private async setupPostgresListener() {
    // We listen on a single channel and route by payload type.
    // Payload format: { "channel": "messages-<id>", "event": "INSERT", "row": {...} }
    try {
      const client = await pool.connect();
      client.on('notification', (msg) => {
        try {
          const payload = JSON.parse(msg.payload || '{}');
          this.pushDbChange(payload.channel, payload.event, payload.row);
        } catch {
          // ignore malformed
        }
      });
      client.on('error', (err) => console.error('[realtime] listener error', err.message));
      await client.query('LISTEN mxinsta_changes');
      // Don't release — keep the listener client alive
    } catch (err: any) {
      console.error('[realtime] failed to setup postgres listener:', err.message);
    }
  }
}
