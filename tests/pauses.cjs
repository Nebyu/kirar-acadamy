// Pauses between phrases: pause length control (½, 1, 2, 4 beats, Off, Wait for me),
// timing at 160 BPM, editable per-song pause marks, "wait for me" with Continue and
// Space, and the optional microphone check that continues when the next note is heard.
// Needs the app served at http://localhost:8765 (see tests/README.md).
// Optional first argument: a folder for screenshots.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BASE = 'http://localhost:8765/';
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shots = process.argv[2];
// Audio-clock start times (and fundamental) of every synth note, and count-in clicks.
const instrument = () => {
  window.__clickStarts = []; window.__noteStarts = [];
  const C = window.AudioContext;
  const o = C.prototype.createOscillator;
  C.prototype.createOscillator = function () {
    const node = o.call(this); const start = node.start.bind(node);
    node.start = (when = 0, ...rest) => {
      const hz = Math.round(node.frequency.value);
      if ([1570, 1070].includes(hz)) window.__clickStarts.push(when);
      // one entry per note: the krar voice starts five partials at once, fundamental first
      else if (![3360, 2390].includes(hz) && this === window.__ctx?.() && window.__noteStarts.at(-1)?.when !== when) window.__noteStarts.push({ when, hz });
      return start(when, ...rest);
    };
    return node;
  };
};
// selam-leki line 1 is "332151 1_ 412332 234 4_" (17 notes, 18 pulses with the held 4_).
const SONG = 'selam-leki';
const LINE1_PULSES = 18;

// A WAV that plucks G4 (the first note of line 2 of selam-leki at the book key) every
// 1.5 s with silence between, for Chromium's fake microphone.
function pluckWav(file, hz) {
  const rate = 44100; const seconds = 6; const n = rate * seconds;
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) {
    const t = (i / rate) % 1.5;
    const v = t < 0.9 ? Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * 2.5) * 0.6 : 0;
    data.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, data);
}

(async () => {
  const wav = path.join(os.tmpdir(), 'krar-pluck-g4.wav');
  pluckWav(wav, 392);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'] });
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    const context = await browser.newContext({ ...opts, permissions: ['microphone'] });
    await context.addInitScript(instrument);
    await context.addInitScript(() => {
      // Remember the app's sound context so the tuner's own context is not counted.
      const C = window.AudioContext; let first;
      window.AudioContext = class extends C { constructor(...args) { super(...args); first ||= this; } };
      window.__ctx = () => first;
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // The optional progress API is absent on a static server; its 404 is expected.
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/')) errors.push(`${r.status()} ${r.url()}`); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    const status = () => page.locator('#player-status').innerText();
    const setBpm = (bpm) => page.evaluate((value) => { const b = document.querySelector('#bpm'); b.value = value; b.dispatchEvent(new Event('input', { bubbles: true })); }, bpm);
    const notes = () => page.evaluate(() => window.__noteStarts.map((note) => note.when));
    const clear = () => page.evaluate(() => { window.__clickStarts.length = 0; window.__noteStarts.length = 0; });
    const now = () => page.evaluate(() => window.__ctx().currentTime);

    await page.goto(BASE + `#mezmur/${SONG}`); await page.waitForSelector('.score .n');

    // ---- control and default marks ----
    const select = page.locator('#melody-pause');
    ok(`${label}: pause control visible without opening practice tools`, await select.isVisible());
    ok(`${label}: default pause is ½ beat (the original line-end breath)`, await select.inputValue() === '0.5');
    ok(`${label}: choices are Off, ½, 1, 2, 4 beats and Wait for me`, (await select.locator('option').allInnerTexts()).join('|') === 'Off|½ beat|1 beat|2 beats|4 beats|Wait for me');
    ok(`${label}: one pause mark at each of the 5 line ends`, await page.locator('.pause-mark').count() === 5);
    const box = await select.boundingBox();
    ok(`${label}: control fits on screen`, box && box.x >= 0 && box.x + box.width <= opts.viewport.width + 1, JSON.stringify(box));

    // ---- timing at 160 BPM: line-end gap = held note + pause ----
    await setBpm(160);
    const pulse = 60 / 160;
    for (const [value, beats] of [['0', 0], ['0.5', 0.5], ['2', 2]]) {
      await page.selectOption('#melody-pause', value);
      await clear();
      await tap('[data-action="melody-toggle"]');
      await page.waitForFunction((count) => window.__noteStarts.length > count, LINE1_PULSES + 2, { timeout: 15000 });
      await tap('[data-action="melody-toggle"]');
      const starts = await notes();
      const steps = starts.slice(1, 17).map((time, index) => time - starts[index]);
      const regular = steps.filter((step, index) => index !== 6).every((step) => Math.abs(step - pulse) < 0.005);
      const gap = starts[17] - starts[16];
      ok(`${label}: ${value === '0' ? 'Off' : value + ' beat'} at 160 BPM — notes on the pulse, line-end gap ${(gap / pulse).toFixed(2)} beats`, regular && Math.abs(gap - (2 + beats) * pulse) < 0.005, `expected ${2 + beats}`);
      await tap('[data-action="melody-restart"]'); await tap('[data-action="melody-toggle"]');
    }
    await page.evaluate(() => document.querySelector('[data-action="melody-restart"]').click());
    await page.evaluate(() => { if (document.querySelector('[data-action="melody-toggle"]').getAttribute('aria-label') === 'Pause') document.querySelector('[data-action="melody-toggle"]').click(); });

    // ---- works with speed and count-in: pause scales with the practice tempo ----
    await page.selectOption('#melody-pause', '1');
    await tap('[data-action="practice-tools"]');
    await page.selectOption('#melody-speed', '0.5');
    await page.selectOption('#melody-countin', '2');
    await clear();
    await tap('[data-action="melody-toggle"]');
    await page.waitForFunction(() => window.__noteStarts.length > 19, null, { timeout: 20000 });
    await tap('[data-action="melody-toggle"]');
    {
      const starts = await notes(); const clicks = await page.evaluate(() => window.__clickStarts);
      const slow = 60 / 80;
      ok(`${label}: with 50% speed and count-in, the 1-beat pause is a beat at 80 BPM`, clicks.length === 2 && Math.abs(starts[0] - clicks[1] - slow) < 0.005 && Math.abs(starts[17] - starts[16] - 3 * slow) < 0.005, `gap ${(starts[17] - starts[16]).toFixed(3)} s`);
    }
    await page.selectOption('#melody-speed', '1');
    await page.selectOption('#melody-countin', '0');
    await tap('[data-action="melody-restart"]'); await tap('[data-action="melody-toggle"]');

    // ---- line loop: the pause comes before each repeat of the line ----
    await page.selectOption('#melody-pause', '2');
    await page.evaluate(() => { if (document.querySelector('[data-action="melody-toggle"]').getAttribute('aria-label') === 'Pause') document.querySelector('[data-action="melody-toggle"]').click(); });
    await clear();
    await tap('.score-line[data-line="0"] .line-loop');
    await page.waitForFunction(() => window.__noteStarts.length > 19, null, { timeout: 20000 });
    await tap('.score-line[data-line="0"] .line-loop');
    await page.evaluate(() => { if (document.querySelector('[data-action="melody-toggle"]').getAttribute('aria-label') === 'Pause') document.querySelector('[data-action="melody-toggle"]').click(); });
    {
      const starts = await notes();
      const gap = starts[17] - starts[16];
      ok(`${label}: line loop at 160 BPM rests 2 beats (+ the loop's 1-beat gap) before repeating`, Math.abs(gap - (2 + 2 + 1) * pulse) < 0.005, `${(gap / pulse).toFixed(2)} beats`);
    }

    // ---- edit pauses: add one inside the long last line, persists ----
    await tap('[data-action="edit-pauses"]');
    ok(`${label}: edit mode shows a gap button after every number group`, await page.locator('.pause-gap').count() === 28 && await page.locator('.pause-gap.on').count() === 5);
    ok(`${label}: long line without a pause is flagged`, /Line 5 \(33 notes\)/.test(await page.locator('.pause-flag').innerText()));
    await tap('.pause-gap[data-id="0-1"]');
    await tap('.pause-gap[data-id="0-4"]');
    ok(`${label}: tapping gaps adds and removes pauses`, await page.locator('.pause-gap[data-id="0-1"].on').count() === 1 && await page.locator('.pause-gap[data-id="0-4"].on').count() === 0);
    const gapBox = await page.locator('.pause-gap').first().boundingBox();
    ok(`${label}: gap buttons are tappable (≥26×30)`, gapBox.width >= 26 && gapBox.height >= 30, JSON.stringify(gapBox));
    if (shots) await page.screenshot({ path: `${shots}/${label}-edit-pauses.png` });
    await tap('.pause-tools [data-action="edit-pauses"]');
    await page.reload(); await page.waitForSelector('.score .n');
    ok(`${label}: edited pauses persist after reload`, await page.locator('.pause-mark[data-pause="0-1"]').count() === 1 && await page.locator('.pause-mark[data-pause="0-4"]').count() === 0);
    const plan = await page.evaluate(async (id) => { const p = await import('/pauses.mjs'); const m = await import('/mezmur.mjs'); return p.pausePlan(m.findEntry(id)); }, SONG);
    ok(`${label}: shared pause plan lists positions, length and source`, plan.length === 2 && plan.points[0].line === 0 && plan.points[0].token === 1 && plan.points[0].source === 'learner' && plan.points.every((point) => point.beats === 2), JSON.stringify(plan.points.slice(0, 2)));
    await setBpm(160);
    await clear();
    await tap('[data-action="melody-toggle"]');
    await page.waitForFunction(() => window.__noteStarts.length > 9, null, { timeout: 15000 });
    await tap('[data-action="melody-toggle"]');
    {
      const starts = await notes();
      ok(`${label}: the added pause plays (after group 2 of line 1)`, Math.abs(starts[7] - starts[6] - (2 + 2) * pulse) < 0.005, `${((starts[7] - starts[6]) / pulse).toFixed(2)} beats`);
    }
    await tap('[data-action="edit-pauses"]');
    await tap('[data-action="reset-pauses"]');
    ok(`${label}: reset returns to the line ends`, await page.locator('.pause-gap.on').count() === 5);
    await tap('.pause-tools [data-action="edit-pauses"]');
    await tap('[data-action="melody-restart"]'); await tap('[data-action="melody-toggle"]');

    // ---- wait for me: holds, Continue resumes with one click on the beat ----
    await page.selectOption('#melody-pause', 'wait');
    ok(`${label}: Hear me (mic) appears only with Wait for me`, await page.locator('.listen-label').isVisible());
    await clear();
    await tap('[data-action="melody-toggle"]');
    await page.waitForSelector('#wait-bar:not([hidden])', { timeout: 15000 });
    const held = (await notes()).length;
    await page.waitForTimeout(1500);
    ok(`${label}: playback waits at the first line end (17 notes, then nothing)`, held === 17 && (await notes()).length === 17 && /Waiting for you/.test(await status()), `${held} notes`);
    ok(`${label}: next note is marked while waiting`, await page.locator('.n.next-up[data-n="1-0-0"]').count() === 1 && /next: string 2/.test(await page.locator('#wait-next').innerText()));
    if (shots) await page.screenshot({ path: `${shots}/${label}-wait-for-me.png` });
    const contBox = await page.locator('.continue-button').boundingBox();
    ok(`${label}: Continue button is large and on screen`, contBox.height >= 44 && contBox.y >= 0 && contBox.y + contBox.height <= opts.viewport.height, JSON.stringify(contBox));
    await page.evaluate(() => { window.__clickStarts.length = 0; });
    const tapped = await now();
    await tap('.continue-button');
    await page.waitForFunction(() => window.__noteStarts.length > 18, null, { timeout: 5000 });
    {
      const starts = await notes(); const clicks = await page.evaluate(() => window.__clickStarts);
      ok(`${label}: Continue gives one click, then the next note one beat later`, clicks.length === 1 && clicks[0] - tapped < 0.25 && Math.abs(starts[17] - clicks[0] - pulse) < 0.005 && await page.locator('#wait-bar').isHidden(), `click +${(clicks[0] - tapped).toFixed(2)} s`);
    }
    await page.waitForSelector('#wait-bar:not([hidden])', { timeout: 15000 });
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.__noteStarts.length > 37, null, { timeout: 5000 });
    ok(`${label}: Space continues from a wait`, await page.locator('#wait-bar').isHidden());
    await tap('[data-action="melody-toggle"]');
    ok(`${label}: pause button still pauses while playing`, /Paused/.test(await status()));

    // ---- wait for me + mic: continues when the next note (G4) is heard ----
    await tap('[data-action="melody-restart"]');
    await tap('[data-action="melody-toggle"]');
    await page.check('#melody-listen');
    await clear();
    await tap('[data-action="melody-toggle"]');
    await page.waitForSelector('#wait-bar:not([hidden])', { timeout: 15000 });
    const waitedAt = Date.now();
    let resumed = false;
    try { await page.waitForSelector('#wait-bar[hidden]', { state: 'attached', timeout: 6000 }); resumed = true; } catch {}
    if (resumed) await page.waitForFunction(() => window.__noteStarts.length > 18, null, { timeout: 3000 }).catch(() => {});
    const after = await page.evaluate(() => window.__noteStarts.slice(17, 19).map((note) => note.hz));
    ok(`${label}: mic hears the next note and playback goes on from the note after it`, resumed && after[0] && Math.round(after[0]) !== 392, `${resumed ? `after ${((Date.now() - waitedAt) / 1000).toFixed(1)} s` : 'did not resume'}, next sounded ${after.map(Math.round).join(', ')} Hz`);
    await tap('[data-action="melody-toggle"]');
    const micOff = await page.evaluate(async () => (await import('/tuner.mjs')).tunerActive());
    ok(`${label}: microphone stops when playback is paused`, !micOff);
    await page.uncheck('#melody-listen');
    await page.selectOption('#melody-pause', '0.5');

    if (shots) {
      await page.selectOption('#melody-pause', '2');
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${shots}/${label}-pause-control.png` });
      await page.selectOption('#melody-pause', '0.5');
    }
    ok(`${label}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((result) => !result.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
