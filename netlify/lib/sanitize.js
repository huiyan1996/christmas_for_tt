/**
 * Input validation + XSS hardening.
 *
 * Defence in depth:
 *  1. Server strips HTML tags / dangerous characters & control chars and
 *     enforces length + whitelist rules (this file).
 *  2. The Vue front-end only renders wish text through `{{ }}` interpolation
 *     (textContent, auto-escaped) — never v-html.
 */
import { verifyPhotoUrl } from './photo.js';

export const ORNAMENT_TYPES = [
  'gold_bell',
  'red_ball',
  'glowing_star',
  'gingerbread',
  'candy_cane',
  'snowflake',
];
/** A wish with a photo hangs as a polaroid instead of a prop ornament. */
export const POLAROID = 'polaroid';

// message: no visible limit; 10 000 code points is only an anti-abuse safety cap
export const LIMITS = { nickname: 24, message: 10000 };

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
const HTML_TAGS = /<\/?[a-z!][^>]*>/gi;
const DANGEROUS = /[<>`]/g;
const JS_PROTOCOL = /(javascript|vbscript|data)\s*:/gi;

export function cleanText(input, maxLen) {
  if (typeof input !== 'string') return '';
  let s = input.normalize('NFC');
  s = s.replace(CONTROL_CHARS, '');
  s = s.replace(HTML_TAGS, '');
  s = s.replace(DANGEROUS, '');
  s = s.replace(JS_PROTOCOL, '');
  s = s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  // Count by code points so emoji / Thai combining marks are not split badly
  const chars = Array.from(s);
  if (chars.length > maxLen) s = chars.slice(0, maxLen).join('').trim();
  return s;
}

/**
 * @returns {{ ok: true, value: {nickname, message, ornamentType, photo?} } | { ok: false, errors: Record<string,string> }}
 */
export function validateWishInput(body) {
  const errors = {};
  if (!body || typeof body !== 'object') return { ok: false, errors: { body: 'invalid_body' } };

  const rawNick = typeof body.nickname === 'string' ? body.nickname : '';
  const rawMsg = typeof body.message === 'string' ? body.message : '';
  if (Array.from(rawNick.trim()).length > LIMITS.nickname * 2) errors.nickname = 'too_long';
  if (Array.from(rawMsg.trim()).length > LIMITS.message) errors.message = 'too_long';

  const nickname = cleanText(rawNick, LIMITS.nickname).replace(/\n/g, ' ');
  const message = cleanText(rawMsg, LIMITS.message);
  const ornamentType = typeof body.ornamentType === 'string' ? body.ornamentType : '';

  if (!nickname) errors.nickname = errors.nickname || 'required';
  if (!message || Array.from(message).length < 2) errors.message = errors.message || 'required';
  let photo = null;
  if (ornamentType === POLAROID) {
    // the URL must come from our own /api/upload (signed), never from the client directly
    const p = body.photo && typeof body.photo === 'object' ? body.photo : {};
    if (!verifyPhotoUrl(p.url, p.sig)) errors.photo = 'invalid';
    else photo = { url: p.url, key: typeof p.key === 'string' && /^[\w-]{1,64}$/.test(p.key) ? p.key : null };
  } else if (!ORNAMENT_TYPES.includes(ornamentType)) errors.ornamentType = 'invalid';

  // Honeypot field: real users never fill it (hidden input on the form)
  if (typeof body.website === 'string' && body.website.trim() !== '') errors.body = 'spam';

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { nickname, message, ornamentType, ...(photo ? { photo } : {}) } };
}

const LANG_CODES = ['zh', 'en', 'th', 'other'];

/**
 * Admin edit of an existing wish. Everything except the submit date may change.
 * Empty translations fall back to the original text.
 * @returns {{ ok: true, value: object } | { ok: false, errors: Record<string,string> }}
 */
export function validateAdminEdit(body) {
  const errors = {};
  if (!body || typeof body !== 'object') return { ok: false, errors: { body: 'invalid_body' } };
  const str = (v) => (typeof v === 'string' ? v : '');
  const c = body.content && typeof body.content === 'object' ? body.content : {};

  const rawNick = str(body.nickname);
  if (Array.from(rawNick.trim()).length > LIMITS.nickname) errors.nickname = 'too_long';
  const nickname = cleanText(rawNick, LIMITS.nickname).replace(/\n/g, ' ');
  if (!nickname) errors.nickname = errors.nickname || 'required';

  // a polaroid stays a polaroid (admin.js checks it against the stored document)
  const ornamentType = str(body.ornamentType);
  if (!ORNAMENT_TYPES.includes(ornamentType) && ornamentType !== POLAROID) errors.ornamentType = 'invalid';

  const originalLang = LANG_CODES.includes(body.originalLang) ? body.originalLang : 'other';

  const content = {};
  for (const k of ['original', 'zh', 'en', 'th']) {
    if (Array.from(str(c[k]).trim()).length > LIMITS.message) errors[k] = 'too_long';
    content[k] = cleanText(str(c[k]), LIMITS.message);
  }
  if (Array.from(content.original).length < 2) errors.original = errors.original || 'required';
  for (const k of ['zh', 'en', 'th']) if (!content[k]) content[k] = content.original;

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { nickname, ornamentType, originalLang, content } };
}
