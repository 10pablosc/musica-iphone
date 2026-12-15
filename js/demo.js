// Demo source: fake songs, generated covers and a silent tone, so the app can be tried and tested without Google.
import { eraOf, ERAS } from './logic.js';

const ARTISTS = ['Luna Roja', 'Los Faroles', 'Marea Alta', 'Cielo Sur', 'Ana Beltrán', 'The Night Owls', 'Delta 9', 'Rumbaleros'];
const CATS = ['Tranquilas', 'En español', 'En inglés', 'Coche', 'Reggaeton'];
const GENRES = [['pop', 'Pop en español'], ['rumba', 'Rumba y flamenco'], ['rock', 'Rock'], ['mestizo', 'Ska y fusión'], ['inter', 'Pop internacional'], ['urban', 'Rap y reggaeton']];
const WORDS = ['Verano', 'Camino', 'Noche', 'Fuego', 'Mar', 'Ciudad', 'Sueños', 'Domingo', 'Tormenta', 'Luz', 'Viento', 'Azul', 'Madrugada', 'Cometa', 'Ayer'];

export function createDemoSource() {
  const tracks = Array.from({ length: 36 }, (_, i) => {
    const year = i % 9 === 0 ? 0 : 1982 + ((i * 7) % 42);
    return {
      file: `demo-${i}.mp3`, title: `${WORDS[i % WORDS.length]} ${WORDS[(i * 3 + 1) % WORDS.length].toLowerCase()}`,
      artist: ARTISTS[i % ARTISTS.length], year, genre: '', gen: [GENRES[i % GENRES.length][0]], era: eraOf(year),
      cats: [CATS[i % CATS.length], ...(i % 4 === 0 ? [CATS[(i + 2) % CATS.length]] : [])], cover: `c${i}`,
    };
  });
  const lib = { version: 1, cats: CATS, eras: ERAS, genres: GENRES, tracks };

  const tone = (seconds = 20) => { // silent 8 kHz mono WAV
    const n = 8000 * seconds, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    const w = (o, s) => [...s].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    new Uint8Array(buf, 44).fill(128);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  };
  let wav = '';

  const cover = (t) => {
    const c = document.createElement('canvas'); c.width = c.height = 240;
    const x = c.getContext('2d'); const i = Number(t.cover.slice(1)); const hue = (i * 47) % 360;
    const g = x.createLinearGradient(0, 0, 240, 240); g.addColorStop(0, `hsl(${hue},70%,55%)`); g.addColorStop(1, `hsl(${(hue + 60) % 360},70%,30%)`);
    x.fillStyle = g; x.fillRect(0, 0, 240, 240);
    x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(120, 120, 40, 0, 7); x.fill();
    x.fillStyle = `hsl(${hue},70%,30%)`; x.beginPath(); x.arc(120, 120, 10, 0, 7); x.fill();
    return c.toDataURL('image/jpeg', 0.8);
  };

  return {
    name: 'demo',
    hasSession: () => true, signIn: async () => {}, signOut() {},
    init: async () => lib,
    audioUrl: async () => (wav = wav || tone()),
    coverUrl: async (t) => cover(t),
  };
}
