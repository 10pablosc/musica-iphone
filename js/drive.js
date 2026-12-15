// Google Drive source: sign-in with Google Identity Services and read-only access to one private folder.
import { eraOf } from './logic.js';

const API = 'https://www.googleapis.com/drive/v3';
const GIS = 'https://accounts.google.com/gsi/client';

export function createDriveSource(config) {
  let token = '';
  let tokenExp = 0;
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
  async function signIn(silent = false) {
    await loadGis();
    return new Promise((ok, fail) => {
      client = client || google.accounts.oauth2.initTokenClient({ client_id: config.CLIENT_ID, scope: config.SCOPE, callback: () => {} });
      client.callback = (r) => {
        if (r.error) return fail(new Error(r.error_description || r.error));
        token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000;
        localStorage.setItem('mi.signed', '1');
        ok();
      };
      client.error_callback = (e) => fail(new Error(e.type || 'login'));
      client.requestAccessToken({ prompt: silent ? '' : 'select_account' });
    });
  }

  async function authFetch(url, opts = {}, retry = true) {
    if (!token || Date.now() > tokenExp) await signIn(true);
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
    if (r.status === 401 && retry) { token = ''; return authFetch(url, opts, false); }
    if (!r.ok) throw new Error('Drive ' + r.status);
    return r;
  }

  async function list(q, fields = 'nextPageToken,files(id,name)') {
    let out = [], page = '';
    do {
      const u = `${API}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=1000&spaces=drive${page ? '&pageToken=' + page : ''}`;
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
    children.forEach((c) => files.set(c.name, c.id));
    const cf = children.find((c) => c.name === 'covers');
    if (cf) { coverFolderId = cf.id; (await list(`'${cf.id}' in parents and trashed=false`)).forEach((c) => covers.set(c.name, c.id)); }
    const libId = files.get('library.json');
    if (!libId) throw new Error('Falta library.json en la carpeta de Drive.');
    const lib = await (await authFetch(`${API}/files/${libId}?alt=media`)).json();
    lib.tracks = lib.tracks.filter((t) => files.has(t.file)).map((t) => ({ ...t, era: t.era || eraOf(t.year) }));
    return lib;
  }

  async function audioUrl(track) {
    if (audioCache.has(track.file)) return audioCache.get(track.file);
    const r = await authFetch(`${API}/files/${files.get(track.file)}?alt=media`);
    const url = URL.createObjectURL(await r.blob());
    audioCache.set(track.file, url);
    while (audioCache.size > 4) { const k = audioCache.keys().next().value; URL.revokeObjectURL(audioCache.get(k)); audioCache.delete(k); }
    return url;
  }

  async function coverUrl(track) {
    if (!track.cover || !covers.has(track.cover)) return null;
    if (coverCache.has(track.cover)) return coverCache.get(track.cover);
    try {
      const r = await authFetch(`${API}/files/${covers.get(track.cover)}?alt=media`);
      const url = URL.createObjectURL(await r.blob());
      coverCache.set(track.cover, url);
      return url;
    } catch { return null; }
  }

  return { name: 'drive', signIn, init, audioUrl, coverUrl, hasSession: () => localStorage.getItem('mi.signed') === '1', signOut() { const t = token; token = ''; localStorage.removeItem('mi.signed'); if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t); } };
}
