import test from 'node:test';
import assert from 'node:assert/strict';
import { createLearner, engagement, metaScore } from '../../js/learn.js';

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; };
const T = (file, o = {}) => ({ file, title: file, artist: o.artist || file, cats: o.cats || [], gen: o.gen || [], year: o.year || 2000 });
const DAY = 86400000;

test('engagement is graded, not yes/no', () => {
  assert.equal(engagement(0), -1);
  assert.ok(engagement(0.1) < engagement(0.3) && engagement(0.3) < engagement(0.6) && engagement(0.6) < engagement(0.9) && engagement(0.9) < engagement(1));
  assert.ok(engagement(1) - engagement(0.9) > 0 && engagement(1) === 1);
  assert.ok(engagement(0.9) > 0.5, 'missing 20 s of a 3 min song is still a good listen');
  assert.ok(engagement(0.5, 2) > engagement(0.5), 'going back adds');
});

test('finish: link strength depends on how much of each song was heard', () => {
  const l = createLearner(mem());
  l.startSession(true);
  l.finish('a', 200, 200); l.finish('b', 200, 200); l.finish('c', 120, 200);
  assert.ok(l.link('a', 'b') > l.link('a', 'c'), 'full listen links stronger than partial');
  assert.ok(l.link('a', 'c') > 0);
  l.finish('d', 8, 200); // skipped fast
  assert.equal(l.link('a', 'd'), 0);
  assert.equal(l.link('b', 'd'), 0);
});

test('a new session does not link with the previous one; shuffle sessions also learn', () => {
  const l = createLearner(mem());
  l.startSession(true); l.finish('a', 200, 200); l.finish('b', 200, 200);
  l.startSession(false); l.finish('c', 200, 200); l.finish('d', 200, 200);
  assert.equal(l.link('a', 'c'), 0);
  assert.ok(l.link('c', 'd') > 0);
});

test('persistence', () => {
  const s = mem(); const l = createLearner(s);
  l.startSession(true); l.finish('a', 200, 200); l.finish('b', 200, 200);
  const l2 = createLearner(s);
  assert.ok(l2.link('a', 'b') > 0); assert.equal(l2.stats().plays, 2); assert.equal(l2.stats().completes, 2);
});

test('next prefers songs linked to what was just listened to', () => {
  const l = createLearner(mem(), () => 0);
  const pool = ['a', 'b', 'c', 'd', 'p1', 'p2', 'p3', 'p4', 'p5'].map((f) => T(f));
  const by = new Map(pool.map((t) => [t.file, t]));
  // earlier session: b and c are a pair
  l.startSession(true); l.finish('b', 200, 200); l.finish('c', 200, 200);
  l.startSession(true);
  ['p1', 'p2', 'p3', 'p4', 'p5'].forEach((f) => l.finish(f, 8, 200)); // skipped: not linked, but "just heard"
  l.finish('a', 200, 200);
  l.startSession(true); l.finish('b', 200, 200);
  assert.equal(l.next(pool, by, { file: 'b', e: 1 }).file, 'c');
});

test('skipped song pushes similar ones away; live song counts before it finishes', () => {
  const l = createLearner(mem(), () => 0);
  const pool = [T('a', { artist: 'X', cats: ['rock'] }), T('b', { artist: 'X', cats: ['rock'] }), T('c', { artist: 'Y', cats: ['pop'] })];
  const by = new Map(pool.map((t) => [t.file, t]));
  l.startSession(true); l.finish('a', 5, 200); // nothing heard
  assert.equal(l.next(pool, by).file, 'c');
  assert.ok(metaScore(pool[0], pool[1]) > metaScore(pool[0], pool[2]));
});

test('taste: songs you finish rise, songs you skip fall; unknown ones stay possible', () => {
  let now = 1e12; const l = createLearner(mem(), () => 0.5, () => now);
  const pool = [T('love', { artist: 'Estopa' }), T('love2', { artist: 'Estopa' }), T('hate', { artist: 'Zeta' }), T('hate2', { artist: 'Zeta' }), T('new', { artist: 'Nuevo' })];
  for (let i = 0; i < 3; i++) { l.startSession(false); l.finish('love', 200, 200); l.finish('hate', 3, 200); }
  const fy = l.forYou(pool, 5).map((t) => t.file);
  assert.ok(fy.indexOf('love2') < fy.indexOf('hate2'));
  assert.ok(!fy.includes('hate') || fy.indexOf('hate') > fy.indexOf('love2'));
  assert.equal(l.mostPlayed(pool)[0].file, 'love');
});

test('old listens fade; rediscover returns liked songs not heard for weeks', () => {
  let now = 1e12; const l = createLearner(mem(), () => 0.5, () => now);
  const pool = [T('a'), T('b')];
  l.startSession(false); l.finish('a', 200, 200); l.finish('a', 200, 200);
  assert.equal(l.rediscover(pool).length, 0);
  now += 30 * DAY;
  assert.equal(l.rediscover(pool)[0].file, 'a');
});

test('broken storage does not break anything', () => {
  const bad = { getItem: () => '{not json', setItem: () => { throw new Error('full'); } };
  const l = createLearner(bad); l.startSession(true);
  assert.doesNotThrow(() => { l.finish('a', 100, 200); l.finish('b', 100, 200); });
});
