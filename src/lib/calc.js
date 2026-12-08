// Онлайн-калькулятори (/kalkuliatory/): чиста логіка без DOM. Прості, консервативні та задокументовані формули.
// Результат завжди ОРІЄНТОВНИЙ — точний підбір робить менеджер.

/** Межі введення (clamp) і значення за замовчуванням. */
export const CALC_LIMITS = Object.freeze({
  level: { min: 0, max: 300, def: 30 }, // глибина / динамічний рівень води, м
  height: { min: 0, max: 100, def: 6 }, // висота будинку / підйому над землею, м
  pipe: { min: 0, max: 1000, def: 30 }, // довжина трубопроводу, м
  pressure: { min: 0, max: 6, def: 2.5 }, // потрібний тиск у кранах, бар
  simultaneous: { min: 1, max: 100, def: 3 }, // скільки точок працюють одночасно
  power: { min: 0.1, max: 30, def: 1.1 }, // потужність двигуна насоса, кВт
});

/** Максимальна кількість точок одного типу. */
export const POINTS_MAX = 20;

// Константи формул.
export const M_PER_BAR = 10.2; // 1 бар ≈ 10,2 м водяного стовпа
export const PIPE_LOSS = 0.1; // втрати в трубах ≈ 10 % від довжини трубопроводу (спрощено)

/** Типові витрати точок водорозбору, л/хв (орієнтовно; фактичні залежать від змішувачів і лійок). */
export const DRAW_POINTS = Object.freeze({
  tap: { title: 'Кран (мийка, умивальник)', lpm: 6, def: 2 },
  shower: { title: 'Душ', lpm: 9, def: 1 },
  toilet: { title: 'Унітаз', lpm: 6, def: 1 },
  washer: { title: 'Пральна машина', lpm: 8, def: 1 },
  garden: { title: 'Полив (шланг)', lpm: 15, def: 0 },
});

/** Коефіцієнти пускової потужності для генератора (консервативно, орієнтовно). */
export const START_TYPES = Object.freeze({
  direct: { title: 'прямий пуск', factor: 3 },
  soft: { title: 'плавний пуск', factor: 2 },
  vfd: { title: 'частотний перетворювач', factor: 1.5 },
});
export const PHASES = Object.freeze([1, 3]);
export const GEN_COS_PHI = 0.8; // типовий коефіцієнт потужності генератора: кВА = кВт / 0,8

/** Число з поля вводу (кома як десятковий роздільник); порожнє/нечислове -> NaN. */
export function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || value.trim() === '') return NaN;
  return Number(value.replace(',', '.').trim());
}

/** Обмежує значення межами; нечислове -> def. */
export function clampTo(value, { min, max, def }, { integer = false } = {}) {
  let n = toNumber(value);
  if (!Number.isFinite(n)) return def;
  if (integer) n = Math.round(n);
  return Math.min(max, Math.max(min, n));
}

export const clampCalc = (name, value) => {
  const lim = CALC_LIMITS[name];
  if (!lim) throw new RangeError(`Unknown param: ${name}`);
  return clampTo(value, lim, { integer: name === 'simultaneous' });
};

const obj = (x) => (x && typeof x === 'object' ? x : {});
const round1 = (n) => Math.round(n * 10) / 10;
const ceil1 = (n) => Math.ceil(Math.round(n * 1000) / 100) / 10; // вгору до 0,1 без похибок float
const ceilHalf = (n) => Math.ceil(Math.round(n * 1000) / 500) / 2; // вгору до 0,5
const fmt = (n) => String(round1(n)).replace('.', ',');

/**
 * Напір насоса, м: H = рівень + висота + тиск × 10,2 + 10 % довжини труби. Округлення вгору до цілого метра.
 */
export function pumpHead(input) {
  const v = obj(input);
  const level = clampCalc('level', v.level);
  const height = clampCalc('height', v.height);
  const pipe = clampCalc('pipe', v.pipe);
  const pressure = clampCalc('pressure', v.pressure);
  const pressureM = round1(pressure * M_PER_BAR);
  const lossM = round1(pipe * PIPE_LOSS);
  const head = Math.ceil(Math.round((level + height + pressureM + lossM) * 100) / 100);
  return {
    params: { level, height, pipe, pressure },
    head,
    valueText: `${head} м`,
    lines: [
      `Підйом води з рівня: ${fmt(level)} м`,
      `Висота будинку / підйому: ${fmt(height)} м`,
      `Тиск у кранах ${fmt(pressure)} бар × 10,2: ${fmt(pressureM)} м`,
      `Втрати в трубах (≈10 % від ${fmt(pipe)} м): ${fmt(lossM)} м`,
    ],
    summary: `Підбір насоса: напір ≈ ${head} м (рівень ${fmt(level)} м, підйом ${fmt(height)} м, труба ${fmt(pipe)} м, ${fmt(pressure)} бар)`,
    approximate: true,
  };
}

/**
 * Подача, м³/год: сума витрат точок, що працюють одночасно (беремо найбільші — з запасом).
 * counts: { tap: 2, shower: 1, ... }; simultaneous — скільки точок відкриті водночас.
 */
export function pumpFlow(counts, simultaneous) {
  const c = obj(counts);
  const qty = Object.fromEntries(Object.entries(DRAW_POINTS).map(([id, p]) =>
    [id, clampTo(c[id], { min: 0, max: POINTS_MAX, def: p.def }, { integer: true })]));
  const flows = Object.entries(qty).flatMap(([id, n]) => Array(n).fill(DRAW_POINTS[id].lpm)).sort((a, b) => b - a);
  const total = flows.length;
  const sim = total ? Math.min(total, clampCalc('simultaneous', simultaneous)) : 0;
  const lpm = flows.slice(0, sim).reduce((s, x) => s + x, 0);
  const lpmAll = flows.reduce((s, x) => s + x, 0);
  const flow = ceil1((lpm * 60) / 1000);
  return {
    params: { ...qty, simultaneous: sim },
    total,
    lpm,
    lpmAll,
    flow,
    valueText: `${fmt(flow)} м³/год`,
    lines: total ? [
      `Точок водорозбору: ${total}, одночасно: ${sim}`,
      `Витрата одночасно відкритих точок: ${lpm} л/хв`,
      `Якщо відкрити всі точки: ${lpmAll} л/хв (${fmt(ceil1((lpmAll * 60) / 1000))} м³/год)`,
    ] : ['Додайте хоча б одну точку водорозбору.'],
    summary: `Підбір насоса: подача ≈ ${fmt(flow)} м³/год (точок ${total}, одночасно ${sim})`,
    approximate: true,
  };
}

/**
 * Потужність генератора, кВт: P двигуна × коефіцієнт пуску, вгору до 0,5 кВт; кВА = кВт / 0,8.
 */
export function generatorPower(input) {
  const v = obj(input);
  const power = clampCalc('power', v.power);
  const phase = PHASES.includes(Number(v.phase)) ? Number(v.phase) : 1;
  const start = typeof v.start === 'string' && Object.hasOwn(START_TYPES, v.start) ? v.start : 'direct';
  const { factor, title } = START_TYPES[start];
  const kw = ceilHalf(power * factor);
  const kva = ceilHalf(kw / GEN_COS_PHI);
  const phaseText = phase === 3 ? 'трифазний (380 В)' : 'однофазний (220 В)';
  return {
    params: { power, phase, start },
    kw,
    kva,
    valueText: `${fmt(kw)} кВт`,
    lines: [
      `Двигун ${fmt(power)} кВт × ${fmt(factor)} (${title}) = ${fmt(power * factor)} кВт`,
      `Округлено вгору: ${fmt(kw)} кВт, або близько ${fmt(kva)} кВА`,
      `Генератор: ${phaseText}, як і насос`,
    ],
    summary: `Підбір генератора: від ${fmt(kw)} кВт для насоса ${fmt(power)} кВт, ${phase === 3 ? '3 фази' : '1 фаза'}, ${title}`,
    approximate: true,
  };
}

/** Посилання на заявку з підсумком розрахунку (відкриває форму з коментарем). */
export const calcLeadHref = (summary) => `/#lead?product=${encodeURIComponent(String(summary ?? '').toWellFormed())}`;

/** Калькулятори за ідентифікатором сторінки: значення полів форми -> результат. */
export const CALCS = Object.freeze({
  head: (v) => pumpHead(v),
  flow: (v) => pumpFlow(v, obj(v).simultaneous),
  generator: (v) => generatorPower(v),
});
