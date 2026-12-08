// Статус роботи «зараз працюємо / відкриємось ...» у часовому поясі Europe/Kyiv.
// Розрахунок через Intl, тож перехід на літній/зимовий час (DST) враховується автоматично.

export const TIME_ZONE = 'Europe/Kyiv';

const OPEN = 8 * 60 + 30; // 08:30
const CLOSE = 17 * 60; // 17:00

/** Графік: день тижня (1 = Пн ... 7 = Нд) -> [відкриття, закриття] у хвилинах від півночі. */
export const SCHEDULE = Object.freeze({
  1: [OPEN, CLOSE],
  2: [OPEN, CLOSE],
  3: [OPEN, CLOSE],
  4: [OPEN, CLOSE],
  5: [OPEN, CLOSE],
});

const WEEKDAYS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
// Знахідний відмінок: «у понеділок», «у середу», «у п'ятницю».
const WEEKDAY_ACC = ['', 'понеділок', 'вівторок', 'середу', 'четвер', "п'ятницю", 'суботу', 'неділю'];

const formatters = new Map();
function formatter(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Календарні частини дати в заданому часовому поясі. */
export function zonedParts(date, timeZone = TIME_ZONE) {
  const out = {};
  for (const p of formatter(timeZone).formatToParts(date)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    weekday: WEEKDAYS[out.weekday],
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
  };
}

/** Зсув часового поясу (мс) у момент ts. */
function offsetAt(ts, timeZone) {
  const p = zonedParts(new Date(ts), timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (ts - (((ts % 1000) + 1000) % 1000));
}

/** Перетворює «настінний» час у поясі timeZone на UTC-момент. */
export function zonedTimeToDate(year, month, day, hour, minute, timeZone = TIME_ZONE) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const off1 = offsetAt(guess, timeZone);
  let ts = guess - off1;
  const off2 = offsetAt(ts, timeZone);
  if (off2 !== off1) ts = guess - off2;
  return new Date(ts);
}

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** «через 1 год 5 хв» */
export function formatDuration(minutes) {
  const m = Math.max(0, Math.ceil(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `через ${rest} хв`;
  return rest ? `через ${h} год ${rest} хв` : `через ${h} год`;
}

/**
 * @param {Date} [now]
 * @param {{schedule?: Record<number, [number, number]>, timeZone?: string}} [opts]
 * @returns {{open: boolean, closesAt: string|null, nextOpen: Date|null, minutesToOpen: number|null, nextOpenText: string, label: string}}
 */
export function getWorkStatus(now = new Date(), opts = {}) {
  const schedule = opts.schedule ?? SCHEDULE;
  const timeZone = opts.timeZone ?? TIME_ZONE;
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new TypeError('Invalid date');

  const p = zonedParts(now, timeZone);
  const nowMin = p.hour * 60 + p.minute;
  const today = schedule[p.weekday];
  if (today && nowMin >= today[0] && nowMin < today[1]) {
    const closesAt = hhmm(today[1]);
    return { open: true, closesAt, nextOpen: null, minutesToOpen: null, nextOpenText: '', label: `Зараз працюємо · до ${closesAt}` };
  }

  for (let i = 0; i <= 7; i++) {
    const cal = new Date(Date.UTC(p.year, p.month - 1, p.day + i));
    const wd = cal.getUTCDay() || 7;
    const slot = schedule[wd];
    if (!slot || (i === 0 && nowMin >= slot[0])) continue;
    const nextOpen = zonedTimeToDate(
      cal.getUTCFullYear(), cal.getUTCMonth() + 1, cal.getUTCDate(),
      Math.floor(slot[0] / 60), slot[0] % 60, timeZone,
    );
    const minutesToOpen = Math.ceil((nextOpen.getTime() - now.getTime()) / 60000);
    const at = `о ${hhmm(slot[0])}`;
    let when;
    if (i === 0) when = `сьогодні ${at}`;
    else if (i === 1) when = `завтра ${at}`;
    else when = `у ${WEEKDAY_ACC[wd]} ${at}`;
    let label = `Відкриємось ${when}`;
    if (minutesToOpen < 12 * 60) label += ` (${formatDuration(minutesToOpen)})`;
    return { open: false, closesAt: null, nextOpen, minutesToOpen, nextOpenText: when, label };
  }
  return { open: false, closesAt: null, nextOpen: null, minutesToOpen: null, nextOpenText: '', label: 'Зараз не працюємо' };
}

/**
 * Заголовок форми поза робочим часом (C2): «Зараз не працюємо. Залиште номер — передзвонимо у понеділок о 08:30.»
 * У робочий час — ''.
 * @param {ReturnType<typeof getWorkStatus>} status
 */
export function closedLeadNotice(status) {
  if (!status || status.open) return '';
  return status.nextOpenText
    ? `Зараз не працюємо. Залиште номер — передзвонимо ${status.nextOpenText}.`
    : 'Зараз не працюємо. Залиште номер — передзвонимо в робочий час.';
}

/**
 * Підказка для форми зворотного дзвінка поза робочим часом (R13). У робочий час — ''.
 * @param {ReturnType<typeof getWorkStatus>} status
 */
export function callbackNotice(status) {
  if (!status || status.open) return '';
  return status.nextOpenText
    ? `Передзвонимо в робочий час: ${status.nextOpenText}.`
    : 'Передзвонимо в робочий час.';
}

/**
 * Рядок під кнопкою заявки на сторінках калькуляторів. Без обіцянок хвилин.
 * Якщо статус невідомий (помилка Intl) — ''.
 * @param {ReturnType<typeof getWorkStatus>|null|undefined} status
 */
export function calcHoursNotice(status) {
  if (!status) return '';
  return status.open
    ? 'Передзвонимо протягом робочого дня'
    : 'Зараз неробочий час. Залиште номер — передзвонимо в Пн–Пт з 8:30';
}
