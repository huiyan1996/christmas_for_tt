/**
 * POST /api/upload   body: the raw image bytes (Content-Type: image/jpeg | png | webp)
 *  → 201 { url, sig, key, src }
 *
 * Closed to the public after the letter deadline; an admin token (Bearer) bypasses that and the rate limit.
 *
 * The browser compresses the photo first (≤ ~1 MB). This function checks the bytes really are
 * an image, rate-limits per IP, forwards it to picui.cn and signs the returned URL so
 * create-wish can trust it later.
 */
import { createHash } from 'node:crypto';
import { getCollection } from '../lib/db.js';
import { json, preflight } from '../lib/http.js';
import { isSubmitOpen } from '../lib/deadline.js';
import { verifyToken, bearer } from '../lib/auth.js';
import { MAX_PHOTO_BYTES, sniffImage, uploadToPicui, signPhotoUrl, photoProxyPath } from '../lib/photo.js';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 10; // uploads per IP per window

function ipHash(event) {
  const h = event.headers || {};
  const ip = h['x-nf-client-connection-ip'] || (h['x-forwarded-for'] || '').split(',')[0].trim() || h['client-ip'] || 'unknown';
  return createHash('sha256').update(`${process.env.IP_HASH_SALT || 'wish-tree'}:upload:${ip}`).digest('hex').slice(0, 32);
}

export const handler = async (event, context) => {
  if (context) context.callbackWaitsForEmptyEventLoop = false;
  if (event.httpMethod === 'OPTIONS') return preflight();
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  // admins (Bearer token) may still upload after the deadline and skip the per-IP limit
  const isAdmin = verifyToken(bearer(event));
  if (!isAdmin && !isSubmitOpen()) return json(403, { error: 'closed' });

  const buf = Buffer.from(event.body || '', event.isBase64Encoded ? 'base64' : 'binary');
  if (!buf.length) return json(400, { error: 'empty' });
  if (buf.length > MAX_PHOTO_BYTES) return json(413, { error: 'payload_too_large' });
  const kind = sniffImage(buf);
  if (!kind) return json(415, { error: 'unsupported_type' });

  try {
    const uploads = await getCollection('uploads');
    uploads.createIndex({ createdAt: 1 }, { expireAfterSeconds: 24 * 3600 }).catch(() => {});
    const who = ipHash(event);
    const recent = await uploads.countDocuments({ ipHash: who, createdAt: { $gte: new Date(Date.now() - RATE_WINDOW_MS) } });
    if (!isAdmin && recent >= RATE_MAX) return json(429, { error: 'rate_limited' });

    const { url, key } = await uploadToPicui(buf, kind);
    await uploads.insertOne({ ipHash: who, key, createdAt: new Date() });
    return json(201, { url, key, sig: signPhotoUrl(url), src: photoProxyPath(url) });
  } catch (err) {
    console.error('[upload]', err);
    if (err.status === 429) return json(429, { error: 'rate_limited' });
    return json(502, { error: 'upload_failed' });
  }
};
