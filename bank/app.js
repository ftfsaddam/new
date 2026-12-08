{
'use strict';
/* ---------- storage (IndexedDB on this phone) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open('bank-hisab', 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore('entries', { keyPath: 'id' });
          d.createObjectStore('meta', { keyPath: 'k' });
        };
        r.onsuccess = () => { DB.db = r.result; res(); };
        r.onerror = () => res();
      } catch (e) { res(); }
    });
  },
  req(store, mode, fn) {
    if (!DB.db) return Promise.resolve(null);
    return new Promise((res, rej) => {
      const t = DB.db.transaction(store, mode);
      const q = fn(t.objectStore(store));
      t.oncomplete = () => res(q && q.result);
      t.onerror = () => rej(t.error);
    });
  },
  all: s => DB.req(s, 'readonly', o => o.getAll()),
  put: (s, v) => DB.req(s, 'readwrite', o => o.put(v)),
  del: (s, k) => DB.req(s, 'readwrite', o => o.delete(k)),
};

/* ---------- icons ---------- */
const sw = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  coin: `<circle ${sw} cx="12" cy="12" r="9.5"/><text x="12" y="17" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor">৳</text>`,
  card: `<rect ${sw} x="3" y="5" width="18" height="14" rx="2"/><path ${sw} d="M3 10h18M7 15h4"/>`,
  wallet: `<rect ${sw} x="3" y="6" width="18" height="13" rx="2"/><path ${sw} d="M16 12.5h3M3 9l13-5 1 2"/>`,
  home: `<path ${sw} d="M3 11l9-7 9 7v9H3z"/><path ${sw} d="M10 20v-5h4v5"/>`,
  list: `<path ${sw} d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>`,
  chart: `<path ${sw} d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`,
  gear: `<circle ${sw} cx="12" cy="12" r="3.5"/><path ${sw} d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>`,
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;

/* entry types: আদায়, and two kinds of জমা */
const TYPES = {
  adai:    { name: 'আদায়', icon: 'coin',   color: '#0d7680', cls: 'ca', seg: 'ta' },
  kisti:   { name: 'কিস্তি জমা', short: 'কিস্তি', icon: 'card',   color: '#8a4fbf', cls: 'ck', seg: 'tk' },
  sonchoy: { name: 'সঞ্চয় জমা', short: 'সঞ্চয়', icon: 'wallet', color: '#c26a12', cls: 'cs', seg: 'ts' },
};
const TK = ['adai', 'kisti', 'sonchoy'];
const ic = ty => { const c = TYPES[ty]; return `<div class="ic" style="background:${c.color}22;color:${c.color}">${svg(c.icon)}</div>`; };

/* ---------- state & helpers ---------- */
const S = { entries: [], set: { k: 'settings' }, tab: 'home', q: '', ftype: 'all', fmonth: null, fsam: null, rmode: 'day', rdate: null };
const num = n => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);
const tk = n => '৳ ' + num(n);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const enDigits = s => String(s ?? '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const bnDigits = s => String(s ?? '').replace(/[0-9]/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const fmtDate = (s, o) => new Intl.DateTimeFormat('bn-BD', o).format(parseD(s));
const dayLabel = s => { const y = new Date(); y.setDate(y.getDate() - 1);
  return s === todayStr() ? 'আজ' : s === ymd(y) ? 'গতকাল' : fmtDate(s, { day: 'numeric', month: 'long', weekday: 'short' }); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = s => document.querySelector(s);
const sum = (arr, type) => arr.filter(e => !type || e.type === type).reduce((a, e) => a + e.amount, 0);
const sortE = arr => arr.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const samities = () => [...new Set(S.entries.map(e => e.samity).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'bn'));

/* members remembered by code (latest entry wins) */
function members() {
  const m = new Map();
  for (const e of S.entries.slice().sort((a, b) => a.updatedAt - b.updatedAt)) if (e.code) m.set(e.code, { name: e.name, code: e.code, samity: e.samity });
  return [...m.values()];
}

let toastT;
function toast(msg, undoFn) {
  const el = $('#toast');
  el.innerHTML = esc(msg) + (undoFn ? `<button id="undoB">ফিরিয়ে আনুন</button>` : '');
  el.classList.add('show');
  if (undoFn) $('#undoB').onclick = () => { undoFn(); el.classList.remove('show'); };
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), undoFn ? 5000 : 1800);
}

/* ---------- views ---------- */
const NAV = [['home', 'home', 'হোম'], ['list', 'list', 'সব হিসাব'], ['add', null, ''], ['report', 'chart', 'রিপোর্ট'], ['settings', 'gear', 'সেটিংস']];
function renderNav() {
  $('#nav').innerHTML = NAV.map(([k, i, l]) => k === 'add'
    ? `<button class="fab" data-nav="add" aria-label="নতুন এন্ট্রি">+</button>`
    : `<button data-nav="${k}" class="${S.tab === k ? 'on' : ''}">${svg(i)}${esc(l)}</button>`).join('');
}
function entryRow(e) {
  const ty = TYPES[e.type];
  const title = e.name || ty.name;
  const sub = [e.code ? 'কোড ' + bnDigits(e.code) : '', e.samity, e.note].filter(Boolean).join(' · ');
  const tag = (e.type === 'adai' || !e.name) ? '' : `<span class="tag" style="background:${ty.color}">${esc(ty.short)}</span>`;
  return `<button class="it" data-edit="${esc(e.id)}">${ic(e.type)}<div class="t">${esc(title)}${tag}<small>${esc(sub || ty.name)}</small></div><div class="amt ${ty.cls}">${esc(tk(e.amount))}</div></button>`;
}
function groupByDay(list) {
  const out = []; let cur = null;
  for (const e of sortE(list)) {
    if (!cur || cur.d !== e.date) { cur = { d: e.date, items: [] }; out.push(cur); }
    cur.items.push(e);
  }
  return out.map(g => `<div class="day"><span>${esc(dayLabel(g.d))}</span><span>${esc(tk(sum(g.items)))}</span></div>` + g.items.map(entryRow).join('')).join('');
}
const kp = list => `<div class="kp">${TK.map(k => `<div><small>${esc(TYPES[k].name)}</small><b class="${TYPES[k].cls}">${esc(tk(sum(list, k)))}</b></div>`).join('')}</div>`;

function vHome() {
  const td = todayStr(), m = td.slice(0, 7);
  const tl = S.entries.filter(e => e.date === td), ml = S.entries.filter(e => e.date.startsWith(m));
  $('#sub').textContent = fmtDate(td, { day: 'numeric', month: 'long' });
  const recent = sortE(S.entries).slice(0, 20);
  return `<div class="bal"><small>আজকের আদায়</small><div class="big">${esc(tk(sum(tl, 'adai')))}</div>
    <div class="tiles"><div><small>কিস্তি জমা</small><b>${esc(tk(sum(tl, 'kisti')))}</b></div><div><small>সঞ্চয় জমা</small><b>${esc(tk(sum(tl, 'sonchoy')))}</b></div><div><small>মোট জমা</small><b>${esc(tk(sum(tl, 'kisti') + sum(tl, 'sonchoy')))}</b></div></div></div>
    ${needBackup() ? `<button class="it" data-backup style="margin-top:10px;background:#fff4d6;color:#5a4300"><b>⚠ অনেকদিন ব্যাকআপ নেওয়া হয়নি। এখনই নিন</b></button>` : ''}
    <h2>এই মাস (${esc(fmtDate(m + '-01', { month: 'long' }))})</h2>${kp(ml)}
    <h2>সাম্প্রতিক এন্ট্রি</h2>${recent.length ? groupByDay(recent) : `<div class="empty">এখনো কোনো এন্ট্রি নেই। নিচের + চেপে প্রথম এন্ট্রি দিন।</div>`}`;
}
function vList() {
  $('#sub').textContent = '';
  const months = [...new Set(S.entries.map(e => e.date.slice(0, 7)))].sort().reverse();
  const q = enDigits(S.q.trim().toLowerCase());
  let list = S.entries.filter(e => (S.ftype === 'all' || e.type === S.ftype) && (!S.fmonth || e.date.startsWith(S.fmonth)) && (!S.fsam || e.samity === S.fsam));
  if (q) list = list.filter(e => [e.name, e.code, e.samity, e.note].some(v => (v || '').toLowerCase().includes(q)));
  const sams = samities();
  return `<div class="seg">${[['all', 'সব'], ['adai', 'আদায়'], ['kisti', 'কিস্তি'], ['sonchoy', 'সঞ্চয়']].map(([k, l]) => `<button data-ftype="${k}" class="${S.ftype === k ? 'act' : ''}">${l}</button>`).join('')}</div>
    <input class="search" id="q" type="search" placeholder="খুঁজুন (নাম, কোড, সমিতি)" value="${esc(S.q)}">
    ${sams.length ? `<div class="chips"><button class="chip ${!S.fsam ? 'act' : ''}" data-fsam="">সব সমিতি</button>${sams.map(s => `<button class="chip ${S.fsam === s ? 'act' : ''}" data-fsam="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="chips"><button class="chip ${!S.fmonth ? 'act' : ''}" data-fmonth="">সব মাস</button>${months.map(m => `<button class="chip ${S.fmonth === m ? 'act' : ''}" data-fmonth="${m}">${esc(fmtDate(m + '-01', { month: 'short', year: 'numeric' }))}</button>`).join('')}</div>
    ${kp(list)}
    <div id="listBody">${list.length ? groupByDay(list) : `<div class="empty">${S.entries.length ? 'কিছু পাওয়া যায়নি' : 'এখনো কোনো এন্ট্রি নেই'}</div>`}</div>`;
}
function samTable(list) {
  const by = {};
  for (const e of list) { const s = e.samity || '(সমিতি নেই)'; (by[s] = by[s] || { adai: 0, kisti: 0, sonchoy: 0 })[e.type] += e.amount; }
  const rows = Object.entries(by).sort((a, b) => a[0].localeCompare(b[0], 'bn'));
  if (!rows.length) return '';
  return `<h2>সমিতি অনুযায়ী</h2><div class="box"><table class="sm"><tr><th>সমিতি</th><th>আদায়</th><th>কিস্তি</th><th>সঞ্চয়</th></tr>${rows.map(([s, v]) => `<tr><td>${esc(s)}</td>${TK.map(k => `<td class="${TYPES[k].cls}">${v[k] ? esc(num(v[k])) : '–'}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
function barChart(groups, labels) {
  const max = Math.max(1, ...groups.flat());
  return `<div class="bars">${groups.map(g => `<div>${g.map((v, i) => `<i style="height:${(v / max * 100).toFixed(1)}%;background:${TYPES[TK[i]].color}"></i>`).join('')}</div>`).join('')}</div>
    <div class="bl">${labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>
    <div class="leg">${TK.map(k => `<span><i style="background:${TYPES[k].color}"></i>${esc(TYPES[k].short || TYPES[k].name)}</span>`).join('')}</div>`;
}
function vReport() {
  $('#sub').textContent = '';
  const d = S.rdate || todayStr(), mode = S.rmode;
  const key = mode === 'day' ? d : mode === 'month' ? d.slice(0, 7) : d.slice(0, 4);
  const list = S.entries.filter(e => e.date.startsWith(key));
  const label = mode === 'day' ? fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' }) : mode === 'month' ? fmtDate(key + '-01', { month: 'long', year: 'numeric' }) : fmtDate(key + '-01-01', { year: 'numeric' });
  let chart = '';
  if (mode === 'month') {
    const [y, m] = key.split('-').map(Number), n = new Date(y, m, 0).getDate();
    const v = Array.from({ length: n }, (_, i) => { const l = list.filter(e => e.date === `${key}-${pad(i + 1)}`); return TK.map(k => sum(l, k)); });
    chart = `<h2>দিন অনুযায়ী</h2><div class="box">${barChart(v, Array.from({ length: n }, (_, i) => (i + 1) % 5 === 1 ? num(i + 1) : ''))}</div>`;
  } else if (mode === 'year') {
    const v = Array.from({ length: 12 }, (_, i) => { const l = list.filter(e => e.date.startsWith(`${key}-${pad(i + 1)}`)); return TK.map(k => sum(l, k)); });
    chart = `<h2>মাস অনুযায়ী</h2><div class="box">${barChart(v, Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('bn-BD', { month: 'narrow' }).format(new Date(+key, i, 1))))}</div>`;
  }
  return `<div class="seg">${[['day', 'দৈনিক'], ['month', 'মাসিক'], ['year', 'বার্ষিক']].map(([k, l]) => `<button data-rmode="${k}" class="${mode === k ? 'act' : ''}">${l}</button>`).join('')}</div>
    <div class="per"><button data-rstep="-1" aria-label="আগের">‹</button><b>${esc(label)}</b><button data-rstep="1" aria-label="পরের">›</button></div>
    ${kp(list)}
    <div class="box" style="display:flex;justify-content:space-between"><span class="muted">মোট জমা (কিস্তি + সঞ্চয়)</span><b>${esc(tk(sum(list, 'kisti') + sum(list, 'sonchoy')))}</b></div>
    ${list.length ? chart + samTable(list) + (mode === 'day' ? `<h2>এন্ট্রি (${esc(num(list.length))}টি)</h2>` + sortE(list).map(entryRow).join('') : '') : `<div class="empty">এই সময়ে কোনো এন্ট্রি নেই</div>`}`;
}
function vSettings() {
  $('#sub').textContent = '';
  return `<h2>ব্যাকআপ</h2><div class="set"><button data-backup><span><b class="i">ব্যাকআপ নিন</b><br><span class="muted">ফাইলটা Google Drive-এ সেভ করুন</span></span><span class="muted">›</span></button><button data-restore><span>ব্যাকআপ থেকে ফেরত আনুন<br><span class="muted">আগের ব্যাকআপ ফাইল বাছুন</span></span><span class="muted">›</span></button><div><span class="muted">শেষ ব্যাকআপ: ${esc(S.set.lastBackup ? fmtDate(S.set.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) : 'এখনো নেওয়া হয়নি')}</span></div></div>
    <input type="file" id="restoreF" accept=".json,application/json" hidden>
    <h2>ডেটা</h2><div class="set"><div><span>${esc(num(S.entries.length))}টি এন্ট্রি · ${esc(num(members().length))} জন সদস্য · ${esc(num(samities().length))}টি সমিতি</span></div><div><span class="muted">ডেটা এই ফোনেই সেভ হচ্ছে, ইন্টারনেট ছাড়াও চলে।</span></div></div>
    <p class="muted" style="text-align:center;margin-top:20px">ব্যাংকের হিসাব · ভার্সন ১.০</p>`;
}
function render() {
  $('#title').textContent = { home: 'ব্যাংকের হিসাব', list: 'সব হিসাব', report: 'রিপোর্ট', settings: 'সেটিংস' }[S.tab];
  renderNav();
  $('#view').innerHTML = { home: vHome, list: vList, report: vReport, settings: vSettings }[S.tab]();
  const q = $('#q');
  if (q) q.oninput = () => { S.q = q.value; const pos = q.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
}

/* ---------- entry sheet ---------- */
function openSheet(html, bind) { $('#sheet').innerHTML = html; $('#sheetBg').classList.add('show'); bind && bind($('#sheet')); }
function closeSheet() { $('#sheetBg').classList.remove('show'); $('#sheet').innerHTML = ''; }
$('#sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg') closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function entrySheet(existing) {
  const f = existing ? { ...existing } : { type: 'adai', name: '', code: '', samity: S.lastSamity || '', amount: '', date: todayStr(), note: '' };
  const mem = members();
  const draw = () => {
    const isAdai = f.type === 'adai', opt = isAdai ? '' : ' <span class="opt">(ঐচ্ছিক)</span>';
    openSheet(`<div class="sh"><b>${existing ? 'এন্ট্রি এডিট' : 'নতুন এন্ট্রি'}</b><button class="x" data-close>বাতিল</button></div>
      <div class="seg">${TK.map(k => `<button data-ty="${k}" class="${f.type === k ? 'act ' + TYPES[k].seg : ''}">${esc(k === 'adai' ? 'আদায়' : TYPES[k].name)}</button>`).join('')}</div>
      <label class="f"><span>নাম${opt}</span><input id="fname" type="text" list="dlName" maxlength="60" autocomplete="off" value="${esc(f.name)}"></label>
      <label class="f"><span>কোড${opt}</span><input id="fcode" type="text" list="dlCode" maxlength="20" autocomplete="off" value="${esc(bnDigits(f.code))}"></label>
      <label class="f"><span>সমিতির নাম${opt}</span><input id="fsam" type="text" list="dlSam" maxlength="60" autocomplete="off" value="${esc(f.samity)}"></label>
      <label class="f"><span>টাকা</span><input id="fa" type="text" inputmode="decimal" placeholder="০" value="${esc(f.amount)}" style="font-size:20px;font-weight:700"></label>
      <label class="f"><span>তারিখ</span><input id="fd" type="date" value="${esc(f.date)}"></label>
      <label class="f"><span>নোট</span><input id="fn" type="text" maxlength="120" placeholder="ঐচ্ছিক" value="${esc(f.note)}"></label>
      <datalist id="dlName">${mem.map(m => `<option value="${esc(m.name)}">${esc(bnDigits(m.code) + ' · ' + (m.samity || ''))}</option>`).join('')}</datalist>
      <datalist id="dlCode">${mem.map(m => `<option value="${esc(bnDigits(m.code))}">${esc(m.name)}</option>`).join('')}</datalist>
      <datalist id="dlSam">${samities().map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist>
      <button class="btn" data-save style="background:${TYPES[f.type].color}">সেভ করুন</button>
      ${existing ? `<button class="btn ghost" data-del style="color:#b3134a">মুছে ফেলুন</button>` : ''}`, s => {
      const $s = q => s.querySelector(q);
      const grab = () => { f.name = $s('#fname').value.trim(); f.code = enDigits($s('#fcode').value.trim()); f.samity = $s('#fsam').value.trim(); f.amount = $s('#fa').value; f.date = $s('#fd').value || todayStr(); f.note = $s('#fn').value.trim(); };
      // fill name + samity from a known code, and code + samity from a known name
      $s('#fcode').addEventListener('change', () => {
        const m = mem.find(x => x.code === enDigits($s('#fcode').value.trim()));
        if (m) { $s('#fname').value = m.name || ''; if (m.samity) $s('#fsam').value = m.samity; }
      });
      $s('#fname').addEventListener('change', () => {
        const ms = mem.filter(x => x.name && x.name === $s('#fname').value.trim());
        if (ms.length === 1 && !$s('#fcode').value.trim()) { $s('#fcode').value = bnDigits(ms[0].code); if (ms[0].samity) $s('#fsam').value = ms[0].samity; }
      });
      s.querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { grab(); if (!existing && f.type === 'adai' && f.samity === S.lastSamity && !f.name && !f.code) f.samity = ''; f.type = b.dataset.ty; draw(); });
      $s('[data-close]').onclick = closeSheet;
      $s('[data-save]').onclick = async () => {
        grab();
        const amt = parseFloat(enDigits(f.amount).replace(/,/g, ''));
        if (f.type === 'adai' && !f.name && !f.code) { toast('নাম বা কোড দিন'); $s('#fname').focus(); return; }
        if (!(amt > 0)) { toast('টাকার পরিমাণ দিন'); $s('#fa').focus(); return; }
        const now = Date.now();
        const e = { id: f.id || uid(), type: f.type, name: f.name, code: f.code, samity: f.samity, amount: Math.round(amt * 100) / 100, date: f.date, note: f.note, createdAt: f.createdAt || now, updatedAt: now };
        await DB.put('entries', e);
        const i = S.entries.findIndex(x => x.id === e.id);
        if (i >= 0) S.entries[i] = e; else S.entries.push(e);
        if (!existing && e.type === 'adai' && e.samity) S.lastSamity = e.samity;
        closeSheet(); toast('সেভ হয়েছে'); render();
      };
      const del = $s('[data-del]');
      if (del) del.onclick = async () => {
        const old = S.entries.find(x => x.id === f.id);
        await DB.del('entries', f.id);
        S.entries = S.entries.filter(x => x.id !== f.id);
        closeSheet(); render();
        toast('মুছে ফেলা হয়েছে', async () => { await DB.put('entries', old); S.entries.push(old); render(); });
      };
      if (!existing) (f.type === 'adai' ? $s('#fcode') : $s('#fa')).focus();
    });
  };
  draw();
}
const saveSet = () => DB.put('meta', { ...S.set, k: 'settings' });

/* ---------- backup ---------- */
function needBackup() {
  if (S.entries.length < 5) return false;
  const last = S.set.lastBackup ? parseD(S.set.lastBackup) : null;
  return !last || (Date.now() - last.getTime()) > 7 * 864e5;
}
async function doBackup() {
  const data = JSON.stringify({ app: 'bank-hisab', v: 1, at: new Date().toISOString(), entries: S.entries });
  const name = `bank-hisab-backup-${todayStr()}.json`;
  const file = new File([data], name, { type: 'application/json' });
  let ok = false;
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); ok = true; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  if (!ok) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  S.set.lastBackup = todayStr(); await saveSet(); render();
}
async function doRestore(f) {
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'bank-hisab' || !Array.isArray(d.entries)) throw 0;
    const have = new Set(S.entries.map(e => e.id));
    for (const e of d.entries) {
      if (!e || !e.id || !(e.amount > 0) || !/^\d{4}-\d\d-\d\d$/.test(e.date) || !TYPES[e.type]) continue;
      const c = { id: String(e.id), type: e.type, name: String(e.name || ''), code: String(e.code || ''), samity: String(e.samity || ''), amount: +e.amount, date: e.date, note: String(e.note || ''), createdAt: +e.createdAt || Date.now(), updatedAt: +e.updatedAt || Date.now() };
      await DB.put('entries', c);
      if (have.has(c.id)) S.entries = S.entries.map(x => x.id === c.id ? c : x); else S.entries.push(c);
    }
    toast('ফেরত আনা হয়েছে'); render();
  } catch (e) { toast('এটা সঠিক ব্যাকআপ ফাইল না'); }
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.closest('#sheet')) return;
  const d = b.dataset;
  if (d.nav) { if (d.nav === 'add') entrySheet(); else { S.tab = d.nav; render(); scrollTo(0, 0); } }
  else if (d.edit) entrySheet(S.entries.find(x => x.id === d.edit));
  else if (d.ftype) { S.ftype = d.ftype; render(); }
  else if ('fmonth' in d) { S.fmonth = d.fmonth || null; render(); }
  else if ('fsam' in d) { S.fsam = d.fsam || null; render(); }
  else if (d.rmode) { S.rmode = d.rmode; render(); }
  else if (d.rstep) {
    const x = parseD(S.rdate || todayStr()), n = +d.rstep;
    if (S.rmode === 'day') x.setDate(x.getDate() + n); else if (S.rmode === 'month') { x.setDate(1); x.setMonth(x.getMonth() + n); } else x.setFullYear(x.getFullYear() + n);
    S.rdate = ymd(x); render();
  }
  else if ('backup' in d) doBackup();
  else if ('restore' in d) { const fi = $('#restoreF'); fi.onchange = () => { if (fi.files[0]) doRestore(fi.files[0]); }; fi.click(); }
});

/* ---------- boot ---------- */
(async () => {
  $('#view').innerHTML = '<div class="empty">লোড হচ্ছে…</div>';
  await DB.open();
  const [entries, meta] = await Promise.all([DB.all('entries'), DB.all('meta')]);
  S.entries = entries || [];
  const st = (meta || []).find(m => m.k === 'settings');
  if (st) S.set = { ...S.set, ...st };
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
}
