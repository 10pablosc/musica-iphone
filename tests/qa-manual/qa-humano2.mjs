// Second clumsy-human pass. Usage: node tests/e2e/qa-humano2.mjs <port>
import { chromium } from 'playwright';
const BASE = `http://127.0.0.1:${process.argv[2]}/`;
const log = (k, v) => console.log(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const fresh = async () => { await page.goto(BASE + '?demo=1'); await page.evaluate(() => localStorage.clear()); await page.goto(BASE + '?demo=1'); await page.waitForSelector('body[data-ready="1"]'); };
const T = async (n, f) => { try { await f(); } catch (e) { log('EXC ' + n, e.message.split('\n')[0]); } };

await T('filters', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="lib"]');
  await page.tap('.chip[data-kind="cats"]'); await page.locator('.sheet .pill', { hasText: 'Reggaeton' }).first().tap(); await page.tap('.sheet header button'); await page.waitForTimeout(400);
  await page.tap('.chip[data-kind="eras"]');
  log('era pills', await page.locator('.sheet .pill').evaluateAll((l) => l.map((e) => e.textContent + (e.disabled ? '(off)' : ''))));
  const ok = page.locator('.sheet .pill:not([disabled])'); await ok.first().tap();
  await page.tap('.sheet header button'); await page.waitForTimeout(400);
  await page.tap('.chip[data-kind="genres"]');
  log('genre pills', await page.locator('.sheet .pill').evaluateAll((l) => l.map((e) => e.textContent + (e.disabled ? '(off)' : ''))));
  await page.tap('.sheet header button'); await page.waitForTimeout(400);
  log('count', await page.locator('#count').innerText());
  // artists: turn all off => 0 songs
  await page.tap('.chip[data-kind="artists"]'); const rows = page.locator('.sheet .arow'); const n = await rows.count();
  for (let i = 0; i < n; i++) await rows.nth(i).tap();
  log('artist rows', n); await page.tap('.sheet header button'); await page.waitForTimeout(400);
  log('count all off', await page.locator('#count').innerText()); log('empty', await page.locator('.empty').allInnerTexts());
  log('chip n badges', await page.locator('.chip .n').allInnerTexts());
  // can I recover: artists sheet should show all off
  await page.tap('.chip[data-kind="artists"]'); log('on rows', await page.locator('.sheet .arow.on').count()); await page.tap('.sheet header button'); await page.waitForTimeout(400);
  await page.tap('.tabbar [data-tab="home"]'); await page.tap('#shuffle'); await page.waitForTimeout(300);
  log('toast', await page.locator('.toast').allInnerTexts()); log('mini hidden', await page.evaluate(() => document.getElementById('mini').classList.contains('hidden')));
  // home tiles with filters active: tapping tile replaces filter
  await page.locator('.tile').first().tap(); await page.waitForTimeout(300);
  log('after tile', await page.locator('.filtro-activo').innerText());
});
await T('double tap sheet', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="lib"]');
  const b = await page.locator('.chip[data-kind="cats"]').boundingBox();
  await page.touchscreen.tap(b.x + 10, b.y + 10); await page.touchscreen.tap(b.x + 10, b.y + 10); await page.waitForTimeout(500);
  log('sheets after double tap', await page.locator('.sheet').count());
  // tap scrim
  await page.mouse.click(195, 100); await page.waitForTimeout(500); log('sheets after scrim tap', await page.locator('.sheet').count());
  // sheet then tab switch
});
await T('prev outside filter', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="lib"]');
  const first = await page.locator('.row').first().locator('b').innerText(); await page.locator('.row').first().tap();
  await page.tap('.chip[data-kind="cats"]'); await page.locator('.sheet .pill', { hasText: 'Reggaeton' }).first().tap(); await page.tap('.sheet header button'); await page.waitForTimeout(400);
  await page.tap('#mini .ib[aria-label="Siguiente"]'); await page.waitForTimeout(300);
  await page.tap('#mini .meta'); await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('audio'); });
  await page.tap('#prevbtn'); await page.waitForTimeout(300);
  const t = await page.locator('#full .info').innerText();
  log('first played (any filter)', first); log('prev after filter shows', t.replace(/\n/g, ' | '));
});
await T('pause then next / play states', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('#mini .meta'); await page.waitForSelector('#full.show');
  await page.tap('#playbtn'); await page.waitForTimeout(200);
  await page.tap('#nextbtn'); await page.waitForTimeout(500);
  log('after pause+next', await page.evaluate(() => ({ paused: document.getElementById('full').classList.contains('paused'), btn: document.getElementById('playbtn').getAttribute('aria-label'), mini: document.querySelector('#mini .ib')?.getAttribute('aria-label') })));
  for (let i = 0; i < 20; i++) await page.tap('#playbtn');
  await page.waitForTimeout(500);
  log('after 20 play toggles', await page.evaluate(() => ({ paused: document.getElementById('full').classList.contains('paused'), btn: document.getElementById('playbtn').getAttribute('aria-label') })));
  // scrub during play: drag
  const b = await page.locator('#scrub').boundingBox();
  await page.mouse.move(b.x + 5, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(400);
  log('scrub to end', await page.evaluate(() => ({ t: document.getElementById('tcur')?.textContent, title: document.querySelector('#full .info b')?.textContent })));
  // prev with >4s
  await page.waitForTimeout(500);
});
await T('prev at start', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('#mini .meta'); const t = await page.locator('#full .info b').innerText();
  for (let i = 0; i < 5; i++) await page.tap('#prevbtn'); await page.waitForTimeout(300);
  log('prev x5 at first song', { before: t, after: await page.locator('#full .info b').innerText() });
});
await T('full player layout 390x844 and small phone', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('#mini .meta');
  await page.setViewportSize({ width: 320, height: 568 }); await page.waitForTimeout(400);
  log('se full', await page.evaluate(() => { const o = {}; for (const i of ['closefull', 'scrub', 'prevbtn', 'playbtn', 'nextbtn']) { const b = document.getElementById(i).getBoundingClientRect(); o[i] = [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; } o.vh = innerHeight; o.ovx = document.documentElement.scrollWidth - innerWidth; return o; }));
  await page.tap('#closefull'); await page.waitForTimeout(400);
  for (const tab of ['home', 'search', 'lib']) { await page.tap(`.tabbar [data-tab="${tab}"]`); log('320 ' + tab, await page.evaluate(() => ({ ov: document.documentElement.scrollWidth - innerWidth, v: document.getElementById('view').scrollWidth - innerWidth }))); }
  await page.setViewportSize({ width: 390, height: 844 });
});
await T('landscape list scroll and last item hidden by bars', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('.tabbar [data-tab="lib"]');
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
  await page.evaluate(() => { const v = document.getElementById('view'); v.scrollTop = v.scrollHeight; });
  await page.waitForTimeout(300);
  log('last row vs mini', await page.evaluate(() => { const rows = document.querySelectorAll('#view .row'); const r = rows[rows.length - 1].getBoundingClientRect(); const m = document.getElementById('mini').getBoundingClientRect(); return { rowBottom: r.bottom, miniTop: m.top, visibleViewH: m.top }; }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const v = document.getElementById('view'); v.scrollTop = v.scrollHeight; }); await page.waitForTimeout(200);
  log('portrait last row vs mini', await page.evaluate(() => { const rows = document.querySelectorAll('#view .row'); const r = rows[rows.length - 1].getBoundingClientRect(); const m = document.getElementById('mini').getBoundingClientRect(); return { rowBottom: r.bottom, miniTop: m.top }; }));
});
await T('rotate during sheet', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="lib"]'); await page.tap('.chip[data-kind="artists"]'); await page.waitForTimeout(400);
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(300);
  log('sheet landscape', await page.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(); const h = document.querySelector('.sheet header button').getBoundingClientRect(); const body = document.querySelector('.sheet .body'); return { top: s.top, bottom: s.bottom, hdrBtn: [h.top, h.bottom], bodyScroll: [body.scrollHeight, body.clientHeight], vh: innerHeight }; }));
  await page.setViewportSize({ width: 390, height: 844 });
});
log('page errors', errs);
await browser.close();
