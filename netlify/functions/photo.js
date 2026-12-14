/**
 * GET /api/photo?u=<picui url>&s=<signature>
 *
 * Same-origin proxy for polaroid pictures. picui sends no CORS headers, and WebGL cannot
 * use cross-origin pixels without them. Only URLs signed by /api/upload are fetched, so this
 * is not an open proxy. Responses are immutable and cached by the browser and Netlify's CDN.
 */
import { verifyPhotoUrl, MAX_PHOTO_BYTES } from '../lib/photo.js';

const fail = (statusCode) => ({ statusCode, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' }, body: String(statusCode) });

export const handler = async (event) => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') return fail(405);
  const { u, s } = event.queryStringParameters || {};
  if (!verifyPhotoUrl(u, s)) return fail(403);

  try {
    const res = await fetch(u, { headers: { Accept: 'image/*' }, redirect: 'follow', signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get('content-type') || '';
    if (!res.ok) return fail(res.status === 404 ? 404 : 502);
    if (!/^image\/(jpeg|png|webp|gif)/i.test(type)) return fail(502);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_PHOTO_BYTES * 1.5) return fail(502);
    return {
      statusCode: 200,
      isBase64Encoded: true,
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Netlify-CDN-Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      },
      body: event.httpMethod === 'HEAD' ? '' : buf.toString('base64'),
    };
  } catch (err) {
    console.error('[photo]', err.message);
    return fail(504);
  }
};
