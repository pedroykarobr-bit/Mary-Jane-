/* ==========================================================
 * Minha Gatinha — PWA (HTML + CSS + JS puro, sem build)
 * Dados: IndexedDB (perfil, crescimento, bulas, refeições)
 * ========================================================== */
(() => {
'use strict';

const APP_VERSION = '1.0.0';
const BACKUP_FORMAT = 'minha-gatinha';

/* ---------------------- utilidades ---------------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const pad = (n) => String(n).padStart(2, '0');
const num = (v) => { if (v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const round1 = (n) => Math.round(n * 10) / 10;
const fmtNum = (n, max = 1) => (n === null || n === undefined || Number.isNaN(n)) ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: max });
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return toDateStr(d); };
const fmtDate = (s) => s ? parseDate(s).toLocaleDateString('pt-BR') : '';
const fmtDateLong = (s) => s ? parseDate(s).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }) : '';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const kbOf = (dataUrl) => { const kb = Math.round((dataUrl.length * 0.75) / 1024); return kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB'; };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.800 2.800 0 0 0-4-4L4 16v4Z"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>'
};

const CATS = {
  racao: { label: 'Ração seca', emoji: '🥣' },
  sache: { label: 'Sachê / Úmida', emoji: '🐟' },
  leite: { label: 'Leite sucedâneo', emoji: '🍼' },
  medicamento: { label: 'Medicação / Vermífugo', emoji: '💊' },
  outro: { label: 'Outro', emoji: '📦' }
};
const HCATS = {
  vacina: { label: 'Vacina', emoji: '💉', badge: 'blue' },
  vermifugo: { label: 'Vermífugo', emoji: '🪱', badge: 'green' },
  antipulgas: { label: 'Antipulgas', emoji: '🛡️', badge: 'orange' },
  consulta: { label: 'Consulta', emoji: '🩺', badge: '' },
  exame: { label: 'Exame', emoji: '🔬', badge: 'blue' },
  medicamento: { label: 'Medicação', emoji: '💊', badge: 'orange' },
  outro: { label: 'Outro', emoji: '📋', badge: 'gray' }
};
const BASIS = {
  '100g': { label: 'kcal por 100 g', unit: 'g', div: 100 },
  '100ml': { label: 'kcal por 100 ml', unit: 'ml', div: 100 },
  '1ml': { label: 'kcal por 1 ml', unit: 'ml', div: 1 }
};

/* ---------------------- IndexedDB ---------------------- */
const DB_NAME = 'gatinha-db';
const DB_VERSION = 2;
const STORES = ['profile', 'growth', 'products', 'feedings', 'health', 'meta'];
let db;

function openDB() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      STORES.forEach((n) => {
        if (!d.objectStoreNames.contains(n)) {
          const s = d.createObjectStore(n, { keyPath: n === 'meta' ? 'key' : 'id' });
          if (n === 'feedings' || n === 'health') s.createIndex('date', 'date');
        }
      });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function dbRun(storeNames, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transação cancelada'));
    const out = fn(t);
    if (out && out.onsuccess === null) out.onsuccess = () => { result = out.result; };
  });
}
const dbAll = (store) => dbRun(store, 'readonly', (t) => t.objectStore(store).getAll());
const dbPut = (store, value) => dbRun(store, 'readwrite', (t) => t.objectStore(store).put(value));
const dbDelete = (store, key) => dbRun(store, 'readwrite', (t) => { t.objectStore(store).delete(key); });

/* ---------------------- estado ---------------------- */
const state = {
  profile: null,
  growth: [],
  products: [],
  feedings: [],
  health: [],
  calc: { productId: '', mode: 'amount', value: '', weight: '', meals: 5 },
  tab: 'perfil',
  feedView: 'calc',
  diaryDate: todayStr(),
  prodFilter: 'all',
  prodQuery: '',
  healthFilter: 'all',
  healthQuery: '',
  chartMode: 'both'
};

async function applyBackupData(obj, mode = 'merge') {
  const data = {};
  for (const s of STORES) data[s] = Array.isArray(obj.data[s]) ? obj.data[s] : [];
  const keyOf = (s) => (s === 'meta' ? 'key' : 'id');
  const valid = (s, r) => r && typeof r === 'object' && r[keyOf(s)] !== undefined;
  await dbRun(STORES, 'readwrite', (t) => {
    STORES.forEach((s) => {
      const os = t.objectStore(s);
      if (mode === 'replace') os.clear();
      data[s].filter((r) => valid(s, r)).forEach((r) => os.put(r));
    });
  });
  await loadState();
}

async function seedIfEmpty() {
  if (localStorage.getItem('seeded')) return;
  if (state.profile || state.growth.length || state.products.length || state.feedings.length || state.health.length) {
    localStorage.setItem('seeded', '1');
    return;
  }
  try {
    const res = await fetch('./seed.json');
    if (!res.ok) return;
    const obj = await res.json();
    if (obj && obj.app === BACKUP_FORMAT && obj.data) {
      await applyBackupData(obj, 'merge');
      localStorage.setItem('seeded', '1');
    }
  } catch (e) { /* offline sem cache ou file:// */ }
}

async function loadState() {
  const [profiles, growth, products, feedings, health, meta] = await Promise.all(STORES.map(dbAll));
  state.profile = profiles.find((p) => p.id === 'main') || null;
  state.growth = growth;
  state.products = products;
  state.feedings = feedings;
  state.health = health;
  const calc = meta.find((m) => m.key === 'calc');
  if (calc && calc.value) state.calc = Object.assign(state.calc, calc.value);
}
const saveCalc = debounce(() => dbPut('meta', { key: 'calc', value: state.calc }).catch(console.error), 300);

/* ---------------------- dados derivados ---------------------- */
const sortedGrowth = () => state.growth.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
const latestWith = (key) => { const l = sortedGrowth().filter((r) => r[key] !== null && r[key] !== undefined); return l.length ? l[l.length - 1] : null; };
const getProduct = (id) => state.products.find((p) => p.id === id);

function ageInfo(birth, onDate = todayStr()) {
  if (!birth) return null;
  const b = parseDate(birth), t = parseDate(onDate);
  if (t < b) return null;
  const days = Math.round((t - b) / 86400000);
  let months = (t.getFullYear() - b.getFullYear()) * 12 + t.getMonth() - b.getMonth();
  let anchor = new Date(b.getFullYear(), b.getMonth() + months, b.getDate());
  if (anchor > t) { months--; anchor = new Date(b.getFullYear(), b.getMonth() + months, b.getDate()); }
  const remDays = Math.round((t - anchor) / 86400000);
  return { days, weeks: Math.floor(days / 7), months, remDays };
}
function ageLabel(birth, onDate) {
  const a = ageInfo(birth, onDate);
  if (!a) return null;
  const mTxt = plural(a.months, 'mês', 'meses');
  if (a.days < 7) return { main: plural(a.days, 'dia', 'dias'), sub: 'recém-nascida' };
  if (a.months < 4) {
    return { main: plural(a.weeks, 'semana', 'semanas'), sub: a.months === 0 ? plural(a.days, 'dia', 'dias') : `${mTxt} e ${plural(a.remDays, 'dia', 'dias')}` };
  }
  if (a.months < 24) {
    return { main: mTxt, sub: `${plural(a.weeks, 'semana', 'semanas')} · +${plural(a.remDays, 'dia', 'dias')}` };
  }
  const y = Math.floor(a.months / 12), m = a.months % 12;
  return { main: `${plural(y, 'ano', 'anos')}${m ? ' e ' + plural(m, 'mês', 'meses') : ''}`, sub: plural(a.weeks, 'semana', 'semanas') };
}
function ageShort(birth, onDate) {
  const a = ageInfo(birth, onDate);
  if (!a) return '';
  return a.months < 4 ? `${a.weeks} sem` : (a.months < 24 ? `${a.months} m` : `${Math.floor(a.months / 12)} a`);
}

/** Interpola a recomendação diária da bula para um peso (g). */
function labelRecommendation(rec, weight) {
  const rows = (rec || []).filter((r) => r.w > 0 && r.q > 0).sort((a, b) => a.w - b.w);
  if (!rows.length || !(weight > 0)) return null;
  if (weight <= rows[0].w) return { q: rows[0].q, clamped: weight < rows[0].w, ref: rows[0].w };
  const last = rows[rows.length - 1];
  if (weight >= last.w) return { q: last.q, clamped: weight > last.w, ref: last.w };
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    if (weight >= a.w && weight <= b.w) {
      const f = (weight - a.w) / (b.w - a.w);
      return { q: a.q + f * (b.q - a.q), clamped: false };
    }
  }
  return null;
}

/** Estimativa geral de energia (RER x fator por idade). Apenas referência. */
function energyEstimate() {
  const w = latestWith('weight');
  if (!w) return null;
  const kg = w.weight / 1000;
  const rer = 70 * Math.pow(kg, 0.75);
  const a = state.profile && state.profile.birth ? ageInfo(state.profile.birth) : null;
  const factor = !a ? 2 : a.months < 4 ? 2.5 : a.months < 12 ? 2 : 1.2;
  return Math.round(rer * factor);
}

/* ---------------------- UI: toast, overlays, diálogos ---------------------- */
let toastTimer;
function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

const overlayRoot = $('#overlay-root');
const overlayStack = [];
let sheetSeq = 0;
function pushOverlay(el) {
  overlayRoot.appendChild(el);
  overlayStack.push(el);
  document.body.classList.add('no-scroll');
}
function popOverlay(el) {
  const i = overlayStack.indexOf(el);
  if (i >= 0) overlayStack.splice(i, 1);
  el.remove();
  if (!overlayStack.length) document.body.classList.remove('no-scroll');
}
function closeAllOverlays() { [...overlayStack].forEach(popOverlay); }

function openSheet({ title, body, cancel = 'Cancelar', submit = 'Salvar', onSubmit, onOpen }) {
  const fid = 'sheet-form-' + (++sheetSeq);
  const bd = document.createElement('div');
  bd.className = 'backdrop';
  bd.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head">
        <button type="button" data-close>${esc(cancel)}</button>
        <h2>${esc(title)}</h2>
        ${submit ? `<button type="submit" form="${fid}">${esc(submit)}</button>` : '<span style="min-width:64px"></span>'}
      </div>
      <form id="${fid}" class="sheet-body" autocomplete="off" novalidate>${body}</form>
    </div>`;
  const form = $('form', bd);
  const ctl = { el: bd, form, close: () => popOverlay(bd) };
  let busy = false;
  bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('[data-close]')) ctl.close(); });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!onSubmit || busy) return;
    if (!form.checkValidity()) {
      const bad = form.querySelector(':invalid');
      bad.focus();
      toast('Verifique: ' + (bad.dataset.label || 'campo obrigatório'));
      return;
    }
    busy = true;
    try {
      const r = await onSubmit(form, ctl);
      if (r !== false) ctl.close();
    } catch (err) {
      console.error(err);
      toast('Erro ao salvar: ' + (err.message || err));
    }
    busy = false;
  });
  pushOverlay(bd);
  if (onOpen) onOpen(ctl);
  return ctl;
}

function choiceDialog(title, message, choices) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'backdrop center';
    bd.style.zIndex = 150;
    bd.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(message)}</p>
      <div class="btns">${choices.map((c, i) => `<button type="button" class="btn block ${c.cls || ''}" data-i="${i}">${esc(c.label)}</button>`).join('')}</div></div>`;
    bd.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) { popOverlay(bd); resolve(choices[Number(b.dataset.i)].value); }
      else if (e.target === bd) { popOverlay(bd); resolve(null); }
    });
    pushOverlay(bd);
  });
}
const confirmDialog = async (title, message, ok = 'Confirmar', danger = false) =>
  (await choiceDialog(title, message, [{ label: ok, value: true, cls: danger ? 'danger' : 'primary' }, { label: 'Cancelar', value: false, cls: 'gray' }])) === true;

function viewImage(src) {
  const v = document.createElement('div');
  v.className = 'viewer';
  v.innerHTML = `<button class="close" aria-label="Fechar">✕</button><img alt="Foto ampliada" src="${src}">`;
  v.addEventListener('click', (e) => {
    if (e.target.closest('.close')) popOverlay(v);
    else v.classList.toggle('zoom');
  });
  pushOverlay(v);
}

/* ---------------------- imagens (compressão via Canvas) ---------------------- */
function compressImage(file, { maxDim = 1200, quality = 0.7, square = false } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const sw = img.naturalWidth, sh = img.naturalHeight;
        let sx = 0, sy = 0, cw = sw, ch = sh;
        if (square) { const m = Math.min(sw, sh); sx = (sw - m) / 2; sy = (sh - m) / 2; cw = ch = m; }
        const scale = Math.min(1, maxDim / Math.max(cw, ch));
        const w = Math.max(1, Math.round(cw * scale)), h = Math.max(1, Math.round(ch * scale));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, cw, ch, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', quality));
      } catch (e) { reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível ler a imagem')); };
    img.src = url;
  });
}

function photoPickerHTML(label) {
  return `<div class="field"><span class="lbl">${esc(label)}</span>
    <div class="photo-pick" data-photo>
      <div class="preview" data-pv></div>
      <div class="col">
        <label class="btn sm">Escolher foto<input type="file" accept="image/*" data-pf></label>
        <button type="button" class="btn sm danger" data-pc>Remover</button>
        <div class="tiny muted" data-pi></div>
      </div>
    </div></div>`;
}
function bindPhotoPicker(form, initial, emoji, opts) {
  const root = $('[data-photo]', form);
  const pv = $('[data-pv]', root), info = $('[data-pi]', root), clear = $('[data-pc]', root), file = $('[data-pf]', root);
  let value = initial || null;
  const render = () => {
    pv.innerHTML = value ? `<img alt="" src="${value}">` : emoji;
    info.textContent = value ? `Comprimida · ${kbOf(value)}` : 'Nenhuma foto';
    clear.hidden = !value;
  };
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    info.textContent = 'Comprimindo…';
    try { value = await compressImage(f, opts); } catch (e) { toast(e.message); }
    file.value = '';
    render();
  });
  clear.addEventListener('click', () => { value = null; render(); });
  render();
  return { get: () => value };
}

/* ---------------------- navegação ---------------------- */
const TABS = ['perfil', 'crescimento', 'saude', 'alimentacao', 'bulas', 'ajustes'];
const RENDER = {};

function go(tab, keepScroll) {
  state.tab = tab;
  TABS.forEach((t) => { $('#tab-' + t).hidden = t !== tab; });
  $$('.tabbtn').forEach((b) => {
    const on = b.dataset.go === tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  RENDER[tab]();
  if (!keepScroll) window.scrollTo(0, 0);
}
const refresh = () => go(state.tab, true);
const navbar = (title, actions = '') => `<header class="navbar"><h1>${esc(title)}</h1><div class="actions">${actions}</div></header>`;
const iconBtn = (act, icon, label, extra = '') => `<button class="iconbtn" data-act="${act}" aria-label="${esc(label)}" ${extra}>${icon}</button>`;
const emptyState = (emoji, text, btnHTML = '') => `<div class="card empty"><div class="emoji">${emoji}</div><p>${text}</p>${btnHTML}</div>`;

/* ====================== PERFIL ====================== */
RENDER.perfil = () => {
  const p = state.profile;
  const sec = $('#tab-perfil');
  if (!p) {
    sec.innerHTML = navbar('Minha Gatinha') + emptyState('🐱', 'Cadastre o perfil da sua gata para acompanhar idade, peso e metas.',
      '<button class="btn primary" data-act="edit-profile">Criar perfil</button>');
    return;
  }
  const age = ageLabel(p.birth);
  const w = latestWith('weight'), l = latestWith('length');
  const g = sortedGrowth().filter((r) => r.weight !== null && r.weight !== undefined);
  let delta = '—';
  if (g.length >= 2) { const d = g[g.length - 1].weight - g[g.length - 2].weight; delta = (d > 0 ? '+' : '') + fmtNum(d) + ' g'; }
  const goal = p.goalWeight && w ? Math.min(100, Math.round((w.weight / p.goalWeight) * 100)) : null;

  sec.innerHTML = navbar('Minha Gatinha', iconBtn('edit-profile', ICON.edit, 'Editar perfil')) + `
    <div class="card hero">
      ${p.photo ? `<img class="avatar" data-act="view-photo" data-kind="profile" src="${p.photo}" alt="Foto de ${esc(p.name)}">` : '<div class="avatar empty">🐱</div>'}
      <div class="name">${esc(p.name)}</div>
      ${age ? `<div class="age">${esc(age.main)}</div><div class="muted small">${esc(age.sub)}</div>` : '<div class="muted small" style="margin-top:4px">Idade não informada</div>'}
      ${p.birth ? `<div class="muted small" style="margin-top:6px">Nasceu em ${fmtDate(p.birth)}</div>` : ''}
      <div class="stats">
        <button type="button" class="stat" data-act="add-growth" aria-label="Registrar peso"><b>${w ? fmtNum(w.weight) + ' g' : '—'}</b><span>Peso</span></button>
        <button type="button" class="stat" data-act="add-growth" aria-label="Registrar comprimento"><b>${l ? fmtNum(l.length) + ' cm' : '—'}</b><span>Comprimento</span></button>
        <div class="stat"><b>${delta}</b><span>Última var.</span></div>
      </div>
      <button type="button" class="btn block" style="margin-top:12px" data-act="add-growth">+ Registrar peso e tamanho</button>
    </div>
    ${p.goalWeight ? `<div class="card"><h3>Meta de peso</h3>
      <div class="inline"><b style="font-size:20px">${fmtNum(p.goalWeight)} g</b><span class="muted small" style="text-align:right">${w ? `Atual: ${fmtNum(w.weight)} g (${goal}%)` : 'Sem pesagens'}</span></div>
      <div class="progress ${goal >= 100 ? 'green' : ''}"><i style="width:${goal || 0}%"></i></div></div>` : ''}
    <div class="card"><h3>Metas e observações veterinárias</h3>
      ${p.notes ? `<div class="notes">${esc(p.notes)}</div>` : '<div class="muted">Nenhuma observação. Toque em ✎ para adicionar.</div>'}
    </div>
    ${(() => {
      const next = state.health.filter((r) => r.nextDate && !r.nextDone).sort((a, b) => a.nextDate.localeCompare(b.nextDate))[0];
      return `<div class="card"><h3>Carteira de saúde</h3>
        <div class="inline" style="margin-bottom:10px">
          <div><b>${plural(state.health.length, 'registro', 'registros')}</b><div class="muted small">${next ? `Próximo: ${esc(next.title)} (${fmtDate(next.nextDate)})` : 'Nenhum retorno agendado'}</div></div>
          <button type="button" class="btn sm fixed" data-go="saude">Abrir carteira</button>
        </div>
      </div>`;
    })()}`;
};

function editProfile() {
  const p = state.profile || {};
  let photo;
  openSheet({
    title: state.profile ? 'Editar perfil' : 'Novo perfil',
    body: `
      ${photoPickerHTML('Foto')}
      <label class="field"><span class="lbl">Nome</span><input name="catname" required data-label="Nome" maxlength="40" value="${esc(p.name || '')}" placeholder="Ex.: Mel"></label>
      <label class="field"><span class="lbl">Data de nascimento (opcional / estimada)</span><input type="date" name="birth" data-label="Data de nascimento" max="${todayStr()}" value="${esc(p.birth || '')}"></label>
      <label class="field"><span class="lbl">Meta de peso (g) — opcional</span><input type="number" inputmode="decimal" step="any" min="0" name="goalWeight" value="${p.goalWeight ?? ''}" placeholder="Ex.: 3500"></label>
      <label class="field"><span class="lbl">Metas e observações veterinárias</span><textarea name="notes" placeholder="Vacinas, vermífugo, orientações do veterinário, alergias…">${esc(p.notes || '')}</textarea></label>`,
    onOpen: (c) => { photo = bindPhotoPicker(c.form, p.photo, '🐱', { maxDim: 640, quality: 0.8, square: true }); },
    onSubmit: async (f) => {
      const rec = {
        id: 'main', name: f.catname.value.trim(), birth: f.birth.value, photo: photo.get(),
        goalWeight: num(f.goalWeight.value), notes: f.notes.value.trim(), updatedAt: Date.now()
      };
      await dbPut('profile', rec);
      state.profile = rec;
      refresh();
      toast('Perfil salvo');
    }
  });
}

/* ====================== CRESCIMENTO ====================== */
let chart = null;
let chartPromise = null;
const destroyChart = () => { if (chart) { chart.destroy(); chart = null; } };

function ensureChartJs() {
  if (window.Chart) return Promise.resolve();
  if (chartPromise) return chartPromise;
  const load = (src) => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('falha ao carregar ' + src)); };
    document.head.appendChild(s);
  });
  chartPromise = load('./vendor/chart.umd.min.js')
    .catch(() => load('https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.js'))
    .catch((e) => { chartPromise = null; throw e; });
  return chartPromise;
}

const dayNumber = (dateStr) => { const [y, m, d] = dateStr.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const dayToLabel = (n, opts) => new Date(n * 86400000).toLocaleDateString('pt-BR', Object.assign({ timeZone: 'UTC', day: '2-digit', month: '2-digit' }, opts));

function drawChart() {
  const canvas = $('#growth-chart');
  if (!canvas) return;
  ensureChartJs().then(() => {
    const cv = $('#growth-chart');
    if (!cv) return;
    destroyChart();
    const css = getComputedStyle(document.documentElement);
    const v = (n) => css.getPropertyValue(n).trim();
    const cW = v('--tint'), cL = v('--blue'), text = v('--label-2'), grid = v('--sep');
    const recs = sortedGrowth();
    const xs = recs.map((r) => dayNumber(r.date));
    const singleDay = xs.length && Math.min(...xs) === Math.max(...xs);
    const mode = state.chartMode;
    const wData = recs.filter((r) => r.weight !== null && r.weight !== undefined).map((r) => ({ x: dayNumber(r.date), y: r.weight, note: r.note }));
    const lData = recs.filter((r) => r.length !== null && r.length !== undefined).map((r) => ({ x: dayNumber(r.date), y: r.length, note: r.note }));
    const ds = [];
    if (mode !== 'length') ds.push({ label: 'Peso (g)', data: wData, yAxisID: 'yW', borderColor: cW, backgroundColor: cW, tension: .3, pointRadius: 4, pointHoverRadius: 8, borderWidth: 3, order: 1 });
    if (mode !== 'weight') ds.push({ label: 'Comprimento (cm)', data: lData, yAxisID: 'yL', borderColor: cL, backgroundColor: cL, tension: .3, pointRadius: 7, pointHoverRadius: 9, borderWidth: 3, order: 2 });
    const axisTitle = (t) => ({ display: true, text: t, color: text, font: { weight: '600' } });
    chart = new Chart(cv, {
      type: 'line',
      data: { datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: {
          x: {
            type: 'linear',
            min: singleDay ? xs[0] - 1 : undefined,
            max: singleDay ? xs[0] + 1 : undefined,
            ticks: { stepSize: singleDay ? 1 : undefined, precision: 0, maxTicksLimit: 5, color: text, callback: (val) => dayToLabel(val) },
            grid: { color: grid }
          },
          yW: { display: mode !== 'length', position: 'left', title: axisTitle('g'), ticks: { color: text }, grid: { color: grid }, grace: '8%' },
          yL: { display: mode !== 'weight', position: mode === 'length' ? 'left' : 'right', title: axisTitle('cm'), ticks: { color: text }, grid: { drawOnChartArea: mode === 'length', color: grid }, grace: '8%' }
        },
        plugins: {
          legend: { labels: { color: text, usePointStyle: true, boxWidth: 8, padding: 18 } },
          tooltip: {
            callbacks: {
              title: (items) => dayToLabel(items[0].parsed.x, { year: 'numeric' }),
              label: (c) => `${c.dataset.label}: ${fmtNum(c.parsed.y)}`,
              afterBody: (items) => { const n = items[0].raw.note; return n ? ['“' + n + '”'] : []; }
            }
          }
        }
      }
    });
  }).catch(() => {
    const w = $('.chart-wrap');
    if (w) w.innerHTML = '<div class="empty muted small">Não foi possível carregar o gráfico (Chart.js). Conecte-se à internet uma vez para armazená-lo.</div>';
  });
}

RENDER.crescimento = () => {
  destroyChart();
  const sec = $('#tab-crescimento');
  const recs = sortedGrowth();
  const lw = latestWith('weight'), ll = latestWith('length');
  const head = navbar('Crescimento', iconBtn('add-growth', ICON.plus, 'Novo registro'));
  const quickForm = `
    <form class="card" data-submit="quick-growth" autocomplete="off" novalidate>
      <h3>Registrar peso e tamanho</h3>
      <div class="grid2">
        <label class="field"><span class="lbl">Peso (g)</span><input type="number" inputmode="decimal" step="any" min="0" name="weight" placeholder="${lw ? fmtNum(lw.weight) : 'Ex.: 280'}"></label>
        <label class="field"><span class="lbl">Tamanho (cm)</span><input type="number" inputmode="decimal" step="any" min="0" name="len" placeholder="${ll ? fmtNum(ll.length) : 'Ex.: 20'}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span class="lbl">Data</span><input type="date" name="date" required max="${todayStr()}" value="${todayStr()}"></label>
        <label class="field"><span class="lbl">Observação</span><input name="note" maxlength="100" placeholder="Opcional"></label>
      </div>
      <button type="submit" class="btn primary block">Salvar na tabela de crescimento</button>
    </form>`;

  if (!recs.length) {
    sec.innerHTML = head + quickForm + emptyState('📈', 'Nenhum registro ainda. Preencha acima para gerar o gráfico e a tabela de crescimento.');
    return;
  }
  const birth = state.profile && state.profile.birth;
  let prevW = null, prevL = null;
  const rows = recs.map((r) => {
    const hasW = r.weight !== null && r.weight !== undefined;
    const hasL = r.length !== null && r.length !== undefined;
    const dW = (hasW && prevW !== null) ? round1(r.weight - prevW) : null;
    const dL = (hasL && prevL !== null) ? round1(r.length - prevL) : null;
    if (hasW) prevW = r.weight;
    if (hasL) prevL = r.length;
    return { r, dW, dL };
  }).reverse();

  sec.innerHTML = head + quickForm + `
    <div class="card">
      <div class="seg" role="tablist">
        ${[['both', 'Ambos'], ['weight', 'Peso'], ['length', 'Tamanho']].map(([k, t]) => `<button type="button" class="${state.chartMode === k ? 'on' : ''}" data-act="chart-mode" data-mode="${k}">${t}</button>`).join('')}
      </div>
      <div class="chart-wrap"><canvas id="growth-chart" role="img" aria-label="Gráfico de evolução do peso e do comprimento"></canvas></div>
      <p class="hint">Toque ou arraste sobre o gráfico para ver os valores de cada dia.</p>
    </div>
    <div class="section-title">Tabela de crescimento</div>
    <div class="card flush">
      <div class="gtbl-head"><span>Data</span><span>Peso</span><span>Tamanho</span><span></span></div>
      ${rows.map(({ r, dW, dL }) => {
        const hasW = r.weight !== null && r.weight !== undefined;
        const hasL = r.length !== null && r.length !== undefined;
        return `<button class="gtbl-row" data-act="edit-growth" data-id="${r.id}">
          <div style="min-width:0">
            <div class="g-date">${fmtDate(r.date)} ${birth ? `<span class="badge blue">${esc(ageShort(birth, r.date))}</span>` : ''}</div>
            ${r.note ? `<div class="g-note">${esc(r.note)}</div>` : ''}
          </div>
          <div>
            <div class="g-val">${hasW ? fmtNum(r.weight) + ' g' : '—'}</div>
            ${dW !== null && dW !== 0 ? `<div class="g-diff ${dW > 0 ? 'ok' : 'up'}">${dW > 0 ? '+' : ''}${fmtNum(dW)} g</div>` : ''}
          </div>
          <div>
            <div class="g-val">${hasL ? fmtNum(r.length) + ' cm' : '—'}</div>
            ${dL !== null && dL !== 0 ? `<div class="g-diff ${dL > 0 ? 'ok' : 'up'}">${dL > 0 ? '+' : ''}${fmtNum(dL)} cm</div>` : ''}
          </div>
          <span class="chev">›</span>
        </button>`;
      }).join('')}
    </div>
    <p class="hint" style="margin:6px 4px 0">Toque em uma linha da tabela para editar ou excluir.</p>`;
  drawChart();
};

async function saveGrowthRecord(f, existing = null) {
  const weight = num(f.weight.value), length = num(f.len.value);
  if (weight === null && length === null) { toast('Informe o peso ou o tamanho'); f.weight.focus(); return false; }
  const date = f.date.value || todayStr();
  const rec = { id: existing ? existing.id : uid(), date, weight, length, note: f.note.value.trim(), createdAt: existing ? existing.createdAt : Date.now() };
  await dbPut('growth', rec);
  state.growth = state.growth.filter((x) => x.id !== rec.id).concat(rec);
  refresh();
  toast('Medida salva');
  return true;
}

function editGrowth(id) {
  const r = id ? state.growth.find((x) => x.id === id) : null;
  const last = latestWith('weight');
  openSheet({
    title: r ? 'Editar registro' : 'Novo registro',
    body: `
      <label class="field"><span class="lbl">Data</span><input type="date" name="date" required data-label="Data" max="${todayStr()}" value="${r ? r.date : todayStr()}"></label>
      <div class="grid2">
        <label class="field"><span class="lbl">Peso (g)</span><input type="number" inputmode="decimal" step="any" min="0" name="weight" data-label="Peso" value="${r && r.weight != null ? r.weight : ''}" placeholder="${last ? fmtNum(last.weight) : 'Ex.: 850'}"></label>
        <label class="field"><span class="lbl">Comprimento (cm)</span><input type="number" inputmode="decimal" step="any" min="0" name="len" data-label="Comprimento" value="${r && r.length != null ? r.length : ''}" placeholder="Ex.: 28"></label>
      </div>
      <label class="field"><span class="lbl">Observação</span><textarea name="note" style="min-height:70px" placeholder="Ex.: pesada após mamar, consulta…">${esc(r ? r.note || '' : '')}</textarea></label>
      ${r ? '<button type="button" class="btn danger block" data-del>Excluir registro</button>' : ''}`,
    onOpen: (c) => {
      const d = $('[data-del]', c.form);
      if (d) d.addEventListener('click', async () => {
        if (await confirmDialog('Excluir registro?', `Registro de ${fmtDate(r.date)} será removido.`, 'Excluir', true)) {
          await dbDelete('growth', r.id);
          state.growth = state.growth.filter((x) => x.id !== r.id);
          c.close(); refresh(); toast('Registro excluído');
        }
      });
    },
    onSubmit: (f) => saveGrowthRecord(f, r)
  });
}

/* ====================== CARTEIRA DE SAÚDE ====================== */
const getHealth = (id) => state.health.find((r) => r.id === id);

function healthDueBadge(nextDate) {
  if (!nextDate) return '';
  const diff = Math.round((parseDate(nextDate) - parseDate(todayStr())) / 86400000);
  if (diff < 0) return `<span class="badge red">Atrasado ${plural(Math.abs(diff), 'dia', 'dias')}</span>`;
  if (diff === 0) return '<span class="badge orange">Hoje</span>';
  if (diff <= 7) return `<span class="badge orange">Em ${plural(diff, 'dia', 'dias')}</span>`;
  return `<span class="badge blue">Em ${plural(diff, 'dia', 'dias')}</span>`;
}

RENDER.saude = () => {
  const sec = $('#tab-saude');
  const head = navbar('Carteira de saúde', iconBtn('add-health', ICON.plus, 'Novo registro veterinário'));
  const upcoming = state.health
    .filter((r) => r.nextDate && !r.nextDone)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));

  if (!state.health.length) {
    sec.innerHTML = head + emptyState('🩺', 'Registre vacinas, vermífugos, antipulgas, consultas, exames e medicações da Mary Jane.',
      '<button class="btn primary" data-act="add-health">+ Novo registro veterinário</button>');
    return;
  }

  sec.innerHTML = head + `
    ${upcoming.length ? `
      <div class="section-title">Próximos retornos e doses</div>
      <div class="card flush">
        ${upcoming.map((r) => {
          const c = HCATS[r.type] || HCATS.outro;
          return `<div class="row static">
            <div class="thumb">${c.emoji}</div>
            <div class="grow">
              <div class="title">${esc(r.title)}</div>
              <div class="sub">${fmtDate(r.nextDate)} · ${healthDueBadge(r.nextDate)}</div>
            </div>
            <button type="button" class="btn sm fixed" data-act="health-renew" data-id="${r.id}">✓ Registrar</button>
          </div>`;
        }).join('')}
      </div>` : ''}
    <button type="button" class="btn primary block" style="margin-bottom:14px" data-act="add-health">+ Novo registro veterinário</button>
    <div class="field search"><input class="input" type="search" placeholder="Buscar vacina, vermífugo, vet…" value="${esc(state.healthQuery)}" data-input="health-query" aria-label="Buscar registro de saúde"></div>
    <div class="chips">
      ${[['all', 'Todos'], ...Object.entries(HCATS).map(([k, c]) => [k, c.label])].map(([k, t]) => `<button class="chip ${state.healthFilter === k ? 'on' : ''}" data-act="health-filter" data-k="${k}">${esc(t)}</button>`).join('')}
    </div>
    <div id="health-list"></div>
    <button type="button" class="btn danger block" style="margin-top:16px" data-act="health-clear">Limpar registros da carteira de saúde</button>`;
  renderHealthList();
};

function renderHealthList() {
  const el = $('#health-list');
  if (!el) return;
  const q = state.healthQuery.trim().toLowerCase();
  const birth = state.profile && state.profile.birth;
  const list = state.health
    .filter((r) => {
      if (state.healthFilter !== 'all' && r.type !== state.healthFilter) return false;
      if (!q) return true;
      return `${r.title} ${r.vet || ''} ${r.dose || ''} ${r.notes || ''}`.toLowerCase().includes(q);
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

  el.innerHTML = list.length ? `<div class="card flush">${list.map((r) => {
    const c = HCATS[r.type] || HCATS.outro;
    const subParts = [fmtDate(r.date)];
    if (r.dose) subParts.push(r.dose);
    if (r.vet) subParts.push(r.vet);
    return `<button class="row" data-act="view-health" data-id="${r.id}">
      <div class="thumb">${r.photo ? `<img alt="" src="${r.photo}">` : c.emoji}</div>
      <div class="grow">
        <div class="title">${esc(r.title)} <span class="badge ${c.badge}">${esc(c.label)}</span></div>
        <div class="sub">${esc(subParts.join(' · '))}${birth ? ` · ${esc(ageShort(birth, r.date))}` : ''}</div>
        ${r.nextDate && !r.nextDone ? `<div class="tiny" style="margin-top:3px">Próxima: ${healthDueBadge(r.nextDate)}</div>` : ''}
      </div>
      <span class="chev">›</span>
    </button>`;
  }).join('')}</div>` : '<div class="empty muted">Nenhum registro encontrado.</div>';
}

function viewHealth(id) {
  const r = getHealth(id);
  if (!r) return;
  const c = HCATS[r.type] || HCATS.outro;
  const birth = state.profile && state.profile.birth;
  openSheet({
    title: r.title, submit: null, cancel: 'Fechar',
    body: `
      ${r.photo ? `<img class="label-img" data-act="view-photo" data-kind="health" data-id="${r.id}" src="${r.photo}" alt="Comprovante de ${esc(r.title)}">` : ''}
      <div style="margin-bottom:12px"><span class="badge ${c.badge}">${c.emoji} ${esc(c.label)}</span></div>
      <dl class="kv">
        <dt>Data</dt><dd>${fmtDate(r.date)}${birth ? ` (${esc(ageShort(birth, r.date))})` : ''}</dd>
        ${r.dose ? `<dt>Dose / Lote</dt><dd>${esc(r.dose)}</dd>` : ''}
        ${r.vet ? `<dt>Veterinário / Clínica</dt><dd>${esc(r.vet)}</dd>` : ''}
        ${r.nextDate ? `<dt>Próxima dose / retorno</dt><dd>${fmtDate(r.nextDate)} ${r.nextDone ? '<span class="badge green">Concluído</span>' : healthDueBadge(r.nextDate)}</dd>` : ''}
      </dl>
      ${r.notes ? `<h3 class="section-title" style="margin-left:0">Observações</h3><div class="notes card" style="margin-bottom:14px">${esc(r.notes)}</div>` : ''}
      <div class="btns">
        ${r.nextDate && !r.nextDone ? `<button type="button" class="btn primary block" data-act="health-renew" data-id="${r.id}">✓ Registrar nova dose / retorno hoje</button>` : ''}
        <div class="btns two">
          <button type="button" class="btn block" data-act="health-edit" data-id="${r.id}">Editar</button>
          <button type="button" class="btn danger block" data-act="health-del" data-id="${r.id}">Excluir</button>
        </div>
      </div>`
  });
}

function editHealth(id = null, renewFrom = null) {
  const r = id ? getHealth(id) : null;
  const base = r || renewFrom || {};
  let photo;
  openSheet({
    title: r ? 'Editar registro' : (renewFrom ? 'Registrar nova dose' : 'Novo registro de saúde'),
    body: `
      <label class="field"><span class="lbl">Categoria</span><select name="type">
        ${Object.entries(HCATS).map(([k, c]) => `<option value="${k}" ${(base.type || 'vacina') === k ? 'selected' : ''}>${c.emoji} ${esc(c.label)}</option>`).join('')}
      </select></label>
      <label class="field"><span class="lbl">Título / Procedimento</span><input name="title" required data-label="Título" maxlength="80" value="${esc(base.title || '')}" placeholder="Ex.: Vacina V4 (1ª dose), Vermífugo…"></label>
      <div class="grid2">
        <label class="field"><span class="lbl">Data</span><input type="date" name="date" required data-label="Data" max="${todayStr()}" value="${r ? r.date : todayStr()}"></label>
        <label class="field"><span class="lbl">Próxima dose / retorno</span><input type="date" name="nextDate" value="${r ? (r.nextDate || '') : ''}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span class="lbl">Dose / Lote</span><input name="dose" maxlength="60" value="${esc(r ? (r.dose || '') : (renewFrom && renewFrom.dose ? renewFrom.dose : ''))}" placeholder="Ex.: 1ª dose · 0,5 ml"></label>
        <label class="field"><span class="lbl">Veterinário / Clínica</span><input name="vet" maxlength="80" value="${esc(base.vet || '')}" placeholder="Ex.: Dra. Ana"></label>
      </div>
      <label class="field"><span class="lbl">Observações / Receita</span><textarea name="notes" placeholder="Peso na consulta, reações, orientações do veterinário…">${esc(r ? (r.notes || '') : '')}</textarea></label>
      ${photoPickerHTML('Foto do comprovante / carimbo / receita')}`,
    onOpen: (c) => {
      photo = bindPhotoPicker(c.form, r && r.photo, '🩺', { maxDim: 1400, quality: 0.68 });
    },
    onSubmit: async (f) => {
      const rec = {
        id: r ? r.id : uid(),
        type: f.type.value,
        title: f.title.value.trim(),
        date: f.date.value || todayStr(),
        nextDate: f.nextDate.value || '',
        nextDone: r ? !!r.nextDone : false,
        dose: f.dose.value.trim(),
        vet: f.vet.value.trim(),
        notes: f.notes.value.trim(),
        photo: photo.get(),
        createdAt: r ? r.createdAt : Date.now(),
        updatedAt: Date.now()
      };
      if (r && r.nextDate !== rec.nextDate) rec.nextDone = false;
      await dbPut('health', rec);
      state.health = state.health.filter((x) => x.id !== rec.id).concat(rec);
      if (renewFrom && !renewFrom.nextDone) {
        const prev = Object.assign({}, renewFrom, { nextDone: true, updatedAt: Date.now() });
        await dbPut('health', prev);
        state.health = state.health.filter((x) => x.id !== prev.id).concat(prev);
      }
      refresh();
      toast('Registro de saúde salvo');
    }
  });
}

/* ====================== BULAS ====================== */
const kcalText = (p) => (p.category === 'medicamento' || !(p.kcalValue > 0)) ? 'Uso veterinário' : `${fmtNum(p.kcalValue, 2)} ${BASIS[p.basis].label}`;
const perUnit = (p) => p.kcalPerUnit || 0;

RENDER.bulas = () => {
  const sec = $('#tab-bulas');
  const head = navbar('Bulas', iconBtn('add-product', ICON.plus, 'Novo produto'));
  if (!state.products.length) {
    sec.innerHTML = head + emptyState('📋', 'Cadastre rações, sachês e leites com calorias, preparo e foto do rótulo.', '<button class="btn primary" data-act="add-product">Cadastrar produto</button>');
    return;
  }
  sec.innerHTML = head + `
    <div class="field search"><input class="input" type="search" placeholder="Buscar produto" value="${esc(state.prodQuery)}" data-input="prod-query" aria-label="Buscar produto"></div>
    <div class="chips">
      ${[['all', 'Todos'], ...Object.entries(CATS).map(([k, c]) => [k, c.label])].map(([k, t]) => `<button class="chip ${state.prodFilter === k ? 'on' : ''}" data-act="prod-filter" data-k="${k}">${esc(t)}</button>`).join('')}
    </div>
    <div id="prod-list"></div>`;
  renderProductList();
};

function renderProductList() {
  const q = state.prodQuery.trim().toLowerCase();
  const list = state.products
    .filter((p) => (state.prodFilter === 'all' || p.category === state.prodFilter) && (!q || p.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const el = $('#prod-list');
  if (!el) return;
  el.innerHTML = list.length ? `<div class="card flush">${list.map((p) => `
    <button class="row" data-act="view-product" data-id="${p.id}">
      <div class="thumb">${p.photo ? `<img alt="" src="${p.photo}">` : CATS[p.category].emoji}</div>
      <div class="grow"><div class="title">${esc(p.name)}</div><div class="sub">${esc(CATS[p.category].label)} · ${esc(kcalText(p))}</div></div>
      <span class="chev">›</span>
    </button>`).join('')}</div>` : '<div class="empty muted">Nenhum produto encontrado.</div>';
}

function viewProduct(id) {
  const p = getProduct(id);
  if (!p) return;
  const unit = BASIS[p.basis].unit;
  const isMed = p.category === 'medicamento';
  const opened = p.openedValue ? `${fmtNum(p.openedValue)} ${p.openedUnit === 'h' ? (p.openedValue === 1 ? 'hora' : 'horas') : (p.openedValue === 1 ? 'dia' : 'dias')}` : '—';
  const rec = (p.rec || []).slice().sort((a, b) => a.w - b.w);
  const lw = latestWith('weight');
  const currentDose = lw && rec.length ? labelRecommendation(rec, lw.weight) : null;
  openSheet({
    title: p.name, submit: null, cancel: 'Fechar',
    body: `
      ${p.photo ? `<img class="label-img" data-act="view-photo" data-kind="product" data-id="${p.id}" src="${p.photo}" alt="Rótulo de ${esc(p.name)}">` : ''}
      <div style="margin-bottom:12px"><span class="badge">${esc(CATS[p.category].label)}</span></div>
      <dl class="kv">
        ${isMed ? `<dt>Tipo</dt><dd>Uso veterinário</dd>` : `<dt>Calorias</dt><dd>${esc(kcalText(p))}</dd><dt>Energia por ${unit === 'g' ? 'grama' : 'ml'}</dt><dd>${fmtNum(perUnit(p), 3)} kcal</dd>`}
        <dt>Validade após aberto</dt><dd>${esc(opened)}</dd>
      </dl>
      ${currentDose ? `<div class="result" style="margin-bottom:14px"><div class="muted small">Estimativa para o peso atual (${fmtNum(lw.weight)} g)</div><div class="big">${fmtNum(currentDose.q, 2)} ${unit}${isMed ? '' : '/dia'}</div></div>` : ''}
      ${p.prep ? `<h3 class="section-title" style="margin-left:0">${isMed ? 'Bula / Posologia' : 'Preparo / diluição'}</h3><div class="notes card" style="margin-bottom:14px">${esc(p.prep)}</div>` : ''}
      ${rec.length ? `<h3 class="section-title" style="margin-left:0">${isMed ? 'Posologia por peso' : 'Recomendação da bula'}</h3><table class="tbl"><tr><th>Peso</th><th style="text-align:right">${isMed ? 'Dose' : 'Quantidade/dia'}</th></tr>${rec.map((r) => `<tr><td>${fmtNum(r.w)} g</td><td style="text-align:right">${fmtNum(r.q, 2)} ${unit}</td></tr>`).join('')}</table>` : ''}
      <div class="btns">
        ${isMed
          ? `<button type="button" class="btn primary block" data-act="prod-to-health" data-id="${p.id}">🩺 Registrar aplicação na Saúde</button>`
          : `<button type="button" class="btn primary block" data-act="prod-use" data-id="${p.id}">Usar na calculadora</button>`}
        <div class="btns two"><button type="button" class="btn block" data-act="prod-edit" data-id="${p.id}">Editar</button>
        <button type="button" class="btn danger block" data-act="prod-del" data-id="${p.id}">Excluir</button></div>
      </div>`
  });
}

function editProduct(id) {
  const p = id ? getProduct(id) : null;
  let photo;
  const recRow = (r = {}) => `<div class="rec-row"><input type="number" inputmode="decimal" step="any" min="0" placeholder="Peso (g)" data-rw value="${r.w ?? ''}"><input type="number" inputmode="decimal" step="any" min="0" placeholder="Qtd (${BASIS[(p && p.basis) || '100g'].unit})" data-rq value="${r.q ?? ''}"><button type="button" class="iconbtn" data-rdel aria-label="Remover linha">✕</button></div>`;
  openSheet({
    title: p ? 'Editar produto' : 'Novo produto',
    body: `
      <label class="field"><span class="lbl">Nome</span><input name="pname" required data-label="Nome" maxlength="80" value="${esc(p ? p.name : '')}" placeholder="Ex.: Ração Filhotes 1 kg"></label>
      <label class="field"><span class="lbl">Categoria</span><select name="category">${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${p && p.category === k ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
      <div class="grid2">
        <label class="field"><span class="lbl">Calorias (0 para remédio)</span><input type="number" inputmode="decimal" step="any" min="0" name="kcal" data-label="Calorias" value="${p && p.kcalValue != null ? p.kcalValue : ''}" placeholder="Ex.: 410"></label>
        <label class="field"><span class="lbl">Unidade / Referência</span><select name="basis">${Object.entries(BASIS).map(([k, b]) => `<option value="${k}" ${p && p.basis === k ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}</select></label>
      </div>
      <p class="hint" style="margin:-6px 0 14px">Leite em pó: informe kcal por ml já diluído. Medicações/vermífugos: pode deixar calorias em 0 ou vazio.</p>
      <label class="field"><span class="lbl">Instruções de preparo / posologia</span><textarea name="prep" placeholder="Ex.: 1 colher-medida rasa para 30 ml de água a 40 °C…">${esc(p ? p.prep || '' : '')}</textarea></label>
      <div class="field"><span class="lbl">Validade após aberto</span>
        <div class="inline"><input type="number" inputmode="decimal" step="any" min="0" name="openedValue" aria-label="Validade após aberto" value="${p && p.openedValue ? p.openedValue : ''}" placeholder="Ex.: 3">
        <select name="openedUnit" class="fixed"><option value="d" ${!p || p.openedUnit !== 'h' ? 'selected' : ''}>dias</option><option value="h" ${p && p.openedUnit === 'h' ? 'selected' : ''}>horas</option></select></div></div>
      <div class="field"><span class="lbl">Recomendação da bula por peso (opcional)</span>
        <div id="rec-rows">${((p && p.rec) || []).map(recRow).join('')}</div>
        <button type="button" class="btn sm" data-addrec>+ Adicionar faixa de peso</button>
        <p class="hint">Quantidade diária ou dose (g ou ml) indicada na bula para cada peso. O app interpola entre as faixas.</p></div>
      ${photoPickerHTML('Foto do rótulo / bula')}
      `,
    onOpen: (c) => {
      photo = bindPhotoPicker(c.form, p && p.photo, '🏷️', { maxDim: 1400, quality: 0.68 });
      const rows = $('#rec-rows', c.form);
      $('[data-addrec]', c.form).addEventListener('click', () => { rows.insertAdjacentHTML('beforeend', recRow()); });
      rows.addEventListener('click', (e) => { const b = e.target.closest('[data-rdel]'); if (b) b.closest('.rec-row').remove(); });
    },
    onSubmit: async (f) => {
      const basis = f.basis.value;
      const kcalValue = num(f.kcal.value) ?? 0;
      const rec = $$('.rec-row', f).map((r) => ({ w: num($('[data-rw]', r).value), q: num($('[data-rq]', r).value) })).filter((r) => r.w > 0 && r.q > 0);
      const prod = {
        id: p ? p.id : uid(), name: f.pname.value.trim(), category: f.category.value,
        basis, kcalValue, kcalPerUnit: kcalValue / BASIS[basis].div,
        prep: f.prep.value.trim(), openedValue: num(f.openedValue.value), openedUnit: f.openedUnit.value,
        rec, photo: photo.get(), createdAt: p ? p.createdAt : Date.now(), updatedAt: Date.now()
      };
      await dbPut('products', prod);
      state.products = state.products.filter((x) => x.id !== prod.id).concat(prod);
      refresh();
      toast('Produto salvo');
    }
  });
}

/* ====================== ALIMENTAÇÃO ====================== */
RENDER.alimentacao = () => {
  const sec = $('#tab-alimentacao');
  sec.innerHTML = navbar('Alimentação') + `
    <div class="seg"><button type="button" class="${state.feedView === 'calc' ? 'on' : ''}" data-act="feed-view" data-v="calc">Calculadora</button>
    <button type="button" class="${state.feedView === 'diary' ? 'on' : ''}" data-act="feed-view" data-v="diary">Diário</button></div>
    <div id="feed-body"></div>`;
  if (state.feedView === 'calc') renderCalc(); else renderDiary();
};

function calcPlan() {
  const c = state.calc;
  const p = getProduct(c.productId);
  if (!p) return { error: 'Selecione um produto da biblioteca de bulas.' };
  const kpu = perUnit(p);
  const unit = BASIS[p.basis].unit;
  const meals = Math.max(1, Math.round(c.meals) || 1);
  let amount = null, note = '';
  if (c.mode === 'amount') {
    amount = num(c.value);
  } else if (c.mode === 'kcal') {
    const k = num(c.value);
    if (k && !(kpu > 0)) return { error: 'Este produto está sem calorias cadastradas.' };
    amount = k && kpu ? k / kpu : null;
  } else {
    const w = num(c.weight) ?? (latestWith('weight') || {}).weight;
    if (!(w > 0)) return { error: 'Informe o peso atual (ou registre uma pesagem).' };
    if (!(p.rec && p.rec.length)) return { error: 'Este produto não tem tabela de recomendação. Edite a bula para adicionar.' };
    const r = labelRecommendation(p.rec, w);
    amount = r ? r.q : null;
    note = r && r.clamped ? 'Peso fora da tabela da bula: usando a faixa mais próxima.' : `Recomendação da bula para ${fmtNum(w)} g.`;
  }
  if (!(amount > 0)) return { error: 'Informe a meta diária para calcular.' };
  return { p, unit, kpu, meals, amount, kcal: amount * kpu, perMeal: amount / meals, kcalMeal: (amount / meals) * kpu, note };
}

function renderCalc() {
  const c = state.calc;
  const body = $('#feed-body');
  const foods = state.products.filter((x) => x.category !== 'medicamento');
  if (!foods.length) {
    body.innerHTML = emptyState('🥣', 'Cadastre ao menos um alimento na aba Bulas para usar a calculadora.', '<button class="btn primary" data-act="goto-bulas">Ir para Bulas</button>');
    return;
  }
  const p = getProduct(c.productId);
  const unit = p ? BASIS[p.basis].unit : 'g/ml';
  const est = energyEstimate();
  const lw = latestWith('weight');
  body.innerHTML = `
    <div class="card">
      <label class="field"><span class="lbl">Produto</span>
        <select data-change="calc-product"><option value="">Selecione…</option>
        ${foods.slice().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((x) => `<option value="${x.id}" ${x.id === c.productId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <div class="seg">
        ${[['amount', `Meta (${unit})`], ['kcal', 'Meta (kcal)'], ['label', 'Bula']].map(([k, t]) => `<button type="button" class="${c.mode === k ? 'on' : ''}" data-act="calc-mode" data-m="${k}">${esc(t)}</button>`).join('')}
      </div>
      ${c.mode === 'label'
        ? `<label class="field"><span class="lbl">Peso atual (g)</span><input type="number" inputmode="decimal" step="any" min="0" data-input="calc-weight" value="${esc(c.weight)}" placeholder="${lw ? fmtNum(lw.weight) + ' (último registro)' : 'Ex.: 850'}"></label>`
        : `<label class="field"><span class="lbl">Meta diária (${c.mode === 'kcal' ? 'kcal' : unit})</span><input type="number" inputmode="decimal" step="any" min="0" data-input="calc-value" value="${esc(c.value)}" placeholder="${c.mode === 'kcal' ? 'Ex.: 200' : 'Ex.: 120'}"></label>
           ${c.mode === 'kcal' && est ? `<p class="hint" style="margin:-6px 0 12px">Estimativa geral para o peso/idade atuais: ~${est} kcal/dia. <button type="button" class="btn sm" data-act="use-estimate" data-v="${est}">Usar</button><br>Apenas referência — confirme sempre com o veterinário.</p>` : ''}`}
      <div class="field"><span class="lbl">Refeições por dia</span>
        <div class="stepper"><button type="button" data-act="meals-minus" aria-label="Menos">−</button><output id="meals-out">${c.meals}</output><button type="button" data-act="meals-plus" aria-label="Mais">+</button></div></div>
      <div id="calc-result"></div>
      <button class="btn primary block" data-act="gen-meals">Gerar refeições de ${state.diaryDate === todayStr() ? 'hoje' : fmtDate(state.diaryDate)}</button>
      <p class="hint">As refeições são criadas no Diário, distribuídas entre 07:00 e 22:00. Ajuste horários e quantidades depois.</p>
    </div>`;
  updateCalcResult();
}

function updateCalcResult() {
  const el = $('#calc-result');
  if (!el) return;
  const r = calcPlan();
  if (r.error) { el.innerHTML = `<div class="result"><span class="muted small">${esc(r.error)}</span></div>`; return; }
  el.innerHTML = `<div class="result">
    <div class="muted small">Total por dia</div><div class="big">${fmtNum(r.amount)} ${r.unit}</div>
    <div class="line"><span>Energia diária</span><b>${fmtNum(r.kcal, 0)} kcal</b></div>
    <div class="line"><span>Por refeição (${r.meals}×)</span><b>${fmtNum(round1(r.perMeal))} ${r.unit} · ${fmtNum(r.kcalMeal, 0)} kcal</b></div>
    ${r.note ? `<div class="hint">${esc(r.note)}</div>` : ''}</div>`;
}

const genTimes = (n) => {
  if (n === 1) return ['08:00'];
  const start = 7 * 60, end = 22 * 60, step = (end - start) / (n - 1);
  return Array.from({ length: n }, (_, i) => { const m = Math.round((start + i * step) / 5) * 5; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; });
};

async function generateMeals() {
  const r = calcPlan();
  if (r.error) { toast(r.error, 3000); return; }
  const date = state.diaryDate;
  const existing = state.feedings.filter((f) => f.date === date).length;
  if (existing && !(await confirmDialog('Já existem refeições', `Há ${plural(existing, 'refeição', 'refeições')} em ${fmtDate(date)}. Adicionar mais ${r.meals}?`, 'Adicionar'))) return;
  const times = genTimes(r.meals);
  const recs = times.map((time) => ({
    id: uid(), date, time, productId: r.p.id, productName: r.p.name, unit: r.unit, kcalPerUnit: r.kpu,
    planned: round1(r.perMeal), offered: null, consumed: null, note: '', createdAt: Date.now()
  }));
  await dbRun('feedings', 'readwrite', (t) => { recs.forEach((x) => t.objectStore('feedings').put(x)); });
  state.feedings.push(...recs);
  state.feedView = 'diary';
  refresh();
  toast(`${plural(recs.length, 'refeição criada', 'refeições criadas')}`);
}

function renderDiary() {
  const body = $('#feed-body');
  const date = state.diaryDate;
  const list = state.feedings.filter((f) => f.date === date).sort((a, b) => a.time.localeCompare(b.time) || a.createdAt - b.createdAt);
  const kcal = (key) => list.reduce((s, f) => s + ((f[key] || 0) * (f.kcalPerUnit || 0)), 0);
  const plannedK = kcal('planned'), offeredK = kcal('offered'), consumedK = kcal('consumed');
  const byUnit = {};
  list.forEach((f) => { const u = byUnit[f.unit] = byUnit[f.unit] || { off: 0, con: 0 }; u.off += f.offered || 0; u.con += f.consumed || 0; });
  const done = list.filter((f) => f.consumed !== null && f.consumed !== undefined).length;
  const pct = plannedK > 0 ? Math.min(100, Math.round((consumedK / plannedK) * 100)) : 0;
  const amt = (v, u) => (v === null || v === undefined) ? '—' : `${fmtNum(v)} ${u}`;

  body.innerHTML = `
    <div class="datenav">
      <button class="iconbtn" data-act="day-prev" aria-label="Dia anterior">${ICON.left}</button>
      <input type="date" class="input" data-change="diary-date" value="${date}" aria-label="Data do diário">
      <button class="iconbtn" data-act="day-next" aria-label="Próximo dia">${ICON.right}</button>
    </div>
    <p class="muted small" style="text-align:center;margin:-6px 0 12px;text-transform:capitalize">${esc(fmtDateLong(date))}${date === todayStr() ? ' · hoje' : ''}</p>
    ${list.length ? `<div class="card">
      <h3>Resumo do dia</h3>
      <div class="stats">
        <div class="stat"><b>${fmtNum(consumedK, 0)}</b><span>kcal comidas</span></div>
        <div class="stat"><b>${fmtNum(plannedK, 0)}</b><span>kcal meta</span></div>
        <div class="stat"><b>${done}/${list.length}</b><span>refeições</span></div>
      </div>
      <div class="progress ${pct >= 100 ? 'green' : ''}"><i style="width:${pct}%"></i></div>
      <div class="hint">${Object.entries(byUnit).map(([u, v]) => `Oferecido ${fmtNum(v.off)} ${u} · consumido ${fmtNum(v.con)} ${u}`).join('<br>')}${offeredK ? `<br>Oferecido: ${fmtNum(offeredK, 0)} kcal` : ''}</div>
    </div>
    <div class="card flush">${list.map((f) => {
      const ratio = f.offered > 0 && f.consumed !== null && f.consumed !== undefined ? f.consumed / f.offered : null;
      return `<div class="meal">
        <div class="top"><div><span class="time">${esc(f.time)}</span> ${ratio !== null ? `<span class="badge ${ratio >= .9 ? 'green' : ratio >= .5 ? 'orange' : ''}">${Math.round(ratio * 100)}%</span>` : ''}</div>
          <button class="btn sm gray" data-act="edit-meal" data-id="${f.id}">Editar</button></div>
        <div class="muted small">${esc(f.productName)}</div>
        <div class="nums"><div><b>${amt(f.planned, f.unit)}</b><span>Planejado</span></div><div><b>${amt(f.offered, f.unit)}</b><span>Oferecido</span></div><div><b>${amt(f.consumed, f.unit)}</b><span>Consumido</span></div></div>
        ${f.note ? `<div class="muted small" style="margin-top:8px">📝 ${esc(f.note)}</div>` : ''}
        ${(f.consumed === null || f.consumed === undefined) && f.planned > 0 ? `<div class="acts"><button class="btn sm" data-act="ate-all" data-id="${f.id}">✓ Ofereci e comeu tudo</button></div>` : ''}
      </div>`; }).join('')}</div>`
    : emptyState('🍽️', 'Sem refeições neste dia. Use a calculadora para gerar ou adicione manualmente.')}
    <button class="btn block" data-act="add-meal">+ Adicionar refeição avulsa</button>`;
}

function editMeal(id) {
  const f = id ? state.feedings.find((x) => x.id === id) : null;
  if (!f && !state.products.length) { toast('Cadastre um produto antes'); return; }
  const now = new Date();
  const options = state.products.filter((x) => x.category !== 'medicamento' || (f && f.productId === x.id));
  if (!f && !options.length) { toast('Cadastre um alimento antes'); return; }
  const missing = f && !getProduct(f.productId);
  openSheet({
    title: f ? 'Editar refeição' : 'Nova refeição',
    body: `
      <div class="grid2">
        <label class="field"><span class="lbl">Data</span><input type="date" name="date" required data-label="Data" value="${f ? f.date : state.diaryDate}"></label>
        <label class="field"><span class="lbl">Horário</span><input type="time" name="time" required data-label="Horário" value="${f ? f.time : pad(now.getHours()) + ':' + pad(now.getMinutes())}"></label>
      </div>
      <label class="field"><span class="lbl">Produto</span><select name="product" required data-label="Produto">
        ${missing ? `<option value="${esc(f.productId)}" selected>${esc(f.productName)} (excluído)</option>` : ''}
        ${options.map((x) => `<option value="${x.id}" ${(f ? f.productId : state.calc.productId) === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <div class="grid3">
        <label class="field"><span class="lbl">Planejado</span><input type="number" inputmode="decimal" step="any" min="0" name="planned" value="${f && f.planned != null ? f.planned : ''}"></label>
        <label class="field"><span class="lbl">Oferecido</span><input type="number" inputmode="decimal" step="any" min="0" name="offered" value="${f && f.offered != null ? f.offered : ''}"></label>
        <label class="field"><span class="lbl">Consumido</span><input type="number" inputmode="decimal" step="any" min="0" name="consumed" value="${f && f.consumed != null ? f.consumed : ''}"></label>
      </div>
      <p class="hint" id="meal-unit" style="margin:-6px 0 14px"></p>
      <label class="field"><span class="lbl">Observação</span><textarea name="note" style="min-height:70px" placeholder="Ex.: comeu devagar, vomitou…">${esc(f ? f.note || '' : '')}</textarea></label>
      ${f ? '<button type="button" class="btn danger block" data-del>Excluir refeição</button>' : ''}`,
    onOpen: (c) => {
      const sel = c.form.product, hint = $('#meal-unit', c.form);
      const upd = () => {
        const p = getProduct(sel.value);
        const u = p ? BASIS[p.basis].unit : (f ? f.unit : 'g');
        hint.textContent = `Quantidades em ${u}${p ? ` · ${fmtNum(perUnit(p), 3)} kcal por ${u}` : ''}`;
      };
      sel.addEventListener('change', upd); upd();
      const d = $('[data-del]', c.form);
      if (d) d.addEventListener('click', async () => {
        if (await confirmDialog('Excluir refeição?', `${f.time} · ${f.productName}`, 'Excluir', true)) {
          await dbDelete('feedings', f.id);
          state.feedings = state.feedings.filter((x) => x.id !== f.id);
          c.close(); refresh(); toast('Refeição excluída');
        }
      });
    },
    onSubmit: async (form) => {
      const p = getProduct(form.product.value);
      const keep = f && f.productId === form.product.value;
      const rec = {
        id: f ? f.id : uid(), date: form.date.value, time: form.time.value, productId: form.product.value,
        productName: keep ? f.productName : (p ? p.name : ''), unit: keep ? f.unit : (p ? BASIS[p.basis].unit : 'g'),
        kcalPerUnit: keep ? f.kcalPerUnit : (p ? perUnit(p) : 0),
        planned: num(form.planned.value), offered: num(form.offered.value), consumed: num(form.consumed.value),
        note: form.note.value.trim(), createdAt: f ? f.createdAt : Date.now()
      };
      await dbPut('feedings', rec);
      state.feedings = state.feedings.filter((x) => x.id !== rec.id).concat(rec);
      state.diaryDate = rec.date;
      state.feedView = 'diary';
      refresh();
      toast('Refeição salva');
    }
  });
}

/* ====================== AJUSTES / BACKUP ====================== */
const getTheme = () => localStorage.getItem('theme') || 'auto';
const lastBackup = () => localStorage.getItem('lastBackup');

RENDER.ajustes = () => {
  const sec = $('#tab-ajustes');
  const theme = getTheme();
  const photos = state.products.filter((p) => p.photo).length + state.health.filter((h) => h.photo).length + (state.profile && state.profile.photo ? 1 : 0);
  const lb = lastBackup();
  sec.innerHTML = navbar('Ajustes') + `
    <div class="section-title">Aparência</div>
    <div class="card"><div class="seg" style="margin:0">
      ${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([k, t]) => `<button type="button" class="${theme === k ? 'on' : ''}" data-act="theme" data-v="${k}">${t}</button>`).join('')}</div></div>

    <div class="section-title">Backup dos dados</div>
    <div class="card">
      <p class="small muted" style="margin-bottom:12px">Tudo fica salvo só neste aparelho (IndexedDB). Faça backups com frequência — o backup inclui o perfil, as pesagens, a carteira de saúde, as bulas, as refeições e todas as fotos comprimidas.</p>
      <div class="kv" style="margin-bottom:12px"><dt>Crescimento</dt><dd>${plural(state.growth.length, 'registro', 'registros')}</dd><dt>Carteira de saúde</dt><dd>${plural(state.health.length, 'registro', 'registros')}</dd><dt>Bulas</dt><dd>${state.products.length}</dd><dt>Refeições</dt><dd>${state.feedings.length}</dd><dt>Fotos</dt><dd>${photos}</dd><dt>Último backup</dt><dd>${lb ? new Date(Number(lb)).toLocaleString('pt-BR') : 'nunca'}</dd></div>
      <div class="btns">
        <button class="btn primary block" data-act="export">Exportar Backup (.json)</button>
        <label class="btn block">Importar Backup (.json)<input type="file" accept="application/json,.json" data-change="import-file"></label>
        <button class="btn gray block" data-act="load-seed">Restaurar dados da Mary Jane</button>
      </div>
    </div>

    <div class="section-title">Armazenamento</div>
    <div class="card"><div class="kv" style="margin:0"><dt>Em uso</dt><dd id="st-usage">…</dd><dt>Proteção contra limpeza</dt><dd id="st-persist">…</dd></div>
      <p class="hint">No iPhone, instale o app na Tela de Início para que o Safari não apague os dados após alguns dias sem uso.</p></div>

    ${isStandalone() ? '' : `<div class="section-title">Instalar no iPhone</div>
    <div class="card small">Abra esta página no <b>Safari</b>, toque em <b>Compartilhar</b> (□↑) e depois em <b>Adicionar à Tela de Início</b>.</div>`}

    <div class="section-title">Zona de risco</div>
    <div class="card"><button class="btn danger block" data-act="wipe">Apagar todos os dados</button></div>

    <div class="section-title">Sobre</div>
    <div class="card"><div class="kv" style="margin-bottom:12px"><dt>Versão</dt><dd>${APP_VERSION}</dd><dt>Modo</dt><dd>${isStandalone() ? 'App instalado' : 'Navegador'}</dd></div>
      <button class="btn block" data-act="check-update">Buscar atualização</button></div>`;
  storageInfo();
};

async function storageInfo() {
  const u = $('#st-usage'), p = $('#st-persist');
  if (!u) return;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      u.textContent = e.usage > 1048576 ? (e.usage / 1048576).toFixed(1) + ' MB' : Math.round(e.usage / 1024) + ' KB';
    } else u.textContent = 'indisponível';
    if (navigator.storage && navigator.storage.persisted) {
      const ok = await navigator.storage.persisted();
      p.textContent = ok ? 'Ativa' : 'Não garantida';
    } else p.textContent = 'indisponível';
  } catch (e) { u.textContent = '—'; p.textContent = '—'; }
}

async function collectBackup() {
  const data = {};
  for (const s of STORES) data[s] = await dbAll(s);
  return { app: BACKUP_FORMAT, version: 1, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data };
}

async function exportBackup() {
  const backup = await collectBackup();
  const json = JSON.stringify(backup);
  const name = `gatinha-backup-${todayStr()}.json`;
  const blob = new Blob([json], { type: 'application/json' });
  let done = false;
  if (isIOS() && navigator.canShare && window.File) {
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Backup Minha Gatinha' });
        done = true;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  if (!done) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  localStorage.setItem('lastBackup', String(Date.now()));
  toast('Backup exportado');
  if (state.tab === 'ajustes') refresh();
}

async function importBackup(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch (e) { toast('Arquivo inválido (não é JSON)'); return; }
  if (!obj || obj.app !== BACKUP_FORMAT || !obj.data || typeof obj.data !== 'object') { toast('Este arquivo não é um backup do app'); return; }
  const data = {};
  for (const s of STORES) data[s] = Array.isArray(obj.data[s]) ? obj.data[s] : [];
  const total = data.growth.length + data.products.length + data.feedings.length + data.health.length + data.profile.length;
  const when = obj.exportedAt ? new Date(obj.exportedAt).toLocaleString('pt-BR') : 'data desconhecida';
  const choice = await choiceDialog('Importar backup', `Backup de ${when}\n${total} registros encontrados.\n\nSubstituir apaga os dados atuais; Mesclar mantém os atuais e adiciona/atualiza os do arquivo.`, [
    { label: 'Mesclar com os dados atuais', value: 'merge', cls: 'primary' },
    { label: 'Substituir tudo', value: 'replace', cls: 'danger' },
    { label: 'Cancelar', value: null, cls: 'gray' }
  ]);
  if (!choice) return;
  await applyBackupData(obj, choice);
  closeAllOverlays();
  toast('Backup importado com sucesso', 3000);
  go(state.tab, true);
}

async function loadSeedManual() {
  if (!(await confirmDialog('Carregar dados da Mary Jane?', 'Adiciona/atualiza o perfil da Mary Jane, o registro de 280 g / 20 cm e as duas bulas sem apagar outros registros.', 'Carregar'))) return;
  try {
    const res = await fetch('./seed.json');
    if (!res.ok) throw new Error('Arquivo seed.json não encontrado');
    const obj = await res.json();
    await applyBackupData(obj, 'merge');
    localStorage.setItem('seeded', '1');
    toast('Dados carregados');
    go('perfil');
  } catch (e) {
    toast('Erro: ' + (e.message || e));
  }
}

async function wipeAll() {
  if (!(await confirmDialog('Apagar tudo?', 'Perfil, pesagens, bulas, refeições e fotos serão removidos deste aparelho. Exporte um backup antes.', 'Apagar tudo', true))) return;
  await dbRun(STORES, 'readwrite', (t) => { STORES.forEach((s) => t.objectStore(s).clear()); });
  localStorage.setItem('seeded', '1');
  state.profile = null; state.growth = []; state.products = []; state.feedings = []; state.health = [];
  state.calc = { productId: '', mode: 'amount', value: '', weight: '', meals: 5 };
  refresh();
  toast('Dados apagados');
}

function setTheme(v) {
  if (v === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', v);
  if (v === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', v);
  refresh();
}

/* ---------------------- ações (delegação de eventos) ---------------------- */
const ACT = {
  'edit-profile': () => editProfile(),
  'view-photo': (el) => {
    if (el.dataset.kind === 'profile') { if (state.profile && state.profile.photo) viewImage(state.profile.photo); }
    else if (el.dataset.kind === 'health') { const r = getHealth(el.dataset.id); if (r && r.photo) viewImage(r.photo); }
    else { const p = getProduct(el.dataset.id); if (p && p.photo) viewImage(p.photo); }
  },
  'add-growth': () => editGrowth(),
  'edit-growth': (el) => editGrowth(el.dataset.id),
  'chart-mode': (el) => { state.chartMode = el.dataset.mode; refresh(); },
  'add-health': () => editHealth(),
  'view-health': (el) => viewHealth(el.dataset.id),
  'health-filter': (el) => { state.healthFilter = el.dataset.k; refresh(); },
  'health-edit': (el) => { closeAllOverlays(); editHealth(el.dataset.id); },
  'health-renew': (el) => { const r = getHealth(el.dataset.id); closeAllOverlays(); editHealth(null, r); },
  'health-del': async (el) => {
    const r = getHealth(el.dataset.id);
    if (!r || !(await confirmDialog('Excluir registro?', `“${r.title}” será removido da carteira de saúde.`, 'Excluir', true))) return;
    await dbDelete('health', r.id);
    state.health = state.health.filter((x) => x.id !== r.id);
    closeAllOverlays(); refresh(); toast('Registro excluído');
  },
  'health-clear': async () => {
    if (!state.health.length) return;
    if (!(await confirmDialog('Limpar carteira de saúde?', `Todos os ${plural(state.health.length, 'registro', 'registros')} da aba Saúde serão removidos.`, 'Limpar tudo', true))) return;
    await dbRun('health', 'readwrite', (t) => { t.objectStore('health').clear(); });
    state.health = [];
    refresh();
    toast('Registros de saúde limpos');
  },
  'add-product': () => editProduct(),
  'view-product': (el) => viewProduct(el.dataset.id),
  'prod-filter': (el) => { state.prodFilter = el.dataset.k; refresh(); },
  'prod-edit': (el) => { closeAllOverlays(); editProduct(el.dataset.id); },
  'prod-to-health': (el) => {
    const p = getProduct(el.dataset.id);
    if (!p) return;
    const lw = latestWith('weight');
    const r = lw && p.rec && p.rec.length ? labelRecommendation(p.rec, lw.weight) : null;
    const unit = BASIS[p.basis].unit;
    const dose = r ? `${fmtNum(r.q, 2)} ${unit} (${fmtNum(lw.weight)} g)` : '';
    const isVerm = /verm/i.test(p.name);
    closeAllOverlays();
    go('saude');
    editHealth(null, { type: isVerm ? 'vermifugo' : 'medicamento', title: p.name, dose });
  },
  'prod-del': async (el) => {
    const p = getProduct(el.dataset.id);
    if (!p || !(await confirmDialog('Excluir produto?', `“${p.name}” será removido. As refeições já registradas continuam no diário.`, 'Excluir', true))) return;
    await dbDelete('products', p.id);
    state.products = state.products.filter((x) => x.id !== p.id);
    if (state.calc.productId === p.id) { state.calc.productId = ''; saveCalc(); }
    closeAllOverlays(); refresh(); toast('Produto excluído');
  },
  'prod-use': (el) => {
    state.calc.productId = el.dataset.id; saveCalc();
    state.feedView = 'calc'; closeAllOverlays(); go('alimentacao');
  },
  'goto-bulas': () => go('bulas'),
  'feed-view': (el) => { state.feedView = el.dataset.v; refresh(); },
  'calc-mode': (el) => { state.calc.mode = el.dataset.m; saveCalc(); refresh(); },
  'use-estimate': (el) => { state.calc.value = el.dataset.v; saveCalc(); refresh(); },
  'meals-minus': () => { state.calc.meals = Math.max(1, (state.calc.meals || 1) - 1); $('#meals-out').textContent = state.calc.meals; saveCalc(); updateCalcResult(); },
  'meals-plus': () => { state.calc.meals = Math.min(24, (state.calc.meals || 1) + 1); $('#meals-out').textContent = state.calc.meals; saveCalc(); updateCalcResult(); },
  'gen-meals': () => generateMeals(),
  'day-prev': () => { state.diaryDate = addDays(state.diaryDate, -1); refresh(); },
  'day-next': () => { state.diaryDate = addDays(state.diaryDate, 1); refresh(); },
  'add-meal': () => editMeal(),
  'edit-meal': (el) => editMeal(el.dataset.id),
  'ate-all': async (el) => {
    const f = state.feedings.find((x) => x.id === el.dataset.id);
    if (!f) return;
    f.offered = f.offered ?? f.planned;
    f.consumed = f.offered;
    await dbPut('feedings', f);
    refresh();
  },
  'theme': (el) => setTheme(el.dataset.v),
  'export': () => exportBackup(),
  'load-seed': () => loadSeedManual(),
  'wipe': () => wipeAll(),
  'check-update': async () => {
    if (!('serviceWorker' in navigator)) { toast('Atualização automática indisponível'); return; }
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) { toast('Service Worker não registrado'); return; }
    await reg.update();
    toast('Verificação concluída. Se houver novidade, reabra o app.', 3000);
  }
};
const CHG = {
  'calc-product': (el) => { state.calc.productId = el.value; saveCalc(); renderCalc(); },
  'diary-date': (el) => { if (el.value) { state.diaryDate = el.value; refresh(); } },
  'import-file': async (el) => { const f = el.files && el.files[0]; if (f) await importBackup(f); el.value = ''; }
};
const INP = {
  'prod-query': (el) => { state.prodQuery = el.value; renderProductList(); },
  'health-query': (el) => { state.healthQuery = el.value; renderHealthList(); },
  'calc-value': (el) => { state.calc.value = el.value; saveCalc(); updateCalcResult(); },
  'calc-weight': (el) => { state.calc.weight = el.value; saveCalc(); updateCalcResult(); }
};

document.addEventListener('click', async (e) => {
  const go_ = e.target.closest('[data-go]');
  if (go_) { go(go_.dataset.go); return; }
  const t = e.target.closest('[data-act]');
  if (!t || !ACT[t.dataset.act]) return;
  try { await ACT[t.dataset.act](t, e); } catch (err) { console.error(err); toast('Erro: ' + (err.message || err)); }
});
document.addEventListener('change', async (e) => {
  const t = e.target.closest('[data-change]');
  if (t && CHG[t.dataset.change]) { try { await CHG[t.dataset.change](t, e); } catch (err) { console.error(err); toast('Erro: ' + (err.message || err)); } }
});
document.addEventListener('input', (e) => {
  const t = e.target.closest('[data-input]');
  if (t && INP[t.dataset.input]) INP[t.dataset.input](t, e);
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-submit="quick-growth"]');
  if (!f) return;
  e.preventDefault();
  try { await saveGrowthRecord(f); } catch (err) { console.error(err); toast('Erro: ' + (err.message || err)); }
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener && window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.tab === 'crescimento') drawChart(); });

/* ---------------------- inicialização ---------------------- */
async function init() {
  try {
    db = await openDB();
    await loadState();
    await seedIfEmpty();
  } catch (err) {
    console.error(err);
    $('#tab-perfil').innerHTML = '<div class="card empty"><div class="emoji">⚠️</div><p>Não foi possível abrir o armazenamento local (IndexedDB). Verifique se o modo de navegação privada está desativado.</p></div>';
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  go('perfil');

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((e) => console.warn('SW:', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) toast('App atualizado! Reabra para usar a nova versão.', 4000); });
  }
}
init();
})();
