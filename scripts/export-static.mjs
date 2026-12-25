/**
 * One-off export: saves every approved letter and its photo from the MongoDB-backed site
 * into public/data/, which is all the static site needs.
 *
 *   node scripts/export-static.mjs https://<site>.netlify.app
 *
 * Only works while that deploy still has its /api functions. Nothing is written to
 * wishes.json unless every single photo was downloaded.
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const MAX = 500; // the API's own upper limit
const site = process.argv[2];
if (!site) {
  console.error('Usage: node scripts/export-static.mjs https://<site>.netlify.app');
  process.exit(1);
}
const outDir = fileURLToPath(new URL('../public/data/', import.meta.url));
const presets = fileURLToPath(new URL('../public/', import.meta.url));

function extOf(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  return null;
}

async function get(url) {
  let last;
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (res.ok) return res;
      last = new Error('HTTP ' + res.status);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

const { wishes } = await (await get(new URL(`/api/wishes?limit=${MAX}`, site))).json();
if (!Array.isArray(wishes) || !wishes.length) throw new Error('The API returned no letters');
if (wishes.length >= MAX) throw new Error(`Got ${MAX} letters, the API limit: older ones may be missing`);
wishes.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)); // NO. 01 = first letter

await mkdir(outDir + 'photos', { recursive: true });
const failed = [];
let photos = 0;
const queue = [...wishes];
async function worker() {
  for (let w; (w = queue.shift()); ) {
    const src = w.photo?.src;
    if (!src) continue;
    try {
      if (!/^[\w-]+$/.test(w._id)) throw new Error('unexpected id');
      if (src.startsWith('/presets/')) {
        await access(presets + src.slice(1)); // built-in picture: already in the repo
        continue;
      }
      const buf = Buffer.from(await (await get(new URL(src, site))).arrayBuffer());
      const ext = extOf(buf);
      if (!ext) throw new Error('not an image');
      await writeFile(`${outDir}photos/${w._id}.${ext}`, buf);
      w.photo = { src: `/data/photos/${w._id}.${ext}` };
      photos++;
    } catch (e) {
      failed.push(`${w._id}: ${e.message}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
if (failed.length) {
  console.error(`${failed.length} photo(s) failed, wishes.json not written:\n` + failed.join('\n'));
  process.exit(1);
}
await writeFile(outDir + 'wishes.json', JSON.stringify({ exportedAt: new Date().toISOString(), count: wishes.length, wishes }, null, 1) + '\n');
console.log(`Saved ${wishes.length} letters and ${photos} uploaded photos to public/data/`);
