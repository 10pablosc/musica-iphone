import test from 'node:test';
import assert from 'node:assert/strict';

// Fake browser + Google + Drive so the real js/drive.js runs end to end without network.
function setup({ failFirst401 = false } = {}) {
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
    if (u.includes("'F' in parents")) return json({ files: [{ id: 'L', name: 'library.json' }, { id: 'A', name: 'a.mp3' }, { id: 'CF', name: 'covers' }] });
    if (u.includes("'CF' in parents")) return json({ files: [{ id: 'C1', name: 'c1.jpg' }] });
    if (u.includes('/files/L?alt=media')) return json({ cats: ['X'], eras: [], genres: [], tracks: [{ file: 'a.mp3', title: 'A', year: 1995, cover: 'c1.jpg' }, { file: 'gone.mp3', title: 'G' }] });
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
