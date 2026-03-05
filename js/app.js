// DragonSpeaker app.js (offline file:// friendly)
// Данные подгружаются через <script src="data/*.js"> и доступны в window.DS_DATA

const state = {
  cache: new Map(),
  activeTab: 'hsk1',
  hanzi10k: { list: null, pageSize: 200, shown: 0, filtered: null, query: '' },
  sections: {},
  tests: {
    translation: { list: [], score: 0, total: 0 },
    pinyin: { list: [], score: 0, total: 0 }
  }
};


// ===== Release helpers =====
const APP_VERSION = '1.0.0';
const TOTAL_ALL_FALLBACK = 2662;

// Basic HTML escape (prevents accidental HTML injection from dataset strings)
function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Toast notifications (non-blocking UI feedback)
function showToast(message, opts = {}) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;

  const type = opts.type || 'info'; // info | success | error
  const title = opts.title || '';
  const timeout = (typeof opts.timeout === 'number') ? opts.timeout : 2600;

  // limit number of toasts
  while (stack.children.length >= 3) {
    stack.removeChild(stack.firstElementChild);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', 'status');

  const icon = document.createElement('div');
  icon.className = 'toast__icon';
  icon.textContent = type === 'success' ? '✅' : (type === 'error' ? '⚠️' : 'ℹ️');

  const body = document.createElement('div');
  body.className = 'toast__body';

  if (title) {
    const t = document.createElement('div');
    t.className = 'toast__title';
    t.textContent = title;
    body.appendChild(t);
  }

  const msg = document.createElement('div');
  msg.className = 'toast__msg';
  msg.textContent = String(message || '');
  body.appendChild(msg);

  const close = document.createElement('button');
  close.className = 'toast__close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Закрыть');
  close.textContent = '×';

  const remove = () => {
    if (!toast.isConnected) return;
    toast.style.animation = 'toastOut 180ms ease-in forwards';
    setTimeout(() => { try { toast.remove(); } catch(e){} }, 190);
  };
  close.addEventListener('click', remove);

  toast.appendChild(icon);
  toast.appendChild(body);
  toast.appendChild(close);
  stack.appendChild(toast);

  if (timeout > 0) setTimeout(remove, timeout);
}

// Update <meta name="theme-color"> for PWA/mobile browser UI
function syncThemeColorMeta(appliedTheme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  meta.setAttribute('content', appliedTheme === 'night' ? '#05060a' : '#f6f1e4');
}

// Make a div/span behave like a button for keyboard users
function makePressable(el, onPress) {
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
  if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPress?.();
    }
  });
}

// Register Service Worker (PWA offline)
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const isLocalhost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (location.protocol !== 'https:' && !isLocalhost) return;

  try {
    const reg = await navigator.serviceWorker.register('./service-worker.js');

    const notifyInstalled = () => {
      // First install: no controller yet
      if (!navigator.serviceWorker.controller) {
        showToast('Оффлайн‑режим готов. Приложение будет работать без интернета после первой загрузки.', {
          title: 'Готово',
          type: 'success',
          timeout: 3600
        });
      } else {
        showToast('Доступно обновление. Перезагрузите страницу, чтобы применить.', {
          title: 'Обновление',
          type: 'info',
          timeout: 4200
        });
      }
    };

    if (reg.installing) {
      reg.installing.addEventListener('statechange', () => {
        if (reg.installing?.state === 'installed') notifyInstalled();
      });
    }

    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed') notifyInstalled();
      });
    });
  } catch (e) {
    // SW can fail silently on some setups; don't break the app
    console.warn('[DragonSpeaker] Service worker registration failed:', e);
  }
}

// Helper: set URL hash without creating history spam
function setHash(tabId) {
  if (!tabId) return;
  const hash = '#' + tabId;
  if (location.hash === hash) return;
  try { history.replaceState(null, '', hash); } catch (e) { location.hash = hash; }
}






// ----- Theme switch (Auto / Paper‑Ink / Night‑Ink) -----
// localStorage key stores *mode*: paper | night | auto
const THEME_STORAGE_KEY = 'dragonspeaker_theme';
let _themeMql = null;

function normalizeThemeMode(mode) {
  return (mode === 'paper' || mode === 'night' || mode === 'auto') ? mode : 'auto';
}

function getThemeMode() {
  const attr = document.documentElement.getAttribute('data-theme-mode');
  if (attr === 'paper' || attr === 'night' || attr === 'auto') return attr;

  let saved = null;
  try { saved = localStorage.getItem(THEME_STORAGE_KEY); } catch (e) {}
  return normalizeThemeMode(saved);
}

function getAppliedTheme() {
  const t = document.documentElement.getAttribute('data-theme');
  return (t === 'paper' || t === 'night') ? t : null;
}

function getSystemTheme() {
  const prefersDark = _themeMql
    ? _themeMql.matches
    : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return prefersDark ? 'night' : 'paper';
}

function applyThemeMode(mode, persist = true) {
  const root = document.documentElement;
  const m = normalizeThemeMode(mode);
  root.setAttribute('data-theme-mode', m);

  const applied = (m === 'auto') ? getSystemTheme() : m;
  root.setAttribute('data-theme', applied);
  syncThemeColorMeta(applied);

  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, m); } catch (e) {}
  }

  updateThemeSwitchUI();
}

function updateThemeSwitchUI() {
  const wrapper = document.getElementById('theme-switch');
  if (!wrapper) return;

  const mode = getThemeMode();
  const applied = getAppliedTheme() || ((mode === 'auto') ? getSystemTheme() : 'paper');

  wrapper.querySelectorAll('.theme-switch__btn').forEach(btn => {
    const m = btn.getAttribute('data-mode');
    const active = (m === mode);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const appliedLabel = applied === 'night' ? 'Night‑Ink' : 'Paper‑Ink';
  const modeLabel = mode === 'auto' ? `Auto (как в системе). Сейчас: ${appliedLabel}.` : `${appliedLabel}.`;
  wrapper.setAttribute('aria-label', 'Тема оформления: ' + modeLabel);
}

function initThemeSwitch() {
  _themeMql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  // Ensure attributes exist (head script sets them, but this is a safe fallback)
  applyThemeMode(getThemeMode(), false);

  const wrapper = document.getElementById('theme-switch');
  if (wrapper) {
    wrapper.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('.theme-switch__btn');
      if (!btn) return;
      const mode = btn.getAttribute('data-mode');
      applyThemeMode(mode, true);
    });
  }

  const onSystemThemeChange = () => {
    if (getThemeMode() === 'auto') {
      applyThemeMode('auto', false);
    }
  };

  if (_themeMql) {
    if (_themeMql.addEventListener) _themeMql.addEventListener('change', onSystemThemeChange);
    else if (_themeMql.addListener) _themeMql.addListener(onSystemThemeChange);
  }

  updateThemeSwitchUI();

  // Remove preload class after first paint: enables smooth cross‑fade on subsequent toggles
  requestAnimationFrame(() => {
    document.documentElement.classList.remove('theme-preload');
  });
}
// ----- Lazy dataset loader (Stage 3) -----
// Index.html now loads only hsk1.js + app.js. Other datasets are loaded on demand.
const DATASET_SCRIPTS = {
  hsk1: 'data/hsk1.js',
  hsk2: 'data/hsk2.js',
  hsk3: 'data/hsk3.js',
  hsk4: 'data/hsk4.js',
  hsk5: 'data/hsk5.js',
  hsk6: 'data/hsk6.js',
  all: 'data/all.js',
  hanzi10000: 'data/hanzi10000.js',
};

function showLoader(message) {
  const overlay = document.getElementById('loader-overlay');
  const text = document.getElementById('loader-text');
  if (text) text.textContent = message || 'Загрузка…';
  if (overlay) overlay.style.display = 'flex';
}

function hideLoader() {
  const overlay = document.getElementById('loader-overlay');
  if (overlay) overlay.style.display = 'none';
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    // already present?
    const existing = [...document.scripts].some(s => (s.getAttribute('src') || '').endsWith(src));
    if (existing) return resolve();
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('Не удалось загрузить: ' + src));
    document.head.appendChild(el);
  });
}

async function ensureDataset(key, uiLabel) {
  window.DS_DATA = window.DS_DATA || {};
  if (Array.isArray(window.DS_DATA[key]) && window.DS_DATA[key].length) return window.DS_DATA[key];

  const src = DATASET_SCRIPTS[key];
  if (!src) throw new Error('Нет пути для датасета: ' + key);

  showLoader(`Загрузка: ${uiLabel || key}…`);
  try {
    await loadScriptOnce(src);
  } finally {
    hideLoader();
  }

  if (!Array.isArray(window.DS_DATA[key]) || !window.DS_DATA[key].length) {
    throw new Error(`Датасет "${key}" не найден после загрузки. Проверьте файл ${src}`);
  }

  // Update RU_MAP incrementally to avoid rescanning everything
  try {
    const list = window.DS_DATA[key];
    list.forEach(item => {
      const hanzi = item?.hanzi || item?.char || item?.character;
      const ru = getRuFromItemRaw(item);
      if (hanzi && ru && !RU_MAP[hanzi]) RU_MAP[hanzi] = ru;
    });
  } catch(e) {}

  return window.DS_DATA[key];
}

// ----- Global error capture (helps show why nothing loads) -----
window.addEventListener('error', (e) => {
  try {
    const msg = (e && e.message) ? e.message : 'Неизвестная ошибка';
    if (typeof setDatasetStatus === 'function') setDatasetStatus('Ошибка JS: ' + msg, true);
    console.error('[DragonSpeaker] JS error:', e);
  } catch(_) {}
});

window.addEventListener('unhandledrejection', (e) => {
  try {
    const msg = (e && e.reason && e.reason.message) ? e.reason.message : String(e.reason || 'Неизвестное отклонение Promise');
    if (typeof setDatasetStatus === 'function') setDatasetStatus('Ошибка Promise: ' + msg, true);
    console.error('[DragonSpeaker] Unhandled rejection:', e);
  } catch(_) {}
});

// ----- Russian translation helpers -----
// IMPORTANT: in some datasets the Russian translation is stored in
// `definition_en` (legacy naming) and may be null for some items.
// Also, some items genuinely have English meanings. We enforce RU-only
// UI by selecting a Russian string when available.

function isRussianText(str) {
  return typeof str === 'string' && /[А-Яа-яЁё]/.test(str);
}

// Extract Russian translation from the item itself (without any map fallback).
function getRuFromItemRaw(item) {
  if (!item) return '';
  // some datasets may provide explicit ru field
  if (item.ru && isRussianText(item.ru)) return item.ru.trim();
  // optional fields
  if (item.definition_ru && isRussianText(item.definition_ru)) return item.definition_ru.trim();
  if (item.translation_ru && isRussianText(item.translation_ru)) return item.translation_ru.trim();
  if (item.translation && isRussianText(item.translation)) return item.translation.trim();
  // legacy: russian is often stored in definition_en
  if (item.definition_en && isRussianText(item.definition_en)) return item.definition_en.trim();
  return '';
}

// Build a map of hanzi → Russian translation by scanning datasets.
// (Helps to reuse a Russian translation found in HSK for other datasets.)
function buildRuMap() {
  const map = {};
  const keys = Object.keys(window.DS_DATA || {});
  keys.forEach(key => {
    try {
      const list = getDataset(key);
      list.forEach(item => {
        const hanzi = item.hanzi || item.char || item.character;
        if (!hanzi) return;
        const ru = getRuFromItemRaw(item);
        if (ru && !map[hanzi]) map[hanzi] = ru;
      });
    } catch (e) {
      // dataset may not be loaded yet
    }
  });
  return map;
}

// Global RU_MAP used throughout rendering and tests.
// NOTE: we rebuild it on DOMContentLoaded to guarantee datasets are loaded.
let RU_MAP = {};

function getRuTranslation(item) {
  const hanzi = item?.hanzi || item?.char || item?.character;
  return getRuFromItemRaw(item) || (hanzi && RU_MAP[hanzi] ? RU_MAP[hanzi] : '');
}

// ----- Spaced Repetition (SRS) helpers -----
// Data persisted in localStorage under this key
const SRS_STORAGE_KEY = 'dragonspeaker_srs';

function loadSrs() {
  try {
    const json = localStorage.getItem(SRS_STORAGE_KEY);
    return json ? JSON.parse(json) : {};
  } catch (e) {
    return {};
  }
}

function saveSrs(obj) {
  try {
    localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {
    // storage might be unavailable (privacy mode), ignore
  }
}

// Update SRS entry for a given hanzi. When correct=true the interval and ease
// increase following a simplified SM-2 algorithm. When incorrect, the interval
// resets to 1 day and ease decreases slightly. lastReviewed is set to now
// for statistics. Due date is stored in milliseconds.
function updateSrs(hanzi, correct) {
  if (!hanzi) return;
  const srs = loadSrs();
  const entry = srs[hanzi] || {
    ease: 2.5,
    interval: 0,
    due: Date.now(),
    timesCorrect: 0,
    timesIncorrect: 0
  };
  // always record the review time
  entry.lastReviewed = Date.now();
  if (correct) {
    entry.timesCorrect += 1;
    if (entry.timesCorrect === 1) entry.interval = 1;
    else if (entry.timesCorrect === 2) entry.interval = 6;
    else entry.interval = Math.max(1, Math.round(entry.interval * entry.ease));
    entry.ease = Math.max(1.3, entry.ease + 0.1);
  } else {
    entry.timesIncorrect += 1;
    entry.interval = 1;
    entry.ease = Math.max(1.3, entry.ease - 0.2);
  }
  entry.due = Date.now() + entry.interval * 24 * 60 * 60 * 1000;
  srs[hanzi] = entry;
  saveSrs(srs);
}

// Select the next item to test from a list based on SRS due dates. Items
// that are due for review (entry.due <= now) are prioritized. If none are
// due, new items (not present in SRS) are preferred. If neither due nor new
// items exist, any item may be selected.
function selectNextItem(list) {
  const srs = loadSrs();
  const now = Date.now();
  const due = [];
  const dueWrong = [];
  const fresh = [];
  list.forEach(item => {
    const hanzi = item.hanzi || item.char || item.character;
    if (!hanzi) return;
    const entry = srs[hanzi];
    if (!entry) {
      fresh.push(item);
    } else if (entry.due <= now) {
      if (entry.timesIncorrect > 0) dueWrong.push(item);
      else due.push(item);
    }
  });
  let pool = [];
  if (dueWrong.length) pool = dueWrong;
  else if (due.length) pool = due;
  else if (fresh.length) pool = fresh;
  else pool = list;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Update the progress section values. Shows number of learned characters,
// percentage of correct answers, number of distinct days of study, and sets
// overall progress bar width. Also displays items due today and recommended
// number of new items for the day based on a daily goal.
function updateProgress() {
  // learned characters
  const srs = loadSrs();
  const learned = Object.keys(srs).length;
  const learnedEl = document.getElementById('learned-chars');
  if (learnedEl) learnedEl.textContent = learned.toString();
  // correct answers percentage
  const total = state.tests.translation.total + state.tests.pinyin.total;
  const correct = state.tests.translation.score + state.tests.pinyin.score;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const correctEl = document.getElementById('correct-answers');
  if (correctEl) correctEl.textContent = `${pct}%`;
  // distinct study days
  const days = new Set();
  Object.values(srs).forEach(entry => {
    if (entry.lastReviewed) {
      const dateStr = new Date(entry.lastReviewed).toISOString().slice(0, 10);
      days.add(dateStr);
    }
  });
  const studyEl = document.getElementById('study-days');
  if (studyEl) studyEl.textContent = days.size.toString();
  // overall progress bar
  let totalItems = TOTAL_ALL_FALLBACK;
  try {
    const allList = getDatasetSafe('all');
    if (allList) totalItems = allList.length;
  } catch (e) {}
  const progressEl = document.getElementById('overall-progress');
  const progPct = totalItems > 0 ? Math.round((learned / totalItems) * 100) : 0;
  if (progressEl) progressEl.style.width = `${progPct}%`;
  // due today and new target
  const now = Date.now();
  let dueCount = 0;
  Object.values(srs).forEach(entry => {
    if (entry.due && entry.due <= now) dueCount++;
  });
  const dueEl = document.getElementById('due-items');
  if (dueEl) dueEl.textContent = dueCount.toString();
  const DAILY_GOAL = 20;
  const newTargetEl = document.getElementById('new-target');
  if (newTargetEl) {
    const val = DAILY_GOAL - dueCount;
    newTargetEl.textContent = (val > 0 ? val : 0).toString();
  }
}

function $(sel, root = document) { return root.querySelector(sel); }
function $all(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getDataset(key) {
  const db = window.DS_DATA || {};
  if (!db[key]) throw new Error(`Датасет "${key}" не загружен (ленивая загрузка). Откройте нужный раздел, чтобы он подгрузился.`);
  return db[key];
}

// Safe accessor: returns null instead of throwing (helps avoid "silent" broken UI)
function getDatasetSafe(key) {
  try {
    const db = window.DS_DATA || {};
    const v = db[key];
    return (Array.isArray(v) && v.length) ? v : null;
  } catch (e) {
    return null;
  }
}


function toSearchText(item) {
  const parts = [];
  if (item.hanzi) parts.push(item.hanzi);
  if (item.pinyin) parts.push(item.pinyin);
  // Search should work by Russian translation too
  const ru = getRuTranslation(item);
  if (ru) parts.push(ru);
  return parts.join(' ').toLowerCase();
}

function renderCard(item) {
  const div = document.createElement('div');
  div.className = 'character-card';

  const hanzi = item?.hanzi || item?.char || item?.character || '';
  const pinyin = item?.pinyin || '';
  // RU-only UI: show only Russian translation (from ru/definition_en if it is Russian,
  // or from RU_MAP fallback). Never display English meanings.
  const ru = getRuTranslation(item) || '';

  const strokes = (item?.stroke_count ?? item?.strokes) || '';
  const rank = item?.rank || '';

  const hanziSafe = escapeHTML(hanzi);
  const pinyinSafe = escapeHTML(pinyin);
  const ruSafe = escapeHTML(ru);

  div.innerHTML = `
    <div class="character">${hanziSafe}</div>
    ${pinyin ? `<div class="pinyin">${pinyinSafe}</div>` : ''}
    <div class="character-info">
      ${ru ? `<div><strong>Перевод:</strong> ${ruSafe}</div>` : `<div style="opacity:0.75;"><strong>Перевод:</strong> —</div>`}
      ${strokes ? `<div><strong>Черты:</strong> ${escapeHTML(strokes)}</div>` : ''}
      ${rank ? `<div><strong>Частота:</strong> #${escapeHTML(rank)}</div>` : ''}
    </div>
  `;
  return div;
}


function renderGrid(gridId, items, limit = 200) {
  const grid = document.getElementById(gridId);
  if (!grid) return;
  grid.innerHTML = '';
  const slice = limit ? items.slice(0, limit) : items;
  const frag = document.createDocumentFragment();
  for (const it of slice) frag.appendChild(renderCard(it));
  grid.appendChild(frag);
}

function setActiveTab(tabId) {
  state.activeTab = tabId;
  const tabs = $all('.tab');
  const sections = $all('.content-section');
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tabId));
  sections.forEach(s => s.classList.toggle('active', s.id === tabId));

  if (tabId === 'progress') updateProgress();
}

function debounce(fn, ms = 250) {
  let t = null;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}


function getAdaptivePageSize() {
  const w = window.innerWidth || 1024;
  if (w < 480) return 120;
  if (w < 820) return 160;
  return 200;
}

// Append many cards without freezing the UI (renders in small chunks per frame)
function appendCardsChunked(grid, items, start, end, chunkSize = 40, isCancelled = null) {
  return new Promise((resolve) => {
    let i = start;

    const step = () => {
      if (isCancelled && isCancelled()) return resolve();

      const frag = document.createDocumentFragment();
      const lim = Math.min(i + chunkSize, end);
      for (; i < lim; i++) {
        const it = items[i];
        if (it) frag.appendChild(renderCard(it));
      }
      grid.appendChild(frag);

      if (i < end) requestAnimationFrame(step);
      else resolve();
    };

    requestAnimationFrame(step);
  });
}


// ---- Sections (HSK + all) with pagination
function ensureSectionPagerUI(key) {
  const section = document.getElementById(key);
  const grid = document.getElementById(`${key}-grid`);
  if (!section || !grid) return {};
  let controls = section.querySelector(`.pager-controls[data-key="${key}"]`);
  if (!controls) {
    controls = document.createElement('div');
    controls.className = 'pager-controls';
    controls.dataset.key = key;
    controls.style.cssText = 'display:flex; gap:10px; justify-content:center; margin-top: 15px; flex-wrap: wrap;';
    controls.innerHTML = `
      <button class="btn" id="${key}-load-more" type="button">Показать ещё</button>
      <button class="btn btn-secondary" id="${key}-reset" type="button">С начала</button>
    `;
    grid.insertAdjacentElement('afterend', controls);
  }

  let statusWrap = section.querySelector(`.pager-status[data-key="${key}"]`);
  if (!statusWrap) {
    statusWrap = document.createElement('div');
    statusWrap.className = 'pager-status';
    statusWrap.dataset.key = key;
    statusWrap.style.cssText = 'text-align:center; margin-top: 10px; opacity:0.85;';
    statusWrap.innerHTML = `<small id="${key}-status"></small>`;
    controls.insertAdjacentElement('afterend', statusWrap);
  }


  let sentinel = section.querySelector(`.pager-sentinel[data-key="${key}"]`);
  if (!sentinel) {
    sentinel = document.createElement('div');
    sentinel.className = 'pager-sentinel';
    sentinel.dataset.key = key;
    sentinel.style.cssText = 'height:1px;';
    (statusWrap || controls).insertAdjacentElement('afterend', sentinel);
  }

  return {
    section,
    grid,
    controls,
    statusWrap,
    sentinel,
    btnMore: document.getElementById(`${key}-load-more`),
    btnReset: document.getElementById(`${key}-reset`),
    status: document.getElementById(`${key}-status`),
  };
}

function initSection(key) {
  const list = getDataset(key);

  // state per section
  const cfg = state.sections[key] || {
    list: [],
    pageSize: getAdaptivePageSize(),
    shown: 0,
    filtered: null,
    query: '',
    renderToken: 0,
    isRendering: false,
    observer: null,
  };

  cfg.list = list;
  cfg.pageSize = getAdaptivePageSize();
  cfg.shown = 0;
  cfg.filtered = null;
  cfg.query = '';
  cfg.renderToken = (cfg.renderToken || 0) + 1; // cancel any previous async renders
  cfg.isRendering = false;
  state.sections[key] = cfg;

  const ui = ensureSectionPagerUI(key);
  const grid = ui.grid;
  if (!grid) return;

  function currentList() { return cfg.filtered || cfg.list || []; }

  function updateStatus() {
    const total = currentList().length;
    const shown = Math.min(cfg.shown, total);
    const needPager = total > cfg.pageSize;

    if (ui.controls) ui.controls.style.display = needPager ? 'flex' : 'none';
    if (ui.statusWrap) ui.statusWrap.style.display = needPager ? 'block' : 'none';

    if (ui.status) ui.status.textContent = `Показано: ${shown} / ${total}`;
    if (ui.btnMore) ui.btnMore.style.display = shown < total ? '' : 'none';
  }

  async function renderMore(reset = false) {
    const src = currentList();

    if (cfg.isRendering) return;

    if (reset) {
      cfg.renderToken = (cfg.renderToken || 0) + 1;
      cfg.shown = 0;
      grid.innerHTML = '';
    }

    const start = cfg.shown;
    const end = Math.min(start + cfg.pageSize, src.length);

    // Nothing to render
    if (end <= start) {
      updateStatus();
      return;
    }

    cfg.isRendering = true;
    const token = cfg.renderToken;

    if (ui.btnMore) ui.btnMore.disabled = true;

    await appendCardsChunked(
      grid,
      src,
      start,
      end,
      40,
      () => token !== cfg.renderToken
    );

    // If cancelled (e.g., user searched), do not commit state
    if (token !== cfg.renderToken) {
      cfg.isRendering = false;
      if (ui.btnMore) ui.btnMore.disabled = false;
      return;
    }

    cfg.shown = end;
    cfg.isRendering = false;
    if (ui.btnMore) ui.btnMore.disabled = false;
    updateStatus();
  }

  // expose for persistent handlers
  cfg.renderMore = renderMore;

  // Bind buttons once (handlers use state.sections to get fresh cfg)
  if (ui.btnMore && !ui.btnMore.dataset.bound) {
    ui.btnMore.dataset.bound = '1';
    ui.btnMore.addEventListener('click', () => {
      const c = state.sections[key];
      c?.renderMore?.(false);
    });
  }

  if (ui.btnReset && !ui.btnReset.dataset.bound) {
    ui.btnReset.dataset.bound = '1';
    ui.btnReset.addEventListener('click', () => {
      const c = state.sections[key];
      if (!c) return;
      // clear search input (if present)
      const inp = document.querySelector(`.search-box[data-search="${key}"]`);
      if (inp) inp.value = '';
      c.query = '';
      c.filtered = null;
      c.renderMore?.(true);
      showToast('Показ снова с начала.', { title: datasetLabel(key), type: 'info', timeout: 1600 });
    });
  }

  // Search
  const searchInput = document.querySelector(`.search-box[data-search="${key}"]`);
  if (searchInput && !searchInput.dataset.bound) {
    searchInput.dataset.bound = '1';
    const handler = debounce(() => {
      const c = state.sections[key];
      if (!c) return;
      const q = (searchInput.value || '').trim().toLowerCase();
      c.query = q;
      c.filtered = q ? (c.list || []).filter(it => toSearchText(it).includes(q)) : null;
      c.renderMore?.(true);
    }, 200);
    searchInput.addEventListener('input', handler);
  }

  // Auto-load next page when reaching the bottom (nice UX + fewer clicks)
  if (ui.sentinel && 'IntersectionObserver' in window) {
    try { cfg.observer?.disconnect?.(); } catch(e) {}
    cfg.observer = new IntersectionObserver((entries) => {
      if (!entries.some(e => e.isIntersecting)) return;
      if (state.activeTab !== key) return;
      const total = currentList().length;
      if (cfg.shown < total) cfg.renderMore(false);
    }, { rootMargin: '600px 0px' });
    cfg.observer.observe(ui.sentinel);
  }

  renderMore(true);
}


// ---- 10k section (pagination)
function initHanzi10kSection() {
  const list = getDataset('hanzi10000');

  state.hanzi10k.list = list;
  state.hanzi10k.pageSize = getAdaptivePageSize();
  state.hanzi10k.shown = 0;
  state.hanzi10k.filtered = null;
  state.hanzi10k.query = '';
  state.hanzi10k.renderToken = (state.hanzi10k.renderToken || 0) + 1;
  state.hanzi10k.isRendering = false;

  const gridId = 'hanzi10k-grid';
  const grid = document.getElementById(gridId);
  const status = $('#hanzi10k-status');
  const btnMore = $('#hanzi10k-load-more');
  const btnReset = $('#hanzi10k-reset');
  const searchInput = document.querySelector(`.search-box[data-search="hanzi10k"]`);

  if (!grid) return;

  // Ensure a sentinel element for infinite scroll
  let sentinel = document.getElementById('hanzi10k-sentinel');
  if (!sentinel) {
    sentinel = document.createElement('div');
    sentinel.id = 'hanzi10k-sentinel';
    sentinel.style.cssText = 'height:1px;';
    // insert right after the status wrapper (if exists)
    const statusWrap = status?.parentElement;
    (statusWrap || grid).insertAdjacentElement('afterend', sentinel);
  }

  function currentList() { return state.hanzi10k.filtered || state.hanzi10k.list || []; }

  function updateStatus() {
    const total = currentList().length;
    const shown = Math.min(state.hanzi10k.shown, total);
    if (status) status.textContent = `Показано: ${shown} / ${total}`;
    if (btnMore) btnMore.style.display = shown < total ? '' : 'none';
  }

  async function renderMore(reset = false) {
    const src = currentList();

    if (state.hanzi10k.isRendering) return;

    if (reset) {
      state.hanzi10k.renderToken = (state.hanzi10k.renderToken || 0) + 1;
      state.hanzi10k.shown = 0;
      grid.innerHTML = '';
    }

    const start = state.hanzi10k.shown;
    const end = Math.min(start + state.hanzi10k.pageSize, src.length);

    if (end <= start) {
      updateStatus();
      return;
    }

    state.hanzi10k.isRendering = true;
    const token = state.hanzi10k.renderToken;

    if (btnMore) btnMore.disabled = true;

    await appendCardsChunked(
      grid,
      src,
      start,
      end,
      40,
      () => token !== state.hanzi10k.renderToken
    );

    if (token !== state.hanzi10k.renderToken) {
      state.hanzi10k.isRendering = false;
      if (btnMore) btnMore.disabled = false;
      return;
    }

    state.hanzi10k.shown = end;
    state.hanzi10k.isRendering = false;
    if (btnMore) btnMore.disabled = false;
    updateStatus();
  }

  state.hanzi10k.renderMore = renderMore;

  // Bind controls once
  if (btnMore && !btnMore.dataset.bound) {
    btnMore.dataset.bound = '1';
    btnMore.addEventListener('click', () => state.hanzi10k.renderMore?.(false));
  }
  if (btnReset && !btnReset.dataset.bound) {
    btnReset.dataset.bound = '1';
    btnReset.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      state.hanzi10k.filtered = null;
      state.hanzi10k.query = '';
      state.hanzi10k.renderMore?.(true);
      showToast('Показ снова с начала.', { title: '10 000 иероглифов', type: 'info', timeout: 1600 });
    });
  }

  if (searchInput && !searchInput.dataset.bound) {
    searchInput.dataset.bound = '1';
    const handler = debounce(() => {
      const q = (searchInput.value || '').trim().toLowerCase();
      state.hanzi10k.query = q;
      state.hanzi10k.filtered = q ? (state.hanzi10k.list || []).filter(it => toSearchText(it).includes(q)) : null;
      state.hanzi10k.renderMore?.(true);
    }, 200);
    searchInput.addEventListener('input', handler);
  }

  // Infinite scroll
  if (sentinel && 'IntersectionObserver' in window) {
    try { state.hanzi10k.observer?.disconnect?.(); } catch(e) {}
    state.hanzi10k.observer = new IntersectionObserver((entries) => {
      if (!entries.some(e => e.isIntersecting)) return;
      if (state.activeTab !== 'hanzi10k') return;
      const total = currentList().length;
      if (state.hanzi10k.shown < total) state.hanzi10k.renderMore(false);
    }, { rootMargin: '700px 0px' });
    state.hanzi10k.observer.observe(sentinel);
  }

  renderMore(true);
}


// ---- Tests
function pickFourOptions(list, correctValue, field) {
  const pool = list.map(x => x[field]).filter(v => v && v !== correctValue);
  shuffle(pool);
  const options = [correctValue, ...pool.slice(0, 3)];
  return shuffle(options);
}

function setProgress(barEl, done, total) {
  if (!barEl) return;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  barEl.style.width = `${pct}%`;
}

function datasetLabel(key) {
  const map = {
    all: 'Все (HSK 1–6)',
    hanzi10000: '10 000 иероглифов',
    hsk1: 'HSK 1',
    hsk2: 'HSK 2',
    hsk3: 'HSK 3',
    hsk4: 'HSK 4',
    hsk5: 'HSK 5',
    hsk6: 'HSK 6',
  };
  return map[key] || key;
}

function filterTestList(kind, list) {
  if (!Array.isArray(list)) return [];
  if (kind === 'translation') {
    // Only allow items that have an actual Russian translation
    return list.filter(it => {
      const ru = getRuTranslation(it);
      return !!(ru && ru.trim());
    });
  }
  return list.filter(it => it.pinyin && it.pinyin.trim());
}

async function nextTranslationQuestion() {
  const qEl = $('#test-question');
  const optEl = $('#test-options');
  const progEl = $('#test-progress');

  const key = ($('#test-dataset')?.value || 'hsk1').trim();

  // cancel previous in-flight question generation
  state.tests.translation.token = (state.tests.translation.token || 0) + 1;
  const token = state.tests.translation.token;

  try {
    await ensureDataset(key, datasetLabel(key));
  } catch (e) {
    showToast(`Не удалось загрузить датасет: ${datasetLabel(key)}.`, { title: 'Ошибка', type: 'error', timeout: 4200 });
    if (qEl) qEl.textContent = '—';
    if (optEl) optEl.innerHTML = `<div style="text-align:center; opacity:0.9;">Ошибка загрузки набора: ${escapeHTML(e.message)}</div>`;
    return;
  }

  if (token !== state.tests.translation.token) return;

  const raw = getDatasetSafe(key) || [];
  const list = filterTestList('translation', raw);

  if (!list.length) {
    showToast('Нет данных для теста в выбранном наборе.', { title: 'Тест: Перевод', type: 'info', timeout: 2600 });
    if (qEl) qEl.textContent = '—';
    if (optEl) optEl.innerHTML = '<div style="text-align:center; opacity:0.9;">Нет данных для теста.</div>';
    return;
  }

  // pick next item based on SRS priority
  const item = selectNextItem(list);
  const hanzi = item.hanzi || item.char || item.character;
  const correct = getRuTranslation(item);

  // Build options: Russian translations only
  const poolRaw = list.map(x => getRuTranslation(x)).filter(v => v && v !== correct);
  const uniq = Array.from(new Set(poolRaw));
  shuffle(uniq);

  const options = [correct, ...uniq.slice(0, 3)];
  shuffle(options);

  if (qEl) qEl.textContent = hanzi;
  if (!optEl) return;
  optEl.innerHTML = '';

  options.forEach(val => {
    const b = document.createElement('div');
    b.className = 'option';
    b.textContent = val;
    makePressable(b, () => b.click());

    b.addEventListener('click', () => {
      const ok = val === correct;

      b.classList.add(ok ? 'correct' : 'incorrect');

      $all('.option', optEl).forEach(o => {
        if (o.textContent === correct) o.classList.add('correct');
        o.style.pointerEvents = 'none';
      });

      state.tests.translation.total += 1;
      if (ok) state.tests.translation.score += 1;

      setProgress(progEl, state.tests.translation.score, Math.max(state.tests.translation.total, 1));

      // Friendly hint on mistakes
      if (!ok) {
        showToast(`Правильный ответ: ${correct}`, { title: 'Подсказка', type: 'info', timeout: 3200 });
      }

      // update SRS and progress
      updateSrs(hanzi, ok);
      updateProgress();
    }, { once: true });

    optEl.appendChild(b);
  });
}

async function nextPinyinQuestion() {
  const qEl = $('#pinyin-question');
  const optEl = $('#pinyin-options');
  const progEl = $('#pinyin-progress');

  const key = ($('#pinyin-dataset')?.value || 'hsk1').trim();

  state.tests.pinyin.token = (state.tests.pinyin.token || 0) + 1;
  const token = state.tests.pinyin.token;

  try {
    await ensureDataset(key, datasetLabel(key));
  } catch (e) {
    showToast(`Не удалось загрузить датасет: ${datasetLabel(key)}.`, { title: 'Ошибка', type: 'error', timeout: 4200 });
    if (qEl) qEl.textContent = '—';
    if (optEl) optEl.innerHTML = `<div style="text-align:center; opacity:0.9;">Ошибка загрузки набора: ${escapeHTML(e.message)}</div>`;
    return;
  }

  if (token !== state.tests.pinyin.token) return;

  const raw = getDatasetSafe(key) || [];
  const list = filterTestList('pinyin', raw);

  if (!list.length) {
    showToast('Нет данных для теста в выбранном наборе.', { title: 'Тест: Пиньинь', type: 'info', timeout: 2600 });
    if (qEl) qEl.textContent = '—';
    if (optEl) optEl.innerHTML = '<div style="text-align:center; opacity:0.9;">Нет данных для теста.</div>';
    return;
  }

  const item = selectNextItem(list);
  const hanzi = item.hanzi || item.char || item.character;
  const correct = item.pinyin;

  const poolRaw = list.map(x => x.pinyin).filter(v => v && v !== correct);
  const uniq = Array.from(new Set(poolRaw));
  shuffle(uniq);

  const options = [correct, ...uniq.slice(0, 3)];
  shuffle(options);

  if (qEl) qEl.textContent = hanzi;
  if (!optEl) return;
  optEl.innerHTML = '';

  options.forEach(val => {
    const b = document.createElement('div');
    b.className = 'option';
    b.textContent = val;
    makePressable(b, () => b.click());

    b.addEventListener('click', () => {
      const ok = val === correct;

      b.classList.add(ok ? 'correct' : 'incorrect');

      $all('.option', optEl).forEach(o => {
        if (o.textContent === correct) o.classList.add('correct');
        o.style.pointerEvents = 'none';
      });

      state.tests.pinyin.total += 1;
      if (ok) state.tests.pinyin.score += 1;

      setProgress(progEl, state.tests.pinyin.score, Math.max(state.tests.pinyin.total, 1));

      if (!ok) {
        showToast(`Правильный ответ: ${correct}`, { title: 'Подсказка', type: 'info', timeout: 3200 });
      }

      updateSrs(hanzi, ok);
      updateProgress();
    }, { once: true });

    optEl.appendChild(b);
  });
}


function resetTests() {
  state.tests.translation = { list: [], score: 0, total: 0 };
  state.tests.pinyin = { list: [], score: 0, total: 0 };
  setProgress($('#test-progress'), 0, 1);
  setProgress($('#pinyin-progress'), 0, 1);
}


function setDatasetStatus(message, isError = false) {
  const el = document.getElementById('dataset-status');
  if (!el) return;
  if (!message) { el.style.display = 'none'; el.textContent = ''; el.classList.remove('error'); return; }
  el.style.display = 'block';
  el.textContent = message;
  el.classList.toggle('error', !!isError);
}

function checkRequiredDatasets() {
  const required = ['hsk1','hsk2','hsk3','hsk4','hsk5','hsk6','all','hanzi10000'];
  const db = window.DS_DATA || {};
  const missing = [];
  const counts = {};
  required.forEach(k => {
    const v = db[k];
    if (!Array.isArray(v) || v.length === 0) missing.push(k);
    else counts[k] = v.length;
  });

  if (missing.length) {
    console.error('[DragonSpeaker] Missing datasets:', missing);
    setDatasetStatus('Ошибка: не загружены датасеты: ' + missing.join(', ') + '. Проверьте <script src="data/*.js"> в index.html', true);
    return { ok: false, missing, counts };
  }

  // Hide status on success; log to console for self-check
  setDatasetStatus('', false);
  console.info('[DragonSpeaker] Datasets loaded:', counts);
  return { ok: true, missing: [], counts };
}



// ---- Navigation (tabs + hash deep links)
function isValidTabId(tabId) {
  if (!tabId) return false;
  return !!document.querySelector(`.tab[data-tab="${tabId}"]`) && !!document.getElementById(tabId);
}

async function openTab(tabId, opts = {}) {
  const updateHash = (opts.updateHash !== false);

  const id = isValidTabId(tabId) ? tabId : 'hsk1';
  setActiveTab(id);
  if (updateHash) setHash(id);

  // Lazy-load datasets for dictionary sections
  if (['hsk1','hsk2','hsk3','hsk4','hsk5','hsk6','all'].includes(id)) {
    try {
      await ensureDataset(id, datasetLabel(id));
      initSection(id);
    } catch (e) {
      console.error(e);
      setDatasetStatus('Ошибка загрузки ' + id + ': ' + e.message, true);
      showToast(`Не удалось загрузить ${datasetLabel(id)}.`, { title: 'Ошибка', type: 'error', timeout: 4200 });
    }
  }

  if (id === 'hanzi10k') {
    try {
      await ensureDataset('hanzi10000', datasetLabel('hanzi10000'));
      initHanzi10kSection();
    } catch (e) {
      console.error(e);
      setDatasetStatus('Ошибка загрузки hanzi10000: ' + e.message, true);
      showToast('Не удалось загрузить список 10 000 иероглифов.', { title: 'Ошибка', type: 'error', timeout: 4200 });
    }
  }

  if (id === 'progress') {
    updateProgress();
  }
}


// ---- Boot
document.addEventListener('DOMContentLoaded', async () => {
  initThemeSwitch();
  registerServiceWorker();

  // Ensure a minimal dataset is present early (for RU map + tests)
  try {
    await ensureDataset('hsk1', datasetLabel('hsk1'));
  } catch (e) {
    console.error(e);
    setDatasetStatus('Ошибка загрузки HSK1: ' + e.message, true);
    showToast('Не удалось запустить приложение: не загрузился HSK1.', { title: 'Ошибка', type: 'error', timeout: 5200 });
    return;
  }

  // Ensure datasets are loaded then build RU translation map
  RU_MAP = buildRuMap();

  // Tabs (mouse + keyboard)
  $all('.tab').forEach(t => {
    makePressable(t, () => t.click());
    t.addEventListener('click', () => openTab(t.dataset.tab));
  });

  // Hash deep links (PWA shortcuts: #test / #pinyin-test etc.)
  window.addEventListener('hashchange', () => {
    const id = (location.hash || '').replace('#', '');
    if (!id) return;
    openTab(id, { updateHash: false });
  });

  // Initial tab
  const initial = (location.hash || '').replace('#', '');
  await openTab(isValidTabId(initial) ? initial : 'hsk1', { updateHash: true });

  // Tests
  $('#next-question')?.addEventListener('click', nextTranslationQuestion);
  $('#reset-test')?.addEventListener('click', () => {
    resetTests();
    showToast('Сброс выполнен.', { title: 'Тест: Перевод', type: 'info', timeout: 1200 });
    nextTranslationQuestion();
  });

  $('#next-pinyin-question')?.addEventListener('click', nextPinyinQuestion);
  $('#reset-pinyin-test')?.addEventListener('click', () => {
    resetTests();
    showToast('Сброс выполнен.', { title: 'Тест: Пиньинь', type: 'info', timeout: 1200 });
    nextPinyinQuestion();
  });

  $('#test-dataset')?.addEventListener('change', () => { resetTests(); nextTranslationQuestion(); });
  $('#pinyin-dataset')?.addEventListener('change', () => { resetTests(); nextPinyinQuestion(); });

  nextTranslationQuestion();
  nextPinyinQuestion();

  updateProgress();
});
