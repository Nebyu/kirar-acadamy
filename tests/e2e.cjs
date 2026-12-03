const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shots = process.argv[2];
const instrument = () => {
  window.__osc = 0; window.__bufs = 0;
  const C = window.AudioContext;
  const o = C.prototype.createOscillator; C.prototype.createOscillator = function () { const n = o.call(this); const s = n.start.bind(n); n.start = (...a) => { window.__osc++; return s(...a); }; return n; };
  const b = C.prototype.createBufferSource; C.prototype.createBufferSource = function () { const n = b.call(this); const s = n.start.bind(n); n.start = (...a) => { window.__bufs++; return s(...a); }; return n; };
};
(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    const context = await browser.newContext(opts);
    await context.addInitScript(instrument);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    await page.goto(BASE); await page.waitForSelector('main h1, main h2');
    ok(`${label}: home renders`, await page.locator('text=ተማር').count() > 0 || await page.locator('main').innerText().then((t) => t.length > 100));
    const heroOk = await page.evaluate(() => { const i = document.querySelector('.hero-art'); return i ? new Promise((r) => (i.complete ? r(i.naturalWidth) : i.onload = () => r(i.naturalWidth), setTimeout(() => r(i.naturalWidth), 3000))) : -1; });
    ok(`${label}: hero image loads without Netlify`, heroOk > 0, `naturalWidth=${heroOk}`);
    if (shots) await page.screenshot({ path: `${shots}/${label}-home.png`, fullPage: false });

    // Lessons
    await page.goto(BASE + '#lessons'); await page.waitForSelector('.lesson-card');
    ok(`${label}: lessons list`, await page.locator('.lesson-card').count() >= 3, `${await page.locator('.lesson-card').count()} lessons`);
    await page.locator('.lesson-card').first().click(); await page.waitForSelector('[data-action="play-exercise"]');
    const o0 = await page.evaluate(() => window.__osc);
    await tap('[data-action="play-exercise"]'); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ osc: window.__osc }));
    ok(`${label}: lesson exercise produces notes`, st.osc > o0, `oscillators started ${st.osc - o0}`);
    await tap('[aria-label="Stop playback"]');

    // Tuning
    await page.goto(BASE + '#tuning'); await page.waitForSelector('.string');
    const o1 = await page.evaluate(() => window.__osc);
    await tap('.string >> nth=0'); await page.waitForTimeout(400);
    const ctxState = await page.evaluate(() => window.__osc);
    ok(`${label}: tapping a krar string plays a tone`, ctxState > o1, `oscillators ${ctxState - o1}`);
    ok(`${label}: qenet recap lists 10 systems`, await page.locator('.recap-row').count() === 10);
    await tap('.recap-row >> nth=7'); await page.waitForTimeout(200);
    const sel = await page.locator('#tuning-select, select').first().inputValue().catch(() => '');
    ok(`${label}: recap row switches tuning`, /ambassel-mix/.test(sel) || await page.locator('.recap-row.current').innerText().then((t) => /Mixolydian/.test(t)), sel);
    if (shots) await page.screenshot({ path: `${shots}/${label}-tuning.png`, fullPage: true });

    // Mezmur library
    await page.goto(BASE + '#mezmur'); await page.waitForSelector('.song-row');
    const rows = await page.locator('.song-row').count();
    const chips = await page.locator('[data-action="mezmur-collection"]').allInnerTexts();
    ok(`${label}: mezmur library lists songs`, rows >= 34, `${rows} rows`);
    ok(`${label}: 10 qenet chips with counts`, chips.filter((c) => /\d/.test(c)).length >= 10, chips.slice(0, 14).join(' | ').replace(/\s+/g, ' '));
    if (shots) await page.screenshot({ path: `${shots}/${label}-library.png`, fullPage: false });
    await page.fill('#song-search', 'ሚካኤል'); await page.waitForTimeout(300);
    const hit = await page.locator('.song-row').allInnerTexts();
    ok(`${label}: search by title`, hit.length >= 1 && hit.some((t) => t.includes('ሚካኤል')), `${hit.length} result(s)`);
    await page.fill('#song-search', 'bati'); await page.waitForTimeout(300);
    ok(`${label}: search by qenet name`, await page.locator('.song-row').count() >= 7, `${await page.locator('.song-row').count()} results for "bati"`);
    await page.fill('#song-search', ''); await page.waitForTimeout(200);

    // Song detail + melody
    await page.goto(BASE + '#mezmur/selam-leki'); await page.waitForSelector('.score .n');
    ok(`${label}: song shows notation and lyrics together`, await page.locator('.score .n').count() > 10 && await page.locator('.lyrics-block .amharic, .sung-text').count() > 0);
    ok(`${label}: no page numbers/sources shown`, !/(p\.\s?\d|page \d|scan|IMG_)/i.test(await page.locator('main').innerText()));
    await page.evaluate(() => { const b = document.querySelector('#bpm'); b.value = 150; b.dispatchEvent(new Event('input', { bubbles: true })); b.dispatchEvent(new Event('change', { bubbles: true })); });
    const o2 = await page.evaluate(() => window.__osc);
    await tap('[data-action="melody-toggle"] >> nth=0');
    await page.waitForTimeout(400);
    const lit1 = await page.locator('.n.sounding').getAttribute('data-n').catch(() => null);
    await page.waitForTimeout(1200);
    const lit2 = await page.locator('.n.sounding').getAttribute('data-n').catch(() => null);
    const audio1 = await page.evaluate(() => ({ osc: window.__osc }));
    ok(`${label}: melody plays real notes`, audio1.osc - o2 >= 3, `oscillators ${audio1.osc - o2}`);
    ok(`${label}: highlight follows the melody`, lit1 && lit2 && lit1 !== lit2, `${lit1} → ${lit2}`);
    if (shots) await page.screenshot({ path: `${shots}/${label}-song-playing.png`, fullPage: false });
    await tap('[data-action="melody-toggle"] >> nth=0'); await page.waitForTimeout(300);
    const o3 = await page.evaluate(() => window.__osc); await page.waitForTimeout(800);
    const o4 = await page.evaluate(() => window.__osc);
    ok(`${label}: pause stops scheduling`, o4 === o3 && await page.locator('.n.sounding').count() === 0, `new oscillators after pause: ${o4 - o3}`);
    const ctxAfter = await page.evaluate(() => document.querySelector('#player-status')?.innerText || '');
    ok(`${label}: simplified rhythm labelled`, /simplified|practice rhythm/i.test(await page.locator('#player').innerText()), ctxAfter.slice(0, 90));
    await tap('[data-action="melody-restart"]'); await page.waitForTimeout(500);
    const first = await page.locator('.n.sounding').getAttribute('data-n').catch(() => null);
    ok(`${label}: restart begins at first note`, first && first.startsWith('0-'), first);
    await tap('[data-action="melody-toggle"] >> nth=0');
    // loop a line
    await tap('[data-action="loop-line"] >> nth=1'); await page.waitForTimeout(300);
    await page.waitForTimeout(2500);
    const lineLit = await page.locator('.n.sounding').getAttribute('data-n').catch(() => null);
    ok(`${label}: phrase loop stays on chosen line`, lineLit && lineLit.startsWith('1-'), lineLit);
    await tap('[data-action="melody-toggle"] >> nth=0');
    // piano voice + persistence
    await page.selectOption('#melody-voice', 'piano').catch(() => page.click('#melody-voice'));
    await tap('[data-action="toggle-favorite"]');
    await page.reload(); await page.waitForSelector('#bpm');
    const bpm = await page.inputValue('#bpm');
    const voice = await page.inputValue('#melody-voice').catch(() => '?');
    ok(`${label}: tempo saved per song`, bpm === '150', `bpm=${bpm}`);
    ok(`${label}: instrument saved`, voice === 'piano', voice);
    const store = await page.evaluate(() => ({ fav: localStorage.getItem('krar-academy:v3:favorites'), hist: localStorage.getItem('krar-academy:v3:mezmur-history') }));
    ok(`${label}: favourite stored`, /selam-leki/.test(store.fav || ''), store.fav);
    ok(`${label}: practice history recorded`, /selam-leki/.test(store.hist || ''), (store.hist || '').slice(0, 80));
    // other song with brackets/repeats parses
    await page.goto(BASE + '#mezmur/hager-alen'); await page.waitForSelector('.score .n');
    ok(`${label}: Lydian song loads with its tuning`, /F♯|F#/.test(await page.locator('.tuning-strip').innerText()));
    // lyrics-only & pending collections
    await page.goto(BASE + '#mezmur'); await page.waitForSelector('.song-row');
    for (const text of ['Lyrics-only', 'Lyrics pending', 'Favorites']) {
      const chip = page.locator('[data-action="mezmur-collection"]', { hasText: text }).first();
      if (await chip.count()) { await chip.click(); await page.waitForTimeout(200); ok(`${label}: ${text} collection`, await page.locator('.song-row').count() > 0, `${await page.locator('.song-row').count()} rows`); }
      else ok(`${label}: ${text} collection`, false, 'chip missing');
    }
    // Progress logging
    await page.goto(BASE + '#practice'); await page.waitForSelector('[data-action="complete-step"]');
    await page.click('[data-action="complete-step"]'); await page.waitForTimeout(300);
    const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('krar-academy:v3:entries') || '[]').length);
    ok(`${label}: routine step saved locally (no server)`, entries >= 1, `${entries} entries`);
    await page.goto(BASE + '#progress'); await page.waitForTimeout(300);
    ok(`${label}: progress shows mezmur history`, /Mezmur practice/i.test(await page.locator('main').innerText()));
    if (shots) await page.screenshot({ path: `${shots}/${label}-progress.png`, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`${label}: no horizontal overflow`, overflow <= 1, `overflow ${overflow}px`);

    // Offline via service worker
    await page.goto(BASE); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(1500);
    await page.reload(); await page.waitForTimeout(800);
    await context.setOffline(true);
    await page.goto(BASE + '#mezmur/semay-teum').catch(() => {});
    const offlineOk = await page.waitForSelector('.score .n', { timeout: 6000 }).then(() => true).catch(() => false);
    ok(`${label}: song opens offline`, offlineOk);
    await context.setOffline(false);
    ok(`${label}: no console/page errors`, errors.filter((e) => !/api\/progress|Failed to load resource/.test(e)).length === 0, errors.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  require('fs').writeFileSync(__dirname + '/e2e-results.json', JSON.stringify(results, null, 1));
})();
