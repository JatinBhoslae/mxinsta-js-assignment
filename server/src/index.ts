import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { errorHandler } from './middleware/error.js';
import { RealtimeServer } from './realtime/RealtimeServer.js';
import { startScheduledPostsCron } from './jobs/scheduledPosts.js';
import { startScheduledLiveCron } from './jobs/scheduledLive.js';
import { startPresenceCleanupCron } from './jobs/presenceCleanup.js';
import { startLinkHistoryCron } from './jobs/linkHistory.js';
import { startDemoTopup } from './seed/topup.js';

import authRoutes from './routes/auth.js';
import dataRoutes from './routes/data.js';
import rpcRoutes from './routes/rpc.js';
import adminRoutes from './routes/admin.js';
import storageRoutes from './routes/storage.js';
import featureRoutes from './routes/features.js';
import paymentsRoutes from './routes/payments.js';
import marketplaceRoutes from './routes/marketplace.js';
import analyticsRoutes from './routes/analytics.js';
import agoraRoutes from './routes/agora.js';

const app = express();
const server = http.createServer(app);

// --- Middleware ---
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Capacitor WebView loads from file:// and sends Origin: null.
      // Browsers require a specific Access-Control-Allow-Origin (not '*') when
      // credentials are enabled, so we echo back the request origin.
      return callback(null, origin);
    },
    credentials: true,
  }),
);
app.use(
  express.json({
    limit: '50mb',
    // /payments/webhook needs the UNTOUCHED bytes for provider signature
    // verification (HMAC over `${timestamp}.${rawBody}`). express.json()
    // re-parses the stream here and stashes the raw buffer on req.rawBody.
    verify: (req: any, _res, buf) => {
      if (req.originalUrl?.startsWith('/payments/webhook')) req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());

// --- Request logging ---
app.use((req, _res, next) => {
  if (req.path !== '/health' && !req.path.startsWith('/admin/publish')) {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  }
  next();
});

// --- Health check ---
app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

// --- Deep-link shadow fixes -----------------------------------------------
// nginx proxies ^/(auth|data|rpc|admin|health)(/|$) to this server, which
// shadowed the SPA's client-only routes: GET /auth (and /auth/verify-email,
// /auth/reset-password deep links) hit Express with no matching route and
// returned "Cannot GET /auth". The SPA registers these paths client-side, so
// GET requests redirect to / where React Router takes over. API verbs (POST
// /auth/signin etc.) still fall through to authRoutes below. Mounted with
// app.use so req.path is relative to the mount ('/', '/verify-email', ...).
const CLIENT_ONLY_AUTH_PATHS = new Set([
  '/',
  '/auth',
  '/verify',
  '/verify-email',
  '/reset-password',
  '/forgot-password',
  '/callback',
]);
app.use('/auth', (req, res, next) => {
  if (req.method === 'GET' && CLIENT_ONLY_AUTH_PATHS.has(req.path)) return res.redirect(302, '/');
  next();
});

// --- APK download ---
app.get('/download/android', (_req, res) => {
  const apkPath = path.join(__dirname, '..', '..', 'public', 'mxinsta-android.apk');
  if (!fs.existsSync(apkPath)) {
    res.status(404).json({ error: 'APK not found' });
    return;
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="mxinsta-android.apk"');
  res.sendFile(apkPath);
});

// --- Routes ---
app.use('/auth', authRoutes);
app.use('/data', dataRoutes);
app.use('/rpc', rpcRoutes);
app.use('/admin', adminRoutes);
app.use('/storage', storageRoutes);
app.use('/payments', paymentsRoutes);
app.use('/marketplace', marketplaceRoutes);
app.use('/events', analyticsRoutes);
app.use('/agora', agoraRoutes);
app.use('/', featureRoutes);

// --- Error handler (must be last) ---
app.use(errorHandler);

// --- Realtime WebSocket server ---
new RealtimeServer(server);

// --- Cron jobs ---
if (config.nodeEnv === 'production') {
  startScheduledPostsCron();
  startScheduledLiveCron();
  startPresenceCleanupCron();
  startLinkHistoryCron();
}

// --- Demo data top-up (self-heals stories/messages/hashtags in demo mode) ---
startDemoTopup();

server.listen(config.port, () => {
  console.log(`[mxinsta] server listening on :${config.port} (${config.nodeEnv})`);
});

export { app, server };
