// Learns what you listen to. Pure logic (storage and randomness are injected). Nothing leaves the device.
//
// Session = from the moment you pick a song until you pick another one (or press shuffle).
// A song you keep listening to (30 s or half of it) is "accepted": it gets linked with EVERY song accepted earlier in the
// same session. A song you skip is never linked (and makes similar songs a bit less likely).
import { eraOf } from './logic.js';

const ORDER = ['old', 'e90', 'e00', 'e10', 'e18'];
export const ACCEPT_SECONDS = 30;
const MAX_LINKS = 5000;

const key = (a, b) => (a < b ? a + '\u0000' + b : b + '\u0000' + a);
const eraOfTrack = (t) => t.era || eraOf(t.year);

// Closeness from library data only (artist, categories, genre, era).
export function metaScore(a, b) {
  let s = 0;
  if ((a.artist || '') && a.artist === b.artist) s += 2;
  s += (a.cats || []).filter((c) => (b.cats || []).includes(c)).length;
  if ((a.gen || []).some((g) => (b.gen || []).includes(g))) s += 1.5;
  const ea = ORDER.indexOf(eraOfTrack(a)), eb = ORDER.indexOf(eraOfTrack(b));
  if (ea >= 0 && eb >= 0) s += ea === eb ? 1 : Math.abs(ea - eb) === 1 ? 0.4 : 0;
  return s;
}

export function createLearner(storage, rand = Math.random) {
  let data = { v: 1, plays: {}, skips: {}, links: {}, recent: [] };
  try { const d = JSON.parse(storage.getItem('mi.learn') || 'null'); if (d && d.v === 1) data = { ...data, ...d }; } catch { /* start fresh */ }
  let session = { on: false, accepted: [], skipped: [] }; // on = related songs decide the order; links are learned in every session

  const save = () => {
    const keys = Object.keys(data.links);
    if (keys.length > MAX_LINKS) { keys.sort((x, y) => data.links[x] - data.links[y]).slice(0, keys.length - MAX_LINKS + 500).forEach((k) => delete data.links[k]); }
    try { storage.setItem('mi.learn', JSON.stringify(data)); } catch { /* full or blocked: keep working in memory */ }
  };
  const link = (a, b) => data.links[key(a, b)] || 0;
  const pickWeighted = (scored) => { // scored: [{t, s}] best first; random among the best, favouring higher scores
    const top = scored.slice(0, 10); const sum = top.reduce((n, x) => n + x.s, 0);
    let r = rand() * sum; for (const x of top) { r -= x.s; if (r <= 0) return x.t; } return top[0].t;
  };

  return {
    // a session starts when you pick a song (radio=true: related songs follow) or press shuffle (radio=false: random order, links are still learned)
    startSession(radio) { session = { on: !!radio, accepted: [], skipped: [] }; },
    get session() { return session; },
    // you listened enough to this song
    accept(file) {
      data.plays[file] = (data.plays[file] || 0) + 1;
      data.recent = [file, ...data.recent.filter((f) => f !== file)].slice(0, 30);
      if (!session.accepted.includes(file)) {
        session.accepted.forEach((o) => { data.links[key(o, file)] = link(o, file) + 1; });
        session.accepted.push(file);
      }
      save();
    },
    // you left the song early
    skip(file) {
      data.skips[file] = (data.skips[file] || 0) + 1;
      if (!session.skipped.includes(file)) session.skipped.push(file);
      save();
    },
    link,
    stats: () => ({ plays: Object.values(data.plays).reduce((a, b) => a + b, 0), links: Object.keys(data.links).length }),

    // next song of a radio session: related to everything accepted so far in the session
    nextRelated(pool, byFile, exclude = []) {
      const done = new Set([...session.accepted, ...session.skipped, ...exclude]);
      const base = session.accepted.map((f) => byFile.get(f)).filter(Boolean);
      const bad = session.skipped.map((f) => byFile.get(f)).filter(Boolean);
      const cands = pool.filter((t) => !done.has(t.file) && !data.recent.slice(0, 5).includes(t.file));
      const list = cands.length ? cands : pool.filter((t) => !done.has(t.file));
      if (!list.length) return null;
      if (!base.length) { return list[Math.floor(rand() * list.length)]; }
      const scored = list.map((t) => {
        let s = 0;
        base.forEach((b) => { s += metaScore(b, t) + 3 * link(b.file, t.file); });
        s /= base.length;
        bad.forEach((b) => { s -= 0.5 * metaScore(b, t) / (bad.length); });
        const same = base.filter((b) => (b.artist || '') === (t.artist || '')).length; // do not play only one artist
        if (same >= 2) s -= 1.5 * same;
        s += 0.25 * ((data.plays[t.file] || 0) - 1.5 * (data.skips[t.file] || 0)); // taste
        return { t, s: Math.max(s, 0.05) };
      }).sort((x, y) => y.s - x.s);
      return pickWeighted(scored);
    },

    // "For you" on the home screen: what you tend to finish, plus what is linked to your latest listens
    forYou(tracks, n = 12) {
      if (this.stats().plays < 5) return [];
      const prof = new Map(); const add = (k, v) => prof.set(k, (prof.get(k) || 0) + v);
      const byFile = new Map(tracks.map((t) => [t.file, t]));
      for (const t of tracks) {
        const net = (data.plays[t.file] || 0) - 1.5 * (data.skips[t.file] || 0);
        if (!net) continue;
        add('a:' + (t.artist || ''), net); (t.gen || []).forEach((g) => add('g:' + g, net)); add('e:' + eraOfTrack(t), net * 0.5); (t.cats || []).forEach((c) => add('c:' + c, net * 0.7));
      }
      const recent = data.recent.slice(0, 8).filter((f) => byFile.has(f));
      const scored = tracks.filter((t) => ((data.plays[t.file] || 0) - 1.5 * (data.skips[t.file] || 0)) > -2).map((t) => {
        let s = (prof.get('a:' + (t.artist || '')) || 0) + (t.gen || []).reduce((x, g) => x + (prof.get('g:' + g) || 0), 0) * 0.6 + (prof.get('e:' + eraOfTrack(t)) || 0) + (t.cats || []).reduce((x, c) => x + (prof.get('c:' + c) || 0), 0) * 0.5;
        s += recent.reduce((x, f) => x + 4 * link(f, t.file), 0);
        if (data.recent.slice(0, 10).includes(t.file)) s *= 0.3; // not what you just heard
        return { t, s: Math.max(s, 0) + rand() * 1.5 }; // a bit of variety
      }).sort((x, y) => y.s - x.s);
      return scored.slice(0, n).map((x) => x.t);
    },
    reset() { data = { v: 1, plays: {}, skips: {}, links: {}, recent: [] }; session = { on: false, accepted: [], skipped: [] }; save(); },
  };
}
