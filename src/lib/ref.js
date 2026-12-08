// Реферальні коди співробітників (R15): ?ref=<code> -> localStorage на 30 днів.
// Модель «першого дотику»: чинний код не перезаписується, TTL рахується від першого збереження.
// Код — не персональні дані: лише латиниця/цифри/_/-, 2-20 символів.

export const REF_KEY = 'nep_ref';
export const REF_PARAM = 'ref';
export const REF_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REF_RE = /^[a-z0-9_-]{2,20}$/;

/**
 * Перевіряє та нормалізує код (нижній регістр). Некоректний -> null.
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeRef(value) {
  if (typeof value !== 'string' || value.length > 20) return null;
  const v = value.toLowerCase();
  return REF_RE.test(v) ? v : null;
}

/** Дістає валідний ref з URL або null. */
export function refFromUrl(href) {
  try {
    return normalizeRef(new URL(href).searchParams.get(REF_PARAM));
  } catch {
    return null;
  }
}

/** Додає/замінює ?ref= у посиланні; без валідного коду повертає URL без ref. */
export function withRef(url, code) {
  const u = new URL(url);
  const ref = normalizeRef(code);
  if (ref) u.searchParams.set(REF_PARAM, ref);
  else u.searchParams.delete(REF_PARAM);
  return u.toString();
}

/**
 * @param {{storage?: {getItem(k: string): string|null, setItem(k: string, v: string): void, removeItem?(k: string): void}|null, now?: () => number}} [opts]
 */
export function createRefStore({ storage = null, now = () => Date.now() } = {}) {
  let memory = null;
  const read = () => {
    try {
      const raw = storage ? storage.getItem(REF_KEY) : memory;
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const write = (v) => {
    memory = v == null ? null : JSON.stringify(v);
    try {
      if (v == null) storage?.removeItem?.(REF_KEY);
      else storage?.setItem(REF_KEY, memory);
    } catch {
      /* недоступне сховище — лишається копія в пам'яті */
    }
  };

  /** Чинний код зі сховища або '' (прострочений/пошкоджений видаляється). */
  function current() {
    const v = read();
    const code = normalizeRef(v?.code);
    const at = Number(v?.at);
    if (!code || !Number.isFinite(at) || now() - at > REF_TTL_MS || at > now() + 60_000) {
      if (v) write(null);
      return '';
    }
    return code;
  }

  return {
    /** Зберігає валідний ref з URL, лише якщо чинного ще немає (перший дотик). Повертає код з URL або null. */
    capture(href) {
      const code = refFromUrl(href);
      if (code && !current()) write({ code, at: now() });
      return code;
    },
    get: current,
  };
}
