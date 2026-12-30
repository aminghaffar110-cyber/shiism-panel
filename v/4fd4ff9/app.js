import { HOUSES, DAILY_TASKS, CHECKOUT_TASKS, USERS, demoBookings, demoRequests, demoDateRequests } from './data.js';
import { dayView, guests, openCheckouts, progress, canCloseCheckout, dailyKey, localToday, addDays,
  editErrors, roomClashes, nights, jParts, isoFromJalali, blockEndLine, arrivalChecks } from './logic.js';
import { T, fmtDate, fmtTime } from './i18n.js';
// shiism.org's Elementor kit (body.elementor-kit-N) restyles every button, heading and link: drop it on the panel page
document.body.classList.remove(...[...document.body.classList].filter(c => c.startsWith('elementor-kit-')));
// WordPress on shiism.org swaps emoji for twemoji pictures from jsdelivr, which do not load there: keep our emoji as text
const noTwemoji = tw => { if (tw) tw.parse = x => x; return tw; };
if (window.twemoji) noTwemoji(window.twemoji);
else { let tw; Object.defineProperty(window, 'twemoji', { configurable: true, get: () => tw, set: v => { tw = noTwemoji(v); } }); }

// shiism.org removes outside stylesheets (in the page and after they load), but keeps inline <style>:
// so when the page has no style.css link (index.html has one), fetch it and add it inline, with absolute url()s.
// only the panel's own relative link (index.html): shiism.org's WordPress has other .../style.css?ver= links
if (!document.querySelector('link[href^="style.css"]')) {
  const cssUrl = new URL(/\/v\/[^/]+\/app\.js/.test(import.meta.url) ? '../../style.css' : 'style.css', import.meta.url);
  try {
    const css = await (await fetch(cssUrl, { cache: 'no-cache' })).text(); // app.js is versioned, style.css is not: never pair new code with a cached old style
    document.head.append(Object.assign(document.createElement('style'), { textContent:
      css.replace(/url\((["']?)(?!data:|https?:)([^)"']+)\1\)/g, (m, q, p) => `url("${new URL(p, cssUrl)}")`) }));
  } catch (e) { /* the panel still works unstyled */ }
}

// shiism.org wraps window.fetch and answers "{}" for outside addresses it blocks (n8n among them):
// take an untouched fetch from a hidden blank frame, which keeps working while the frame stays in the page.
const rawFetch = /\[native code\]/.test(Function.prototype.toString.call(window.fetch)) ? window.fetch.bind(window) : (() => {
  const f = Object.assign(document.createElement('iframe'), { hidden: true });
  document.documentElement.append(f);
  return f.contentWindow.fetch.bind(window);
})();
// on a weak line a request can hang for ever and keep its buttons switched off: give up after a while
const netFetch = (url, o = {}) => rawFetch(url, { signal: AbortSignal.timeout?.(o.method === 'POST' ? 45000 : 30000), ...o });

// Real bookings come from the read-only n8n workflow "Shiism manager panel API (read)".
const API_URL = 'https://n8n.ameryaran.com/webhook/shiism-panel/bookings';
// Each person has a personal link ...#k=<key> (admins: /panel in the bot; managers: made by an admin here).
// The key is kept in this browser's localStorage; the server keeps only its SHA-256 (PanelUsers table).
const API_KEY = 'panel-api-key';
const LINK_URL = 'https://n8n.ameryaran.com/webhook/shiism-panel/link';
// an admin presses a bot button from the panel; the bot does the rest (lock, group card, Telegram messages)
const ACTION_URL = 'https://n8n.ameryaran.com/webhook/shiism-panel/action';
const FEEDBACK_URL = 'https://n8n.ameryaran.com/webhook/shiism-panel/feedback';
// reports made by the bot itself (empty rooms, …): the same text as in Telegram
const REPORT_URL = 'https://n8n.ameryaran.com/webhook/shiism-panel/report';
// «🤖 ربات»: commands, typed answers and button presses go to the bot as from the admin's private chat
const CHAT_URL = 'https://n8n.ameryaran.com/webhook/shiism-panel/chat';
const keyOf = s => (String(s).match(/[#&?]k=([0-9a-f]{20,})/i) || [, String(s).trim()])[1];
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
if (/[#&]k=/.test(location.hash)) {
  localStorage.setItem(API_KEY, keyOf(location.hash));
  // iPhone keeps the page address when it is added to the home screen, and the home-screen app has its own storage
  if (!IOS) history.replaceState(null, '', location.pathname + location.search);
}

// the bookings feed can take several seconds: show that it is loading instead of a blank page
const appEl = document.getElementById('app');
if (appEl) appEl.innerHTML = '<p class="boot">در حال بارگذاری…<br>جارٍ التحميل…</p>';

async function loadLive() {
  const key = localStorage.getItem(API_KEY);
  if (!key) return null;
  try {
    const r = await netFetch(API_URL, { headers: { 'X-Panel-Key': key }, cache: 'no-store' });
    if (r.status === 403) return { error: 'old' };
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    if (!Array.isArray(data.bookings)) throw new Error('unexpected answer');
    return data;
  } catch (e) {
    return { error: e.message || String(e) };
  }
}
const live = await loadLive();
const isLive = !!live?.bookings;
const noConnection = !!live?.error && live.error !== 'old';
if (isLive) for (const h of HOUSES) if (live.houses?.[h.id]?.length) h.rooms = live.houses[h.id];

// shortcut: ticks and demo edits live in localStorage (one browser); checkout feedback of real stays is saved on the server.
const KEY = isLive ? 'panel-live-v1' : 'panel-draft-v1'; // never mix demo ticks with real stays
const store = JSON.parse(localStorage.getItem(KEY) || '{}');
store.daily ??= {};
store.checkouts ??= {};
store.edits ??= {};
// closed checkouts saved on the server (any phone) win over this browser's copy
if (isLive) for (const f of live.feedback || [])
  store.checkouts[f.code] = { ...store.checkouts[f.code], done: { by: f.by, at: Date.parse(f.at) || Date.now() },
    feedback: { rating: f.rating, note: f.note, block: f.block, card: f.card, pCards: f.pCards || 0, rCards: f.rCards || 0 } };

const today = localToday();
const base = isLive ? live.bookings : demoBookings(today);
const requests = isLive ? (live.requests || []) : demoRequests(today); // waiting for an admin; read-only here
const dateRequests = isLive ? (live.dateRequests || []) : demoDateRequests(today); // approved stays whose pilgrim asked for other dates
const proposals = isLive ? (live.proposals || []) : []; // card proposals waiting for an owner
const noShowCards = isLive ? (live.noShowCards || []) : []; // yellow cards for no-shows: cancelled stays without a rating
const blocks = isLive ? (live.blocks || []) : []; // 🔒 rooms blocked now or later
let all, bookings; // all = with cancelled ones (Bookings screen); bookings = live only
function applyEdits() {
  all = base.map(b => ({ ...b, ...store.edits[b.code] }));
  bookings = all.filter(b => !b.cancelled);
}
applyEdits();
const save = () => { localStorage.setItem(KEY, JSON.stringify(store)); applyEdits(); };

const liveUser = isLive && { id: 'live', role: live.user.role, house: live.user.house, lang: live.user.lang, tg: !!live.user.tg,
  name: { fa: live.user.name, ar: live.user.name } };
const ui = { user: liveUser || USERS[0], lang: (liveUser || USERS[0]).lang, tab: sessionStorage.getItem('panel-tab') || 'today', house: 'SH', date: today,
  editing: null, err: null, draft: null, repMode: 'list', freeP: 7, free: null, from: today, to: addDays(today, 29), copied: false, open: new Set(),
  drafts: {}, made: null, linkErr: null, linkCopied: false, chat: null, chatBusy: false, chatErr: null };
if (liveUser?.house) ui.house = liveUser.house;

// Install as an app: Chrome on Android offers a one-tap prompt; elsewhere the card gives the steps.
let installPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; render(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const inAppBrowser = /; wv\)|Telegram|FBAN|FBAV|Instagram|WhatsApp/.test(navigator.userAgent);
// the code may be loaded from GitHub Pages into the shiism.org/panel/ page, so files are found next to this script
// published code sits in v/<version>/ (scripts/publish_site.sh); pictures stay at the top
const HERE = new URL(/\/v\/[^/]+\/app\.js/.test(import.meta.url) ? '../../' : '.', import.meta.url);
const sameSite = HERE.origin === location.origin; // a service worker only works from the page's own site
if (sameSite && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const t = k => T[ui.lang][k];
const houseOf = id => HOUSES.find(h => h.id === id);
const houseName = id => houseOf(id).name[ui.lang];
// owners (the Owji brothers) and Seyed (super) do everything admins do; only they decide card proposals
const isAdmin = () => ['admin', 'owner', 'super'].includes(ui.user.role);
const isOwner = () => ['owner', 'super'].includes(ui.user.role);
const ADMIN_TABS = ['requests', 'bookings', 'feedback', 'overview', 'cards', 'bot'];
const ALL_HOUSES = ['requests', 'overview', 'feedback', 'cards', 'bot']; // tabs that cover every house

function setUser(id) {
  ui.user = USERS.find(u => u.id === id);
  ui.lang = ui.user.lang;
  if (!isAdmin()) ui.house = ui.user.house;
  if (!isAdmin() && ADMIN_TABS.includes(ui.tab)) ui.tab = 'today';
  ui.editing = null;
  render();
}

// line icons, drawn on a 24px grid (emoji look different on every phone)
const ICONS = {
  today: 'M4 9.5h16M8 3v4m8-4v4M6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10A2.5 2.5 0 0 1 6.5 5Z',
  requests: 'M4 13h4l1.5 3h5l1.5-3h4M4 13l2.5-7.5h11L20 13v5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18Z',
  checkout: 'M13 4H6v16h7M10 12h10m-3.5-3.5L20 12l-3.5 3.5',
  bookings: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  reports: 'M7 3.5h7l4 4v13H7ZM10 12h5m-5 4h5',
  feedback: 'm12 4 2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8Z',
  cards: 'M5.5 6h13A1.5 1.5 0 0 1 20 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5v-9A1.5 1.5 0 0 1 5.5 6ZM4 10.5h16M7.5 14.5h4',
  overview: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z',
  bot: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v6a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 4v-4h-1A2.5 2.5 0 0 1 4 13.5v-6A2.5 2.5 0 0 1 6.5 5Z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  reload: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.4M20 4.5v4.9h-4.9',
  phone: 'M6.5 4h3L11 8 9 9.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 6a2 2 0 0 1 2-2Z',
  down: 'm7 10 5 5 5-5', left: 'm14 7-5 5 5 5', right: 'm10 7 5 5-5 5',
};
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

function people(b) {
  return b.men + b.women ? `${b.men} ${t('men')}، ${b.women} ${t('women')}` : `${b.guests || 0} ${t('guests')}`;
}

function bookingLine(b) {
  return `<div class="row guest">
    <b>${esc(b.guest)}</b>
    <div class="meta"><span class="room">${t('room')} ${esc(b.rooms.join('، ') || '–')}</span> <span>${people(b)}</span></div>
    <div class="meta"><bdi>${esc(b.code)}</bdi> <bdi>${esc(b.phone)}</bdi></div>
    ${callBtn(b)}
  </div>`;
}

const callBtn = b => `<a class="button round call" href="tel:${esc(b.phone)}" aria-label="${esc(b.guest)} ${esc(b.phone)}">${icon('phone')}</a>`;
const stayText = (entry, exit) => `${fmtDate(entry, ui.lang)} ← ${fmtDate(exit, ui.lang)}، ${nights({ entry, exit })} ${t('nights')}`;
const empty = text => `<section class="card"><p class="muted">${text}</p></section>`;

function section(title, list, extra = '', kind = '') {
  return `<section class="card ${kind}"><div class="head"><h3>${title}</h3><span class="badge">${list.length}</span><span class="muted">${guests(list)} ${t('guests')}</span></div>
    ${list.length ? list.map(bookingLine).join('') : `<p class="muted">${t('none')}</p>`}${extra}</section>`;
}

function installCard() {
  if (!isLive || standalone() || localStorage.getItem('install-later')) return '';
  const how = installPrompt ? `<button class="primary" data-act="install">${t('installBtn')}</button>`
    : `<p class="muted">${t(inAppBrowser ? 'installInApp' : IOS ? 'installIos' : 'installAndroid')}</p>`;
  return `<section class="card install"><div class="head"><h3>${t('installTitle')}</h3></div>${how}
    <button class="small" data-act="install-later">${t('installLater')}</button></section>`;
}

const J_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
// Persian: pick the day in the Iranian calendar (the phone's own date box is Gregorian). Arabic keeps the Gregorian box.
function dateInput(id, iso) {
  if (ui.lang !== 'fa') return `<input type="date" id="${id}" value="${iso}">`;
  const [y, m, d] = jParts(iso);
  const fa = n => n.toLocaleString('fa-IR', { useGrouping: false });
  const sel = (part, label, opts, v) => `<select class="jd" data-part="${part}" aria-label="${label}">${opts.map(([val, txt]) =>
    `<option value="${val}" ${val === v ? 'selected' : ''}>${txt}</option>`).join('')}</select>`;
  return `<div class="jdate"><input type="hidden" id="${id}" value="${iso}">
    ${sel('d', 'روز', Array.from({ length: 31 }, (_, i) => [i + 1, fa(i + 1)]), d)}${sel('m', 'ماه', J_MONTHS.map((x, i) => [i + 1, x]), m)}${sel('y', 'سال', [y - 1, y, y + 1].map(x => [x, fa(x)]), y)}</div>`;
}

// 🛬 did the pilgrim come? (the bot asks the same in Telegram and Bale; the first answer counts)
function arrivalError(code) {
  const a = ui.acted?.code === code && ui.acted.action === 'arrival' ? ui.acted : null;
  return !a ? '' : `<p class="${a.error ? 'err' : 'note'}" role="status">${a.error ? t('actErr') + ' ' + esc(t('actErr_' + a.error) || a.error) : t('actSending')}</p>`;
}
function arrivalBtn(b, v, label, cls = '') {
  const busy = !isLive || (ui.acted?.action === 'arrival' && !ui.acted.error);
  return `<button class="small ${cls}" data-act="arrival" data-code="${esc(b.code)}" data-v="${v}" ${busy ? 'disabled' : ''}>${label}</button>`;
}
function arrivalCard() {
  const list = arrivalChecks(bookings, ui.house, today);
  if (!list.length && !ui.arrivalSaved) return '';
  return `<section class="card"><div class="head"><h3>${t('arrTitle')}</h3>${list.length ? `<span class="badge">${list.length}</span>` : ''}</div>
    ${ui.arrivalSaved ? `<p class="note" role="status">${esc(ui.arrivalSaved)}</p>` : ''}
    ${list.length ? `<p class="muted">${t('arrNote')}</p>` : ''}${list.map(b => `<div class="req">${bookingLine(b)}
      <p class="muted">${fmtDate(b.entry, ui.lang)} ← ${fmtDate(b.exit, ui.lang)}</p>
      <div class="pair">${arrivalBtn(b, 'y', t('arrYes'), 'primary')}${arrivalBtn(b, 'n', t('arrNo'))}</div>
      ${arrivalError(b.code)}</div>`).join('')}</section>`;
}
// admins: no-shows of every house that wait for a decision; the bot's own /cancel asks to confirm in the «🤖 ربات» tab
function noShowCard() {
  const list = bookings.filter(b => b.arrival === 'no_show');
  return !list.length ? '' : `<section class="card"><div class="head"><h3>${t('nsTitle')}</h3><span class="badge bad">${list.length}</span></div><p class="muted">${t('nsNote')}</p>${list.map(b => `<div class="req">${bookingLine(b)}
      <p class="muted">${houseName(b.house)}، ${fmtDate(b.entry, ui.lang)} ← ${fmtDate(b.exit, ui.lang)}</p>${b.arrivalBy ? `<p class="muted">${t('by')} ${esc(b.arrivalBy)}</p>` : ''}
      <div class="pair"><button class="small danger" data-act="bot-cmd" data-cmd="/cancel ${esc(b.code)}" ${isLive ? '' : 'disabled'}>${t('nsCancel')}</button>${arrivalBtn(b, 'y', t('nsCame'))}</div>
      ${arrivalError(b.code)}</div>`).join('')}</section>`;
}

function viewToday() {
  const v = dayView(bookings, ui.house, ui.date);
  return `<div class="top"><div class="answer">
        <h2>${t('arrivals')}، ${fmtDate(ui.date, ui.lang)}</h2>
        <p class="number"><span>${guests(v.arrivals)}</span><span class="unit">${t('guests')}</span></p></div>
      <div class="datebar">
        <button class="round" data-act="day" data-d="-1" aria-label="-1">${icon('right')}</button>
        ${dateInput('date', ui.date)}
        <button class="round" data-act="day" data-d="1" aria-label="+1">${icon('left')}</button>
      </div></div>
    <dl class="glass"><div><dt>${t('departures')}</dt><dd>${guests(v.departures)} ${t('guests')}</dd></div>
      <div><dt>${t('staying')}</dt><dd>${guests(v.staying)} ${t('guests')}</dd></div></dl>
    <div class="columns">${arrivalCard()}${section(t('arrivals'), v.arrivals, '', 'sec-arrive')}${
      section(t('departures'), v.departures, '', 'sec-leave')}${section(t('staying'), v.staying, '', 'sec-stay')}${blockCard()}${installCard()}</div>`;
}

// 🔒 blocked rooms of this house. Admins also get a form: it only writes the bot's /block line, and the bot asks to confirm.
const BLOCK_WHY = ['🔧 تعمیرات', '🧹 نظافت', '👤 مهمان ویژه']; // saved in the bot in Persian; blockWhy has the words to show
function blockCard() {
  const list = blocks.filter(b => b.house === ui.house), ids = live?.roomIds?.[ui.house] || [];
  const why = w => t('blockWhy')[BLOCK_WHY.indexOf(w)] || w;
  return `<section class="card"><div class="head"><h3>${t('blocks')}</h3><span class="badge">${list.length}</span></div>
    ${list.map((b, i) => `<div class="row"><div><span class="room">${t('room')} ${esc(b.rooms.join('، '))}</span></div>
      <div class="muted">${fmtDate(b.from, ui.lang)} ← ${b.to ? `${fmtDate(b.to, ui.lang)} (${t('blockFree')})` : t('blockNoEnd')}</div>
      ${b.why || b.by ? `<div class="muted">${esc([why(b.why), b.by].filter(Boolean).join('، '))}</div>` : ''}
      ${!isAdmin() || !ids.length ? '' : `<details><summary>${t('blockEnd')}${icon('down', 'chev')}</summary><form class="editform block-end" data-i="${i}">
        <label>${t('blockTo')}${dateInput('block-end-' + i, b.to || addDays(b.from > today ? b.from : today, 1))}</label>
        <label class="chip"><input type="checkbox" name="open"> ${t('blockNoEnd')}</label>
        <p class="err" role="alert"></p>
        <button class="primary">${t('blockSend')}</button></form></details>`}</div>`).join('') || `<p class="muted">${t('none')}</p>`}
    ${!isAdmin() || !ids.length ? '' : `${list.length ? `<button class="small" data-act="bot-cmd" data-cmd="/block">${t('blockOpen')}</button>` : ''}
      <details><summary>${t('blockNew')}${icon('down', 'chev')}</summary><form id="block-form" class="editform">
        <div class="chips"><label class="chip"><input type="checkbox" name="all"> ${t('blockAll')}</label>${ids.map((id, i) =>
          `<label class="chip"><input type="checkbox" name="room" value="${esc(id)}"> ${esc(houseOf(ui.house).rooms[i])}</label>`).join('')}</div>
        <div class="two"><label>${t('blockFrom')}${dateInput('block-from', today)}</label>
          <label>${t('blockTo')}${dateInput('block-to', addDays(today, 1))}</label></div>
        <label class="chip"><input type="checkbox" name="open"> ${t('blockNoEnd')}</label>
        <label>${t('blockReason')} <select name="why"><option value="">–</option>${BLOCK_WHY.map((w, i) => `<option value="${w}">${t('blockWhy')[i]}</option>`).join('')}</select></label>
        <p class="err" id="block-err"></p>
        <button class="primary">${t('blockSend')}</button><p class="muted">${t('blockHint')}</p></form></details>`}</section>`;
}

function tickList(tasks, ticks, scope) {
  return tasks.map(task => {
    const tk = ticks?.[task.id];
    return `<label class="tick ${tk ? 'on' : ''}">
      <input type="checkbox" data-act="tick" data-scope="${scope}" data-id="${task.id}" ${tk ? 'checked' : ''}>
      <span>${task[ui.lang]}</span>
      ${tk ? `<small class="muted">${t('doneBy')} ${esc(tk.by)}، ${t('at')} ${fmtTime(tk.at, ui.lang)}</small>` : ''}
    </label>`;
  }).join('');
}

function viewDaily() {
  const ticks = store.daily[dailyKey(ui.house, today)];
  const p = progress(ticks, DAILY_TASKS);
  return `<section class="card"><div class="head"><h3>${t('dailyOf')}، ${fmtDate(today, ui.lang)}</h3>
      <span class="badge ${p.complete ? 'ok' : ''}">${p.done}/${p.total}</span></div>
    ${tickList(DAILY_TASKS, ticks, 'daily')}</section>`;
}

function viewCheckout() {
  const open = openCheckouts(bookings, store.checkouts, ui.house, today);
  if (!open.length) return empty(t('none'));
  return `<div class="columns">${open.map(b => {
    const e = store.checkouts[b.code] || {};
    const r = e.feedback?.rating || 0;
    const stars = [1, 2, 3, 4, 5].map(n =>
      `<button class="star ${n <= r ? 'on' : ''}" data-act="rate" data-code="${b.code}" data-n="${n}" aria-label="${n}">★</button>`).join('');
    const ready = canCloseCheckout(e, CHECKOUT_TASKS);
    const p = progress(e.items, CHECKOUT_TASKS);
    return `<details class="card opens" data-stay="${esc(b.code)}" ${ui.open.has(b.code) ? 'open' : ''}><summary><span class="sum"><b>${esc(b.guest)}</b>
        <span class="meta"><span class="room">${t('room')} ${esc(b.rooms.join('، '))}</span> <bdi>${esc(b.code)}</bdi></span>
        <span class="muted">${t('exitDate')}: ${fmtDate(b.exit, ui.lang)}</span>
        <span class="meta"><progress max="${p.total}" value="${p.done}" aria-label="${p.done}/${p.total}"></progress> ${p.done}/${p.total}</span></span>${icon('down', 'chev')}</summary>
      ${tickList(CHECKOUT_TASKS, e.items, 'co:' + b.code)}
      <div class="fb">
        <div>${t('rating')}: <span class="stars">${stars}</span></div>
        <textarea data-act="note" data-code="${b.code}" placeholder="${t('note')}">${esc(e.feedback?.note || '')}</textarea>
        <label class="tick"><input type="checkbox" data-act="block" data-code="${b.code}" ${e.feedback?.block ? 'checked' : ''}> <span>${t('block')}</span></label>
      </div>
      <button class="primary" data-act="close" data-code="${b.code}" ${ready ? '' : 'disabled'}>${t('close')}</button>
      ${ready ? '' : `<p class="muted">${t('closeHint')}</p>`}
    </details>`;
  }).join('')}</div>`;
}

function editForm(saved) {
  const b = { ...saved, ...ui.draft }; // after an error, show what was entered, not the saved booking
  const taken = roomClashes(bookings, b.house, houseOf(b.house).rooms, b.entry, b.exit, b.code);
  const rooms = houseOf(b.house).rooms.map(r => `<label class="chip ${taken.includes(r) ? 'taken' : ''}">
      <input type="checkbox" class="edit-room" value="${esc(r)}" ${b.rooms.includes(r) ? 'checked' : ''}> ${esc(r)}</label>`).join('');
  return `<div class="editform">
    <div class="two">
      <label>${t('entry')}${dateInput('edit-entry', b.entry)}</label>
      <label>${t('exit')}${dateInput('edit-exit', b.exit)}</label>
    </div>
    <div>${t('rooms')}</div><div class="chips">${rooms}</div>
    ${ui.err ? `<p class="err">${ui.err}</p>` : ''}
    <div class="actions">
      <button class="primary" data-act="save-edit" data-code="${b.code}">${t('save')}</button>
      <button data-act="cancel-edit">${t('cancelEdit')}</button>
      <button class="danger" data-act="cancel-booking" data-code="${b.code}">${t('cancelBooking')}</button>
    </div>
  </div>`;
}

function viewBookings() {
  const list = all.filter(b => b.house === ui.house && b.exit >= today)
    .sort((a, z) => a.entry.localeCompare(z.entry));
  const cmds = b => isLive && !b.cancelled ? `<div class="kb quick">${BOOKING_CMDS.map(c =>
    `<button class="small" data-act="bot-cmd" data-cmd="/${c} ${esc(b.code)}">${t('cmd_' + c)}</button>`).join('')}</div>` : '';
  return `<input type="search" id="search" class="search" placeholder="${t('search')}" aria-label="${t('search')}">
    ${isLive ? `<p class="note">${t('liveEdit')}</p>` : ''}
    ${list.length ? '' : empty(t('none'))}<div class="columns tight">${list.map(b => `<details class="card opens" data-stay="${esc(b.code)}" ${
      ui.open.has(b.code) || ui.editing === b.code ? 'open' : ''} data-q="${esc((b.guest + ' ' + b.code + ' ' + b.phone).toLowerCase())}">
      <summary><span class="sum"><b>${esc(b.guest)}</b>
        <span class="meta"><span class="room">${t('room')} ${esc(b.rooms.join('، ') || '–')}</span>
        ${b.arrival ? `<span class="badge ${b.arrival === 'arrived' ? 'ok' : 'bad'}">${t(b.arrival === 'arrived' ? 'arrYes' : 'arrNo')}</span>` : ''}
        ${b.cancelled ? `<span class="badge bad">${t('cancelled')}</span>` : store.edits[b.code] ? `<span class="badge">${t('edited')}</span>` : ''}</span>
        <span class="muted">${stayText(b.entry, b.exit)}</span></span>${icon('down', 'chev')}</summary>
      <div class="guest"><div>${people(b)}</div><div class="meta"><bdi>${esc(b.code)}</bdi> <bdi>${esc(b.phone)}</bdi></div>${callBtn(b)}</div>
      ${cmds(b)}${b.cancelled ? '' : pilgrimForm(b)}${isLive ? '' : ui.editing === b.code ? editForm(b)
        : b.cancelled ? '' : `<button class="small" data-act="edit" data-code="${b.code}">${t('edit')}</button>`}
    </details>`).join('')}</div>`;
}

// the bot's Persian date (1405/10/01) for a day in the panel
function jalali(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' })
    .formatToParts(new Date(iso + 'T12:00:00Z')).map(x => [x.type, x.value]));
  return `${parseInt(p.year, 10)}/${p.month}/${p.day}`;
}

// 🟢 empty rooms: the bot's own /free report for this house (a manager always gets his own house)
const BOT_REPORTS = { list: '/status', free: '/free', ar: '/status_ar', stats: '/stats' }; // made by the bot's Report Engine
let freeReq = 0;
async function loadFree() {
  const range = ui.freeP === 'custom' ? { from: jalali(ui.from), to: jalali(ui.to) } : { days: ui.freeP };
  const mine = ++freeReq;
  ui.free = { loading: true }; render();
  let free;
  try {
    const r = await netFetch(REPORT_URL, { method: 'POST', cache: 'no-store',
      headers: { 'X-Panel-Key': localStorage.getItem(API_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd: BOT_REPORTS[ui.repMode], house: ui.house, ...range }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || 'HTTP ' + r.status);
    free = { text: d.text || t('reportEmpty') };
  } catch (err) { free = { error: err.message || String(err) }; }
  if (mine !== freeReq) return; // another range was asked for meanwhile: this older answer would replace its loading note
  ui.free = free; render();
}

function viewFree() {
  const btn = p => `<button class="${ui.freeP === p ? 'active' : ''}" data-act="free-p" data-p="${p}">${
    p === 'custom' ? t('custom') : p === 1 ? t('tonight') : `${p} ${t(ui.repMode === 'free' ? 'nightsN' : 'days')}`}</button>`;
  const f = ui.free || {};
  return `<div class="seg">${(ui.repMode === 'free' ? [1, 7, 30, 'custom'] : [7, 30, 'custom']).map(btn).join('')}</div>
    ${ui.freeP === 'custom' ? `<div class="card editform"><div class="two">
      <label>${t('from')}${dateInput('rep-from', ui.from)}</label>
      <label>${t('toExit')}${dateInput('rep-to', ui.to)}</label></div>
      <button class="primary" data-act="free-run">${t('show')}</button></div>` : ''}
    <section class="card" ${isLive && !f.loading && !f.error && !f.text ? 'hidden' : ''}>
      ${!isLive ? `<p class="muted">${t('liveOnly')}</p>` : f.loading ? `<p class="muted">${t('loading')}</p>`
        : f.error ? `<p class="err">${t('liveErr')} ${esc(f.error)}</p>`
        : f.text ? `<div class="screen-text">${esc(f.text)}</div>
          <button class="primary" data-act="copy-free">${ui.copied ? t('copied') : t('copy')}</button>` : ''}
    </section>`;
}

function viewReports() {
  const mode = m => `<button class="${ui.repMode === m ? 'active' : ''}" data-act="rep-mode" data-m="${m}">${t('rep_' + m)}</button>`;
  const head = `<div class="seg">${mode('list')}${mode('free')}${mode('ar')}${isAdmin() ? mode('stats') : ''}</div>`;
  // first look at a report (or after the page opened on this tab): ask the bot for it
  if (isLive && !ui.free && ui.freeP !== 'custom') queueMicrotask(loadFree);
  return head + viewFree();
}

// 🟨 / 🟥 counts from the server: pilgrim 2 cards = red; referrer: yellow cards, and red pilgrims out of 3 (3 = blacklist)
function cardBadges(f) {
  const b = (label, text) => ` <span class="badge bad">${t(label)} ${text}</span>`;
  return (f.pCards ? b('cardPilgrim', `${f.pCards >= 2 ? '🟥' : '🟨'} ${f.pCards}/2`) : '')
    + (f.rCards ? b('cardReferrer', `🟨 ${f.rCards}${f.rReds ? ` 🟥 ${f.rReds}/3` : ''}`) : '');
}

// 🟨 given, ⏳ waiting for an owner, ❌ rejected by an owner
function cardState(f) {
  const k = f.card === 'proposed' ? 'proposed' : f.card === 'rejected' ? 'proposalRejected' : f.block ? 'blocked' : '';
  return k ? ` <span class="badge ${k === 'blocked' ? 'bad' : ''}">${t(k)}</span>` : '';
}

// card proposals for the owners: approve (🟨) or reject; the bot does the rest, as from its Telegram message
function viewCards() {
  if (!proposals.length) return empty(t('noProposals'));
  const busy = c => ui.acted?.code === c && !ui.acted.error;
  return `<p class="note">${t('cardsNote')}</p><div class="columns">${proposals.map(p => `<section class="card req">
      <div class="guest"><b>${esc(p.guest)}</b>
        <div class="meta"><span class="room">${houseName(p.house)}</span> <bdi>${esc(p.code)}</bdi>${p.phone ? ` <bdi>${esc(p.phone)}</bdi>` : ''}</div>
        ${p.entry ? `<div class="muted">${fmtDate(p.entry, ui.lang)} ← ${fmtDate(p.exit, ui.lang)}</div>` : ''}${p.phone ? callBtn(p) : ''}</div>
      <p>${esc(p.note)}</p>
      ${p.referrer ? `<p class="muted">${t('referrer')}: ${esc(p.referrer)}</p>` : ''}
      <p class="muted">${t('proposedBy')} ${esc(p.by)}${p.at ? '، ' + ago(p.at) : ''}</p>
      ${cardBadges(p) ? `<div>${cardBadges(p)}</div>` : ''}
      ${ui.acted?.code === p.code && ui.acted.error ? `<p class="err">${esc(ui.acted.error)}</p>` : ''}
      <div class="actions">
        <button class="primary" data-act="decide" data-code="${esc(p.code)}" data-d="y" ${busy(p.code) ? 'disabled' : ''}>${t('approveCard')}</button>
        <button class="danger" data-act="decide" data-code="${esc(p.code)}" data-d="n" ${busy(p.code) ? 'disabled' : ''}>${t('rejectCard')}</button>
      </div></section>`).join('')}</div>`;
}

function viewFeedback() {
  const rows = Object.entries(store.checkouts)
    .filter(([, e]) => e.done && e.feedback)
    .map(([code, e]) => ({ b: all.find(x => x.code === code), e }))
    .filter(x => x.b)
    .concat(noShowCards.map(c => ({ b: c, e: { done: { by: c.by, at: Date.parse(c.at) || Date.now() }, feedback: { ...c, rating: 0, block: true } } })))
    .sort((a, z) => z.e.done.at - a.e.done.at);
  if (!rows.length) return empty(t('none'));
  return `<div class="columns">${rows.map(({ b, e }) => `<section class="card req">
      <div class="head"><h3>${esc(b.guest)}</h3>${e.feedback.rating ? `<span class="rated" role="img" aria-label="${e.feedback.rating}/5">${'★'.repeat(e.feedback.rating)}</span>` : ''}</div>
      <div class="meta"><span class="room">${houseName(b.house)}</span> <bdi>${esc(b.code)}</bdi></div>
      ${e.feedback.note ? `<p>${esc(e.feedback.note)}</p>` : ''}
      ${cardState(e.feedback) || cardBadges(e.feedback) ? `<div>${cardState(e.feedback)}${cardBadges(e.feedback)}</div>` : ''}
      <p class="muted">${t('by')} ${esc(e.done.by)}، ${fmtDate(new Date(e.done.at).toISOString().slice(0, 10), ui.lang)}</p>
      ${isLive && (e.feedback.block || cardBadges(e.feedback)) ? `<div class="actions"><button class="small" data-act="bot-cmd" data-cmd="/uncard ${esc(b.code)}">${t('cmd_uncard')}</button></div>` : ''}
    </section>`).join('')}</div>`;
}

function linkCard() {
  if (!isLive) return '';
  const opt = (v, label, on) => `<option value="${v}" ${on ? 'selected' : ''}>${label}</option>`;
  const made = ui.made ? `<div class="made"><p>${t('linkReady')} <b>${esc(ui.made.name)}</b></p>
      <input readonly id="made-link" value="${esc(ui.made.link)}" dir="ltr">
      <div class="actions"><button class="primary" data-act="copy-link">${ui.linkCopied ? t('linkCopied') : t('linkCopy')}</button>
      <a class="button" href="https://wa.me/?text=${encodeURIComponent(ui.made.link)}" target="_blank" rel="noopener">${t('linkWa')}</a></div></div>` : '';
  return `<details class="card opens" data-stay="make-link" ${ui.open.has('make-link') || ui.made || ui.linkErr ? 'open' : ''}><summary>${t('makeLink')}${icon('down', 'chev')}</summary><p class="muted">${t('makeLinkHint')}</p>
    <form id="make-link" class="editform">
      <div class="two"><label>${t('linkName')}<input id="ml-name" required maxlength="60"></label>
        <label>${t('linkRole')}<select id="ml-role">${opt('manager', t('roleManager'), true)}${opt('admin', t('roleAdmin'))}</select></label></div>
      <div class="two"><label>${t('house')}<select id="ml-house">${HOUSES.map(h => opt(h.id, h.name[ui.lang], h.id === ui.house)).join('')}</select></label>
        <label>${t('linkLang')}<select id="ml-lang">${opt('fa', 'فارسی', true)}${opt('ar', 'العربية')}</select></label></div>
      ${ui.linkErr ? `<p class="err">${t('linkErr')} ${esc(ui.linkErr)}</p>` : ''}
      <div class="actions"><button class="primary">${t('linkMake')}</button></div>
    </form>${made}</details>`;
}

function viewOverview() {
  return `<div class="grid">${HOUSES.map(h => {
    const v = dayView(bookings, h.id, today);
    const p = progress(store.daily[dailyKey(h.id, today)], DAILY_TASKS);
    const open = openCheckouts(bookings, store.checkouts, h.id, today).length;
    const flagged = Object.entries(store.checkouts).filter(([c, e]) =>
      e.done && (e.feedback?.block || e.feedback?.rating <= 2) && all.find(b => b.code === c)?.house === h.id).length;
    return `<section class="card house" data-act="open" data-house="${h.id}">
      <h3>${h.name[ui.lang]}</h3>
      <div class="kv"><span>${t('arrivals')}</span><b>${v.arrivals.length}</b></div>
      <div class="kv"><span>${t('departures')}</span><b>${v.departures.length}</b></div>
      <div class="kv"><span>${t('staying')}</span><b>${guests(v.staying)} ${t('guests')}</b></div>
      <div class="kv"><span>${t('dailyOf')}</span><b class="${p.complete ? 'okc' : ''}">${p.done}/${p.total}</b></div>
      <div class="kv"><span>${t('openCheckouts')}</span><b class="${open ? 'badc' : ''}">${open}</b></div>
      <div class="kv"><span>${t('blocked')} / ${t('lowRating')}</span><b>${flagged}</b></div>
    </section>`;
  }).join('')}</div>${linkCard()}`;
}

// time since a request came in, e.g. «۳ ساعت پیش»
function ago(iso) {
  const h = (Date.now() - Date.parse(iso)) / 3600000;
  if (!(h >= 0)) return '';
  const n = (v, u) => new Intl.NumberFormat(ui.lang === 'fa' ? 'fa-IR' : 'ar-IQ').format(Math.floor(v)) + ' ' + t(u);
  return h < 1 ? t('justNow') : h < 24 ? n(h, 'hoursAgo') : n(h / 24, 'daysAgo');
}

// the bot's private review message for the admin holding the request: same text, same buttons, pressed through the bot
function reviewScreen(r) {
  const busy = !isLive || (ui.acted?.code === r.code && !ui.acted.error); // sample data presses nothing
  const btn = ([label, data, url]) => url
    ? `<a class="button" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`
    : `<button class="small" data-act="press" data-code="${esc(r.code)}" data-data="${esc(data)}" ${busy ? 'disabled' : ''}>${esc(label)}</button>`;
  const note = r.note && r.note.t;
  return `<div class="screen"><p class="muted">${t('screenTitle')}</p>
    <div class="screen-text">${esc(r.screen.t)}</div>
    ${(r.screen.b || []).map(row => `<div class="kb">${row.map(btn).join('')}</div>`).join('')}
    ${note ? `<p class="note">${esc(r.note.t)}</p>` : ''}
    ${note && r.note.ask_dates ? `<form class="dates-form" data-code="${esc(r.code)}">
      <input name="dates" dir="ltr" inputmode="numeric" placeholder="1405/10/17-1405/10/20" required>
      <button class="small primary" ${busy ? 'disabled' : ''}>${t('sendDates')}</button></form>` : ''}</div>`;
}

// a message to the pilgrim, sent by the bot as in Telegram; the bot's answer (sent or not delivered) shows in the «ربات» tab
function pilgrimForm(b) {
  if (!isLive || !isAdmin() || !b.canMsg) return '';
  const id = 'msg-' + b.code;
  return `<details data-stay="${esc(id)}" ${ui.open.has(id) ? 'open' : ''}><summary>${t('msgTitle')}${icon('down', 'chev')}</summary>
    <p class="muted">${t('msgNote')}</p>
    <form class="chat-form pilgrim-form" data-code="${esc(b.code)}"><textarea name="text" rows="3" maxlength="500" dir="auto" required aria-label="${t('msgTitle')}"
      ${ui.chatBusy ? 'disabled' : ''}>${esc(ui.drafts[b.code] || '')}</textarea><button class="small primary" ${ui.chatBusy ? 'disabled' : ''}>${t('botSend')}</button></form></details>`;
}

// pilgrims' date-change requests: the same two buttons as the card in the admin group, pressed through the bot
function dateRequestCard() {
  return !dateRequests.length ? '' : `<section class="card"><div class="head"><h3>${t('dateReqTitle')}</h3><span class="badge wait">${dateRequests.length}</span></div>
    <p class="muted">${t('dateReqNote')}</p>${dateRequests.map(r => {
      const acted = ui.acted?.code === r.code && ui.acted.action === 'date' ? ui.acted : null;
      const btn = (data, label, cls) => `<button class="small ${cls}" data-act="date-req" data-code="${esc(r.code)}" data-data="${esc(data)}" ${
        !isLive || (acted && !acted.error) ? 'disabled' : ''}>${label}</button>`;
      return `<div class="req"><div class="row guest"><b>${esc(r.guest)}</b>
          <div class="meta"><span class="room">${houseName(r.house)}${r.rooms.length ? `، ${t('room')} ${esc(r.rooms.join('، '))}` : ''}</span></div>
          <div class="meta"><bdi>${esc(r.code)}</bdi> <bdi>${esc(r.phone)}</bdi></div>${callBtn(r)}</div>
        <p class="muted">${t('dateReqOld')} ${stayText(r.entry, r.exit)}</p>
        <p><b>${t('dateReqNew')} ${stayText(r.newEntry, r.newExit)}</b></p>
        <p class="muted">${t('reqSince')} ${ago(r.at)}</p>
        <div class="pair">${btn(r.ok, t('dateReqOk'), 'primary')}${btn(r.no, t('dateReqNo'), '')}</div>
        ${acted ? `<p class="${acted.error ? 'err' : 'note'}" role="status">${acted.error
          ? t('actErr') + ' ' + esc(t('actErr_' + acted.error) || acted.error) : t('actSending')}</p>` : ''}</div>`;
    }).join('')}</section>`;
}

const ASK_REF = ['not_listed', 'inactive', 'sent', 'unknown']; // still waiting for the referrer
function viewRequests() {
  const kids = r => r.children ? `، ${r.children} ${t('children')}` : '';
  const urgent = noShowCard() + dateRequestCard();
  const busy = r => ui.acted?.code === r.code && !ui.acted.error;
  return `${urgent ? `<div class="columns">${urgent}</div>` : ''}<p class="note">${t('reqNote')}</p>
    <div class="columns">${requests.map(r => `<section class="card req">
      <div class="head"><h3>${esc(r.guest)}</h3>${r.status === 'in_review' ? `<span class="badge">${t('reqReviewing')}</span>` : `<span class="badge wait">${t('reqWaiting')}</span>`}</div>
      <div class="guest"><b>${houseName(r.house)}</b>
        <div class="meta"><span>${r.entry ? stayText(r.entry, r.exit) : '–'}</span><span>${people(r)}${kids(r)}</span></div>
        <div class="meta"><bdi>${esc(r.code)}</bdi> <bdi>${esc(r.phone)}</bdi></div>${callBtn(r)}</div>
      ${r.flags ? `<p class="err">${esc(r.flags).replace(/\n/g, '<br>')}</p>` : ''}
      ${r.status === 'in_review' && r.reviewer ? `<p class="muted">${t('reqReviewing')}: ${esc(r.reviewer)}</p>` : ''}
      ${r.held.length ? `<p class="muted">${t('reqHeld')} ${esc(r.held.join('، '))}</p>` : ''}
      ${r.refName ? `<p class="muted">${t('reqReferrer')} ${esc(r.refName)} <bdi>${esc(r.refPhone)}</bdi></p>` : ''}
      ${r.refState ? `<p>${t('ref_' + r.refState)}</p>` : ''}
      ${r.repeat ? `<p class="muted">${t(r.refState === 'upcoming' ? 'reqOther' : 'reqRepeat')} <bdi>${esc(r.repeat)}</bdi></p>` : ''}
      ${r.notes ? `<p class="muted">${t('reqNotes')} ${esc(r.notes)}</p>` : ''}
      <p class="muted">${t('reqSince')} ${ago(r.created)}</p>
      <div class="actions">${isLive && r.status === 'pending' && !r.reviewer && !busy(r)
        ? `<button class="small primary" data-act="review" data-code="${esc(r.code)}">${t('reqReview')}</button>` : ''}
        ${isLive && r.status === 'pending' && ASK_REF.includes(r.refState) && !busy(r)
        ? `<button class="small" data-act="ask-ref" data-code="${esc(r.code)}">${t('reqAskRef')}</button>` : ''}
        <button class="small" data-act="copy-code" data-code="${esc(r.code)}">${ui.codeCopied === r.code ? t('linkCopied') : t('copyCode')}</button></div>
      ${r.asked && ASK_REF.includes(r.refState) ? `<p class="muted">${t('reqAsked')} ${ago(r.asked)}</p>` : ''}
      ${r.status === 'in_review' && r.mine && !r.screen ? `<p class="muted">${t('reqMineNoScreen')}</p>` : ''}
      ${r.screen ? reviewScreen(r) : ''}
      ${pilgrimForm(r)}
      ${ui.acted?.code === r.code ? `<p class="${ui.acted.error ? 'err' : 'note'}">${ui.acted.error
        ? t('actErr') + ' ' + esc(t('actErr_' + ui.acted.error) || ui.acted.error)
        : t(!ui.acted.sent ? 'actSending' : ui.acted.action === 'review' ? 'reqReviewSent' : 'actSent')}</p>` : ''}
    </section>`).join('') || empty(t('reqNone'))}</div>`;
}

// the bot's own commands for one booking, run in the «🤖 ربات» tab
const BOOKING_CMDS = ['edit', 'cancel', 'move', 'assign', 'split'];
const CHAT_SHOWN = 3; // newest bot messages shown; older ones behind «پیام‌های قبلی»
const BOT_QUICK = ['book', 'unassigned', 'busy', 'block', 'pending'];

// the admin's private chat with the bot: its last messages (new or edited), their buttons, and a box to answer
function viewBot() {
  if (!isLive) return `<section class="card"><p class="muted">${t('liveOnly')}</p></section>`;
  if (!ui.user.tg) return `<section class="card"><p class="err">${t('botNoTg')}</p></section>`;
  if (!ui.chat && !ui.chatBusy && !ui.chatErr) { ui.chatBusy = true; queueMicrotask(() => chatSend({})); } // first visit: read the chat
  const all = ui.chat || [];
  const ask = [...all].reverse().find(m => m.kind === 'msg');
  const older = ui.chatAll ? 0 : Math.max(0, all.length - CHAT_SHOWN); // a phone screen fits about this many
  const msgs = all.slice(older);
  const btn = (m, [label, data, url]) => url
    ? `<a class="button" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`
    : `<button class="small" data-act="chat-btn" data-id="${m.id}" data-data="${esc(data)}" ${ui.chatBusy ? 'disabled' : ''}>${esc(label)}</button>`;
  return `<p class="note">${t('botNote')}</p>
    <div class="kb quick">${BOT_QUICK.map(c => `<button class="small" data-act="bot-cmd" data-cmd="/${c}" ${ui.chatBusy ? 'disabled' : ''}>${t('cmd_' + c)}</button>`).join('')}
</div>
    <details class="card" data-stay="addref" ${ui.open.has('addref') ? 'open' : ''}><summary>${t('addref')}${icon('down', 'chev')}</summary><form id="addref-form" class="editform">
      <label>${t('addrefName')}<input name="name" required minlength="3" maxlength="60" autocomplete="off"></label>
      <label>${t('addrefPhone')}<input name="phone" type="tel" dir="ltr" required maxlength="25" autocomplete="off" placeholder="09121234567"></label>
      <button class="primary" ${ui.chatBusy ? 'disabled' : ''}>${t('addref')}</button><p class="muted">${t('addrefHint')}</p></form></details>
    <section class="card chat">${older ? `<button class="small" data-act="chat-all">${t('botOlder')} (${older})</button>` : ''}${msgs.map(m => m.kind === 'alert' ? `<p class="note">${esc(m.text)}</p>`
      : `<div class="screen"><div class="screen-text">${esc(m.text)}</div>${(m.b || []).map(row => `<div class="kb">${row.map(x => btn(m, x)).join('')}</div>`).join('')}</div>`).join('')
      || `<p class="muted">${t('botEmpty')}</p>`}
      ${ui.chatBusy ? `<p class="muted">${t('actSending')}</p>` : ''}
      ${ui.chatErr ? `<p class="err">${t('actErr')} ${esc(t('botErr_' + ui.chatErr) || ui.chatErr)}</p>` : ''}
      <form id="chat-form" class="chat-form"><textarea id="chat-text" rows="2" maxlength="500" autocomplete="off" dir="auto"
        placeholder="${ask?.ask ? t('botAnswer') : t('botType')}" ${ui.chatBusy ? 'disabled' : ''}></textarea>
        <button class="small primary" ${ui.chatBusy ? 'disabled' : ''}>${t('botSend')}</button>
        <button type="button" class="round" data-act="chat-reload" aria-label="${t('reload')}" ${ui.chatBusy ? 'disabled' : ''}>${icon('reload')}</button></form>
    </section>`;
}

// one call: send (or only read, with no kind) and show the bot's last messages; the bot answers within the call
async function chatSend(body) {
  ui.chatBusy = true; ui.chatErr = null; ui.chatAll = false; render();
  try {
    const r = await netFetch(CHAT_URL, { method: 'POST', cache: 'no-store',
      headers: { 'X-Panel-Key': localStorage.getItem(API_KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || 'HTTP ' + r.status);
    ui.chat = d.chat;
    if (/^xcy_/.test(body.data || '')) takeFresh(await loadLive()); // a confirmed cancel: the booking leaves the other tabs
  } catch (err) { ui.chatErr = err.name === 'TimeoutError' ? 'timeout' : err.message || String(err); }
  ui.chatBusy = false; render();
  document.querySelector('.chat .screen:last-of-type')?.scrollIntoView({ block: 'nearest' });
}

const TABS = {
  today: ['tabToday', viewToday],
  requests: ['tabRequests', viewRequests],
  // daily: ['tabDaily', viewDaily], // hidden for now (Seyed, 15 Dec 2026); put back to show the daily checklist
  checkout: ['tabCheckout', viewCheckout],
  bookings: ['tabBookings', viewBookings],
  reports: ['tabReports', viewReports],
  feedback: ['tabFeedback', viewFeedback],
  cards: ['tabCards', viewCards],
  overview: ['tabOverview', viewOverview],
  bot: ['tabBot', viewBot],
};

function render() {
  // signed in but the server cannot be reached: never sample data, an admin could take it for real requests
  if (noConnection) {
    appEl.innerHTML = `<div class="boot" role="alert"><p>${T.fa.noConn}</p><p>${T.ar.noConn}</p>
      <button class="primary" data-act="reload">${T.fa.retry} / ${T.ar.retry}</button>
      <p dir="ltr"><small>${esc(live.error)}</small></p></div>`;
    return;
  }
  document.documentElement.lang = ui.lang;
  document.title = t('title');
  const tabs = Object.keys(TABS).filter(k => (isAdmin() || !ADMIN_TABS.includes(k)) && (k !== 'cards' || isOwner()));
  const openCount = openCheckouts(bookings, store.checkouts, ui.house, today).length;
  const houseSelect = isAdmin() && !ALL_HOUSES.includes(ui.tab);
  const count = { checkout: openCount, requests: requests.length + dateRequests.length, cards: proposals.length };
  const tabBtn = k => `<button ${ui.tab === k ? 'aria-current="page"' : ''} data-act="tab" data-tab="${k}">${icon(k)}<span>${t(TABS[k][0])}</span>${
    count[k] ? `<span class="count">${count[k]}</span>` : ''}</button>`;
  // more than five tabs do not fit a phone: these four stay in the bar, the rest open from «بیشتر» (Seyed, 28 Dec 2026)
  const bar = tabs.length > 5 ? ['today', 'requests', 'bookings', 'bot'] : tabs;
  const more = tabs.filter(k => !bar.includes(k)), moreCount = more.reduce((n, k) => n + (count[k] || 0), 0);
  const place = ALL_HOUSES.includes(ui.tab) ? t(TABS[ui.tab][0]) : houseName(ui.house);
  $('#app').innerHTML = `<div class="scene ${ui.tab === 'today' ? 'tiles' : ''}"><div class="shell">
    <nav class="menu">${bar.map(tabBtn).join('')}${!more.length ? '' : `<button class="more-button" popovertarget="more-tabs" ${more.includes(ui.tab) ? 'aria-current="true"' : ''}>${
      icon('more')}<span>${t('tabMore')}</span>${moreCount ? `<span class="count">${moreCount}</span>` : ''}</button><div id="more-tabs" popover>${more.map(tabBtn).join('')}</div>`}</nav>
    <div class="panel-page"><header>
      <img class="logo" src="${new URL('img/logo.webp', HERE)}" alt="">
      <div class="brand"><h1 class="${houseSelect ? 'sr' : ''}">${place}</h1>${houseSelect ? `<select id="house" aria-label="${t('house')}">${HOUSES.map(h =>
        `<option value="${h.id}" ${h.id === ui.house ? 'selected' : ''}>${h.name[ui.lang]}</option>`).join('')}</select>` : ''}<span>${isLive ? esc(who()) : t('title')}</span></div>
      <div class="controls">
        ${isLive ? '' : `<label><span class="sr">${t('viewAs')}</span><select id="user">${USERS.map(u =>
          `<option value="${u.id}" ${u.id === ui.user.id ? 'selected' : ''}>${u.name[ui.lang]}</option>`).join('')}</select></label>`}
        <button data-act="lang">${t('lang')}</button>
      </div>
    </header>
    <main>${TABS[ui.tab][1]()}</main>
    <footer>${isLive
      ? `<p><span class="badge ok">${t('live')}</span> ${t('liveAt')} ${fmtTime(Date.parse(live.generatedAt), ui.lang)}
         <button data-act="reload">${t('reload')}</button> <button data-act="disconnect">${t('logout')}</button></p>`
      : `<p><span class="badge">${t('demoMode')}</span> ${t('demo')}</p>
         ${live?.error ? `<p class="err">${t('keyOld')}</p>` : ''}
         <form id="connect" class="connect"><input type="password" id="api-key" placeholder="${t('keyLabel')}" autocomplete="off">
         <button>${t('connect')}</button></form>`}
      ${isLive ? '' : `<button data-act="reset">${t('reset')}</button>`}</footer></div></div></div>`;
}

function who() { return ui.user.name[ui.lang]; }

document.addEventListener('change', e => {
  let el = e.target;
  if (el.classList.contains('jd')) { // an Iranian day/month/year menu: set the hidden ISO date, then act as its date box
    const g = el.closest('.jdate'), v = p => +g.querySelector(`[data-part="${p}"]`).value;
    el = g.querySelector('input'); el.value = isoFromJalali(v('y'), v('m'), v('d'));
  }
  if (el.id === 'user') return setUser(el.value);
  if (el.id === 'house') { ui.house = el.value; ui.editing = null; return render(); }
  if (el.id === 'date' && el.value) { ui.date = el.value; return render(); }
  if (el.id === 'rep-from' && el.value) { ui.from = el.value; return render(); }
  if (el.id === 'rep-to' && el.value) { ui.to = el.value; return render(); }
  const act = el.dataset.act;
  if (act === 'tick') {
    const scope = el.dataset.scope;
    let ticks;
    if (scope === 'daily') ticks = store.daily[dailyKey(ui.house, today)] ??= {};
    else ticks = (store.checkouts[scope.slice(3)] ??= {}).items ??= {};
    if (el.checked) ticks[el.dataset.id] = { by: who(), at: Date.now() };
    else delete ticks[el.dataset.id];
    save(); render();
  }
  if (act === 'block') {
    ((store.checkouts[el.dataset.code] ??= {}).feedback ??= {}).block = el.checked;
    save();
  }
});

// every press draws the page again: remember which stays are open, or a tick would close the card
document.addEventListener('toggle', e => {
  const code = e.target.dataset?.stay;
  if (code && e.target.isConnected) ui.open[e.target.open ? 'add' : 'delete'](code);
}, true);

document.addEventListener('submit', async e => {
  if (e.target.classList.contains('dates-form')) {
    e.preventDefault();
    return pressBotButton(e.target.dataset.code, 'dates', { text: e.target.elements.dates.value.trim() });
  }
  if (e.target.classList.contains('pilgrim-form')) {
    e.preventDefault();
    const code = e.target.dataset.code, text = e.target.elements.text.value.trim();
    if (!text) return;
    ui.drafts[code] = text; // kept until the bot has it, so a lost connection does not lose the text
    ui.tab = 'bot'; sessionStorage.setItem('panel-tab', 'bot'); scrollTo(0, 0);
    await chatSend({ kind: 'pilgrim', code, text });
    if (!ui.chatErr) { delete ui.drafts[code]; ui.open.delete('msg-' + code); }
    return;
  }
  if (e.target.id === 'chat-form') {
    e.preventDefault();
    const text = $('#chat-text').value.trim();
    if (!text) return;
    const ask = [...(ui.chat || [])].reverse().find(m => m.kind === 'msg');
    return chatSend(text.startsWith('/') ? { kind: 'cmd', text } : { kind: 'text', text, reply: ask?.ask ? ask.id : 0 });
  }
  if (e.target.id === 'addref-form') {
    e.preventDefault();
    const f = new FormData(e.target);
    ui.open.delete('addref');
    return chatSend({ kind: 'cmd', text: `/addref ${f.get('name').trim()} ${f.get('phone').trim()}` });
  }
  if (e.target.id === 'block-form') {
    e.preventDefault();
    const f = new FormData(e.target), from = $('#block-from').value, to = $('#block-to').value, noEnd = f.has('open');
    const rooms = f.has('all') ? ['all'] : f.getAll('room');
    const err = !rooms.length ? 'errRooms' : from < today ? 'blockPast' : !noEnd && to <= from ? 'blockOrder' : '';
    if (err) { $('#block-err').textContent = t(err); return; }
    ui.tab = 'bot'; sessionStorage.setItem('panel-tab', 'bot'); scrollTo(0, 0);
    return chatSend({ kind: 'cmd', text: ['/block', ui.house, ...rooms, jalali(from), noEnd ? '' : jalali(to), f.get('why')].filter(Boolean).join(' ') });
  }
  if (e.target.classList.contains('block-end')) {
    e.preventDefault();
    const i = e.target.dataset.i, b = blocks.filter(x => x.house === ui.house)[i], names = houseOf(ui.house).rooms;
    const r = blockEndLine(b, b.rooms.map(n => live.roomIds[ui.house][names.indexOf(n)]), new FormData(e.target).has('open') ? '' : $('#block-end-' + i).value, today);
    if (r.error) { e.target.querySelector('.err').textContent = t(r.error); return; }
    ui.tab = 'bot'; sessionStorage.setItem('panel-tab', 'bot'); scrollTo(0, 0);
    return chatSend({ kind: 'cmd', text: r.text });
  }
  if (e.target.id === 'make-link') {
    e.preventDefault();
    ui.made = null; ui.linkErr = null; ui.linkCopied = false;
    const role = $('#ml-role').value;
    const body = { name: $('#ml-name').value.trim(), role, house: role === 'manager' ? $('#ml-house').value : '',
      lang: $('#ml-lang').value, base: location.origin + location.pathname };
    try {
      const r = await netFetch(LINK_URL, { method: 'POST', cache: 'no-store',
        headers: { 'X-Panel-Key': localStorage.getItem(API_KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok || !d.link) throw new Error(d.error || 'HTTP ' + r.status);
      ui.made = d;
    } catch (err) { ui.linkErr = err.message || String(err); }
    return render();
  }
  if (e.target.id !== 'connect') return;
  e.preventDefault();
  const key = keyOf($('#api-key').value);
  if (key) { localStorage.setItem(API_KEY, key); location.reload(); }
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'search') { // filter in place: a re-render would drop the keyboard on phones
    const q = el.value.trim().toLowerCase();
    document.querySelectorAll('[data-q]').forEach(r => { r.hidden = !!q && !r.dataset.q.includes(q); });
    return;
  }
  if (el.dataset.act !== 'note') return;
  ((store.checkouts[el.dataset.code] ??= {}).feedback ??= {}).note = el.value;
  save(); // no render: keep the cursor in the text box
});

// a closed checkout of a real stay goes to the server (GuestFlags); only then does it leave the list
async function saveFeedback(code, entry) {
  try {
    const r = await netFetch(FEEDBACK_URL, { method: 'POST', cache: 'no-store',
      headers: { 'X-Panel-Key': localStorage.getItem(API_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, rating: entry.feedback.rating, note: entry.feedback.note || '', no_accept: !!entry.feedback.block }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || 'HTTP ' + r.status);
    entry.done = { by: who(), at: Date.now() };
    save();
  } catch (err) { alert(t('saveFailed') + ' ' + (err.message || err)); }
  render();
}

// press a bot button: the server waits for the bot and answers with the fresh feed. null = the answer got lost on the
// way (the bot may still have run), so look for the change instead of saying it failed; a refusal is an error
async function postAction(body) {
  let d;
  try {
    const r = await netFetch(ACTION_URL, { method: 'POST', cache: 'no-store',
      headers: { 'X-Panel-Key': localStorage.getItem(API_KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch (err) { return null; }
  if (d.error) throw new Error(d.error);
  return d.requests ? d : null;
}
function takeFresh(d) {
  if (!d?.requests) return;
  requests.splice(0, requests.length, ...d.requests);
  proposals.splice(0, proposals.length, ...(d.proposals || []));
  dateRequests.splice(0, dateRequests.length, ...(d.dateRequests || []));
  base.splice(0, base.length, ...d.bookings); // approved new dates show in the other tabs too
  applyEdits();
}
async function pollUntil(done, times) {
  const end = Date.now() + 40000; // also with a dead connection the buttons come back
  for (let i = 0; i < times && !done() && Date.now() < end; i++) {
    await new Promise(ok => setTimeout(ok, 2000)); // the bot needs a few seconds to answer
    takeFresh(await loadLive());
  }
}

async function pressBotButton(code, action, extra = {}) {
  const request = () => requests.find(r => r.code === code);
  const stamp = r => r ? JSON.stringify([r.status, r.screen?.at, r.note?.at, r.asked, r.refState]) : '';
  let before = stamp(request());
  // after «Start review» the lock shows a few seconds before the bot saves the review screen
  const answered = () => stamp(request()) !== before && !(request()?.mine && !request().screen);
  ui.acted = { code, action }; render();
  try {
    if (action === 'review' && request()?.card === false) { // no card in the admin group yet: the bot posts it, then the review starts
      const posted = await postAction({ code, action: 'card' }).catch(err => { if (err.message !== 'has_card') throw err; });
      if (posted) takeFresh(posted);
      else await pollUntil(() => request()?.card, 8);
      before = stamp(request());
    }
    const d = await postAction({ code, action, ...extra });
    if (d) takeFresh(d);
    else { ui.acted.sent = true; render(); await pollUntil(answered, 8); }
    if (!answered()) throw new Error('timeout');
    if (ui.acted?.code === code && !ui.acted.error) ui.acted = null;
  } catch (err) { ui.acted.error = err.message || String(err); }
  render();
}

// approve or reject a date-change request; the bot checks the rooms again and may refuse, then the request stays
async function answerDateRequest(code, data) {
  const open = () => dateRequests.some(r => r.code === code && [r.ok, r.no].includes(data));
  ui.acted = { code, action: 'date' }; render();
  try {
    const d = await postAction({ code, action: 'date', data });
    if (d) takeFresh(d);
    else await pollUntil(() => !open(), 6);
    if (open()) throw new Error(d ? 'date_kept' : 'timeout');
    ui.acted = null;
  } catch (err) { ui.acted.error = err.message || String(err); }
  render();
}

// ✅ came / ❌ did not come: the bot saves it, tells the admins about a no-show, and keeps an earlier answer
async function answerArrival(code, v) {
  const want = v === 'y' ? 'arrived' : 'no_show', saved = () => base.find(b => b.code === code)?.arrival || '';
  const guest = base.find(b => b.code === code)?.guest || code;
  ui.acted = { code, action: 'arrival' }; ui.arrivalSaved = ''; render();
  try {
    const d = await postAction({ code, action: 'arrival', data: v });
    if (d) takeFresh(d);
    else await pollUntil(() => saved() === want, 6);
    if (saved() !== want) throw new Error(saved() ? 'arrival_other' : 'timeout');
    ui.acted = null;
    ui.arrivalSaved = `${guest}: ${t(v === 'y' ? 'arrSavedYes' : 'arrSavedNo')}`;
  } catch (err) { ui.acted.error = err.message || String(err); }
  render();
}

// an owner approves (y) or rejects (n) a card proposal: the bot's cd_ button, pressed as that owner
async function decideCard(code, decision) {
  ui.acted = { code, action: 'decide' }; render();
  try {
    const d = await postAction({ code, action: 'decide', decision });
    if (d) takeFresh(d);
    else await pollUntil(() => !proposals.some(p => p.code === code), 6);
    ui.acted = null;
  } catch (err) { ui.acted.error = err.message || String(err); }
  render();
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
  const act = el.dataset.act;
  if (act === 'tab') { ui.tab = el.dataset.tab; sessionStorage.setItem('panel-tab', ui.tab); ui.editing = null; ui.copied = false; scrollTo(0, 0); }
  else if (act === 'lang') ui.lang = ui.lang === 'fa' ? 'ar' : 'fa';
  else if (act === 'day') ui.date = addDays(ui.date, +el.dataset.d);
  else if (act === 'open') { ui.house = el.dataset.house; ui.tab = 'today'; ui.date = today; }
  else if (act === 'rate') {
    ((store.checkouts[el.dataset.code] ??= {}).feedback ??= {}).rating = +el.dataset.n;
    save();
  } else if (act === 'close') {
    const entry = store.checkouts[el.dataset.code];
    if (!canCloseCheckout(entry, CHECKOUT_TASKS)) return;
    if (entry.feedback?.block && !String(entry.feedback.note || '').trim()) return void alert(t('noteNeeded'));
    if (isLive) return void saveFeedback(el.dataset.code, entry);
    entry.done = { by: who(), at: Date.now() };
    save();
  } else if (act === 'edit') { ui.editing = el.dataset.code; ui.err = null; ui.draft = null; }
  else if (act === 'cancel-edit') { ui.editing = null; ui.err = null; ui.draft = null; }
  else if (act === 'save-edit') {
    const b = all.find(x => x.code === el.dataset.code);
    const entry = $('#edit-entry').value, exit = $('#edit-exit').value;
    const rooms = [...document.querySelectorAll('.edit-room:checked')].map(x => x.value);
    const errs = editErrors(bookings, b, entry, exit, rooms);
    if (errs.length) {
      const clash = errs.includes('errClash') ? ' ' + roomClashes(bookings, b.house, rooms, entry, exit, b.code).join('، ') : '';
      ui.err = errs.map(k => t(k)).join(' ') + clash;
      ui.draft = { entry, exit, rooms };
    } else {
      store.edits[b.code] = { ...store.edits[b.code], entry, exit, rooms, editedBy: who(), editedAt: Date.now() };
      save(); ui.editing = null; ui.err = null; ui.draft = null;
    }
  } else if (act === 'cancel-booking') {
    if (!confirm(t('confirmCancel'))) return;
    store.edits[el.dataset.code] = { ...store.edits[el.dataset.code], cancelled: true, cancelledBy: who(), cancelledAt: Date.now() };
    save(); ui.editing = null;
  } else if (act === 'rep-mode') {
    ui.repMode = el.dataset.m; ui.copied = false; ui.free = null;
    ui.freeP = ui.repMode === 'free' ? 1 : 7; // "tonight" only makes sense for empty rooms
    if (BOT_REPORTS[ui.repMode] && isLive) { loadFree(); return; }
  } else if (act === 'free-p') {
    ui.freeP = el.dataset.p === 'custom' ? 'custom' : +el.dataset.p; ui.copied = false;
    if (ui.freeP !== 'custom' && isLive) { loadFree(); return; }
    ui.free = null;
  } else if (act === 'free-run') { ui.copied = false; loadFree(); return; }
  else if (act === 'copy-free') { navigator.clipboard?.writeText(ui.free?.text || ''); ui.copied = true; }
  else if (act === 'decide') { decideCard(el.dataset.code, el.dataset.d); return; }
  else if (act === 'bot-cmd') {
    ui.tab = 'bot'; sessionStorage.setItem('panel-tab', 'bot'); scrollTo(0, 0);
    chatSend({ kind: 'cmd', text: el.dataset.cmd }); return;
  } else if (act === 'chat-btn') { chatSend({ kind: 'btn', message_id: +el.dataset.id, data: el.dataset.data }); return; }
  else if (act === 'chat-reload') { chatSend({}); return; }
  else if (act === 'chat-all') ui.chatAll = true;
  else if (act === 'reload') { location.reload(); return; }
  else if (act === 'disconnect') { localStorage.removeItem(API_KEY); location.reload(); return; }
  else if (act === 'date-req') { answerDateRequest(el.dataset.code, el.dataset.data); return; }
  else if (act === 'arrival') { answerArrival(el.dataset.code, el.dataset.v); return; }
  else if (act === 'review') { pressBotButton(el.dataset.code, 'review'); return; }
  else if (act === 'ask-ref') { pressBotButton(el.dataset.code, 'ask_ref'); return; }
  else if (act === 'press') { pressBotButton(el.dataset.code, 'press', { data: el.dataset.data }); return; }
  else if (act === 'copy-code') { navigator.clipboard?.writeText(el.dataset.code); ui.codeCopied = el.dataset.code; }
  else if (act === 'copy-link') { navigator.clipboard?.writeText(ui.made.link); $('#made-link')?.select(); ui.linkCopied = true; }
  else if (act === 'install') { installPrompt?.prompt(); installPrompt = null; }
  else if (act === 'install-later') localStorage.setItem('install-later', '1');
  else if (act === 'reset') {
    localStorage.removeItem(KEY);
    store.daily = {}; store.checkouts = {}; store.edits = {};
    applyEdits();
  } else return;
  render();
});

render();
