/**
 * API client. Falls back to "demo mode" (sample + localStorage wishes) when the
 * Netlify Functions backend is unreachable — e.g. running plain `vite` locally.
 */
import { DEMO_WISHES } from './demoWishes.js';

const API = '/api/wishes';
const LOCAL_KEY = 'wishtree.localWishes';

function localWishes() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
  } catch {
    return [];
  }
}

export class ApiError extends Error {
  constructor(code, status, fields) {
    super(code);
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

/** @returns {Promise<{ wishes: any[], demo: boolean }>} */
export async function fetchWishes() {
  try {
    const res = await fetch(API, { headers: { Accept: 'application/json' } });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.includes('application/json')) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return { wishes: Array.isArray(data.wishes) ? data.wishes : [], demo: false };
  } catch (e) {
    console.warn('[api] backend unavailable, using demo data:', e.message);
    return { wishes: [...localWishes(), ...DEMO_WISHES], demo: true };
  }
}

/** @returns {Promise<{ wish: any, demo: boolean }>} */
export async function createWish({ nickname, message, ornamentType, website = '' }) {
  let res;
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ nickname, message, ornamentType, website }),
    });
  } catch {
    throw new ApiError('network', 0);
  }

  const type = res.headers.get('content-type') || '';
  // No functions running (vite only / 404 HTML) → demo mode, keep it in this browser
  if (!type.includes('application/json') && (res.status === 404 || res.status === 405 || res.ok)) {
    const wish = {
      _id: 'local-' + Date.now().toString(36),
      nickname,
      originalLang: 'other',
      content: { original: message, zh: message, en: message, th: message },
      ornamentType,
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem(LOCAL_KEY, JSON.stringify([wish, ...localWishes()].slice(0, 50)));
    return { wish, demo: true };
  }

  const data = await res.json().catch(() => ({}));
  if (res.ok) return { wish: data.wish, demo: false };
  if (res.status === 429) throw new ApiError('rate_limited', 429);
  if (res.status === 400) throw new ApiError('validation', 400, data.fields || {});
  throw new ApiError('server', res.status);
}
