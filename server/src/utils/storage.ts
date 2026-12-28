import crypto from 'crypto';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { config } from '../config.js';

/**
 * Disk-based object storage that mimics MXInsta Storage.
 * Buckets are subdirectories under UPLOAD_DIR.
 * Files are served publicly via /storage/v1/object/public/:bucket/:path
 * Signed URLs use HMAC-SHA256 for time-limited access.
 */

const PUBLIC_PREFIX = '/storage/v1/object/public/';
const SIGNED_PREFIX = '/storage/v1/object/sign/';

export async function ensureBucket(bucket: string): Promise<void> {
  const dir = path.join(config.storage.uploadDir, bucket);
  if (!existsSync(dir)) await fs.mkdir(dir, { recursive: true });
}

/** Save a Buffer to a bucket/path. Returns the public path (bucket/key). */
export async function uploadFile(bucket: string, key: string, data: Buffer, contentType?: string): Promise<string> {
  await ensureBucket(bucket);
  const fullPath = path.join(config.storage.uploadDir, bucket, key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, data);
  // contentType stored as sidecar for serving
  if (contentType) {
    await fs.writeFile(fullPath + '.ctype', contentType);
  }
  return `${bucket}/${key}`;
}

/** Get the absolute disk path for a bucket/key. */
export function diskPath(bucket: string, key: string): string {
  return path.join(config.storage.uploadDir, bucket, key);
}

/** Public URL: https://host/storage/v1/object/public/:bucket/:key */
export function publicUrl(bucket: string, key: string): string {
  return `${config.storage.baseUrl}${PUBLIC_PREFIX}${bucket}/${key}`;
}

/** Signed URL: https://host/storage/v1/object/sign/:bucket/:key?token=...&expires=... */
export function signedUrl(bucket: string, key: string, expiresInSec = 3600): string {
  const expires = Math.floor(Date.now() / 1000) + expiresInSec;
  const stringToSign = `${bucket}/${key}:${expires}`;
  const token = crypto.createHmac('sha256', config.storage.signedUrlSecret).update(stringToSign).digest('hex');
  return `${config.storage.baseUrl}${SIGNED_PREFIX}${bucket}/${key}?token=${token}&expires=${expires}`;
}

/** Verify a signed URL token. Returns true if valid and not expired. */
export function verifySignedUrl(bucket: string, key: string, token: string, expires: number): boolean {
  if (!token || !Number.isFinite(expires)) return false;
  if (expires < Math.floor(Date.now() / 1000)) return false;
  const stringToSign = `${bucket}/${key}:${expires}`;
  const expected = crypto.createHmac('sha256', config.storage.signedUrlSecret).update(stringToSign).digest('hex');
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  // timingSafeEqual throws RangeError when lengths differ, so compare lengths first.
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Given a full URL (public or signed), extract the bucket + key.
 * Returns null if the URL doesn't match our storage pattern.
 */
export function parseStorageUrl(url: string | null | undefined): { bucket: string; key: string } | null {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return null;
  try {
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);
    if (p.includes(PUBLIC_PREFIX)) {
      const rest = p.split(PUBLIC_PREFIX)[1];
      const slashIdx = rest.indexOf('/');
      return { bucket: rest.slice(0, slashIdx), key: rest.slice(slashIdx + 1) };
    }
    if (p.includes(SIGNED_PREFIX)) {
      const rest = p.split(SIGNED_PREFIX)[1];
      const slashIdx = rest.indexOf('/');
      return { bucket: rest.slice(0, slashIdx), key: rest.slice(slashIdx + 1) };
    }
  } catch {
    // Not a parseable URL. Only treat it as a bucket/key pair if it starts
    // with '/'. A bare storage key (e.g. `<userId>/<file>.webm`) must NOT be
    // split on the first slash — that would treat the userId as the bucket
    // and every replay would be signed against a non-existent bucket.
    // Returning null lets toSignedUrl sign it under the caller's bucket.
    if (url.startsWith('/')) {
      const slashIdx = url.indexOf('/', 1);
      if (slashIdx > 0) {
        return { bucket: url.slice(1, slashIdx), key: url.slice(slashIdx + 1) };
      }
    }
  }
  return null;
}

/** Delete a file (and its .ctype sidecar) from a bucket/key. Returns true if a file was removed. */
export async function deleteFile(bucket: string, key: string): Promise<boolean> {
  const fp = diskPath(bucket, key);
  let removed = false;
  try {
    await fs.unlink(fp);
    removed = true;
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e; // ignore missing file
  }
  // best-effort cleanup of content-type sidecar
  try {
    await fs.unlink(fp + '.ctype');
  } catch {}
  return removed;
}

/**
 * Convert a stored value to a signed URL.
 *
 * Accepts either a full storage URL (public/signed, ours) or a bare object KEY.
 * Bare keys matter because `uploadLiveReplay` stores the raw key
 * (`<userId>/<liveId>.webm`) in `live_streams.replay_url`, not a URL. Without
 * this branch such a key falls through to `parseStorageUrl`'s lenient
 * `url.includes('/')` fallback, which splits on the FIRST slash and mangles the
 * bucket/key — producing a signed URL for bucket `<userId>` and key
 * `<liveId>.webm`, so every replay 403s/404s. Keys are matched against the
 * caller's bucket, which is passed explicitly by the signed-column config.
 */
export function toSignedUrl(
  url: string | null | undefined,
  expiresInSec = 3600,
  bucket?: string,
): string | null {
  if (!url) return url ?? null;
  const parsed = parseStorageUrl(url);
  if (!parsed) {
    if (!bucket) return url;
    // Bare key: sign it under the expected bucket. Already-signed values are
    // returned untouched so repeated reads don't double-wrap.
    if (url.startsWith(SIGNED_PREFIX) || url.startsWith(PUBLIC_PREFIX)) return url;
    return signedUrl(bucket, url.replace(/^\/+/, ''), expiresInSec);
  }
  return signedUrl(parsed.bucket, parsed.key, expiresInSec);
}
