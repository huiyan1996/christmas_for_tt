import { photoSrc } from './photo.js';
import { frameOf } from './sanitize.js';
import { fixNames } from './names.js';

export const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'X-Content-Type-Options': 'nosniff',
};

export function json(statusCode, body, extraHeaders = {}) {
  return { statusCode, headers: { ...JSON_HEADERS, ...extraHeaders }, body: JSON.stringify(body) };
}

export function preflight() {
  return { statusCode: 204, headers: JSON_HEADERS, body: '' };
}

/** Serialise a wish document for the public API (never leak ipHash; photos only via the proxy). */
export function toPublicWish(doc) {
  return {
    _id: String(doc._id),
    nickname: doc.nickname,
    originalLang: doc.originalLang,
    content: fixNames(doc.content), // also corrects wishes translated before the name fix
    ornamentType: doc.ornamentType,
    frame: frameOf(doc.frame),
    ...(photoSrc(doc.photo) ? { photo: { src: photoSrc(doc.photo) } } : {}),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  };
}
