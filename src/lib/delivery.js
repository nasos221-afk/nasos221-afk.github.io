// Чи може сторінка надіслати заявку POST-ом на «/» (Netlify Forms), і що показати, якщо ні.
// Netlify Forms працює лише на nep-nasosy.netlify.app (і його deploy-preview); на дзеркалі
// GitHub Pages POST повертає 405 — там заявку не ставимо в чергу і не обіцяємо дзвінка,
// а даємо прямі контакти. Модуль чистий (без DOM) і тестується в node.
import {
  PHONE_TEL, PHONE_DISPLAY, VIBER_LINK, TELEGRAM_LINK, TG_BOT_URL, SCHEDULE_TEXT,
} from './data.js';

export const FORMS_HOST = 'nep-nasosy.netlify.app';
// Локальний сервер розробки й e2e-тестів (scripts/serve.mjs) — POST там перехоплюють тести.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const PREVIEW_RE = /^[a-z0-9-]+--nep-nasosy\.netlify\.app$/;

/** Чи доставляє цей хост POST форми (Netlify Forms). Невідомий хост -> ні. */
export function canDeliverForms(hostname) {
  if (typeof hostname !== 'string') return false;
  const h = hostname.trim().toLowerCase().replace(/\.$/, '');
  return h === FORMS_HOST || PREVIEW_RE.test(h) || LOCAL_HOSTS.has(h);
}

// Бот @Dodnep_bot не розбирає payload у /start (див. netlify/functions/tg-bot.mjs:
// будь-який текст на «/» -> головне меню), тож посилання — без deep-link і без даних користувача.
export const FALLBACK_LINKS = Object.freeze([
  Object.freeze({ key: 'call', cls: 'btn-call', href: `tel:${PHONE_TEL}`, text: `Подзвонити ${PHONE_DISPLAY}`, track: 'call_click', source: 'fallback', external: false }),
  Object.freeze({ key: 'viber', cls: 'btn-viber', href: VIBER_LINK, text: 'Написати у Viber', track: 'viber_click', source: 'fallback', external: false }),
  Object.freeze({ key: 'telegram', cls: 'btn-telegram', href: TELEGRAM_LINK, text: 'Написати в Telegram', track: 'telegram_click', source: 'fallback', external: true }),
  Object.freeze({ key: 'bot', cls: 'btn-secondary', href: TG_BOT_URL, text: 'Залишити номер у Telegram-боті', track: 'telegram_click', source: 'bot_fallback', external: true }),
]);

export const FALLBACK_TEXT = Object.freeze({
  page: 'Найшвидше — подзвонити або написати нам напряму:',
  submit: 'Онлайн-заявка з цього сайту зараз не надсилається, тому ваш номер нам не передано. Зв\'яжіться з нами напряму — так швидше:',
  stale: 'Збережену на цьому пристрої заявку не надіслано, тому ваш номер нам не передано. Зв\'яжіться з нами напряму:',
});

/**
 * Вигляд блоку «зв'яжіться напряму».
 * @param {'page'|'submit'|'stale'} reason
 * @param {{label?: string}|null} [status] результат getWorkStatus (R1), якщо є
 */
export function fallbackView(reason, status) {
  const hours = status && typeof status.label === 'string' && status.label ? status.label : `Графік: ${SCHEDULE_TEXT}`;
  return {
    kind: 'warn',
    text: FALLBACK_TEXT[reason] ?? FALLBACK_TEXT.submit,
    hours,
    links: FALLBACK_LINKS,
  };
}

/**
 * Відправка заявки з урахуванням хоста: на хості без Netlify Forms черга не чіпається.
 * @returns {Promise<{status: string, pending?: number}>} status 'fallback' — заявку не надіслано
 */
export async function submitLead({ hostname, queue, body }) {
  if (!canDeliverForms(hostname)) return { status: 'fallback' };
  return queue.submit(body);
}

/**
 * Старі заявки в черзі на хості без Netlify Forms не доставляться ніколи — прибираємо їх,
 * щоб не повторювати вічно. @returns {number} скільки заявок відкинуто (0 — показувати нічого)
 */
export function discardUndeliverable({ hostname, queue }) {
  if (canDeliverForms(hostname)) return 0;
  return queue.discard();
}
