'use strict';
/* Pusula Terminal — komut satırlı, çok pencereli finans terminali (istemci) */
{
// =================================================================== yardımcılar
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const NF = {};
const nf = d => NF[d] || (NF[d] = new Intl.NumberFormat('tr-TR', {minimumFractionDigits: d, maximumFractionDigits: d}));
const ok = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
const fmt = (v, d = 2) => ok(v) ? nf(d).format(+v) : '–';
const pdec = v => { const a = Math.abs(+v); return a >= 1 ? 2 : a >= 0.01 ? 4 : 6; };
const fmtP = v => ok(v) ? fmt(v, pdec(v)) : '–';
const fmtPct = (v, d = 2) => ok(v) ? (v > 0 ? '+' : '') + fmt(v, d) + '%' : '–';
const fmtChg = v => ok(v) ? (v > 0 ? '+' : '') + fmtP(v) : '–';
const pc = v => ok(v) ? fmt(v * 100, 1) + '%' : '–';
const big = (v, d = 2) => {
  if (!ok(v)) return '–';
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  return a >= 1e12 ? s + fmt(a / 1e12, d) + ' Tn' : a >= 1e9 ? s + fmt(a / 1e9, d) + ' Mr'
    : a >= 1e6 ? s + fmt(a / 1e6, d) + ' Mn' : a >= 1e4 ? s + fmt(a / 1e3, 1) + ' B' : s + fmt(a, 0);
};
const cls = v => !ok(v) ? 'flat' : v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
const flashCls = (now, before) => ok(now) && ok(before) && now !== before ? (now > before ? 'fu' : 'fd') : '';
function flashEl(el, now, before) {
  const c = flashCls(now, before); if (!c) return;
  el.classList.remove('fu', 'fd'); void el.offsetWidth; el.classList.add(c);
}
const fHMS = new Intl.DateTimeFormat('tr-TR', {hour: '2-digit', minute: '2-digit', second: '2-digit'});
const fHM = new Intl.DateTimeFormat('tr-TR', {hour: '2-digit', minute: '2-digit'});
const fD = new Intl.DateTimeFormat('tr-TR', {day: '2-digit', month: '2-digit', year: 'numeric'});
const fDM = new Intl.DateTimeFormat('tr-TR', {day: '2-digit', month: 'short'});
const tHMS = ts => ts ? fHMS.format(new Date(ts * 1000)) : '–';
const tHM = ts => ts ? fHM.format(new Date(ts * 1000)) : '–';
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() / 1000; };
const tSmart = ts => !ts ? '–' : ts >= today0() ? tHM(ts) : fDM.format(new Date(ts * 1000));
const dISO = s => {
  if (s === null || s === undefined || s === '') return '–';
  const d = typeof s === 'number' ? new Date(s * 1000) : new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
  return isNaN(d) ? String(s) : fD.format(d);
};
const age = ts => {
  if (!ts) return '–';
  const s = Math.max(0, Date.now() / 1000 - ts);
  return s < 60 ? Math.round(s) + ' sn' : s < 3600 ? Math.round(s / 60) + ' dk' : s < 86400 ? Math.round(s / 3600) + ' sa' : Math.round(s / 86400) + ' g';
};
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const tzOff = t => -new Date(t * 1000).getTimezoneOffset() * 60;
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '#';
const YMD = {};
function ymd(ts, tz) {
  try {
    const f = YMD[tz] || (YMD[tz] = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}));
    return f.format(new Date(ts * 1000));
  } catch (e) { return null; }
}
const STATE_TR = {REGULAR: 'Seans açık', PRE: 'Seans öncesi', PREPRE: 'Seans öncesi', POST: 'Seans sonrası', POSTPOST: 'Seans sonrası', CLOSED: 'Kapalı'};
const RATING_TR = {strong_buy: 'Güçlü al', buy: 'Al', hold: 'Tut', underperform: 'Endeks altı', sell: 'Sat', strong_sell: 'Güçlü sat', none: '–'};
const PERIOD_TR = {'0q': 'Bu çeyrek', '+1q': 'Gelecek çeyrek', '0y': 'Bu yıl', '+1y': 'Gelecek yıl', '-1q': 'Önceki çeyrek',
  '0m': 'Bu ay', '-1m': '1 ay önce', '-2m': '2 ay önce', '-3m': '3 ay önce', '+5y': '5 yıl', '-5y': 'Son 5 yıl'};
const PAL = ['#35c3b4', '#7fd3ff', '#f0b54a', '#ff7ab6', '#a98bfa', '#9be15d', '#ff8a4c', '#e5e7eb', '#5eead4', '#fca5a5'];

async function api(path, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const r = await fetch('/api/' + path + (qs ? '?' + qs : ''));
  let j = null;
  try { j = await r.json(); } catch (e) { /* boş */ }
  if (!r.ok) throw new Error((j && j.detail) || ('Sunucu hatası ' + r.status));
  return j;
}
function toast(msg, err) {
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 4800);
}
const pbar = (v, scale = 3) => {
  if (!ok(v)) return '<span class="pbar"></span>';
  const w = Math.min(50, Math.abs(v) / scale * 50).toFixed(1);
  return `<span class="pbar"><i style="${v >= 0 ? `left:50%;width:${w}%;background:var(--up)` : `right:50%;width:${w}%;background:var(--down)`}"></i></span>`;
};
const seg = (cls_, items, cur) => `<div class="seg ${cls_}">${items.map(([v, l]) => `<button data-v="${esc(v)}" class="${String(v) === String(cur) ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
function segOn(root, v) { $$('button', root).forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); }

// =================================================================== durum
const S = {cfg: null, watchlists: {}, active: null, theme: null, layouts: {}, macros: {}, notes: {}};
const saveState = debounce(() => {
  const body = {watchlists: S.watchlists, active: S.active, layout: WM.wins.map(w => w.snapshot()), theme: S.theme, layouts: S.layouts, macros: S.macros, notes: S.notes};
  fetch('/api/state', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}).catch(() => {});
}, 700);

// =================================================================== fiyat dağıtıcı (tek istekle tüm pencerelere)
const Hub = {
  subs: new Map(), last: {}, busy: false, again: false, lastOk: 0, err: null,
  sub(id, syms, cb) {
    this.subs.set(id, {syms: new Set(syms.filter(Boolean).map(s => String(s).toUpperCase())), cb});
    const s = this.subs.get(id);
    if (s.syms.size && [...s.syms].every(x => this.last[x])) { try { cb(this.last); } catch (e) { console.error(e); } }
    this.kick();
  },
  unsub(id) { this.subs.delete(id); },
  kick: debounce(() => Hub.poll(), 80),
  async poll() {
    if (this.busy) { this.again = true; return; }
    if (document.hidden) return;
    const all = new Set();
    for (const s of this.subs.values()) s.syms.forEach(x => all.add(x));
    if (!all.size) return;
    this.busy = true;
    try {
      const list = [...all];
      for (let i = 0; i < list.length; i += 200) {
        const r = await api('quotes', {symbols: list.slice(i, i + 200).join(',')});
        for (const q of r.quotes) this.last[q.symbol] = q;
      }
      this.lastOk = Date.now() / 1000; this.err = null;
      for (const s of this.subs.values()) { try { s.cb(this.last); } catch (e) { console.error(e); } }
    } catch (e) { this.err = e.message; }
    finally {
      this.busy = false; Status.render();
      if (this.again) { this.again = false; this.kick(); }
    }
  },
  start(sec) {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.poll(), Math.max(2, sec) * 1000);
    if (!this.vis) { this.vis = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) this.poll(); }); }
  },
};

// =================================================================== pencere yöneticisi
class Win {
  constructor(func, args, g, opts = {}) {
    this.id = ++WM.seq; this.func = func; this.def = FUNCS[func]; this.args = {...args};
    this.linked = !!opts.linked; this.timers = []; this.subs = []; this.cleanups = [];
    const el = this.el = document.createElement('section');
    el.className = 'win';
    el.innerHTML = `<div class="wh"><span class="fn"></span><span class="tk"></span><span class="tt"></span><span class="upd"></span>
      <button class="wb-btn ss" title="Ekran alıntısı ve sesli not" aria-label="Ekran alıntısı ve sesli not">${SNAP_ICON}</button>
      <button class="wb-btn lk" title="Bağlı: aktif menkul değişince bu pencere de değişir">⛓</button>
      <button class="wb-btn rf" title="Yenile">↻</button><button class="wb-btn mx" title="Büyüt / küçült">▢</button>
      <button class="wb-btn cl" title="Kapat">✕</button></div><div class="wb"></div><div class="rz"></div>`;
    this.body = $('.wb', el); this.head = $('.wh', el);
    Object.assign(el.style, {left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px'});
    WM.el.append(el);
    el.addEventListener('pointerdown', () => WM.focus(this), true);
    $('.cl', el).onclick = () => WM.close(this);
    $('.mx', el).onclick = () => el.classList.toggle('max');
    $('.rf', el).onclick = () => this.reload();
    $('.ss', el).onclick = () => openNote(this);
    $('.lk', el).onclick = () => {
      this.linked = !this.linked; $('.lk', el).classList.toggle('on', this.linked);
      if (this.linked && S.active && this.args.ticker !== S.active) this.reload({ticker: S.active});
      saveState();
    };
    dragify(this); resizify(this);
  }
  get hasTicker() { return this.def.ticker === true || (this.def.ticker === 'optional' && !!this.args.ticker); }
  snapshot() {
    return {func: this.func, args: this.args, linked: this.linked,
      x: this.el.offsetLeft, y: this.el.offsetTop, w: this.el.offsetWidth, h: this.el.offsetHeight};
  }
  title(tk, tt) { $('.tk', this.el).textContent = tk || ''; $('.tt', this.el).textContent = tt || this.def.title; }
  html(s) { this.body.innerHTML = s; }
  busy(on) { $('.upd', this.el).classList.toggle('busy', !!on); }
  stamp(err) {
    const u = $('.upd', this.el);
    u.textContent = (err ? '⚠ ' : '') + tHMS(Date.now() / 1000);
    u.title = err ? 'Son yenileme başarısız: ' + err : 'Son güncelleme';
  }
  every(sec, fn) { this.timers.push(setInterval(() => { if (!document.hidden) fn(); }, sec * 1000)); }
  sub(syms, cb, id) { id = id || ('w' + this.id + '_' + this.subs.length); Hub.sub(id, syms, cb); if (!this.subs.includes(id)) this.subs.push(id); return id; }
  onClean(fn) { this.cleanups.push(fn); }
  destroy() {
    this.timers.forEach(clearInterval); this.timers = [];
    this.subs.forEach(id => Hub.unsub(id)); this.subs = [];
    this.cleanups.forEach(f => { try { f(); } catch (e) { /* yoksay */ } }); this.cleanups = [];
  }
  fail(e) {
    this.busy(false);
    this.html(`<div class="msg err">${esc(e && e.message || e)}<br><button class="btn">Tekrar dene</button></div>`);
    $('.btn', this.body).onclick = () => this.reload();
  }
  start() {
    $('.fn', this.el).textContent = this.func;
    $('.lk', this.el).style.display = this.hasTicker ? '' : 'none';
    $('.lk', this.el).classList.toggle('on', this.linked);
    this.title(this.args.ticker || '', this.def.title);
    this.html('<div class="loading">Yükleniyor</div>');
    this.busy(true);
    Promise.resolve().then(() => this.def.init(this)).then(() => { this.busy(false); this.stamp(); }).catch(e => this.fail(e));
  }
  reload(newArgs) { this.destroy(); if (newArgs) Object.assign(this.args, newArgs); this.start(); saveState(); }
}

function dragify(w) {
  w.head.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || e.button !== 0 || w.el.classList.contains('max')) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = w.el.offsetLeft, oy = w.el.offsetTop;
    const W = WM.el.clientWidth, H = WM.el.clientHeight;
    document.body.classList.add('dragging');
    const mv = ev => {
      const x = Math.max(80 - w.el.offsetWidth, Math.min(W - 80, ox + ev.clientX - sx));
      const y = Math.max(0, Math.min(H - 28, oy + ev.clientY - sy));
      w.el.style.left = Math.round(x / 4) * 4 + 'px'; w.el.style.top = Math.round(y / 4) * 4 + 'px';
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.classList.remove('dragging'); saveState(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  w.head.addEventListener('dblclick', e => { if (!e.target.closest('button')) w.el.classList.toggle('max'); });
}
function resizify(w) {
  $('.rz', w.el).addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); WM.focus(w);
    const sx = e.clientX, sy = e.clientY, ow = w.el.offsetWidth, oh = w.el.offsetHeight;
    document.body.classList.add('dragging');
    const mv = ev => {
      w.el.style.width = Math.round(Math.max(280, ow + ev.clientX - sx) / 4) * 4 + 'px';
      w.el.style.height = Math.round(Math.max(150, oh + ev.clientY - sy) / 4) * 4 + 'px';
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.classList.remove('dragging'); saveState(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}

const WM = {
  wins: [], z: 10, seq: 0, activeWin: null,
  get el() { return $('#ws'); },
  open(func, args = {}, geom = null, opts = {}) {
    const def = FUNCS[func];
    if (!def || !def.init) { toast('Bilinmeyen fonksiyon: ' + func, true); return null; }
    const w = new Win(func, args, geom || this.nextGeom(def), opts);
    this.wins.push(w); this.focus(w); w.start(); saveState();
    return w;
  },
  nextGeom(def) {
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const w = Math.min(def.w || 600, W - 16), h = Math.min(def.h || 440, H - 16);
    const n = this.wins.length % 8;
    return {x: Math.max(0, Math.min(W - w, 60 + n * 30)), y: Math.max(0, Math.min(H - h, 24 + n * 26)), w, h};
  },
  focus(w) {
    if (this.activeWin === w) return;
    this.wins.forEach(x => x.el.classList.toggle('active', x === w));
    w.el.style.zIndex = ++this.z; this.activeWin = w;
  },
  close(w) {
    w.destroy(); w.el.remove();
    this.wins = this.wins.filter(x => x !== w);
    if (this.activeWin === w) { this.activeWin = null; const l = this.wins[this.wins.length - 1]; if (l) this.focus(l); }
    saveState();
  },
  closeAll() { [...this.wins].forEach(w => this.close(w)); },
  tile() {
    const n = this.wins.length; if (!n) return;
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const cols = Math.max(1, Math.round(Math.sqrt(n * W / H / 1.5)));
    const rows = Math.ceil(n / cols);
    this.wins.forEach((w, i) => {
      const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - cols * (rows - 1) : cols, c = i - r * cols;
      const cw = W / inRow, ch = H / rows;
      w.el.classList.remove('max');
      Object.assign(w.el.style, {left: Math.round(c * cw) + 'px', top: Math.round(r * ch) + 'px', width: Math.round(cw) - 3 + 'px', height: Math.round(ch) - 3 + 'px'});
    });
    saveState();
  },
  clamp() {
    const W = this.el.clientWidth, H = this.el.clientHeight;
    this.wins.forEach(w => {
      const e = w.el;
      if (e.offsetWidth > W) e.style.width = W - 4 + 'px';
      if (e.offsetHeight > H) e.style.height = H - 4 + 'px';
      if (e.offsetLeft + 80 > W) e.style.left = Math.max(0, W - e.offsetWidth) + 'px';
      if (e.offsetTop + 28 > H) e.style.top = Math.max(0, H - e.offsetHeight) + 'px';
    });
  },
  setActive(sym, skip) {
    if (!sym) return;
    sym = String(sym).toUpperCase();
    if (S.active === sym) { Status.render(); return; }
    S.active = sym;
    this.wins.forEach(w => { if (w !== skip && w.linked && w.hasTicker && w.args.ticker !== sym) w.reload({ticker: sym}); });
    Status.render(); saveState();
  },
};

// =================================================================== komut satırı
function parseCmd(raw) {
  const toks = raw.trim().replace(/<?GO>?$/i, '').trim().split(/[\s,;]+/).filter(Boolean).map(t => t.toUpperCase());
  if (!toks.length) return null;
  const A = t => ALIAS[t] || t;
  let fi = -1;
  if (FUNCS[A(toks[toks.length - 1])]) fi = toks.length - 1;
  else if (FUNCS[A(toks[0])]) fi = 0;
  if (fi < 0) return toks.length === 1 ? {func: 'DES', args: {ticker: toks[0]}} : {func: 'HMS', args: {tickers: toks.slice(0, 10)}};
  const func = A(toks[fi]), rest = toks.filter((_, i) => i !== fi), def = FUNCS[func];
  if (def.action) return {action: () => def.action(rest)};
  if (def.ticker === true) {
    const t = rest[0] || S.active;
    return t ? {func, args: {ticker: t}} : {error: `${func} için bir sembol yazın, örneğin: AAPL ${func}`};
  }
  if (def.ticker === 'optional') return {func, args: rest[0] ? {ticker: rest[0]} : {}};
  return {func, args: def.parse ? def.parse(rest) : {}};
}

const Cmd = {
  items: [], sel: -1, hist: [], hi: -1,
  get el() { return $('#cmd'); }, get ac() { return $('#ac'); },
  init() {
    try { this.hist = JSON.parse(localStorage.getItem('pusula.hist') || '[]'); } catch (e) { this.hist = []; }
    this.el.addEventListener('input', () => { this.hi = -1; this.suggest(); });
    this.el.addEventListener('keydown', e => this.key(e));
    this.el.addEventListener('blur', () => setTimeout(() => this.hide(), 160));
    this.ac.addEventListener('mousedown', e => {
      const it = e.target.closest('.aci'); if (!it) return;
      e.preventDefault(); const x = this.items[+it.dataset.i];
      this.exec(x.kind === 's' ? x.code : x.value);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'F1') { e.preventDefault(); this.exec('HELP'); return; }
      const t = e.target, tag = (t.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey || noteOpen) return;
      if (e.key.length === 1) { if (e.key === '/') e.preventDefault(); this.el.focus(); }
    });
  },
  hide() { this.ac.hidden = true; this.items = []; this.sel = -1; },
  suggest: debounce(async () => {
    const C = Cmd, v = C.el.value.trim().toUpperCase();
    if (!v) return C.hide();
    const toks = v.split(/\s+/), last = toks[toks.length - 1];
    const funcs = Object.entries(FUNCS).filter(([k, d]) => !d.hidden && k.startsWith(last)).slice(0, 8)
      .map(([k, d]) => ({kind: 'f', code: k, text: d.title, hint: d.syntax || (d.ticker === true ? '<sembol> ' + k : k), value: toks.slice(0, -1).concat(k).join(' ')}));
    let syms = [];
    if (toks.length === 1 && !/^[\^]?$/.test(last)) {
      try {
        const r = await api('search', {q: last});
        syms = r.results.slice(0, 8).map(x => ({kind: 's', code: x.symbol, text: x.name, hint: [x.exch, x.type].filter(Boolean).join(' · '), value: x.symbol + ' '}));
      } catch (e) { /* arama kapalı olabilir */ }
      if (C.el.value.trim().toUpperCase() !== v) return;
    }
    const macs = toks.length === 1 ? Object.entries(S.macros || {}).filter(([k]) => k.startsWith(last)).slice(0, 5)
      .map(([k, m]) => ({kind: 'm', code: k, text: m.desc || m.cmd, hint: 'makro', value: k})) : [];
    C.items = toks.length > 1 ? funcs : (FUNCS[last] || (S.macros || {})[last] ? [...macs, ...funcs, ...syms] : [...syms, ...macs, ...funcs]);
    C.sel = -1; C.render();
  }, 170),
  render() {
    if (!this.items.length) { this.ac.hidden = true; return; }
    this.ac.innerHTML = this.items.map((it, i) => `<div class="aci ${i === this.sel ? 'sel' : ''}" data-i="${i}"><b>${esc(it.code)}</b><span>${esc(it.text)}</span><i>${esc(it.hint || '')}</i></div>`).join('')
      + '<div class="ach">↑↓ seç · Tab tamamla · Enter çalıştır · Shift+Enter etkin pencereye yükle</div>';
    this.ac.hidden = false;
  },
  key(e) {
    const open = !this.ac.hidden && this.items.length > 0;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      if (open) { this.sel = (this.sel + d + this.items.length) % this.items.length; this.render(); }
      else if (this.hist.length) {
        this.hi = Math.max(-1, Math.min(this.hist.length - 1, this.hi - d));
        this.el.value = this.hi >= 0 ? this.hist[this.hi] : '';
      }
      return;
    }
    if (e.key === 'Tab' && open) {
      e.preventDefault();
      this.el.value = this.items[Math.max(0, this.sel)].value; this.suggest(); return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      let v = this.el.value;
      if (open && this.sel >= 0) { const it = this.items[this.sel]; v = it.kind === 's' ? it.code : it.value; }
      this.exec(v, e.shiftKey); return;
    }
    if (e.key === 'Escape') {
      if (open) this.hide(); else if (this.el.value) this.el.value = ''; else if (WM.activeWin) WM.close(WM.activeWin);
    }
  },
  exec(text, replace, inMacro) {
    const raw = String(text || '').trim();
    if (!raw) return;
    const U = raw.toUpperCase();
    if (!inMacro) {
      this.hide(); this.el.value = ''; this.hi = -1;
      this.hist = [U, ...this.hist.filter(x => x !== U)].slice(0, 80);
      try { localStorage.setItem('pusula.hist', JSON.stringify(this.hist)); } catch (e) { /* yoksay */ }
      const mk = (S.macros || {})[U.replace(/<?GO>?$/, '').trim()];
      if (mk) { runMacro(mk.cmd); return; }
    }
    const r = parseCmd(raw);
    if (!r) return;
    if (r.error) return toast(r.error, true);
    if (r.action) return r.action();
    const {func, args} = r, def = FUNCS[func];
    if (replace && WM.activeWin) {
      const w = WM.activeWin;
      w.func = func; w.def = def;
      if (!(def.ticker === true || (def.ticker === 'optional' && args.ticker))) w.linked = false;
      w.args = {}; w.reload(args);
      if (args.ticker) WM.setActive(args.ticker, w);
      return;
    }
    if (def.ticker === true || (def.ticker === 'optional' && args.ticker)) {
      const existing = WM.wins.find(w => w.func === func && w.linked && w.hasTicker);
      WM.setActive(args.ticker);
      if (existing) { WM.focus(existing); if (existing.args.ticker !== args.ticker) existing.reload({ticker: args.ticker}); return; }
      WM.open(func, args, null, {linked: true});
      return;
    }
    if (def.single) {
      const ex = WM.wins.find(w => w.func === func);
      if (ex) { WM.focus(ex); if (args.tab && ex.api) ex.api.show(args.tab); return; }
    }
    const same = WM.wins.find(w => w.func === func && JSON.stringify(w.args) === JSON.stringify(args));
    if (same) return WM.focus(same);
    WM.open(func, args);
  },
};

// =================================================================== durum çubuğu, saatler, şerit
const Status = {
  health: {},
  render() {
    if (!S.cfg) return;
    const mk = (n, s) => { const q = Hub.last[s]; return q && q.state ? `${n}: <b>${STATE_TR[q.state] || q.state}</b>` : ''; };
    $('#st-left').innerHTML = `Aktif: <b>${esc(S.active || '–')}</b> &nbsp; ${mk('NYSE', '^GSPC')} &nbsp; ${mk('BIST', 'XU100.IS')}`;
    const names = ['Yahoo', 'SEC', 'FRED', 'Haber', 'Binance'];
    $('#st-mid').innerHTML = names.map(n => {
      const h = this.health[n];
      const c = !h ? '' : h.ok ? 'ok' : 'bad';
      const t = !h ? 'Henüz kullanılmadı' : h.ok ? 'Çalışıyor · son başarı ' + tHMS(h.last_ok) : 'Hata: ' + (h.error || '') + (h.last_ok ? ' · son başarı ' + tHMS(h.last_ok) : '');
      return `<span class="src" title="${esc(t)}"><span class="dot ${c}"></span>${n}</span>`;
    }).join('');
    $('#st-right').innerHTML = (S.cfg.mock ? '<span class="mock">DENEME VERİSİ</span> ' : '')
      + (Hub.err ? `<span class="down" title="${esc(Hub.err)}">Fiyat hatası</span> · ` : '')
      + `Fiyatlar ${S.cfg.refresh} sn'de bir · son ${Hub.lastOk ? tHMS(Hub.lastOk) : '–'} · <kbd>F1</kbd> yardım`;
  },
  async poll() { try { this.health = (await api('health')).sources || {}; } catch (e) { /* sunucu kapalı */ } this.render(); },
};

function clocks() {
  const zones = [['İST', 'Europe/Istanbul'], ['LON', 'Europe/London'], ['NY', 'America/New_York'], ['TOK', 'Asia/Tokyo']];
  const fs = zones.map(([n, z]) => [n, new Intl.DateTimeFormat('tr-TR', {timeZone: z, hour: '2-digit', minute: '2-digit', second: '2-digit'})]);
  const tick = () => { const d = new Date(); $('#clocks').innerHTML = fs.map(([n, f]) => `<span>${n} <b>${f.format(d)}</b></span>`).join(''); };
  tick(); setInterval(tick, 1000);
}

const TAPE_LABEL = {'^GSPC': 'S&P 500', '^IXIC': 'NASDAQ', '^DJI': 'DOW', '^VIX': 'VIX', '^STOXX50E': 'STOXX 50', '^GDAXI': 'DAX',
  '^FTSE': 'FTSE 100', 'XU100.IS': 'BIST 100', '^N225': 'NIKKEI', '^HSI': 'HANG SENG', '000001.SS': 'ŞANGHAY', 'DX-Y.NYB': 'DXY',
  'EURUSD=X': 'EUR/USD', 'USDTRY=X': 'USD/TRY', 'EURTRY=X': 'EUR/TRY', 'GC=F': 'ALTIN', 'BZ=F': 'BRENT', 'CL=F': 'WTI', '^TNX': 'ABD 10Y', 'BTC-USD': 'BITCOIN'};
function initTape() {
  const items = (S.cfg.tape || []).map(t => Array.isArray(t) ? [String(t[0]).toUpperCase(), t[1] || TAPE_LABEL[t[0]] || t[0]] : [String(t).toUpperCase(), TAPE_LABEL[t] || t]);
  const el = $('#tape'), syms = items.map(x => x[0]), prev = {};
  el.innerHTML = items.map(([s, n]) => `<div class="ti" data-s="${esc(s)}" title="${esc(s)} · tıklayınca grafik"><span class="n">${esc(n)}</span><span class="v">–</span><span class="p">–</span></div>`).join('');
  el.onclick = e => { const t = e.target.closest('.ti'); if (t) Cmd.exec(t.dataset.s + ' G'); };
  const nodes = $$('.ti', el);
  Hub.sub('tape', syms, last => {
    nodes.forEach(n => {
      const s = n.dataset.s, q = last[s]; if (!q || !ok(q.price)) return;
      const v = $('.v', n), p = $('.p', n);
      v.textContent = s === '^TNX' ? fmt(q.price, 3) + '%' : fmtP(q.price); flashEl(v, q.price, prev[s]); prev[s] = q.price;
      p.textContent = fmtPct(q.pct); p.className = 'p ' + cls(q.pct);
    });
  });
}

// =================================================================== grafik yardımcıları
const LW = window.LightweightCharts;
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function rgba(c, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return c;
  const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
function chartBase() {
  const fz = parseFloat(cssv('--fz')) || 1, line = cssv('--line'), dim = cssv('--dim'), head = cssv('--head');
  return {layout: {background: {type: 'solid', color: 'transparent'}, textColor: cssv('--mute'), fontFamily: cssv('--mono'), fontSize: Math.round(11 * fz)},
    grid: {vertLines: {color: rgba(cssv('--ink'), 0.045)}, horzLines: {color: rgba(cssv('--ink'), 0.045)}},
    rightPriceScale: {borderColor: line}, timeScale: {borderColor: line},
    crosshair: {vertLine: {color: dim, labelBackgroundColor: head}, horzLine: {color: dim, labelBackgroundColor: head}}};
}
const Charts = new Set();
function mkChart(el, extra = {}) {
  const chart = LW.createChart(el, {autoSize: true, crosshair: {mode: 0}, localization: {locale: 'tr-TR', priceFormatter: p => fmtP(p)},
    timeScale: {timeVisible: true, secondsVisible: false, rightOffset: 2, lockVisibleTimeRangeOnResize: true}});
  chart.applyOptions(chartBase()); chart.applyOptions(extra);
  chart._pz = {chart, retheme: null}; Charts.add(chart._pz);
  return chart;
}
function dropChart(chart) { if (chart._pz) Charts.delete(chart._pz); chart.remove(); }
const rethemeCharts = debounce(() => {
  for (const e of Charts) { try { e.chart.applyOptions(chartBase()); if (e.retheme) e.retheme(); } catch (err) { console.error(err); } }
}, 200);
const barTime = (b, daily) => daily && b.d ? b.d : b.t + tzOff(b.t);
function uniqAsc(arr) {
  const out = [];
  for (const p of arr) {
    if (!out.length) { out.push(p); continue; }
    const l = out[out.length - 1].time;
    if (p.time === l) out[out.length - 1] = p; else if (p.time > l) out.push(p);
  }
  return out;
}
function sma(bars, n) {
  const out = []; let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close; if (i >= n) sum -= bars[i - n].close;
    if (i >= n - 1) out.push({time: bars[i].time, value: sum / n});
  }
  return out;
}
const fmtTime = t => typeof t === 'string' ? dISO(t) : fD.format(new Date((t - tzOff(t)) * 1000)) + ' ' + fHM.format(new Date((t - tzOff(t)) * 1000));

const RNG = [['1D', '1G'], ['5D', '5G'], ['1M', '1A'], ['3M', '3A'], ['6M', '6A'], ['YTD', 'YB'], ['1Y', '1Y'], ['2Y', '2Y'], ['5Y', '5Y'], ['10Y', '10Y'], ['MAX', 'Tümü']];
function priceChart(w, host, sym, opts = {}) {
  const st = {range: opts.range || '1Y', type: opts.type || (opts.mini ? 'area' : 'candle'), sma: !opts.mini, vol: !opts.mini, data: null, bars: null};
  const rng = opts.mini ? RNG.filter(r => ['1D', '5D', '1M', '6M', 'YTD', '1Y', '5Y'].includes(r[0])) : RNG;
  host.innerHTML = `<div class="fill-col"><div class="bar">${seg('crng', rng, st.range)}${opts.mini ? '' : seg('ctype', [['candle', 'Mum'], ['line', 'Çizgi'], ['area', 'Alan']], st.type)
    + `<button class="btn csma" title="50 ve 200 dönemlik basit ortalama">SMA 50/200</button><button class="btn cvol">Hacim</button>`}<span class="sp"></span><span class="note cinfo"></span></div>
    <div class="grow"><div class="legend"></div><div class="chart" style="position:absolute;inset:0"></div></div></div>`;
  const chartEl = $('.chart', host), legend = $('.legend', host), info = $('.cinfo', host);
  const chart = mkChart(chartEl);
  w.onClean(() => dropChart(chart));
  chart._pz.retheme = () => { if (!st.data) return; const r = chart.timeScale().getVisibleLogicalRange(); draw(); if (r) chart.timeScale().setVisibleLogicalRange(r); };
  let main = null, vol = null, s50 = null, s200 = null, C = {};
  const toggles = () => { const a = $('.csma', host), b = $('.cvol', host); if (a) a.style.borderColor = st.sma ? 'var(--acc)' : ''; if (b) b.style.borderColor = st.vol ? 'var(--acc)' : ''; };
  function build() {
    [main, vol, s50, s200].forEach(s => { if (s) chart.removeSeries(s); });
    main = vol = s50 = s200 = null;
    C = {up: cssv('--up'), down: cssv('--down'), acc: cssv('--acc'), warn: cssv('--warn'), sky: cssv('--sky'), dim: cssv('--dim')};
    if (st.type === 'candle') main = chart.addCandlestickSeries({upColor: C.up, downColor: C.down, borderVisible: false, wickUpColor: C.up, wickDownColor: C.down});
    else if (st.type === 'area') main = chart.addAreaSeries({lineColor: C.acc, topColor: rgba(C.acc, 0.28), bottomColor: rgba(C.acc, 0), lineWidth: 2});
    else main = chart.addLineSeries({color: C.acc, lineWidth: 2});
    if (st.vol) {
      vol = chart.addHistogramSeries({priceScaleId: 'vol', priceFormat: {type: 'volume'}, lastValueVisible: false, priceLineVisible: false});
      chart.priceScale('vol').applyOptions({scaleMargins: {top: 0.8, bottom: 0}});
    }
    main.priceScale().applyOptions({scaleMargins: {top: 0.08, bottom: st.vol ? 0.24 : 0.06}});
    if (st.sma && st.data && st.data.daily) {
      s50 = chart.addLineSeries({color: C.warn, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false});
      s200 = chart.addLineSeries({color: C.sky, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false});
    }
    toggles();
  }
  const fmtMain = b => st.type === 'candle' ? {time: b.time, open: b.open, high: b.high, low: b.low, close: b.close} : {time: b.time, value: b.close};
  function draw() {
    const d = st.data;
    st.bars = uniqAsc(d.bars.map(b => ({time: barTime(b, d.daily), open: b.o, high: b.h, low: b.l, close: b.c, v: b.v})));
    build();
    main.setData(st.bars.map(fmtMain));
    if (vol) vol.setData(st.bars.map(b => ({time: b.time, value: b.v || 0, color: rgba(b.close >= b.open ? C.up : C.down, 0.33)})));
    if (s50) s50.setData(sma(st.bars, 50));
    if (s200) s200.setData(sma(st.bars, 200));
    const pcv = d.meta && d.meta.chartPreviousClose;
    if (st.range === '1D' && ok(pcv)) main.createPriceLine({price: pcv, color: C.dim, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: 'Önc. kapanış'});
    chart.timeScale().fitContent();
    legendDefault();
  }
  function legendDefault() {
    if (!st.bars || !st.bars.length) { legend.innerHTML = ''; return; }
    const first = st.data.range === '1D' && ok(st.data.meta && st.data.meta.chartPreviousClose) ? st.data.meta.chartPreviousClose : st.bars[0].open;
    const lastC = st.bars[st.bars.length - 1].close, ch = first ? (lastC / first - 1) * 100 : null;
    legend.innerHTML = `<span><b>${esc(sym)}</b></span><span>Son <b>${fmtP(lastC)}</b></span><span>Dönem <b class="${cls(ch)}">${fmtPct(ch)}</b></span>${st.sma && s50 ? '<span style="color:var(--warn)">SMA50</span><span style="color:var(--sky)">SMA200</span>' : ''}`;
  }
  chart.subscribeCrosshairMove(p => {
    if (!p || !p.time || !st.bars) return legendDefault();
    const b = st.bars.find(x => x.time === p.time); if (!b) return;
    legend.innerHTML = `<span><b>${esc(sym)}</b> ${esc(fmtTime(b.time))}</span><span>A <b>${fmtP(b.open)}</b></span><span>Y <b>${fmtP(b.high)}</b></span><span>D <b>${fmtP(b.low)}</b></span><span>K <b>${fmtP(b.close)}</b></span><span>Hac <b>${big(b.v)}</b></span>`;
  });
  async function load() {
    w.busy(true);
    try {
      st.data = await api('history', {symbol: sym, range: st.range});
      draw();
      const m = st.data.meta || {};
      info.textContent = [m.currency, st.data.interval, m.exchangeTimezoneName].filter(Boolean).join(' · ');
      w.stamp();
    } catch (e) { legend.innerHTML = `<span class="down">${esc(e.message)}</span>`; w.stamp(e.message); }
    finally { w.busy(false); }
  }
  w.sub([sym], last => {
    const q = last[sym];
    if (!q || !ok(q.price) || !st.bars || !st.bars.length || !main) return;
    const lb = st.bars[st.bars.length - 1];
    let time = lb.time;
    const tz = st.data.meta && st.data.meta.exchangeTimezoneName;
    if (st.data.daily && st.data.interval === '1d' && q.time && tz) { const dq = ymd(q.time, tz); if (dq && dq > lb.time) time = dq; }
    const nb = time === lb.time ? {...lb, close: q.price, high: Math.max(lb.high, q.price), low: Math.min(lb.low, q.price)}
      : {time, open: q.price, high: q.price, low: q.price, close: q.price, v: 0};
    try { main.update(fmtMain(nb)); } catch (e) { return; }
    if (time === lb.time) st.bars[st.bars.length - 1] = nb; else st.bars.push(nb);
    legendDefault();
  });
  $('.crng', host).onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    st.range = b.dataset.v; segOn($('.crng', host), st.range); load();
    if (opts.onRange) opts.onRange(st.range);
  };
  const ct = $('.ctype', host);
  if (ct) ct.onclick = e => { const b = e.target.closest('button'); if (!b || !st.data) return; st.type = b.dataset.v; segOn(ct, st.type); draw(); };
  const cs = $('.csma', host); if (cs) cs.onclick = () => { st.sma = !st.sma; if (st.data) draw(); };
  const cv = $('.cvol', host); if (cv) cv.onclick = () => { st.vol = !st.vol; if (st.data) draw(); };
  w.every(30, () => { if (st.data && !st.data.daily) load(); });
  w.every(600, () => { if (st.data && st.data.daily) load(); });
  return load();
}

const spark = (vals, color = 'var(--acc)') => {
  vals = (vals || []).filter(ok);
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), n = vals.length;
  const pts = vals.map((v, i) => `${(i / (n - 1) * 100).toFixed(2)},${(31 - (hi === lo ? 15 : (v - lo) / (hi - lo) * 29)).toFixed(2)}`).join(' ');
  return `<svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" style="stroke:${color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
};
const miniBars = vals => {
  const v = vals.map(x => ok(x) ? +x : 0), m = Math.max(...v.map(Math.abs)) || 1, n = v.length, bw = 64 / n;
  return `<svg width="64" height="18" viewBox="0 0 64 18" aria-hidden="true">${v.map((x, i) => {
    const h = Math.max(1, Math.abs(x) / m * 8); return `<rect x="${(i * bw + 1).toFixed(1)}" y="${x >= 0 ? 9 - h : 9}" width="${(bw - 2).toFixed(1)}" height="${h.toFixed(1)}" style="fill:var(${x >= 0 ? '--acc' : '--down'})"/>`;
  }).join('')}<line x1="0" x2="64" y1="9" y2="9" style="stroke:var(--line2)"/></svg>`;
};
function recTable(rows, cols) {
  if (!rows || !rows.length) return '<div class="msg">Veri yok</div>';
  return `<table class="t"><thead><tr>${cols.map((c, i) => `<th class="${i && c[4] !== 'l' ? '' : 'l'}">${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map((c, i) => {
    const v = r[c[0]], f = c[2] || (x => ok(x) ? fmt(x) : esc(x ?? '–'));
    return `<td class="${i && c[4] !== 'l' ? '' : 'l '}${c[3] ? c[3](v, r) : ''}">${f(v, r)}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table>`;
}
const kv = (label, val) => (val === null || val === undefined || val === '–' || val === '') ? '' : `<div><span>${esc(label)}</span><b>${val}</b></div>`;
function rangeBar(points, lo, hi) {
  const span = hi - lo || 1, pos = v => Math.max(0, Math.min(100, (v - lo) / span * 100)).toFixed(1);
  const pts = points.filter(p => ok(p[1]));
  const vals = pts.filter(p => p[3] !== 'cur').map(p => p[1]);
  const a = vals.length ? Math.min(...vals) : lo, b = vals.length ? Math.max(...vals) : hi;
  return `<div class="range"><div class="fill" style="left:${pos(a)}%;width:${(pos(b) - pos(a)).toFixed(1)}%"></div>${pts.map(([n, v, c]) => `<div class="m" style="left:${pos(v)}%;background:${c}" title="${esc(n)} ${fmtP(v)}"></div>`).join('')}</div>
    <div class="lg">${pts.map(([n, v, c]) => `<span><i style="background:${c}"></i>${esc(n)} <b style="color:var(--ink);font-weight:500">${fmtP(v)}</b></span>`).join('')}</div>`;
}

// =================================================================== fonksiyonlar
async function initDES(w) {
  const t = w.args.ticker;
  const p = await api('profile', {symbol: t});
  const name = p.longName || p.shortName || t;
  w.title(t, name);
  const fund = ['ETF', 'MUTUALFUND'].includes(p.quoteType);
  const cal = p.calendar || {};
  const ed = Array.isArray(cal['Earnings Date']) ? cal['Earnings Date'].map(dISO).join(' – ') : (p.earningsTimestamp ? dISO(p.earningsTimestamp) : null);
  const price = p.regularMarketPrice || p.currentPrice || p.previousClose;
  const dy = ok(p.dividendRate) && ok(price) && price ? fmt(p.dividendRate) + ' · ' + fmt(p.dividendRate / price * 100) + '%' : null;
  const stats = [
    kv('Piyasa değeri', big(p.marketCap)), kv('Firma değeri', big(p.enterpriseValue)),
    kv('F/K (12 ay)', fmt(p.trailingPE, 1)), kv('İleri F/K', fmt(p.forwardPE, 1)),
    kv('PEG', fmt(p.trailingPegRatio)), kv('PD/DD', fmt(p.priceToBook)),
    kv('FD/FAVÖK', fmt(p.enterpriseToEbitda, 1)), kv('FD/Satış', fmt(p.enterpriseToRevenue, 1)),
    kv('HBK (12 ay)', fmt(p.trailingEps)), kv('İleri HBK', fmt(p.forwardEps)),
    kv('Temettü / verim', dy), kv('Beta', fmt(p.beta)),
    kv('52 hafta', ok(p.fiftyTwoWeekLow) ? fmtP(p.fiftyTwoWeekLow) + ' – ' + fmtP(p.fiftyTwoWeekHigh) : null),
    kv('50 / 200 g ort.', ok(p.fiftyDayAverage) ? fmtP(p.fiftyDayAverage) + ' / ' + fmtP(p.twoHundredDayAverage) : null),
    kv('Ort. hacim', big(p.averageVolume)), kv('Dolaşımdaki hisse', big(p.sharesOutstanding)),
    kv('Gelir (12 ay)', big(p.totalRevenue)), kv('FAVÖK', big(p.ebitda)),
    kv('Brüt marj', pc(p.grossMargins)), kv('Faaliyet marjı', pc(p.operatingMargins)),
    kv('Net marj', pc(p.profitMargins)), kv('Özkaynak getirisi', pc(p.returnOnEquity)),
    kv('Gelir büyümesi', pc(p.revenueGrowth)), kv('Kâr büyümesi', pc(p.earningsGrowth)),
    kv('Nakit', big(p.totalCash)), kv('Toplam borç', big(p.totalDebt)), kv('Serbest nakit akışı', big(p.freeCashflow)),
    kv('Kurumsal sahiplik', pc(p.heldPercentInstitutions)), kv('İçeriden sahiplik', pc(p.heldPercentInsiders)),
    kv('Açığa satış / halka açık', pc(p.shortPercentOfFloat)),
    fund ? kv('Toplam varlık', big(p.totalAssets)) : '', fund ? kv('Gider oranı', ok(p.netExpenseRatio) ? fmt(p.netExpenseRatio) + '%' : null) : '',
    fund ? kv('Kategori', esc(p.category || '')) : '', fund ? kv('Fon ailesi', esc(p.fundFamily || '')) : '',
  ].join('');
  const tg = [['Düşük', p.targetLowPrice, 'var(--mute)'], ['Ort. hedef', p.targetMeanPrice, 'var(--acc)'], ['Yüksek', p.targetHighPrice, 'var(--mute)'], ['Fiyat', price, 'var(--strong)', 'cur']];
  const tv = tg.map(x => x[1]).filter(ok);
  const anr = ok(p.recommendationMean) ? `<div class="kv">${kv('Konsensüs', `<span class="${p.recommendationMean <= 2.5 ? 'up' : p.recommendationMean >= 3.5 ? 'down' : ''}">${esc(RATING_TR[p.recommendationKey] || p.recommendationKey || '')}</span>`)}${kv('Ortalama puan (1=Güçlü al)', fmt(p.recommendationMean))}${kv('Analist sayısı', fmt(p.numberOfAnalystOpinions, 0))}${kv('Potansiyel (ort. hedef)', ok(p.targetMeanPrice) && price ? `<span class="${cls(p.targetMeanPrice - price)}">${fmtPct((p.targetMeanPrice / price - 1) * 100)}</span>` : null)}</div>
    ${tv.length > 1 ? rangeBar(tg, Math.min(...tv) * 0.97, Math.max(...tv) * 1.03) : ''}` : '<div class="note">Analist kapsamı yok.</div>';
  const dates = [kv('Sonraki bilanço', esc(ed || '–')), kv('Temettü hak kesimi', cal['Ex-Dividend Date'] ? dISO(cal['Ex-Dividend Date']) : (p.exDividendDate ? dISO(p.exDividendDate) : null)),
    kv('Temettü ödeme', cal['Dividend Date'] ? dISO(cal['Dividend Date']) : null), kv('Son mali yıl sonu', p.lastFiscalYearEnd ? dISO(p.lastFiscalYearEnd) : null),
    kv('Son çeyrek', p.mostRecentQuarter ? dISO(p.mostRecentQuarter) : null)].join('');
  const eps = (p.eps_estimates || []).length ? recTable(p.eps_estimates, [['period', 'Dönem', v => esc(PERIOD_TR[v] || v)], ['avg', 'Ort.'], ['low', 'Düşük'], ['high', 'Yüksek'], ['yearAgoEps', 'Geçen yıl'], ['numberOfAnalysts', 'Analist', v => fmt(v, 0)], ['growth', 'Büyüme', v => pc(v), v => cls(v)]]) : '<div class="note">Tahmin yok.</div>';
  const meta = [kv('Sektör', esc(p.sector || '')), kv('Alt sektör', esc(p.industry || '')), kv('Ülke', esc([p.city, p.country].filter(Boolean).join(', '))),
    kv('Çalışan', ok(p.fullTimeEmployees) ? fmt(p.fullTimeEmployees, 0) : null),
    kv('Web', p.website ? `<a href="${esc(safeUrl(p.website))}" target="_blank" rel="noopener">${esc(p.website.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : null),
    kv('SEC CIK', p.cik ? String(p.cik) : null)].join('');
  const officers = (p.officers || []).length ? `<p class="offc">${p.officers.map(o => `<b>${esc(o.name)}</b> · ${esc(o.title || '')}`).join(' &nbsp;|&nbsp; ')}</p>` : '';
  const fns = fund ? ['G', 'N', 'HMS'] : ['G', 'FA', 'ANR', 'EE', 'CF', 'N', 'HMS'];
  w.html(`<div class="des-h"><div style="flex:1 1 260px"><h2>${esc(name)}</h2><div class="sub">${esc(t)} · ${esc(p.fullExchangeName || p.exchange || '')} · ${esc(p.currency || '')}${p.sector ? ' · ' + esc(p.sector) : ''}</div></div>
      <div><div class="px">–</div></div><div><div class="pxc">–</div><div class="note pst">–</div></div><div class="note pext"></div></div>
    <div class="links">${fns.map(f => `<button class="btn" data-f="${f}">${f} · ${esc(FUNCS[f].short || FUNCS[f].title)}</button>`).join('')}</div>
    <div class="des-g">
      <div class="box"><h3>Değerleme ve temel veriler</h3><div class="kv">${stats || '<span class="note">Veri yok</span>'}</div></div>
      <div class="box" style="padding:0;min-height:300px;display:flex"><div class="dchart" style="flex:1;position:relative"></div></div>
      <div class="box"><h3>Analist görüşü</h3>${anr}</div>
      <div class="box"><h3>Önemli tarihler</h3><div class="kv">${dates}</div><h3 style="margin-top:14px">HBK tahminleri</h3><div class="tw">${eps}</div></div>
      <div class="box" style="grid-column:1/-1"><h3>Şirket hakkında</h3><div class="desc">${esc(p.longBusinessSummary || 'Açıklama yok.')}</div>
        ${(p.longBusinessSummary || '').length > 420 ? '<button class="btn dmore" style="margin-top:6px">Devamını göster</button>' : ''}<div class="kv" style="margin-top:10px">${meta}</div>${officers}</div>
    </div>`);
  $('.links', w.body).onclick = e => { const b = e.target.closest('button'); if (b) Cmd.exec(b.dataset.f === 'HMS' ? `HMS ${t}` : `${t} ${b.dataset.f}`); };
  const dm = $('.dmore', w.body);
  if (dm) dm.onclick = () => { const d = $('.desc', w.body); d.classList.toggle('open'); dm.textContent = d.classList.contains('open') ? 'Daralt' : 'Devamını göster'; };
  const px = $('.px', w.body), pxc = $('.pxc', w.body), pst = $('.pst', w.body), pext = $('.pext', w.body);
  let prev;
  w.sub([t], last => {
    const q = last[t]; if (!q || q.error) return;
    px.textContent = fmtP(q.price); flashEl(px, q.price, prev); prev = q.price;
    pxc.innerHTML = `<span class="${cls(q.change)}">${fmtChg(q.change)} (${fmtPct(q.pct)})</span>`;
    pst.textContent = `${STATE_TR[q.state] || q.state || ''} · ${tHMS(q.time)}${q.delay ? ` · ${q.delay} dk gecikmeli` : ''}`;
    pext.innerHTML = ok(q.ext) ? `Seans dışı <b>${fmtP(q.ext)}</b> <span class="${cls(q.extPct)}">${fmtPct(q.extPct)}</span>` : '';
  });
  priceChart(w, $('.dchart', w.body), t, {range: '1D', mini: true});
}

async function initG(w) {
  const t = w.args.ticker;
  w.title(t, 'Fiyat grafiği');
  w.html('<div class="gh" style="height:100%"></div>');
  w.sub([t], last => { const q = last[t]; if (q && q.name) w.title(t, q.name + ' · fiyat grafiği'); }, 'w' + w.id + '_name');
  await priceChart(w, $('.gh', w.body), t, {range: w.args.range || '1Y', onRange: r => { w.args.range = r; saveState(); }});
}

function initQM(w) {
  let list = w.args.list && S.watchlists[w.args.list] ? w.args.list : Object.keys(S.watchlists)[0];
  if (!list) { S.watchlists.ANA = []; list = 'ANA'; }
  w.args.list = list;
  let sortK = null, sortDir = -1, mode = 'add', confirmDel = false;
  const prev = {};
  const COLS = [['symbol', 'Sembol', 'l'], ['name', 'Ad', 'l'], ['price', 'Son'], ['change', 'Değ'], ['pct', 'Değ %'], ['bid', 'Alış'], ['ask', 'Satış'],
    ['volume', 'Hacim'], ['ext', 'Seans dışı'], ['time', 'Saat'], ['age', 'Yaş / gecikme'], ['x', '']];
  w.title(list, 'Kotasyon monitörü');
  w.html(`<div class="fill-col"><div class="bar"><div class="seg qtabs"></div><button class="btn qnew">+ Liste</button><span class="sp"></span>
    <input class="inp qadd" style="min-width:210px"><button class="btn qgo">Ekle</button><button class="btn qdel">Listeyi sil</button></div>
    <div class="tw grow"><table class="t"><thead><tr>${COLS.map(c => `<th class="s ${c[2] || ''}" data-k="${c[0]}">${c[1]}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
    <div class="note qfoot" style="padding:6px 9px;border-top:1px solid var(--line)"></div></div>`);
  const tabs = $('.qtabs', w.body), tb = $('tbody', w.body), inp = $('.qadd', w.body), foot = $('.qfoot', w.body);
  const subId = 'w' + w.id + '_qm';
  const syms = () => S.watchlists[list] || [];
  function drawTabs() {
    tabs.innerHTML = Object.keys(S.watchlists).map(n => `<button data-v="${esc(n)}" class="${n === list ? 'on' : ''}">${esc(n)} <span style="opacity:.6">${S.watchlists[n].length}</span></button>`).join('');
    inp.placeholder = mode === 'add' ? 'Sembol ekle: AAPL, THYAO.IS, EURUSD=X …' : 'Yeni liste adı, Enter';
    w.title(list, 'Kotasyon monitörü');
  }
  function draw(last = Hub.last) {
    let rows = syms().map(s => last[s] || {symbol: s});
    if (sortK) {
      rows = rows.slice().sort((a, b) => {
        const va = sortK === 'age' ? -(a.time || 0) : a[sortK], vb = sortK === 'age' ? -(b.time || 0) : b[sortK];
        if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * sortDir;
        return ((ok(va) ? va : -Infinity) - (ok(vb) ? vb : -Infinity)) * sortDir;
      });
    }
    tb.innerHTML = rows.map(q => {
      const s = q.symbol, f = flashCls(q.price, prev[s]);
      prev[s] = q.price;
      return `<tr class="r ${s === S.active ? 'sel' : ''}" data-s="${esc(s)}"><td class="l sym"><span class="dot ${esc(q.state || '')}"></span> ${esc(s)}</td>
        <td class="l nm">${q.error ? `<span class="down">${esc(q.error)}</span>` : esc(q.name || '')}</td>
        <td class="${f}">${fmtP(q.price)}</td><td class="${cls(q.change)}">${fmtChg(q.change)}</td><td class="${cls(q.pct)}">${fmtPct(q.pct)}</td>
        <td>${fmtP(q.bid)}</td><td>${fmtP(q.ask)}</td><td>${big(q.volume)}</td>
        <td>${ok(q.ext) ? `${fmtP(q.ext)} <span class="${cls(q.extPct)}">${fmtPct(q.extPct)}</span>` : ''}</td>
        <td>${tHMS(q.time)}</td><td class="flat">${age(q.time)}${q.delay ? ` · ${q.delay} dk` : ''}</td><td class="x" title="Listeden çıkar">✕</td></tr>`;
    }).join('') || '<tr><td class="l msg" colspan="12">Liste boş. Yukarıdan sembol ekleyin; virgül, boşluk ya da satır ile çoklu ekleme yapılır.</td></tr>';
    foot.textContent = `${syms().length} sembol · fiyatlar ${S.cfg.refresh} sn'de bir yenilenir · tıkla: aktif yap · çift tıkla: DES · başlığa tıkla: sırala`;
  }
  const resub = () => { Hub.sub(subId, syms(), draw); if (!w.subs.includes(subId)) w.subs.push(subId); };
  function add() {
    const v = inp.value.trim(); if (!v) return;
    if (mode === 'new') {
      const n = v.toUpperCase().replace(/[^A-Z0-9ÇĞİÖŞÜ_\-]/g, '').slice(0, 16);
      if (!n) return;
      if (!S.watchlists[n]) S.watchlists[n] = [];
      list = n; w.args.list = n; mode = 'add';
    } else {
      const add_ = v.toUpperCase().split(/[\s,;]+/).filter(x => /^[A-Z0-9.\-^=]{1,20}$/.test(x));
      const cur = syms();
      add_.forEach(x => { if (!cur.includes(x) && cur.length < 400) cur.push(x); });
      S.watchlists[list] = cur;
    }
    inp.value = ''; drawTabs(); draw(); resub(); saveState();
  }
  $('.qgo', w.body).onclick = add;
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { mode = 'add'; inp.value = ''; drawTabs(); } });
  inp.addEventListener('paste', () => setTimeout(() => { if (mode === 'add' && /[\n,;]/.test(inp.value)) add(); }, 0));
  $('.qnew', w.body).onclick = () => { mode = 'new'; drawTabs(); inp.focus(); };
  $('.qdel', w.body).onclick = e => {
    const b = e.currentTarget;
    if (!confirmDel) { confirmDel = true; b.textContent = `“${list}” silinsin mi?`; b.style.borderColor = 'var(--down)'; setTimeout(() => { confirmDel = false; b.textContent = 'Listeyi sil'; b.style.borderColor = ''; }, 3500); return; }
    confirmDel = false; delete S.watchlists[list];
    if (!Object.keys(S.watchlists).length) S.watchlists.ANA = [];
    list = Object.keys(S.watchlists)[0]; w.args.list = list;
    b.textContent = 'Listeyi sil'; b.style.borderColor = '';
    drawTabs(); draw(); resub(); saveState();
  };
  tabs.onclick = e => { const b = e.target.closest('button'); if (!b) return; list = b.dataset.v; w.args.list = list; mode = 'add'; drawTabs(); draw(); resub(); saveState(); };
  $('thead', w.body).onclick = e => {
    const th = e.target.closest('th'); if (!th || th.dataset.k === 'x') return;
    if (sortK === th.dataset.k) sortDir = -sortDir; else { sortK = th.dataset.k; sortDir = ['symbol', 'name'].includes(sortK) ? 1 : -1; }
    draw();
  };
  tb.onclick = e => {
    const tr = e.target.closest('tr[data-s]'); if (!tr) return;
    const s = tr.dataset.s;
    if (e.target.closest('td.x')) { S.watchlists[list] = syms().filter(x => x !== s); drawTabs(); draw(); resub(); saveState(); return; }
    WM.setActive(s); $$('tr.sel', tb).forEach(x => x.classList.remove('sel')); tr.classList.add('sel');
  };
  tb.ondblclick = e => { const tr = e.target.closest('tr[data-s]'); if (tr && !e.target.closest('td.x')) Cmd.exec(tr.dataset.s + ' DES'); };
  drawTabs(); draw(); resub();
  w.every(1, () => { /* yaş sütununu canlı tut */ $$('tr[data-s]', tb).forEach(tr => { const q = Hub.last[tr.dataset.s]; if (q && q.time) tr.children[10].textContent = age(q.time) + (q.delay ? ` · ${q.delay} dk` : ''); }); });
}

async function initBoard(w, name) {
  const b = await api('board', {name});
  w.title('', b.title);
  let rank = w.args.rank !== false;
  const names = Object.fromEntries(b.groups.flatMap(g => g.symbols));
  const syms = Object.keys(names), prev = {};
  w.html(`<div class="fill-col"><div class="bar">${seg('brk', [['1', 'Sırala: Değ %'], ['0', 'Liste sırası']], rank ? '1' : '0')}<span class="sp"></span><span class="note">YB %: geçen yılın son kapanışına göre · çift tıkla: grafik</span></div>
    <div class="tw grow"><table class="t"><thead><tr><th class="l">Ad</th><th>Son</th><th>Değ</th><th>Değ %</th><th></th><th>YB %</th><th>Saat</th></tr></thead><tbody></tbody></table></div></div>`);
  const tb = $('tbody', w.body);
  function draw(last = Hub.last) {
    tb.innerHTML = b.groups.map(g => {
      let rows = g.symbols.map(([s]) => last[s] || {symbol: s});
      if (rank) rows = rows.slice().sort((x, y) => (ok(y.pct) ? y.pct : -1e9) - (ok(x.pct) ? x.pct : -1e9));
      return `<tr class="grp"><td colspan="7">${esc(g.name)}</td></tr>` + rows.map(q => {
        const s = q.symbol, base = b.ytd_base[s], ytd = ok(base) && ok(q.price) ? (q.price / base - 1) * 100 : null;
        const f = flashCls(q.price, prev[s]); prev[s] = q.price;
        return `<tr class="r ${s === S.active ? 'sel' : ''}" data-s="${esc(s)}"><td class="l"><span class="dot ${esc(q.state || '')}"></span> <span class="strong">${esc(names[s])}</span> <span class="note">${esc(s)}</span></td>
          <td class="${f}">${fmtP(q.price)}</td><td class="${cls(q.change)}">${fmtChg(q.change)}</td><td class="${cls(q.pct)}">${fmtPct(q.pct)}</td><td>${pbar(q.pct)}</td>
          <td class="${cls(ytd)}">${fmtPct(ytd, 1)}</td><td class="flat">${tHM(q.time)}</td></tr>`;
      }).join('');
    }).join('');
  }
  $('.brk', w.body).onclick = e => { const x = e.target.closest('button'); if (!x) return; rank = x.dataset.v === '1'; w.args.rank = rank; segOn($('.brk', w.body), x.dataset.v); draw(); saveState(); };
  tb.onclick = e => { const tr = e.target.closest('tr[data-s]'); if (tr) { WM.setActive(tr.dataset.s); $$('tr.sel', tb).forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); } };
  tb.ondblclick = e => { const tr = e.target.closest('tr[data-s]'); if (tr) Cmd.exec(tr.dataset.s + ' G'); };
  draw();
  w.sub(syms, draw);
}

function initFXC(w) {
  const cur = S.cfg.fx, syms = cur.filter(c => c !== 'USD').map(c => c + '=X');
  const fmtFx = v => fmt(v, v >= 100 ? 2 : v >= 1 ? 4 : 5);
  w.title('', 'Döviz çaprazları');
  w.html(`<div class="bar"><span class="note">Hücre: 1 birim satır dövizinin sütun dövizi cinsinden değeri · renk: günlük değişim</span></div>
    <div class="tw"><table class="t fx"><thead><tr><th class="l"></th>${cur.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody class="m"></tbody></table></div>
    <div class="tw" style="margin-top:4px"><table class="t"><thead><tr><th class="l">Parite</th><th>Son</th><th>Değ %</th><th></th><th>Saat</th></tr></thead><tbody class="p"></tbody></table></div>`);
  const tm = $('tbody.m', w.body), tp = $('tbody.p', w.body);
  w.sub(syms, last => {
    const per = {USD: {p: 1, pv: 1}};
    cur.forEach(c => { if (c === 'USD') return; const q = last[c + '=X']; if (q && ok(q.price)) per[c] = {p: q.price, pv: ok(q.prev) ? q.prev : q.price, t: q.time}; });
    tm.innerHTML = cur.map(b => `<tr><td class="l sym">${b}</td>${cur.map(qc => {
      if (b === qc) return '<td class="d">—</td>';
      if (!per[b] || !per[qc]) return '<td>–</td>';
      const v = per[qc].p / per[b].p, pv = per[qc].pv / per[b].pv, ch = (v / pv - 1) * 100;
      return `<td class="c ${cls(ch)}" title="${b}/${qc} ${fmtPct(ch)}">${fmtFx(v)}</td>`;
    }).join('')}</tr>`).join('');
    const pairs = [];
    cur.forEach(c => { if (c !== 'USD' && per[c]) pairs.push([`USD/${c}`, per[c].p, (per[c].p / per[c].pv - 1) * 100, per[c].t]); });
    if (per.EUR && per.TRY) pairs.push(['EUR/TRY', per.TRY.p / per.EUR.p, ((per.TRY.p / per.EUR.p) / (per.TRY.pv / per.EUR.pv) - 1) * 100, per.TRY.t]);
    tp.innerHTML = pairs.map(([n, v, ch, t]) => `<tr><td class="l sym">${n}</td><td>${fmtFx(v)}</td><td class="${cls(ch)}">${fmtPct(ch)}</td><td>${pbar(ch, 1.5)}</td><td class="flat">${tHM(t)}</td></tr>`).join('');
  });
}

async function initCRYPTO(w) {
  const syms = S.cfg.crypto, rows = {}, prev = {};
  w.title('', 'Kripto paralar');
  w.html(`<div class="fill-col"><div class="bar"><span class="note cmode">Bağlanıyor…</span><span class="sp"></span><span class="note">Binance kamu verisi · USDT · çift tıkla: grafik</span></div>
    <div class="tw grow"><table class="t"><thead><tr><th class="l">Varlık</th><th>Son ($)</th><th>24 sa %</th><th></th><th>24 sa yüksek</th><th>24 sa düşük</th><th>24 sa hacim ($)</th></tr></thead><tbody></tbody></table></div></div>`);
  const tb = $('tbody', w.body), mode = $('.cmode', w.body);
  let pending = false, ws = null, closed = false, retry = null;
  const draw = () => {
    tb.innerHTML = syms.filter(s => rows[s]).map(s => {
      const r = rows[s], f = flashCls(r.price, prev[s]); prev[s] = r.price;
      return `<tr class="r" data-s="${esc(s)}"><td class="l sym">${esc(s.replace(/USDT$/, ''))}</td><td class="${f}">${fmtP(r.price)}</td><td class="${cls(r.pct)}">${fmtPct(r.pct)}</td><td>${pbar(r.pct, 8)}</td><td>${fmtP(r.high)}</td><td>${fmtP(r.low)}</td><td>${big(r.volume)}</td></tr>`;
    }).join('');
  };
  const schedule = () => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; draw(); }); } };
  async function poll() {
    if (ws && ws.readyState === 1) return;
    try { const r = await api('crypto'); r.rows.forEach(x => { rows[x.symbol] = x; }); if (!ws || ws.readyState !== 1) mode.textContent = `${r.source} · ${S.cfg.refresh} sn yoklama`; schedule(); w.stamp(); } catch (e) { w.stamp(e.message); }
  }
  function connect() {
    if (closed || S.cfg.mock || !('WebSocket' in window)) return;
    try { ws = new WebSocket('wss://data-stream.binance.vision/stream?streams=' + syms.map(s => s.toLowerCase() + '@miniTicker').join('/')); } catch (e) { return; }
    ws.onopen = () => { mode.innerHTML = '<span class="up">●</span> Canlı · WebSocket'; };
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data).data; } catch (e) { return; }
      if (!m || !m.s) return;
      const o = +m.o, c = +m.c;
      rows[m.s] = Object.assign(rows[m.s] || {symbol: m.s}, {price: c, open: o, high: +m.h, low: +m.l, volume: +m.q, pct: o ? (c / o - 1) * 100 : null});
      schedule();
    };
    ws.onclose = () => { if (closed) return; mode.textContent = 'Canlı bağlantı koptu · yoklamaya geçildi, yeniden deneniyor'; retry = setTimeout(connect, 15000); };
  }
  w.onClean(() => { closed = true; clearTimeout(retry); if (ws) ws.close(); });
  tb.ondblclick = e => { const tr = e.target.closest('tr[data-s]'); if (tr) Cmd.exec(tr.dataset.s.replace(/USDT$/, '-USD') + ' G'); };
  await poll();
  connect();
  w.every(S.cfg.refresh, poll);
}

function niceTicks(lo, hi, n = 5) {
  const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
  const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
async function initGC(w) {
  const d = await api('curve');
  w.title('', 'ABD Hazine getiri eğrisi');
  const live = ['^IRX', '^FVX', '^TNX', '^TYX'], liveName = {'^IRX': '13 hf', '^FVX': '5 yıl', '^TNX': '10 yıl', '^TYX': '30 yıl'};
  const SER = [['now', 'Şimdi', 'var(--acc)', 2.2, ''], ['w1', '1 hafta önce', 'var(--sky)', 1.2, '4 3'], ['m1', '1 ay önce', 'var(--warn)', 1.2, '2 3'], ['y1', '1 yıl önce', 'var(--mute)', 1.2, '7 4']];
  const show = {now: true, w1: false, m1: true, y1: true};
  const by = Object.fromEntries(d.rows.map(r => [r.tenor, r]));
  const bp = (a, b) => ok(a) && ok(b) ? Math.round((a - b) * 100) : null;
  const bpS = v => ok(v) ? (v > 0 ? '+' : '') + v + ' bp' : '–';
  const spreads = [['2Y–10Y', '2Y', '10Y'], ['3A–10Y', '3M', '10Y'], ['5Y–30Y', '5Y', '30Y'], ['3A–2Y', '3M', '2Y']].map(([n, a, b]) => {
    const f = k => by[a] && by[b] && ok(by[a][k]) && ok(by[b][k]) ? (by[b][k] - by[a][k]) * 100 : null;
    return {n, now: f('now'), w1: f('w1'), m1: f('m1'), y1: f('y1')};
  });
  w.html(`<div class="bar"><span class="note">FRED H.15 günlük · son veri ${dISO(d.date)}</span><span class="sp"></span>${SER.map(s => `<button class="chip ${show[s[0]] ? 'on' : ''}" data-k="${s[0]}" style="${show[s[0]] ? `border-color:${s[2]};color:${s[2]}` : ''}">${s[1]}</button>`).join('')}</div>
    <div class="gc-fig"><svg></svg></div>
    <div class="bar gcl" style="position:static"></div>
    <div class="tw"><table class="t"><thead><tr><th class="l">Vade</th><th>Şimdi %</th><th>Δ 1 hf</th><th>Δ 1 ay</th><th>Δ 1 yıl</th><th>1 yıl önce %</th></tr></thead><tbody>
      ${d.rows.map(r => `<tr><td class="l sym">${esc(r.tenor)}</td><td>${fmt(r.now)}</td><td class="${cls(bp(r.now, r.w1))}">${bpS(bp(r.now, r.w1))}</td><td class="${cls(bp(r.now, r.m1))}">${bpS(bp(r.now, r.m1))}</td><td class="${cls(bp(r.now, r.y1))}">${bpS(bp(r.now, r.y1))}</td><td class="flat">${fmt(r.y1)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="tw"><table class="t"><thead><tr><th class="l">Eğim</th><th>Şimdi</th><th>1 hf önce</th><th>1 ay önce</th><th>1 yıl önce</th></tr></thead><tbody>
      ${spreads.map(s => `<tr class="r" data-id="${s.n === '2Y–10Y' ? 'T10Y2Y' : s.n === '3A–10Y' ? 'T10Y3M' : ''}"><td class="l sym">${s.n}</td>${['now', 'w1', 'm1', 'y1'].map(k => `<td class="${cls(s[k])}">${ok(s[k]) ? fmt(s[k], 0) + ' bp' : '–'}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`);
  const svg = $('svg', w.body);
  function draw() {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const pad = {l: 42, r: 12, t: 14, b: 24}, sers = SER.filter(s => show[s[0]]);
    const vals = d.rows.flatMap(r => sers.map(s => r[s[0]])).filter(ok);
    if (!vals.length) { svg.innerHTML = ''; return; }
    let lo = Math.min(...vals), hi = Math.max(...vals); const pv = (hi - lo) * 0.15 || 0.2; lo -= pv; hi += pv;
    const n = d.rows.length, x = i => pad.l + i * (W - pad.l - pad.r) / (n - 1), y = v => pad.t + (hi - v) / (hi - lo) * (H - pad.t - pad.b);
    const ticks = niceTicks(lo, hi, Math.max(3, Math.floor(H / 50)));
    let s = ticks.map(t => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" style="stroke:var(--row)"/><text x="${pad.l - 6}" y="${y(t) + 4}" style="fill:var(--mute);font:var(--f11) var(--mono)" text-anchor="end">${fmt(t, 2)}</text>`).join('');
    s += d.rows.map((r, i) => (W < 420 && i % 2) ? '' : `<text x="${x(i)}" y="${H - 6}" style="fill:var(--mute);font:var(--f11) var(--mono)" text-anchor="middle">${esc(r.tenor)}</text>`).join('');
    for (const [k, , c, sw, dash] of sers.slice().reverse()) {
      let path = '', pen = false;
      d.rows.forEach((r, i) => { if (ok(r[k])) { path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r[k]).toFixed(1)} `; pen = true; } else pen = false; });
      s += `<path d="${path}" fill="none" style="stroke:${c}" stroke-width="${sw}" stroke-dasharray="${dash}" stroke-linejoin="round"/>`;
      if (k === 'now') s += d.rows.map((r, i) => ok(r.now) ? `<circle cx="${x(i)}" cy="${y(r.now)}" r="3" style="fill:${c}"><title>${esc(r.tenor)}: ${fmt(r.now)}%</title></circle>` : '').join('');
    }
    svg.innerHTML = s;
  }
  const ro = new ResizeObserver(draw); ro.observe(svg); w.onClean(() => ro.disconnect());
  $('.bar', w.body).onclick = e => {
    const c = e.target.closest('.chip'); if (!c) return;
    const k = c.dataset.k; show[k] = !show[k]; c.classList.toggle('on', show[k]);
    const ser = SER.find(s => s[0] === k); c.style.borderColor = show[k] ? ser[2] : ''; c.style.color = show[k] ? ser[2] : ''; draw();
  };
  $$('tr[data-id]', w.body).forEach(tr => { if (tr.dataset.id) tr.onclick = () => Cmd.exec('ECO ' + tr.dataset.id); });
  const gcl = $('.gcl', w.body);
  w.sub(live, last => {
    gcl.innerHTML = '<span class="note">Gün içi (Yahoo):</span> ' + live.map(s => {
      const q = last[s]; if (!q || !ok(q.price)) return '';
      return `<span><span class="tag">${liveName[s]}</span><b>${fmt(q.price, 3)}%</b> <span class="${cls(q.change)}">${ok(q.change) ? (q.change > 0 ? '+' : '') + fmt(q.change * 100, 1) + ' bp' : ''}</span></span>`;
    }).join(' &nbsp; ');
  });
  draw();
  w.every(1800, () => w.reload());
}

async function initECO(w) {
  if (w.args.id) return initSeries(w);
  w.title('', 'Makro göstergeler · FRED');
  const conf = S.cfg.eco || [];
  const dec = (s, v) => Math.abs(v) >= 1000 ? 0 : s.unit === '%' || Math.abs(v) < 100 ? 2 : 1;
  w.html(`<div class="bar"><input class="inp eid" placeholder="FRED seri kodu, ör. CPIAUCSL"><button class="btn eopen">Grafiği aç</button><span class="sp"></span><span class="note estat"></span></div>
    <div class="tiles">${conf.map(s => `<div class="tile" data-id="${esc(s.id)}" title="${esc(s.id)}"><div class="tt">${esc(s.title)}</div><div class="loading" style="padding:8px 0">Yükleniyor</div></div>`).join('')}</div>`);
  const tiles = $('.tiles', w.body), estat = $('.estat', w.body);
  let done = 0, fails = 0, alive = true;
  w.onClean(() => { alive = false; });
  const paint = (el, s) => {
    el.dataset.ok = '1';
    el.innerHTML = `<div class="tt">${esc(s.title)}</div><div class="tv">${fmt(s.last, dec(s, s.last))}<small>${esc(s.unit)}</small></div>
      <div class="td"><span class="${cls(s.last - s.prev)}">${ok(s.prev) ? (s.last >= s.prev ? '▲ ' : '▼ ') + fmt(Math.abs(s.last - s.prev), dec(s, s.last)) : ''}</span><span>${dISO(s.date)}</span></div>${spark(s.spark)}`;
  };
  const fail = (el, s, msg) => {
    el.dataset.ok = '';
    el.innerHTML = `<div class="tt">${esc(s.title)}</div><div class="note down" style="white-space:normal;margin-top:4px">${esc(msg)}</div><div class="note" style="margin-top:4px">↻ yeniden denemek için tıklayın</div>`;
  };
  async function loadTile(s) {
    const el = tiles.querySelector(`[data-id="${CSS.escape(s.id)}"]`); if (!el) return;
    try { const r = await api('ecotile', {id: s.id}); if (alive) paint(el, r); }
    catch (e) { fails++; if (alive) fail(el, s, e.message); }
    done++;
    if (alive) estat.textContent = done < conf.length ? `${done}/${conf.length} seri yüklendi` : (fails ? `${fails} seri alınamadı · kaynak: FRED` : 'Kaynak: FRED (St. Louis Fed) · karta tıkla: grafik');
  }
  const queue = conf.slice();
  const worker = async () => { while (queue.length && alive) await loadTile(queue.shift()); };
  await Promise.race([Promise.all([worker(), worker(), worker()]), new Promise(r => setTimeout(r, 400))]);
  tiles.onclick = e => {
    const t = e.target.closest('.tile'); if (!t) return;
    const s = conf.find(x => x.id === t.dataset.id);
    if (t.dataset.ok === '1') Cmd.exec('ECO ' + t.dataset.id);
    else if (s) { t.innerHTML = `<div class="tt">${esc(s.title)}</div><div class="loading" style="padding:8px 0">Yeniden deneniyor</div>`; fails = Math.max(0, fails - 1); done--; loadTile(s); }
  };
  const go = () => { const v = $('.eid', w.body).value.trim(); if (v) Cmd.exec('ECO ' + v); };
  $('.eopen', w.body).onclick = go;
  $('.eid', w.body).addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  w.every(3600, () => w.reload());
}
async function initSeries(w) {
  const id = w.args.id, tr = w.args.tr || '';
  const d = await api('series', {id, transform: tr});
  w.title(id, d.title);
  const pts = d.points;
  if (!pts.length) throw new Error('Seri boş');
  const last = pts[pts.length - 1];
  w.html(`<div class="fill-col"><div class="bar">${seg('srng', [['1', '1Y'], ['2', '2Y'], ['5', '5Y'], ['10', '10Y'], ['20', '20Y'], ['0', 'Tümü']], w.args.yrs ?? '10')}
    ${seg('str', [['none', 'Seviye'], ['yoy', 'Yıllık %'], ['diff', 'Fark']], tr || d.transform || 'none')}<span class="sp"></span>
    <span class="note">Son <b class="strong">${fmt(last.v)}${esc(d.unit ? ' ' + d.unit : '')}</b> · ${dISO(last.d)} · <a href="https://fred.stlouisfed.org/series/${encodeURIComponent(id)}" target="_blank" rel="noopener">FRED ↗</a></span></div>
    <div class="grow"><div class="chart" style="position:absolute;inset:0"></div></div></div>`);
  const chart = mkChart($('.chart', w.body), {localization: {locale: 'tr-TR', priceFormatter: p => fmt(p)}, timeScale: {timeVisible: false}});
  w.onClean(() => dropChart(chart));
  const areaOpts = () => { const a = cssv('--acc'); return {lineColor: a, topColor: rgba(a, 0.25), bottomColor: rgba(a, 0), lineWidth: 2}; };
  const s = chart.addAreaSeries(areaOpts());
  chart._pz.retheme = () => s.applyOptions(areaOpts());
  s.setData(uniqAsc(pts.map(p => ({time: p.d, value: p.v}))));
  if (Math.min(...pts.map(p => p.v)) < 0) s.createPriceLine({price: 0, color: cssv('--dim'), lineStyle: 2, lineWidth: 1, axisLabelVisible: false});
  const setR = yrs => {
    if (+yrs === 0) { chart.timeScale().fitContent(); return; }
    const from = new Date(last.d); from.setFullYear(from.getFullYear() - +yrs);
    const f = from.toISOString().slice(0, 10);
    if (f <= pts[0].d) chart.timeScale().fitContent(); else chart.timeScale().setVisibleRange({from: f, to: last.d});
  };
  setTimeout(() => setR(w.args.yrs ?? '10'), 30);
  $('.srng', w.body).onclick = e => { const b = e.target.closest('button'); if (!b) return; w.args.yrs = b.dataset.v; segOn($('.srng', w.body), b.dataset.v); setR(b.dataset.v); saveState(); };
  $('.str', w.body).onclick = e => { const b = e.target.closest('button'); if (b) w.reload({tr: b.dataset.v}); };
}

async function initMOST(w) {
  const SCR = [['most_actives', 'En aktif'], ['day_gainers', 'Yükselenler'], ['day_losers', 'Düşenler'], ['most_shorted_stocks', 'En çok açığa satılan'], ['undervalued_large_caps', 'Ucuz büyük şirketler'], ['growth_technology_stocks', 'Büyüyen teknoloji']];
  let name = w.args.screen || 'most_actives';
  w.title('', 'En hareketliler · ABD');
  w.html(`<div class="fill-col"><div class="bar">${seg('msc', SCR, name)}<span class="sp"></span><span class="note">Yahoo taraması · 30 sn'de bir</span></div>
    <div class="tw grow"><table class="t"><thead><tr><th class="l">Sembol</th><th class="l">Ad</th><th>Son</th><th>Değ %</th><th></th><th>Hacim</th><th>Hacim / ort.</th><th>Piyasa değ.</th></tr></thead><tbody><tr><td class="l loading" colspan="8">Yükleniyor</td></tr></tbody></table></div></div>`);
  const tb = $('tbody', w.body);
  async function load() {
    w.busy(true);
    try {
      const d = await api('screen', {name});
      tb.innerHTML = d.quotes.map(q => `<tr class="r ${q.symbol === S.active ? 'sel' : ''}" data-s="${esc(q.symbol)}"><td class="l sym">${esc(q.symbol)}</td><td class="l nm">${esc(q.name)}</td><td>${fmtP(q.price)}</td><td class="${cls(q.pct)}">${fmtPct(q.pct)}</td><td>${pbar(q.pct, 10)}</td><td>${big(q.volume)}</td><td>${ok(q.volume) && q.avgVolume ? fmt(q.volume / q.avgVolume, 1) + '×' : '–'}</td><td>${big(q.mcap)}</td></tr>`).join('') || '<tr><td class="l msg" colspan="8">Sonuç yok</td></tr>';
      w.stamp();
    } catch (e) { tb.innerHTML = `<tr><td class="l msg err" colspan="8">${esc(e.message)}</td></tr>`; w.stamp(e.message); }
    finally { w.busy(false); }
  }
  $('.msc', w.body).onclick = e => { const b = e.target.closest('button'); if (!b) return; name = b.dataset.v; w.args.screen = name; segOn($('.msc', w.body), name); load(); saveState(); };
  tb.onclick = e => { const tr = e.target.closest('tr[data-s]'); if (tr) { WM.setActive(tr.dataset.s); $$('tr.sel', tb).forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); } };
  tb.ondblclick = e => { const tr = e.target.closest('tr[data-s]'); if (tr) Cmd.exec(tr.dataset.s + ' DES'); };
  await load();
  w.every(30, load);
}

function newsList(w, loader, opts = {}) {
  const seen = new Set(), off = new Set();
  let items = [], fresh = new Set(), first = true, q = '';
  const key = i => (i.url || '') + '|' + i.title;
  w.html(`<div class="bar"><input class="inp nq" placeholder="Başlıklarda ara…" style="min-width:150px"><span class="nchips" style="display:contents"></span><span class="sp"></span><span class="note ncount"></span></div><ul class="nl"><li class="loading">Yükleniyor</li></ul>`);
  const ul = $('.nl', w.body), chips = $('.nchips', w.body), count = $('.ncount', w.body);
  function draw() {
    const feeds = [...new Set(items.map(i => i.feed))];
    chips.innerHTML = feeds.map(f => `<button class="chip ${off.has(f) ? '' : 'on'}" data-f="${esc(f)}">${esc(f)}</button>`).join('');
    const list = items.filter(i => !off.has(i.feed) && (!q || (i.title + ' ' + (i.summary || '')).toLocaleLowerCase('tr').includes(q)));
    count.textContent = `${list.length} haber`;
    ul.innerHTML = list.map(i => `<li class="${fresh.has(key(i)) ? 'new' : ''}"><span class="tm">${tSmart(i.time)}</span><span class="hd">${i.doc
      ? `<a href="#" data-doc="${esc(i.doc)}" title="Terminal içinde aç">${esc(i.title)}</a>`
      : `<a href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener">${esc(i.title)}</a>`}</span>
      <span class="mt">${opts.showSym && i.symbol ? `<span class="tag">${esc(i.symbol)}</span>` : ''}${esc(i.source)}${i.summary ? ' · ' + esc(i.summary.slice(0, 160)) : ''}</span></li>`).join('')
      || '<li class="msg">Bu filtreyle haber yok.</li>';
  }
  async function load() {
    w.busy(true);
    try {
      const d = await loader();
      items = d.items || [];
      fresh = new Set(first ? [] : items.map(key).filter(k => !seen.has(k)));
      items.forEach(i => seen.add(key(i)));
      first = false; draw(); w.stamp();
    } catch (e) { if (first) { ul.innerHTML = `<li class="msg err">${esc(e.message)}</li>`; } w.stamp(e.message); }
    finally { w.busy(false); }
  }
  $('.nq', w.body).addEventListener('input', e => { q = e.target.value.trim().toLocaleLowerCase('tr'); draw(); });
  chips.onclick = e => { const c = e.target.closest('.chip'); if (!c) return; const f = c.dataset.f; if (off.has(f)) off.delete(f); else off.add(f); draw(); };
  ul.onclick = e => { const a = e.target.closest('a[data-doc]'); if (a) { e.preventDefault(); WM.open('DOC', {url: a.dataset.doc, title: a.textContent}); } };
  w.every(opts.refresh || 60, load);
  return load();
}
function initN(w) {
  const t = w.args.ticker;
  if (t) { w.title(t, 'Şirket haberleri ve bildirimler'); return newsList(w, () => api('news', {symbol: t}), {refresh: 90}); }
  w.title('', 'Piyasa haber akışı');
  return newsList(w, () => api('news'), {refresh: 60});
}
function initPN(w) {
  const list = w.args.list && S.watchlists[w.args.list] ? w.args.list : Object.keys(S.watchlists)[0];
  w.title(list, 'Liste haberleri');
  return newsList(w, () => api('news', {symbols: (S.watchlists[list] || []).join(',')}), {refresh: 150, showSym: true});
}

const FORM_TR = {'10-K': 'Yıllık rapor', '10-K/A': 'Yıllık rapor (düzeltme)', '10-Q': 'Çeyrek raporu', '8-K': 'Önemli olay bildirimi', '8-K/A': 'Önemli olay (düzeltme)',
  '4': 'İçeriden işlem bildirimi', '3': 'İlk sahiplik beyanı', '5': 'Yıllık sahiplik beyanı', '144': 'Kısıtlı hisse satış niyeti', 'DEF 14A': 'Genel kurul vekâletnamesi',
  'DEFA14A': 'Ek vekâlet materyali', 'S-1': 'Halka arz kayıt beyanı', 'S-3': 'Raf kayıt beyanı', 'S-8': 'Çalışan hisse planı kaydı', 'SC 13G': '%5+ pasif pay sahipliği',
  'SC 13G/A': '%5+ pasif pay (güncelleme)', 'SC 13D': '%5+ aktif pay sahipliği', 'SC 13D/A': '%5+ aktif pay (güncelleme)', '6-K': 'Yabancı ihraççı ara rapor',
  '20-F': 'Yabancı ihraççı yıllık rapor', '11-K': 'Çalışan planı yıllık raporu', 'SD': 'Çatışma mineralleri raporu', 'ARS': 'Pay sahiplerine yıllık rapor',
  'CORRESP': 'SEC yazışması', 'UPLOAD': 'SEC yazışması', '424B2': 'İzahname eki', '424B5': 'İzahname eki', 'FWP': 'Serbest yazılı izahname', 'EFFECT': 'Kayıt etkinliği',
  '25-NSE': 'Kotasyondan çıkış', 'PX14A6G': 'Pay sahibi önerisi', 'NO ACT': 'SEC görüş yazısı', '13F-HR': 'Kurumsal portföy bildirimi'};
const ITEM8K = {'1.01': 'Önemli sözleşme', '1.02': 'Sözleşme feshi', '1.05': 'Siber güvenlik olayı', '2.01': 'Varlık alım/satımı', '2.02': 'Faaliyet sonuçları',
  '2.03': 'Yeni borçlanma', '2.05': 'Yeniden yapılanma', '2.06': 'Değer düşüklüğü', '3.01': 'Kotasyon bildirimi', '3.02': 'Kayıtsız hisse satışı', '4.01': 'Denetçi değişikliği',
  '4.02': 'Mali tablo düzeltmesi', '5.02': 'Yönetici/YK değişikliği', '5.03': 'Esas sözleşme değişikliği', '5.07': 'Genel kurul oylaması', '7.01': 'Reg FD açıklaması',
  '8.01': 'Diğer olaylar', '9.01': 'Finansal tablolar ve ekler'};
const viewerHTML = (url, label, index) => `<div class="vb"><b class="strong">${esc(label)}</b><span class="sp"></span>${index ? `<a href="${esc(safeUrl(index))}" target="_blank" rel="noopener">EDGAR dizini ↗</a>` : ''}<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">Orijinal ↗</a><button class="btn vpop">Ayrı pencere</button></div>
  <iframe sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" src="/api/secdoc?url=${encodeURIComponent(url)}"></iframe>`;

async function initCF(w) {
  const t = w.args.ticker;
  w.title(t, 'SEC dosyalamaları');
  const d = await api('filings', {symbol: t});
  if (!d.supported) {
    w.html(`<div class="msg">${esc(t)} için SEC EDGAR kaydı bulunamadı. EDGAR yalnızca ABD'de SEC'e raporlayan şirketleri kapsar.${/\.IS$/.test(t) ? ' BIST şirketlerinin bildirimleri için <a href="https://www.kap.org.tr/tr/" target="_blank" rel="noopener">KAP</a>\'a bakabilirsiniz.' : ''}</div>`);
    return;
  }
  w.title(t, d.name + ' · SEC dosyalamaları');
  const G = [['Tümü', null], ['10-K', f => /^(10-K|20-F|40-F)/.test(f)], ['10-Q', f => /^(10-Q|6-K)/.test(f)], ['8-K', f => /^8-K/.test(f)], ['Vekâlet', f => /^(DEF|DEFA|PRE |PX14)/.test(f)],
    ['Arz', f => /^(S-|F-|424B|FWP)/.test(f)], ['Form 4', f => /^[345](\/A)?$|^144/.test(f)], ['13D/G', f => /13D|13G/.test(f)]];
  let g = 0, q = '';
  w.html(`<div class="split"><div class="cfl fill-col"><div class="bar">${G.map((x, i) => `<button class="chip ${i === g ? 'on' : ''}" data-g="${i}">${x[0]}</button>`).join('')}<input class="inp cfq" placeholder="Ara…" style="min-width:80px;flex:1"></div>
    <div class="tw grow"><table class="t"><thead><tr><th class="l">Tarih</th><th class="l">Form</th><th class="l">Açıklama</th><th>Dönem</th></tr></thead><tbody></tbody></table></div></div>
    <div class="viewer"><div class="empty-v">Bir dosyalamayı seçin; belge burada açılır.</div></div></div>`);
  const tb = $('tbody', w.body), viewer = $('.viewer', w.body), split = $('.split', w.body);
  const descOf = x => x.items && /^8-K/.test(x.form) ? x.items.split(',').map(c => ITEM8K[c.trim()] || c.trim()).join(', ') : (FORM_TR[x.form] || x.desc || '');
  function draw() {
    const f = G[g][1];
    const list = d.filings.filter(x => (!f || f(x.form)) && (!q || (x.form + ' ' + descOf(x) + ' ' + x.desc).toLowerCase().includes(q))).slice(0, 500);
    tb.innerHTML = list.map(x => `<tr class="r" data-u="${esc(x.url)}" data-i="${esc(x.index)}" data-f="${esc(x.form)}" data-d="${esc(x.filed)}"><td class="l">${dISO(x.filed)}</td><td class="l sym">${esc(x.form)}</td><td class="l nm" title="${esc(x.desc)}">${esc(descOf(x))}</td><td class="flat">${x.report ? dISO(x.report) : ''}</td></tr>`).join('')
      || '<tr><td class="l msg" colspan="4">Bu filtrede dosyalama yok.</td></tr>';
  }
  $('.bar', w.body).onclick = e => { const c = e.target.closest('.chip'); if (!c) return; g = +c.dataset.g; $$('.chip', w.body).forEach(x => x.classList.toggle('on', x === c)); draw(); };
  $('.cfq', w.body).addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
  tb.onclick = e => {
    const tr = e.target.closest('tr[data-u]'); if (!tr) return;
    $$('tr.sel', tb).forEach(x => x.classList.remove('sel')); tr.classList.add('sel');
    const label = `${tr.dataset.f} · ${dISO(tr.dataset.d)}`;
    viewer.innerHTML = viewerHTML(tr.dataset.u, label, tr.dataset.i);
    $('.vpop', viewer).onclick = () => WM.open('DOC', {url: tr.dataset.u, title: `${t} ${label}`, index: tr.dataset.i});
  };
  const ro = new ResizeObserver(() => split.classList.toggle('stack', w.body.clientWidth < 760));
  ro.observe(w.body); w.onClean(() => ro.disconnect());
  draw();
}
function initDOC(w) {
  w.title('', w.args.title || 'SEC belgesi');
  w.html(`<div class="viewer" style="height:100%;border:0">${viewerHTML(w.args.url, w.args.title || 'Belge', w.args.index)}</div>`);
  const b = $('.vpop', w.body); if (b) b.remove();
}

const FA_TR = {'Total Revenue': 'Toplam gelir', 'Operating Revenue': 'Faaliyet geliri', 'Cost Of Revenue': 'Satışların maliyeti', 'Gross Profit': 'Brüt kâr',
  'Operating Expense': 'Faaliyet giderleri', 'Research And Development': 'Ar-Ge giderleri', 'Selling General And Administration': 'Satış, genel ve idari giderler',
  'Operating Income': 'Faaliyet kârı', 'EBITDA': 'FAVÖK', 'EBIT': 'FVÖK', 'Normalized EBITDA': 'Düzeltilmiş FAVÖK', 'Interest Expense': 'Faiz gideri', 'Interest Income': 'Faiz geliri',
  'Pretax Income': 'Vergi öncesi kâr', 'Tax Provision': 'Vergi gideri', 'Net Income': 'Net kâr', 'Net Income Common Stockholders': 'Adi pay sahiplerine net kâr',
  'Basic EPS': 'HBK (temel)', 'Diluted EPS': 'HBK (seyreltilmiş)', 'Basic Average Shares': 'Ort. hisse (temel)', 'Diluted Average Shares': 'Ort. hisse (seyreltilmiş)',
  'Total Assets': 'Toplam varlıklar', 'Current Assets': 'Dönen varlıklar', 'Cash And Cash Equivalents': 'Nakit ve benzerleri',
  'Cash Cash Equivalents And Short Term Investments': 'Nakit ve kısa vadeli yatırımlar', 'Receivables': 'Alacaklar', 'Inventory': 'Stoklar', 'Net PPE': 'Maddi duran varlıklar (net)',
  'Goodwill And Other Intangible Assets': 'Şerefiye ve maddi olmayan varlıklar', 'Total Non Current Assets': 'Duran varlıklar',
  'Total Liabilities Net Minority Interest': 'Toplam yükümlülükler', 'Current Liabilities': 'Kısa vadeli yükümlülükler', 'Total Debt': 'Toplam borç',
  'Long Term Debt': 'Uzun vadeli borç', 'Current Debt': 'Kısa vadeli borç', 'Net Debt': 'Net borç', 'Stockholders Equity': 'Özkaynaklar',
  'Total Equity Gross Minority Interest': 'Toplam özkaynak (azınlık dahil)', 'Working Capital': 'İşletme sermayesi', 'Ordinary Shares Number': 'Hisse adedi',
  'Retained Earnings': 'Geçmiş yıl kârları', 'Accounts Payable': 'Ticari borçlar', 'Operating Cash Flow': 'İşletme faaliyetleri nakit akışı',
  'Capital Expenditure': 'Yatırım harcamaları', 'Free Cash Flow': 'Serbest nakit akışı', 'Investing Cash Flow': 'Yatırım faaliyetleri nakit akışı',
  'Financing Cash Flow': 'Finansman faaliyetleri nakit akışı', 'Cash Dividends Paid': 'Ödenen temettü', 'Repurchase Of Capital Stock': 'Hisse geri alımı',
  'Issuance Of Debt': 'Borç ihracı', 'Repayment Of Debt': 'Borç geri ödemesi', 'Depreciation And Amortization': 'Amortisman ve itfa', 'Stock Based Compensation': 'Hisse bazlı ödemeler',
  'Changes In Cash': 'Nakitteki değişim', 'End Cash Position': 'Dönem sonu nakit', 'Beginning Cash Position': 'Dönem başı nakit', 'Change In Working Capital': 'İşletme sermayesi değişimi'};
const finVal = (item, v) => {
  if (!ok(v)) return '–';
  if (/EPS|Per Share/i.test(item)) return fmt(v, 2);
  if (/Rate/i.test(item) && Math.abs(v) < 2) return fmt(v * 100, 1) + '%';
  const m = v / 1e6;
  return fmt(m, Math.abs(m) < 100 ? 1 : 0);
};
async function initFA(w) {
  const t = w.args.ticker;
  let freq = w.args.freq || 'yearly', tab = w.args.tab || 'income', all = !!w.args.all, data = null;
  w.title(t, 'Finansal tablolar');
  w.html(`<div class="fill-col"><div class="bar">${seg('fat', [['income', 'Gelir tablosu'], ['balance', 'Bilanço'], ['cash', 'Nakit akışı']], tab)}${seg('faf', [['yearly', 'Yıllık'], ['quarterly', 'Çeyreklik']], freq)}${seg('faa', [['0', 'Özet'], ['1', 'Tüm kalemler']], all ? '1' : '0')}<span class="sp"></span><span class="note faunit"></span></div><div class="fab tw grow"><div class="loading">Yükleniyor</div></div></div>`);
  const body = $('.fab', w.body), unit = $('.faunit', w.body);
  function draw() {
    const st = data.statements[tab];
    if (!st || !st.rows.length) { body.innerHTML = '<div class="msg">Bu tablo için veri yok.</div>'; return; }
    let rows = all ? st.rows : st.rows.filter(r => r.key);
    if (!rows.length) rows = st.rows;
    const P = st.periods;
    unit.textContent = `Milyon ${data.currency || ''} · hisse başı kalemler birim cinsinden · kaynak: Yahoo${Object.keys(data.links).length ? ' · dönem başlığındaki bağlantı ilgili SEC dosyasını açar' : ''}`;
    const head = P.map(p => {
      const l = data.links[p];
      return `<th title="${dISO(p)}">${p.slice(5, 7)}/${p.slice(0, 4)}${l ? `<br><a href="#" data-doc="${esc(l.url)}" data-form="${esc(l.form)}" data-p="${esc(p)}">${esc(l.form)} ↗</a>` : ''}</th>`;
    }).join('');
    body.innerHTML = `<table class="t"><thead><tr><th class="l">Kalem</th>${head}<th>Değ. %</th><th>Eğilim</th></tr></thead><tbody>${rows.map(r => {
      const v = r.values, a = v[v.length - 1], b = v[v.length - 2];
      const ch = ok(a) && ok(b) && b !== 0 ? (a / Math.abs(b) - Math.sign(b)) * 100 : null;
      return `<tr class="${r.key ? 'key' : ''}"><td class="l" title="${esc(r.item)}">${esc(FA_TR[r.item] || r.item)}</td>${v.map(x => `<td class="${ok(x) && x < 0 ? 'down' : ''}">${finVal(r.item, x)}</td>`).join('')}<td class="${cls(ch)}">${ok(ch) && Math.abs(ch) < 1000 ? fmtPct(ch, 1) : '–'}</td><td>${miniBars(v)}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
  async function load() {
    w.busy(true);
    try { data = await api('financials', {symbol: t, freq}); draw(); w.stamp(); }
    catch (e) { body.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; w.stamp(e.message); }
    finally { w.busy(false); }
  }
  const segH = (cl, fn) => { $('.' + cl, w.body).onclick = e => { const b = e.target.closest('button'); if (!b) return; segOn($('.' + cl, w.body), b.dataset.v); fn(b.dataset.v); saveState(); }; };
  segH('fat', v => { tab = v; w.args.tab = v; if (data) draw(); });
  segH('faf', v => { freq = v; w.args.freq = v; load(); });
  segH('faa', v => { all = v === '1'; w.args.all = all; if (data) draw(); });
  body.onclick = e => { const a = e.target.closest('a[data-doc]'); if (a) { e.preventDefault(); WM.open('DOC', {url: a.dataset.doc, title: `${t} ${a.dataset.form} · ${dISO(a.dataset.p)}`}); } };
  await load();
}

async function initANR(w) {
  const t = w.args.ticker;
  const d = await api('analyst', {symbol: t});
  w.title(t, (d.shortName ? d.shortName + ' · ' : '') + 'Analist tavsiyeleri');
  const tg = d.targets || {}, cur = tg.current;
  const tv = [tg.low, tg.high, tg.mean, cur].filter(ok);
  const ACT = {up: 'Yükseltme', down: 'Düşürme', main: 'Koruma', init: 'Başlatma', reit: 'Yineleme'};
  const CAT = [['strongBuy', 'Güçlü al', 'c-sb'], ['buy', 'Al', 'c-b'], ['hold', 'Tut', 'c-h'], ['sell', 'Sat', 'c-s'], ['strongSell', 'Güçlü sat', 'c-ss']];
  const mean = d.recommendationMean;
  w.html(`<div class="des-g">
    <div class="box"><h3>Konsensüs</h3>${ok(mean) ? `<div style="display:flex;align-items:baseline;gap:12px"><span class="px ${mean <= 2.5 ? 'up' : mean >= 3.5 ? 'down' : ''}" style="font-size:var(--f22)">${esc(RATING_TR[d.recommendationKey] || d.recommendationKey || '–')}</span><span class="note">${fmt(mean)} / 5 · ${fmt(d.numberOfAnalystOpinions, 0)} analist</span></div>
      <div class="range" style="background:linear-gradient(90deg,var(--up),var(--mute),var(--down));opacity:.8"><div class="m" style="left:${((mean - 1) / 4 * 100).toFixed(1)}%"><b>${fmt(mean)}</b></div></div><div class="lg"><span>1 · Güçlü al</span><span class="sp" style="flex:1"></span><span>5 · Sat</span></div>` : '<div class="note">Konsensüs yok.</div>'}</div>
    <div class="box"><h3>12 aylık hedef fiyat</h3>${tv.length > 1 ? rangeBar([['Düşük', tg.low, 'var(--mute)'], ['Ort.', tg.mean, 'var(--acc)'], ['Yüksek', tg.high, 'var(--mute)'], ['Fiyat', cur, 'var(--strong)', 'cur']], Math.min(...tv) * 0.97, Math.max(...tv) * 1.03) : ''}
      <div class="kv" style="margin-top:8px">${kv('Medyan', fmtP(tg.median))}${kv('Potansiyel', ok(tg.mean) && ok(cur) ? `<span class="${cls(tg.mean - cur)}">${fmtPct((tg.mean / cur - 1) * 100)}</span>` : null)}</div></div></div>
    <div class="box" style="border-right:0"><h3>Tavsiye dağılımı</h3>${(d.trend || []).map(r => {
      const tot = CAT.reduce((s, c) => s + (r[c[0]] || 0), 0) || 1;
      return `<div class="anr-row"><span>${esc(PERIOD_TR[r.period] || r.period)}</span><div class="stack">${CAT.map(c => r[c[0]] ? `<i class="${c[2]}" style="width:${(r[c[0]] / tot * 100).toFixed(1)}%" title="${c[1]}: ${r[c[0]]}">${r[c[0]]}</i>` : '').join('')}</div><span style="text-align:right">${tot}</span></div>`;
    }).join('') || '<div class="note">Veri yok.</div>'}<div class="lg">${CAT.map(c => `<span><i class="${c[2]}"></i>${c[1]}</span>`).join('')}</div></div>
  <div class="box" style="border-right:0"><h3>Not ve hedef değişiklikleri</h3><div class="tw">${recTable(d.changes, [['GradeDate', 'Tarih', v => dISO(v)], ['Firm', 'Kurum', v => esc(v), null, 'l'], ['Action', 'İşlem', v => esc(ACT[v] || v || ''), v => v === 'up' ? 'up' : v === 'down' ? 'down' : '', 'l'],
    ['FromGrade', 'Önceki', v => esc(v || '–'), null, 'l'], ['ToGrade', 'Yeni', v => `<b class="strong">${esc(v || '–')}</b>`, null, 'l'],
    ['priorPriceTarget', 'Önceki hedef', v => ok(v) && v ? fmtP(v) : '–'], ['currentPriceTarget', 'Yeni hedef', v => ok(v) && v ? fmtP(v) : '–']])}</div></div>`);
}

async function initEE(w) {
  const t = w.args.ticker;
  const d = await api('estimates', {symbol: t});
  w.title(t, 'Kazanç ve tahminler');
  const per = v => esc(PERIOD_TR[v] || v);
  const sec = (title, html) => `<div class="box" style="border-right:0"><h3>${title}</h3><div class="tw">${html}</div></div>`;
  const parts = [];
  if (d.history.length) parts.push(sec('Kazanç geçmişi (HBK)', recTable(d.history, [['quarter', 'Çeyrek', v => dISO(v)], ['epsEstimate', 'Tahmin'], ['epsActual', 'Gerçekleşen'], ['epsDifference', 'Fark', v => ok(v) ? (v > 0 ? '+' : '') + fmt(v, 2) : '–', v => cls(v)], ['surprisePercent', 'Sürpriz', v => ok(v) ? fmtPct(v * 100, 1) : '–', v => cls(v)]])));
  if (d.earnings.length) parts.push(sec('HBK tahminleri', recTable(d.earnings, [['period', 'Dönem', per], ['avg', 'Ortalama'], ['low', 'Düşük'], ['high', 'Yüksek'], ['yearAgoEps', 'Geçen yıl'], ['numberOfAnalysts', 'Analist', v => fmt(v, 0)], ['growth', 'Büyüme', v => pc(v), v => cls(v)]])));
  if (d.revenue.length) parts.push(sec('Gelir tahminleri', recTable(d.revenue, [['period', 'Dönem', per], ['avg', 'Ortalama', v => big(v)], ['low', 'Düşük', v => big(v)], ['high', 'Yüksek', v => big(v)], ['yearAgoRevenue', 'Geçen yıl', v => big(v)], ['numberOfAnalysts', 'Analist', v => fmt(v, 0)], ['growth', 'Büyüme', v => pc(v), v => cls(v)]])));
  if (d.trend.length) parts.push(sec('HBK tahmin eğilimi', recTable(d.trend, [['period', 'Dönem', per], ['current', 'Şimdi'], ['7daysAgo', '7 gün önce'], ['30daysAgo', '30 gün önce'], ['60daysAgo', '60 gün önce'], ['90daysAgo', '90 gün önce']])));
  if (d.revisions.length) parts.push(sec('Tahmin revizyonları (analist sayısı)', recTable(d.revisions, [['period', 'Dönem', per], ['upLast7days', 'Yukarı · 7 g', v => fmt(v, 0)], ['upLast30days', 'Yukarı · 30 g', v => fmt(v, 0)], ['downLast7Days', 'Aşağı · 7 g', v => fmt(v, 0)], ['downLast30days', 'Aşağı · 30 g', v => fmt(v, 0)]])));
  if (d.dates.length) parts.push(sec('Bilanço tarihleri', recTable(d.dates, [['Earnings Date', 'Tarih', v => dISO(v)], ['EPS Estimate', 'HBK tahmini'], ['Reported EPS', 'Açıklanan HBK'], ['Surprise(%)', 'Sürpriz', v => fmtPct(v, 1), v => cls(v)]])));
  w.html(parts.join('') || '<div class="msg">Tahmin verisi yok.</div>');
}

async function initHMS(w) {
  let syms = (w.args.tickers || []).slice(0, 10), rng = w.args.range || '1Y';
  w.title(syms.join(' · '), 'Karşılaştırmalı performans');
  w.html(`<div class="fill-col"><div class="bar">${seg('hr', RNG.filter(r => r[0] !== 'MAX'), rng)}<input class="inp ha" placeholder="Sembol ekle" style="min-width:110px"><span class="sp"></span><span class="note">Dönem başına göre getiri %</span></div>
    <div class="bar hl" style="position:static;min-height:30px"></div><div class="grow"><div class="chart" style="position:absolute;inset:0"></div></div></div>`);
  const chart = mkChart($('.chart', w.body), {localization: {locale: 'tr-TR', priceFormatter: p => fmt(p, 1) + '%'}});
  w.onClean(() => dropChart(chart));
  chart._pz.retheme = () => load();
  const legend = $('.hl', w.body);
  let series = [];
  async function load() {
    series.forEach(s => chart.removeSeries(s)); series = [];
    w.title(syms.join(' · '), 'Karşılaştırmalı performans');
    if (!syms.length) { legend.innerHTML = '<span class="note">Sembol ekleyin.</span>'; return; }
    w.busy(true);
    try {
      const d = await api('compare', {symbols: syms.join(','), range: rng});
      legend.innerHTML = d.series.map((s, i) => {
        const c = i === 0 ? cssv('--acc') : PAL[i % PAL.length], lastv = s.points.length ? s.points[s.points.length - 1].v : null;
        const ls = chart.addLineSeries({color: c, lineWidth: 2, priceLineVisible: false, lastValueVisible: true});
        ls.setData(uniqAsc(s.points.map(p => ({time: barTime({t: p.t, d: p.d}, d.daily), value: p.v}))));
        if (i === 0) ls.createPriceLine({price: 0, color: cssv('--dim'), lineStyle: 2, lineWidth: 1, axisLabelVisible: false});
        series.push(ls);
        return `<span class="chip on" style="border-color:${c};color:${c}" data-s="${esc(s.symbol)}">${esc(s.symbol)} ${fmtPct(lastv, 1)} ✕</span>`;
      }).join('') + (d.series.length < syms.length ? `<span class="note down">Bulunamayan: ${esc(syms.filter(s => !d.series.find(x => x.symbol === s)).join(', '))}</span>` : '');
      chart.timeScale().fitContent(); w.stamp();
    } catch (e) { legend.innerHTML = `<span class="down">${esc(e.message)}</span>`; w.stamp(e.message); }
    finally { w.busy(false); }
  }
  legend.onclick = e => { const c = e.target.closest('.chip'); if (!c) return; syms = syms.filter(s => s !== c.dataset.s); w.args.tickers = syms; saveState(); load(); };
  $('.hr', w.body).onclick = e => { const b = e.target.closest('button'); if (!b) return; rng = b.dataset.v; w.args.range = rng; segOn($('.hr', w.body), rng); saveState(); load(); };
  $('.ha', w.body).addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const add = e.target.value.toUpperCase().split(/[\s,;]+/).filter(x => /^[A-Z0-9.\-^=]{1,20}$/.test(x) && !syms.includes(x));
    syms = syms.concat(add).slice(0, 10); w.args.tickers = syms; e.target.value = ''; saveState(); load();
  });
  w.every(120, load);
  await load();
}

function initHELP(w) {
  w.title('', 'Yardım · komutlar ve kısayollar');
  const groups = {};
  Object.entries(FUNCS).forEach(([k, d]) => { if (!d.hidden) (groups[d.group || 'Diğer'] = groups[d.group || 'Diğer'] || []).push([k, d]); });
  w.html(`<div class="help">
    <p>Komut satırına <b>sembol + fonksiyon</b> yazıp Enter'a basın: <kbd>AAPL DES</kbd>, <kbd>THYAO.IS G</kbd>, <kbd>MSFT FA</kbd>. Yalnızca sembol yazarsanız şirket özeti (DES) açılır; birden çok sembol yazarsanız karşılaştırma (HMS) açılır. Sembolü olmayan fonksiyonlar tek başına çalışır: <kbd>WEI</kbd>, <kbd>N</kbd>, <kbd>GC</kbd>.</p>
    ${Object.entries(groups).map(([g, list]) => `<h3>${esc(g.toUpperCase())}</h3><dl>${list.map(([k, d]) => `<dt data-c="${esc(d.example || k)}" title="Çalıştır: ${esc(d.example || k)}">${esc(d.syntax || (d.ticker === true ? '<sembol> ' + k : k))}</dt><dd>${esc(d.desc || d.title)}</dd>`).join('')}</dl>`).join('')}
    ${Object.keys(S.macros || {}).length ? `<h3>MAKROLARIM</h3><dl>${Object.entries(S.macros).map(([k, m]) => `<dt data-c="${esc(k)}" title="Çalıştır">${esc(k)}</dt><dd>${esc(m.desc || m.cmd)}</dd>`).join('')}</dl>` : ''}
    <h3>KISAYOLLAR</h3><dl>
      <dt>Herhangi bir tuş</dt><dd>Komut satırına odaklanır; yazmaya başlayın.</dd>
      <dt>Enter</dt><dd>Çalıştırır. Aynı türde bağlı pencere varsa onu günceller, yoksa yeni pencere açar.</dd>
      <dt>Shift+Enter</dt><dd>Komutu etkin pencerenin içine yükler.</dd>
      <dt>↑ / ↓</dt><dd>Öneriler arasında gezinir; öneri yoksa komut geçmişini getirir.</dd>
      <dt>Tab</dt><dd>Öneriyi tamamlar.</dd>
      <dt>Esc</dt><dd>Öneriyi kapatır → satırı temizler → boş satırda etkin pencereyi kapatır.</dd>
      <dt>F1</dt><dd>Bu yardım.</dd>
      <dt>⛓ düğmesi</dt><dd>Pencereyi aktif menkule bağlar. İzleme listesinde bir satıra tıklayınca bağlı pencerelerin hepsi o sembole geçer.</dd>
      <dt>Başlık çubuğu</dt><dd>Sürükle: taşı · çift tıkla: büyüt · sağ alt köşe: boyutlandır.</dd>
      <dt>⚙ düğmesi</dt><dd>Tasarım ve ayarlar penceresi (AYAR): tema, renkler, yazı tipleri, şerit, panolar, haber kaynakları, düzenler ve makrolar.</dd></dl>
    <h3>SEMBOL BİÇİMLERİ</h3>
    <p>ABD hissesi: <kbd>AAPL</kbd> <kbd>BRK-B</kbd> · BIST: <kbd>THYAO.IS</kbd> · Endeks: <kbd>^GSPC</kbd> <kbd>XU100.IS</kbd> · Döviz: <kbd>USDTRY=X</kbd> · Vadeli: <kbd>GC=F</kbd> · Kripto: <kbd>BTC-USD</kbd> · Londra: <kbd>VOD.L</kbd> · Frankfurt: <kbd>SAP.DE</kbd>. Şirket adını yazmaya başlayınca öneriler gelir.</p>
    <h3>VERİ KAYNAKLARI (ÜCRETSİZ)</h3>
    <p><b>Yahoo Finance</b> (yfinance): fiyat, grafik, profil, finansallar, analist, tahmin, haber, tarama. ABD hisseleri gerçek zamanlıya yakın; BIST ve bazı borsalar 15 dk gecikmeli olabilir, gecikme her satırda gösterilir.</p>
    <p><b>SEC EDGAR</b>: dosyalamalar ve belgeler (resmî kaynak). <b>FRED</b>: getiri eğrisi ve makro seriler. <b>Binance</b>: kripto, WebSocket ile anlık. <b>RSS</b>: CNBC, MarketWatch, Yahoo, Google Haberler, Fed, ECB, SEC 8-K, AA Ekonomi, Bloomberg HT. Kaynak listesi <kbd>config.json</kbd> dosyasından değiştirilebilir.</p>
    <p>Durum çubuğundaki noktalar her kaynağın son durumunu gösterir; üzerine gelince hata ayrıntısı görünür.</p>
  </div>`);
  w.body.onclick = e => { const dt = e.target.closest('dt[data-c]'); if (dt) Cmd.exec(dt.dataset.c); };
}

// =================================================================== tema
const COLOR_KEYS = ['bg', 'bg2', 'panel', 'panel2', 'head', 'line', 'line2', 'row', 'hover', 'sel', 'input', 'ink', 'strong', 'mute', 'dim', 'acc', 'accink', 'sky', 'up', 'down', 'warn'];
const COLOR_LABEL = {bg: 'Arka plan', bg2: 'Üst ve alt çubuklar', panel: 'Pencere', panel2: 'Araç çubuğu, tablo başlığı', head: 'Pencere başlığı', input: 'Giriş kutuları',
  line: 'Çizgiler', line2: 'Düğme ve kutu kenarı', row: 'Satır ayırıcı', hover: 'Üzerine gelince', sel: 'Seçili satır',
  ink: 'Metin', strong: 'Vurgulu metin', mute: 'İkincil metin', dim: 'Soluk metin',
  acc: 'Vurgu rengi', accink: 'Vurgu üstündeki metin', sky: 'Bağlantı, ikincil vurgu', up: 'Yükseliş', down: 'Düşüş', warn: 'Uyarı'};
const COLOR_GROUPS = [['Yüzeyler', ['bg', 'bg2', 'panel', 'panel2', 'head', 'input']], ['Çizgi ve satırlar', ['line', 'line2', 'row', 'hover', 'sel']],
  ['Metin', ['ink', 'strong', 'mute', 'dim']], ['Vurgu ve durum', ['acc', 'accink', 'sky', 'up', 'down', 'warn']]];
const PRESETS = {
  'Pusula koyu': {bg: '#06080a', bg2: '#090c0f', panel: '#0c1013', panel2: '#10161a', head: '#131a1f', line: '#1c252c', line2: '#2a353e', row: '#0f1518', hover: '#111b21', sel: '#0f2422', input: '#030506', ink: '#d7dee4', strong: '#ffffff', mute: '#7f8d99', dim: '#55626d', acc: '#35c3b4', accink: '#03110f', sky: '#7fd3ff', up: '#2fd17c', down: '#ff5b61', warn: '#f0b54a'},
  'Gece mavisi': {bg: '#070b14', bg2: '#0a1020', panel: '#0d1426', panel2: '#111a30', head: '#152039', line: '#1e2a45', line2: '#2c3b5c', row: '#111a2e', hover: '#16223d', sel: '#14284a', input: '#050912', ink: '#d6deef', strong: '#ffffff', mute: '#8492b0', dim: '#56637f', acc: '#5b9dff', accink: '#06122a', sky: '#9fd0ff', up: '#3ddc97', down: '#ff6b7a', warn: '#ffc35c'},
  'Kehribar': {bg: '#000000', bg2: '#050403', panel: '#0a0908', panel2: '#110f0c', head: '#16130f', line: '#231e17', line2: '#3a3125', row: '#13100c', hover: '#1c1710', sel: '#2a1f0c', input: '#000000', ink: '#f2e6d2', strong: '#ffffff', mute: '#a8977c', dim: '#6e624f', acc: '#ffa028', accink: '#1a0e00', sky: '#ffd38a', up: '#46d36f', down: '#ff4d4d', warn: '#ffd23f'},
  'Grafit': {bg: '#141517', bg2: '#18191c', panel: '#1c1d20', panel2: '#222327', head: '#26282c', line: '#303237', line2: '#3e4147', row: '#232428', hover: '#2a2c31', sel: '#24343a', input: '#121315', ink: '#e1e3e6', strong: '#ffffff', mute: '#9a9ea6', dim: '#6c7079', acc: '#7cc4b8', accink: '#0d1b19', sky: '#9cc8f0', up: '#5fcf8a', down: '#f06a6a', warn: '#e9b85c'},
  'Açık': {bg: '#e9edf1', bg2: '#f7f8fa', panel: '#ffffff', panel2: '#f3f5f8', head: '#eceff3', line: '#dbe0e6', line2: '#c4cbd3', row: '#eef1f4', hover: '#eef6f6', sel: '#dcf1ee', input: '#ffffff', ink: '#1e2731', strong: '#05090d', mute: '#5c6875', dim: '#8b96a1', acc: '#0b8a7e', accink: '#ffffff', sky: '#1b66b1', up: '#0c8f4f', down: '#d1352b', warn: '#a86b0c'},
  'Yüksek kontrast': {bg: '#000000', bg2: '#000000', panel: '#000000', panel2: '#0b0b0b', head: '#111111', line: '#5a5a5a', line2: '#8a8a8a', row: '#2a2a2a', hover: '#1d1d1d', sel: '#003b5c', input: '#000000', ink: '#ffffff', strong: '#ffffff', mute: '#d0d0d0', dim: '#a8a8a8', acc: '#ffe500', accink: '#000000', sky: '#66ccff', up: '#00ff7f', down: '#ff4b4b', warn: '#ffb000'},
};
const UPDOWN = [['tema', 'Temanınki'], ['mt', 'Mavi / turuncu'], ['asya', 'Kırmızı yükseliş']];
const MONO_FONTS = ['IBM Plex Mono', 'JetBrains Mono', 'Fira Code', 'Roboto Mono', 'Source Code Pro', 'Sistem'];
const SANS_FONTS = ['IBM Plex Sans', 'Inter', 'Roboto', 'Source Sans 3', 'Work Sans', 'Sistem'];
const DENS = {sik: '2px', normal: '4px', rahat: '7px'};
const clone = o => JSON.parse(JSON.stringify(o));
const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
const DEFAULT_THEME = {preset: 'Pusula koyu', updown: 'tema', colors: clone(PRESETS['Pusula koyu']), mono: 'IBM Plex Mono', sans: 'IBM Plex Sans', fz: 1, density: 'normal', radius: 4, dots: true, flash: true};
function normTheme(t) {
  const d = clone(DEFAULT_THEME);
  if (!t || typeof t !== 'object') return d;
  const out = {...d, ...t, colors: {...d.colors}};
  COLOR_KEYS.forEach(k => { if (t.colors && isHex(t.colors[k])) out.colors[k] = t.colors[k].toLowerCase(); });
  out.fz = Math.min(1.4, Math.max(0.8, +out.fz || 1));
  out.radius = Math.min(12, Math.max(0, Number.isFinite(+out.radius) ? +out.radius : 4));
  if (!DENS[out.density]) out.density = 'normal';
  if (!MONO_FONTS.includes(out.mono)) out.mono = d.mono;
  if (!SANS_FONTS.includes(out.sans)) out.sans = d.sans;
  if (!PRESETS[out.preset]) out.preset = d.preset;
  if (!UPDOWN.some(u => u[0] === out.updown)) out.updown = 'tema';
  out.dots = out.dots !== false; out.flash = out.flash !== false;
  return out;
}
function upDownFor(t) {
  const base = PRESETS[t.preset] || PRESETS['Pusula koyu'];
  if (t.updown === 'mt') return {up: '#3b9eff', down: '#ff8c1a'};
  if (t.updown === 'asya') return {up: base.down, down: base.up};
  return {up: base.up, down: base.down};
}
const fontStack = (f, kind) => (f && f !== 'Sistem' ? `'${f}',` : '') + (kind === 'mono' ? 'ui-monospace,SFMono-Regular,Menlo,monospace' : "system-ui,-apple-system,'Segoe UI',sans-serif");
const loadedFonts = new Set(['IBM Plex Mono', 'IBM Plex Sans', 'Sistem']);
function loadFont(f) {
  if (!f || loadedFonts.has(f)) return;
  loadedFonts.add(f);
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + ':wght@400;500;600&display=swap';
  l.onload = () => { if (document.fonts) document.fonts.ready.then(() => rethemeCharts()); };
  document.head.append(l);
}
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
function applyTheme(t, persist) {
  t = normTheme(t);
  const r = document.documentElement;
  COLOR_KEYS.forEach(k => r.style.setProperty('--' + k, t.colors[k]));
  r.style.setProperty('--mono', fontStack(t.mono, 'mono'));
  r.style.setProperty('--sans', fontStack(t.sans, 'sans'));
  loadFont(t.mono); loadFont(t.sans);
  r.style.setProperty('--fz', String(t.fz));
  r.style.setProperty('--rowpad', DENS[t.density]);
  r.style.setProperty('--rad', t.radius + 'px');
  const light = lum(t.colors.bg) > 0.55;
  r.style.setProperty('--shadow', light ? '0 6px 18px rgba(20,30,45,.14)' : '0 10px 26px rgba(0,0,0,.45)');
  r.style.colorScheme = light ? 'light' : 'dark';
  document.body.classList.toggle('nodots', !t.dots);
  document.body.classList.toggle('noflash', !t.flash);
  if (persist) { try { localStorage.setItem('pusula.theme', JSON.stringify(t)); } catch (e) { /* yoksay */ } }
  rethemeCharts();
}
// Tema taslağı: AYAR penceresindeki değişiklikler anında görünür, "Kaydet" ile kalıcı olur
const TD = {
  d: null, dirty: false,
  get() { if (!this.d) this.d = normTheme(S.theme); return this.d; },
  change(fn) { fn(this.get()); this.dirty = true; applyTheme(this.d); },
  save() { S.theme = normTheme(this.get()); this.dirty = false; saveState(); applyTheme(S.theme, true); },
  revert() { this.d = normTheme(S.theme); this.dirty = false; applyTheme(S.theme, true); },
};
function download(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], {type: 'application/json'}));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function paneTheme(pane) {
  const D = TD.get(), top = pane.scrollTop;
  pane.innerHTML = `<div class="aset">
    <section class="acol">
      <h3>Hazır temalar</h3>
      <div class="presets">${Object.entries(PRESETS).map(([n, c]) => `<button class="preset ${D.preset === n ? 'on' : ''}" data-preset="${esc(n)}"><span class="sw">${['bg', 'panel', 'acc', 'up', 'down'].map(k => `<i style="background:${c[k]}"></i>`).join('')}</span>${esc(n)}</button>`).join('')}</div>
      <h3>Yükseliş / düşüş renkleri</h3>${seg('tud', UPDOWN, D.updown)}
      <h3>Yazı tipleri</h3>
      <label class="fld"><span>Rakamlar, komutlar ve tablolar</span><select class="inp" data-t="mono">${MONO_FONTS.map(f => `<option ${f === D.mono ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
      <label class="fld"><span>Metin ve açıklamalar</span><select class="inp" data-t="sans">${SANS_FONTS.map(f => `<option ${f === D.sans ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
      <h3>Boyut ve yoğunluk</h3>
      <label class="fld"><span>Yazı boyutu <b class="vfz">%${Math.round(D.fz * 100)}</b></span><input type="range" min="0.85" max="1.3" step="0.05" value="${D.fz}" data-t="fz"></label>
      <div class="fld"><span>Satır aralığı</span>${seg('tden', [['sik', 'Sıkı'], ['normal', 'Normal'], ['rahat', 'Rahat']], D.density)}</div>
      <label class="fld"><span>Köşe yuvarlaklığı <b class="vrad">${D.radius} px</b></span><input type="range" min="0" max="12" step="1" value="${D.radius}" data-t="radius"></label>
      <label class="chk"><input type="checkbox" data-t="dots" ${D.dots ? 'checked' : ''}>Çalışma alanında nokta deseni</label>
      <label class="chk"><input type="checkbox" data-t="flash" ${D.flash ? 'checked' : ''}>Fiyat değişince hücre yanıp sönsün</label>
    </section>
    <section class="acol" style="border-right:0"><h3>Renkler</h3>
      <p class="note" style="margin:0 0 4px">Her renk bütün terminalde anında değişir. Kutucuğa tıklayıp seçin ya da kodu yazın.</p>
      <div class="cgrid">${COLOR_GROUPS.map(([g, keys]) => `<div class="cgrp" style="display:contents"><h4>${g}</h4>${keys.map(k => `<label class="crow"><input type="color" data-c="${k}" value="${D.colors[k]}"><span>${COLOR_LABEL[k]}</span><input class="inp" data-h="${k}" value="${D.colors[k]}" maxlength="7" spellcheck="false" aria-label="${COLOR_LABEL[k]} kodu"></label>`).join('')}</div>`).join('')}</div>
    </section></div>
    <div class="afoot"><span class="note tstat"></span><span class="sp"></span><button class="btn" data-a="def">Varsayılana dön</button><button class="btn" data-a="exp">Temayı dışa aktar</button><button class="btn" data-a="rev">Geri al</button><button class="btn prim" data-a="save">Kaydet</button></div>`;
  pane.scrollTop = top;
  const stat = () => {
    const e = $('.tstat', pane);
    e.textContent = TD.dirty ? 'Kaydedilmemiş değişiklik var · kaydetmeden kapatırsanız geri alınır' : 'Kayıtlı tema kullanılıyor';
    e.classList.toggle('dirty', TD.dirty);
  };
  stat();
  pane.oninput = e => {
    const t = e.target;
    if (t.dataset.c) {
      const k = t.dataset.c, v = t.value.toLowerCase();
      TD.change(d => { d.colors[k] = v; });
      const hx = $(`[data-h="${k}"]`, pane); if (hx) hx.value = v;
    } else if (t.dataset.h) {
      const v = t.value.trim().toLowerCase(); if (!isHex(v)) return;
      TD.change(d => { d.colors[t.dataset.h] = v; });
      const c = $(`[data-c="${t.dataset.h}"]`, pane); if (c) c.value = v;
    } else if (t.dataset.t === 'fz') {
      TD.change(d => { d.fz = +t.value; }); $('.vfz', pane).textContent = '%' + Math.round(t.value * 100);
    } else if (t.dataset.t === 'radius') {
      TD.change(d => { d.radius = +t.value; }); $('.vrad', pane).textContent = t.value + ' px';
    } else return;
    stat();
  };
  pane.onchange = e => {
    const t = e.target, k = t.dataset.t;
    if (k === 'mono' || k === 'sans') TD.change(d => { d[k] = t.value; });
    else if (k === 'dots' || k === 'flash') TD.change(d => { d[k] = t.checked; });
    else return;
    stat();
  };
  pane.onclick = e => {
    const pb = e.target.closest('[data-preset]');
    if (pb) { TD.change(d => { d.preset = pb.dataset.preset; d.colors = {...clone(PRESETS[d.preset]), ...upDownFor(d)}; }); paneTheme(pane); return; }
    const ub = e.target.closest('.tud button');
    if (ub) { TD.change(d => { d.updown = ub.dataset.v; Object.assign(d.colors, upDownFor(d)); }); paneTheme(pane); return; }
    const db = e.target.closest('.tden button');
    if (db) { TD.change(d => { d.density = db.dataset.v; }); segOn($('.tden', pane), db.dataset.v); stat(); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'save') { TD.save(); stat(); toast('Tema kaydedildi'); }
    else if (a.dataset.a === 'rev') { TD.revert(); paneTheme(pane); }
    else if (a.dataset.a === 'def') { TD.change(d => Object.assign(d, clone(DEFAULT_THEME))); paneTheme(pane); }
    else if (a.dataset.a === 'exp') download('pusula-tema.json', {app: 'pusula', kind: 'tema', theme: normTheme(TD.get())});
  };
}

// =================================================================== içerik düzenleyici (config.json)
const CD = {
  d: null, dirty: false, board: null,
  async load() { this.d = normSettings(await api('settings')); this.dirty = false; },
};
function normSettings(s) {
  return {
    sec_user_agent: s.sec_user_agent || '', fred_api_key: s.fred_api_key || '', whisper_model: s.whisper_model || 'small', quote_refresh_seconds: s.quote_refresh_seconds || 5,
    tape: (s.tape || []).map(t => Array.isArray(t) ? [t[0] || '', t[1] || ''] : [String(t), '']),
    boards: clone(s.boards || {}),
    fx_currencies: (s.fx_currencies || []).slice(), crypto: (s.crypto || []).slice(),
    eco_series: (s.eco_series || []).map(x => ({id: x.id || '', title: x.title || '', unit: x.unit || '', transform: x.transform || '', ...(x.scale ? {scale: x.scale} : {})})),
    news_feeds: (s.news_feeds || []).map(f => ({name: f.name || '', url: f.url || ''})),
  };
}
const getAt = (o, path) => path.split('.').reduce((a, k) => (a === null || a === undefined) ? a : a[k], o);
function setAt(o, path, v) { const ks = path.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }
const TPL = {pair: () => ['', ''], group: () => ({name: 'Yeni grup', symbols: [['', '']]}), eco: () => ({id: '', title: '', unit: '', transform: ''}), feed: () => ({name: '', url: ''})};
const TRANS = [['', 'Seviye'], ['yoy', 'Yıllık %'], ['diff', 'Fark'], ['saar', 'Yıllıklandırılmış çeyreklik %']];
const reservedNames = () => new Set([...Object.keys(FUNCS).filter(k => !customBoards.has(k)), ...Object.keys(ALIAS)]);

function paneContent(pane) {
  if (!CD.d) {
    pane.innerHTML = '<div class="loading">Ayarlar yükleniyor</div>';
    CD.load().then(() => paneContent(pane)).catch(e => { pane.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; });
    return;
  }
  const d = CD.d, top = pane.scrollTop;
  if (!CD.board || !d.boards[CD.board]) CD.board = Object.keys(d.boards)[0] || null;
  const B = CD.board;
  const inp = (p, v, ph, c = '') => `<input class="inp ${c}" data-p="${p}" value="${esc(v ?? '')}" placeholder="${esc(ph)}" spellcheck="false">`;
  const mv = (l, i, n) => `<span class="mv"><button class="mini" data-act="up" data-l="${l}" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="Yukarı" aria-label="Yukarı">↑</button><button class="mini" data-act="down" data-l="${l}" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} title="Aşağı" aria-label="Aşağı">↓</button><button class="mini del" data-act="del" data-l="${l}" data-i="${i}" title="Sil" aria-label="Sil">✕</button></span>`;
  const board = B ? d.boards[B] : null;
  pane.innerHTML = `<div class="ed">
    <nav class="ednav">${[['g', 'Genel'], ['t', 'Üst şerit'], ['b', 'Panolar'], ['f', 'Döviz ve kripto'], ['e', 'Makro serileri'], ['n', 'Haber kaynakları']].map(([id, l]) => `<a href="#" data-go="ed-${id}">${l}</a>`).join('')}</nav>
    <section data-s="ed-g"><h3>Genel</h3>
      <label class="fld"><span>SEC iletişim bilgisi (ad ve e-posta; SEC isteklerde bunu ister)</span>${inp('sec_user_agent', d.sec_user_agent, 'Ad Soyad ad@ornek.com', 'wide')}</label>
      <label class="fld"><span>FRED API anahtarı (isteğe bağlı, ücretsiz; makro verileri daha hızlı ve kesintisiz gelir) · <a href="https://fredaccount.stlouisfed.org/apikeys" target="_blank" rel="noopener">anahtar al ↗</a></span>${inp('fred_api_key', d.fred_api_key, 'Boş bırakılırsa anahtarsız yöntem kullanılır', 'wide')}</label>
      <label class="fld"><span>Sesli notları yazıya dökme modeli (bu Mac'te çalışır; ilk kullanımda bir kez indirilir)</span><select class="inp" data-p="whisper_model" style="width:auto">${[['base', 'Hızlı · ~145 MB · Türkçede daha zayıf'], ['small', 'Önerilen · ~460 MB'], ['medium', 'Daha doğru · ~1,5 GB · daha yavaş'], ['large-v3-turbo', 'En doğru · ~1,6 GB · yavaş']].map(([v, l]) => `<option value="${v}" ${(d.whisper_model || 'small') === v ? 'selected' : ''}>${v} · ${l}</option>`).join('')}</select></label>
      <label class="fld"><span>Fiyat yenileme aralığı (saniye, 2–120)</span><input class="inp" type="number" min="2" max="120" step="1" data-p="quote_refresh_seconds" data-num="1" value="${esc(d.quote_refresh_seconds)}" style="width:110px"></label></section>
    <section data-s="ed-t"><h3>Üst şerit</h3><p class="note">Sembol ve şeritte görünecek kısa ad. Okla sırayı değiştirin.</p>
      ${d.tape.map((r, i) => `<div class="er">${inp(`tape.${i}.0`, r[0], 'Sembol', 'sym')}${inp(`tape.${i}.1`, r[1], 'Kısa ad (isteğe bağlı)')}${mv('tape', i, d.tape.length)}</div>`).join('')}
      <button class="btn" data-act="add" data-l="tape" data-tpl="pair">+ Sembol</button></section>
    <section data-s="ed-b"><h3>Panolar</h3><p class="note">Her pano bir komuttur: WEI, GLCO ya da sizin ekledikleriniz. Kodunu yazıp Enter'a basınca açılır.</p>
      <div class="er"><select class="inp" data-sel="board" aria-label="Pano">${Object.keys(d.boards).map(k => `<option value="${esc(k)}" ${k === B ? 'selected' : ''}>${esc(k)} · ${esc(d.boards[k].title || '')}</option>`).join('')}</select>
        ${B ? inp(`boards.${B}.title`, board.title, 'Pano başlığı', 'wide') : ''}${B ? '<button class="btn warn" data-act="delboard">Panoyu sil</button>' : ''}</div>
      <div class="er"><input class="inp nbcode sym" placeholder="Yeni kod, ör. TRK" maxlength="8"><input class="inp nbtitle wide" placeholder="Başlık, ör. Türkiye varlıkları"><button class="btn" data-act="addboard">+ Yeni pano</button></div>
      ${board ? board.groups.map((g, gi) => `<div class="egrp"><div class="er">${inp(`boards.${B}.groups.${gi}.name`, g.name, 'Grup adı', 'wide gname')}${mv(`boards.${B}.groups`, gi, board.groups.length)}</div>
        ${g.symbols.map((r, ri) => `<div class="er sub">${inp(`boards.${B}.groups.${gi}.symbols.${ri}.0`, r[0], 'Sembol', 'sym')}${inp(`boards.${B}.groups.${gi}.symbols.${ri}.1`, r[1], 'Görünen ad', 'wide')}${mv(`boards.${B}.groups.${gi}.symbols`, ri, g.symbols.length)}</div>`).join('')}
        <button class="btn sub" data-act="add" data-l="boards.${B}.groups.${gi}.symbols" data-tpl="pair">+ Satır</button></div>`).join('') + `<button class="btn" data-act="add" data-l="boards.${B}.groups" data-tpl="group">+ Grup</button>` : ''}
    </section>
    <section data-s="ed-f"><h3>Döviz ve kripto</h3>
      <label class="fld"><span>FXC para birimleri (virgülle, üç harfli kodlar)</span><input class="inp wide" data-p="fx_currencies" data-csv="1" value="${esc(d.fx_currencies.join(', '))}" spellcheck="false"></label>
      <label class="fld"><span>Kripto (Binance USDT çiftleri, virgülle)</span><input class="inp wide" data-p="crypto" data-csv="1" value="${esc(d.crypto.join(', '))}" spellcheck="false"></label></section>
    <section data-s="ed-e"><h3>Makro serileri (ECO)</h3><p class="note">FRED kodu, başlık, birim ve dönüşüm. Kodları <a href="https://fred.stlouisfed.org" target="_blank" rel="noopener">fred.stlouisfed.org</a> üzerinde aratabilirsiniz. ▶ seriyi dener.</p>
      ${d.eco_series.map((x, i) => `<div class="er">${inp(`eco_series.${i}.id`, x.id, 'FRED kodu', 'sym')}${inp(`eco_series.${i}.title`, x.title, 'Başlık', 'wide')}${inp(`eco_series.${i}.unit`, x.unit, 'Birim', 'unit')}
        <select class="inp" data-p="eco_series.${i}.transform" style="width:auto">${TRANS.map(([v, l]) => `<option value="${v}" ${(x.transform || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="mini" data-act="test-eco" data-i="${i}" title="Dene" aria-label="Dene">▶</button>${mv('eco_series', i, d.eco_series.length)}<span class="tres note" data-r="eco-${i}"></span></div>`).join('')}
      <button class="btn" data-act="add" data-l="eco_series" data-tpl="eco">+ Seri</button></section>
    <section data-s="ed-n"><h3>Haber kaynakları (RSS / Atom)</h3><p class="note">Ad ve akış adresi. ▶ akışı okumayı dener.</p>
      ${d.news_feeds.map((f, i) => `<div class="er">${inp(`news_feeds.${i}.name`, f.name, 'Ad', 'unit2')}${inp(`news_feeds.${i}.url`, f.url, 'https://…', 'wide')}<button class="mini" data-act="test-feed" data-i="${i}" title="Dene" aria-label="Dene">▶</button>${mv('news_feeds', i, d.news_feeds.length)}<span class="tres note" data-r="feed-${i}"></span></div>`).join('')}
      <button class="btn" data-act="add" data-l="news_feeds" data-tpl="feed">+ Kaynak</button></section>
  </div>
  <div class="afoot"><span class="note cstat"></span><span class="sp"></span><button class="btn" data-act="crevert">Geri al</button><button class="btn prim" data-act="csave">Kaydet ve uygula</button></div>`;
  pane.scrollTop = top;
  const stat = (html) => {
    const e = $('.cstat', pane);
    if (html) { e.innerHTML = html; return; }
    e.textContent = CD.dirty ? 'Kaydedilmemiş değişiklik var' : 'config.json dosyasına yazılır; önceki hâli config.backup.json olarak saklanır';
    e.classList.toggle('dirty', CD.dirty);
  };
  stat();
  const rerender = () => paneContent(pane);
  pane.oninput = e => {
    const t = e.target, p = t.dataset.p; if (!p) return;
    let v = t.value;
    if (t.dataset.num) v = +v;
    else if (t.dataset.csv) v = v.split(/[\s,;]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
    setAt(d, p, v); CD.dirty = true; stat();
  };
  pane.onchange = e => {
    if (e.target.dataset.sel === 'board') { CD.board = e.target.value; rerender(); }
  };
  pane.onclick = async e => {
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); const s = $(`[data-s="${go.dataset.go}"]`, pane); if (s) s.scrollIntoView({block: 'start'}); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, l = b.dataset.l, i = +b.dataset.i;
    if (act === 'up' || act === 'down') {
      const arr = getAt(d, l), j = act === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]]; CD.dirty = true; rerender();
    } else if (act === 'del') { getAt(d, l).splice(i, 1); CD.dirty = true; rerender(); }
    else if (act === 'add') { getAt(d, l).push(TPL[b.dataset.tpl]()); CD.dirty = true; rerender(); }
    else if (act === 'addboard') {
      const code = $('.nbcode', pane).value.trim().toUpperCase(), title = $('.nbtitle', pane).value.trim();
      if (!/^[A-Z]{2,8}$/.test(code)) return stat('<span class="down">Pano kodu 2–8 harf (A–Z) olmalı</span>');
      if (d.boards[code] || reservedNames().has(code)) return stat(`<span class="down">“${esc(code)}” zaten kullanılıyor</span>`);
      d.boards[code] = {title: title || code, groups: [{name: 'Grup 1', symbols: [['', '']]}]};
      CD.board = code; CD.dirty = true; rerender();
    } else if (act === 'delboard') {
      if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = `${B} silinsin mi?`; setTimeout(() => { if (b.isConnected) { b.dataset.ok = ''; b.textContent = 'Panoyu sil'; } }, 3500); return; }
      delete d.boards[B]; CD.board = null; CD.dirty = true; rerender();
    } else if (act === 'test-eco') {
      const x = d.eco_series[i], r = $(`[data-r="eco-${i}"]`, pane);
      if (!x.id.trim()) return; r.textContent = 'deneniyor…';
      try { const s = await api('series', {id: x.id.trim(), transform: x.transform || 'none'}); const pt = s.points[s.points.length - 1]; r.innerHTML = `<span class="up">✓</span> ${fmt(pt.v)} · ${dISO(pt.d)} · ${s.points.length} gözlem`; }
      catch (err) { r.innerHTML = `<span class="down">✕ ${esc(err.message)}</span>`; }
    } else if (act === 'test-feed') {
      const f = d.news_feeds[i], r = $(`[data-r="feed-${i}"]`, pane);
      if (!f.url.trim()) return; r.textContent = 'deneniyor…';
      try { const t = await api('feedtest', {url: f.url.trim(), name: f.name || 'Deneme'}); r.innerHTML = `<span class="up">✓</span> ${t.count} başlık${t.latest ? ' · ' + esc(t.latest) : ''}`; r.title = t.latest || ''; }
      catch (err) { r.innerHTML = `<span class="down">✕ ${esc(err.message)}</span>`; }
    } else if (act === 'crevert') { CD.d = null; paneContent(pane); }
    else if (act === 'csave') saveContent(pane, b);
  };
}
async function saveContent(pane, btn) {
  const d = CD.d, up = x => String(x || '').trim().toUpperCase();
  const payload = {
    sec_user_agent: d.sec_user_agent.trim(), fred_api_key: (d.fred_api_key || '').trim(), whisper_model: d.whisper_model || 'small', quote_refresh_seconds: +d.quote_refresh_seconds,
    tape: d.tape.filter(r => up(r[0])).map(r => String(r[1] || '').trim() ? [up(r[0]), r[1].trim()] : up(r[0])),
    boards: Object.fromEntries(Object.entries(d.boards).map(([k, b]) => [k, {title: (b.title || '').trim() || k,
      groups: b.groups.map(g => ({name: (g.name || '').trim() || 'Grup', symbols: g.symbols.filter(r => up(r[0])).map(r => [up(r[0]), String(r[1] || '').trim() || up(r[0])])}))}])),
    fx_currencies: d.fx_currencies, crypto: d.crypto,
    eco_series: d.eco_series.filter(x => up(x.id)).map(x => ({id: up(x.id), title: (x.title || '').trim() || up(x.id), unit: (x.unit || '').trim(),
      ...(x.transform ? {transform: x.transform} : {}), ...(x.scale ? {scale: x.scale} : {})})),
    news_feeds: d.news_feeds.filter(f => (f.url || '').trim()).map(f => ({name: (f.name || '').trim() || f.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: f.url.trim()})),
  };
  btn.disabled = true;
  try {
    const r = await fetch('/api/settings', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : 'Kaydedilemedi');
    CD.d = null; CD.dirty = false;
    await afterConfigChange();
    toast('Ayarlar kaydedildi ve uygulandı');
    paneContent(pane);
  } catch (e) {
    const s = $('.cstat', pane); if (s) s.innerHTML = `<span class="down">${esc(e.message)}</span>`;
  } finally { btn.disabled = false; }
}
async function afterConfigChange() {
  S.cfg = await api('config');
  registerBoards(); initTape(); Hub.start(S.cfg.refresh); Status.render();
  [...WM.wins].forEach(w => {
    if (w.func === 'AYAR') return;
    if (!FUNCS[w.func] || !FUNCS[w.func].init) WM.close(w); else w.reload();
  });
}
const BUILTIN_BOARDS = new Set(['WEI', 'GLCO']);
const customBoards = new Set();
function registerBoards() {
  customBoards.forEach(k => { delete FUNCS[k]; });
  customBoards.clear();
  Object.entries(S.cfg.boards || {}).forEach(([code, title]) => {
    if (BUILTIN_BOARDS.has(code)) { FUNCS[code].title = title; return; }
    if (FUNCS[code] || ALIAS[code]) return;
    FUNCS[code] = {group: 'Panolarım', title, w: 660, h: 560, init: w => initBoard(w, code), example: code, desc: `Kendi panonuz: ${title}`};
    customBoards.add(code);
  });
}

// =================================================================== düzenler
function snapLayout() {
  const W = WM.el.clientWidth || 1, H = WM.el.clientHeight || 1;
  return WM.wins.filter(w => w.func !== 'AYAR').map(w => {
    const s = w.snapshot();
    return {func: s.func, args: s.args, linked: s.linked, fx: s.x / W, fy: s.y / H, fw: s.w / W, fh: s.h / H};
  });
}
function loadLayout(name, keep) {
  const L = (S.layouts || {})[String(name).toUpperCase()];
  if (!L) { toast(`“${name}” adlı düzen yok. Kayıtlı düzenler: AYAR → Düzenler`, true); return; }
  [...WM.wins].forEach(w => { if (w !== keep) WM.close(w); });
  const W = WM.el.clientWidth, H = WM.el.clientHeight;
  L.wins.forEach(x => {
    if (!FUNCS[x.func] || !FUNCS[x.func].init) return;
    WM.open(x.func, x.args || {}, {x: Math.round(x.fx * W), y: Math.round(x.fy * H), w: Math.max(280, Math.round(x.fw * W)), h: Math.max(150, Math.round(x.fh * H))}, {linked: x.linked});
  });
  if (keep) WM.focus(keep);
}
function paneLayouts(pane, w) {
  const L = S.layouts || (S.layouts = {}), names = Object.keys(L).sort();
  pane.innerHTML = `<div class="lyt"><h3 class="box-h">Pencere düzenleri</h3>
    <p class="note">Açık pencerelerin yerini, boyutunu ve içeriğini bir adla saklar. Komut satırından <kbd>DUZEN ad</kbd> yazarak açılır. Konumlar ekran boyutuna göre ölçeklenir.</p>
    <div class="er"><input class="inp lname sym" placeholder="Düzen adı, ör. SABAH" maxlength="20" style="width:200px"><button class="btn prim" data-a="save">Açık pencereleri kaydet</button><span class="note lstat"></span></div>
    ${names.length ? `<table class="t" style="margin-top:12px"><thead><tr><th class="l">Ad</th><th class="l">Pencereler</th><th>Kaydedildi</th><th></th></tr></thead><tbody>${names.map(n => `<tr><td class="l sym">${esc(n)}</td>
      <td class="l nm" style="max-width:420px">${esc((L[n].wins || []).map(x => x.func + (x.args && x.args.ticker ? ' ' + x.args.ticker : '')).join(' · '))}</td><td class="flat">${L[n].at ? dISO(L[n].at) : ''}</td>
      <td><button class="btn" data-a="load" data-n="${esc(n)}">Aç</button> <button class="btn" data-a="over" data-n="${esc(n)}">Üzerine yaz</button> <button class="btn" data-a="del" data-n="${esc(n)}">Sil</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="msg">Henüz kayıtlı düzen yok. Pencereleri istediğiniz gibi yerleştirip yukarıdan bir adla kaydedin.</p>'}</div>`;
  const stat = h => { $('.lstat', pane).innerHTML = h; };
  pane.oninput = pane.onchange = null;
  pane.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const n = b.dataset.n;
    if (b.dataset.a === 'save') {
      const name = $('.lname', pane).value.trim().toUpperCase();
      if (!/^[A-Z0-9ÇĞİÖŞÜ_-]{1,20}$/.test(name)) return stat('<span class="down">Ad 1–20 harf/rakam olmalı, boşluksuz</span>');
      if (!snapLayout().length) return stat('<span class="down">Kaydedilecek açık pencere yok</span>');
      L[name] = {wins: snapLayout(), at: new Date().toISOString()}; saveState(); toast(`“${name}” düzeni kaydedildi`); paneLayouts(pane, w);
    } else if (b.dataset.a === 'over') { L[n] = {wins: snapLayout(), at: new Date().toISOString()}; saveState(); toast(`“${n}” güncellendi`); paneLayouts(pane, w); }
    else if (b.dataset.a === 'load') loadLayout(n, w);
    else if (b.dataset.a === 'del') {
      if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Emin misiniz?'; b.classList.add('warn'); setTimeout(() => { if (b.isConnected) { b.dataset.ok = ''; b.textContent = 'Sil'; b.classList.remove('warn'); } }, 3500); return; }
      delete L[n]; saveState(); paneLayouts(pane, w);
    }
  };
}

// =================================================================== makrolar
const MD = {d: null, dirty: false};
function runMacro(text) {
  const cmds = String(text || '').split(';').map(x => x.trim()).filter(Boolean).slice(0, 30);
  let i = 0;
  const next = () => { if (i >= cmds.length) return; Cmd.exec(cmds[i++], false, true); setTimeout(next, 140); };
  next();
}
function paneMacros(pane) {
  if (!MD.d) MD.d = Object.entries(S.macros || {}).map(([n, m]) => ({name: n, cmd: m.cmd || '', desc: m.desc || ''}));
  const d = MD.d;
  pane.innerHTML = `<div class="ed"><section><h3>Komut makroları</h3>
    <p class="note">Makro, sırayla çalışan komutlardır; komutları <b>;</b> ile ayırın. Makronun adını komut satırına yazıp Enter'a basınca çalışır ve önerilerde görünür.<br>Örnek: <kbd>CLR; WEI; QM BIST; N; GC; TILE</kbd></p>
    ${d.map((m, i) => `<div class="er"><input class="inp sym" data-m="${i}.name" value="${esc(m.name)}" placeholder="AD" maxlength="16" spellcheck="false"><input class="inp wide" data-m="${i}.cmd" value="${esc(m.cmd)}" placeholder="Komutlar, ; ile ayrılmış" spellcheck="false"><input class="inp" data-m="${i}.desc" value="${esc(m.desc)}" placeholder="Açıklama (isteğe bağlı)" style="width:230px">
      <button class="mini" data-a="run" data-i="${i}" title="Şimdi çalıştır" aria-label="Çalıştır">▶</button><button class="mini del" data-a="del" data-i="${i}" title="Sil" aria-label="Sil">✕</button></div>`).join('') || '<p class="msg">Henüz makro yok.</p>'}
    <button class="btn" data-a="add">+ Makro</button></section></div>
    <div class="afoot"><span class="note mstat"></span><span class="sp"></span><button class="btn" data-a="rev">Geri al</button><button class="btn prim" data-a="save">Kaydet</button></div>`;
  const stat = h => {
    const e = $('.mstat', pane);
    if (h) { e.innerHTML = h; return; }
    e.textContent = MD.dirty ? 'Kaydedilmemiş değişiklik var' : `${Object.keys(S.macros || {}).length} makro kayıtlı`;
    e.classList.toggle('dirty', MD.dirty);
  };
  stat();
  pane.onchange = null;
  pane.oninput = e => { const p = e.target.dataset.m; if (!p) return; const [i, k] = p.split('.'); d[+i][k] = e.target.value; MD.dirty = true; stat(); };
  pane.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const i = +b.dataset.i;
    if (b.dataset.a === 'add') { d.push({name: '', cmd: '', desc: ''}); MD.dirty = true; paneMacros(pane); const ins = $$('[data-m$=".name"]', pane); if (ins.length) ins[ins.length - 1].focus(); }
    else if (b.dataset.a === 'del') { d.splice(i, 1); MD.dirty = true; paneMacros(pane); }
    else if (b.dataset.a === 'run') runMacro(d[i].cmd);
    else if (b.dataset.a === 'rev') { MD.d = null; MD.dirty = false; paneMacros(pane); }
    else if (b.dataset.a === 'save') {
      const out = {}, res = reservedNames(), errs = [];
      d.forEach(m => {
        const n = m.name.trim().toUpperCase(); if (!n && !m.cmd.trim()) return;
        if (!/^[A-Z0-9ÇĞİÖŞÜ_]{2,16}$/.test(n)) errs.push(`“${m.name || '(adsız)'}”: ad 2–16 harf/rakam olmalı`);
        else if (res.has(n)) errs.push(`“${n}” bir komut adı`);
        else if (out[n]) errs.push(`“${n}” iki kez kullanılmış`);
        else if (!m.cmd.trim()) errs.push(`“${n}”: komut boş`);
        else out[n] = {cmd: m.cmd.trim(), desc: m.desc.trim()};
      });
      if (errs.length) return stat(`<span class="down">${esc(errs.slice(0, 3).join(' · '))}</span>`);
      S.macros = out; MD.d = null; MD.dirty = false; saveState(); toast('Makrolar kaydedildi'); paneMacros(pane);
    }
  };
}

// =================================================================== AYAR penceresi
function importAll(j) {
  if (!j || j.app !== 'pusula') throw new Error('Bu bir Pusula dışa aktarma dosyası değil');
  const got = [];
  if (j.theme) { S.theme = normTheme(j.theme); TD.d = null; TD.dirty = false; applyTheme(S.theme, true); got.push('tema'); }
  if (j.layouts && typeof j.layouts === 'object') {
    const ok_ = Object.entries(j.layouts).filter(([, v]) => v && Array.isArray(v.wins));
    S.layouts = {...(S.layouts || {}), ...Object.fromEntries(ok_)}; if (ok_.length) got.push(ok_.length + ' düzen');
  }
  if (j.macros && typeof j.macros === 'object') {
    const ok_ = Object.entries(j.macros).filter(([, v]) => v && typeof v.cmd === 'string');
    S.macros = {...(S.macros || {}), ...Object.fromEntries(ok_)}; MD.d = null; if (ok_.length) got.push(ok_.length + ' makro');
  }
  if (j.watchlists && typeof j.watchlists === 'object') {
    let n = 0;
    Object.entries(j.watchlists).forEach(([k, v]) => { if (Array.isArray(v)) { S.watchlists[k] = v.filter(x => typeof x === 'string').slice(0, 400); n++; } });
    if (n) got.push(n + ' izleme listesi');
  }
  saveState();
  toast(got.length ? 'İçe aktarıldı: ' + got.join(', ') : 'Dosyada içe aktarılacak bir şey bulunamadı', !got.length);
}
function initAYAR(w) {
  w.title('', 'Tasarım ve ayarlar');
  const TABS = {tema: ['Görünüm', paneTheme], icerik: ['Veri ve içerik', paneContent], duzen: ['Düzenler', paneLayouts], makro: ['Makrolar', paneMacros]};
  let tab = TABS[w.args.tab] ? w.args.tab : 'tema';
  w.html(`<div class="fill-col"><div class="bar">${seg('atab', Object.entries(TABS).map(([k, v]) => [k, v[0]]), tab)}<span class="sp"></span>
    <button class="btn" data-g="exp" title="Tema, düzenler, makrolar ve izleme listeleri tek dosyada">Tümünü dışa aktar</button>
    <label class="btn" style="cursor:pointer" title="Dışa aktarılmış bir Pusula dosyasını yükler">İçe aktar<input type="file" accept=".json,application/json" hidden></label></div>
    <div class="grow apane"></div></div>`);
  const pane = $('.apane', w.body);
  const show = t => {
    tab = t; w.args.tab = t; segOn($('.atab', w.body), t);
    pane.oninput = pane.onchange = pane.onclick = null; pane.scrollTop = 0;
    TABS[t][1](pane, w); saveState();
  };
  $('.atab', w.body).onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); };
  $('[data-g=exp]', w.body).onclick = () => download('pusula-ozellestirmeler.json', {app: 'pusula', kind: 'tumu', theme: S.theme, layouts: S.layouts || {}, macros: S.macros || {}, watchlists: S.watchlists});
  $('input[type=file]', w.body).onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { importAll(JSON.parse(await f.text())); show(tab); } catch (err) { toast('İçe aktarılamadı: ' + err.message, true); }
  };
  w.api = {show};
  w.onClean(() => { if (TD.dirty) TD.revert(); TD.d = null; MD.d = null; MD.dirty = false; CD.d = null; CD.dirty = false; });
  show(tab);
}

// =================================================================== ekran alıntısı + sesli not
const SNAP_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 8h3.2l1.5-2.2h6.6L16.8 8H20v11H4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="13.4" r="3.3" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
const NOTE_DEFAULTS = {folder: '', sub: false, lang: 'tr-TR', png: true, audio: true, md: true, stt: true, mode: 'local'};
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function postJSON(path, body) {
  const r = await fetch('/api/' + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : 'Sunucu hatası ' + r.status);
  return j;
}
function toastAction(msg, label, fn) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<div>${esc(msg)}</div><button class="btn" style="margin-top:6px">${esc(label)}</button>`;
  $('button', el).onclick = () => { fn(); el.remove(); };
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 9000);
}
async function snapWindow(w) {
  const MS = window.modernScreenshot;
  if (!MS) throw new Error('Ekran görüntüsü kütüphanesi yüklenemedi');
  return MS.domToPng(w.el, {
    scale: Math.max(2, window.devicePixelRatio || 1),
    backgroundColor: cssv('--panel'),
    filter: n => !(n.classList && n.classList.contains('rz')),
    features: {restoreScrollPosition: true},
    timeout: 15000,
  });
}
async function toWav(blob, rate = 22050) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  let buf;
  try { buf = await ac.decodeAudioData(await blob.arrayBuffer()); } finally { ac.close(); }
  const len = Math.max(1, Math.ceil(buf.duration * rate));
  const off = new OfflineAudioContext(1, len, rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const dv = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const W = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
  W(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); W(8, 'WAVE'); W(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); W(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); dv.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return new Blob([dv], {type: 'audio/wav'});
}
const extOf = type => /mp4|aac|m4a/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm';
const STT_ERR = {'not-allowed': 'Konuşma tanıma izni verilmedi.', 'service-not-allowed': 'Bu tarayıcıda konuşma tanıma kapalı.',
  network: 'Yazıya çevirme için internet gerekiyor (Chrome sesi Google\'a gönderir).', 'audio-capture': 'Mikrofon bulunamadı.',
  'language-not-supported': 'Seçilen dil desteklenmiyor.'};

let noteOpen = false;
async function openNote(w) {
  if (noteOpen) { toast('Zaten açık bir not penceresi var', true); return; }
  if (!w) { toast('Önce bir pencereye tıklayın', true); return; }
  const btn = $('.ss', w.el);
  if (btn) btn.disabled = true;
  w.busy(true);
  let png;
  try { png = await snapWindow(w); }
  catch (e) { toast('Ekran görüntüsü alınamadı: ' + (e.message || e), true); return; }
  finally { w.busy(false); if (btn) btn.disabled = false; }
  noteOpen = true;
  const N = S.notes = {...NOTE_DEFAULTS, ...(S.notes || {})};
  const meta = {func: w.func, ticker: w.args.ticker || '', title: $('.tt', w.el).textContent, time: new Date().toISOString()};
  const defTitle = [w.func, w.args.ticker || w.args.list || w.args.id || ''].filter(Boolean).join(' ');
  const hasFrame = !!w.el.querySelector('iframe');
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Ekran alıntısı ve sesli not">
    <div class="mh"><span class="fn-badge">${esc(w.func)}</span>Ekran alıntısı ve sesli not<span class="sp"></span><button class="wb-btn mx-close" title="Kapat" aria-label="Kapat">✕</button></div>
    <div class="mb">
      <div class="mprev"><img alt="Pencerenin ekran görüntüsü" src="${png}">${hasFrame ? '<div class="note" style="margin-top:8px">Pencere içindeki belge (SEC metni) görüntüye girmez; yalnızca terminal kısmı alınır.</div>' : ''}</div>
      <div class="mside">
        <label class="fld"><span>Başlık (dosya adında kullanılır)</span><input class="inp wide ntitle" maxlength="80" value="${esc(defTitle)}"></label>
        <h3>Sesli not</h3>
        <div class="recrow"><button class="btn nrec">● Kaydı başlat</button><span class="ntime">00:00</span><span class="lvl"><i></i></span></div>
        <audio class="naudio" controls hidden></audio>
        <div class="er" style="margin-top:10px"><label class="chk" style="margin:0"><input type="checkbox" class="nstt" ${N.stt ? 'checked' : ''}>Konuşmayı yazıya dök</label>
          <select class="inp nmode" style="width:auto;min-width:0" aria-label="Yazıya dökme yöntemi"><option value="local">Bu Mac'te (Whisper)</option><option value="browser">Tarayıcıda, canlı (Chrome)</option></select>
          <select class="inp nlang" style="width:auto;min-width:0" aria-label="Konuşma dili"><option value="tr-TR">Türkçe</option><option value="en-US">English</option></select></div>
        <div class="sttbar"><span class="note nsttnote"></span><span class="sp"></span><button class="btn nsttrun" hidden>Yazıya dök</button><button class="btn ninstall" hidden>Bileşeni kur</button></div>
        <textarea class="inp ntext" rows="6" placeholder="Not: konuşmanız burada yazıya dökülür; elle de yazabilir ya da düzeltebilirsiniz."></textarea>
        <div class="note interim"></div>
        <h3>Kaydedilecekler</h3>
        <label class="chk"><input type="checkbox" class="wpng" ${N.png ? 'checked' : ''}>Ekran görüntüsü (PNG)</label>
        <label class="chk"><input type="checkbox" class="waud" ${N.audio ? 'checked' : ''}>Ses kaydı (WAV)</label>
        <label class="chk"><input type="checkbox" class="wmd" ${N.md ? 'checked' : ''}>Not dosyası (Markdown: başlık, tarih, görüntü ve yazı birlikte)</label>
        <h3>Konum</h3>
        <div class="er"><input class="inp wide nfolder" placeholder="Klasör seçin ya da yolunu yazın" value="${esc(N.folder)}" spellcheck="false"><button class="btn npick">Klasör seç…</button></div>
        <label class="chk"><input type="checkbox" class="nsub" ${N.sub ? 'checked' : ''}>Her not için ayrı alt klasör oluştur</label>
      </div>
    </div>
    <div class="afoot"><span class="note nstat"></span><span class="sp"></span><button class="btn ncancel">Vazgeç</button><button class="btn prim nsave">Kaydet</button></div>
  </div>`;
  document.body.append(bg);
  const q = s => $(s, bg);
  const ta = q('.ntext'), interim = q('.interim'), stat = h => { q('.nstat').innerHTML = h; };
  q('.nlang').value = N.lang; q('.nmode').value = N.mode === 'browser' ? 'browser' : 'local';
  const R = {rec: false, stream: null, mr: null, chunks: [], t0: 0, timer: null, ac: null, raf: 0, sr: null, srOn: false, out: null, raw: null, ext: 'wav', url: null, warned: false, auto: '', got: false, sttP: null, sttTimer: null};
  const recBtn = q('.nrec');

  function addText(t) {
    t = (t || '').trim(); if (!t) return;
    R.got = true;
    t = t.charAt(0).toLocaleUpperCase(q('.nlang').value.slice(0, 2)) + t.slice(1);
    ta.value = ta.value.trim() ? ta.value.replace(/\s*$/, '') + (/[.!?…]$/.test(ta.value.trim()) ? ' ' : '. ') + t : t;
  }
  function startSTT() {
    if (!q('.nstt').checked || q('.nmode').value !== 'browser') return;
    if (!SpeechRec) { sttNote(`<span class="down">Bu tarayıcıda canlı yazıya çevirme yok.</span> “Bu Mac'te (Whisper)” seçeneğini kullanın.`); return; }
    const sr = new SpeechRec();
    sr.onstart = () => sttNote('<span class="up">●</span> Dinleniyor; konuştukça aşağıya yazılır.');
    sr.lang = q('.nlang').value; sr.continuous = true; sr.interimResults = true;
    sr.onresult = e => {
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) addText(r[0].transcript); else tmp += r[0].transcript;
      }
      interim.textContent = tmp;
    };
    sr.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      R.srOn = false; sttNote(`<span class="down">${esc(STT_ERR[e.error] || 'Yazıya çevirme hatası: ' + e.error)}</span> Ses kaydı sürüyor; kayıt bitince “Bu Mac'te (Whisper)” ile yazıya dökebilirsiniz.`);
    };
    sr.onend = () => { interim.textContent = ''; if (R.srOn) { try { sr.start(); } catch (err) { /* yeniden başlatılamadı */ } } };
    R.sr = sr; R.srOn = true;
    try { sr.start(); } catch (e) { R.srOn = false; }
  }
  function stopSTT() { R.srOn = false; if (R.sr) { try { R.sr.stop(); } catch (e) { /* zaten durdu */ } } }
  async function startRec() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { stat('<span class="down">Bu tarayıcı ses kaydını desteklemiyor.</span>'); return; }
    try { R.stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}}); }
    catch (e) { stat('<span class="down">Mikrofon izni verilmedi. Adres çubuğundaki mikrofon simgesinden izin verip tekrar deneyin.</span>'); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
    R.mr = new MediaRecorder(R.stream, mime ? {mimeType: mime} : undefined);
    R.chunks = [];
    R.mr.ondataavailable = e => { if (e.data && e.data.size) R.chunks.push(e.data); };
    R.mr.start(250);
    try {
      R.ac = new (window.AudioContext || window.webkitAudioContext)();
      const an = R.ac.createAnalyser(); an.fftSize = 512; R.ac.createMediaStreamSource(R.stream).connect(an);
      const buf = new Uint8Array(an.fftSize), bar = q('.lvl i');
      const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); bar.style.width = Math.min(100, m / 128 * 220) + '%'; R.raf = requestAnimationFrame(tick); };
      tick();
    } catch (e) { /* seviye göstergesi isteğe bağlı */ }
    R.rec = true; R.t0 = Date.now(); R.got = false; q('.nsttrun').hidden = true;
    if (q('.nstt').checked && q('.nmode').value === 'local') sttNote('Kayıt sürüyor; durdurunca yazıya dökülecek.');
    R.timer = setInterval(() => { q('.ntime').textContent = mmss((Date.now() - R.t0) / 1000); }, 250);
    recBtn.innerHTML = '<span class="dot-rec"></span> Durdur'; recBtn.classList.add('rec');
    q('.naudio').hidden = true; stat('Kayıt sürüyor…');
    startSTT();
  }
  async function stopRec() {
    if (!R.rec) return;
    R.rec = false;
    const done = new Promise(res => { R.mr.onstop = res; });
    try { R.mr.stop(); } catch (e) { /* zaten durdu */ }
    await done;
    R.stream.getTracks().forEach(t => t.stop());
    cancelAnimationFrame(R.raf); clearInterval(R.timer);
    if (R.ac) { R.ac.close().catch(() => {}); R.ac = null; }
    stopSTT();
    q('.lvl i').style.width = '0';
    const raw = R.raw = new Blob(R.chunks, {type: (R.mr && R.mr.mimeType) || 'audio/webm'});
    recBtn.textContent = '● Yeniden kaydet'; recBtn.classList.remove('rec');
    stat('Ses dönüştürülüyor…');
    try { R.out = await toWav(raw); R.ext = 'wav'; }
    catch (e) { R.out = raw; R.ext = extOf(raw.type); }
    if (R.url) URL.revokeObjectURL(R.url);
    R.url = URL.createObjectURL(R.out);
    const a = q('.naudio'); a.src = R.url; a.hidden = false;
    stat(`Sesli not hazır · ${mmss((Date.now() - R.t0) / 1000)} · ${R.ext.toUpperCase()} · ${(R.out.size / 1024 / 1024).toFixed(1)} MB`);
    q('.nsttrun').hidden = false;
    if (q('.nstt').checked) {
      if (q('.nmode').value === 'local') transcribe();
      else if (!R.got) sttNote('<span class="down">Tarayıcı hiç metin döndürmedi.</span> “Yazıya dök” düğmesi sesi bu Mac\'te Whisper ile yazıya döker.');
      else sttNote('Canlı yazıya çevirme tamamlandı; metni düzeltebilirsiniz.');
    }
  }
  function sttNote(h) { q('.nsttnote').innerHTML = h; }
  function modeNote() {
    if (!q('.nstt').checked) { sttNote('Yazıya dökme kapalı; notu elle yazabilirsiniz.'); return; }
    sttNote(q('.nmode').value === 'local'
      ? 'Kaydı durdurunca ses bu Mac\'te yazıya dökülür; ses bilgisayardan çıkmaz.'
      : (SpeechRec ? 'Konuşurken canlı yazılır. Chrome gerekir; ses Google\'a gönderilir.' : '<span class="down">Bu tarayıcıda canlı yazıya çevirme yok.</span> “Bu Mac\'te (Whisper)” seçeneğini kullanın.'));
  }
  function putText(t) {
    t = (t || '').trim();
    if (!t) return false;
    if (!ta.value.trim() || ta.value.trim() === R.auto.trim()) ta.value = t; else ta.value = ta.value.replace(/\s*$/, '') + '\n\n' + t;
    R.auto = t; R.got = true; R.warned = false;
    return true;
  }
  async function ensureInstalled(st) {
    if (st.installed) return true;
    const b = q('.ninstall');
    if (st.install !== 'running') {
      b.hidden = false;
      sttNote(`Yerel yazıya dökme bileşeni (Whisper) kurulu değil. “Bileşeni kur” ile bir kez kurun (internet gerekir; ilk yazıya dökmede ayrıca ${esc(st.size)} model indirilir).`);
      return false;
    }
    b.hidden = true;
    sttNote('Bileşen kuruluyor… (birkaç dakika sürebilir)');
    for (;;) {
      await new Promise(r => setTimeout(r, 2000));
      if (!document.body.contains(bg)) return false;
      const s2 = await api('notes/stt').catch(() => null);
      if (s2 && s2.installed) { sttNote('Bileşen kuruldu.'); return true; }
      if (s2 && s2.install === 'error') { sttNote(`<span class="down">Kurulum başarısız.</span> <span title="${esc(s2.log)}">Ayrıntı için üzerine gelin.</span>`); b.hidden = false; return false; }
    }
  }
  function transcribe() {
    if (R.sttP) return R.sttP;
    if (!R.raw && !R.out) { sttNote('Önce bir ses kaydı alın.'); return Promise.resolve(); }
    const run = q('.nsttrun'); run.disabled = true;
    const t0 = Date.now();
    R.sttP = (async () => {
      try {
        const st = await api('notes/stt');
        if (!(await ensureInstalled(st))) return;
        const first = !st.loaded && !st.cached;
        const msg = () => `<span class="busy-dot"></span> Yazıya dökülüyor… ${Math.round((Date.now() - t0) / 1000)} sn` +
          (first ? ` · konuşma modeli ilk kez indiriliyor (${esc(st.size)}), birkaç dakika sürebilir` : (!st.loaded ? ' · model açılıyor' : ''));
        sttNote(msg()); R.sttTimer = setInterval(() => sttNote(msg()), 1000);
        let audio = R.out, ext = R.ext;
        try { if (R.raw) { audio = await toWav(R.raw, 16000); ext = 'wav'; } } catch (e) { /* kaydedilen dosya gönderilir */ }
        const r = await postJSON('notes/transcribe', {audio: await blobToDataURL(audio), ext, lang: q('.nlang').value.slice(0, 2)});
        clearInterval(R.sttTimer);
        if (putText(r.text)) sttNote(`<span class="up">✓</span> Yazıya döküldü · ${fmt(r.seconds, 1)} sn · model: ${esc(r.model)}. Metni düzeltebilirsiniz.`);
        else sttNote('Kayıtta anlaşılır bir konuşma bulunamadı.');
      } catch (e) {
        clearInterval(R.sttTimer);
        sttNote(`<span class="down">${esc(e.message)}</span>`);
      } finally { R.sttP = null; run.disabled = false; }
    })();
    return R.sttP;
  }
  async function close(force) {
    if (!force && !R.warned && (R.out || R.rec || ta.value.trim())) {
      R.warned = true; stat('<span class="dirty">Kaydedilmemiş not var. Kapatmak için tekrar basın.</span>'); return;
    }
    if (R.rec) { R.rec = false; try { R.mr.stop(); } catch (e) { /* */ } R.stream.getTracks().forEach(t => t.stop()); cancelAnimationFrame(R.raf); clearInterval(R.timer); stopSTT(); }
    if (R.ac) R.ac.close().catch(() => {});
    if (R.url) URL.revokeObjectURL(R.url);
    clearInterval(R.sttTimer);
    document.removeEventListener('keydown', onKey, true);
    bg.remove(); noteOpen = false;
  }
  function remember() {
    Object.assign(S.notes, {folder: q('.nfolder').value.trim(), sub: q('.nsub').checked, lang: q('.nlang').value, png: q('.wpng').checked,
      audio: q('.waud').checked, md: q('.wmd').checked, stt: q('.nstt').checked, mode: q('.nmode').value});
    saveState();
  }
  async function save() {
    const sv = q('.nsave');
    if (R.rec) await stopRec();
    if (R.sttP) { stat('Yazıya dökmenin bitmesi bekleniyor…'); await R.sttP; }
    const folder = q('.nfolder').value.trim();
    if (!folder) { stat('<span class="down">Önce “Klasör seç…” ile kaydedilecek yeri seçin.</span>'); q('.npick').focus(); return; }
    const wantPng = q('.wpng').checked, wantAud = q('.waud').checked && !!R.out, wantMd = q('.wmd').checked;
    if (!wantPng && !wantAud && !wantMd) { stat('<span class="down">Kaydedilecek en az bir şey seçin.</span>'); return; }
    sv.disabled = true; stat('Kaydediliyor…');
    try {
      const r = await postJSON('notes/save', {folder, sub: q('.nsub').checked, title: q('.ntitle').value || defTitle, want_md: wantMd,
        png: wantPng ? png : null, audio: wantAud ? await blobToDataURL(R.out) : null, audio_ext: R.ext, text: ta.value, meta});
      remember();
      await close(true);
      const first = r.paths.find(p => /\.md$/.test(p)) || r.paths[0];
      toastAction(`Kaydedildi: ${r.files.join(', ')}`, 'Finder\'da göster', () => postJSON('notes/reveal', {path: first}).catch(e => toast(e.message, true)));
    } catch (e) { stat(`<span class="down">${esc(e.message)}</span>`); }
    finally { sv.disabled = false; }
  }
  async function pick() {
    const b = q('.npick'); b.disabled = true;
    stat('Klasör seçme penceresi açıldı. Görmüyorsanız diğer pencerelerin arkasında olabilir.');
    try {
      const r = await postJSON('notes/pick', {start: q('.nfolder').value.trim()});
      if (r.path) { q('.nfolder').value = r.path; stat(''); remember(); } else stat('Klasör seçilmedi.');
    } catch (e) { stat(`<span class="down">${esc(e.message)}</span>`); }
    finally { b.disabled = false; }
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); }
  }
  document.addEventListener('keydown', onKey, true);
  recBtn.onclick = () => { R.warned = false; if (R.rec) stopRec(); else startRec(); };
  q('.npick').onclick = pick;
  q('.nsave').onclick = save;
  q('.ncancel').onclick = () => close();
  q('.mx-close').onclick = () => close();
  q('.nstt').onchange = () => { modeNote(); if (R.rec) { if (q('.nstt').checked) startSTT(); else stopSTT(); } };
  q('.nmode').onchange = () => { modeNote(); if (R.rec) { if (q('.nmode').value === 'browser') startSTT(); else stopSTT(); } remember(); };
  q('.nsttrun').onclick = () => transcribe();
  q('.ninstall').onclick = async () => {
    q('.ninstall').hidden = true;
    try { await postJSON('notes/stt/install', {}); if (R.raw || R.out) transcribe(); else ensureInstalled({installed: false, install: 'running'}); }
    catch (e) { sttNote(`<span class="down">${esc(e.message)}</span>`); q('.ninstall').hidden = false; }
  };
  modeNote();
  q('.nlang').onchange = () => { if (R.rec && R.srOn) { stopSTT(); setTimeout(startSTT, 300); } };
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  ta.addEventListener('input', () => { R.warned = false; });
  q('.ntitle').focus(); q('.ntitle').select();
}

const FUNCS = {
  DES: {group: 'Menkul kıymet', title: 'Şirket özeti', short: 'Özet', ticker: true, w: 780, h: 660, init: initDES, example: 'AAPL DES',
    desc: 'İş tanımı, canlı fiyat ve gün içi grafik, değerleme çarpanları, marjlar, analist görüşü, hedef fiyat, önemli tarihler, HBK tahminleri.'},
  G: {group: 'Menkul kıymet', title: 'Fiyat grafiği', short: 'Grafik', ticker: true, w: 780, h: 470, init: initG, example: 'AAPL G',
    desc: 'Mum, çizgi veya alan grafiği; 1 gün–tüm geçmiş; hacim ve 50/200 dönemlik ortalama. Son mum canlı güncellenir.'},
  FA: {group: 'Menkul kıymet', title: 'Finansal tablolar', short: 'Finansallar', ticker: true, w: 900, h: 580, init: initFA, example: 'MSFT FA',
    desc: 'Gelir tablosu, bilanço, nakit akışı; yıllık ve çeyreklik, standart biçimde. ABD şirketlerinde her dönem ilgili 10-K/10-Q dosyasına bağlı.'},
  CF: {group: 'Menkul kıymet', title: 'SEC dosyalamaları', short: 'Dosyalar', ticker: true, w: 1000, h: 620, init: initCF, example: 'NVDA CF',
    desc: "EDGAR'dan 10-K, 10-Q, 8-K, vekâletname, halka arz, Form 4, 13D/G. Filtrelenir, aranır ve terminal içinde okunur."},
  N: {group: 'Haber', title: 'Haberler', short: 'Haber', ticker: 'optional', w: 540, h: 580, init: initN, syntax: 'N  ·  <sembol> N', example: 'N',
    desc: 'Tek başına: tüm kaynaklardan piyasa haber akışı. Sembolle: şirket haberleri ve SEC 8-K bildirimleri. Yeni gelenler işaretlenir.'},
  ANR: {group: 'Menkul kıymet', title: 'Analist tavsiyeleri', short: 'Analist', ticker: true, w: 760, h: 620, init: initANR, example: 'AAPL ANR',
    desc: 'Al/tut/sat dağılımı ve aylık değişimi, hedef fiyat aralığı, kurum bazında not ve hedef değişiklikleri.'},
  EE: {group: 'Menkul kıymet', title: 'Kazanç ve tahminler', short: 'Tahmin', ticker: true, w: 780, h: 620, init: initEE, example: 'AAPL EE',
    desc: 'HBK ve gelir tahminleri, tahmin eğilimi ve revizyonları, geçmiş kazanç sürprizleri, bilanço tarihleri.'},
  HMS: {group: 'Menkul kıymet', title: 'Karşılaştırmalı performans', short: 'Karşılaştır', w: 800, h: 480, init: initHMS, syntax: 'HMS <sembol> <sembol> …', example: 'HMS AAPL MSFT NVDA',
    parse: r => ({tickers: r.length ? r.slice(0, 10) : (S.active ? [S.active] : [])}), desc: 'En fazla 10 sembolün dönem başına göre yüzde getirisini aynı grafikte karşılaştırır.'},
  QM: {group: 'Piyasa', title: 'Kotasyon monitörü', w: 880, h: 460, init: initQM, syntax: 'QM [liste]', example: 'QM',
    parse: r => ({list: r[0] || Object.keys(S.watchlists)[0]}), desc: 'İzleme listeleri: son, değişim, alış/satış, hacim, seans dışı fiyat, saat ve veri yaşı. Liste başına 400 sembol, toplu ekleme.'},
  WEI: {group: 'Piyasa', title: 'Dünya endeksleri', w: 660, h: 600, init: w => initBoard(w, 'WEI'), example: 'WEI',
    desc: 'Amerika, Avrupa-Orta Doğu-Afrika ve Asya-Pasifik endeksleri; değişim, % ve yılbaşından beri getiri, sıralı görünüm.'},
  GLCO: {group: 'Piyasa', title: 'Emtia ve vadeli', w: 660, h: 600, init: w => initBoard(w, 'GLCO'), example: 'GLCO',
    desc: 'Enerji, metaller, tarım ürünleri, endeks ve faiz vadelileri ile dolar endeksi.'},
  FXC: {group: 'Piyasa', title: 'Döviz çaprazları', w: 720, h: 420, init: initFXC, example: 'FXC', desc: 'USD, EUR, GBP, JPY, CHF, CNY, TRY, AUD, CAD çapraz kur matrisi ve günlük değişimler.'},
  CRYPTO: {group: 'Piyasa', title: 'Kripto paralar', w: 640, h: 500, init: initCRYPTO, example: 'CRYPTO', desc: 'Binance WebSocket akışıyla anlık kripto fiyatları, 24 saatlik değişim ve hacim.'},
  MOST: {group: 'Piyasa', title: 'En hareketliler', w: 800, h: 540, init: initMOST, example: 'MOST', desc: 'ABD: en aktif, en çok yükselen/düşen, en çok açığa satılan ve diğer hazır taramalar.'},
  GC: {group: 'Makro', title: 'ABD getiri eğrisi', w: 660, h: 640, init: initGC, example: 'GC', desc: 'Hazine getiri eğrisi; 1 hafta, 1 ay, 1 yıl önceki eğrilerle karşılaştırma, baz puan değişimleri, eğim ölçüleri ve gün içi getiriler.'},
  ECO: {group: 'Makro', title: 'Makro göstergeler', w: 900, h: 540, init: initECO, syntax: 'ECO [FRED kodu]', example: 'ECO',
    parse: r => r[0] ? {id: r[0]} : {}, desc: 'Fed faizi, enflasyon, istihdam, büyüme, kredi spread\'i, VIX ve daha fazlası. ECO UNRATE gibi herhangi bir FRED serisinin grafiğini açar.'},
  PN: {group: 'Haber', title: 'Liste haberleri', w: 560, h: 580, init: initPN, syntax: 'PN [liste]', example: 'PN',
    parse: r => ({list: r[0] || Object.keys(S.watchlists)[0]}), desc: 'Bir izleme listesindeki tüm sembollerin haberleri tek akışta.'},
  DOC: {group: 'Diğer', title: 'Belge', w: 880, h: 660, init: initDOC, hidden: true},
  HELP: {group: 'Çalışma alanı', title: 'Yardım', w: 900, h: 640, init: initHELP, example: 'HELP', desc: 'Bu sayfa. F1 ile de açılır.'},
  TILE: {group: 'Çalışma alanı', title: 'Pencereleri döşe', action: () => WM.tile(), example: 'TILE', desc: 'Açık pencereleri ekrana ızgara olarak yerleştirir.'},
  CLR: {group: 'Çalışma alanı', title: 'Tüm pencereleri kapat', action: () => WM.closeAll(), example: 'CLR', desc: 'Çalışma alanını boşaltır.'},
  AYAR: {group: 'Çalışma alanı', title: 'Tasarım ve ayarlar', single: true, w: 1000, h: 680, init: initAYAR, syntax: 'AYAR [TEMA|VERI|DUZENLER|MAKRO]', example: 'AYAR',
    parse: r => { const m = {TEMA: 'tema', GORUNUM: 'tema', RENK: 'tema', VERI: 'icerik', ICERIK: 'icerik', DUZENLER: 'duzen', MAKRO: 'makro', MAKROLAR: 'makro'}; return m[r[0]] ? {tab: m[r[0]]} : {}; },
    desc: 'Görünüm (hazır temalar, renkler, yazı tipi ve boyutu), veri ve içerik (şerit, panolar, döviz, kripto, makro serileri, haber kaynakları), pencere düzenleri ve komut makroları.'},
  NOT: {group: 'Çalışma alanı', title: 'Ekran alıntısı ve sesli not', action: () => openNote(WM.activeWin), example: 'NOT', syntax: 'NOT',
    desc: 'Etkin pencerenin ekran görüntüsünü alır; yanına sesli not (WAV) ve yazıya çevrilmiş metin ekleyip seçtiğiniz klasöre kaydeder. Pencere başlığındaki kamera düğmesiyle aynı.'},
  DUZEN: {group: 'Çalışma alanı', title: 'Kayıtlı düzeni aç', action: r => r[0] ? loadLayout(r[0]) : Cmd.exec('AYAR DUZENLER'), syntax: 'DUZEN [ad]', example: 'DUZEN',
    desc: 'Kaydettiğiniz bir pencere düzenini açar. Adsız yazılırsa düzen listesini gösterir.'},
  VARSAYILAN: {group: 'Çalışma alanı', title: 'Varsayılan düzen', action: () => { WM.closeAll(); defaultLayout(); }, example: 'VARSAYILAN', desc: 'Başlangıç düzenini geri getirir.'},
};
const ALIAS = {GP: 'G', GIP: 'G', TOP: 'N', HABER: 'N', YCRV: 'GC', KRIPTO: 'CRYPTO', CRYP: 'CRYPTO', YARDIM: 'HELP', '?': 'HELP', COMP: 'HMS', TEMA: 'AYAR', AYARLAR: 'AYAR', SET: 'AYAR', PREF: 'AYAR', SS: 'NOT', NOTE: 'NOT'};

function defaultLayout() {
  const W = WM.el.clientWidth, H = WM.el.clientHeight;
  const g = (x, y, w, h) => ({x: Math.round(x * W), y: Math.round(y * H), w: Math.round(w * W) - 3, h: Math.round(h * H) - 3});
  const a = S.active || 'AAPL';
  S.active = a;
  WM.open('WEI', {}, g(0, 0, 0.3, 0.55));
  WM.open('QM', {list: Object.keys(S.watchlists)[0]}, g(0, 0.55, 0.3, 0.45));
  WM.open('DES', {ticker: a}, g(0.3, 0, 0.4, 0.58), {linked: true});
  WM.open('G', {ticker: a}, g(0.3, 0.58, 0.4, 0.42), {linked: true});
  WM.open('N', {}, g(0.7, 0, 0.3, 0.58));
  WM.open('GC', {}, g(0.7, 0.58, 0.3, 0.42));
}

async function boot() {
  try { const t = JSON.parse(localStorage.getItem('pusula.theme') || 'null'); if (t) applyTheme(t); } catch (e) { /* yoksay */ }
  try { S.cfg = await api('config'); }
  catch (e) { $('#ws').innerHTML = `<div class="msg err" style="padding:40px">Sunucuya ulaşılamadı. Terminal penceresinde sunucunun çalıştığından emin olun.<br>${esc(e.message)}</div>`; return; }
  let st = {};
  try { st = await api('state'); } catch (e) { /* ilk açılış */ }
  S.watchlists = st.watchlists && Object.keys(st.watchlists).length ? st.watchlists : {ANA: []};
  S.active = st.active || 'AAPL';
  S.theme = normTheme(st.theme); applyTheme(S.theme, true);
  S.layouts = st.layouts && typeof st.layouts === 'object' ? st.layouts : {};
  S.macros = st.macros && typeof st.macros === 'object' ? st.macros
    : {SABAH: {cmd: 'CLR; WEI; QM BIST; N; GC; TILE', desc: 'Örnek: endeksler, BIST listesi, haberler, getiri eğrisi'}};
  S.notes = {...NOTE_DEFAULTS, ...(st.notes && typeof st.notes === 'object' ? st.notes : {})};
  registerBoards();
  $('#gear').onclick = () => Cmd.exec('AYAR');
  Cmd.init(); clocks(); initTape(); Hub.start(S.cfg.refresh);
  if (Array.isArray(st.layout) && st.layout.length) {
    const W = WM.el.clientWidth, H = WM.el.clientHeight;
    st.layout.forEach(l => {
      if (!FUNCS[l.func] || !FUNCS[l.func].init) return;
      const g = {w: Math.min(l.w || 500, W), h: Math.min(l.h || 400, H)};
      g.x = Math.max(0, Math.min(l.x || 0, W - 80)); g.y = Math.max(0, Math.min(l.y || 0, H - 40));
      WM.open(l.func, l.args || {}, g, {linked: l.linked});
    });
  } else defaultLayout();
  Status.render(); Status.poll(); setInterval(() => Status.poll(), 20000);
  addEventListener('resize', debounce(() => WM.clamp(), 200));
  setTimeout(() => Cmd.el.focus(), 60);
}
boot();
}
