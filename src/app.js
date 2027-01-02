// DOM-логіка застосунку. Уся бізнес-логіка — у src/lib/*. Жодного innerHTML.
import { getWorkStatus, callbackNotice, closedLeadNotice } from './lib/hours.js';
import { TASKS, LIMITS, sizePump, describeResult } from './lib/quiz.js';
import {
  validateLead, encodeLead, normalizeSource, priceRequestComment, shouldPrefillComment, LEAD_STATUS_TEXT as STATUS_TEXT, leadSentText, leadResultView,
} from './lib/lead.js';
import { createLeadQueue } from './lib/queue.js';
import { canDeliverForms, fallbackView, submitLead, discardUndeliverable } from './lib/delivery.js';
import { createAnalytics } from './lib/analytics.js';
import { withUtm } from './lib/utm.js';
import { createRefStore, withRef } from './lib/ref.js';
import { createContactMemory } from './lib/remember.js';
import { GA_MEASUREMENT_ID } from './lib/config.js';
import { createInstallHint } from './lib/install.js';
import {
  PHONES, PHONE_TEL, STICKY_CALL_TEL, VIBER_LINK, TELEGRAM_LINK, TG_BOT_URL, TG_BOT_LABEL, INSTAGRAM_URL, INSTAGRAM_LABEL, EMAIL, CITY, SCHEDULE_TEXT, SOCIAL, CATEGORIES, BRANDS, TIPS,
  getCategory, categoryLink, brandLink,
} from './lib/data.js';

const $ = (id) => document.getElementById(id);

function safeStorage() {
  try {
    const k = '__nep_test__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return null;
  }
}

/** createElement з textContent і атрибутами. */
function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  if (text != null) node.textContent = text;
  return node;
}

const storage = safeStorage();
// R15: реферальний код співробітника з ?ref=.
const refStore = createRefStore({ storage });
refStore.capture(location.href);
const contactMemory = createContactMemory({ storage });
const analytics = createAnalytics({ storage, win: window, getRef: () => refStore.get() });
const queue = createLeadQueue({
  storage: storage ?? undefined,
  fetchFn: (...a) => window.fetch(...a),
  endpoint: '/',
  isOnline: () => navigator.onLine !== false,
});

// Дзеркало без Netlify Forms (GitHub Pages): заявку не надсилаємо, а даємо прямі контакти.
const HOSTNAME = location.hostname;
const DELIVERABLE = canDeliverForms(HOSTNAME);

// ---------- R1: статус роботи ----------
let workStatus = null;
function renderStatus() {
  const node = $('work-status');
  try {
    workStatus = getWorkStatus(new Date());
    node.textContent = workStatus.label;
    node.classList.toggle('open', workStatus.open);
  } catch {
    workStatus = null;
    node.textContent = `Графік: ${SCHEDULE_TEXT}`;
  }
  renderOpenState(workStatus);
}

/**
 * C2/C3: у робочий час головна кнопка — дзвінок і видно блок «Потрібен насос?»;
 * поза ним головна кнопка веде до форми, а під номером — коли відкриємось. Заявку приймаємо завжди.
 */
function renderOpenState(status) {
  const closed = Boolean(status && !status.open);
  const when = closed && status.nextOpenText ? `Відкриємось ${status.nextOpenText}` : '';

  $('urgent').hidden = closed;

  const main = $('call-main');
  main.classList.toggle('is-closed', closed);
  // Без Netlify Forms форми немає — головна кнопка завжди дзвінок (без «Замовити дзвінок»).
  if (closed && DELIVERABLE) {
    main.setAttribute('href', '#lead');
    main.dataset.leadSource = 'home';
    delete main.dataset.track;
    $('call-main-title').textContent = 'Замовити дзвінок';
    $('call-main-sub').textContent = when || 'Передзвонимо в робочий час';
  } else {
    main.setAttribute('href', `tel:${PHONE_TEL}`);
    delete main.dataset.leadSource;
    main.dataset.track = 'call_click';
    $('call-main-title').textContent = 'Подзвонити';
    $('call-main-sub').textContent = PHONES[0].display;
  }

  $('sticky-call-label').hidden = closed;
  $('sticky-call-sub').hidden = !when;
  $('sticky-call-sub').textContent = when;

  // R13/C2: поза робочим часом форма попереджає, коли передзвонимо.
  const notice = DELIVERABLE ? closedLeadNotice(status) : '';
  $('lead-hours').textContent = notice;
  $('lead-hours').hidden = !notice;
  if (!DELIVERABLE) renderDirect();
}

/** R12: відкриває форму заявки з контекстом (source + текст у коментарі). */
function openLead(source, comment) {
  $('lead-source').value = normalizeSource(source);
  if (comment) $('lead-comment').value = comment.slice(0, 1000);
  if (location.hash !== '#lead') location.hash = '#lead';
  else $('lead').scrollIntoView();
  // Номер — головне поле; якщо він уже запам'ятований, фокус на кнопку відправки.
  ($('lead-phone').value ? $('lead-submit') : $('lead-phone')).focus({ preventScroll: true });
}

/** «Отримати ціну» зі статичних SEO-сторінок: /#lead?product=<назва> -> форма з коментарем (source catalog). */
function openLeadFromHash() {
  const m = /^#lead\?(.*)$/.exec(location.hash);
  if (!m) return;
  const product = new URLSearchParams(m[1]).get('product');
  history.replaceState(null, '', `${location.pathname}${location.search}#lead`);
  // Не затираємо те, що користувач уже написав (чи текст квізу); замінюємо лише порожнє або попередній автотекст.
  const comment = product && shouldPrefillComment($('lead-comment').value) ? priceRequestComment(product) : '';
  openLead('catalog', comment);
}

// ---------- Аналітика кліків ----------
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element)) return;
  const opener = e.target.closest('[data-lead-source]');
  if (opener) {
    e.preventDefault();
    openLead(opener.dataset.leadSource, opener.dataset.leadComment);
  }
  const target = e.target.closest('[data-track]');
  if (!target) return;
  const params = {};
  if (target.dataset.category) params.category = target.dataset.category;
  if (target.dataset.source) params.source = target.dataset.source;
  analytics.track(target.dataset.track, params);
});

// ---------- R2: квіз ----------
const FIELD_META = {
  depth: { label: 'Глибина / рівень води, м', hint: 'Для свердловини — динамічний рівень, для дренажу — глибина приямку.' },
  points: { label: 'Кількість точок водорозбору', hint: 'Крани, душ, унітаз, пральна машина тощо.' },
  height: { label: 'Висота підйому над землею, м', hint: 'Висота будинку до найвищої точки або бака.' },
  area: { label: 'Опалювана площа, м²', hint: '' },
};

const quiz = { step: 1, task: null, result: null };

function renderTasks() {
  const box = $('quiz-tasks');
  for (const [id, t] of Object.entries(TASKS)) {
    const label = el('label', { class: 'choice' });
    label.append(el('input', { type: 'radio', name: 'task', value: id }), el('span', {}, t.title));
    box.append(label);
  }
}

function renderFields(taskId) {
  const box = $('quiz-fields');
  box.replaceChildren();
  for (const f of TASKS[taskId].fields) {
    const lim = LIMITS[f];
    const meta = FIELD_META[f];
    const id = `q-${f}`;
    const wrap = el('div', { class: 'field' });
    wrap.append(
      el('label', { for: id }, meta.label),
      el('input', {
        id, name: f, type: 'number', inputmode: 'decimal', min: lim.min, max: lim.max,
        step: f === 'points' ? 1 : 'any', value: lim.def, required: true,
        'aria-describedby': meta.hint ? `${id}-hint` : null,
      }),
    );
    if (meta.hint) wrap.append(el('p', { class: 'muted small', id: `${id}-hint` }, `${meta.hint} Від ${lim.min} до ${lim.max}.`));
    box.append(wrap);
  }
}

function showStep(n) {
  quiz.step = n;
  for (const s of document.querySelectorAll('#quiz-form .step')) s.hidden = Number(s.dataset.step) !== n;
  $('quiz-progress').textContent = `Крок ${n} з 3`;
  $('quiz-back').hidden = n === 1;
  $('quiz-next').hidden = n === 3;
  $('quiz-next').textContent = n === 2 ? 'Розрахувати' : 'Далі';
}

function renderResult(r) {
  const cat = getCategory(r.category);
  $('res-category').textContent = cat ? cat.title : '';
  $('res-flow').textContent = String(r.flow).replace('.', ',');
  $('res-head').textContent = String(r.head);
  $('res-link').href = categoryLink(r.category, 'quiz');
  const alt = r.alternatives.map((a) => getCategory(a)?.title).filter(Boolean);
  $('res-alt').hidden = alt.length === 0;
  $('res-alt').textContent = alt.length ? `Також можуть підійти: ${alt.join(', ')}.` : '';
}

function initQuiz() {
  renderTasks();
  const form = $('quiz-form');
  form.addEventListener('change', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.name === 'task') $('quiz-task-error').hidden = true;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (quiz.step === 1) {
      const checked = form.querySelector('input[name="task"]:checked');
      if (!checked || !TASKS[checked.value]) {
        $('quiz-task-error').hidden = false;
        return;
      }
      if (quiz.task !== checked.value) renderFields(checked.value);
      quiz.task = checked.value;
      showStep(2);
      form.querySelector('#quiz-fields input')?.focus();
    } else if (quiz.step === 2) {
      const values = {};
      for (const f of TASKS[quiz.task].fields) values[f] = form.elements.namedItem(f)?.value;
      quiz.result = sizePump(quiz.task, values);
      // Показуємо користувачу фактично використані (обмежені) значення.
      for (const [k, v] of Object.entries(quiz.result.params)) {
        const input = form.elements.namedItem(k);
        if (input) input.value = String(v);
      }
      renderResult(quiz.result);
      showStep(3);
      $('quiz-result').focus();
      analytics.track('quiz_done', { task: quiz.task, category: quiz.result.category });
    }
  });
  $('quiz-back').addEventListener('click', () => showStep(Math.max(1, quiz.step - 1)));
  $('quiz-restart').addEventListener('click', () => {
    form.reset();
    quiz.task = null;
    quiz.result = null;
    showStep(1);
    form.querySelector('input[name="task"]')?.focus();
  });
  $('res-offer').addEventListener('click', () => {
    if (!quiz.result) return;
    openLead('quiz', describeResult(quiz.result));
  });
  $('res-link').addEventListener('click', () => analytics.track('catalog_click', { section: 'quiz' }));
  showStep(1);
}

// ---------- R3: заявка ----------
function setLeadStatus(kind, text, { callButton = false } = {}) {
  const box = $('lead-status');
  box.hidden = false;
  box.className = `form-status ${kind}`;
  box.replaceChildren(el('p', {}, text));
  // R14: після успішної заявки — кнопка дзвінка для термінових випадків.
  if (callButton) {
    box.append(el('a', {
      class: 'btn btn-call btn-block', id: 'lead-success-call', href: `tel:${STICKY_CALL_TEL}`, 'data-track': 'call_click', 'data-source': 'lead',
    }, 'Терміново? Подзвонити'));
    box.append(el('a', {
      class: 'btn btn-viber btn-block', id: 'lead-success-viber', href: VIBER_LINK, 'data-track': 'viber_click',
    }, 'Написати у Viber'));
  }
  // Після успішної заявки — запрошення підписатися на поради в Instagram.
  if (kind === 'ok') {
    box.append(el('a', {
      class: 'btn btn-telegram btn-block', id: 'lead-success-tg', href: TG_BOT_URL, target: '_blank', rel: 'noopener',
      'data-track': 'telegram_click', 'data-source': 'bot_lead',
    }, TG_BOT_LABEL));
    box.append(el('a', {
      class: 'btn btn-secondary btn-block', id: 'lead-success-instagram', href: INSTAGRAM_URL, target: '_blank', rel: 'noopener',
    }, 'Підписуйтесь на поради в Instagram'));
  }
  // R2-6: після успішної заявки — підказка встановлення (один раз), якщо браузер її дозволяє.
  if (kind === 'ok' && installHint.shouldShow({ hasPrompt: Boolean(deferredInstall), standalone: isStandalone() })) {
    installHint.markShown();
    const btn = el('button', { type: 'button', class: 'btn btn-secondary btn-block', id: 'lead-install' }, 'Встановити застосунок — щоб швидко зв\'язатися наступного разу');
    btn.addEventListener('click', () => { promptInstall().catch(() => {}); btn.remove(); });
    box.append(btn);
  }
  // C1: панель повністю видима над нижньою панеллю (scroll-margin у CSS враховує її висоту).
  requestAnimationFrame(() => box.scrollIntoView({ block: 'end', behavior: 'instant' }));
}

/** Блок «зв'яжіться напряму» (заявку не надіслано): текст, графік (R1) і кнопки контактів. */
function fallbackNodes(reason, idPrefix) {
  const view = fallbackView(reason, workStatus);
  const nodes = [el('p', {}, view.text)];
  for (const l of view.links) {
    nodes.push(el('a', {
      class: `btn ${l.cls} btn-block`, id: `${idPrefix}-${l.key}`, href: l.href,
      ...(l.external ? { target: '_blank', rel: 'noopener' } : {}),
      'data-track': l.track, 'data-source': l.source,
    }, l.text));
  }
  nodes.push(el('p', { class: 'muted small' }, view.hours));
  return { kind: view.kind, nodes };
}

// Хост без Netlify Forms: замість форми й обіцянки «передзвонимо» — одразу прямі контакти.
let directReason = 'page';
function renderDirect() {
  const box = $('lead-direct');
  const { kind, nodes } = fallbackNodes(directReason, 'lead-fallback');
  box.className = `form-status ${kind}`;
  box.replaceChildren(...nodes);
  box.hidden = false;
}

function initDirectContacts() {
  if (DELIVERABLE) return;
  $('lead-form').hidden = true;
  $('lead-intro').hidden = true;
  $('lead-title').textContent = 'Зв\'яжіться з нами';
  $('home-lead-text').textContent = 'Насоси й генератори з доставкою по всій Україні. Скажіть, яка задача, і ми назвемо модель.';
  for (const a of document.querySelectorAll('[data-lead-source]')) {
    if (a.textContent.trim() === 'Замовити дзвінок') a.textContent = 'Написати нам';
  }
}

function showLeadFallback() {
  directReason = 'submit';
  renderDirect();
  const box = $('lead-direct');
  requestAnimationFrame(() => box.scrollIntoView({ block: 'end', behavior: 'instant' }));
}

/** Збережені заявки, які з цього хоста не доставляться: прибираємо й один раз кажемо про це. */
function discardStaleQueue() {
  let dropped = 0;
  try { dropped = discardUndeliverable({ hostname: HOSTNAME, queue }); } catch { return; }
  if (!dropped) return;
  const { nodes } = fallbackNodes('stale', 'queue-fallback');
  $('queue-notice').replaceChildren(...nodes);
  $('queue-notice').hidden = false;
  analytics.track('lead_fallback', { status: 'stale' });
}

function sentText() {
  return leadSentText(callbackNotice(workStatus));
}

function showErrors(errors) {
  for (const f of ['phone', 'consent']) {
    const msg = errors[f] ?? '';
    $(`err-${f}`).textContent = msg;
    $(`lead-${f}`).setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  const first = ['phone', 'consent'].find((f) => errors[f]);
  if (first) $(`lead-${first}`).focus();
}

function fillRemembered() {
  const saved = contactMemory.load();
  $('lead-forget').hidden = !saved;
  if (!saved) return;
  if (!$('lead-phone').value) $('lead-phone').value = saved.phone;
  if (!$('lead-name').value) $('lead-name').value = saved.name;
}

function initLead() {
  const form = $('lead-form');
  const btn = $('lead-submit');
  let sending = false;
  fillRemembered();
  $('lead-forget').addEventListener('click', () => {
    contactMemory.clear();
    $('lead-phone').value = '';
    $('lead-name').value = '';
    $('lead-forget').hidden = true;
    $('lead-phone').focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const fd = new FormData(form);
    const raw = {
      name: fd.get('name'), phone: fd.get('phone'), comment: fd.get('comment'),
      consent: $('lead-consent').checked, 'bot-field': fd.get('bot-field'), source: fd.get('source'), ref: refStore.get(),
    };
    const v = validateLead(raw);
    showErrors(v.errors);
    if (!v.ok) return;
    if (!DELIVERABLE) {
      // Хост без Netlify Forms: без черги й без «Дякуємо» — лише прямі контакти. Введене лишаємо у формі.
      showLeadFallback();
      if (!v.isBot) analytics.track('lead_fallback', { status: 'submit', source: v.data.source });
      return;
    }
    if (v.isBot) {
      setLeadStatus('ok', sentText()); // ботам — тиха «успішна» відповідь без відправки
      return;
    }
    sending = true;
    btn.disabled = true;
    btn.textContent = 'Надсилаємо…';
    try {
      const r = await submitLead({ hostname: HOSTNAME, queue, body: encodeLead(v.data) });
      const view = leadResultView(r.status, callbackNotice(workStatus));
      setLeadStatus(view.kind, view.text, { callButton: view.callButton });
      if (r.status === 'sent' || r.status === 'queued') {
        analytics.track(r.status === 'sent' ? 'lead_submit' : 'lead_queued', { status: r.status });
        const remember = $('lead-remember').checked;
        if (remember) contactMemory.save(v.data);
        else contactMemory.clear();
        form.reset();
        $('lead-remember').checked = remember;
        fillRemembered();
      }
    } catch {
      setLeadStatus('err', STATUS_TEXT.failed, { callButton: true });
    } finally {
      sending = false;
      btn.disabled = false;
      btn.textContent = 'Надіслати заявку';
    }
  });
}

function showQueueNotice(dropped) {
  if (!dropped) return;
  $('queue-notice-text').textContent = dropped === 1
    ? 'Одну збережену заявку не надіслано: вона застаріла або пошкоджена й видалена. Якщо ви чекаєте дзвінка — подзвоніть нам.'
    : `Збережені заявки (${dropped}) не надіслано: вони застарілі або пошкоджені й видалені. Якщо ви чекаєте дзвінка — подзвоніть нам.`;
  $('queue-notice').hidden = false;
}

async function flushQueue() {
  if (!DELIVERABLE || queue.pending() === 0) return;
  const r = await queue.flush();
  showQueueNotice(r.dropped);
  if (r.sent > 0 && r.pending === 0) setLeadStatus('ok', `Збережену заявку надіслано. ${sentText()}`, { callButton: true });
  else if (r.pending > 0) setLeadStatus('warn', `Заявок у черзі: ${r.pending}. Надішлемо, щойно з'явиться інтернет.`);
}

// ---------- R4: каталог ----------
function renderCatalog() {
  // R12: кожна плитка — посилання на nep.ua + кнопка «Отримати ціну» з контекстом.
  const tile = (title, href, attrs) => {
    const li = el('li', { class: 'tile' });
    li.append(
      el('a', { class: 'tile-link', href, target: '_blank', rel: 'noopener', 'data-track': 'catalog_click', ...attrs }, title),
      el('button', {
        type: 'button', class: 'btn btn-small btn-price', 'data-lead-source': 'catalog',
        'data-lead-comment': priceRequestComment(title), 'aria-label': `Отримати ціну: ${title}`,
      }, 'Отримати ціну'),
    );
    return li;
  };
  for (const c of CATEGORIES) {
    const li = tile(c.title, categoryLink(c.id, 'catalog'), { 'data-category': c.id });
    if (c.highlight) li.classList.add('tile-hot');
    $('catalog-tiles').append(li);
  }
  for (const b of BRANDS) $('brand-tiles').append(tile(b, brandLink(), { 'aria-label': `${b} — насоси на nep.ua` }));
}

// ---------- R5: поради + поділитися ----------
function renderTips() {
  const list = $('tips-list');
  for (const t of TIPS) {
    const d = el('details', { class: 'tip' });
    d.append(
      el('summary', {}, t.title),
      el('p', {}, t.text),
      el('button', {
        type: 'button', class: 'btn btn-small btn-price', 'data-lead-source': 'tips',
        'data-lead-comment': priceRequestComment(t.product), 'aria-label': `Отримати ціну: ${t.product}`,
      }, 'Отримати ціну'),
    );
    list.append(d);
  }
  $('share-btn').addEventListener('click', share);
}

async function share() {
  const url = withRef(`${location.origin}/`, refStore.get()); // R15: ref зберігається при поширенні
  const status = $('share-status');
  const data = { title: 'НЕП Насоси', text: 'Підбір насоса і зворотний дзвінок — НЕП Насоси', url };
  try {
    if (navigator.share) {
      await navigator.share(data);
      analytics.track('share', { method: 'native' });
      return;
    }
    await navigator.clipboard.writeText(url);
    status.textContent = 'Посилання скопійовано.';
    analytics.track('share', { method: 'clipboard' });
  } catch (err) {
    if (err && err.name === 'AbortError') return; // користувач закрив меню
    status.textContent = `Скопіюйте посилання: ${url}`;
  }
  status.hidden = false;
}

// ---------- R6: контакти ----------
function renderContacts() {
  const phones = $('phone-list');
  for (const p of PHONES) {
    const li = el('li');
    li.append(el('a', { href: `tel:${p.tel}`, 'data-track': 'call_click', 'data-source': 'contacts', class: 'contact' }, p.display));
    if (p.note) li.append(el('span', { class: 'muted' }, ` — ${p.note}`));
    phones.append(li);
  }
  const msg = el('li', { class: 'messengers' });
  msg.append(
    el('a', { href: VIBER_LINK, class: 'btn btn-viber btn-small', id: 'contact-viber', 'data-track': 'viber_click' }, 'Написати у Viber'),
    el('a', {
      href: TELEGRAM_LINK, class: 'btn btn-telegram btn-small', id: 'contact-telegram', target: '_blank', rel: 'noopener',
      'data-track': 'telegram_click',
    }, 'Написати в Telegram'),
    el('a', {
      href: INSTAGRAM_URL, class: 'btn btn-secondary btn-small', id: 'contact-instagram', target: '_blank', rel: 'noopener',
    }, INSTAGRAM_LABEL),
  );
  phones.append(msg);
  const list = $('contact-list');
  const add = (label, text, href, external) => {
    const li = el('li');
    li.append(el('span', { class: 'muted' }, `${label}: `));
    li.append(href ? el('a', { href, class: 'contact', ...(external ? { target: '_blank', rel: 'noopener' } : {}) }, text) : el('span', {}, text));
    list.append(li);
  };
  add('Email', EMAIL, `mailto:${EMAIL}`);
  add('Місто', CITY);
  add('Графік', SCHEDULE_TEXT);
  for (const s of SOCIAL.filter((x) => x.url !== INSTAGRAM_URL)) add(s.title, s.url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''), s.url, true);
  add('Сайт', 'nep.ua', withUtm('https://nep.ua/', 'contacts'), true);
}

// ---------- R7: PWA ----------
// R7 + R2-6: подія beforeinstallprompt зберігається, щоб запропонувати встановлення і після заявки.
let deferredInstall = null;
const installHint = createInstallHint({ storage });
const isStandalone = () => Boolean(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true);

async function promptInstall() {
  const e = deferredInstall;
  if (!e) return;
  deferredInstall = null;
  e.prompt();
  const choice = await e.userChoice.catch(() => null);
  if (choice?.outcome === 'accepted') analytics.track('install');
  $('install').hidden = true;
}

function initInstall() {
  const box = $('install');
  const DISMISS = 'nep_install_dismissed';
  const dismissed = () => {
    try { return storage?.getItem(DISMISS) === '1'; } catch { return false; }
  };
  if (isStandalone()) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (!dismissed()) box.hidden = false;
  });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios && !dismissed()) {
    $('install-text').textContent = 'Щоб встановити: натисніть «Поділитися», потім «На початковий екран».';
    $('install-btn').hidden = true;
    box.hidden = false;
  }
  $('install-btn').addEventListener('click', () => { promptInstall().catch(() => {}); });
  $('install-close').addEventListener('click', () => {
    box.hidden = true;
    try { storage?.setItem(DISMISS, '1'); } catch { /* ignore */ }
  });
  window.addEventListener('appinstalled', () => {
    box.hidden = true;
    deferredInstall = null;
  });
}

// R2-4: поки форма заявки на екрані, «Замовити дзвінок» у нижній панелі зайва — ховаємо її.
function initStickyLead() {
  const btn = $('sticky-lead');
  const bar = $('actionbar');
  if (typeof IntersectionObserver !== 'function') return;
  const io = new IntersectionObserver((entries) => {
    const inView = entries.some((e) => e.isIntersecting);
    btn.hidden = inView;
    bar.classList.toggle('no-lead', inView);
  }, { rootMargin: '0px 0px -96px 0px' });
  io.observe($(DELIVERABLE ? 'lead-form' : 'lead-direct'));
}

// H11: GA4 лише якщо задано GA_MEASUREMENT_ID (CSP уже дозволяє хости GA). Без inline-скриптів.
function loadGA(id) {
  if (!/^G-[A-Z0-9]{4,16}$/.test(id)) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js очікує саме об'єкт arguments, а не масив.
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', id, { anonymize_ip: true });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(s);
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* офлайн-режим недоступний */ });
  });
}

// ---------- старт ----------
loadGA(GA_MEASUREMENT_ID);
initDirectContacts();
renderStatus();
setInterval(renderStatus, 60 * 1000);
initQuiz();
initLead();
renderCatalog();
renderTips();
renderContacts();
initInstall();
initStickyLead();
openLeadFromHash();
window.addEventListener('hashchange', openLeadFromHash);
registerSW();
discardStaleQueue();
window.addEventListener('online', () => { flushQueue().catch(() => {}); });
flushQueue().catch(() => {});
