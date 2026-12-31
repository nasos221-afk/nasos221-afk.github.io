// Реальні дані компанії (з SPEC.md). Нічого не вигадувати: без цін, відгуків, знижок, гарантій.
import { withUtm } from './utm.js';

export const COMPANY = Object.freeze({
  name: 'ТОВ "ПВП НАСОСЕНЕРГОПРОМ"',
  brand: 'НЕП Насоси',
  site: 'https://nep.ua/',
});

/** Єдиний номер клієнта для дзвінків і месенджерів. */
export const PHONE_TEL = '+380974722555';
export const PHONE_DISPLAY = '097 47 22 555';

const tel = PHONE_TEL;
export const PHONES = Object.freeze([{ tel, display: PHONE_DISPLAY }]);

/** Номер для липкої кнопки «Подзвонити» (R11). */
export const STICKY_CALL_TEL = PHONE_TEL;

/** Чат у Viber з номером клієнта (збігається з viberChatLink(PHONE_TEL) — див. тест). */
export const VIBER_LINK = 'viber://chat?number=%2B380974722555';
/** Telegram за номером телефону клієнта. */
export const TELEGRAM_LINK = 'https://t.me/+380974722555';
/** Telegram-бот підбору насоса (продажі). */
export const TG_BOT_URL = 'https://t.me/Dodnep_bot';
export const TG_BOT_LABEL = '🤖 Підібрати насос у Telegram';

export const EMAIL = 'nasos221@gmail.com';
/** Лише місто: вулична адреса на сайті не публікується (рішення власника). */
export const CITY = 'м. Івано-Франківськ';
export const SCHEDULE_TEXT = 'Пн–Пт 8:30–17:00, Сб–Нд вихідний';

/** Instagram бренду (дві «m» у кінці). */
export const INSTAGRAM_URL = 'https://www.instagram.com/nasosenergopromm/';
export const INSTAGRAM_LABEL = 'Instagram @nasosenergopromm';

export const SOCIAL = Object.freeze([
  { id: 'facebook', title: 'Facebook', url: 'https://www.facebook.com/nasosenergoprom/' },
  { id: 'instagram', title: 'Instagram', url: INSTAGRAM_URL },
]);

export const CATEGORIES = Object.freeze([
  { id: 'aktsii', title: 'Акції', url: 'https://nep.ua/index.php?route=product/special', highlight: true },
  { id: 'glubinnye', title: 'Глибинні насоси', url: 'https://nep.ua/glubinnye' },
  { id: 'fekalnye', title: 'Фекально-дренажні', url: 'https://nep.ua/fekalnye' },
  { id: 'cirkulyacionnyy', title: 'Циркуляційні', url: 'https://nep.ua/cirkulyacionnyy' },
  { id: 'bustiernyie', title: 'Бустерні станції', url: 'https://nep.ua/bustiernyie-stancii' },
  { id: 'konsolnye', title: 'Консольні', url: 'https://nep.ua/konsolnye' },
  { id: 'mnogostupenchatye', title: 'Багатоступінчасті', url: 'https://nep.ua/mnogostupenchatye' },
  { id: 'himicheskie', title: 'Хімічні', url: 'https://nep.ua/pishchevye-vakuumnye-shesterenchatye-odnovintovye' },
  { id: 'generatory', title: 'Генератори', url: 'https://nep.ua/generatory' },
  { id: 'all', title: 'Усі насоси', url: 'https://nep.ua/nasosy' },
]);

export const BRANDS = Object.freeze(['PENTAX', 'NEP', 'DAB', 'WILO', 'Lowara', 'Grundfos', 'Calpeda', 'Pedrollo', 'SAER', 'Speroni']);

/** @param {string} id */
export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) ?? null;
}

/** Посилання на категорію з UTM; campaign — розділ застосунку (catalog, quiz ...). */
export function categoryLink(id, campaign = 'catalog') {
  const c = getCategory(id);
  return c ? withUtm(c.url, campaign) : withUtm('https://nep.ua/nasosy', campaign);
}

/**
 * Посилання для плитки бренду. Окремих URL брендів у SPEC немає, тому ведемо на «Усі насоси»
 * з utm_campaign=brands.
 */
export function brandLink() {
  return withUtm('https://nep.ua/nasosy', 'brands');
}

// Поради з вибору та купівлі (без цін, гарантій, термінів і обіцянок).
// product — що підставляємо в коментар заявки при натисканні «Отримати ціну».
export const TIPS = Object.freeze([
  {
    title: 'Як вибрати насос для свердловини',
    text: 'Потрібні глибина свердловини, динамічний рівень води, діаметр обсадної труби та дебіт — зазвичай вони є в паспорті свердловини. Насос має поміститися в трубу й не перевищувати дебіт.',
    product: 'насос для свердловини',
  },
  {
    title: 'Дренажний чи фекальний насос',
    text: 'Для відносно чистої та злегка забрудненої води (підвал, приямок, дощова вода) — дренажний. Для стоків із твердими включеннями — фекальний, часто з подрібнювачем.',
    product: 'дренажний / фекальний насос',
  },
  {
    title: 'Циркуляційний насос для опалення',
    text: 'Підбирають за площею будинку, кількістю контурів і довжиною труб. Для теплої підлоги й радіаторів інколи потрібні окремі насоси.',
    product: 'циркуляційний насос для опалення',
  },
  {
    title: 'Насосна станція чи окремий насос',
    text: 'Станція — це насос, гідроакумулятор і автоматика в одному комплекті: зручно для колодязя чи підвищення тиску. Глибинний насос потрібен, коли вода глибоко.',
    product: 'насосна станція / насос',
  },
  {
    title: 'Чому «із запасом» — не завжди краще',
    text: 'Занадто потужний насос частіше вмикається, споживає більше електроенергії та може осушити свердловину. Краще підбирати за розрахунком подачі й напору.',
    product: 'насос за розрахунком',
  },
  {
    title: 'Навіщо підбір інженером',
    text: 'Інженер врахує параметри свердловини, трас, кількість точок водорозбору й бажаний тиск та запропонує кілька варіантів різних брендів під ваше завдання.',
    product: 'підбір насоса інженером',
  },
  {
    title: 'Насос для підвищення тиску',
    text: 'Якщо тиск у мережі слабкий, допоможе бустерна станція. Для багатоповерхових будинків і виробництва часто обирають багатоступінчасті насоси.',
    product: 'бустерна станція / підвищення тиску',
  },
]);
