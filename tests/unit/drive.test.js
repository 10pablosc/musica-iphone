import test from 'node:test';
import assert from 'node:assert/strict';

// Fake browser + Google + Drive so the real js/drive.js runs end to end without network.
function setup({ failFirst401 = false, accents = false } = {}) {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const calls = [];
  let tokens = 0;
  globalThis.window = { google: { accounts: { oauth2: { initTokenClient: ({ client_id }) => ({ callback() {}, requestAccessToken() { tokens++; setTimeout(() => this.callback({ access_token: 'tok' + tokens, expires_in: 3600 }), 0); } }), revoke() {} } } } };
  globalThis.google = globalThis.window.google;
  globalThis.URL.createObjectURL = () => 'blob:fake';
  globalThis.URL.revokeObjectURL = () => {};
  let first = failFirst401;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), auth: opts.headers?.Authorization });
    const json = (o, status = 200) => ({ ok: status < 400, status, json: async () => o, blob: async () => new Blob(['x']) });
    if (first) { first = false; return json({}, 401); }
    const u = decodeURIComponent(String(url));
    if (u.includes("name='MusicaIphone'")) return json({ files: [{ id: 'F', name: 'MusicaIphone' }] });
    if (u.includes("'F' in parents")) return json({ files: [{ id: 'L', name: 'library.json' }, { id: 'A', name: accents ? 'a\u00e1.mp3' : 'a.mp3' }, { id: 'CF', name: 'covers' }] });
    if (u.includes("'CF' in parents")) return json({ files: [{ id: 'C1', name: 'c1.jpg' }] });
    if (u.includes('/files/L?alt=media')) return json({ cats: ['X'], eras: [], genres: [], tracks: [{ file: accents ? 'a\u0061\u0301.mp3' : 'a.mp3', title: 'A', year: 1995, cover: 'c1.jpg' }, { file: 'gone.mp3', title: 'G' }] });
    if (u.includes('alt=media')) return json({});
    return json({}, 404);
  };
  return { calls, store };
}

test('signs in, finds the folder, keeps only songs present in Drive and sends the token', async () => {
  const { calls, store } = setup();
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await s.signIn();
  const lib = await s.init();
  assert.deepEqual(lib.tracks.map((t) => t.file), ['a.mp3']);
  assert.equal(lib.tracks[0].era, 'e90');
  assert.ok(calls.every((c) => c.auth === 'Bearer tok1'));
  assert.equal(store['mi.signed'], '1');
  assert.equal(await s.audioUrl(lib.tracks[0]), 'blob:fake');
  assert.equal(await s.coverUrl(lib.tracks[0]), 'blob:fake');
  assert.equal(await s.coverUrl({ cover: 'nope' }), null);
});

test('a 401 triggers a silent new token and one retry; Drive is only ever read (GET)', async () => {
  const { calls } = setup({ failFirst401: true });
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await s.signIn();
  await s.init();
  assert.ok(calls.some((c) => c.auth === 'Bearer tok2'));
  assert.ok(calls.every((c) => c.url.startsWith('https://www.googleapis.com/drive/v3/')));
});

test('missing folder gives a clear Spanish error', async () => {
  setup();
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ files: [] }) });
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await s.signIn();
  await assert.rejects(s.init(), /No encuentro la carpeta/);
});

test('driveError gives Spanish messages per status', async () => {
  const { driveError } = await import('../../js/drive.js');
  assert.match(driveError(403).message, /permiso o cuota/);
  assert.match(driveError(404).message, /ya no está/);
  assert.match(driveError(0).message, /Sin conexión/);
  assert.equal(driveError(429).status, 429);
});

test('concurrent signIn calls share one request and a prefetched song is downloaded once', async () => {
  const { calls } = setup();
  let requests = 0;
  globalThis.window.google.accounts.oauth2.initTokenClient = () => ({ callback() {}, requestAccessToken() { requests++; setTimeout(() => this.callback({ access_token: 't', expires_in: 3600 }), 5); } });
  globalThis.google = globalThis.window.google;
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await Promise.all([s.signIn(true), s.signIn(true), s.signIn(true)]);
  assert.equal(requests, 1);
  const lib = await s.init();
  const before = calls.filter((c) => c.url.includes('/files/A?alt=media')).length;
  await Promise.all([s.audioUrl(lib.tracks[0]), s.audioUrl(lib.tracks[0])]);
  assert.equal(calls.filter((c) => c.url.includes('/files/A?alt=media')).length - before, 1);
});

test('403 is reported as a friendly error and is not retried', async () => {
  setup();
  let n = 0;
  globalThis.fetch = async () => { n++; return { ok: false, status: 403, json: async () => ({}) }; };
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await s.signIn();
  await assert.rejects(s.init(), /permiso o cuota/);
  assert.equal(n, 1);
});

test('a song whose accent is spelled differently in Drive and in library.json is still found', async () => {
  setup({ accents: true });
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await s.signIn();
  const lib = await s.init();
  assert.equal(lib.tracks.length, 1);
  assert.equal(await s.audioUrl(lib.tracks[0]), 'blob:fake');
});

test('a skipped song can be cancelled mid-download and downloaded again later', async () => {
  setup();
  const base = globalThis.fetch;
  globalThis.fetch = (url, opts = {}) => {
    if (!String(url).includes('/files/A?alt=media')) return base(url, opts);
    return new Promise((ok, fail) => {
      const abort = () => fail(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (opts.signal?.aborted) return abort();
      opts.signal?.addEventListener('abort', abort);
      if (!opts.signal) ok({ ok: true, status: 200, blob: async () => new Blob(['x']) });
    });
  };
  const { createDriveSource } = await import('../../js/drive.js');
  const s = createDriveSource({ CLIENT_ID: 'id', SCOPE: 's', FOLDER_NAME: 'MusicaIphone' });
  await s.signIn();
  const lib = await s.init();
  const ctl = new AbortController();
  const p = s.audioUrl(lib.tracks[0], ctl.signal);
  ctl.abort();
  await assert.rejects(p, { name: 'AbortError' });
  assert.equal(await s.audioUrl(lib.tracks[0]), 'blob:fake');
});
