// Валідація, очищення та кодування заявки для Netlify Forms.
import { normalizePhone, MAX_PHONE_INPUT } from './phone.js';
import { normalizeRef } from './ref.js';
import { PHONE_DISPLAY } from './data.js';

export const FORM_NAME = 'callback';
export const HONEYPOT = 'bot-field';
export const MAX = Object.freeze({ name: 80, comment: 1000, phone: MAX_PHONE_INPUT });

/** Звідки прийшла заявка (приховане поле source). Невідоме значення -> 'home'. */
export const SOURCES = Object.freeze(['home', 'quiz', 'catalog', 'tips', 'urgent', 'consult', 'calc']);
export function normalizeSource(value) {
  return SOURCES.includes(value) ? value : 'home';
}

/**
 * Текст коментаря для запиту ціни з плитки каталогу / бренду.
 * Запит на підбір (калькулятор, чек-лист: «Підбір …») — це не запит ціни, тож без префікса.
 */
export function priceRequestComment(title) {
  const t = cleanText(title, 120);
  if (/^Підбір(?![\p{L}\p{N}])/u.test(t)) return `${t.replace(/\.+$/, '')}.`;
  return t ? `Прошу ціну: ${t}.` : 'Прошу ціну.';
}

// Керівні символи (крім переносу рядка в коментарі) і символи керування напрямком тексту (bidi) прибираємо.
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000B-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Чи можна підставити автоматичний «Прошу ціну…» у коментар: лише в порожній або попередній автотекст. */
export function shouldPrefillComment(current) {
  const t = typeof current === 'string' ? current.trim() : '';
  return t === '' || /^Прошу ціну(?:: [^\n]*)?\.$/.test(t);
}

export function cleanText(value, max, { multiline = false } = {}) {
  let s = typeof value === 'string' ? value : '';
  s = s.replace(/\r\n?/g, '\n').replace(CTRL, '');
  s = multiline ? s.replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return s.trim().slice(0, max).trim();
}

/**
 * @param {{name?: unknown, phone?: unknown, comment?: unknown, consent?: unknown, [k: string]: unknown}} raw
 * @returns {{ok: boolean, isBot: boolean, errors: Record<string, string>, data: {name: string, phone: string, comment: string, consent: string, source: string, ref: string}|null}}
 */
export function validateLead(raw = {}) {
  const errors = {};
  const isBot = typeof raw[HONEYPOT] === 'string' && raw[HONEYPOT].trim() !== '';
  const name = cleanText(raw.name, MAX.name);
  const comment = cleanText(raw.comment, MAX.comment, { multiline: true });
  const phoneRaw = typeof raw.phone === 'string' ? raw.phone : '';
  const phone = normalizePhone(phoneRaw);
  const consent = raw.consent === true || raw.consent === 'on' || raw.consent === 'так';

  if (!phoneRaw.trim()) errors.phone = 'Вкажіть номер телефону.';
  else if (!phone) errors.phone = 'Номер має бути українським, напр. 0XX XXX XX XX.';
  if (!consent) errors.consent = 'Потрібна згода на обробку даних для зворотного дзвінка.';

  const ok = Object.keys(errors).length === 0;
  const source = normalizeSource(raw.source);
  const ref = normalizeRef(raw.ref) ?? '';
  return { ok, isBot, errors, data: ok ? { name, phone, comment, consent: 'так', source, ref } : null };
}

/** URL-encoded тіло для POST на «/» (Netlify Forms). */
export function encodeLead(data) {
  const p = new URLSearchParams();
  p.set('form-name', FORM_NAME);
  p.set(HONEYPOT, '');
  p.set('name', data.name);
  p.set('phone', data.phone);
  p.set('comment', data.comment ?? '');
  p.set('consent', data.consent ?? 'так');
  p.set('source', normalizeSource(data.source));
  p.set('ref', normalizeRef(data.ref) ?? '');
  return p.toString();
}

/** Тексти панелі статусу заявки (головна і калькулятори). */
export const LEAD_STATUS_TEXT = Object.freeze({
  sent: 'Дякуємо! Менеджер передзвонить.',
  queued: `Дякуємо! Немає зв'язку з сервером, тому заявку збережено на цьому пристрої — її буде надіслано автоматично, щойно з'явиться інтернет. Якщо терміново — подзвоніть: ${PHONE_DISPLAY}.`,
  failed: `Не вдалося надіслати заявку. Будь ласка, подзвоніть нам: ${PHONE_DISPLAY}.`,
  duplicate: 'Цю заявку вже прийнято. Повторно надсилати не потрібно.',
  busy: 'Заявка вже надсилається, зачекайте…',
});

/** «Дякуємо! Менеджер передзвонить.» + коли саме (notice — з callbackNotice, поза робочим часом). */
export function leadSentText(notice) {
  return `${LEAD_STATUS_TEXT.sent} ${notice || 'Зазвичай — протягом робочого дня (Пн–Пт 8:30–17:00).'}`;
}

/**
 * Результат queue.submit -> вигляд панелі статусу.
 * @param {string} status
 * @param {string} [notice]
 * @returns {{kind: 'ok'|'warn'|'err', text: string, callButton: boolean}}
 */
export function leadResultView(status, notice) {
  const kind = status === 'sent' || status === 'duplicate' ? 'ok' : status === 'failed' ? 'err' : 'warn';
  const text = status === 'sent' ? leadSentText(notice) : LEAD_STATUS_TEXT[status] ?? LEAD_STATUS_TEXT.failed;
  return { kind, text, callButton: status !== 'busy' };
}
