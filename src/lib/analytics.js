// Локальна аналітика подій без сторонніх сервісів і без персональних даних.
// Якщо на сторінці є window.gtag або window.dataLayer — подію дублюємо туди.

import { normalizeRef } from './ref.js';

export const ANALYTICS_KEY = 'nep_analytics';
export const ANALYTICS_REF_KEY = 'nep_analytics_ref';
export const EVENTS = Object.freeze([
  'call_click',
  'viber_click',
  'telegram_click',
  'lead_submit',
  'lead_queued',
  'lead_fallback', // заявку не надіслано: хост без Netlify Forms, показано прямі контакти
  'quiz_done',
  'share',
  'catalog_click',
  'install',
]);
const PARAM_KEYS = new Set(['task', 'category', 'status', 'method', 'section', 'source']);
const SAFE_VALUE = /^[a-z0-9_-]{1,40}$/;

/** Лишає лише дозволені ключі з «технічними» значеннями — телефон/ім'я сюди не потраплять. */
export function sanitizeParams(params) {
  const out = {};
  if (!params || typeof params !== 'object') return out;
  for (const [k, v] of Object.entries(params)) {
    if (PARAM_KEYS.has(k) && typeof v === 'string' && SAFE_VALUE.test(v)) out[k] = v;
  }
  return out;
}

export const MAX_REFS = 50; // скільки реферальних кодів тримаємо в byRef (найновіші)

/** Об'єкт без прототипу: ключі на кшталт «__proto__» безпечні. */
function bare(src) {
  const out = Object.create(null);
  if (src && typeof src === 'object' && !Array.isArray(src)) {
    for (const [k, v] of Object.entries(src)) out[k] = v;
  }
  return out;
}

/**
 * getRef — поточний реферальний код співробітника (R15); додається до кожної події.
 * @param {{storage?: {getItem(k: string): string|null, setItem(k: string, v: string): void}|null, win?: any, getRef?: () => string}} [opts]
 */
export function createAnalytics({ storage = null, win = null, getRef = () => '' } = {}) {
  const memory = new Map();
  function readObj(key) {
    try {
      return bare(storage ? JSON.parse(storage.getItem(key) ?? '{}') : memory.get(key));
    } catch {
      return bare(null);
    }
  }
  function writeObj(key, c) {
    memory.set(key, c);
    try {
      storage?.setItem(key, JSON.stringify(c));
    } catch {
      /* ігноруємо: аналітика не повинна ламати застосунок */
    }
  }
  const readCounts = () => readObj(ANALYTICS_KEY);
  const currentRef = () => {
    try {
      return normalizeRef(getRef()) ?? '';
    } catch {
      return '';
    }
  };

  return {
    /** @returns {boolean} чи подію прийнято */
    track(event, params) {
      if (!EVENTS.includes(event)) return false;
      const ref = currentRef();
      const safe = { ...sanitizeParams(params), ref };
      const counts = readCounts();
      counts[event] = (Number(counts[event]) || 0) + 1;
      writeObj(ANALYTICS_KEY, counts);
      if (ref) {
        const byRef = readObj(ANALYTICS_REF_KEY);
        const row = bare(byRef[ref]);
        row[event] = (Number(row[event]) || 0) + 1;
        delete byRef[ref]; // переносимо в кінець: порядок ключів = свіжість
        byRef[ref] = row;
        const keys = Object.keys(byRef);
        for (const k of keys.slice(0, Math.max(0, keys.length - MAX_REFS))) delete byRef[k];
        writeObj(ANALYTICS_REF_KEY, byRef);
      }
      try {
        if (win && typeof win.gtag === 'function') win.gtag('event', event, safe);
        else if (win && Array.isArray(win.dataLayer)) win.dataLayer.push({ event, ...safe });
      } catch {
        /* сторонній код не повинен ламати застосунок */
      }
      return true;
    },
    counts: () => ({ ...readCounts() }),
    /** Лічильники подій за реферальними кодами (не більше MAX_REFS найсвіжіших). */
    countsByRef: () => {
      const out = {};
      for (const [k, row] of Object.entries(readObj(ANALYTICS_REF_KEY))) {
        Object.defineProperty(out, k, { value: { ...row }, enumerable: true, writable: true, configurable: true });
      }
      return out;
    },
  };
}
