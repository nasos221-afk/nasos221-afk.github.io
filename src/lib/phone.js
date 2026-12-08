// Валідація та нормалізація українських номерів телефону до формату +380XXXXXXXXX.

export const MAX_PHONE_INPUT = 32;

// Дозволені роздільники, які користувачі зазвичай вводять: пробіли, дефіси, дужки, крапки.
const SEPARATORS = /[\s\-().]/g;

/**
 * Нормалізує номер. Повертає '+380XXXXXXXXX' або null, якщо номер некоректний.
 * Приймає: 0671234567, +38 (067) 123-45-67, 380671234567, 8 067 123 45 67, 671234567.
 * @param {unknown} input
 * @returns {string|null}
 */
export function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || raw.length > MAX_PHONE_INPUT) return null;
  const compact = raw.replace(SEPARATORS, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  const hasPlus = compact.startsWith('+');
  const digits = hasPlus ? compact.slice(1) : compact;

  let national; // 9 цифр після +380
  if (digits.length === 12 && digits.startsWith('380')) national = digits.slice(3);
  else if (hasPlus) return null; // з «+» приймаємо лише код країни 380
  else if (digits.length === 11 && digits.startsWith('80')) national = digits.slice(2);
  else if (digits.length === 10 && digits.startsWith('0')) national = digits.slice(1);
  else if (digits.length === 9) national = digits;
  else return null;

  // Національний номер починається з коду 3x-9x (0, 1, 2 — не використовуються).
  if (!/^[3-9]\d{8}$/.test(national)) return null;
  return `+380${national}`;
}

/** @param {unknown} input */
export function isValidPhone(input) {
  return normalizePhone(input) !== null;
}

/**
 * Людський формат: +38 (067) 123-45-67. Для некоректних номерів повертає ''.
 * @param {unknown} input
 */
export function formatPhone(input) {
  const n = normalizePhone(input);
  if (!n) return '';
  const d = n.slice(4); // 9 цифр
  return `+38 (0${d.slice(0, 2)}) ${d.slice(2, 5)}-${d.slice(5, 7)}-${d.slice(7)}`;
}

const VIBER_SCHEME = 'viber';

/**
 * Посилання для чату у Viber (схема viber, шлях chat, параметр number = %2B380XXXXXXXXX).
 * Повертає null, якщо номер некоректний.
 * @param {unknown} input
 */
export function viberChatLink(input) {
  const n = normalizePhone(input);
  return n ? `${VIBER_SCHEME}://chat?number=${encodeURIComponent(n)}` : null;
}

/** Посилання для дзвінка (схема tel) з нормалізованим номером або null. */
export function telLink(input) {
  const n = normalizePhone(input);
  return n ? `tel:${n}` : null;
}
