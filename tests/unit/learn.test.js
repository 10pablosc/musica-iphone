import test from 'node:test';
import assert from 'node:assert/strict';
import { createLearner, metaScore } from '../../js/learn.js';

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, m }; };
const T = (file, over = {}) => ({ file, title: file, artist: file, year: 2005, gen: ['pop'], cats: [], ...over });
const lib = ['a', 'b', 'c', 'd', 'e'].map((f) => T(f));
const byFile = new Map(lib.map((t) => [t.file, t]));
const fixedRand = () => 0.5;

test('keeps listening: each new accepted song is linked with ALL the previous ones of the session', () => {
  const L = createLearner(mem(), fixedRand); L.startSession(true);
  L.accept('a'); L.accept('b'); L.accept('c');
  assert.equal(L.link('a', 'b'), 1); assert.equal(L.link('a', 'c'), 1); assert.equal(L.link('b', 'c'), 1);
});

test('a skipped song is never linked, but later songs still link with the earlier ones', () => {
  const L = createLearner(mem(), fixedRand); L.startSession(true);
  L.accept('a'); L.skip('b'); L.accept('c');
  assert.equal(L.link('a', 'b'), 0); assert.equal(L.link('b', 'c'), 0); assert.equal(L.link('a', 'c'), 1);
});

test('a new session does not link with the previous one; shuffle sessions also learn links', () => {
  const L = createLearner(mem(), fixedRand);
  L.startSession(true); L.accept('a'); L.startSession(true); L.accept('b');
  assert.equal(L.link('a', 'b'), 0);
  L.startSession(false); L.accept('c'); L.accept('d');
  assert.equal(L.link('c', 'd'), 1);
});

test('links grow with repetition and persist between visits', () => {
  const s = mem(); let L = createLearner(s, fixedRand);
  for (let i = 0; i < 3; i++) { L.startSession(true); L.accept('a'); L.accept('b'); }
  L = createLearner(s, fixedRand);
  assert.equal(L.link('a', 'b'), 3); assert.equal(L.link('b', 'a'), 3);
});

test('next related song prefers what was linked with the session songs, never repeats the session', () => {
  const L = createLearner(mem(), () => 0);
  for (let i = 0; i < 4; i++) { L.startSession(true); L.accept('a'); L.accept('c'); }
  L.startSession(false); ['p1', 'p2', 'p3', 'p4', 'p5'].forEach((f) => L.accept(f)); // push a and c out of "just heard"
  L.startSession(true); L.accept('a');
  const n = L.nextRelated(lib, byFile);
  assert.equal(n.file, 'c');
  L.accept('c');
  const m = L.nextRelated(lib, byFile);
  assert.ok(!['a', 'c'].includes(m.file));
});

test('metadata gives closeness without any history; skipped songs push similar ones down', () => {
  const x = T('x', { artist: 'Estopa', cats: ['T'], gen: ['rumba'] }), y = T('y', { artist: 'Estopa', cats: ['T'], gen: ['rumba'] }), z = T('z', { artist: 'Queen', gen: ['rock'], year: 1980 });
  assert.ok(metaScore(x, y) > metaScore(x, z));
  const pool = [y, z]; const map = new Map([x, y, z].map((t) => [t.file, t]));
  const L = createLearner(mem(), () => 0); L.startSession(true); L.accept('x');
  assert.equal(L.nextRelated(pool, map).file, 'y');
});

test('forYou: empty with little history, then favours what you finish and hides what you skip', () => {
  const L = createLearner(mem(), () => 0);
  const tr = [T('f1', { artist: 'Estopa' }), T('f2', { artist: 'Estopa' }), T('g1', { artist: 'Queen', gen: ['rock'] }), T('h1', { artist: 'Otro', gen: ['urban'] })];
  assert.deepEqual(L.forYou(tr), []);
  L.startSession(false);
  for (let i = 0; i < 6; i++) L.accept('f1');
  for (let i = 0; i < 4; i++) L.skip('h1');
  const r = L.forYou(tr).map((t) => t.file);
  assert.equal(r[0], 'f2'); assert.ok(!r.includes('h1'));
});

test('broken or full storage does not break it', () => {
  const bad = { getItem: () => '{nope', setItem: () => { throw new Error('full'); } };
  const L = createLearner(bad, fixedRand); L.startSession(true);
  assert.doesNotThrow(() => { L.accept('a'); L.accept('b'); });
  assert.equal(L.link('a', 'b'), 1);
});
