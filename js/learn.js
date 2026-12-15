// Learns what you listen to. Pure logic (storage, randomness and clock are injected). Nothing leaves the device.
//
// Every play gets an "engagement" from -1 (skipped at once) to +1 (heard to the end), not a yes/no:
// it grows with the share of the song you really listened to (time skipped forward does not count), a complete
// listen is worth more than "20 s left", and rewinding a bit adds a little.
// Session = from the moment you pick a song (or press shuffle) until the next pick. Every song you listened to with
// good engagement is linked with EVERY earlier good one of the session, stronger the better both were.
// Also watched: how often you finish a song, total time, how recent it was (old listens count less), time of day.
import { eraOf, normalize } from './logic.js';
const art = (t) => normalize(t.artist); // "Bebé" = "bebe" = "BEBE"

const ORDER = ['old', 'e90', 'e00', 'e10', 'e18'];
export const MIN_LISTEN = 5;           // seconds before a leave counts as a real play (below: a "skip" with e = -1)
export const GOOD = 0.15;               // engagement from which a song counts as liked / gets linked
const HALF_LIFE_DAYS = 60;
const MAX_LINKS = 5000;
const DAY = 86400000;

const key = (a, b) => (a < b ? a + '\u0000' + b : b + '\u0000' + a);
const eraOfTrack = (t) => t.era || eraOf(t.year);
const bucketOf = (d) => { const h = d.getHours(); return h < 6 ? 0 : h < 12 ? 1 : h < 19 ? 2 : 3; };
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// share of the song heard (0..1) -> engagement (-1..1)
export function engagement(f, rewinds = 0) {
  const x = clamp(f, 0, 1);
  const e = x < 0.9 ? -1 + 2 * x : 0.8 + 2 * (x - 0.9); // 0 -> -1, 45 % -> -0.1, 90 % -> 0.8, 100 % -> 1
  return clamp(e + Math.min(0.15, 0.05 * rewinds), -1, 1);
}

// Closeness from library data only (artist, categories, genre, era).
export function metaScore(a, b) {
  let s = 0;
  if (art(a) && art(a) === art(b)) s += 2;
  s += (a.cats || []).filter((c) => (b.cats || []).includes(c)).length;
  if ((a.gen || []).some((g) => (b.gen || []).includes(g))) s += 1.5;
  const ea = ORDER.indexOf(eraOfTrack(a)), eb = ORDER.indexOf(eraOfTrack(b));
  if (ea >= 0 && eb >= 0) s += ea === eb ? 1 : Math.abs(ea - eb) === 1 ? 0.4 : 0;
  return s;
}

const fresh = () => ({ v: 2, songs: {}, links: {}, recent: [] });

export function createLearner(storage, rand = Math.random, now = () => Date.now()) {
  let data = fresh();
  try { const d = JSON.parse(storage.getItem('mi.learn') || 'null'); if (d && d.v === 2) data = { ...data, ...d }; } catch { /* start fresh */ }
  let session = { on: false, items: [] }; // on = related songs decide the order; items = [{ file, e }] finished plays

  const save = () => {
    const keys = Object.keys(data.links);
    if (keys.length > MAX_LINKS) keys.sort((x, y) => data.links[x] - data.links[y]).slice(0, keys.length - MAX_LINKS + 500).forEach((k) => delete data.links[k]);
    try { storage.setItem('mi.learn', JSON.stringify(data)); } catch { /* full or blocked: keep working in memory */ }
  };
  const link = (a, b) => data.links[key(a, b)] || 0;
  const rec = (f) => data.songs[f];
  const aff = (f) => { // how much you like this song, fading with time
    const r = rec(f); if (!r) return 0;
    return r.s * Math.pow(0.5, Math.max(0, now() - r.l) / (HALF_LIFE_DAYS * DAY));
  };
  const sample = (scored, temp) => { // scored best first; softmax pick
    const top = scored[0].s; const w = scored.map((x) => Math.exp((x.s - top) / temp)); const sum = w.reduce((a, b) => a + b, 0);
    let r = rand() * sum; for (let i = 0; i < scored.length; i++) { r -= w[i]; if (r <= 0) return scored[i].t; } return scored[0].t;
  };

  // profile of your taste by artist / genre / era / category, from every song's affinity
  function profile(tracks) {
    const prof = new Map(); const add = (k, v) => prof.set(k, (prof.get(k) || 0) + v);
    for (const t of tracks) {
      const a = aff(t.file); if (!a) continue;
      add('a:' + art(t), a); (t.gen || []).forEach((g) => add('g:' + g, a)); add('e:' + eraOfTrack(t), a * 0.5); (t.cats || []).forEach((c) => add('c:' + c, a * 0.7));
    }
    return prof;
  }
  const taste = (prof, t) => {
    const raw = (prof.get('a:' + art(t)) || 0) + 0.6 * (t.gen || []).reduce((x, g) => x + (prof.get('g:' + g) || 0), 0) + (prof.get('e:' + eraOfTrack(t)) || 0) + 0.5 * (t.cats || []).reduce((x, c) => x + (prof.get('c:' + c) || 0), 0) + 0.5 * aff(t.file);
    return Math.tanh(raw / 6) * 3; // -3..3
  };
  const hourBonus = (t) => { const r = rec(t.file); if (!r || !r.h) return 0; const sum = r.h.reduce((a, b) => a + b, 0); return sum ? 0.8 * (r.h[bucketOf(new Date(now()))] / sum - 0.25) : 0; };

  return {
    startSession(radio) { session = { on: !!radio, items: [] }; },
    get session() { return session; },
    link,
    engagement,
    // a play ended (finished, skipped or left): listened = seconds really heard, duration of the song, rewinds = how many times you went back
    finish(file, listened, duration, rewinds = 0) {
      if (!file || !(duration > 0)) return 0;
      const f = listened < MIN_LISTEN ? 0 : listened / duration;
      const e = engagement(f, rewinds);
      const r = (data.songs[file] = data.songs[file] || { n: 0, s: 0, c: 0, t: 0, l: 0, h: [0, 0, 0, 0] });
      r.n++; r.s += e; r.t += Math.round(listened); r.l = now(); if (f >= 0.95) r.c++;
      if (e > 0) r.h[bucketOf(new Date(now()))] += e;
      data.recent = [file, ...data.recent.filter((x) => x !== file)].slice(0, 30);
      if (e >= GOOD) {
        session.items.filter((i) => i.e >= GOOD && i.file !== file).forEach((i) => { data.links[key(i.file, file)] = link(i.file, file) + e * i.e; });
      }
      if (!session.items.some((i) => i.file === file)) session.items.push({ file, e }); else session.items.find((i) => i.file === file).e = Math.max(e, session.items.find((i) => i.file === file).e);
      save();
      return e;
    },
    stats: () => ({ plays: Object.values(data.songs).reduce((a, r) => a + r.n, 0), links: Object.keys(data.links).length, completes: Object.values(data.songs).reduce((a, r) => a + r.c, 0) }),

    // next song. live = the song playing now { file, e } (not finished yet) so it already counts
    next(pool, byFile, live = null) {
      const items = live ? [...session.items.filter((i) => i.file !== live.file), live] : session.items;
      const done = new Set(items.map((i) => i.file));
      const good = items.filter((i) => i.e >= GOOD && byFile.has(i.file));
      const bad = items.filter((i) => i.e <= -0.3 && byFile.has(i.file));
      let list = pool.filter((t) => !done.has(t.file) && !data.recent.slice(0, 5).includes(t.file));
      if (!list.length) list = pool.filter((t) => !done.has(t.file));
      if (!list.length) list = pool.filter((t) => !live || t.file !== live.file);
      if (!list.length) return null;
      const prof = profile(pool);
      const wsum = good.reduce((n, i) => n + i.e, 0);
      const scored = list.map((t) => {
        let rel = 0;
        if (wsum) good.forEach((i) => { const b = byFile.get(i.file); rel += i.e * (metaScore(b, t) + 3 * link(b.file, t.file)); });
        if (wsum) rel /= wsum;
        const sameArtist = good.filter((i) => art(byFile.get(i.file)) === art(t)).length; // do not play only one artist
        if (sameArtist >= 2) rel -= 1.5 * sameArtist;
        bad.forEach((i) => { rel -= 0.5 * Math.abs(i.e) * metaScore(byFile.get(i.file), t) / bad.length; });
        const tst = taste(prof, t) + hourBonus(t) + (rec(t.file) ? 0 : 0.3); // unknown songs get a little curiosity bonus
        const s = session.on ? rel + 0.5 * tst : tst + 0.5 * rel; // radio: related first; shuffle: your taste first, related second
        return { t, s };
      }).sort((x, y) => y.s - x.s);
      return sample(scored, session.on ? 1.5 : 3);
    },

    // Home: what you tend to finish, plus what is linked to your latest listens, plus the time of day
    forYou(tracks, n = 12) {
      if (this.stats().plays < 5) return [];
      const prof = profile(tracks); const byFile = new Map(tracks.map((t) => [t.file, t]));
      const recent = data.recent.slice(0, 8).filter((f) => byFile.has(f));
      return tracks.filter((t) => aff(t.file) > -1.5).map((t) => {
        let s = taste(prof, t) + hourBonus(t) + (rec(t.file) ? 0 : 0.3) + recent.reduce((x, f) => x + 1.5 * link(f, t.file), 0) / Math.max(1, recent.length) * 3;
        if (data.recent.slice(0, 10).includes(t.file)) s -= 2; // not what you just heard
        return { t, s: s + rand() * 0.8 };
      }).sort((x, y) => y.s - x.s).slice(0, n).map((x) => x.t);
    },
    // Home: what you play the most (by time really listened, recent listens count more)
    mostPlayed(tracks, n = 10) {
      const score = (t) => { const r = rec(t.file); return r ? Math.max(0, r.s) * Math.pow(0.5, Math.max(0, now() - r.l) / (HALF_LIFE_DAYS * DAY)) + r.t / 600 : 0; };
      return tracks.map((t) => ({ t, s: score(t) })).filter((x) => x.s > 0.5).sort((x, y) => y.s - x.s).slice(0, n).map((x) => x.t);
    },
    // Home: songs you liked and have not heard for a while
    rediscover(tracks, n = 10) {
      const old = tracks.filter((t) => { const r = rec(t.file); return r && r.s >= 1.5 && now() - r.l > 14 * DAY; });
      return old.map((t) => ({ t, s: rec(t.file).s + rand() * 2 })).sort((x, y) => y.s - x.s).slice(0, n).map((x) => x.t);
    },
    reset() { data = fresh(); session = { on: false, items: [] }; save(); },
  };
}
