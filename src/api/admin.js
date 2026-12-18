/**
 * Admin API client. The login token lives in sessionStorage (gone when the tab closes)
 * and is sent as a Bearer header; a 401 clears it so the page falls back to the login form.
 */
import { ref } from 'vue';

const TOKEN_KEY = 'wishtree.adminToken';
const ENDPOINT = '/api/admin';

function loadToken() {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return t && t.expiresAt > Date.now() ? t.token : '';
  } catch {
    return '';
  }
}

export const adminToken = ref(loadToken());

export function logout() {
  adminToken.value = '';
  sessionStorage.removeItem(TOKEN_KEY);
}

export class AdminError extends Error {
  constructor(code, status, fields) {
    super(code);
    this.code = code;
    this.status = status;
    this.fields = fields || {};
  }
}

async function call(method, { query = {}, body } = {}) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null)).toString();
  let res;
  try {
    res = await fetch(ENDPOINT + (qs ? '?' + qs : ''), {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(adminToken.value ? { Authorization: 'Bearer ' + adminToken.value } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AdminError('network', 0);
  }
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new AdminError('no_backend', res.status); // plain Vite dev server
  const data = await res.json();
  if (res.status === 401 && data.error === 'unauthorized') logout();
  if (!res.ok) throw new AdminError(data.error || 'server_error', res.status, data.fields);
  return data;
}

export async function login(password) {
  const data = await call('POST', { query: { action: 'login' }, body: { password } });
  adminToken.value = data.token;
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(data));
}

export const listWishes = (params) => call('GET', { query: params });
export const updateWish = (id, data) => call('PATCH', { query: { id }, body: data }).then((r) => r.wish);
export const deleteWishes = (ids) => call('DELETE', { body: { ids } }).then((r) => r.deleted);
export const moderateWishes = (ids, status) => call('POST', { query: { action: 'moderate' }, body: { ids, status } }).then((r) => r.updated);
export const createWish = (data) => call('POST', { query: { action: 'create' }, body: data }).then((r) => r.wish);
export const retranslate = (text) => call('POST', { query: { action: 'translate' }, body: { text } });
