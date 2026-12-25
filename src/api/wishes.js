/** The letters are a static file (public/data/wishes.json), saved once by scripts/export-static.mjs. */
const DATA = '/data/wishes.json';

/** Oldest first, so NO. 01 is the first letter ever sent. */
const oldestFirst = (list) => [...list].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

/** @returns {Promise<{ wishes: any[], failed: boolean }>} oldest first */
export async function fetchWishes() {
  try {
    const res = await fetch(DATA, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return { wishes: oldestFirst((await res.json()).wishes), failed: false };
  } catch (e) {
    console.error('[wishes] could not load ' + DATA, e);
    return { wishes: [], failed: true };
  }
}
