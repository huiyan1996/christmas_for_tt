/**
 * /api/wishes — single REST endpoint that dispatches by HTTP method:
 *   GET  → get-wishes.js
 *   POST → create-wish.js
 * (netlify.toml rewrites /api/* → /.netlify/functions/*, and Netlify redirects
 *  cannot route on method, so this tiny dispatcher keeps the REST shape.)
 */
import { handler as getWishes } from './get-wishes.js';
import { handler as createWish } from './create-wish.js';
import { json, preflight } from '../lib/http.js';

export const handler = async (event, context) => {
  switch (event.httpMethod) {
    case 'OPTIONS':
      return preflight();
    case 'GET':
      return getWishes(event, context);
    case 'POST':
      return createWish(event, context);
    default:
      return json(405, { error: 'method_not_allowed' });
  }
};
