// Pauses, play-along check and words under notation, used together on one song page,
// plus a smoke pass over the other pages. App served at http://localhost:8765.
// The microphone is a MediaStream from the app's own audio context fed with
// synthesized plucks (no real krar audio).
// Usage: node tests/combined.cjs [screenshot folder]
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
const shots = process.argv[2];
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };

const fakeMic = () => {
  const pluck = (ctx, midi) => {
    const rate = ctx.sampleRate; const f = 440 * 2 ** ((midi - 69) / 12);
    const buffer = ctx.createBuffer(1, Math.round(rate * 1.2), rate); const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      const t = i / rate; let v = 0;
      [[1, 1, 0.9], [2, 0.7, 0.6], [3, 0.45, 0.4], [4, 0.3, 0.3]].forEach(([h, a, d]) => { v += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * h * t); });
      if (i < rate * 0.006) v += (Math.random() - 0.5) * 1.5 * (1 - i / (rate * 0.006));
      data[i] = 0.3 * v * Math.min(1, i / (rate * 0.002), (data.length - i) / (rate * 0.05));
    }
    return buffer;
  };
  navigator.mediaDevices.getUserMedia = async () => {
    const { audioContext } = await import('/sound.mjs');
    const ctx = audioContext();
    const dest = ctx.createMediaStreamDestination();
    window.__mic = { ctx, dest };
    return dest.stream;
  };
  document.addEventListener('krar-playalong', (event) => {
    const { kind, zero, clicks, notes } = event.detail;
    window.__last = event.detail;
    if (!window.__mic || window.__silent) return;
    const play = (time, midi) => { const { ctx, dest } = window.__mic; const source = ctx.createBufferSource(); source.buffer = pluck(ctx, midi); source.connect(dest); source.start(time); };
    if (kind === 'calibrate') { clicks.forEach((click) => play(click + 0.004, 60)); return; }
    if (kind === 'wait') { let time = zero + 0.6; notes.forEach((note) => { play(time, note.midi); time += 0.7; }); return; }
    notes.forEach((note) => play(zero + note.time, note.midi));
  });
};

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const context = await browser.newContext({ ...opts, permissions: ['microphone'] });
    await context.addInitScript(fakeMic);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const shot = async (name, sel) => { if (!shots) return; if (sel) { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -160)); } await page.screenshot({ path: `${shots}/${label}-${name}.png` }); };
    const evalStatus = () => page.locator('#eval-status').innerText();

    // ---- one notated song: words under lines + pauses ----
    await page.goto(BASE + '#mezmur/mz-13'); await page.waitForSelector('#study-area .score .n');
    ok(`${label}: words under lines on a notated song`, await page.locator('.sung-rows').count() === 8);
    ok(`${label}: pause marks shown in the stacked view`, await page.locator('.sing-panel .pause-mark').count() >= 8, `${await page.locator('.pause-mark').count()} marks`);
    ok(`${label}: Edit pauses button under the stacked score`, await page.locator('#score-panel [data-action="edit-pauses"]').isVisible());
    await page.selectOption('#melody-pause', '2');
    ok(`${label}: pause length keeps words under lines`, await page.locator('.sung-rows').count() === 8 && await page.locator('.pause-mark.off').count() === 0);
    await tap('[data-action="edit-pauses"]');
    const gaps = await page.locator('.pause-gap').count();
    ok(`${label}: editing pauses shows gaps and keeps words`, gaps > 8 && await page.locator('.sung-rows').count() === 8, `${gaps} gaps`);
    const gap = page.locator('.score-line[data-line="4"] .pause-gap:not(.on)').first();
    const gapId = await gap.getAttribute('data-id');
    await gap.click();
    ok(`${label}: added a pause inside verse line 1`, await page.locator(`.pause-gap.on[data-id="${gapId}"]`).count() === 1, gapId);
    await shot('edit-pauses-stacked', '.score-line[data-line="4"]');
    await tap('#score-panel .pause-tools [data-action="edit-pauses"]');
    ok(`${label}: new pause mark sits in the stacked score`, await page.locator(`.pause-mark[data-pause="${gapId}"]`).count() === 1);

    // verse picker + layout switch keep pauses and tools
    await tap('.sing-verses .chip >> nth=1');
    ok(`${label}: verse 2 picked with pauses on`, (await page.locator('.sing-verses .chip.active').innerText()) === 'Verse 2' && await page.locator(`.pause-mark[data-pause="${gapId}"]`).count() === 1);
    await tap('[data-action="lyric-layout"][data-id="split"]');
    ok(`${label}: side by side keeps pause marks and Edit pauses`, await page.locator('.study-grid').count() === 1 && await page.locator(`.pause-mark[data-pause="${gapId}"]`).count() === 1 && await page.locator('#score-panel [data-action="edit-pauses"]').isVisible());
    await tap('[data-action="lyric-layout"][data-id="stacked"]');
    ok(`${label}: back to words under lines`, await page.locator('.sung-rows').count() === 8);

    // ---- play-along: pauses are rests in the expected notes ----
    await tap('[data-action="eval-open"]');
    ok(`${label}: Score my playing opens above stacked score`, await page.locator('#playalong').isVisible() && await page.locator('.sung-rows').count() === 8);
    await page.selectOption('#eval-part', 'line-4');
    await tap('[data-action="eval-start"]');
    await page.waitForFunction(() => window.__last?.kind === 'timed' || window.__last?.notes, null, { timeout: 15000 }).catch(() => {});
    const plan = await page.evaluate(async () => {
      const notes = window.__last?.notes || [];
      const gaps = notes.slice(1).map((n, i) => +(n.time - notes[i].time).toFixed(3));
      return { count: notes.length, gaps };
    });
    const longGap = Math.max(...plan.gaps); const shortGap = Math.min(...plan.gaps);
    ok(`${label}: the added mid-line pause is a 2-beat rest in grading`, plan.count > 4 && longGap >= 3 * shortGap * 0.97, JSON.stringify(plan.gaps));
    await page.waitForFunction(() => /Passed|Done|could not judge|Not passed|Try/.test(document.getElementById('eval-status')?.textContent || ''), null, { timeout: 45000 }).catch(() => {});
    const done = await evalStatus();
    ok(`${label}: line with a pause played cleanly passes`, /Passed/.test(done), done);
    ok(`${label}: notes marked on the stacked score`, await page.locator('.score-line[data-line="4"] .n.right').count() >= 5 && await page.locator('.sung-rows').count() === 8, `${await page.locator('.score-line[data-line="4"] .n.right').count()} right`);
    await shot('playalong-stacked-pass', '.score-line[data-line="4"]');
    await tap('[data-action="eval-open"]');

    // ---- Wait for me with words under lines ----
    await page.selectOption('#melody-pause', 'wait');
    await page.evaluate(() => { const r = document.getElementById('bpm'); r.value = 180; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await tap('[data-action="melody-toggle"]');
    await page.waitForSelector('#wait-bar:not([hidden])', { timeout: 20000 }).catch(() => {});
    ok(`${label}: Wait for me stops at a pause in the stacked view`, await page.locator('#wait-bar').isVisible() && await page.locator('.n.next-up').count() === 1);
    await shot('wait-stacked', '.n.next-up');
    await tap('[data-action="melody-continue"]');
    await page.waitForTimeout(400);
    ok(`${label}: Continue resumes and lights the sung row`, await page.locator('#wait-bar').isHidden() && await page.locator('.sung.now').count() >= 1);
    await tap('[data-action="melody-toggle"]');
    await page.waitForTimeout(300);
    ok(`${label}: stopping clears highlights`, await page.locator('.sung.now').count() === 0 && await page.locator('.n.next-up').count() === 0);
    await page.selectOption('#melody-pause', '1');

    // ---- loop moves verses with pauses on (desktop; ~40 s) ----
    if (label === 'desktop') {
      await page.goto(BASE + '#mezmur/mz-08'); await page.waitForSelector('#study-area');
      await page.selectOption('#melody-pause', '0');
      await page.evaluate(() => { const r = document.getElementById('bpm'); r.value = 180; r.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.check('#melody-loop');
      await tap('[data-action="melody-toggle"]');
      await page.waitForFunction(() => document.querySelector('.sing-verses .chip.active')?.textContent === 'Verse 2', null, { timeout: 60000 }).catch(() => {});
      ok(`${label}: Loop moves to verse 2`, (await page.locator('.sing-verses .chip.active').innerText()) === 'Verse 2');
      await tap('[data-action="melody-toggle"]');
      await page.uncheck('#melody-loop');
      await page.selectOption('#melody-pause', '1');
    }

    // ---- the rest of the app ----
    await page.goto(BASE + '#mezmur/ts-0036'); await page.waitForSelector('main h1, main h2');
    ok(`${label}: lyrics-only song opens with words and no player`, await page.locator('.play-button').count() === 0 && (await page.locator('main').innerText()).length > 100);
    await page.goto(BASE); await page.waitForSelector('main h1');
    ok(`${label}: home page`, /Kirar Academy/.test(await page.locator('main h1').innerText()));
    await page.goto(BASE + '#tuning'); await page.waitForSelector('.string');
    ok(`${label}: tuner page`, await page.locator('.string').count() >= 6);
    await page.goto(BASE + '#lessons/first-strings'); await page.waitForSelector('#playalong');
    ok(`${label}: lesson with How did I play?`, await page.locator('#playalong h2').innerText() === 'How did I play?');
    await page.goto(BASE + '#mezmur/mz-16'); await page.waitForSelector('#study-area');
    ok(`${label}: another song still renders`, await page.locator('.sung-rows').count() > 0);

    ok(`${label}: no horizontal overflow`, await overflow() <= 0, `${await overflow()} px`);
    const real = errors.filter((e) => !/api\/progress|Failed to load resource/.test(e));
    ok(`${label}: no console/page errors`, real.length === 0, real.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
