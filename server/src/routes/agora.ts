import { Router } from 'express';
import AgoraToken from 'agora-token';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { withUser } from '../db.js';

const { RtcTokenBuilder, RtcRole } = AgoraToken;
const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.post('/token', requireAuth, async (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { liveId, type = 'stream' } = req.body ?? {};
  if (typeof liveId !== 'string' || !uuid.test(liveId) || !['stream', 'room'].includes(type)) {
    return res.status(400).json({ error: 'A valid liveId and stream/room type are required' });
  }
  const appId = process.env.AGORA_APP_ID?.trim();
  const certificate = process.env.AGORA_APP_CERTIFICATE?.trim();
  if (!appId || !certificate || !/^[a-f0-9]{32}$/i.test(appId) || !/^[a-f0-9]{32}$/i.test(certificate)) {
    return res.status(503).json({ error: 'Configure valid Agora credentials on the server' });
  }
  try {
    const uid = req.user!.id;
    const live = await withUser(uid, async (client) => {
      const { rows } = await client.query<{ host_id: string; status: string }>(
        type === 'room'
          ? 'SELECT host_id, status FROM public.live_rooms WHERE id = $1'
          : 'SELECT creator_id AS host_id, status FROM public.live_streams WHERE id = $1',
        [liveId],
      );
      return rows[0];
    });
    if (!live) return res.status(404).json({ error: 'Live not found' });
    if (live.status !== 'live') return res.status(409).json({ error: 'This live has ended or has not started' });
    const isHost = live.host_id === uid;
    const channel = `${type}-${liveId.toLowerCase()}`;
    const expiresIn = 3600;
    const token = RtcTokenBuilder.buildTokenWithUserAccount(
      appId, certificate, channel, uid,
      isHost ? RtcRole.PUBLISHER : RtcRole.SUBSCRIBER,
      expiresIn, expiresIn,
    );
    if (!token) throw new Error('Empty Agora token');
    return res.json({ appId, channel, uid, token, role: isHost ? 'host' : 'audience', expiresIn });
  } catch (error) {
    console.error('[agora] Token generation failed:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ error: 'Could not generate live streaming token' });
  }
});

export default router;
