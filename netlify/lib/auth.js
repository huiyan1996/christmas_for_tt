/**
 * Admin authentication — stateless signed tokens, no sessions to store.
 *
 *  - The password lives only in the ADMIN_PASSWORD environment variable.
 *  - On a correct password the server returns  base64url(payload).base64url(HMAC-SHA256)
 *    valid for TOKEN_TTL_MS. The signing key is ADMIN_SECRET, or derived from the password,
 *    so changing the password logs every admin session out.
 *  - Comparisons are constant-time; failed logins are throttled per IP (see admin.js).
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 h

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function adminConfigured() {
  return typeof process.env.ADMIN_PASSWORD === 'string' && process.env.ADMIN_PASSWORD.length >= 8;
}

function signingKey() {
  return (
    process.env.ADMIN_SECRET ||
    createHash('sha256').update(`wish-tree-admin|${process.env.ADMIN_PASSWORD}|${process.env.IP_HASH_SALT || ''}`).digest()
  );
}

const sha = (s) => createHash('sha256').update(String(s), 'utf8').digest();

export function checkPassword(candidate) {
  if (!adminConfigured() || typeof candidate !== 'string') return false;
  return timingSafeEqual(sha(candidate), sha(process.env.ADMIN_PASSWORD));
}

export function issueToken(now = Date.now()) {
  const payload = b64url(JSON.stringify({ role: 'admin', exp: now + TOKEN_TTL_MS }));
  const sig = b64url(createHmac('sha256', signingKey()).update(payload).digest());
  return { token: `${payload}.${sig}`, expiresAt: now + TOKEN_TTL_MS };
}

export function verifyToken(token, now = Date.now()) {
  if (!adminConfigured() || typeof token !== 'string') return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = createHmac('sha256', signingKey()).update(payload).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'admin' && typeof data.exp === 'number' && data.exp > now;
  } catch {
    return false;
  }
}

export function bearer(event) {
  const h = event.headers || {};
  const v = h.authorization || h.Authorization || '';
  return v.startsWith('Bearer ') ? v.slice(7).trim() : '';
}
