import { photoProxyPath } from './photo.js';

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
    content: doc.content,
    ornamentType: doc.ornamentType,
    ...(doc.photo?.url ? { photo: { src: photoProxyPath(doc.photo.url) } } : {}),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  };
}
