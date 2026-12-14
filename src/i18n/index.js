/**
 * Minimal reactive i18n (no extra dependency):
 *   const { t, locale, setLocale } = useI18n();
 *   t('tree.count', { n: 3 })
 */
import { ref, watchEffect } from 'vue';
import { messages } from './messages.js';

export const LOCALES = [
  { code: 'zh', label: '中文' },
  { code: 'en', label: 'EN' },
  { code: 'th', label: 'ไทย' },
];
const STORAGE_KEY = 'wishtree.locale';

function initialLocale() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && messages[saved]) return saved;
  const nav = (navigator.language || 'en').toLowerCase();
  if (nav.startsWith('zh')) return 'zh';
  if (nav.startsWith('th')) return 'th';
  return 'en';
}

export const locale = ref(initialLocale());

watchEffect(() => {
  localStorage.setItem(STORAGE_KEY, locale.value);
  document.documentElement.lang = locale.value;
  document.title = `${messages[locale.value].brand} · 3D`;
});

function lookup(dict, key) {
  return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), dict);
}

export function t(key, params) {
  let s = lookup(messages[locale.value], key) ?? lookup(messages.en, key) ?? key;
  if (typeof s === 'string' && params) {
    s = s.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
  }
  return s;
}

export function setLocale(code) {
  if (messages[code]) locale.value = code;
}

export function useI18n() {
  return { t, locale, setLocale, LOCALES };
}
