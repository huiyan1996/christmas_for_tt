/**
 * GET /api/wishes  (also /api/get-wishes)
 * Query: ?limit=300 (max 500)
 * Only approved wishes (older documents without a status count as approved).
 */
import { getWishesCollection } from '../lib/db.js';
import { json, preflight, toPublicWish } from '../lib/http.js';

export const handler = async (event, context) => {
  // Let Lambda freeze with the Mongo pool still open (connection reuse).
  if (context) context.callbackWaitsForEmptyEventLoop = false;

  if (event.httpMethod === 'OPTIONS') return preflight();
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' });

  const limit = Math.min(Math.max(parseInt(event.queryStringParameters?.limit, 10) || 300, 1), 500);

  try {
    const col = await getWishesCollection();
    const docs = await col
      .find({ status: { $ne: 'pending' } }, { projection: { ipHash: 0, translationStatus: 0, status: 0 } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    return json(
      200,
      { wishes: docs.map(toPublicWish), count: docs.length },
      { 'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=30' }
    );
  } catch (err) {
    console.error('[get-wishes]', err);
    return json(500, { error: 'db_error', message: 'Failed to load wishes' });
  }
};
