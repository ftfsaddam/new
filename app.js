{
'use strict';
/* ---------- storage (IndexedDB, fallback to memory) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open('khoroch-khata', 2);
        r.onupgradeneeded = () => {
          const d = r.result;
          for (const n of ['entries', 'meta', 'debts']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: n === 'meta' ? 'k' : 'id' });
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


/* ---------- cloud store (Claude account) when opened inside Claude, else on-device ---------- */
const Cloud = { db: null, base: null };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function cloudInit() {
  if (!window.claude || typeof window.claude.use !== 'function') return false;
  try {
    const [db, user] = await withTimeout(Promise.all([window.claude.use('db'), window.claude.use('user')]), 12000);
    if (!db || !user) return false;
    const id = await withTimeout(Promise.resolve(user.id()), 10000);
    if (!id) return false;
    Cloud.db = db; Cloud.base = 'data/users/' + id;
    return true;
  } catch (e) { return false; }
}
const cEntries = () => Cloud.db.collection(Cloud.base + '/lists/entries');
const cMeta = () => Cloud.db.collection(Cloud.base);
const plain = o => JSON.parse(JSON.stringify(o));
const Store = {
  putEntry: e => Cloud.db ? cEntries().doc(e.id).set(plain(e)) : DB.put('entries', e),
  delEntry: id => Cloud.db ? cEntries().doc(id).delete() : DB.del('entries', id),
  putDebt: x => Cloud.db ? Cloud.db.collection(Cloud.base + '/lists/debts').doc(x.id).set(plain(x)) : DB.put('debts', x),
  delDebt: id => Cloud.db ? Cloud.db.collection(Cloud.base + '/lists/debts').doc(id).delete() : DB.del('debts', id),
  async allDebts() { if (Cloud.db) { const q = await Cloud.db.collection(Cloud.base + '/lists/debts').get(); return q.docs.map(d => ({ ...d.data() })); } return (await DB.all('debts')) || []; },
  putMeta: m => Cloud.db ? cMeta().doc(m.k).set(plain(m)) : DB.put('meta', m),
  async loadAll() {
    if (Cloud.db) {
      const [es, ms] = await withTimeout(Promise.all([cEntries().get(), cMeta().get()]), 15000);
      return [es.docs.map(d => ({ ...d.data() })), ms.docs.map(d => ({ ...d.data() })).filter(m => m.k)];
    }
    return Promise.all([DB.all('entries'), DB.all('meta')]);
  },
};

/* ---------- icons ---------- */
const sw = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  food: `<path ${sw} d="M6 3v8a3 3 0 0 0 6 0V3M9 3v18M17 3c-2 2-2 7 0 9v9"/>`,
  cart: `<path ${sw} d="M3 4h3l2 11h11l2-8H7"/><circle cx="10" cy="19" r="1.6" fill="currentColor"/><circle cx="17" cy="19" r="1.6" fill="currentColor"/>`,
  bus: `<rect ${sw} x="4" y="3" width="16" height="14" rx="3"/><path ${sw} d="M4 11h16M7 21v-4M17 21v-4"/>`,
  bike: `<circle ${sw} cx="5.5" cy="16.5" r="3.5"/><circle ${sw} cx="18.5" cy="16.5" r="3.5"/><path ${sw} d="M5.5 16.5 9 9h5l4.5 7.5M14 9l-2-4h-2M9 9l3 7.5h2"/>`,
  home: `<path ${sw} d="M3 11l9-7 9 7v9H3z"/><path ${sw} d="M10 20v-5h4v5"/>`,
  bolt: `<path ${sw} d="M13 2L5 14h6l-1 8 8-12h-6z"/>`,
  phone: `<rect ${sw} x="7" y="2" width="10" height="20" rx="2"/><path ${sw} d="M11 18h2"/>`,
  health: `<path ${sw} d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/><path ${sw} d="M12 9v5M9.5 11.5h5"/>`,
  book: `<path ${sw} d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2zM20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z"/>`,
  bag: `<path ${sw} d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>`,
  star: `<path ${sw} d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>`,
  family: `<circle ${sw} cx="8" cy="8" r="3"/><circle ${sw} cx="17" cy="9" r="2.5"/><path ${sw} d="M2.5 20a5.5 5.5 0 0 1 11 0M14 20a4 4 0 0 1 7.5-2"/>`,
  hand: `<path ${sw} d="M12 21s-7-4.5-7-10a3.5 3.5 0 0 1 7-1 3.5 3.5 0 0 1 7 1c0 5.5-7 10-7 10z"/>`,
  card: `<rect ${sw} x="3" y="5" width="18" height="14" rx="2"/><path ${sw} d="M3 10h18M7 15h4"/>`,
  more: `<circle cx="6" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="18" cy="12" r="1.8" fill="currentColor"/>`,
  wallet: `<rect ${sw} x="3" y="6" width="18" height="13" rx="2"/><path ${sw} d="M16 12.5h3M3 9l13-5 1 2"/>`,
  brief: `<rect ${sw} x="3" y="7" width="18" height="13" rx="2"/><path ${sw} d="M9 7V5h6v2M3 13h18"/>`,
  laptop: `<rect ${sw} x="5" y="4" width="14" height="10" rx="1.5"/><path ${sw} d="M2 18h20"/>`,
  gift: `<rect ${sw} x="4" y="9" width="16" height="11" rx="1"/><path ${sw} d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S12 9 12 9zm0 0c2-4 6-4 6-1.5S12 9 12 9z"/>`,
  key: `<circle ${sw} cx="8" cy="15" r="4"/><path ${sw} d="M11 12l9-9M17 6l3 3"/>`,
  coin: `<circle ${sw} cx="12" cy="12" r="9"/><path ${sw} d="M9 9h5a2 2 0 0 1 0 4H9m0-4v8m0-4h5"/>`,
  // nav
  people: `<circle ${sw} cx="9" cy="8" r="3.5"/><path ${sw} d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>`,
  list: `<path ${sw} d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>`,
  chart: `<path ${sw} d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`,
  gear: `<circle ${sw} cx="12" cy="12" r="3.5"/><path ${sw} d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>`,
};
const PICK_ICONS = ['food','cart','bus','bike','home','bolt','phone','health','book','bag','star','family','hand','card','wallet','brief','laptop','gift','key','coin','more'];
const COLORS = ['#e8794a','#3b82c4','#8a5cc7','#5a7d3a','#d4a017','#2a9d8f','#d14d72','#4a6fa5','#c0582b','#0d7680','#7a6a5a','#b3134a'];
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ICONS.more}</svg>`;
const ic = c => `<div class="ic" style="background:${c.color}22;color:${c.color}">${svg(c.icon)}</div>`;

/* ---------- default data ---------- */
const DEF_CATS = [
  ['food','ex','খাবার','Food','food','#e8794a'],
  ['market','ex','বাজার','Groceries','cart','#5a7d3a'],
  ['transport','ex','যাতায়াত','Transport','bus','#3b82c4'],
  ['bike','ex','বাইক','Bike','bike','#c0582b'],
  ['rent','ex','বাসা ভাড়া','House rent','home','#7a6a5a'],
  ['bills','ex','বিদ্যুৎ/গ্যাস/পানি','Utilities','bolt','#d4a017'],
  ['mobile','ex','মোবাইল ও ইন্টারনেট','Mobile & internet','phone','#2a9d8f'],
  ['health','ex','চিকিৎসা','Health','health','#d14d72'],
  ['edu','ex','শিক্ষা','Education','book','#4a6fa5'],
  ['shop','ex','কেনাকাটা','Shopping','bag','#8a5cc7'],
  ['fun','ex','বিনোদন','Entertainment','star','#e8794a'],
  ['family','ex','পরিবার','Family','family','#0d7680'],
  ['charity','ex','দান/সদকা','Charity','hand','#2a9d8f'],
  ['loan','ex','ঋণ পরিশোধ','Loan payment','card','#b3134a'],
  ['other_ex','ex','অন্যান্য','Other','more','#7a6a5a'],
  ['salary','in','বেতন','Salary','wallet','#0d7680'],
  ['business','in','ব্যবসা','Business','brief','#3b82c4'],
  ['freelance','in','ফ্রিল্যান্স','Freelance','laptop','#8a5cc7'],
  ['gift','in','উপহার','Gift','gift','#d14d72'],
  ['rentin','in','ভাড়া আয়','Rent income','key','#5a7d3a'],
  ['other_in','in','অন্যান্য','Other','coin','#7a6a5a'],
].map(([id,type,bn,en,icon,color],i) => ({ id, type, bn, en, icon, color, order: i }));
const METHODS = [['cash','ক্যাশ','Cash'],['bkash','বিকাশ','bKash'],['nagad','নগদ','Nagad'],['bank','ব্যাংক','Bank'],['card','কার্ড','Card']];

/* ---------- i18n ---------- */
const TX = {
  bn: { app:'খরচের খাতা', home:'হোম', list:'লেনদেন', report:'রিপোর্ট', settings:'সেটিংস', savings:'এই মাসের সঞ্চয়', income:'আয়', expense:'ব্যয়', balance:'সঞ্চয়', today:'আজ', yesterday:'গতকাল', recent:'সাম্প্রতিক লেনদেন', noEntries:'এখনো কোনো এন্ট্রি নেই। নিচের + চেপে প্রথম এন্ট্রি দিন।', newEntry:'নতুন এন্ট্রি', editEntry:'এন্ট্রি এডিট', cancel:'বাতিল', amount:'পরিমাণ', category:'ক্যাটাগরি', date:'তারিখ', method:'মাধ্যম', note:'নোট', notePh:'ঐচ্ছিক', save:'সেভ করুন', del:'মুছে ফেলুন', saved:'সেভ হয়েছে', deleted:'মুছে ফেলা হয়েছে', undo:'ফিরিয়ে আনুন', needAmt:'টাকার পরিমাণ দিন', needCat:'একটা ক্যাটাগরি বাছুন', search:'খুঁজুন (নোট বা ক্যাটাগরি)', all:'সব', daily:'দৈনিক', monthly:'মাসিক', yearly:'বার্ষিক', byCat:'ক্যাটাগরি অনুযায়ী ব্যয়', byCatIn:'ক্যাটাগরি অনুযায়ী আয়', inVsEx:'আয় বনাম ব্যয়', perDay:'দিন অনুযায়ী ব্যয়', nothing:'এই সময়ে কোনো লেনদেন নেই', language:'ভাষা', theme:'থিম', auto:'অটো', light:'লাইট', dark:'ডার্ক', cats:'ক্যাটাগরি', addCat:'নতুন ক্যাটাগরি', editCat:'ক্যাটাগরি এডিট', name:'নাম', icon:'আইকন', color:'রং', catInUse:'এই ক্যাটাগরিতে এন্ট্রি আছে, তাই মুছা যাবে না। নাম বদলাতে পারেন।', sure:'নিশ্চিত?', yesDel:'হ্যাঁ, মুছুন', backupSoon:'Excel এক্সপোর্ট পরের ধাপে আসছে।', entries:'টি এন্ট্রি', data:'ডেটা', version:'ভার্সন', whereCloud:'ডেটা আপনার Claude অ্যাকাউন্টে সেভ হচ্ছে, শুধু আপনিই দেখতে পারবেন। ফোন বা কম্পিউটার যেখান থেকেই খুলুন, একই হিসাব দেখাবে।', whereLocal:'ডেটা এই ফোন/ব্রাউজারেই সেভ হচ্ছে।', backup:'ব্যাকআপ', doBackup:'ব্যাকআপ নিন', doBackupSub:'ফাইলটা Google Drive-এ সেভ করুন', restore:'ব্যাকআপ থেকে ফেরত আনুন', restoreSub:'আগের ব্যাকআপ ফাইল বাছুন', lastBackup:'শেষ ব্যাকআপ', never:'এখনো নেওয়া হয়নি', restored:'ফেরত আনা হয়েছে', badFile:'এটা সঠিক ব্যাকআপ ফাইল না', remind:'অনেকদিন ব্যাকআপ নেওয়া হয়নি। এখনই নিন', debt:'দেনা-পাওনা', willGet:'মোট পাব', willGive:'মোট দেব', gave:'আমি দিলাম', got:'আমি পেলাম', gaveSub:'ধার দিলাম বা ফেরত দিলাম', gotSub:'ধার নিলাম বা ফেরত পেলাম', person:'নাম', personPh:'কার সাথে লেনদেন', needPerson:'নাম লিখুন', pabo:'পাব', debo:'দেব', clear:'হিসাব মিটে গেছে', noDebt:'এখনো কোনো দেনা-পাওনা নেই। নিচের + চেপে যোগ করুন।', newDebt:'দেনা-পাওনা যোগ', editDebt:'দেনা-পাওনা এডিট', history:'লেনদেনের ইতিহাস', addFor:'নতুন লেনদেন', bal:'ব্যালান্স', settled:'মিটে যাওয়া হিসাব' },
  en: { app:'Money Book', home:'Home', list:'Entries', report:'Reports', settings:'Settings', savings:'Saved this month', income:'Income', expense:'Expense', balance:'Savings', today:'Today', yesterday:'Yesterday', recent:'Recent entries', noEntries:'No entries yet. Tap + below to add your first one.', newEntry:'New entry', editEntry:'Edit entry', cancel:'Cancel', amount:'Amount', category:'Category', date:'Date', method:'Paid via', note:'Note', notePh:'Optional', save:'Save', del:'Delete', saved:'Saved', deleted:'Deleted', undo:'Undo', needAmt:'Enter an amount', needCat:'Pick a category', search:'Search note or category', all:'All', daily:'Daily', monthly:'Monthly', yearly:'Yearly', byCat:'Spending by category', byCatIn:'Income by category', inVsEx:'Income vs expense', perDay:'Spending per day', nothing:'No entries in this period', language:'Language', theme:'Theme', auto:'Auto', light:'Light', dark:'Dark', cats:'Categories', addCat:'New category', editCat:'Edit category', name:'Name', icon:'Icon', color:'Colour', catInUse:'This category has entries, so it can’t be deleted. You can rename it.', sure:'Are you sure?', yesDel:'Yes, delete', backupSoon:'Excel export comes in the next step.', entries:' entries', data:'Data', version:'Version', whereCloud:'Your data is saved to your Claude account and only you can see it. Open it from your phone or computer and you get the same book.', whereLocal:'Your data is saved on this device.', backup:'Backup', doBackup:'Back up now', doBackupSub:'Save the file to Google Drive', restore:'Restore from backup', restoreSub:'Pick an earlier backup file', lastBackup:'Last backup', never:'Not yet', restored:'Restored', badFile:'That is not a valid backup file', remind:'No backup for a while. Back up now', debt:'Debts', willGet:'To receive', willGive:'To pay', gave:'I gave', got:'I received', gaveSub:'Lent money or paid back', gotSub:'Borrowed money or got paid back', person:'Name', personPh:'Who is it with', needPerson:'Enter a name', pabo:'to receive', debo:'to pay', clear:'All settled', noDebt:'No debts yet. Tap + below to add one.', newDebt:'Add debt entry', editDebt:'Edit debt entry', history:'History', addFor:'New entry', bal:'Balance', settled:'Settled' },
};

/* ---------- state ---------- */
const S = { debts: [], person: null, entries: [], cats: [], set: { k: 'settings', lang: 'bn', theme: 'auto' }, tab: 'home', q: '', ftype: 'all', fmonth: null, rmode: 'month', rdate: null };
const t = k => (TX[S.set.lang] || TX.bn)[k] || k;
const loc = () => S.set.lang === 'en' ? 'en-IN' : 'bn-BD';
const num = n => new Intl.NumberFormat(loc(), { maximumFractionDigits: 2 }).format(n);
const tk = n => '৳ ' + num(n);
const catName = c => c ? (S.set.lang === 'en' ? c.en || c.bn : c.bn || c.en) : '?';
const catById = id => S.cats.find(c => c.id === id);
const methName = id => { const m = METHODS.find(x => x[0] === id); return m ? (S.set.lang === 'en' ? m[2] : m[1]) : ''; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const fmtDate = (s, o) => new Intl.DateTimeFormat(loc(), o).format(parseD(s));
const dayLabel = s => { const td = todayStr(); const y = new Date(); y.setDate(y.getDate() - 1);
  return s === td ? t('today') : s === ymd(y) ? t('yesterday') : fmtDate(s, { day: 'numeric', month: 'long', weekday: 'short' }); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = s => document.querySelector(s);
const sum = (arr, type) => arr.filter(e => e.type === type).reduce((a, e) => a + e.amount, 0);
const sortE = arr => arr.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

function applyTheme() {
  const r = document.documentElement;
  if (S.set.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', S.set.theme);
  r.lang = S.set.lang;
  document.title = t('app');
}
let toastT;
function toast(msg, undoFn) {
  const el = $('#toast');
  el.innerHTML = esc(msg) + (undoFn ? `<button id="undoB">${esc(t('undo'))}</button>` : '');
  el.classList.add('show');
  if (undoFn) $('#undoB').onclick = () => { undoFn(); el.classList.remove('show'); };
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), undoFn ? 5000 : 1800);
}

/* ---------- views ---------- */
const NAV = [['home','home'],['list','list'],['add',null],['debt','people'],['report','chart'],['settings','gear']];
function renderNav() {
  $('#nav').innerHTML = NAV.map(([k, i]) => k === 'add'
    ? `<button class="fab" data-nav="add" aria-label="${esc(t('newEntry'))}">+</button>`
    : `<button data-nav="${k}" class="${S.tab === k ? 'on' : ''}">${svg(i)}${esc(t(k))}</button>`).join('');
}
function entryRow(e) {
  const c = catById(e.type === 'ex' ? e.cat : e.cat) || { color: '#888', icon: 'more' };
  const sub = [e.note, methName(e.method)].filter(Boolean).join(' · ');
  return `<button class="it" data-edit="${esc(e.id)}">${ic(c)}<div class="t">${esc(catName(catById(e.cat)))}<small>${esc(sub || ' ')}</small></div><div class="amt ${e.type === 'in' ? 'i' : 'o'}">${e.type === 'in' ? '+' : '−'} ${esc(tk(e.amount))}</div></button>`;
}
function groupByDay(list) {
  const out = []; let cur = null;
  for (const e of sortE(list)) {
    if (!cur || cur.d !== e.date) { cur = { d: e.date, items: [] }; out.push(cur); }
    cur.items.push(e);
  }
  return out.map(g => `<div class="day"><span>${esc(dayLabel(g.d))}</span><span>${sum(g.items,'ex') ? '−' + esc(tk(sum(g.items,'ex'))) : ''}</span></div>` + g.items.map(entryRow).join('')).join('');
}
function vHome() {
  const m = todayStr().slice(0, 7);
  const me = S.entries.filter(e => e.date.startsWith(m));
  const inc = sum(me, 'in'), ex = sum(me, 'ex'), bal = inc - ex;
  $('#sub').textContent = fmtDate(m + '-01', { month: 'long', year: 'numeric' });
  const recent = sortE(S.entries).slice(0, 15);
  return `<div class="bal ${bal < 0 ? 'neg' : ''}"><small>${esc(t('savings'))}</small><div class="big">${bal < 0 ? '−' : ''}${esc(tk(Math.abs(bal)))}</div>
    <div class="two"><div><small>${esc(t('income'))}</small><br><b>${esc(tk(inc))}</b></div><div><small>${esc(t('expense'))}</small><br><b>${esc(tk(ex))}</b></div></div></div>
    ${needBackup() ? `<button class="it" data-backup style="margin-top:10px;background:#fff4d6;color:#5a4300"><b>⚠ ${esc(t('remind'))}</b></button>` : ''}<h2>${esc(t('recent'))}</h2>${recent.length ? groupByDay(recent) : `<div class="empty">${esc(t('noEntries'))}</div>`}`;
}
function vList() {
  $('#sub').textContent = '';
  const months = [...new Set(S.entries.map(e => e.date.slice(0, 7)))].sort().reverse();
  const q = S.q.trim().toLowerCase();
  let list = S.entries.filter(e => (S.ftype === 'all' || e.type === S.ftype) && (!S.fmonth || e.date.startsWith(S.fmonth)));
  if (q) list = list.filter(e => (e.note || '').toLowerCase().includes(q) || catName(catById(e.cat)).toLowerCase().includes(q) || String(e.amount).includes(q));
  return `<div class="seg">${['all','in','ex'].map(k => `<button data-ftype="${k}" class="${S.ftype === k ? 'act' : ''}">${esc(t(k === 'all' ? 'all' : k === 'in' ? 'income' : 'expense'))}</button>`).join('')}</div>
    <input class="search" id="q" type="search" placeholder="${esc(t('search'))}" value="${esc(S.q)}">
    <div class="chips"><button class="chip ${!S.fmonth ? 'act' : ''}" data-fmonth="">${esc(t('all'))}</button>${months.map(m => `<button class="chip ${S.fmonth === m ? 'act' : ''}" data-fmonth="${m}">${esc(fmtDate(m + '-01', { month: 'short', year: 'numeric' }))}</button>`).join('')}</div>
    <div class="kp"><div><small>${esc(t('income'))}</small><b class="i">${esc(tk(sum(list,'in')))}</b></div><div><small>${esc(t('expense'))}</small><b class="o">${esc(tk(sum(list,'ex')))}</b></div><div><small>${esc(t('balance'))}</small><b>${esc(tk(sum(list,'in') - sum(list,'ex')))}</b></div></div>
    <div id="listBody">${list.length ? groupByDay(list) : `<div class="empty">${esc(t(S.entries.length ? 'nothing' : 'noEntries'))}</div>`}</div>`;
}
function catBars(list, type) {
  const by = {};
  list.filter(e => e.type === type).forEach(e => { by[e.cat] = (by[e.cat] || 0) + e.amount; });
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '';
  const max = rows[0][1], tot = rows.reduce((a, r) => a + r[1], 0);
  return `<h2>${esc(t(type === 'ex' ? 'byCat' : 'byCatIn'))}</h2><div class="box">` + rows.map(([id, v]) => {
    const c = catById(id) || { color: '#888', icon: 'more' };
    return `<div class="cr"><div class="nm">${ic(c)}<span>${esc(catName(catById(id)))}</span></div><div class="tr"><i style="width:${(v / max * 100).toFixed(1)}%;background:${c.color}"></i></div><b>${esc(tk(v))} <small class="muted">${esc(num(Math.round(v / tot * 100)))}%</small></b></div>`;
  }).join('') + '</div>';
}
function barChart(groups, labels, two) {
  const max = Math.max(1, ...groups.flat());
  return `<div class="bars">${groups.map(g => `<div>${g.map((v, i) => `<i style="height:${(v / max * 100).toFixed(1)}%;background:${two ? (i ? 'var(--out)' : 'var(--in)') : 'var(--out)'}"></i>`).join('')}</div>`).join('')}</div>
    <div class="bl">${labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>`;
}
function vReport() {
  $('#sub').textContent = '';
  const d = S.rdate || todayStr(); const mode = S.rmode;
  const key = mode === 'day' ? d : mode === 'month' ? d.slice(0, 7) : d.slice(0, 4);
  const list = S.entries.filter(e => e.date.startsWith(key));
  const label = mode === 'day' ? fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' }) : mode === 'month' ? fmtDate(key + '-01', { month: 'long', year: 'numeric' }) : fmtDate(key + '-01-01', { year: 'numeric' });
  const inc = sum(list, 'in'), ex = sum(list, 'ex');
  let chart = '';
  if (mode === 'month') {
    const [y, m] = key.split('-').map(Number); const n = new Date(y, m, 0).getDate();
    const v = Array.from({ length: n }, (_, i) => [sum(list.filter(e => e.date === `${key}-${pad(i + 1)}`), 'ex')]);
    const lb = Array.from({ length: n }, (_, i) => (i + 1) % 5 === 1 ? num(i + 1) : '');
    chart = `<h2>${esc(t('perDay'))}</h2><div class="box">${barChart(v, lb, false)}</div>`;
  } else if (mode === 'year') {
    const v = Array.from({ length: 12 }, (_, i) => { const l = list.filter(e => e.date.startsWith(`${key}-${pad(i + 1)}`)); return [sum(l,'in'), sum(l,'ex')]; });
    const lb = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(loc(), { month: 'narrow' }).format(new Date(+key, i, 1)));
    chart = `<h2>${esc(t('inVsEx'))}</h2><div class="box">${barChart(v, lb, true)}<div class="leg"><span><i style="background:var(--in)"></i>${esc(t('income'))}</span><span><i style="background:var(--out)"></i>${esc(t('expense'))}</span></div></div>`;
  }
  return `<div class="seg">${[['day','daily'],['month','monthly'],['year','yearly']].map(([k, l]) => `<button data-rmode="${k}" class="${mode === k ? 'act' : ''}">${esc(t(l))}</button>`).join('')}</div>
    <div class="per"><button data-rstep="-1" aria-label="previous">‹</button><b>${esc(label)}</b><button data-rstep="1" aria-label="next">›</button></div>
    <div class="kp"><div><small>${esc(t('income'))}</small><b class="i">${esc(tk(inc))}</b></div><div><small>${esc(t('expense'))}</small><b class="o">${esc(tk(ex))}</b></div><div><small>${esc(t('balance'))}</small><b>${inc - ex < 0 ? '−' : ''}${esc(tk(Math.abs(inc - ex)))}</b></div></div>
    ${list.length ? chart + catBars(list, 'ex') + catBars(list, 'in') + (mode === 'day' ? `<h2>${esc(t('list'))}</h2>` + sortE(list).map(entryRow).join('') : '') : `<div class="empty">${esc(t('nothing'))}</div>`}`;
}
function vSettings() {
  $('#sub').textContent = '';
  const catList = type => S.cats.filter(c => c.type === type).sort((a, b) => a.order - b.order).map(c => `<button data-cat="${esc(c.id)}"><span style="display:flex;align-items:center;gap:10px">${ic(c)}${esc(catName(c))}</span><span class="muted">›</span></button>`).join('');
  return `<h2>${esc(t('backup'))}</h2><div class="set"><button data-backup><span><b class="i">${esc(t('doBackup'))}</b><br><span class="muted">${esc(t('doBackupSub'))}</span></span><span class="muted">›</span></button><button data-restore><span>${esc(t('restore'))}<br><span class="muted">${esc(t('restoreSub'))}</span></span><span class="muted">›</span></button><div><span class="muted">${esc(t('lastBackup'))}: ${esc(S.set.lastBackup ? fmtDate(S.set.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) : t('never'))}</span></div></div>
    <input type="file" id="restoreF" accept=".json,application/json" hidden>
<h2>${esc(t('language'))}</h2><div class="seg"><button data-lang="bn" class="${S.set.lang === 'bn' ? 'act' : ''}">বাংলা</button><button data-lang="en" class="${S.set.lang === 'en' ? 'act' : ''}">English</button></div>
    <h2>${esc(t('theme'))}</h2><div class="seg">${['auto','light','dark'].map(k => `<button data-theme-set="${k}" class="${S.set.theme === k ? 'act' : ''}">${esc(t(k))}</button>`).join('')}</div>
    <h2>${esc(t('cats'))} · ${esc(t('expense'))}</h2><div class="set">${catList('ex')}<button data-newcat="ex"><span class="i">+ ${esc(t('addCat'))}</span></button></div>
    <h2>${esc(t('cats'))} · ${esc(t('income'))}</h2><div class="set">${catList('in')}<button data-newcat="in"><span class="i">+ ${esc(t('addCat'))}</span></button></div>
        <h2>${esc(t('data'))}</h2><div class="set"><div><span>${esc(num(S.entries.length))}${esc(t('entries'))}</span></div><div><span class="muted">${esc(t(S.cloud ? 'whereCloud' : 'whereLocal'))}</span></div><div><span class="muted">${esc(t('backupSoon'))}</span></div></div>
    <p class="muted" style="text-align:center;margin-top:20px">${esc(t('app'))} · ${esc(t('version'))} 1.1</p>`;
}
function render() {
  applyTheme();
  $('#title').textContent = S.tab === 'home' ? t('app') : t(S.tab);
  renderNav();
  $('#view').innerHTML = { home: vHome, list: vList, debt: vDebt, report: vReport, settings: vSettings }[S.tab]();
  const q = $('#q');
  if (q) q.oninput = () => { S.q = q.value; const pos = q.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
}

/* ---------- sheets ---------- */
function openSheet(html, bind) {
  $('#sheet').innerHTML = html; $('#sheetBg').classList.add('show');
  bind && bind($('#sheet'));
}
function closeSheet() { $('#sheetBg').classList.remove('show'); $('#sheet').innerHTML = ''; }
$('#sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg') closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function entrySheet(existing) {
  const f = existing ? { ...existing } : { type: 'ex', amount: '', cat: null, date: todayStr(), method: 'cash', note: '' };
  const draw = () => {
    const cats = S.cats.filter(c => c.type === f.type).sort((a, b) => a.order - b.order);
    openSheet(`<div class="sh"><b>${esc(t(existing ? 'editEntry' : 'newEntry'))}</b><button class="x" data-close>${esc(t('cancel'))}</button></div>
      <div class="seg"><button data-ty="in" class="${f.type === 'in' ? 'act inc' : ''}">${esc(t('income'))}</button><button data-ty="ex" class="${f.type === 'ex' ? 'act ex' : ''}">${esc(t('expense'))}</button></div>
      <div class="amtin"><span class="${f.type === 'in' ? 'i' : 'o'}">৳</span><input id="fa" type="text" inputmode="decimal" placeholder="0" value="${esc(f.amount)}" aria-label="${esc(t('amount'))}"></div>
      <div class="grid">${cats.map(c => `<button class="cat ${f.cat === c.id ? 'sel' : ''}" data-pc="${esc(c.id)}">${ic(c)}${esc(catName(c))}</button>`).join('')}</div>
      <label class="f"><span>${esc(t('date'))}</span><input id="fd" type="date" value="${esc(f.date)}"></label>
      <label class="f"><span>${esc(t('method'))}</span><select id="fm">${METHODS.map(m => `<option value="${m[0]}" ${f.method === m[0] ? 'selected' : ''}>${esc(methName(m[0]))}</option>`).join('')}</select></label>
      <label class="f"><span>${esc(t('note'))}</span><input id="fn" type="text" maxlength="120" placeholder="${esc(t('notePh'))}" value="${esc(f.note)}"></label>
      <button class="btn ${f.type === 'ex' ? 'red' : ''}" data-save>${esc(t('save'))}</button>
      ${existing ? `<button class="btn ghost" data-del>${esc(t('del'))}</button>` : ''}`, s => {
      const grab = () => { f.amount = s.querySelector('#fa').value; f.date = s.querySelector('#fd').value || todayStr(); f.method = s.querySelector('#fm').value; f.note = s.querySelector('#fn').value; };
      s.querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { grab(); if (f.type !== b.dataset.ty) { f.type = b.dataset.ty; f.cat = null; } draw(); });
      s.querySelectorAll('[data-pc]').forEach(b => b.onclick = () => { grab(); f.cat = b.dataset.pc; draw(); });
      s.querySelector('[data-close]').onclick = closeSheet;
      s.querySelector('[data-save]').onclick = async () => {
        grab();
        const amt = parseFloat(String(f.amount).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/,/g, ''));
        if (!(amt > 0)) { toast(t('needAmt')); s.querySelector('#fa').focus(); return; }
        if (!f.cat) { toast(t('needCat')); return; }
        const now = Date.now();
        const e = { id: f.id || uid(), type: f.type, amount: Math.round(amt * 100) / 100, cat: f.cat, date: f.date, method: f.method, note: f.note.trim(), createdAt: f.createdAt || now, updatedAt: now };
        await Store.putEntry(e);
        const i = S.entries.findIndex(x => x.id === e.id);
        if (i >= 0) S.entries[i] = e; else S.entries.push(e);
        closeSheet(); toast(t('saved')); render();
      };
      const del = s.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        const old = S.entries.find(x => x.id === f.id);
        await Store.delEntry(f.id);
        S.entries = S.entries.filter(x => x.id !== f.id);
        closeSheet(); render();
        toast(t('deleted'), async () => { await Store.putEntry(old); S.entries.push(old); render(); });
      };
      if (!existing && !f.amount && !f.cat) s.querySelector('#fa').focus();
    });
  };
  draw();
}

function catSheet(existing, type) {
  const f = existing ? { ...existing } : { id: 'c_' + uid(), type, bn: '', en: '', icon: type === 'in' ? 'coin' : 'more', color: COLORS[0], order: S.cats.length };
  const draw = () => openSheet(`<div class="sh"><b>${esc(t(existing ? 'editCat' : 'addCat'))}</b><button class="x" data-close>${esc(t('cancel'))}</button></div>
    <div style="display:flex;justify-content:center;margin:6px 0 4px">${ic(f)}</div>
    <label class="f"><span>${esc(t('name'))} (বাংলা)</span><input id="cb" type="text" maxlength="40" value="${esc(f.bn)}"></label>
    <label class="f"><span>${esc(t('name'))} (English)</span><input id="ce" type="text" maxlength="40" value="${esc(f.en)}"></label>
    <h2>${esc(t('icon'))}</h2><div class="icp">${PICK_ICONS.map(k => `<button data-ic="${k}" class="${f.icon === k ? 'sel' : ''}" style="color:${f.color}" aria-label="${k}">${svg(k)}</button>`).join('')}</div>
    <h2>${esc(t('color'))}</h2><div class="cols">${COLORS.map(c => `<button data-co="${c}" class="${f.color === c ? 'sel' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
    <button class="btn" data-save>${esc(t('save'))}</button>
    ${existing ? `<button class="btn ghost" data-del>${esc(t('del'))}</button>` : ''}`, s => {
    const grab = () => { f.bn = s.querySelector('#cb').value.trim(); f.en = s.querySelector('#ce').value.trim(); };
    s.querySelector('[data-close]').onclick = closeSheet;
    s.querySelectorAll('[data-ic]').forEach(b => b.onclick = () => { grab(); f.icon = b.dataset.ic; draw(); });
    s.querySelectorAll('[data-co]').forEach(b => b.onclick = () => { grab(); f.color = b.dataset.co; draw(); });
    s.querySelector('[data-save]').onclick = async () => {
      grab(); if (!f.bn && !f.en) { s.querySelector('#cb').focus(); return; }
      const i = S.cats.findIndex(c => c.id === f.id); if (i >= 0) S.cats[i] = f; else S.cats.push(f);
      await saveCats(); closeSheet(); toast(t('saved')); render();
    };
    const del = s.querySelector('[data-del]');
    if (del) del.onclick = async () => {
      if (S.entries.some(e => e.cat === f.id)) { toast(t('catInUse')); return; }
      if (del.dataset.armed) { S.cats = S.cats.filter(c => c.id !== f.id); await saveCats(); closeSheet(); toast(t('deleted')); render(); }
      else { del.dataset.armed = 1; del.textContent = t('yesDel'); del.classList.add('red'); del.style.color = '#fff'; }
    };
  });
  draw();
}
const saveCats = () => Store.putMeta({ k: 'cats', list: S.cats });
const saveSet = () => Store.putMeta({ ...S.set, k: 'settings' });


function needBackup() {
  if (S.entries.length < 5) return false;
  const last = S.set.lastBackup ? parseD(S.set.lastBackup) : null;
  return !last || (Date.now() - last.getTime()) > 7 * 864e5;
}
async function doBackup() {
  const data = JSON.stringify({ app: 'khoroch-khata', v: 1, at: new Date().toISOString(), entries: S.entries, debts: S.debts, cats: S.cats, settings: { lang: S.set.lang, theme: S.set.theme } });
  const name = `khoroch-backup-${todayStr()}.json`;
  const file = new File([data], name, { type: 'application/json' });
  let ok = false;
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); ok = true; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  if (!ok) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); ok = true;
  }
  S.set.lastBackup = todayStr(); await saveSet(); render();
}
async function doRestore(f) {
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'khoroch-khata' || !Array.isArray(d.entries)) throw 0;
    const have = new Set(S.entries.map(e => e.id));
    for (const e of d.entries) {
      if (!e || !e.id || !(e.amount > 0) || !/^\d{4}-\d\d-\d\d$/.test(e.date) || (e.type !== 'in' && e.type !== 'ex')) continue;
      const clean = { id: String(e.id), type: e.type, amount: +e.amount, cat: String(e.cat), date: e.date, method: String(e.method || 'cash'), note: String(e.note || ''), createdAt: +e.createdAt || Date.now(), updatedAt: +e.updatedAt || Date.now() };
      await Store.putEntry(clean);
      if (have.has(clean.id)) S.entries = S.entries.map(x => x.id === clean.id ? clean : x); else S.entries.push(clean);
    }
    if (Array.isArray(d.debts)) {
      for (const x of d.debts) {
        if (!x || !x.id || !(x.amount > 0) || !/^\d{4}-\d\d-\d\d$/.test(x.date) || (x.dir !== 'gave' && x.dir !== 'got') || !x.person) continue;
        const c = { id: String(x.id), person: String(x.person).slice(0, 60), dir: x.dir, amount: +x.amount, date: x.date, note: String(x.note || ''), createdAt: +x.createdAt || Date.now() };
        await Store.putDebt(c);
        S.debts = S.debts.filter(y => y.id !== c.id).concat(c);
      }
    }
    if (Array.isArray(d.cats)) {
      for (const c of d.cats) if (c && c.id && !S.cats.some(x => x.id === c.id)) S.cats.push({ id: String(c.id), type: c.type === 'in' ? 'in' : 'ex', bn: String(c.bn || ''), en: String(c.en || ''), icon: ICONS[c.icon] ? c.icon : 'more', color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#888888', order: +c.order || S.cats.length });
      await saveCats();
    }
    toast(t('restored')); render();
  } catch (e) { toast(t('badFile')); }
}


/* ---------- দেনা-পাওনা ---------- */
const sign = x => x.dir === 'gave' ? x.amount : -x.amount; // + means they owe me
function people() {
  const m = new Map();
  for (const x of S.debts) {
    const k = x.person.trim(); const p = m.get(k) || { name: k, bal: 0, last: '' };
    p.bal += sign(x); if (x.date > p.last) p.last = x.date; m.set(k, p);
  }
  return [...m.values()].map(p => ({ ...p, bal: Math.round(p.bal * 100) / 100 }));
}
function balTxt(b) { return b > 0 ? `${tk(b)} ${t('pabo')}` : b < 0 ? `${tk(-b)} ${t('debo')}` : t('clear'); }
function vDebt() {
  $('#sub').textContent = '';
  const ps = people();
  const get = ps.filter(p => p.bal > 0).reduce((a, p) => a + p.bal, 0), give = ps.filter(p => p.bal < 0).reduce((a, p) => a - p.bal, 0);
  const open = ps.filter(p => p.bal !== 0).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));
  const done = ps.filter(p => p.bal === 0).sort((a, b) => b.last.localeCompare(a.last));
  const row = p => `<button class="it" data-person="${esc(p.name)}"><div class="ic" style="background:${p.bal > 0 ? 'var(--in)' : p.bal < 0 ? 'var(--out)' : '#888'}22;color:${p.bal > 0 ? 'var(--in)' : p.bal < 0 ? 'var(--out)' : '#888'};font-weight:700">${esc(p.name.slice(0, 1))}</div><div class="t">${esc(p.name)}<small>${esc(dayLabel(p.last))}</small></div><div class="amt ${p.bal > 0 ? 'i' : p.bal < 0 ? 'o' : 'muted'}">${esc(balTxt(p.bal))}</div></button>`;
  return `<div class="dsum"><div class="bal" style="padding:12px 14px"><small>${esc(t('willGet'))}</small><div class="big" style="font-size:24px">${esc(tk(get))}</div></div><div class="bal neg" style="padding:12px 14px"><small>${esc(t('willGive'))}</small><div class="big" style="font-size:24px">${esc(tk(give))}</div></div></div>
    ${ps.length ? (open.length ? `<h2>${esc(t('debt'))}</h2>` + open.map(row).join('') : '') + (done.length ? `<h2>${esc(t('settled'))}</h2>` + done.map(row).join('') : '') : `<div class="empty">${esc(t('noDebt'))}</div>`}`;
}
function personSheet(name) {
  const list = S.debts.filter(x => x.person.trim() === name).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  if (!list.length) { closeSheet(); return; }
  let run = 0;
  const rows = list.map(x => { run += sign(x); return { x, run: Math.round(run * 100) / 100 }; }).reverse();
  openSheet(`<div class="sh"><b>${esc(name)}</b><button class="x" data-close>✕</button></div>
    <div class="bal ${run < 0 ? 'neg' : ''}"><small>${esc(t('bal'))}</small><div class="big" style="font-size:26px">${esc(balTxt(Math.round(run * 100) / 100))}</div></div>
    <button class="btn" data-addfor>+ ${esc(t('addFor'))}</button>
    <h2>${esc(t('history'))}</h2>
    ${rows.map(({ x, run }) => `<button class="it" data-dedit="${esc(x.id)}"><div class="t">${esc(t(x.dir))} <b class="${x.dir === 'gave' ? 'o' : 'i'}">${esc(tk(x.amount))}</b><small>${esc(fmtDate(x.date, { day: 'numeric', month: 'long', year: 'numeric' }))}${x.note ? ' · ' + esc(x.note) : ''}</small></div><div class="amt muted" style="font-size:12.5px;font-weight:400;text-align:end">${esc(t('bal'))}<br>${esc(balTxt(run))}</div></button>`).join('')}`, s => {
    s.querySelector('[data-close]').onclick = closeSheet;
    s.querySelector('[data-addfor]').onclick = () => debtSheet(null, name);
    s.querySelectorAll('[data-dedit]').forEach(b => b.onclick = () => debtSheet(S.debts.find(x => x.id === b.dataset.dedit)));
  });
}
function debtSheet(existing, presetName) {
  const f = existing ? { ...existing } : { person: presetName || '', dir: 'gave', amount: '', date: todayStr(), note: '' };
  const names = [...new Set(S.debts.map(x => x.person.trim()))].sort();
  const draw = () => openSheet(`<div class="sh"><b>${esc(t(existing ? 'editDebt' : 'newDebt'))}</b><button class="x" data-close>${esc(t('cancel'))}</button></div>
    <label class="f"><span>${esc(t('person'))}</span><input id="dp" type="text" list="dpl" maxlength="60" placeholder="${esc(t('personPh'))}" value="${esc(f.person)}"></label>
    <datalist id="dpl">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="row2" style="margin-top:10px">
      <button class="cat ${f.dir === 'gave' ? 'sel' : ''}" data-dir="gave" style="padding:10px"><b class="o">${esc(t('gave'))}</b><br><small class="muted">${esc(t('gaveSub'))}</small></button>
      <button class="cat ${f.dir === 'got' ? 'sel' : ''}" data-dir="got" style="padding:10px"><b class="i">${esc(t('got'))}</b><br><small class="muted">${esc(t('gotSub'))}</small></button>
    </div>
    <div class="amtin"><span class="${f.dir === 'got' ? 'i' : 'o'}">৳</span><input id="da" type="text" inputmode="decimal" placeholder="0" value="${esc(f.amount)}" aria-label="${esc(t('amount'))}"></div>
    <label class="f"><span>${esc(t('date'))}</span><input id="dd" type="date" value="${esc(f.date)}"></label>
    <label class="f"><span>${esc(t('note'))}</span><input id="dn" type="text" maxlength="120" placeholder="${esc(t('notePh'))}" value="${esc(f.note)}"></label>
    <button class="btn ${f.dir === 'gave' ? 'red' : ''}" data-save>${esc(t('save'))}</button>
    ${existing ? `<button class="btn ghost" data-del>${esc(t('del'))}</button>` : ''}`, s => {
    const grab = () => { f.person = s.querySelector('#dp').value.trim(); f.amount = s.querySelector('#da').value; f.date = s.querySelector('#dd').value || todayStr(); f.note = s.querySelector('#dn').value.trim(); };
    s.querySelector('[data-close]').onclick = closeSheet;
    s.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { grab(); f.dir = b.dataset.dir; draw(); });
    s.querySelector('[data-save]').onclick = async () => {
      grab();
      if (!f.person) { toast(t('needPerson')); s.querySelector('#dp').focus(); return; }
      const amt = parseFloat(String(f.amount).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/,/g, ''));
      if (!(amt > 0)) { toast(t('needAmt')); s.querySelector('#da').focus(); return; }
      const x = { id: f.id || uid(), person: f.person, dir: f.dir, amount: Math.round(amt * 100) / 100, date: f.date, note: f.note, createdAt: f.createdAt || Date.now() };
      await Store.putDebt(x);
      S.debts = S.debts.filter(y => y.id !== x.id).concat(x);
      toast(t('saved')); render(); personSheet(x.person);
    };
    const del = s.querySelector('[data-del]');
    if (del) del.onclick = async () => {
      const old = S.debts.find(y => y.id === f.id);
      await Store.delDebt(f.id); S.debts = S.debts.filter(y => y.id !== f.id);
      render(); personSheet(old.person);
      toast(t('deleted'), async () => { await Store.putDebt(old); S.debts.push(old); render(); personSheet(old.person); });
    };
    if (!existing && !f.person) s.querySelector('#dp').focus();
  });
  draw();
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.closest('#sheet')) return;
  const d = b.dataset;
  if (d.nav) { if (d.nav === 'add') { if (S.tab === 'debt') debtSheet(); else entrySheet(); } else { S.tab = d.nav; render(); scrollTo(0, 0); } }
  else if ('person' in d) personSheet(d.person);
  else if (d.edit) entrySheet(S.entries.find(x => x.id === d.edit));
  else if (d.ftype) { S.ftype = d.ftype; render(); }
  else if ('fmonth' in d) { S.fmonth = d.fmonth || null; render(); }
  else if (d.rmode) { S.rmode = d.rmode; render(); }
  else if (d.rstep) {
    const x = parseD(S.rdate || todayStr()), n = +d.rstep;
    if (S.rmode === 'day') x.setDate(x.getDate() + n); else if (S.rmode === 'month') { x.setDate(1); x.setMonth(x.getMonth() + n); } else x.setFullYear(x.getFullYear() + n);
    S.rdate = ymd(x); render();
  }
  else if (d.lang) { S.set.lang = d.lang; await saveSet(); render(); }
  else if (d.themeSet) { S.set.theme = d.themeSet; await saveSet(); render(); }
  else if ('backup' in d) doBackup();
  else if ('restore' in d) { const fi = $('#restoreF'); fi.onchange = () => { if (fi.files[0]) doRestore(fi.files[0]); }; fi.click(); }
  else if (d.cat) catSheet(catById(d.cat));
  else if (d.newcat) catSheet(null, d.newcat);
});

/* ---------- boot ---------- */
(async () => {
  $('#view').innerHTML = '<div class="empty">লোড হচ্ছে…</div>';
  await DB.open();
  const cloud = await cloudInit();
  let entries = [], meta = [];
  try { [entries, meta] = await Store.loadAll(); }
  catch (e) { Cloud.db = null; [entries, meta] = await Promise.all([DB.all('entries'), DB.all('meta')]); setTimeout(() => toast('অনলাইন ডেটা লোড হয়নি, পেজটা আবার খুলুন'), 300); }
  S.entries = entries || [];
  try { S.debts = await withTimeout(Store.allDebts(), 15000); } catch (e) { S.debts = []; }
  const cats = (meta || []).find(m => m.k === 'cats');
  S.cats = cats ? cats.list.map(c => ({ ...c })) : DEF_CATS.map(c => ({ ...c }));
  const st = (meta || []).find(m => m.k === 'settings');
  if (st) S.set = { ...S.set, ...st };
  S.cloud = !!Cloud.db;
  // one-time: move entries typed into this browser earlier up to the account
  if (Cloud.db) {
    try {
      const local = (await DB.all('entries')) || [];
      const have = new Set(S.entries.map(e => e.id));
      for (const e of local) { if (!have.has(e.id)) { await Store.putEntry(e); S.entries.push(e); } await DB.del('entries', e.id); }
    } catch (e) {}
  }
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
}
