// Practice tools: practice speed, speed build-up on repeated lines, count-in and the
// home-page streak. Needs the app served at http://localhost:8765 (see tests/README.md).
// Optional first argument: a folder for screenshots.
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shots = process.argv[2];
const CLICKS = [1570, 1070];
// Record the audio-clock start time of every oscillator, split into count-in clicks and notes.
const instrument = () => {
  window.__clickStarts = []; window.__noteStarts = [];
  const C = window.AudioContext;
  const o = C.prototype.createOscillator;
  C.prototype.createOscillator = function () {
    const node = o.call(this); const start = node.start.bind(node);
    node.start = (when = 0, ...rest) => {
      const hz = Math.round(node.frequency.value);
      if ([1570, 1070].includes(hz)) window.__clickStarts.push(when);
      else if (![3360, 2390].includes(hz)) window.__noteStarts.push(when);
      return start(when, ...rest);
    };
    return node;
  };
};
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() - offset); return d.toISOString(); };

(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    const context = await browser.newContext(opts);
    await context.addInitScript(instrument);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    const status = () => page.locator('#player-status').innerText();

    // ---- player: tools collapsed by default, compact height kept ----
    await page.goto(BASE + '#mezmur/selam-leki'); await page.waitForSelector('.score .n');
    const closedHeight = await page.locator('#player').evaluate((el) => el.getBoundingClientRect().height);
    ok(`${label}: practice row hidden by default`, await page.locator('#practice-row').isHidden());
    await tap('[data-action="practice-tools"]');
    ok(`${label}: Practice tools opens the row`, await page.locator('#practice-row').isVisible() && await page.getAttribute('[data-action="practice-tools"]', 'aria-expanded') === 'true');
    const openHeight = await page.locator('#player').evaluate((el) => el.getBoundingClientRect().height);
    ok(`${label}: open practice row stays compact`, openHeight - closedHeight <= (label === 'mobile' ? 95 : 60), `player ${Math.round(closedHeight)}px → ${Math.round(openHeight)}px`);
    const toggle = await page.locator('.tools-toggle').boundingBox();
    ok(`${label}: toggle on screen with a usable tap size`, toggle && toggle.x + toggle.width <= opts.viewport.width && toggle.width >= 36 && toggle.height >= 36, JSON.stringify(toggle));

    // ---- count-in + speed ----
    await page.evaluate(() => { const b = document.querySelector('#bpm'); b.value = 180; b.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.selectOption('#melody-speed', '0.5');
    await page.selectOption('#melody-countin', '4');
    const speedText = await page.locator('#speed-out').innerText();
    ok(`${label}: effective tempo shown`, /50% = 90/.test(speedText), speedText);
    ok(`${label}: toggle marked active when tools are in use`, await page.locator('.tools-toggle.active').count() === 1);
    if (shots) await page.screenshot({ path: `${shots}/${label}-practice-tools.png` });
    await page.evaluate(() => { window.__clickStarts.length = 0; window.__noteStarts.length = 0; });
    await tap('[data-action="melody-toggle"]');
    await page.waitForTimeout(250);
    const countStatus = await status();
    ok(`${label}: status counts in`, /Count-in/.test(countStatus), countStatus);
    ok(`${label}: no note lit during count-in`, await page.locator('.n.sounding').count() === 0);
    await page.waitForTimeout(3300); // 4 clicks at 90 BPM = 2.67 s
    // a krar note uses several oscillators (partials) that share one start time
    const timing = await page.evaluate(() => ({ clicks: [...window.__clickStarts], notes: [...new Set(window.__noteStarts)] }));
    const pulse = 60 / 90;
    const gap = timing.notes[0] - timing.clicks[0];
    ok(`${label}: four count-in clicks`, timing.clicks.length === 4, `${timing.clicks.length} clicks`);
    ok(`${label}: first note lands one bar after the first click`, Math.abs(gap - 4 * pulse) < 0.01, `gap ${gap?.toFixed(3)} s, expected ${(4 * pulse).toFixed(3)} s`);
    const noteGap = timing.notes[1] - timing.notes[0];
    ok(`${label}: notes play at half speed`, Math.abs(noteGap - pulse) < 0.01 || Math.abs(noteGap - 2 * pulse) < 0.01, `note spacing ${noteGap?.toFixed(3)} s, pulse ${pulse.toFixed(3)} s`);
    ok(`${label}: melody lit after count-in`, await page.locator('.n.sounding').count() === 1);
    ok(`${label}: status shows practice tempo`, /90 BPM \(50% speed\)/.test(await status()), await status());
    await tap('[data-action="melody-toggle"]');

    // ---- slow line loop with build-up ----
    await page.selectOption('#melody-countin', '0');
    await page.selectOption('#melody-speed', '0.75');
    await page.check('#melody-ramp');
    // pick the shortest printed line so several passes fit in the test
    const line = await page.evaluate(() => [...document.querySelectorAll('.score-line')].map((el) => ({ i: Number(el.dataset.line), n: el.querySelectorAll('.n').length })).filter((x) => x.n >= 3).sort((a, b) => a.n - b.n)[0]);
    await tap(`.score-line[data-line="${line.i}"] [data-action="loop-line"]`);
    await page.waitForTimeout(200);
    ok(`${label}: line repeat names the slow speed`, new RegExp(`135 BPM \\(75% speed\\) · repeating line ${line.i + 1}`).test(await status()), await status());
    const passSeconds = (line.n + 2) * 60 / 135; // generous: underlined holds + breath
    await page.waitForTimeout(Math.min(9000, passSeconds * 2.2 * 1000));
    const ramped = await page.locator('#speed-out').innerText();
    const live = Number((ramped.match(/(\d+)% =/) || [])[1]);
    ok(`${label}: speed builds up on each repeat`, live >= 80 && live <= 100, `${ramped} after ~2 passes of a ${line.n}-note line`);
    const lit = await page.locator('.n.sounding').getAttribute('data-n').catch(() => null);
    ok(`${label}: still repeating the chosen line`, lit === null || lit.startsWith(`${line.i}-`), lit);
    await tap('[data-action="melody-restart"]'); await page.waitForTimeout(150);
    ok(`${label}: restart returns to the chosen speed`, /75% = 135/.test(await page.locator('#speed-out').innerText()), await page.locator('#speed-out').innerText());
    await tap('[data-action="melody-toggle"]');

    // ---- persistence ----
    await page.reload(); await page.waitForSelector('#bpm');
    const saved = { speed: await page.inputValue('#melody-speed'), count: await page.inputValue('#melody-countin'), ramp: await page.isChecked('#melody-ramp'), open: await page.locator('#practice-row').isVisible() };
    ok(`${label}: practice settings remembered`, saved.speed === '0.75' && saved.count === '0' && saved.ramp && saved.open, JSON.stringify(saved));
    await page.goto(BASE + '#mezmur/esey-nega'); await page.waitForSelector('#melody-speed');
    ok(`${label}: speed is per song, other tools shared`, await page.inputValue('#melody-speed') === '1' && await page.isChecked('#melody-ramp'));
    ok(`${label}: no horizontal overflow on song page`, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1);

    // ---- streak on home ----
    const home = async (history, entries = []) => {
      await page.evaluate(([h, e]) => { localStorage.setItem('krar-academy:v3:mezmur-history', JSON.stringify(h)); localStorage.setItem('krar-academy:v3:entries', JSON.stringify(e)); }, [history, entries]);
      await page.goto(BASE + '#home'); await page.reload(); await page.waitForSelector('.streak-week');
      return { count: await page.locator('.home-stats > div').nth(1).locator('strong').innerText(), note: await page.locator('.streak-note').innerText(), on: await page.locator('.streak-day.on').count() };
    };
    let s = await home([]);
    ok(`${label}: streak empty state`, s.count === '0' && /start a streak/.test(s.note) && s.on === 0, JSON.stringify(s));
    s = await home([{ id: 'selam-leki', at: day(1), seconds: 300 }, { id: 'selam-leki', at: day(2), seconds: 90 }]);
    ok(`${label}: mezmur practice counts toward the streak`, s.count === '2' && /keep your 2-day streak/.test(s.note) && s.on === 2, JSON.stringify(s));
    s = await home([{ id: 'selam-leki', at: day(0), seconds: 40 }, { id: 'esey-nega', at: day(0), seconds: 30 }, { id: 'selam-leki', at: day(1), seconds: 300 }]);
    ok(`${label}: a minute across songs today extends it`, s.count === '2' && /Practiced today/.test(s.note), JSON.stringify(s));
    s = await home([{ id: 'selam-leki', at: day(0), seconds: 20 }]);
    ok(`${label}: a few seconds of playing does not count`, s.count === '0', JSON.stringify(s));
    const today = new Date(); const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    s = await home([{ id: 'selam-leki', at: day(1), seconds: 120 }], [{ kind: 'log', item: 'x', day: key, minutes: 15, note: '' }]);
    ok(`${label}: logged practice and mezmur days combine`, s.count === '2' && /Practiced today/.test(s.note), JSON.stringify(s));
    if (shots) { await page.locator('.progress-card').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-home-streak.png` }); }
    await page.goto(BASE + '#progress'); await page.waitForSelector('.stat-card');
    ok(`${label}: progress page uses the same streak`, /2\s*Day streak/.test(await page.locator('.stats-grid').innerText()));
    ok(`${label}: no horizontal overflow on home`, await page.evaluate(async () => { location.hash = '#home'; await new Promise((r) => setTimeout(r, 300)); return document.documentElement.scrollWidth - innerWidth; }) <= 1);
    ok(`${label}: no console/page errors`, errors.filter((e) => !/api\/progress|Failed to load resource/.test(e)).length === 0, errors.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exitCode = failed.length ? 1 : 0;
})();
