const { chromium } = require('playwright');
const res = []; const ok = (n, p, d = '') => { res.push({ name: n, pass: !!p, detail: d }); console.log(`${p ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    window.__clicks = 0; window.__ctx = [];
    const C = window.AudioContext;
    window.AudioContext = class extends C { constructor(...a) { super(...a); window.__ctx.push(this); } };
    const g = C.prototype.createGain; let n = 0;
    const b = C.prototype.createBufferSource; C.prototype.createBufferSource = function () { const s = b.call(this); return s; };
    const o = C.prototype.createOscillator; window.__osc = 0; C.prototype.createOscillator = function () { const s = o.call(this); const st = s.start.bind(s); s.start = (...a) => { window.__osc++; if ([1570, 1070].includes(Math.round(s.frequency.value))) window.__clicks++; return st(...a); }; return s; };
  });
  const page = await ctx.newPage();
  const state = () => page.evaluate(() => window.__ctx.at(-1)?.state || 'none');
  await page.goto('http://localhost:8765/#lessons/first-strings').catch(() => {});
  await page.waitForSelector('[data-action="play-exercise"]');
  ok('no AudioContext before any interaction', (await state()) === 'none', await state());
  await page.tap('[data-action="play-exercise"]'); await page.waitForTimeout(2200);
  const c = await page.evaluate(() => ({ clicks: window.__clicks, osc: window.__osc }));
  ok('context running after first tap', (await state()) === 'running', await state());
  ok('metronome clicks scheduled with the exercise', c.clicks > 2, `click tones ${c.clicks} of ${c.osc} oscillators`);
  await page.tap('[aria-label="Stop playback"]'); await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__osc); await page.waitForTimeout(700);
  ok('stop halts exercise', (await page.evaluate(() => window.__osc)) === after);
  // background: simulate the page being hidden
  await page.goto('http://localhost:8765/#mezmur/esey-nega'); await page.waitForSelector('.score .n');
  await page.tap('[data-action="melody-toggle"]'); await page.waitForTimeout(800);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(500);
  const hidden = await state();
  const playing = await page.locator('[data-action="melody-toggle"]').getAttribute('aria-label');
  ok('hiding the app suspends audio and pauses melody', hidden === 'suspended' && playing === 'Play', `context ${hidden}, button ${playing}`);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  const o1 = await page.evaluate(() => window.__osc);
  await page.tap('[data-action="melody-toggle"]'); await page.waitForTimeout(900);
  ok('tap after returning resumes the same context and plays', (await state()) === 'running' && (await page.evaluate(() => window.__osc)) > o1 && (await page.evaluate(() => window.__ctx.length)) === 1, `contexts created ${await page.evaluate(() => window.__ctx.length)}`);
  // tuning tone test button
  await page.tap('[data-action="test-sound"]'); await page.waitForTimeout(400);
  ok('Test sound button reports running', /running/i.test(await page.locator('#sound-detail, #sound-status').allInnerTexts().then((t) => t.join(' '))));
  // interruption: external suspend (as iOS does on a phone call) then tap resumes
  await page.evaluate(() => window.__ctx.at(-1).suspend()); await page.waitForTimeout(300);
  await page.tap('.tune-string, .string, [data-action="song-string"]'); await page.waitForTimeout(400);
  ok('tap after an external suspend resumes audio', (await state()) === 'running', await state());
  await browser.close();
  require('fs').writeFileSync(__dirname + '/audio-results.json', JSON.stringify(res, null, 1));
  console.log(`${res.filter((r) => r.pass).length}/${res.length} passed`);
})();
