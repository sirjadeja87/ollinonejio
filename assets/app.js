/* ============================================================
   MSDJIOTv — single-file IPTV app (no framework)
   Views:  /            -> channel list
           /?id=<id>    -> player
   ============================================================ */
'use strict';

/* ============================ CONFIG ============================ */
const PLAYLIST_URL   = (window.MSDJIOTV_CONFIG && window.MSDJIOTV_CONFIG.playlistUrl) || '';
const CACHE_TTL_MS   = 15 * 60 * 1000;
const BRAND_NAME     = 'MSDJIOTv';
const TAGLINE        = '100% AdsFree • Smooth & Faster';
const TRACK_URL      = (window.MSDJIOTV_CONFIG && window.MSDJIOTV_CONFIG.trackUrl) || '';
const TELEGRAM_URL   = 'https://t.me/'; // TODO: apna channel link daalo

const ADSTERRA_BANNER_KEY     = ''; // top banner + in-feed + sticky footer
const ADSTERRA_SOCIAL_BAR_KEY = '';
const ADSTERRA_POPUNDER_KEY   = '';

const CACHE_KEY = 'sf_m3u_cache';
const FAV_KEY   = 'sf_favs';
const THEME_KEY = 'sf_theme';
const STATE_KEY = 'sf_list_state';

const THEMES = {
  default: { label: 'Default', accent: '#e50914', accent2: '#ff6b6b', glow: 'rgba(229,9,20,.35)'   },
  ocean:   { label: 'Ocean',   accent: '#00b4d8', accent2: '#48cae4', glow: 'rgba(0,180,216,.35)'  },
  purple:  { label: 'Purple',  accent: '#9b5de5', accent2: '#c77dff', glow: 'rgba(155,93,229,.35)' },
  gold:    { label: 'Gold',    accent: '#f4a261', accent2: '#e76f51', glow: 'rgba(244,162,97,.35)' },
  mint:    { label: 'Mint',    accent: '#06d6a0', accent2: '#52b788', glow: 'rgba(6,214,160,.35)'  },
  cyber:   { label: 'Cyber',   accent: '#ff00ff', accent2: '#00ffff', glow: 'rgba(255,0,255,.4)'   },
};

const NO_LOGO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><circle cx="48" cy="48" r="46" fill="#1e1e1e"/>' +
  '<text x="48" y="54" font-size="13" fill="#777" text-anchor="middle" font-family="sans-serif">No Logo</text></svg>');

/* ============================ HELPERS =========================== */
const $  = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  return Math.abs(h).toString(36);
}

/* ========================== M3U PARSER ========================== */
function parseM3U(text) {
  const channels = [];
  let cur = null;
  const lines = String(text || '').split(/\r?\n/);
  for (let raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const attrs = {};
      const re = /([a-zA-Z0-9\-_]+)="([^"]*)"/g;
      let m;
      while ((m = re.exec(line)) !== null) attrs[m[1]] = m[2];
      const name = line.slice(line.lastIndexOf(',') + 1).trim() || 'Unknown';
      cur = {
        id:        attrs['tvg-id'] || '',
        name:      attrs['tvg-name'] || name,
        logo:      attrs['tvg-logo'] || '',
        group:     attrs['group-title'] || 'Unknown',
        language:  attrs['tvg-language'] || 'Unknown',
        url:       '',
        manifest:  '',
        licType:   '',
        licKey:    '',
      };
    } else if (line.startsWith('#KODIPROP:') && cur) {
      const body = line.slice('#KODIPROP:'.length);
      const idx = body.indexOf('=');
      if (idx === -1) continue;
      const k = body.slice(0, idx).trim();
      const v = body.slice(idx + 1).trim();
      if (k === 'inputstream.adaptive.manifest_type')   cur.manifest = v;
      else if (k === 'inputstream.adaptive.license_type') cur.licType  = v;
      else if (k === 'inputstream.adaptive.license_key')  cur.licKey   = v;
    } else if (line.startsWith('#')) {
      continue; // #EXTGRP, #EXTVLCOPT, comments...
    } else if (cur) {
      cur.url = line;
      if (!cur.id) cur.id = 'ch_' + hashStr(cur.name + '|' + line) + '_' + channels.length;
      channels.push(cur);
      cur = null; // malformed entries (no URL) are dropped with it
    }
    // stray URL lines without EXTINF are skipped silently
  }
  return channels;
}

/* ============================ STORAGE ============================ */
function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj.text !== 'string' || !obj.time) return null;
    return obj;
  } catch (e) { return null; }
}
function writeCache(text) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ text, time: Date.now() })); }
  catch (e) { /* quota full — non-fatal */ }
}
function getFavs() {
  try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch (e) { return []; }
}
function setFavs(f) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify(f)); } catch (e) {}
}
function applyTheme(name) {
  const t = THEMES[name] || THEMES.default;
  const r = document.documentElement;
  r.style.setProperty('--accent', t.accent);
  r.style.setProperty('--accent2', t.accent2);
  r.style.setProperty('--glow', t.glow);
  r.setAttribute('data-theme', name);
  try { localStorage.setItem(THEME_KEY, name); } catch (e) {}
}

/* ====================== ADSTERRA INJECTION ====================== */
function loadAdsterraBanner(containerId, key) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  if (!key) {
    container.classList.add('ad-empty');
    container.innerHTML = '<span class="ad-ph">Ad Slot</span>';
    return;
  }
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'width:100%;max-width:728px;height:90px;border:0;display:block;margin:0 auto;';
  container.appendChild(iframe);
  const doc = iframe.contentDocument;
  doc.open();
  doc.write('<html><body style="margin:0"><scr' + 'ipt>atOptions = { key: "' + key +
    '", format: "iframe", height: 90, width: 728, params: {} };</scr' + 'ipt><scr' +
    'ipt src="//www.highperformanceformat.com/' + key + '/invoke.js"></scr' + 'ipt></body></html>');
  doc.close();
}
function loadAdsterraSocialBar(key) {
  if (!key) return;
  const s = document.createElement('script');
  s.src = '//pl' + key + '.profitableratecpm.com/invoke.js';
  document.body.appendChild(s);
}
function loadAdsterraPopunder(key) {
  if (!key) return;
  const s = document.createElement('script');
  s.src = '//pl' + key + '.profitablegatetocontent.com/' + key + '.js';
  s.async = true;
  document.body.appendChild(s);
}

/* ==================================================================
   VIEW 1 — CHANNEL LIST
   ================================================================== */
function initListView() {
  document.title = BRAND_NAME + ' — Live TV';
  renderShell();
  restoreState();
  loadPlaylist();
  injectListAds();
}

let CHANNELS = [];
const state = { tab: 'all', search: '', category: 'all', language: 'all' };

function renderShell() {
  document.body.innerHTML = `
  <div id="loader" class="loader">
    <div class="loader-inner">
      <svg class="loader-logo" viewBox="0 0 96 96" fill="none" aria-hidden="true">
        <rect class="draw" x="10" y="26" width="76" height="50" rx="10" stroke="url(#lg)" stroke-width="4"/>
        <path class="draw d2" d="M40 40 L62 51 L40 62 Z" fill="none" stroke="url(#lg)" stroke-width="4" stroke-linejoin="round"/>
        <defs><linearGradient id="lg" x1="0" y1="0" x2="96" y2="96">
          <stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/>
        </linearGradient></defs>
      </svg>
      <div class="spinner"></div>
      <h1 class="loader-brand">${esc(BRAND_NAME)}</h1>
      <p class="loader-tag">${esc(TAGLINE)}</p>
      <div class="progress"><div class="progress-bar" id="loader-bar"></div></div>
      <p class="loader-msg" id="loader-msg">Loading channels…</p>
    </div>
  </div>

  <header class="header">
    <a class="brand" href="./">
      <svg class="brand-logo" viewBox="0 0 96 96" fill="none" aria-hidden="true">
        <rect x="10" y="26" width="76" height="50" rx="10" stroke="currentColor" stroke-width="6"/>
        <path d="M40 40 L62 51 L40 62 Z" fill="currentColor"/>
      </svg>
      <span>${esc(BRAND_NAME)}</span>
    </a>
    <div class="search-wrap">
      <svg viewBox="0 0 24 24" class="search-ic"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.3-4.3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input id="search" type="search" placeholder="Search channels…" autocomplete="off">
    </div>
    <div class="header-right">
      <button id="theme-btn" class="icon-btn" title="Theme" aria-label="Theme">
        <svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-.9 1.4-2-.6-1.2.1-2.5 1.6-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7.5" cy="10.5" r="1.3" fill="currentColor"/><circle cx="12" cy="7.5" r="1.3" fill="currentColor"/><circle cx="16.5" cy="10.5" r="1.3" fill="currentColor"/></svg>
      </button>
      <button id="menu-btn" class="icon-btn" title="Menu" aria-label="Menu" aria-haspopup="true">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="19" r="1.8" fill="currentColor"/></svg>
      </button>
    </div>
    <nav id="menu" class="menu" hidden>
      <button data-act="all"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>All Channels</button>
      <button data-act="fav"><svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/></svg>Favorites</button>
      <button data-act="cats"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>Categories</button>
      <button data-act="tg"><svg viewBox="0 0 24 24"><path d="M21 4L3 11l5 2 2 6 3-4 5 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>Join Telegram</button>
      <button data-act="share"><svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="5" r="2.5"/><circle cx="17" cy="19" r="2.5"/><path d="M8.2 10.8l6.6-4M8.2 13.2l6.6 4" stroke="currentColor" stroke-width="1.8"/></svg>Share App</button>
      <button data-act="about"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 8v.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>About</button>
    </nav>
  </header>

  <main class="main">
    <section class="hero">
      <p class="eyebrow"><span class="live-dot"></span> LIVE NOW</p>
      <h2>Watch <em>Live TV</em> Anywhere <em>Anytime</em></h2>
      <div class="stats" id="hero-stats">
        <div class="stat"><b id="st-total">–</b><span>Channels</span></div>
        <div class="stat"><b id="st-cats">–</b><span>Categories</span></div>
        <div class="stat"><b id="st-langs">–</b><span>Languages</span></div>
        <div class="stat"><b id="st-hd">HD</b><span>Quality</span></div>
      </div>
    </section>

    <div id="adsterra-top" class="ad-slot ad-top"></div>

    <div class="controls">
      <select id="cat-filter" aria-label="Category"><option value="all">All Categories</option></select>
      <select id="lang-filter" aria-label="Language"><option value="all">All Languages</option></select>
    </div>

    <div class="tabs" role="tablist">
      <button class="tab active" data-tab="all" role="tab">All Channels</button>
      <button class="tab" data-tab="fav" role="tab">Favorites</button>
    </div>

    <div id="grid" class="grid"></div>
    <div id="empty" class="empty" hidden>
      <svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 21h8M10 10l5 3-5 3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
      <p id="empty-msg">No channels found</p>
    </div>
  </main>

  <div id="drawer" class="drawer" aria-hidden="true">
    <div class="drawer-head">
      <b>Browse</b>
      <button id="drawer-close" class="icon-btn" aria-label="Close">
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </div>
    <input id="drawer-search" type="search" placeholder="Search channels…" autocomplete="off">
    <div id="drawer-chips" class="chips"></div>
    <div id="drawer-list" class="drawer-list"></div>
  </div>
  <div id="scrim" class="scrim" hidden></div>

  <div id="theme-modal" class="modal" hidden>
    <div class="modal-card">
      <div class="modal-head"><b>Choose Theme</b>
        <button class="icon-btn modal-close" aria-label="Close">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="theme-grid" id="theme-grid"></div>
    </div>
  </div>

  <div id="about-modal" class="modal" hidden>
    <div class="modal-card">
      <div class="modal-head"><b>About</b>
        <button class="icon-btn modal-close" aria-label="Close">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="about-body">
        <h3>${esc(BRAND_NAME)}</h3>
        <p>${esc(TAGLINE)}</p>
        <p class="muted" id="about-stats"></p>
        <p class="muted small">Built with Shaka Player. Streams are provided by the configured playlist source.</p>
      </div>
    </div>
  </div>

  <div id="adsterra-sticky" class="ad-slot ad-sticky"></div>`;

  // theme modal options
  $('#theme-grid').innerHTML = Object.entries(THEMES).map(([k, t]) =>
    `<button class="theme-opt" data-theme="${k}" style="--t-accent:${t.accent};--t-accent2:${t.accent2}">
       <span class="swatch"></span>${t.label}</button>`).join('');

  bindListEvents();
}

/* ----------------------- events ----------------------- */
function bindListEvents() {
  $('#search').addEventListener('input', debounce(e => {
    state.search = e.target.value.trim().toLowerCase(); renderGrid();
  }, 150));

  $('#cat-filter').addEventListener('change', e => { state.category = e.target.value; renderGrid(); });
  $('#lang-filter').addEventListener('change', e => { state.language = e.target.value; renderGrid(); });

  $$('.tab').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));

  // three-dot menu
  const menu = $('#menu'), menuBtn = $('#menu-btn');
  const closeMenu = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
  menuBtn.addEventListener('click', e => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeMenu(); closeDrawer(); $$('.modal').forEach(m => m.hidden = true); }
  });
  menu.addEventListener('click', e => {
    const btn = e.target.closest('button'); if (!btn) return;
    closeMenu();
    const act = btn.dataset.act;
    if (act === 'all')  { switchTab('all'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (act === 'fav')  { switchTab('fav'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (act === 'cats') { openDrawer(); }
    if (act === 'tg')   { window.open(TELEGRAM_URL, '_blank', 'noopener'); }
    if (act === 'share') { shareApp(); }
    if (act === 'about') { $('#about-modal').hidden = false; }
  });

  // theme
  $('#theme-btn').addEventListener('click', () => { $('#theme-modal').hidden = false; });
  $('#theme-grid').addEventListener('click', e => {
    const b = e.target.closest('.theme-opt'); if (!b) return;
    applyTheme(b.dataset.theme);
  });
  $$('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('.modal-close')) m.hidden = true; });
  });

  // drawer
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', () => { closeDrawer(); });
  $('#drawer-search').addEventListener('input', debounce(e => renderDrawerList(e.target.value.trim().toLowerCase()), 150));

  // grid delegation: card click -> player, star -> fav
  $('#grid').addEventListener('click', e => {
    const star = e.target.closest('.fav-star');
    if (star) {
      e.stopPropagation();
      toggleFav(star.dataset.id);
      star.classList.toggle('active', getFavs().includes(star.dataset.id));
      if (state.tab === 'fav') renderGrid();
      return;
    }
    const card = e.target.closest('.card');
    if (card) {
      saveState();
      location.href = './?id=' + encodeURIComponent(card.dataset.id);
    }
  });

  $('#drawer-list').addEventListener('click', e => {
    const row = e.target.closest('.drawer-row');
    if (row) { saveState(); location.href = './?id=' + encodeURIComponent(row.dataset.id); }
  });
  $('#drawer-chips').addEventListener('click', e => {
    const chip = e.target.closest('.chip'); if (!chip) return;
    state.category = chip.dataset.cat;
    $('#cat-filter').value = state.category;
    renderGrid(); renderDrawerList(($('#drawer-search').value || '').trim().toLowerCase());
    $$('#drawer-chips .chip').forEach(c => c.classList.toggle('active', c === chip));
  });
}

function switchTab(tab) {
  state.tab = tab;
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  renderGrid();
}

function shareApp() {
  const url = location.origin + location.pathname;
  if (navigator.share) {
    navigator.share({ title: BRAND_NAME, text: TAGLINE, url }).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => toast('Link copied'));
  }
}

let toastTimer;
function toast(msg) {
  let t = $('#toast');
  if (!t) {
    t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t);
  }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}

/* ----------------------- drawer ----------------------- */
function openDrawer() {
  renderDrawerChips(); renderDrawerList('');
  $('#drawer').classList.add('open');
  $('#scrim').hidden = false;
}
function closeDrawer() {
  $('#drawer').classList.remove('open');
  $('#scrim').hidden = true;
}
function renderDrawerChips() {
  const cats = [...new Set(CHANNELS.map(c => c.group))].sort();
  $('#drawer-chips').innerHTML =
    `<button class="chip active" data-cat="all">All</button>` +
    cats.map(c => `<button class="chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}
function renderDrawerList(q) {
  const favs = getFavs();
  let list = CHANNELS.filter(c =>
    (!q || c.name.toLowerCase().includes(q)) &&
    (state.category === 'all' || c.group === state.category));
  $('#drawer-list').innerHTML = list.slice(0, 300).map(c => `
    <button class="drawer-row" data-id="${esc(c.id)}">
      <img src="${esc(c.logo || NO_LOGO)}" alt="" loading="lazy" onerror="this.src='${NO_LOGO}'">
      <span class="dr-name">${esc(c.name)}${favs.includes(c.id) ? ' ★' : ''}</span>
      <span class="dr-group">${esc(c.group)}</span>
    </button>`).join('') || '<p class="muted pad">No channels found</p>';
}

/* ----------------------- state restore ----------------------- */
function saveState() {
  try { sessionStorage.setItem(STATE_KEY, JSON.stringify({
    tab: state.tab, search: state.search,
    category: state.category, language: state.language })); } catch (e) {}
}
function restoreState() {
  try {
    const s = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null');
    if (s) {
      state.tab = s.tab || 'all'; state.search = s.search || '';
      state.category = s.category || 'all'; state.language = s.language || 'all';
    }
  } catch (e) {}
  if (state.search) $('#search').value = state.search;
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === state.tab));
}

/* ----------------------- loading ----------------------- */
let loaderDone = false;
function runLoader() {
  const bar = $('#loader-bar'), msg = $('#loader-msg');
  let pct = 0;
  const tick = setInterval(() => {
    if (loaderDone || pct >= 92) { if (loaderDone) clearInterval(tick); return; }
    pct = Math.min(92, pct + Math.random() * 9);
    bar.style.width = pct + '%';
  }, 200);
  // fallback dismiss after 12s no matter what
  setTimeout(() => { if (!loaderDone) { loaderDone = true; dismissLoader(); msg.textContent = 'Still loading — you can browse below.'; } }, 12000);
}
function dismissLoader() {
  const l = $('#loader');
  if (!l || l.classList.contains('hide')) return;
  $('#loader-bar').style.width = '100%';
  setTimeout(() => l.classList.add('hide'), 250);
  setTimeout(() => l.remove(), 700);
}

function loadPlaylist() {
  runLoader();
  const cached = readCache();
  const fresh = cached && (Date.now() - cached.time < CACHE_TTL_MS);

  if (cached) {
    CHANNELS = parseM3U(cached.text);
    renderAll();
  }

  if (fresh) {
    // cache is fresh — no background refresh needed right now
    loaderDone = true; dismissLoader();
    return;
  }

  fetch(PLAYLIST_URL, { cache: 'no-store' })
    .then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
    .then(text => {
      const chans = parseM3U(text);
      if (!chans.length) throw new Error('empty playlist');
      writeCache(text);
      const wasEmpty = !CHANNELS.length;
      CHANNELS = chans;
      loaderDone = true; dismissLoader();
      renderAll();
      if (!wasEmpty) toast('Channel list updated');
    })
    .catch(err => {
      console.warn('Playlist fetch failed:', err);
      if (CHANNELS.length) {
        // stale-while-revalidate: keep showing stale cache
        loaderDone = true; dismissLoader();
        toast('Offline mode — showing cached channels');
      } else {
        $('#loader-msg').textContent = 'Failed to load channels. Check connection and reload.';
        setTimeout(() => { loaderDone = true; dismissLoader(); renderAll(); }, 1500);
      }
    });
}

/* ----------------------- rendering ----------------------- */
function renderAll() {
  renderHeroStats();
  renderFilters();
  renderGrid();
  renderDrawerChips();
}

function renderHeroStats() {
  $('#st-total').textContent = CHANNELS.length.toLocaleString();
  $('#st-cats').textContent  = new Set(CHANNELS.map(c => c.group)).size.toLocaleString();
  $('#st-langs').textContent = new Set(CHANNELS.map(c => c.language)).size.toLocaleString();
  $('#about-stats').textContent = CHANNELS.length.toLocaleString() + ' channels • ' +
    new Set(CHANNELS.map(c => c.group)).size + ' categories • ' +
    new Set(CHANNELS.map(c => c.language)).size + ' languages';
}

function renderFilters() {
  const cats = [...new Set(CHANNELS.map(c => c.group))].sort();
  const langs = [...new Set(CHANNELS.map(c => c.language))].sort();
  $('#cat-filter').innerHTML = '<option value="all">All Categories</option>' +
    cats.map(c => `<option value="${esc(c)}"${state.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('#lang-filter').innerHTML = '<option value="all">All Languages</option>' +
    langs.map(l => `<option value="${esc(l)}"${state.language === l ? ' selected' : ''}>${esc(l)}</option>`).join('');
  if (state.category !== 'all' && !cats.includes(state.category)) {
    state.category = 'all'; $('#cat-filter').value = 'all';
  }
  if (state.language !== 'all' && !langs.includes(state.language)) {
    state.language = 'all'; $('#lang-filter').value = 'all';
  }
}

function filteredChannels() {
  const favs = getFavs();
  return CHANNELS.filter(c => {
    if (state.tab === 'fav' && !favs.includes(c.id)) return false;
    if (state.category !== 'all' && c.group !== state.category) return false;
    if (state.language !== 'all' && c.language !== state.language) return false;
    if (state.search && !c.name.toLowerCase().includes(state.search)) return false;
    return true;
  });
}

function renderGrid() {
  const list = filteredChannels();
  const favs = getFavs();
  const grid = $('#grid');
  $('#empty').hidden = list.length > 0;

  if (!list.length) {
    $('#empty-msg').textContent = state.tab === 'fav'
      ? 'No favorites yet — tap the star on any channel'
      : 'No channels found';
    grid.innerHTML = '';
    return;
  }

  let html = '', sinceAd = 0;
  list.forEach((c, i) => {
    html += `
    <article class="card" data-id="${esc(c.id)}">
      <span class="badge">LIVE</span>
      <button class="fav-star${favs.includes(c.id) ? ' active' : ''}" data-id="${esc(c.id)}" title="Favorite" aria-label="Toggle favorite">
        <svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/></svg>
      </button>
      <img class="logo" src="${esc(c.logo || NO_LOGO)}" alt="" loading="lazy" onerror="this.src='${NO_LOGO}'">
      <h3 class="card-name" title="${esc(c.name)}">${esc(c.name)}</h3>
      <p class="card-group">${esc(c.group)}</p>
      <button class="watch">Watch</button>
    </article>`;
    sinceAd++;
    // in-feed ad after every 8th card
    if (sinceAd === 8 && i < list.length - 1) {
      html += `<div class="ad-card ad-slot"><span class="ad-ph">Ad Slot</span></div>`;
      sinceAd = 0;
    }
  });
  grid.innerHTML = html;

  // hydrate in-feed ad slots
  if (ADSTERRA_BANNER_KEY) $$('.ad-card').forEach((el, idx) => {
    el.id = 'adsterra-feed-' + idx;
    el.classList.remove('ad-empty');
    loadAdsterraBanner(el.id, ADSTERRA_BANNER_KEY);
  });
}

function toggleFav(id) {
  const favs = getFavs();
  const i = favs.indexOf(id);
  if (i === -1) favs.push(id); else favs.splice(i, 1);
  setFavs(favs);
}

/* ----------------------- ads (list view only) ----------------------- */
function injectListAds() {
  loadAdsterraBanner('adsterra-top', ADSTERRA_BANNER_KEY);
  loadAdsterraSocialBar(ADSTERRA_SOCIAL_BAR_KEY);
  loadAdsterraPopunder(ADSTERRA_POPUNDER_KEY);
  const sticky = $('#adsterra-sticky');
  if (!ADSTERRA_BANNER_KEY) { sticky.classList.add('ad-empty'); sticky.innerHTML = '<span class="ad-ph">Ad Slot</span>'; }
  else { sticky.id = 'adsterra-sticky-live'; loadAdsterraBanner('adsterra-sticky-live', ADSTERRA_BANNER_KEY); }
}

/* ==================================================================
   VIEW 2 — PLAYER
   ================================================================== */
function initPlayerView(id) {
  const cached = readCache();
  const channels = cached ? parseM3U(cached.text) : [];
  const ch = channels.find(c => c.id === id);

  document.body.innerHTML = `
  <div class="player-page">
    <div class="player-top">
      <a class="back" href="./"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg> Back</a>
      <h1 class="player-title">${esc(ch ? ch.name : 'Channel not found')}</h1>
      <span class="player-brand">${esc(BRAND_NAME)}</span>
    </div>
    <div class="player-stage">
      <video id="video" controls autoplay playsinline poster=""></video>
      <div id="player-error" class="player-error" hidden>
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 8v5M12 16.5v.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        <p id="player-error-msg">Playback failed</p>
        <a class="btn" href="./">Back to channels</a>
      </div>
      <div id="player-meta" class="player-meta" hidden>
        <span id="stat-mbps">– Mbps</span><span class="dot-sep">•</span><span>LIVE</span>
      </div>
    </div>
  </div>`;

  if (!ch) { showPlayerError('Channel not found in cached playlist. Go back and reload the list.'); return; }
  document.title = ch.name + ' — ' + BRAND_NAME;

  track(ch);
  startPlayback(ch);
}

function showPlayerError(msg) {
  const e = $('#player-error');
  $('#player-error-msg').textContent = msg;
  e.hidden = false;
}

function track(ch) {
  if (!TRACK_URL) return;
  try {
    fetch(TRACK_URL + (TRACK_URL.includes('?') ? '&' : '?') +
      'id=' + encodeURIComponent(ch.id) + '&name=' + encodeURIComponent(ch.name) + '&t=' + Date.now(),
      { method: 'GET', keepalive: true, cache: 'no-store' }).catch(() => {});
  } catch (e) {}
}

async function startPlayback(ch) {
  const video = $('#video');
  const url = ch.url;

  // native HLS fallback (Safari) when Shaka unavailable
  if (!window.shaka) {
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url;
      showMeta();
      return;
    }
    showPlayerError('Player library failed to load. Check your connection and reload.');
    return;
  }

  shaka.polyfill.installAll();
  const player = new shaka.Player();
  window.__shakaPlayer = player;
  try {
    await player.attach(video);
  } catch (e) {
    showPlayerError('Could not attach player.');
    return;
  }

  // DRM: ClearKey from KODIPROP
  if (ch.licKey && /clearkey/i.test(ch.licType || 'clearkey')) {
    try {
      let keys = {};
      const k = ch.licKey.trim();
      if (k.startsWith('{')) {
        const j = JSON.parse(k);
        (j.keys || []).forEach(pair => {
          const kid = pair.kid || pair.kty && pair.k;
          if (pair.kid && pair.k) keys[pair.kid] = pair.k;
        });
      } else {
        // kodi "keyid:key" (possibly comma-separated)
        k.split(',').forEach(pair => {
          const [kid, key] = pair.split(':');
          if (kid && key) keys[kid.trim()] = key.trim();
        });
      }
      if (Object.keys(keys).length) player.configure({ drm: { clearKeys: keys } });
    } catch (e) { console.warn('ClearKey parse failed', e); }
  }

  player.addEventListener('error', ev => {
    const d = (ev.detail || {});
    showPlayerError('Stream error (' + (d.code || 'unknown') + '). The stream may be offline or geo-blocked.');
  });

  try {
    await player.load(url);
    showMeta();
  } catch (e) {
    console.warn('Load failed', e);
    showPlayerError('Failed to load stream. It may be offline, expired, or unsupported.');
  }
}

function showMeta() {
  const meta = $('#player-meta');
  meta.hidden = false;
  if (!window.shaka) return;
  const iv = setInterval(() => {
    const v = $('#stat-mbps');
    if (!v) { clearInterval(iv); return; }
    try {
      const bw = player_getBw();
      v.textContent = bw ? (bw / 1e6).toFixed(1) + ' Mbps' : '– Mbps';
    } catch (e) {}
  }, 2000);
}
let _playerRef = null;
function player_getBw() {
  // bandwidth comes from the live player instance stored at load time
  try { return window.__shakaPlayer ? window.__shakaPlayer.getStats().estimatedBandwidth : 0; }
  catch (e) { return 0; }
}

/* ==================================================================
   ROUTER + BOOT
   ================================================================== */
function boot() {
  const saved = (() => { try { return localStorage.getItem(THEME_KEY) || 'default'; } catch (e) { return 'default'; } })();
  applyTheme(saved);

  if (!PLAYLIST_URL) {
    document.body.innerHTML = '<div class="loader"><div class="loader-inner"><h1 class="loader-brand">' +
      esc(BRAND_NAME) + '</h1><p class="loader-msg">Worker URL missing — set it in assets/loader.js ' +
      '(see comment at top of file).</p></div></div>';
    return;
  }

  const id = new URLSearchParams(location.search).get('id');
  if (id) initPlayerView(id);
  else initListView();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}

/* node test hook */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseM3U, hashStr };
}
