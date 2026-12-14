/** Shared constants (kept free of three.js so light pages don't pull it in). */
export const ORNAMENT_TYPES = ['gold_bell', 'red_ball', 'glowing_star', 'gingerbread', 'candy_cane', 'snowflake'];
/** A wish with a photo hangs as a polaroid (ornamentType 'polaroid' + photo.src). */
export const POLAROID = 'polaroid';

/** Accent colour per ornament type — used for halos, card accents and the style picker */
export const ORNAMENT_COLORS = {
  gold_bell: '#ffcc33',
  red_ball: '#ff3b3b',
  glowing_star: '#fff27a',
  gingerbread: '#d9883f',
  candy_cane: '#ff6b81',
  snowflake: '#8fd8ff',
  polaroid: '#eac982',
};

/** Keep in sync with netlify/lib/sanitize.js */
// message: no visible limit; 10 000 code points is only an anti-abuse safety cap
export const LIMITS = { nickname: 24, message: 10000 };
