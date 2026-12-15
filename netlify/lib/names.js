/**
 * The wishes are written for one person, whose name is 东东 (zh), TongTong (en), ตงตง (th).
 * Machine translation spells it many ways (Dongdong, ดงดง, ทงตง, 童童 …), so every
 * translation is corrected afterwards to the one spelling each language should use.
 *
 * The visitor's own original text is never changed.
 */
export const NAME = { zh: '东东', en: 'TongTong', th: 'ตงตง' };

// English: Dongdong / Dong Dong / Dong-dong / Tongtong / Tong Tong / Tong-Tong (not "ding dong")
const EN = /\b(?:dong|tong)[\s-]?(?:dong|tong)\b/gi;
// Thai: the spellings translators produce for 东东 / Tongtong (none of these is a Thai word)
const TH = /(?:ดง|ทง|ตง|ต่ง|ต้ง)\s?(?:ดง|ทง|ตง|ต่ง|ต้ง)/g;
// Chinese renderings of TongTong / ตงตง. Only applied when the original names the person,
// because e.g. 童童 could in principle be someone else's name.
const ZH = /童童|彤彤|桐桐|冬冬|佟佟|栋栋/g;
// does the original text mention the person (in any of the languages / common spellings)?
const MENTION = /东东|冬冬|\b(?:dong|tong)[\s-]?(?:dong|tong)\b|ตงตง|ดงดง|ทงตง/i;

/** Correct the name in one translated text. */
export function fixName(text, lang, original = '') {
  if (typeof text !== 'string' || !text) return text;
  if (lang === 'en') return text.replace(EN, NAME.en);
  if (lang === 'th') return text.replace(TH, NAME.th);
  if (lang === 'zh' && MENTION.test(original)) return text.replace(ZH, NAME.zh);
  return text;
}

/**
 * Correct the name in every translation of a wish's content.
 * A translation that is just the original text (same language, or translation failed) is left alone.
 */
export function fixNames(content) {
  if (!content || typeof content !== 'object') return content;
  const original = content.original || '';
  const out = { ...content };
  for (const lang of ['zh', 'en', 'th']) {
    if (typeof out[lang] === 'string' && out[lang] !== original) out[lang] = fixName(out[lang], lang, original);
  }
  return out;
}
