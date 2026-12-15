// Clumsy-human stress run (not a node:test file). Usage: node tests/e2e/qa-humano.mjs <port>
import { chromium } from 'playwright';
const PORT = process.argv[2], BASE = `http://127.0.0.1:${PORT}/`;
const out = [];
const log = (k, v) => { out.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); console.log(out[out.length - 1]); };
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const fresh = async (q = '?demo=1') => { await page.goto(BASE + q); await page.evaluate(() => localStorage.clear()); await page.goto(BASE + q); await page.waitForSelector('body[data-ready="1"]'); };
const overflow = () => page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, body: document.body.scrollWidth - innerWidth, full: document.getElementById('full')?.scrollWidth - innerWidth }));
const T = async (name, fn) => { try { await fn(); } catch (e) { log('EXC ' + name, e.message.split('\n')[0]); } };

await T('rapid next/prev', async () => {
  await fresh(); await page.tap('#shuffle'); await page.waitForSelector('#mini:not(.hidden)');
  await page.tap('#mini .meta'); await page.waitForSelector('#full.show');
  const titles = [];
  for (let i = 0; i < 40; i++) { await page.evaluate(() => document.getElementById('nextbtn').click()); if (i % 3 == 0) await page.evaluate(() => document.getElementById('prevbtn').click()); }
  await page.waitForTimeout(800);
  const s = await page.evaluate(() => ({ full: document.querySelector('#full .info b')?.textContent, mini: document.querySelector('#mini .meta b')?.textContent, paused: document.getElementById('full').classList.contains('paused'), spin: !!document.querySelector('#full .spin'), audioPaused: undefined }));
  log('rapid state', s);
  // real taps quickly
  for (let i = 0; i < 15; i++) await page.tap('#nextbtn', { timeout: 2000 });
  await page.waitForTimeout(800);
  log('after fast taps', await page.evaluate(() => ({ full: document.querySelector('#full .info b')?.textContent, mini: document.querySelector('#mini .meta b')?.textContent, spin: !!document.querySelector('#full .spin'), paused: document.getElementById('full').classList.contains('paused') })));
});
await T('open/close full', async () => {
  await fresh(); await page.tap('#shuffle'); await page.waitForSelector('#mini:not(.hidden)');
  for (let i = 0; i < 30; i++) { await page.tap('#mini .meta'); await page.tap('#closefull'); }
  await page.waitForTimeout(500);
  log('open/close end', await page.evaluate(() => ({ show: document.getElementById('full').classList.contains('show'), fulls: document.querySelectorAll('#full').length, minis: document.querySelectorAll('#mini').length })));
  // tap mini quickly then immediately next
  await page.tap('#mini .meta'); await page.tap('#nextbtn'); await page.tap('#nextbtn'); await page.tap('#closefull');
  log('mini progress ok', await page.evaluate(() => !!document.getElementById('miniprog')));
});
await T('scrub', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('#mini .meta'); await page.waitForSelector('#full.show');
  await page.waitForTimeout(500);
  const b = await page.locator('#scrub').boundingBox();
  await page.touchscreen.tap(b.x + b.width * 0.5, b.y + b.height / 2); await page.waitForTimeout(300);
  log('scrub after mid tap', await page.evaluate(() => ({ v: document.getElementById('scrub').value, t: document.getElementById('tcur').textContent, d: document.getElementById('tdur').textContent })));
});
await T('filters impossible', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="lib"]');
  const cnt = () => page.locator('#count').innerText();
  const pick = async (kind, label) => { await page.tap(`.chip[data-kind="${kind}"]`); await page.locator('.sheet .pill', { hasText: label }).first().tap(); await page.tap('.sheet header button'); await page.waitForSelector('.sheet', { state: 'detached' }); };
  await pick('cats', 'Reggaeton'); await pick('eras', 'Antes de 1990'); await pick('genres', 'Rock');
  log('count combo', await cnt());
  log('empty msg', await page.locator('.empty').count());
  // shuffle on empty from home
  await page.tap('.tabbar [data-tab="home"]'); await page.tap('#shuffle'); await page.waitForTimeout(200);
  log('toast on empty', await page.locator('.toast').allInnerTexts());
  log('mini visible after empty shuffle', await page.evaluate(() => !document.getElementById('mini').classList.contains('hidden')));
  // artists: switch all off
  await page.tap('.tabbar [data-tab="lib"]'); await page.tap('.chip[data-kind="artists"]');
  const rows = page.locator('.sheet .arow'); const n = await rows.count();
  for (let i = 0; i < n; i++) await rows.nth(i).tap();
  log('artists n', n); await page.tap('.sheet header button'); await page.waitForTimeout(400);
  log('count all artists off', await cnt());
  // reload with filter saved
  await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  log('saved filter', await page.evaluate(() => localStorage.getItem('mi.filter')));
  // home tile with filters
  await page.tap('.tabbar [data-tab="home"]'); log('home filterline', await page.locator('.filtro-activo').innerText());
  // clear
  await page.locator('.filtro-activo .link').tap(); log('after clear', await page.locator('.filtro-activo').innerText());
});
await T('stale saved filter', async () => {
  await fresh(); await page.evaluate(() => localStorage.setItem('mi.filter', JSON.stringify({ cats: ['Fantasma'], eras: ['zzz'], genres: ['nope'], noArtists: ['Nadie'] })));
  await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  await page.tap('.tabbar [data-tab="lib"]');
  log('stale filter count', await page.locator('#count').innerText());
  log('stale filterline', await page.evaluate(() => { try { return localStorage.getItem('mi.filter'); } catch { return '' } }));
  await page.tap('.tabbar [data-tab="home"]');
  log('home line', await page.locator('.filtro-activo').innerText());
  await page.evaluate(() => localStorage.setItem('mi.filter', '{"cats":"x","eras":null}')); await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  log('garbage filter ok', true);
  await page.evaluate(() => localStorage.setItem('mi.filter', '{{{')); await page.reload(); await page.waitForSelector('body[data-ready="1"]');
});
await T('search weird', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="search"]');
  const qs = ['', '   ', 'verano', 'VERANO', 'sueños', 'suenos', 'ñ', '%', '%%', '<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', '\\', '.*', '(', '[', 'a'.repeat(5000), '😀', '\u0000', "' OR 1=1 --"];
  let dialogs = 0; page.on('dialog', (d) => { dialogs++; d.dismiss(); });
  for (const q of qs) {
    await page.fill('#q', q); await page.waitForTimeout(60);
    const r = await page.evaluate(() => ({ res: document.getElementById('results').innerText.slice(0, 80).replace(/\n/g, '|'), ov: document.documentElement.scrollWidth - innerWidth, vw: document.getElementById('view').scrollWidth - innerWidth, imgs: document.querySelectorAll('#results img, #results script').length }));
    log('q=' + JSON.stringify(q.slice(0, 20)) + (q.length > 20 ? '(len ' + q.length + ')' : ''), r);
  }
  log('dialogs', dialogs);
  // tap clear
  await page.fill('#q', 'mar'); await page.tap('.clear'); log('clear value', await page.inputValue('#q'));
  // search then tap result then switch tabs and come back
  await page.fill('#q', 'mar'); await page.locator('#results .row').first().tap(); await page.waitForSelector('#mini:not(.hidden)');
  await page.tap('.tabbar [data-tab="home"]'); await page.tap('.tabbar [data-tab="search"]'); log('search retained', await page.inputValue('#q'));
});
await T('small targets', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('#mini .meta'); await page.waitForSelector('#full.show');
  const r = await page.evaluate(() => [...document.querySelectorAll('button, input[type=range], .tabbar button')].filter((e) => e.offsetParent !== null || e.closest('.full')).map((e) => { const b = e.getBoundingClientRect(); return { c: (e.id || e.className || e.getAttribute('aria-label') || e.tagName) + '|' + (e.getAttribute('aria-label') || e.textContent.slice(0, 15)), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((x) => (x.w < 44 || x.h < 44) && x.w > 0));
  log('targets<44', r);
  await page.tap('#closefull');
  log('targets mini', await page.evaluate(() => [...document.querySelectorAll('#mini .ib, .tabbar button, .chip, .link')].map((e) => { const b = e.getBoundingClientRect(); return e.className + ':' + Math.round(b.width) + 'x' + Math.round(b.height); })));
});
await T('rotate', async () => {
  await fresh(); await page.tap('#shuffle'); await page.waitForSelector('#mini:not(.hidden)');
  await page.tap('#mini .meta'); await page.waitForSelector('#full.show');
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
  const r = await page.evaluate(() => { const ids = ['closefull', 'prevbtn', 'playbtn', 'nextbtn', 'scrub']; const o = {}; ids.forEach((i) => { const b = document.getElementById(i).getBoundingClientRect(); o[i] = [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; }); const f = document.getElementById('full'); o.fullScroll = [f.scrollHeight, f.clientHeight]; o.ovx = document.documentElement.scrollWidth - innerWidth; return o; });
  log('landscape full', r);
  await page.screenshot({ path: 'tests/e2e/qa-landscape-full.png' });
  // can I tap next in landscape?
  try { await page.tap('#nextbtn', { timeout: 2000 }); log('landscape next tappable', true); } catch (e) { log('landscape next tappable', e.message.split('\n')[0]); }
  try { await page.tap('#closefull', { timeout: 2000 }); log('landscape close tappable', true); } catch (e) { log('landscape close tappable', e.message.split('\n')[0]); }
  await page.waitForTimeout(400);
  // views in landscape
  for (const tab of ['home', 'search', 'lib']) { await page.tap(`.tabbar [data-tab="${tab}"]`); log('landscape ' + tab, await overflow()); }
  const geo = await page.evaluate(() => { const m = document.getElementById('mini').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect(); return { mini: [m.top, m.bottom], tab: [t.top, t.bottom], vh: innerHeight }; });
  log('landscape mini/tab', geo);
  await page.screenshot({ path: 'tests/e2e/qa-landscape-lib.png' });
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
  log('back portrait', await overflow());
});
await T('reload with full open', async () => {
  await fresh(); await page.tap('#shuffle'); await page.tap('#mini .meta'); await page.waitForSelector('#full.show');
  await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  log('after reload', await page.evaluate(() => ({ miniHidden: document.getElementById('mini').classList.contains('hidden'), fullShow: document.getElementById('full').classList.contains('show'), toast: !!document.querySelector('.toast') })));
  await page.tap('.tabbar [data-tab="lib"]'); await page.locator('#view .row').first().tap(); await page.waitForSelector('#mini:not(.hidden)'); await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  log('reload twice ok', true);
});
await T('no login-less', async () => {
  const p2 = await ctx.newPage(); await p2.goto(BASE); await p2.waitForTimeout(500);
  log('no demo', await p2.evaluate(() => ({ t: document.body.innerText.slice(0, 200).replace(/\n/g, '|'), tabbar: !!document.querySelector('.tabbar') })));
  await p2.close();
});
await T('destructive buttons', async () => { await fresh(); log('words', await page.evaluate(() => /borrar|eliminar|capturar|etiquetar|delete/i.test([...document.querySelectorAll('button')].map((b) => b.textContent + b.getAttribute('aria-label')).join(' ')))); });
await T('track row long press / sheet spam', async () => {
  await fresh(); await page.tap('.tabbar [data-tab="lib"]');
  for (let i = 0; i < 10; i++) await page.evaluate(() => document.querySelector('.chip[data-kind="cats"]').click());
  log('sheets stacked', await page.evaluate(() => document.querySelectorAll('.sheet').length));
  await page.waitForTimeout(500);
  log('scrims', await page.evaluate(() => document.querySelectorAll('.scrim').length));
});
log('JS errors', errs);
await browser.close();
