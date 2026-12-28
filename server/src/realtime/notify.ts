import { pool } from '../db.js';

/**
 * Emit a NOTIFY event so the RealtimeServer's LISTEN handler forwards it
 * to subscribed WebSocket clients. This replaces MXInsta's postgres_changes.
 *
 * @param channel - the WS channel name (e.g. "messages-<conversationId>")
 * @param event   - "INSERT" | "UPDATE" | "DELETE" | "*"
 * @param row     - the row payload (new row for INSERT/UPDATE, old row for DELETE)
 */
export async function notifyChange(channel: string, event: string, row: any): Promise<void> {
  const payload = JSON.stringify({ channel, event, row });
  // pg_notify has a 8000 byte payload limit; truncate if needed
  const safe = payload.length > 7900 ? JSON.stringify({ channel, event, row: { id: row?.id, truncated: true } }) : payload;
  await pool.query(`SELECT pg_notify('mxinsta_changes', $1)`, [safe]);
}
