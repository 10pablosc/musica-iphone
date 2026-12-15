// Pure logic: filters, shuffle queue, search, time. No DOM, no network.

export const ERAS = [['old', 'Antes de 1990'], ['e90', 'Años 90'], ['e00', '2000–2009'], ['e10', '2010–2017'], ['e18', '2018 en adelante'], ['noyear', 'Sin año']];

export function eraOf(year) {
  const y = Number(year) || 0;
  if (!y) return 'noyear';
  if (y < 1990) return 'old';
  if (y < 2000) return 'e90';
  if (y < 2010) return 'e00';
  if (y < 2018) return 'e10';
  return 'e18';
}

export const emptyFilter = () => ({ cats: [], eras: [], genres: [], noArtists: [] });

const none = (a) => !a || a.length === 0;

// Facets are cumulative: category AND era AND genre; an empty list means "any". Artists work the other way round:
// noArtists lists the ones switched OFF.
export const matchesCats = (t, f) => none(f.cats) || f.cats.some((c) => (c === '' ? (t.cats || []).length === 0 : (t.cats || []).includes(c)));
export const matchesEras = (t, f) => none(f.eras) || f.eras.includes(t.era || eraOf(t.year));
export const matchesGenres = (t, f) => none(f.genres) || (t.gen || []).some((g) => f.genres.includes(g));
export const matchesArtist = (t, f) => !(f.noArtists || []).includes(t.artist || '');

export function filterTracks(tracks, f = emptyFilter()) {
  return tracks.filter((t) => matchesCats(t, f) && matchesEras(t, f) && matchesGenres(t, f) && matchesArtist(t, f));
}

// Counts per option; each facet ignores its own selection so more options can still be added.
export function facetCounts(tracks, f, cats, eras, genres) {
  const base = (t, skip) => (skip === 'cats' || matchesCats(t, f)) && (skip === 'eras' || matchesEras(t, f)) && (skip === 'genres' || matchesGenres(t, f)) && matchesArtist(t, f);
  return {
    cats: cats.map((c) => ({ id: c, label: c, n: tracks.filter((t) => base(t, 'cats') && (t.cats || []).includes(c)).length })),
    eras: eras.map(([id, label]) => ({ id, label, n: tracks.filter((t) => base(t, 'eras') && (t.era || eraOf(t.year)) === id).length })),
    genres: genres.map(([id, label]) => ({ id, label, n: tracks.filter((t) => base(t, 'genres') && (t.gen || []).includes(id)).length })),
  };
}

export function artistsIn(tracks, f) {
  const m = new Map();
  tracks.filter((t) => matchesCats(t, f) && matchesEras(t, f) && matchesGenres(t, f)).forEach((t) => m.set(t.artist || '', (m.get(t.artist || '') || 0) + 1));
  return [...m].map(([name, n]) => ({ name, n, on: !(f.noArtists || []).includes(name) })).sort((a, b) => (a.name || '￿').localeCompare(b.name || '￿', 'es'));
}

export const normalize = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function search(tracks, q) {
  const words = normalize(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return tracks.filter((t) => { const h = normalize(`${t.title} ${t.artist}`); return words.every((w) => h.includes(w)); });
}

// Shuffle queue without repeats ("bag"): every song of the pool plays once before any repeats.
export function createQueue(rand = Math.random) {
  let bag = [];
  const history = [];
  let current = null;
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  const fill = (pool) => {
    const ok = new Set(pool.map((t) => t.file));
    bag = bag.filter((f) => ok.has(f));
    if (!bag.length) {
      bag = shuffle([...ok]);
      if (bag.length > 1 && bag[0] === current) bag.push(bag.shift());
    }
  };
  return {
    get current() { return current; },
    reset() { bag = []; },
    // the song next() will return (lets the app download it ahead of time)
    peek(pool) { fill(pool); return pool.find((t) => t.file === bag[0]) || null; },
    next(pool) {
      fill(pool);
      const file = bag.shift();
      if (file === undefined) return null;
      if (current) { history.push(current); if (history.length > 50) history.shift(); }
      current = file;
      return pool.find((t) => t.file === file) || null;
    },
    // jump to a chosen song and keep shuffling the rest
    play(file) {
      bag = bag.filter((f) => f !== file);
      if (current && current !== file) { history.push(current); if (history.length > 50) history.shift(); }
      current = file;
    },
    prev(tracks) {
      while (history.length) {
        const f = history.pop();
        const t = tracks.find((x) => x.file === f);
        if (t) { current = f; return t; }
      }
      return null;
    },
    get hasPrev() { return history.length > 0; },
  };
}

export function formatTime(s) {
  s = Math.max(0, Math.floor(Number(s) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function loadFilter(raw) {
  try {
    const o = JSON.parse(raw || '{}');
    const arr = (a) => (Array.isArray(a) ? a.map(String) : []);
    return { cats: arr(o.cats), eras: arr(o.eras), genres: arr(o.genres), noArtists: arr(o.noArtists) };
  } catch { return emptyFilter(); }
}

// Cover colour -> CSS gradient for the full player background.
export const gradientFor = (rgb) => {
  const [r, g, b] = rgb || [60, 60, 90];
  return `linear-gradient(180deg, rgb(${r},${g},${b}) 0%, rgb(${r >> 2},${g >> 2},${b >> 2}) 60%, #0b0b0f 100%)`;
};
