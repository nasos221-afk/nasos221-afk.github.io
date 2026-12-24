// Форматування заявки для Telegram (parse_mode HTML). Чиста логіка без мережі.
import { normalizePhone } from './phone.js';
import { normalizeSource } from './lead.js';
import { normalizeRef } from './ref.js';

export const TG_MAX = 4096; // ліміт довжини повідомлення Telegram
const LIMITS = { name: 80, phone: 32, comment: 1000, page: 200 };
const SOURCE_TITLES = {
  home: 'головна',
  quiz: 'підбір насоса',
  catalog: 'каталог',
  tips: 'поради',
  urgent: 'терміново',
  consult: 'консультація інженера',
  calc: 'калькулятор',
};

// Вирізає будь-які чужі посилання/домени з вільного тексту клієнта (щоб Telegram не робив їх клікабельними — захист менеджера від фішингу).
const LINK_RE = /(?:https?|ftp|tg):\/\/\S+|(?:www\.|t\.me\/)\S+|@[a-z][a-z0-9_]{4,}|(?<![\p{L}\p{N}])[\p{L}\p{N}][\p{L}\p{N}-]*(?:\.[\p{L}\p{N}-]+)*\.(?:[a-z]{2,}|укр|рф|бел|срб|мкд|ею|мон|қаз|сайт|онлайн|дети|ком|орг|москва)(?:[/?#]\S*)?/giu;
/** Прибирає з тексту чужі посилання/домени/@згадки, лишаючи решту. */
export function stripLinks(value) {
  return String(value ?? '').replace(LINK_RE, '[посилання приховано]');
}

/** Екранування для parse_mode HTML. Одиночні сурогати замінюються на U+FFFD. */
export function escapeHtml(value) {
  return String(value ?? '')
    .toWellFormed()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Обрізає рядок до max кодових точок з «…». Спершу відрізаємо 2×max+2 кодових одиниць
 * (це щонайменше max+1 символ), тож розбір на символи не залежить від довжини входу.
 * Одиночні сурогати замінюються на U+FFFD.
 */
export function truncate(value, max) {
  const s = (typeof value === 'string' ? value : value == null ? '' : String(value)).trim();
  if (s.length <= max) return s.toWellFormed();
  const head = s.slice(0, max * 2 + 2);
  const chars = Array.from(head);
  if (chars.length <= max) return s.toWellFormed(); // head === s: увесь рядок уміщається
  // Розрізаний сурогат може бути лише останнім у head, а ми беремо max-1 < chars.length-1 символів.
  return `${chars.slice(0, max - 1).join('')}…`.toWellFormed();
}

/**
 * Екранує текст так, щоб результат не перевищував budget символів і не рвав сутність чи сурогатну пару.
 * Якщо не вміщається — обрізає по символах з «…».
 */
export function escapeWithin(text, budget) {
  const full = escapeHtml(text);
  if (full.length <= budget) return full;
  if (budget < 1) return '';
  let out = '';
  for (const ch of text) {
    const piece = escapeHtml(ch);
    if (out.length + piece.length + 1 > budget) break;
    out += piece;
  }
  return `${out}…`;
}

/** Дата/час у Europe/Kyiv; некоректна дата -> ''. */
export function formatKyivTime(value, timeZone = 'Europe/Kyiv') {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d);
}

/**
 * Повідомлення завжди ≤ TG_MAX: рядки телефону, джерела та часу фіксовані (короткі), а ім'я, коментар
 * і сторінка отримують залишок бюджету по черзі, з урахуванням довжини після екранування.
 * @param {{data?: Record<string, unknown>, created_at?: string}} payload Netlify submission payload
 * @param {{now?: Date}} [opts]
 * @returns {string} HTML-повідомлення (усі дані екрановано)
 */
export function formatLeadMessage(payload, { now = new Date() } = {}) {
  const data = payload && typeof payload.data === 'object' && payload.data ? payload.data : {};
  const rawPhone = truncate(data.phone, LIMITS.phone);
  const phone = normalizePhone(rawPhone) ?? rawPhone;
  const name = truncate(stripLinks(data.name), LIMITS.name);
  const source = normalizeSource(data.source);
  const ref = normalizeRef(data.ref);
  const comment = truncate(stripLinks(data.comment), LIMITS.comment);
  const page = truncate(data.referrer, LIMITS.page);
  const time = formatKyivTime(payload?.created_at ?? now) || formatKyivTime(now);

  const head = [
    '<b>Нова заявка: зворотний дзвінок</b>',
    `Телефон: ${phone ? escapeHtml(phone) : '—'}`,
  ];
  const middle = [`Джерело: ${escapeHtml(SOURCE_TITLES[source] ?? source)}`];
  if (ref) middle.push(`Співробітник (ref): ${escapeHtml(ref)}`);
  const tail = `Час (Київ): ${escapeHtml(time)}`;

  // Змінні поля: [префікс, значення]; порожні пропускаємо (крім імені — «—»).
  const variable = [
    ["Ім'я: ", name || '—'],
    ['Коментар: ', comment],
    ['Сторінка: ', page],
  ].filter(([, v]) => v);
  const fixedLen = [...head, ...middle, tail].join('\n').length
    + variable.reduce((n, [prefix]) => n + 1 + prefix.length, 0);
  let budget = TG_MAX - fixedLen;
  const rendered = variable.map(([prefix, value]) => {
    const v = escapeWithin(value, Math.max(0, budget));
    budget -= v.length;
    return prefix + v;
  });
  // Порядок рядків: заголовок, телефон, ім'я, джерело, ref, коментар, сторінка, час.
  const [nameLine, ...rest] = rendered;
  return [...head, nameLine, ...middle, ...rest, tail].join('\n');
}
