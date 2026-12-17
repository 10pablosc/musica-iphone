import { CONFIG } from './config.js';
import { createDriveSource } from './drive.js';
import { createDemoSource } from './demo.js';
import { createLearner } from './learn.js';
import { filterTracks, emptyFilter, facetCounts, artistsIn, search, createQueue, formatTime, loadFilter, gradientFor, ERAS } from './logic.js';

const params = new URLSearchParams(location.search);
const DEMO = params.get('demo') === '1';
const source = DEMO ? createDemoSource() : createDriveSource(CONFIG);
const root = document.getElementById('app');

// ---------- tiny DOM helper (always textContent, never innerHTML with data) ----------
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
};
const svg = (d, vb = '0 0 24 24') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s; };
function skipIcon(dir) { // circular arrow with "10"
  const NS = 'http://www.w3.org/2000/svg', el = (n, a) => { const e = document.createElementNS(NS, n); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  const s = el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  const g = el('g', dir > 0 ? { transform: 'translate(24 0) scale(-1 1)' } : {});
  g.append(el('path', { d: 'M12 4.5a7.5 7.5 0 1 1-7.5 7.5', fill: 'none', stroke: '#fff', 'stroke-width': '1.8', 'stroke-linecap': 'round' }), el('path', { d: 'M12 1.2 7.8 4.5 12 7.8z' }));
  const t = el('text', { x: '12', y: '15.4', 'text-anchor': 'middle', 'font-size': '8.5', 'font-weight': '700', fill: '#fff', 'font-family': 'system-ui,sans-serif' }); t.textContent = '10';
  s.append(g, t); return s;
}
const ICON = {
  home: 'M12 3 3 10v11h6v-7h6v7h6V10z', search: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z',
  lib: 'M4 4h3v16H4zm5 0h3v16H9zm5.5.5 3-1 4.5 15.5-3 1z', play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  next: 'M6 18l8.5-6L6 6zm10-12v12h2V6z', prev: 'M6 6h2v12H6zm3.5 6 8.5 6V6z', down: 'M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z',
  shuffle: 'M10.6 9.2 5.4 4 4 5.4l5.2 5.2zM14.5 4l2.0 2-12.5 12.5 1.4 1.4L18 7.5l2 2V4zm.5 9.8-1.4 1.4 3.4 3.4-2 2H20v-5.5l-2 2z',
  note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3z',
};

// ---------- state ----------
let lib = null, tracks = [], filter = loadFilter(localStorage.getItem('mi.filter'));
let view = 'home', cur = null, playing = false, loading = false, fullOpen = false;
const queue = createQueue();
const learner = createLearner(localStorage);
let byFile = new Map(), curStarted = false, upNext = null, curListened = 0, curRewinds = 0, lastT = 0;
const audio = new Audio(); audio.preload = 'auto'; audio.setAttribute('playsinline', '');
if (params.get('mute') === '1' || DEMO) audio.muted = true; // tests and demo are always silent
const saveFilter = () => localStorage.setItem('mi.filter', JSON.stringify(filter));
const pool = () => filterTracks(tracks, filter);
const hue = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };
const tileBg = (s) => `linear-gradient(135deg, hsl(${hue(s)},65%,48%), hsl(${(hue(s) + 40) % 360},70%,30%))`;
const filterActive = () => filter.cats.length + filter.eras.length + filter.genres.length + filter.noArtists.length;

// ---------- covers ----------
const colors = new Map();
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); e.target._load?.(); } }), { rootMargin: '200px' }) : null;
function cover(t, cls = '') {
  const el = h('div', { class: 'cover ph ' + cls, role: 'img', 'aria-label': 'Carátula' });
  el._load = async () => {
    const url = await source.coverUrl(t).catch(() => null);
    if (url) { el.style.backgroundImage = `url("${url}")`; el.classList.remove('ph'); }
  };
  io ? io.observe(el) : el._load();
  return el;
}
async function colorOf(t) {
  if (colors.has(t.file)) return colors.get(t.file);
  const url = await source.coverUrl(t).catch(() => null);
  if (!url) return null;
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; const rgb = [d[0], d[1], d[2]]; colors.set(t.file, rgb); ok(rgb); } catch { ok(null); } };
    img.onerror = () => ok(null); img.src = url;
  });
}

// ---------- audio ----------
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let unlocked = false;
function unlockAudio() { // iOS only lets an <audio> play later (after a download) if it was started once from a tap
  if (unlocked) return; unlocked = true;
  const m = audio.muted; audio.muted = true; audio.src = SILENT; audio.play().catch(() => {}).finally(() => { audio.muted = m || DEMO || params.get('mute') === '1'; });
}
let token = 0, failures = 0, prefetched = false, loadCtl = null;
function maybePrefetch() { // saves mobile data: skipping around never downloads songs nobody listens to
  if (prefetched || !cur || !audio.duration || navigator.connection?.saveData) return;
  if (audio.currentTime < 30 || audio.currentTime / audio.duration < 0.6) return; // only once the song is clearly being listened to
  prefetched = true;
  const ahead = upcoming(); if (ahead) source.audioUrl(ahead).catch(() => {});
}
function leaveCurrent() { // what you did with this song (how much you heard) is what the app learns from
  if (cur && curStarted) learner.finish(cur.file, curListened, audio.duration, curRewinds);
  curStarted = false; upNext = null;
}
const liveState = () => (cur && curStarted && audio.duration ? { file: cur.file, e: learner.engagement(curListened / audio.duration, curRewinds) } : null);
function upcoming() { // the song that will follow (lets the app download it ahead of time)
  return (upNext = upNext || learner.next(pool(), byFile, liveState()));
}
async function playTrack(t, how = 'next') {
  if (!t) { toast('No hay canciones con este filtro'); return; }
  if (cur !== t || curStarted) leaveCurrent();
  curListened = 0; curRewinds = 0; lastT = 0;
  unlockAudio();
  const my = ++token;
  loadCtl?.abort(); loadCtl = new AbortController(); const signal = loadCtl.signal; // a skipped song stops downloading
  cur = t; loading = true; playing = false; renderPlayer(); setMediaSession(t);
  try {
    const url = await source.audioUrl(t, signal);
    if (my !== token) return;
    audio.src = url; await audio.play(); playing = true;
  } catch (e) {
    if (my !== token) return;
    if (e?.name === 'NotAllowedError') { playing = false; toast('Toca ▶ para empezar'); }
    else {
      failures++; loading = false; renderPlayer();
      if (failures >= 3) { failures = 0; toast((e?.message || 'Error') + '. Pausado; toca una canción para reintentar.'); return; }
      toast('No se pudo cargar «' + t.title + '». ' + (e?.message || ''));
      setTimeout(() => { if (my === token) next(); }, 1200); return;
    }
  }
  failures = 0; loading = false; renderPlayer(); renderLists();
  prefetched = false; // the next song is downloaded later, once this one has really started to be listened to
  colorOf(t).then((rgb) => { if (cur === t) applyColor(rgb); });
}
function next() {
  const pre = upNext; leaveCurrent();
  const t = pre || learner.next(pool(), byFile);
  if (t) queue.play(t.file);
  playTrack(t);
}
function prev() { if (audio.currentTime > 4) { audio.currentTime = 0; return; } const t = queue.prev(tracks); if (t) playTrack(t); else audio.currentTime = 0; }
function pickAndPlay(t) { if (cur) leaveCurrent(); learner.startSession(true); queue.play(t.file); playTrack(t); }
function shuffleAll() { if (cur) leaveCurrent(); learner.startSession(false); queue.reset(); next(); }
function seekBy(sec) { if (!cur || !audio.duration) return; audio.currentTime = Math.max(0, Math.min(audio.duration - 0.2, audio.currentTime + sec)); updateProgress(); }
function togglePlay() { unlockAudio(); if (!cur) return shuffleAll(); if (audio.paused) audio.play().then(() => { playing = true; renderPlayer(); }).catch(() => {}); else { audio.pause(); } }
audio.addEventListener('play', () => { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; playing = true; renderPlayer(); renderLists(); });
audio.addEventListener('pause', () => { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; playing = false; renderPlayer(); renderLists(); });
audio.addEventListener('ended', () => { if (audio.src === SILENT) return; next(); });
document.addEventListener('keydown', (e) => { // keyboard shortcuts on the computer
  if (!cur || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,select')) return;
  if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? next() : seekBy(10); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? prev() : seekBy(-10); }
});
audio.addEventListener('playing', () => { if (audio.src !== SILENT && !curStarted) { curStarted = true; lastT = audio.currentTime; } });
audio.addEventListener('seeking', () => { if (curStarted) { if (audio.currentTime < lastT - 2) curRewinds++; lastT = audio.currentTime; } }); // going back = you liked it
audio.addEventListener('timeupdate', () => {
  updateProgress();
  if (curStarted && audio.src !== SILENT && !audio.paused && !audio.seeking) { const d = audio.currentTime - lastT; if (d > 0 && d < 2) curListened += d; lastT = audio.currentTime; } // only time really heard (seeking forward does not count)
  maybePrefetch();
});
audio.addEventListener('loadedmetadata', updateProgress);

function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: 'Mi música' });
  source.coverUrl(t).then((u) => { if (u && cur === t) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: 'Mi música', artwork: [{ src: u, sizes: '320x320' }] }); }).catch(() => {});
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
  set('play', () => audio.play()); set('pause', () => audio.pause()); set('nexttrack', next); set('previoustrack', prev);
  set('seekto', (d) => { if (d.seekTime != null) audio.currentTime = d.seekTime; });
  // NOT seekbackward/seekforward: iOS then replaces the previous/next buttons (lock screen, CarPlay) with +-10 s ones
}

// ---------- UI pieces ----------
let toastEl = null, toastT = 0;
function toast(msg) { toastEl?.remove(); toastEl = h('div', { class: 'toast', role: 'status' }, msg); document.body.append(toastEl); clearTimeout(toastT); toastT = setTimeout(() => toastEl?.remove(), 2600); }

function trackRow(t) {
  const now = cur && cur.file === t.file;
  const eq = h('span', { class: 'eq' }, h('i'), h('i'), h('i'));
  return h('button', { class: 'row' + (now ? ' now' : '') + (now && !playing ? ' paused' : ''), 'data-file': t.file, onclick: () => { pickAndPlay(t); } },
    cover(t), h('div', { class: 'meta' }, h('b', {}, t.title), h('span', {}, [t.artist, t.year || ''].filter(Boolean).join(' · '))), eq);
}
function openSheet(title, body) {
  const scrim = h('div', { class: 'scrim' });
  const close = () => { sheet.classList.remove('show'); scrim.classList.remove('show'); setTimeout(() => { sheet.remove(); scrim.remove(); }, 300); };
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': title }, h('div', { class: 'grab' }), h('header', {}, h('h3', {}, title), h('button', { class: 'link', onclick: close }, 'Hecho')), body);
  scrim.addEventListener('click', close);
  document.body.append(scrim, sheet);
  requestAnimationFrame(() => { sheet.classList.add('show'); scrim.classList.add('show'); });
  return close;
}
function toggle(list, v) { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); else list.push(v); }
function changeFilter() { saveFilter(); queue.reset(); renderView(); }

function facetSheet(kind) {
  const names = { cats: 'Categorías', eras: 'Épocas', genres: 'Géneros', artists: 'Artistas' };
  const body = h('div', { class: 'body' + (kind === 'artists' ? ' list' : '') });
  const draw = () => {
    body.replaceChildren();
    if (kind === 'artists') {
      artistsIn(tracks, filter).forEach((a) => body.append(h('button', { class: 'arow' + (a.on ? ' on' : ''), onclick: () => { toggle(filter.noArtists, a.name); saveFilter(); queue.reset(); draw(); renderView(); } }, h('span', {}, a.name || 'Sin artista'), h('span', { style: 'display:flex;align-items:center' }, h('small', {}, a.n), h('span', { class: 'sw' })))));
      return;
    }
    const c = facetCounts(tracks, filter, lib.cats, lib.eras || ERAS, lib.genres)[kind];
    c.forEach((o) => { const on = filter[kind].includes(o.id); body.append(h('button', { class: 'pill' + (on ? ' on' : ''), disabled: !on && o.n === 0, onclick: () => { toggle(filter[kind], o.id); saveFilter(); queue.reset(); draw(); renderView(); } }, o.label, h('small', {}, o.n))); });
  };
  draw();
  openSheet(names[kind], body);
}

function filterSummary() {
  const parts = [];
  if (filter.cats.length) parts.push(filter.cats.join(', '));
  if (filter.eras.length) parts.push(filter.eras.map((id) => (lib.eras || ERAS).find((e) => e[0] === id)?.[1] || id).join(', '));
  if (filter.genres.length) parts.push(filter.genres.map((id) => lib.genres.find((g) => g[0] === id)?.[1] || id).join(', '));
  if (filter.noArtists.length) parts.push(filter.noArtists.length + (filter.noArtists.length === 1 ? ' artista apagado' : ' artistas apagados'));
  return parts.join(' · ');
}
function clearFilter() { filter = emptyFilter(); changeFilter(); }
const filterLine = () => h('div', { class: 'filtro-activo' }, filterActive() ? [h('span', {}, 'Filtro: ', h('b', {}, filterSummary())), h('button', { class: 'link', onclick: clearFilter }, 'Quitar')] : [h('span', {}, 'Todas tus canciones · ' + tracks.length)]);

// ---------- views ----------
function greeting() { const hr = new Date().getHours(); return hr < 7 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches'; }

function toggleFacet(kind, id) { // several eras/genres/categories can be combined; tap again to remove
  const on = filter[kind].includes(id);
  filter = { ...filter, [kind]: on ? filter[kind].filter((x) => x !== id) : [...filter[kind], id] };
  changeFilter();
}

function homeView() {
  const v = h('div', { class: 'view', id: 'view' });
  v.append(h('div', { class: 'glow' }), h('h1', { class: 'title' }, greeting()), h('p', { class: 'sub' }, 'Tu música, donde estés'));
  v.append(h('button', { class: 'hero', id: 'shuffle', onclick: shuffleAll }, svg(ICON.shuffle), 'Reproducir aleatorio'), filterLine());
  const cats = facetCounts(tracks, emptyFilter(), lib.cats, lib.eras || ERAS, lib.genres);
  v.append(h('section', { class: 'section' }, h('h2', {}, 'Tus categorías'), h('div', { class: 'grid' }, cats.cats.filter((c) => c.n).map((c) => h('button', { class: 'tile' + (filter.cats.includes(c.id) ? ' on' : ''), style: 'background:' + tileBg(c.id), onclick: () => toggleFacet('cats', c.id) }, c.label, h('small', {}, c.n + ' canciones'))))));
  const rail = (title, items, kind) => h('section', { class: 'section' }, h('h2', {}, title), h('div', { class: 'rail' }, items.filter((o) => o.n).map((o) => h('button', { class: 'chipcard' + (filter[kind].includes(o.id) ? ' on' : ''), onclick: () => toggleFacet(kind, o.id) }, o.label, h('small', {}, o.n)))));
  v.append(rail('Por época', cats.eras, 'eras'), rail('Por género', cats.genres, 'genres'));
  const cards = (title, list) => { if (list.length) v.append(h('section', { class: 'section' }, h('h2', {}, title), h('div', { class: 'rail' }, list.map((t) => h('button', { class: 'card', onclick: () => pickAndPlay(t) }, cover(t), h('b', {}, t.title), h('span', {}, t.artist || ' ')))))); };
  cards('Para ti', learner.forYou(pool()));
  cards('Lo que más escuchas', learner.mostPlayed(pool()));
  cards('Vuelve a escuchar', learner.rediscover(pool()));
  const pick = [...pool()].sort(() => Math.random() - 0.5).slice(0, 12);
  if (pick.length) v.append(h('section', { class: 'section' }, h('h2', {}, 'Para descubrir'), h('div', { class: 'rail' }, pick.map((t) => h('button', { class: 'card', onclick: () => pickAndPlay(t) }, cover(t), h('b', {}, t.title), h('span', {}, t.artist || ' '))))));
  return v;
}

let searchQ = '';
function searchView() {
  const v = h('div', { class: 'view', id: 'view' });
  const results = h('div', { id: 'results' });
  const input = h('input', { type: 'search', id: 'q', placeholder: 'Canciones o artistas', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'search', 'aria-label': 'Buscar', value: searchQ });
  const clear = h('button', { class: 'clear', 'aria-label': 'Borrar búsqueda', onclick: () => { input.value = ''; draw(); input.focus(); } }, '×');
  const draw = () => {
    searchQ = input.value; clear.classList.toggle('hidden', !searchQ);
    results.replaceChildren();
    if (!searchQ.trim()) {
      const c = facetCounts(tracks, emptyFilter(), lib.cats, lib.eras || ERAS, lib.genres);
      results.append(h('section', { class: 'section' }, h('h2', {}, 'Explorar todo'), h('div', { class: 'grid' }, [...c.genres.filter((g) => g.n).map((g) => ({ ...g, kind: 'genres' })), ...c.eras.filter((g) => g.n).map((g) => ({ ...g, kind: 'eras' }))].map((o) => h('button', { class: 'tile', style: 'background:' + tileBg(o.id), onclick: () => { filter = { ...emptyFilter(), [o.kind]: [o.id] }; saveFilter(); queue.reset(); go('lib'); } }, o.label, h('small', {}, o.n + ' canciones'))))));
      return;
    }
    const r = search(tracks, searchQ);
    if (!r.length) results.append(h('div', { class: 'empty' }, 'No hay resultados para «' + searchQ.trim().slice(0, 60) + '».', h('br'), 'Prueba con otra palabra.'));
    else results.append(h('div', { class: 'count' }, h('span', {}, r.length + (r.length === 1 ? ' resultado' : ' resultados'))), ...r.slice(0, 100).map(trackRow));
  };
  input.addEventListener('input', draw);
  v.append(h('h1', { class: 'title' }, 'Buscar'), h('div', { class: 'searchbox' }, svg(ICON.search), input, clear), results);
  draw();
  return v;
}

function libView() {
  const v = h('div', { class: 'view', id: 'view' });
  const chip = (kind, label, n) => h('button', { class: 'chip' + (n ? ' on' : ''), 'data-kind': kind, onclick: () => facetSheet(kind) }, label, n ? h('span', { class: 'n' }, n) : null);
  const list = pool();
  v.append(h('div', { class: 'libhead' }, h('h1', { class: 'title' }, 'Tu biblioteca'),
    h('div', { class: 'chips' }, chip('cats', 'Categorías', filter.cats.length), chip('eras', 'Épocas', filter.eras.length), chip('genres', 'Géneros', filter.genres.length), chip('artists', 'Artistas', filter.noArtists.length))));
  v.append(h('div', { class: 'count' }, h('span', { id: 'count' }, list.length + (list.length === 1 ? ' canción' : ' canciones')), filterActive() ? h('button', { class: 'link', onclick: clearFilter }, 'Quitar filtros') : null));
  if (!list.length) v.append(h('div', { class: 'empty' }, 'Ninguna canción cumple todos los filtros.', h('br'), 'Quita alguno para ver más.'));
  else { v.append(h('button', { class: 'hero', onclick: shuffleAll, style: 'margin:6px 0 10px' }, svg(ICON.shuffle), 'Aleatorio')); [...list].sort((a, b) => (a.artist || '').localeCompare(b.artist || '', 'es') || a.title.localeCompare(b.title, 'es')).forEach((t) => v.append(trackRow(t))); }
  const used = source.stats?.().bytes;
  if (used) v.append(h('p', { class: 'sub', style: 'margin-top:18px;text-align:center' }, 'Datos descargados en esta visita: ' + (used / 1048576).toFixed(1) + ' MB'));
  const st = learner.stats();
  if (st.plays) v.append(h('p', { class: 'sub', style: 'margin-top:10px;text-align:center' }, 'He aprendido de ' + st.plays + ' escuchas (' + st.completes + ' completas). ', h('button', { class: 'link', onclick: () => { learner.reset(); renderView(); toast('He olvidado lo aprendido'); } }, 'Olvidar')));
  return v;
}

const VIEWS = { home: homeView, search: searchView, lib: libView };
function renderView() {
  const old = document.getElementById('view'); const keep = old && old.dataset.v === view ? old.scrollTop : 0;
  const nv = VIEWS[view](); nv.dataset.v = view;
  old ? old.replaceWith(nv) : root.prepend(nv);
  nv.scrollTop = keep;
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === view));
}
function renderLists() { // only refresh the "now playing" marks, keeping scroll and typing
  document.querySelectorAll('.row').forEach((r) => { const now = cur && r.dataset.file === cur.file; r.classList.toggle('now', !!now); r.classList.toggle('paused', !!now && !playing); });
}
function go(v) { view = v; renderView(); }

// ---------- player (mini + full) ----------
let mini, full, miniColor = null;
function buildPlayers() {
  mini = h('div', { class: 'mini hidden', id: 'mini', onclick: (e) => { if (e.target.closest('.ib')) return; openFull(); } });
  full = h('div', { class: 'full', id: 'full', role: 'dialog', 'aria-label': 'Reproductor' });
  document.body.append(mini, full);
}
const icBtn = (cls, icon, label, fn) => h('button', { class: cls, type: 'button', 'aria-label': label, onclick: (e) => { e.stopPropagation(); fn(); } }, svg(icon));
function renderPlayer() {
  if (!cur) return;
  mini.classList.remove('hidden');
  mini.replaceChildren(cover(cur), h('button', { class: 'meta', type: 'button', 'aria-label': 'Abrir reproductor: ' + cur.title }, h('b', {}, cur.title), h('span', {}, cur.artist || '')),
    loading ? h('span', { class: 'ib', role: 'status', 'aria-label': 'Cargando' }, h('div', { class: 'spin', style: 'border-color:#ffffff40;border-top-color:#fff' })) : icBtn('ib', playing ? ICON.pause : ICON.play, playing ? 'Pausar' : 'Reproducir', togglePlay),
    icBtn('ib', ICON.next, 'Siguiente', next), h('div', { class: 'prog' }, h('i', { id: 'miniprog' })));
  full.classList.toggle('paused', !playing);
  const scr = h('input', { type: 'range', id: 'scrub', min: 0, max: 1000, value: 0, 'aria-label': 'Posición' });
  scr.addEventListener('input', () => { if (audio.duration) audio.currentTime = (scr.value / 1000) * audio.duration; });
  full.replaceChildren(
    h('div', { class: 'top' }, h('button', { 'aria-label': 'Cerrar', id: 'closefull', onclick: closeFull }, svg(ICON.down)), h('span', {}, filterActive() ? 'Filtro activo' : 'Aleatorio'), h('span', { style: 'width:44px' })),
    h('div', { class: 'art' }, cover(cur)),
    h('div', { class: 'info' }, h('b', {}, cur.title), h('span', {}, cur.artist || 'Artista desconocido'), h('small', {}, [cur.year || '', ...(cur.cats || [])].filter(Boolean).join(' · '))),
    h('div', { class: 'scrub' }, scr, h('div', { class: 'times' }, h('span', { id: 'tcur' }, '0:00'), h('span', { id: 'tdur' }, '0:00'))),
    h('div', { class: 'ctrls' }, h('button', { class: 'skip', id: 'backbtn', 'aria-label': 'Retroceder 10 segundos', onclick: () => seekBy(-10) }, skipIcon(-1)), h('button', { 'aria-label': 'Anterior', id: 'prevbtn', onclick: prev }, svg(ICON.prev)),
      h('button', { class: 'play', id: 'playbtn', 'aria-label': playing ? 'Pausar' : 'Reproducir', onclick: togglePlay }, loading ? h('div', { class: 'spin' }) : svg(playing ? ICON.pause : ICON.play)),
      h('button', { 'aria-label': 'Siguiente', id: 'nextbtn', onclick: next }, svg(ICON.next)), h('button', { class: 'skip', id: 'fwdbtn', 'aria-label': 'Avanzar 10 segundos', onclick: () => seekBy(10) }, skipIcon(1))));
  updateProgress();
  applyColor(colors.get(cur.file) || null);
}
function applyColor(rgb) {
  full.style.setProperty('--full-bg', gradientFor(rgb));
  mini.style.setProperty('--mini-bg', rgb ? `rgb(${rgb[0] >> 1},${rgb[1] >> 1},${rgb[2] >> 1})` : '#2a2a3c');
}
function updateProgress() {
  const d = audio.duration || 0, c = audio.currentTime || 0;
  const mp = document.getElementById('miniprog'); if (mp) mp.style.width = d ? (c / d) * 100 + '%' : '0';
  const s = document.getElementById('scrub'); if (s && document.activeElement !== s) { s.value = d ? Math.round((c / d) * 1000) : 0; s.style.setProperty('--p', d ? (c / d) * 100 + '%' : '0%'); }
  const tc = document.getElementById('tcur'), td = document.getElementById('tdur'); if (tc) tc.textContent = formatTime(c); if (td) td.textContent = formatTime(d);
  if ('mediaSession' in navigator && d && isFinite(d)) { try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(c, d), playbackRate: 1 }); } catch {} }
}
function openFull() { if (!cur) return; fullOpen = true; full.classList.add('show'); }
function closeFull() { fullOpen = false; full.classList.remove('show'); }

// ---------- boot ----------
function tabbar() {
  const t = (id, label, icon) => h('button', { 'data-tab': id, onclick: () => go(id), 'aria-label': label }, svg(icon), label);
  return h('nav', { class: 'tabbar', 'aria-label': 'Secciones' }, t('home', 'Inicio', ICON.home), t('search', 'Buscar', ICON.search), t('lib', 'Biblioteca', ICON.lib));
}
function loginScreen(error = '') {
  root.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'logo' }, svg(ICON.note)), h('h1', {}, 'Mi música'), h('p', {}, 'Tu música privada, siempre contigo. Entra con tu cuenta de Google para acceder a tu carpeta.'),
    error ? h('p', { class: 'err', role: 'alert' }, error) : null,
    CONFIG.CLIENT_ID ? h('button', { class: 'go', id: 'login', onclick: () => start(false) }, 'Entrar con Google') : h('p', { class: 'err' }, 'Falta configurar el CLIENT_ID de Google (js/config.js).'),
    h('p', { class: 'small' }, 'Solo lectura. No se guarda nada fuera de tu dispositivo.')));
}
async function start(silent) {
  root.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'logo' }, svg(ICON.note)), h('h1', {}, 'Cargando tu música…'), h('div', { class: 'skeleton', style: 'width:240px' })));
  try {
    if (!DEMO) await source.signIn(silent);
    lib = await source.init(); tracks = lib.tracks;
    boot();
  } catch (e) { loginScreen(DEMO ? String(e.message) : (e.message || 'No se pudo entrar')); }
}
function boot() {
  byFile = new Map(tracks.map((t) => [t.file, t]));
  root.replaceChildren(); buildPlayers(); root.append(tabbar());
  // drop saved filter values that no longer exist in the library
  filter.cats = filter.cats.filter((c) => c === '' || lib.cats.includes(c));
  filter.eras = filter.eras.filter((id) => (lib.eras || ERAS).some((e) => e[0] === id));
  filter.genres = filter.genres.filter((id) => lib.genres.some((g) => g[0] === id));
  const artists = new Set(tracks.map((t) => t.artist || ''));
  filter.noArtists = filter.noArtists.filter((a) => artists.has(a));
  saveFilter();
  renderView();
  document.body.dataset.ready = '1';
}
if (DEMO || !CONFIG.CLIENT_ID) { DEMO ? start() : loginScreen(); } else if (source.hasToken?.()) start(true); else if (source.hasSession()) { loginScreen(); const b = document.getElementById('login'); if (b) b.textContent = 'Continuar'; } else loginScreen();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
