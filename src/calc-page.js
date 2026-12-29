// Сторінки /kalkuliatory/<slug>/: перераховує результат при зміні полів форми
// і надсилає міні-заявку «Передзвоніть мені з підбором» (та сама форма Netlify «callback», черга й валідація, що й на головній).
// Логіка — у lib/*; тут лише DOM (textContent, без innerHTML).
import { CALCS, calcLeadHref } from './lib/calc.js';
import { validateLead, encodeLead, priceRequestComment, leadResultView } from './lib/lead.js';
import { createLeadQueue } from './lib/queue.js';
import { canDeliverForms, fallbackView, submitLead, discardUndeliverable } from './lib/delivery.js';
import { getWorkStatus, callbackNotice, calcHoursNotice } from './lib/hours.js';
import { createRefStore } from './lib/ref.js';
import { createContactMemory } from './lib/remember.js';
import { createAnalytics } from './lib/analytics.js';
import { PHONE_TEL, TG_BOT_URL, TG_BOT_LABEL } from './lib/data.js';

const $ = (id) => document.getElementById(id);
const form = $('calc');
const run = form && Object.hasOwn(CALCS, form.dataset.calc) ? CALCS[form.dataset.calc] : null;

function update() {
  const values = Object.fromEntries(new FormData(form));
  const r = run(values);
  $('calc-value').textContent = r.valueText;
  const list = $('calc-lines');
  list.replaceChildren(...r.lines.map((t) => {
    const li = document.createElement('li');
    li.textContent = t;
    return li;
  }));
  $('calc-lead').href = calcLeadHref(r.summary);
  const comment = $('calc-lead-comment');
  if (comment) comment.value = priceRequestComment(r.summary);
}

if (run) {
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    update();
    $('calc-result').focus();
  });
  update();
}

// ---------- міні-заявка під результатом ----------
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

function workStatus() {
  try {
    return getWorkStatus(new Date());
  } catch {
    return null;
  }
}

function renderHours() {
  const node = $('calc-hours');
  const text = calcHoursNotice(workStatus());
  node.textContent = text;
  node.hidden = !text;
}

function initLeadForm() {
  const lead = $('calc-lead-form');
  if (!lead) return;
  const storage = safeStorage();
  const refStore = createRefStore({ storage });
  refStore.capture(location.href);
  const analytics = createAnalytics({ storage, win: window, getRef: () => refStore.get() });
  const queue = createLeadQueue({
    storage: storage ?? undefined,
    fetchFn: (...a) => window.fetch(...a),
    endpoint: '/',
    isOnline: () => navigator.onLine !== false,
  });
  const phone = $('calc-phone');
  const consent = $('calc-consent');
  const btn = $('calc-lead-submit');
  const box = $('calc-lead-status');
  const saved = createContactMemory({ storage }).load();
  if (saved && !phone.value) phone.value = saved.phone;

  const showStatus = ({ kind, text, callButton }) => {
    box.hidden = false;
    box.className = `form-status ${kind}`;
    const p = document.createElement('p');
    p.textContent = text;
    box.replaceChildren(p);
    if (callButton) {
      const a = document.createElement('a');
      a.className = 'btn btn-call btn-block';
      a.id = 'calc-lead-call';
      a.href = `tel:${PHONE_TEL}`;
      a.textContent = 'Терміново? Подзвонити';
      a.addEventListener('click', () => analytics.track('call_click', { source: 'calc' }));
      box.append(a);
    }
    if (kind === 'ok') {
      const tg = document.createElement('a');
      tg.className = 'btn btn-telegram btn-block';
      tg.id = 'calc-lead-tg';
      tg.href = TG_BOT_URL;
      tg.target = '_blank';
      tg.rel = 'noopener';
      tg.textContent = TG_BOT_LABEL;
      tg.addEventListener('click', () => analytics.track('telegram_click', { source: 'bot_calc' }));
      box.append(tg);
    }
    box.scrollIntoView({ block: 'nearest' });
  };

  // Хост без Netlify Forms (GitHub Pages): заявку не надіслано — лише прямі контакти, без «Дякуємо».
  const hostname = location.hostname;
  const deliverable = canDeliverForms(hostname);
  // Блок прямих контактів — замість форми (на хості без Netlify Forms форму ховаємо одразу).
  const direct = $('calc-lead-direct');
  const showFallback = (reason, { scroll = true } = {}) => {
    const view = fallbackView(reason, workStatus());
    const target = direct ?? $('calc-lead-status');
    target.hidden = false;
    target.className = `form-status ${view.kind}`;
    const p = document.createElement('p');
    p.textContent = view.text;
    target.replaceChildren(p);
    for (const l of view.links) {
      const a = document.createElement('a');
      a.className = `btn ${l.cls} btn-block`;
      a.id = `calc-fallback-${l.key}`;
      a.href = l.href;
      if (l.external) { a.target = '_blank'; a.rel = 'noopener'; }
      a.textContent = l.text;
      a.addEventListener('click', () => analytics.track(l.track, { source: l.source }));
      target.append(a);
    }
    const hours = document.createElement('p');
    hours.className = 'muted small';
    hours.textContent = view.hours;
    target.append(hours);
    if (scroll) target.scrollIntoView({ block: 'nearest' });
  };

  const showErrors = (errors) => {
    for (const [f, input] of [['phone', phone], ['consent', consent]]) {
      const msg = errors[f] ?? '';
      $(`calc-err-${f}`).textContent = msg;
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    }
    if (errors.phone) phone.focus();
    else if (errors.consent) consent.focus();
  };

  let sending = false;
  lead.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    if (run) update(); // коментар — завжди актуальний підсумок розрахунку
    const fd = new FormData(lead);
    const v = validateLead({
      phone: fd.get('phone'), comment: fd.get('comment'), consent: consent.checked,
      'bot-field': fd.get('bot-field'), source: fd.get('source'), ref: refStore.get(),
    });
    showErrors(v.errors);
    if (!v.ok) return;
    if (!deliverable) {
      showFallback('submit'); // введений номер лишаємо в полі
      if (!v.isBot) analytics.track('lead_fallback', { status: 'submit', source: 'calc' });
      return;
    }
    const notice = callbackNotice(workStatus());
    if (v.isBot) {
      showStatus(leadResultView('sent', notice)); // ботам — тиха «успішна» відповідь без відправки
      return;
    }
    sending = true;
    btn.disabled = true;
    btn.textContent = 'Надсилаємо…';
    try {
      const r = await submitLead({ hostname, queue, body: encodeLead(v.data) });
      showStatus(leadResultView(r.status, notice));
      if (r.status === 'sent' || r.status === 'queued') {
        analytics.track(r.status === 'sent' ? 'lead_submit' : 'lead_queued', { status: r.status, source: 'calc' });
        phone.value = '';
        consent.checked = false;
      }
    } catch {
      showStatus(leadResultView('failed'));
    } finally {
      sending = false;
      btn.disabled = false;
      btn.textContent = 'Передзвоніть мені з підбором';
    }
  });

  // Заявки, збережені офлайн (тут чи на головній), — дослати, коли з'явиться інтернет.
  const flush = () => {
    if (!deliverable || queue.pending() === 0) return;
    queue.flush().then((r) => {
      if (r.sent > 0 && r.pending === 0) showStatus({ kind: 'ok', text: `Збережену заявку надіслано. ${leadResultView('sent', callbackNotice(workStatus())).text}`, callButton: true });
    }).catch(() => {});
  };
  window.addEventListener('online', flush);
  flush();
  // Хост без Netlify Forms: форму ховаємо й одразу показуємо контакти (без обіцянки «передзвонимо»).
  // Збережені заявки звідси не доставляться: прибираємо й один раз кажемо про це.
  if (!deliverable) {
    let stale = 0;
    try { stale = discardUndeliverable({ hostname, queue }); } catch { /* сховище недоступне */ }
    if (direct) lead.hidden = true;
    if (direct || stale > 0) showFallback(stale > 0 ? 'stale' : 'page', { scroll: false });
    if (stale > 0) analytics.track('lead_fallback', { status: 'stale', source: 'calc' });
    for (const a of document.querySelectorAll('a[href^="/#lead"]')) {
      if (a.textContent.trim() === 'Замовити дзвінок') a.textContent = 'Написати нам';
    }
  }

  renderHours();
  setInterval(renderHours, 60 * 1000);
}

initLeadForm();
