// Черга заявок: відправка на Netlify Forms, офлайн-збереження, повтори, захист від подвійної відправки.
// storage (getItem/setItem), fetch і lock інжектуються — модуль чистий і тестується в node.
import { normalizePhone } from './phone.js';
import { FORM_NAME } from './lead.js';

export const QUEUE_KEY = 'nep_lead_queue';
export const SENT_KEY = 'nep_lead_sent';
export const LOCK_NAME = 'nep_lead_queue';
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000; // повтор тієї ж заявки протягом 10 хв ігноруємо
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // старші за 7 днів заявки вже неактуальні

/** Сховище в пам'яті — запасний варіант, якщо localStorage недоступний. */
export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

/** Тіло заявки, яке має сенс відправляти: наша форма, коректний телефон, згода. */
export function isValidLeadBody(body) {
  if (typeof body !== 'string' || !body || body.length > 8000) return false;
  try {
    const p = new URLSearchParams(body);
    return p.get('form-name') === FORM_NAME && normalizePhone(p.get('phone') ?? '') !== null && Boolean(p.get('consent'));
  } catch {
    return false;
  }
}

/** Простий м'ютекс у межах однієї вкладки (коли Web Locks недоступні). */
function localMutex() {
  let tail = Promise.resolve();
  return (_name, fn) => {
    const run = tail.then(() => fn());
    tail = run.catch(() => {});
    return run;
  };
}

/** Web Locks API (міжвкладкове блокування), якщо є; інакше — локальний м'ютекс. */
function defaultLock() {
  const locks = globalThis.navigator?.locks;
  if (locks && typeof locks.request === 'function') return (name, fn) => locks.request(name, () => fn());
  return localMutex();
}

/**
 * @param {{
 *   storage?: {getItem(k: string): string|null, setItem(k: string, v: string): void},
 *   fetchFn: typeof fetch,
 *   endpoint?: string,
 *   maxItems?: number,
 *   timeoutMs?: number,
 *   isOnline?: () => boolean,
 *   now?: () => number,
 *   lock?: (name: string, fn: () => Promise<any>) => Promise<any>,
 * }} opts
 */
export function createLeadQueue(opts) {
  const {
    fetchFn,
    endpoint = '/',
    maxItems = 20,
    timeoutMs = 15000,
    isOnline = () => true,
    now = () => Date.now(),
  } = opts;
  if (typeof fetchFn !== 'function') throw new TypeError('fetchFn is required');
  const storage = opts.storage ?? memoryStorage();
  const lock = typeof opts.lock === 'function' ? opts.lock : defaultLock();
  const fallback = memoryStorage();
  let submitting = false; // захист від подвійної відправки в цій вкладці
  let flushing = false;
  let seq = 0;

  function read(key, def) {
    for (const s of [storage, fallback]) {
      try {
        const v = s.getItem(key);
        if (v != null) return JSON.parse(v);
      } catch {
        /* пошкоджені дані або недоступне сховище */
      }
    }
    return def;
  }
  function write(key, value) {
    const json = JSON.stringify(value);
    fallback.setItem(key, json);
    try {
      storage.setItem(key, json);
    } catch {
      /* квота / приватний режим — лишається копія в пам'яті */
    }
  }
  const isItem = (i) => i && typeof i.id === 'string' && typeof i.body === 'string';
  const load = () => {
    const v = read(QUEUE_KEY, []);
    return Array.isArray(v) ? v.filter(isItem) : [];
  };
  const loadSent = () => {
    const v = read(SENT_KEY, []);
    const t = now();
    return Array.isArray(v) ? v.filter((s) => s && typeof s.body === 'string' && t - s.at < DUPLICATE_WINDOW_MS) : [];
  };
  const isFresh = (i) => Number.isFinite(i.createdAt) && now() - i.createdAt <= MAX_AGE_MS;

  /** @returns {Promise<'sent'|'retry'|'offline'|'reject'>} */
  async function send(item) {
    if (!isOnline()) return 'offline';
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: item.body,
        signal: ctrl?.signal,
      });
      if (res && res.ok) return 'sent';
      const status = res?.status ?? 0;
      // 4xx (крім 408/429) — повтор не допоможе.
      return status >= 400 && status < 500 && status !== 408 && status !== 429 ? 'reject' : 'retry';
    } catch {
      return 'offline'; // мережа недоступна або тайм-аут
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Відправляє чергу по порядку, кожну заявку не більше одного разу.
   * Невалідні та прострочені — видаляються (dropped); 4xx — теж dropped;
   * 5xx/429 — у кінець черги; мережева помилка — зупинка (решта чекає мережі).
   */
  async function drain() {
    const results = {};
    let dropped = 0;
    let items = load().filter((i) => {
      const keep = isValidLeadBody(i.body) && isFresh(i);
      if (!keep) dropped++;
      return keep;
    });
    write(QUEUE_KEY, items);
    for (const item of [...items]) {
      const r = await send(item);
      results[item.id] = r;
      if (r === 'offline') {
        items = items.map((i) => (i.id === item.id ? { ...i, attempts: (i.attempts ?? 0) + 1 } : i));
        break;
      }
      items = items.filter((i) => i.id !== item.id);
      if (r === 'retry') items.push({ ...item, attempts: (item.attempts ?? 0) + 1 });
      else if (r === 'reject') dropped++;
      else write(SENT_KEY, [...loadSent(), { body: item.body, at: now() }].slice(-maxItems));
      write(QUEUE_KEY, items);
    }
    write(QUEUE_KEY, items);
    return { results, dropped };
  }

  return {
    /** Кількість заявок, що чекають відправки. */
    pending: () => load().length,

    /** Прибирає всю чергу (без відправки). @returns {number} скільки заявок було в черзі */
    discard() {
      const n = load().length;
      write(QUEUE_KEY, []);
      return n;
    },

    /**
     * @param {string} body URL-encoded тіло заявки
     * @returns {Promise<{status: 'sent'|'queued'|'failed'|'duplicate'|'busy', pending: number}>}
     */
    async submit(body) {
      if (typeof body !== 'string' || !body) throw new TypeError('body must be a non-empty string');
      if (!isValidLeadBody(body)) return { status: 'failed', pending: load().length };
      if (submitting) return { status: 'busy', pending: load().length };
      submitting = true;
      try {
        return await lock(LOCK_NAME, async () => {
          const items = load();
          if (items.some((i) => i.body === body) || loadSent().some((s) => s.body === body)) {
            return { status: 'duplicate', pending: items.length };
          }
          if (items.length >= maxItems) items.shift(); // найстаріша поступається місцем
          const id = `${now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
          items.push({ id, body, createdAt: now(), attempts: 0 });
          write(QUEUE_KEY, items);
          const { results } = await drain();
          const r = results[id];
          const status = r === 'sent' ? 'sent' : r === 'reject' ? 'failed' : 'queued';
          return { status, pending: load().length };
        });
      } finally {
        submitting = false;
      }
    },

    /** Повторна відправка черги (при появі мережі / старті застосунку). */
    async flush() {
      if (submitting || flushing) return { sent: 0, pending: load().length, busy: true, dropped: 0 };
      flushing = true;
      try {
        return await lock(LOCK_NAME, async () => {
          const { results, dropped } = await drain();
          const sent = Object.values(results).filter((r) => r === 'sent').length;
          return { sent, pending: load().length, busy: false, dropped };
        });
      } finally {
        flushing = false;
      }
    },
  };
}
