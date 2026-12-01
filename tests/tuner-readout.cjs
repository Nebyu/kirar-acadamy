// Tuner readout states through Chromium's fake microphone: in tune (green lock and a
// ticked string), slightly sharp (gold), wrong note for a chosen string (far advice),
// and silence after stopping. App served at :8765. Usage: node tests/tuner-readout.cjs [screenshot folder]
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const BASE = 'http://localhost:8765/';
const shots = process.argv[2];
const dir = mkdtempSync(path.join(tmpdir(), 'krar-tuner-'));
const tone = (name, hz, cents) => { const file = path.join(dir, name); execFileSync(process.execPath, [path.join(__dirname, 'make-tone.mjs'), file, String(hz), String(cents)]); return file; };
const results = [];
const ok = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const cases = [
  { name: 'in tune', wav: tone('e-in.wav', 329.63, 2) },
  { name: 'slightly sharp', wav: tone('e-sharp.wav', 329.63, 9) },
  { name: 'G heard while tuning string 5', wav: tone('g.wav', 392, 0), string: 4 },
];
(async () => {
  for (const item of cases) {
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${item.wav}`] });
    for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
      const context = await browser.newContext({ ...opts, permissions: ['microphone'] });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
      await page.goto(BASE + '#tuning/tuner'); await page.waitForSelector('#tuner-tool');
      await page.selectOption('#tuning-select', 'tizita-major'); await page.waitForTimeout(150);
      await page.selectOption('#key-select', '0'); await page.waitForTimeout(150);
      if (item.string !== undefined) await tap(`[data-action="tuner-string"][data-id="${item.string}"]`);
      if (item.string === undefined) { const before = await page.evaluate(() => ({ num: document.querySelector('#tuner-num').innerText, label: document.querySelector('#tuner-target').innerText })); ok(`${label}: Auto shows no string until one is heard`, before.num === '?', JSON.stringify(before)); }
      else ok(`${label}: chosen string shows its number and target before any sound`, await page.locator('#tuner-num').innerText() === '5' && await page.locator('#tuner-pitch').innerText() === 'A');
      await tap('[data-action="tuner-toggle"]');
      await page.waitForTimeout(2000);
      const read = () => page.evaluate(() => ({ state: document.querySelector('#tuner-readout').dataset.state, letter: document.querySelector('#tuner-pitch').innerText, num: document.querySelector('#tuner-num').innerText, label: document.querySelector('#tuner-target').innerText, current: [...document.querySelectorAll('.tuner-choice.current')].map((b) => b.dataset.id), cents: document.querySelector('#tuner-cents').innerText, pill: document.querySelector('#tuner-pill').innerText, hint: document.querySelector('#tuner-hint').innerText, tuned: [...document.querySelectorAll('.tuner-choice.tuned')].map((b) => b.dataset.id), needle: document.querySelector('#tuner-needle').getAttribute('transform'), overflow: document.documentElement.scrollWidth - innerWidth }));
      const r = await read();
      const detail = `${r.state} · ${r.label} ${r.num} ${r.letter} · ${r.cents} · ${r.pill} · ${r.hint}`;
      if (item.name === 'in tune') {
        ok(`${label}: in-tune E locks green`, r.state === 'locked' && r.letter === 'E' && /In tune/.test(r.pill), detail);
        ok(`${label}: Auto shows the string it hears as 3 · E and marks that button`, r.num === '3' && /Auto · tuning string/i.test(r.label) && r.current.join() === '2', `${r.num} ${r.letter} · ${r.current}`);
        ok(`${label}: string 3 is ticked after locking`, r.tuned.includes('2'), r.tuned.join(','));
        ok(`${label}: needle sits near the centre`, Math.abs(parseFloat(r.needle.match(/rotate\(([-\d.]+)/)[1])) < 6, r.needle);
        const glow = await page.locator('#tuner-readout').evaluate((el) => getComputedStyle(el).boxShadow);
        ok(`${label}: locked readout glows`, /rgba?\(70, 196, 119/.test(glow), glow);
      } else if (item.name === 'slightly sharp') {
        ok(`${label}: +9 cents shows the gold "loosen a touch" state`, r.state === 'near' && /Loosen a touch/.test(r.pill) && /\+9|\+8|\+10/.test(r.cents), detail);
        ok(`${label}: nothing is ticked while off by 9 cents`, r.tuned.length === 0, r.tuned.join(','));
        ok(`${label}: needle leans right`, parseFloat(r.needle.match(/rotate\(([-\d.]+)/)[1]) > 6, r.needle);
      } else {
        ok(`${label}: wrong note for string 5 names it and says how far`, r.state === 'far' && r.num === '5' && r.letter === 'A' && /Hearing G · 2\.0 semitones low/.test(r.cents) && r.current.join() === '4' && /You are playing G\. String 5 needs A, about 2 semitones higher/.test(r.hint), detail);
      }
      if (item.name === 'in tune') {
        // In F♯ (Tizita Major's book key), choosing string 1 shows "1 F♯" at once.
        await page.selectOption('#key-select', '6'); await page.waitForTimeout(150);
        await tap('[data-action="tuner-string"][data-id="0"]'); await page.waitForTimeout(100);
        const face = await page.evaluate(() => `${document.querySelector('#tuner-num').innerText} ${document.querySelector('#tuner-pitch').innerText}`);
        ok(`${label}: string 1 in Tizita Major (book key) shows 1 F♯`, face === '1 F♯', face);
        await tap('[data-action="tuner-string"][data-id="-1"]');
      }
      ok(`${label}: no horizontal overflow`, r.overflow <= 1, `${r.overflow}px`);
      if (shots) { await page.locator('#tuner-tool').scrollIntoViewIfNeeded(); await page.locator('#tuner-tool').screenshot({ path: `${shots}/${label}-${item.name.replace(/\W+/g, '-')}.png` }); }
      await tap('[data-action="tuner-toggle"]'); await page.waitForTimeout(200);
      ok(`${label}: stopping returns the readout to idle`, await page.locator('#tuner-readout').getAttribute('data-state') === 'idle' && /Start tuner/.test(await page.locator('[data-action="tuner-toggle"]').innerText()));
      ok(`${label}: no page errors`, errors.length === 0, errors.join(' | '));
      await context.close();
    }
    await browser.close();
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} tuner readout checks passed`);
  process.exitCode = passed === results.length ? 0 : 1;
})();
