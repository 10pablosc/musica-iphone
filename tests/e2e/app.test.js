// E2E in an iPhone-sized viewport against demo mode (no Google, audio muted). Run: npm run e2e
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 8791, BASE = `http://127.0.0.1:${PORT}/`;
let srv, browser, ctx, page;

before(async () => {
  srv = spawn(process.execPath, ['tools/serve.mjs', String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  page = await ctx.newPage();
});
after(async () => { await browser?.close(); srv?.kill(); });

const fresh = async (q = '?demo=1') => { await page.goto(BASE + q); await page.evaluate(() => localStorage.clear()); await page.goto(BASE + q); await page.waitForSelector('body[data-ready="1"]'); };
const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.getElementById('view').scrollWidth <= window.innerWidth);

test('home shows greeting, shuffle button and categories; no horizontal scroll', async () => {
  await fresh();
  assert.ok(await page.locator('h1.title').innerText());
  assert.ok(await page.locator('#shuffle').isVisible());
  assert.ok((await page.locator('.tile').count()) >= 3);
  assert.ok(await noOverflow());
});

test('tap shuffle -> mini player -> full player -> next changes title -> close', async () => {
  await fresh();
  await page.tap('#shuffle');
  await page.waitForSelector('#mini:not(.hidden)');
  const t1 = await page.locator('#mini .meta b').innerText();
  await page.tap('#mini .meta');
  await page.waitForSelector('#full.show');
  assert.equal(await page.locator('#full .info b').innerText(), t1);
  await page.tap('#nextbtn');
  await page.waitForFunction((t) => document.querySelector('#full .info b')?.textContent !== t, t1);
  await page.tap('#playbtn'); // pause
  await page.waitForFunction(() => document.querySelector('#full').classList.contains('paused'));
  await page.tap('#closefull');
  await page.waitForFunction(() => !document.querySelector('#full').classList.contains('show'));
});

test('library filters are cumulative and shrink the list and counter', async () => {
  await fresh();
  await page.tap('.tabbar [data-tab="lib"]');
  const total = Number((await page.locator('#count').innerText()).match(/\d+/)[0]);
  await page.tap('.chip[data-kind="cats"]');
  await page.locator('.sheet .pill', { hasText: 'Tranquilas' }).tap();
  const one = Number((await page.locator('#count').innerText()).match(/\d+/)[0]);
  assert.ok(one > 0 && one < total);
  await page.locator('.sheet .pill', { hasText: 'Reggaeton' }).tap(); // same facet -> OR
  const two = Number((await page.locator('#count').innerText()).match(/\d+/)[0]);
  assert.ok(two >= one);
  await page.tap('.sheet header button');
  await page.waitForSelector('.sheet', { state: 'detached' });
  await page.tap('.chip[data-kind="eras"]');
  await page.locator('.sheet .pill:not([disabled])').first().tap();
  const three = Number((await page.locator('#count').innerText()).match(/\d+/)[0]);
  assert.ok(three <= two);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mi.filter')).cats.length), 2);
});

test('filter survives a reload; no songs for impossible combination shows a message', async () => {
  await fresh();
  await page.evaluate(() => localStorage.setItem('mi.filter', JSON.stringify({ cats: ['Tranquilas'], eras: ['e18'], genres: ['rumba'], noArtists: [] })));
  await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  await page.tap('.tabbar [data-tab="lib"]');
  const text = await page.locator('#view').innerText();
  assert.ok(/Ninguna canción|canción/.test(text));
  assert.ok(await noOverflow());
});

test('search: results, empty query, no results, hostile input', async () => {
  await fresh();
  await page.tap('.tabbar [data-tab="search"]');
  await page.fill('#q', 'verano');
  assert.ok((await page.locator('#results .row').count()) > 0);
  await page.fill('#q', 'zzzxyz');
  assert.ok(/No hay resultados/.test(await page.locator('#results').innerText()));
  await page.fill('#q', '<img src=x onerror=window.__pwn=1>');
  assert.equal(await page.evaluate(() => window.__pwn), undefined);
  await page.fill('#q', '   ');
  assert.ok(await page.locator('#results .tile').count() > 0);
  await page.fill('#q', 'a'.repeat(5000));
  assert.ok(await noOverflow());
});

test('artist switches hide their songs', async () => {
  await fresh();
  await page.tap('.tabbar [data-tab="lib"]');
  const before = Number((await page.locator('#count').innerText()).match(/\d+/)[0]);
  await page.tap('.chip[data-kind="artists"]');
  await page.locator('.sheet .arow').first().tap();
  const after = Number((await page.locator('#count').innerText()).match(/\d+/)[0]);
  assert.ok(after < before);
});

test('touch targets are at least 44px and there are no delete/capture/tag controls', async () => {
  await fresh();
  await page.tap('#shuffle');
  await page.waitForSelector('#mini:not(.hidden)');
  const small = await page.evaluate(() => [...document.querySelectorAll('.tabbar button, .mini .ib, .chip, .hero')].map((e) => e.getBoundingClientRect()).filter((r) => r.height < 44 || r.width < 44).length);
  assert.equal(small, 0);
  await page.tap('#mini .meta');
  await page.waitForSelector('#full.show');
  const small2 = await page.evaluate(() => [...document.querySelectorAll('.ctrls button, .top button')].map((e) => e.getBoundingClientRect()).filter((r) => r.height < 44 || r.width < 44).length);
  assert.equal(small2, 0);
  const html = (await page.content()).toLowerCase();
  for (const w of ['borrar', 'eliminar', 'capturar', 'etiquetar', 'delete']) assert.ok(!html.includes(w), w);
});

test('without demo and without session only the login screen shows and no Drive request is made', async () => {
  const hits = [];
  await page.route(/googleapis|accounts\.google/, (r) => { hits.push(r.request().url()); r.abort(); });
  await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.goto(BASE);
  await page.waitForSelector('.login');
  assert.equal(await page.locator('.tabbar').count(), 0);
  assert.equal(hits.length, 0);
  await page.unroute(/googleapis|accounts\.google/);
});

test('stale saved filter values are ignored and cleaned on start', async () => {
  await fresh();
  await page.evaluate(() => localStorage.setItem('mi.filter', JSON.stringify({ cats: ['Fantasma'], eras: ['zzz'], genres: ['nope'], noArtists: ['Nadie'] })));
  await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  await page.tap('.tabbar [data-tab="lib"]');
  assert.ok(Number((await page.locator('#count').innerText()).match(/\d+/)[0]) > 30);
  assert.equal(await page.evaluate(() => { const f = JSON.parse(localStorage.getItem('mi.filter')); return f.cats.length + f.eras.length + f.genres.length + f.noArtists.length; }), 0);
});

test('home: several eras can be combined, and an era with a genre; tapping again removes it', async () => {
  await fresh();
  const rails = page.locator('.rail').first();
  const chips = page.locator('section:has(h2:text("Por época")) .chipcard');
  assert.ok((await chips.count()) >= 2);
  await chips.nth(0).click(); await chips.nth(1).click();
  assert.equal(await page.locator('section:has(h2:text("Por época")) .chipcard.on').count(), 2);
  const g = page.locator('section:has(h2:text("Por género")) .chipcard').first();
  await g.click();
  assert.equal(await page.locator('.chipcard.on').count(), 3);
  await g.click();
  assert.equal(await page.locator('section:has(h2:text("Por género")) .chipcard.on').count(), 0);
  void rails;
});

test('learning: listening on links songs with all the previous ones; a skipped song is not linked', async () => {
  await fresh();
  const links = () => page.evaluate(() => JSON.parse(localStorage.getItem('mi.learn') || '{"links":{}}').links);
  const title = () => page.locator('#mini .meta b').innerText();
  await page.tap('nav [data-tab="lib"]');
  await page.locator('.row').nth(3).tap(); // picks a song: starts a "related songs" session
  await page.waitForSelector('#mini:not(.hidden)');
  const a = await title();
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('mi.learn') || '{"plays":{}}').plays).length === 1, null, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('#mini [aria-label="Siguiente"]')?.click());
  await page.waitForFunction((t) => document.querySelector('#mini .meta b')?.textContent !== t, a);
  const b = await title();
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('mi.learn')).plays).length === 2, null, { timeout: 20000 });
  assert.equal(Object.keys(await links()).length, 1, 'a and b linked');
  await page.evaluate(() => document.querySelector('#mini [aria-label="Siguiente"]')?.click()); // c
  await page.waitForFunction((t) => document.querySelector('#mini .meta b')?.textContent !== t, b);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('#mini [aria-label="Siguiente"]')?.click()); // skip c quickly
  await page.waitForTimeout(500);
  assert.equal(Object.keys(await links()).length, 1, 'skipped song adds no link');
  const skips = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mi.learn')).skips).length);
  assert.equal(skips, 1);
});
