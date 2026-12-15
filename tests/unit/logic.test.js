import test from 'node:test';
import assert from 'node:assert/strict';
import { eraOf, filterTracks, emptyFilter, createQueue, search, formatTime, facetCounts, artistsIn, loadFilter, normalize, ERAS } from '../../js/logic.js';

const T = (file, over = {}) => ({ file, title: file, artist: 'A', year: 2005, gen: ['pop'], cats: [], ...over });
const lib = [
  T('a', { artist: 'Estopa', year: 2001, cats: ['Tranquilas'], gen: ['rumba'] }),
  T('b', { artist: 'Melendi', year: 2012, cats: ['Tranquilas', 'En español'] }),
  T('c', { artist: 'Queen', year: 1985, cats: ['En inglés'], gen: ['rock'] }),
  T('d', { artist: 'Bad Bunny', year: 2020, cats: [], gen: ['urban'] }),
  T('e', { artist: 'X', year: 0 }),
];

test('eraOf covers every boundary', () => {
  assert.equal(eraOf(1989), 'old'); assert.equal(eraOf(1990), 'e90'); assert.equal(eraOf(1999), 'e90');
  assert.equal(eraOf(2000), 'e00'); assert.equal(eraOf(2009), 'e00'); assert.equal(eraOf(2010), 'e10');
  assert.equal(eraOf(2017), 'e10'); assert.equal(eraOf(2018), 'e18'); assert.equal(eraOf(0), 'noyear'); assert.equal(eraOf('x'), 'noyear');
});

test('empty filter returns everything', () => assert.equal(filterTracks(lib).length, 5));

test('filters are cumulative: category AND era AND genre', () => {
  const f = { ...emptyFilter(), cats: ['Tranquilas'], eras: ['e00'] };
  assert.deepEqual(filterTracks(lib, f).map((t) => t.file), ['a']);
  assert.deepEqual(filterTracks(lib, { ...emptyFilter(), cats: ['Tranquilas'], genres: ['rumba'] }).map((t) => t.file), ['a']);
  assert.deepEqual(filterTracks(lib, { ...emptyFilter(), cats: ['Tranquilas'], eras: ['e90'] }), []);
});

test('several values in one facet are OR', () => {
  assert.deepEqual(filterTracks(lib, { ...emptyFilter(), cats: ['En inglés', 'En español'] }).map((t) => t.file), ['b', 'c']);
});

test("'' category means uncategorized", () => {
  assert.deepEqual(filterTracks(lib, { ...emptyFilter(), cats: [''] }).map((t) => t.file), ['d', 'e']);
});

test('switched-off artists are excluded', () => {
  assert.equal(filterTracks(lib, { ...emptyFilter(), noArtists: ['Queen', 'X'] }).length, 3);
});

test('facetCounts ignores a facet own selection', () => {
  const f = { ...emptyFilter(), eras: ['e00'] };
  const c = facetCounts(lib, f, ['Tranquilas'], ERAS, [['pop', 'Pop']]);
  assert.equal(c.eras.find((x) => x.id === 'e10').n, 1);
  assert.equal(c.cats[0].n, 1);
});

test('artistsIn reports on/off state', () => {
  const a = artistsIn(lib, { ...emptyFilter(), noArtists: ['Queen'] });
  assert.equal(a.find((x) => x.name === 'Queen').on, false);
  assert.equal(a.find((x) => x.name === 'Estopa').on, true);
});

test('queue plays each song once before repeating', () => {
  const q = createQueue();
  const seen = new Set();
  for (let i = 0; i < lib.length; i++) seen.add(q.next(lib).file);
  assert.equal(seen.size, lib.length);
});

test('queue never repeats the same song back to back across bags', () => {
  const q = createQueue();
  let last = null;
  for (let i = 0; i < 200; i++) { const t = q.next(lib); assert.notEqual(t.file, last); last = t.file; }
});

test('peek announces the song next() then plays', () => {
  const q = createQueue();
  for (let i = 0; i < 10; i++) { const p = q.peek(lib); assert.equal(q.next(lib).file, p.file); }
  assert.equal(createQueue().peek([]), null);
});

test('queue with one song keeps playing it and with none returns null', () => {
  const q = createQueue();
  assert.equal(q.next([lib[0]]).file, 'a');
  assert.equal(q.next([lib[0]]).file, 'a');
  assert.equal(createQueue().next([]), null);
});

test('queue prev goes back and skips vanished songs', () => {
  const q = createQueue(() => 0);
  const first = q.next(lib); const second = q.next(lib);
  assert.notEqual(first.file, second.file);
  assert.equal(q.prev(lib).file, first.file);
  assert.equal(q.prev(lib), null);
});

test('queue honours filter changes (reset) and play(file)', () => {
  const q = createQueue();
  q.next(lib);
  const pool = filterTracks(lib, { ...emptyFilter(), cats: ['En inglés'] });
  assert.equal(q.next(pool).file, 'c');
  q.play('b'); assert.equal(q.current, 'b');
});

test('search ignores accents, case and needs every word', () => {
  const tr = [T('1', { title: 'Corazón Partío', artist: 'Alejandro Sanz' }), T('2', { title: 'Hola', artist: 'Sanz' })];
  assert.deepEqual(search(tr, 'corazon sanz').map((t) => t.file), ['1']);
  assert.deepEqual(search(tr, '   '), []);
  assert.deepEqual(search(tr, '<script>'), []);
  assert.equal(normalize('Ñandú'), 'nandu');
});

test('formatTime', () => {
  assert.equal(formatTime(0), '0:00'); assert.equal(formatTime(65.9), '1:05'); assert.equal(formatTime(NaN), '0:00'); assert.equal(formatTime(-3), '0:00');
});

test('loadFilter tolerates garbage', () => {
  assert.deepEqual(loadFilter('{bad'), emptyFilter());
  assert.deepEqual(loadFilter('{"cats":["x"],"eras":5}'), { cats: ['x'], eras: [], genres: [], noArtists: [] });
});
