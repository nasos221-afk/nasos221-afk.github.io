// Майстер підбору насоса: прості, консервативні та задокументовані формули.
// Результат завжди ОРІЄНТОВНИЙ — точний підбір робить інженер.

/** Межі введення (clamp) і значення за замовчуванням. */
export const LIMITS = Object.freeze({
  depth: { min: 0, max: 300, def: 30 }, // глибина / динамічний рівень води, м
  points: { min: 1, max: 30, def: 4 }, // кількість точок водорозбору
  height: { min: 0, max: 100, def: 6 }, // висота підйому над землею (будинок, бак), м
  area: { min: 20, max: 2000, def: 150 }, // опалювана площа, м²
});

/** Задачі. fields — які параметри питаємо на кроці 2. */
export const TASKS = Object.freeze({
  well: {
    title: 'Свердловина / колодязь',
    category: 'glubinnye',
    alternatives: [],
    fields: ['depth', 'points', 'height'],
  },
  drainage: {
    title: 'Дренаж / каналізація',
    category: 'fekalnye',
    alternatives: [],
    fields: ['depth', 'points', 'height'],
  },
  heating: {
    title: 'Опалення (циркуляція)',
    category: 'cirkulyacionnyy',
    alternatives: [],
    fields: ['area'],
  },
  boost: {
    title: 'Підвищення тиску',
    category: 'bustiernyie',
    alternatives: ['mnogostupenchatye'],
    fields: ['points', 'height'],
  },
  industry: {
    title: 'Промисловість / хімія',
    category: 'konsolnye',
    alternatives: ['mnogostupenchatye', 'himicheskie'],
    fields: ['depth', 'points', 'height'],
  },
});

// Константи формул.
export const FLOW_PER_POINT = 0.6; // м³/год на одну точку водорозбору (кран, душ, унітаз ...)
export const MIN_FLOW_WATER = 1.5; // м³/год — мінімум для водопостачання будинку
export const MIN_FLOW_DRAIN = 3; // м³/год — мінімум для дренажу/каналізації
export const PRESSURE_RESERVE = 30; // м (~3 бар) — робочий тиск у точці водорозбору
export const DRAIN_RESERVE = 3; // м — запас для безнапірного скидання стоків
export const PIPE_LOSS = 0.1; // втрати в трубах ≈ 10 % від довжини траси (оцінюємо як глибина + висота)
export const HEAT_PER_M2 = 0.1; // кВт/м² — питома тепловтрата
export const HEAT_DELTA_T = 20; // °C — різниця температур подачі/звороту
export const HEAT_HEAD_BASE = 2; // м — базовий напір циркуляційного насоса
export const HEAT_HEAD_PER_M2 = 0.03; // м на 1 м² площі (довша траса — більше втрат)
export const HEAT_HEAD_MAX = 12; // м — для великих систем потрібен інженерний розрахунок

/** Обмежує параметр межами LIMITS; нечислові значення -> значення за замовчуванням. */
export function clampParam(name, value) {
  const lim = LIMITS[name];
  if (!lim) throw new RangeError(`Unknown param: ${name}`);
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(',', '.').trim());
  if (value === '' || value === null || value === undefined || !Number.isFinite(n)) return lim.def;
  const v = name === 'points' ? Math.round(n) : n;
  return Math.min(lim.max, Math.max(lim.min, v));
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Розрахунок орієнтовної подачі Q (м³/год) і напору H (м).
 *
 * well, industry, boost (водопостачання):
 *   Q = max(MIN_FLOW_WATER, FLOW_PER_POINT × точки)
 *   H = (глибина + висота) × (1 + PIPE_LOSS) + PRESSURE_RESERVE
 *   (для boost глибина = 0: вода вже на рівні землі)
 * drainage:
 *   Q = max(MIN_FLOW_DRAIN, FLOW_PER_POINT × точки)
 *   H = (глибина + висота) × (1 + PIPE_LOSS) + DRAIN_RESERVE
 * heating (замкнена система, висота будинку на напір не впливає):
 *   P = площа × HEAT_PER_M2 (кВт);  Q = 0.86 × P / HEAT_DELTA_T
 *   H = min(HEAT_HEAD_MAX, HEAT_HEAD_BASE + HEAT_HEAD_PER_M2 × площа)
 * Подачу округлюємо до 0.1 вгору, напір — до цілого метра вгору (у бік запасу).
 *
 * @param {string} task
 * @param {Record<string, unknown>} [input]
 */
export function sizePump(task, input = {}) {
  const t = TASKS[task];
  if (!t) throw new RangeError(`Unknown task: ${task}`);
  const params = {};
  for (const f of t.fields) params[f] = clampParam(f, input[f]);

  let flow;
  let head;
  if (task === 'heating') {
    const powerKw = params.area * HEAT_PER_M2;
    flow = Math.max(0.5, (0.86 * powerKw) / HEAT_DELTA_T);
    head = Math.min(HEAT_HEAD_MAX, HEAT_HEAD_BASE + HEAT_HEAD_PER_M2 * params.area);
  } else {
    const depth = params.depth ?? 0;
    const lift = (depth + params.height) * (1 + PIPE_LOSS);
    if (task === 'drainage') {
      flow = Math.max(MIN_FLOW_DRAIN, FLOW_PER_POINT * params.points);
      head = lift + DRAIN_RESERVE;
    } else {
      flow = Math.max(MIN_FLOW_WATER, FLOW_PER_POINT * params.points);
      head = lift + PRESSURE_RESERVE;
    }
  }

  return {
    task,
    title: t.title,
    category: t.category,
    alternatives: [...t.alternatives],
    params,
    flow: round1(Math.ceil(flow * 10 - 1e-9) / 10),
    head: Math.ceil(head - 1e-9),
    approximate: true,
  };
}

/** Короткий опис для коментаря заявки (без персональних даних). */
export function describeResult(r) {
  const labels = { depth: 'глибина', points: 'точок', height: 'висота', area: 'площа' };
  const units = { depth: ' м', points: '', height: ' м', area: ' м²' };
  const p = Object.entries(r.params).map(([k, v]) => `${labels[k]} ${v}${units[k]}`).join(', ');
  return `Підбір: ${r.title}; ${p}. Орієнтовно: подача ${r.flow} м³/год, напір ${r.head} м.`;
}
