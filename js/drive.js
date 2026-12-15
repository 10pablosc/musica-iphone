// Google Drive source: sign-in with Google Identity Services and read-only access to one private folder.
import { eraOf } from './logic.js';

const API = 'https://www.googleapis.com/drive/v3';
const GIS = 'https://accounts.google.com/gsi/client';

const LOGIN_ERRORS = {
  popup_failed_to_open: 'Tu navegador bloqueó la ventana de Google. Permite las ventanas emergentes de esta página y vuelve a pulsar.',
  popup_closed: 'Cerraste la ventana de Google antes de terminar. Vuelve a pulsar Entrar.',
};

export function driveError(status) {
  const msg = status === 0 ? 'Sin conexión con Drive'
    : status === 401 ? 'La sesión de Google ha caducado'
    : status === 403 ? 'Drive no deja leer este archivo (permiso o cuota)'
    : status === 404 ? 'La canción ya no está en Drive'
    : status === 429 ? 'Drive va lento, inténtalo en un momento'
    : 'Drive devolvió un error (' + status + ')';
  const e = new Error(msg); e.status = status; return e;
}

export function createDriveSource(config) {
  let token = '';
  let tokenExp = 0;
  try { // reuse the last token if it is still valid (reopening the app within the hour needs no login)
    const saved = JSON.parse(localStorage.getItem('mi.tok') || 'null');
    if (saved && saved.t && saved.e > Date.now()) { token = saved.t; tokenExp = saved.e; }
  } catch { /* ignore */ }
  let client = null;
  let folderId = '';
  const files = new Map(); // name -> id
  const covers = new Map(); // cover name -> id
  const audioCache = new Map(); // file -> object URL (last few)
  const coverCache = new Map();
  let coverFolderId = '';

  const loadGis = () => new Promise((ok, fail) => {
    if (window.google?.accounts?.oauth2) return ok();
    const s = document.createElement('script');
    s.src = GIS; s.async = true; s.onload = () => ok(); s.onerror = () => fail(new Error('No se pudo cargar el inicio de sesión de Google'));
    document.head.append(s);
  });

  // Must be called from a tap (Safari blocks popups otherwise).
  let pending = null;
  function signIn(silent = false) {
    if (token && Date.now() < tokenExp) return Promise.resolve();
    if (pending) return pending; // one sign-in at a time; concurrent callers share it
    pending = doSignIn(silent).finally(() => { pending = null; });
    return pending;
  }
  async function doSignIn(silent) {
    await loadGis();
    return new Promise((ok0, fail0) => {
      const timer = setTimeout(() => fail0(new Error('Google no respondió. Toca para volver a entrar.')), silent ? 15000 : 120000);
      const ok = (v) => { clearTimeout(timer); ok0(v); };
      const fail = (v) => { clearTimeout(timer); fail0(v); };
      client = client || google.accounts.oauth2.initTokenClient({ client_id: config.CLIENT_ID, scope: config.SCOPE, callback: () => {} });
      client.callback = (r) => {
        if (r.error) return fail(new Error(r.error_description || r.error));
        token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000;
        localStorage.setItem('mi.signed', '1');
        try { localStorage.setItem('mi.tok', JSON.stringify({ t: token, e: tokenExp })); } catch { /* ignore */ }
        ok();
      };
      client.error_callback = (e) => fail(new Error(LOGIN_ERRORS[e?.type] || 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'));
      client.requestAccessToken({ prompt: silent ? '' : 'select_account' });
    });
  }

  async function authFetch(url, opts = {}, retry = true) {
    if (!token || Date.now() > tokenExp) await signIn(true);
    let r;
    for (let i = 0; ; i++) {
      try { r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } }); }
      catch (e) { if (e?.name === 'AbortError') throw e; throw driveError(0); }
      if ((r.status === 429 || r.status >= 500) && i < 2) { await new Promise((done) => setTimeout(done, 800 * 2 ** i)); continue; }
      break;
    }
    if (r.status === 401 && retry) { token = ''; localStorage.removeItem('mi.tok'); return authFetch(url, opts, false); }
    if (!r.ok) throw driveError(r.status);
    return r;
  }

  async function list(q, fields = 'nextPageToken,files(id,name)') {
    let out = [], page = '';
    do {
      const u = `${API}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=1000&spaces=drive${page ? '&pageToken=' + encodeURIComponent(page) : ''}`;
      const j = await (await authFetch(u)).json();
      out = out.concat(j.files || []); page = j.nextPageToken || '';
    } while (page);
    return out;
  }

  async function init() {
    const f = await list(`name='${config.FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    if (!f.length) throw new Error(`No encuentro la carpeta «${config.FOLDER_NAME}» en tu Drive. Ejecuta tools/sync.py en el PC.`);
    folderId = f[0].id;
    const children = await list(`'${folderId}' in parents and trashed=false`);
    const nfc = (x) => String(x || '').normalize('NFC'); // Drive and library.json may spell accents differently (á vs a+´)
    children.forEach((c) => files.set(nfc(c.name), c.id));
    const cf = children.find((c) => c.name === 'covers');
    if (cf) { coverFolderId = cf.id; (await list(`'${cf.id}' in parents and trashed=false`)).forEach((c) => covers.set(nfc(c.name), c.id)); }
    const libId = files.get('library.json');
    if (!libId) throw new Error('Falta library.json en la carpeta de Drive.');
    const lib = await (await authFetch(`${API}/files/${libId}?alt=media`)).json();
    if (!Array.isArray(lib.tracks)) throw new Error('library.json no tiene el formato esperado. Ejecuta tools/sync.py otra vez.');
    lib.cats = lib.cats || []; lib.eras = lib.eras || []; lib.genres = lib.genres || [];
    lib.tracks = lib.tracks.map((t) => ({ ...t, file: nfc(t.file), cover: t.cover ? nfc(t.cover) : t.cover })).filter((t) => files.has(t.file)).map((t) => ({ ...t, era: t.era || eraOf(t.year) }));
    return lib;
  }

  let bytes = 0; // downloaded in this visit, shown in the library
  const inflight = new Map(); // file -> promise, so a prefetched song is not downloaded twice
  function audioUrl(track, signal) { // `signal` lets the player cancel a download nobody is waiting for (skipped song)
    if (audioCache.has(track.file)) return Promise.resolve(audioCache.get(track.file));
    if (inflight.has(track.file)) {
      return inflight.get(track.file).catch((e) => { if (e?.name === 'AbortError' && !signal?.aborted) return audioUrl(track, signal); throw e; });
    }
    const p = (async () => {
      const r = await authFetch(`${API}/files/${files.get(track.file)}?alt=media`, { signal });
      const blob = await r.blob(); bytes += blob.size;
      const url = URL.createObjectURL(blob);
      audioCache.set(track.file, url);
      while (audioCache.size > 4) { const k = audioCache.keys().next().value; URL.revokeObjectURL(audioCache.get(k)); audioCache.delete(k); }
      return url;
    })().finally(() => inflight.delete(track.file));
    inflight.set(track.file, p);
    return p;
  }

  const coverInflight = new Map(); let active = 0; const waiting = [];
  const slot = () => new Promise((ok) => { if (active < 4) { active++; ok(); } else waiting.push(ok); });
  const release = () => { const n = waiting.shift(); if (n) n(); else active--; };
  function coverUrl(track) { // at most 4 covers downloading at once, and never the same one twice
    if (!track.cover || !covers.has(track.cover)) return Promise.resolve(null);
    if (coverCache.has(track.cover)) return Promise.resolve(coverCache.get(track.cover));
    if (coverInflight.has(track.cover)) return coverInflight.get(track.cover);
    const p = (async () => {
      await slot();
      try {
        const r = await authFetch(`${API}/files/${covers.get(track.cover)}?alt=media`);
        const blob = await r.blob(); bytes += blob.size;
        const url = URL.createObjectURL(blob);
        coverCache.set(track.cover, url);
        return url;
      } catch { return null; } finally { release(); }
    })().finally(() => coverInflight.delete(track.cover));
    coverInflight.set(track.cover, p);
    return p;
  }

  return { name: 'drive', signIn, init, audioUrl, coverUrl, stats: () => ({ bytes }), hasToken: () => !!token && Date.now() < tokenExp, hasSession: () => localStorage.getItem('mi.signed') === '1', signOut() { const t = token; token = ''; localStorage.removeItem('mi.signed'); localStorage.removeItem('mi.tok'); if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t); } };
}
