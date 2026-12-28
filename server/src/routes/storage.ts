import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { config } from '../config.js';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { uploadFile, publicUrl, signedUrl, verifySignedUrl, diskPath, deleteFile } from '../utils/storage.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB for video replays
});

/**
 * POST /storage/v1/object/sign/:bucket/*
 * Replaces api.storage.from(bucket).createSignedUrl(path, expiresIn).
 * Body: { expiresIn } (seconds, default 3600)
 *
 * Registered BEFORE the generic upload route. Express matches
 * `/v1/object/:bucket/*` first, so a later `/sign/` route would be treated
 * as an upload into a bucket named "sign" and fail with "No file uploaded".
 */
router.post(
  '/v1/object/sign/:bucket/*',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const bucket = req.params.bucket as string;
    const key = (req.params as any)[0] as string;
    const expiresIn = parseInt(req.body?.expiresIn ?? '3600', 10);
    const url = signedUrl(bucket, key, expiresIn);
    res.json({ signedUrl: url });
  }),
);

/**
 * GET /storage/v1/object/sign/:bucket/*?token=...&expires=...
 * Serves a signed file after verifying the HMAC token.
 */
router.get('/v1/object/sign/:bucket/*', (req, res, next) => {
  const bucket = req.params.bucket as string;
  const key = (req.params as any)[0] as string;
  const token = (req.query.token as string) || '';
  const expires = parseInt((req.query.expires as string) || '0', 10);
  if (!verifySignedUrl(bucket, key, token, expires)) {
    return res.status(403).json({ error: 'Invalid or expired signed URL' });
  }
  const fp = diskPath(bucket, key);
  const ctypeFile = fp + '.ctype';
  try {
    if (fs.existsSync(ctypeFile)) {
      res.setHeader('Content-Type', fs.readFileSync(ctypeFile, 'utf8').trim());
    }
  } catch {}
  res.sendFile(path.resolve(fp), (err) => {
    if (err) next(err);
  });
});

/**
 * POST /storage/v1/object/:bucket/*
 * Replaces api.storage.from(bucket).upload(path, file).
 * Multipart form field: "file"
 */
router.post(
  '/v1/object/:bucket/*',
  requireAuth,
  upload.single('file'),
  asyncHandler(async (req: AuthedRequest, res) => {
    const bucket = req.params.bucket as string;
    const key = (req.params as any)[0] as string; // wildcard
    if (!req.file) throw new ApiError(400, 'No file uploaded');
    await uploadFile(bucket, key, req.file.buffer, req.file.mimetype);
    const url = publicUrl(bucket, key);
    res.json({ Key: `${bucket}/${key}`, path: { ...{ publicUrl: url } } });
  }),
);

/**
 * DELETE /storage/v1/object/:bucket  OR  /storage/v1/object/:bucket/*
 * Replaces api.storage.from(bucket).remove([path]).
 * Body: { prefixes: string[] } — list of keys within the bucket to delete.
 * Also supports deleting a single key via the wildcard path (ignores body).
 */
router.delete(
  ['/v1/object/:bucket', '/v1/object/:bucket/*'],
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const bucket = req.params.bucket as string;
    const wildcardKey = (req.params as any)[0] as string | undefined;
    const prefixes: string[] = Array.isArray(req.body?.prefixes)
      ? req.body.prefixes
      : wildcardKey
        ? [wildcardKey]
        : [];
    if (prefixes.length === 0) throw new ApiError(400, 'No paths provided');
    const removed: string[] = [];
    for (const key of prefixes) {
      // prevent path traversal outside the bucket dir
      const safe = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
      await deleteFile(bucket, safe);
      removed.push(key);
    }
    res.json({ data: removed, error: null });
  }),
);

/**
 * GET /storage/v1/object/public/:bucket/*
 * Replaces api.storage.from(bucket).getPublicUrl(path) — serves the file.
 */
router.get('/v1/object/public/:bucket/*', (req, res, next) => {
  const bucket = req.params.bucket as string;
  const key = (req.params as any)[0] as string;
  const fp = diskPath(bucket, key);
  // Serve with content type from sidecar if present
  const ctypeFile = fp + '.ctype';
  try {
    if (fs.existsSync(ctypeFile)) {
      res.setHeader('Content-Type', fs.readFileSync(ctypeFile, 'utf8').trim());
    }
  } catch {}
  res.sendFile(path.resolve(fp), (err) => {
    if (err) next(err);
  });
});

/**
 * GET /storage/:bucket/*
 * Legacy public path — `https://host/storage/avatars/user/x.png`.
 *
 * Older rows in `profiles.avatar_url` (and other media columns) were written
 * with this shape, before `publicUrl()` started emitting the
 * `/storage/v1/object/public/` prefix. Without this route those stored URLs
 * 404 forever, so every avatar saved before the change renders as a broken
 * image. Serving them here keeps existing data valid without a data migration.
 */
router.get('/:bucket/*', (req, res, next) => {
  const bucket = req.params.bucket as string;
  const key = (req.params as any)[0] as string;
  if (!bucket || !key || bucket.includes('/')) return next();
  const fp = diskPath(bucket, key);
  const ctypeFile = fp + '.ctype';
  try {
    if (fs.existsSync(ctypeFile)) {
      res.setHeader('Content-Type', fs.readFileSync(ctypeFile, 'utf8').trim());
    }
  } catch {}
  res.sendFile(path.resolve(fp), (err) => {
    if (err) next(err);
  });
});

export default router;
