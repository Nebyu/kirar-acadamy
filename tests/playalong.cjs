// Play-along check in the browser: lesson and mezmur pages, delay measurement, timed and
// wait modes, feedback, history and the tempo advice. App served at http://localhost:8765.
// The microphone is replaced by a MediaStream from the app's own audio context, into
// which the test plays synthesized krar-like plucks at chosen times (no real krar audio).
// Usage: node tests/playalong.cjs [screenshot folder]
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
const shots = process.argv[2];
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };

// In the page: a fake microphone fed from the app's audio context, and a player that
// answers each play-along start with plucks according to window.__scenario.
const fakeMic = () => {
  window.__scenario = { kind: 'perfect' };
  const pluck = (ctx, midi, amp = 0.3) => {
    const rate = ctx.sampleRate; const f = 440 * 2 ** ((midi - 69) / 12);
    const buffer = ctx.createBuffer(1, Math.round(rate * 1.4), rate); const data = buffer.getChannelData(0);
    let seed = 5;
    for (let i = 0; i < data.length; i += 1) {
      const t = i / rate; let v = 0;
      [[1, 1, 0.9], [2, 0.7, 0.6], [3, 0.45, 0.4], [4, 0.3, 0.3], [5, 0.2, 0.2]].forEach(([h, a, d]) => { v += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * h * t); });
      v += 0.075 * Math.exp(-t / 0.5) * Math.sign(Math.sin(2 * Math.PI * f * t));
      if (i < rate * 0.006) { seed = (seed * 16807) % 2147483647; v += (seed / 2147483647 - 0.5) * 1.5 * (1 - i / (rate * 0.006)); }
      data[i] = amp * v * Math.min(1, i / (rate * 0.002), (data.length - i) / (rate * 0.05));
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
  const play = (time, midi, amp) => { const { ctx, dest } = window.__mic; const source = ctx.createBufferSource(); source.buffer = pluck(ctx, midi, amp); source.connect(dest); source.start(time); };
  document.addEventListener('krar-playalong', (event) => {
    const { kind, zero, clicks, notes } = event.detail;
    const scenario = window.__scenario;
    window.__last = event.detail;
    if (!window.__mic || scenario.kind === 'silent') return;
    if (kind === 'calibrate') { clicks.forEach((click) => play(click + 0.004, 60)); return; }
    if (kind === 'wait') {
      // one wrong string first, then each note 0.7 s apart
      let time = zero + 0.6;
      notes.forEach((note, index) => { if (index === 2) { play(time, note.midi + 2); time += 0.7; } play(time, note.midi); time += 0.7; });
      return;
    }
    notes.forEach((note, index) => {
      let midi = note.midi; let time = zero + note.time;
      if (scenario.wrong?.includes(index)) midi = scenario.wrongMidi;
      if (scenario.late && index >= scenario.late[0] && index < scenario.late[1]) time += scenario.late[2];
      play(time, midi);
    });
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
    page.on('console', (m) => { if (m.type() === 'error' && !/api\/progress/.test(m.location().url)) errors.push(m.text()); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    const status = () => page.locator('#eval-status').innerText();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const scenario = (value) => page.evaluate((v) => { window.__scenario = v; }, value);
    const waitDone = async (re, timeout = 25000) => { try { await page.waitForFunction((source) => new RegExp(source).test(document.getElementById('eval-status')?.textContent || ''), re.source, { timeout }); } catch { console.log(`  (timed out; status: ${await status()}; errors: ${errors.join(' | ')})`); } return status(); };

    // ---- lesson panel ----
    await page.goto(BASE + '#lessons/first-strings'); await page.waitForSelector('#playalong');
    ok(`${label}: play-along panel on the lesson`, await page.locator('#playalong h2').innerText() === 'How did I play?');
    ok(`${label}: strip shows the 12 notes in 2 groups`, await page.locator('#eval-strip .eval-note').count() === 12 && await page.locator('#eval-strip .eval-group').count() === 2);
    ok(`${label}: no history yet, start advice shown`, /Play along at 60 BPM\. Pass 3 of 5/.test(await page.locator('.eval-advice').innerText()), await page.locator('.eval-advice').innerText());
    await page.fill('#tempo', '75'); await page.dispatchEvent('#tempo', 'change');
    ok(`${label}: advice follows the tempo field`, /75 BPM/.test(await page.locator('.eval-advice').innerText()));
    if (shots) { await page.locator('#playalong').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-panel.png` }); }

    // ---- measure delay ----
    await tap('[data-action="eval-calibrate"]');
    const cal = await waitDone(/Sound delay measured|Delay not measured/);
    const delayMs = Number((cal.match(/(\d+) ms/) || [])[1]);
    ok(`${label}: delay measured from plucks on the clicks`, /Sound delay measured/.test(cal) && delayMs >= 0 && delayMs < 120, cal);
    ok(`${label}: delay shown in the panel`, new RegExp(`${delayMs} ms`).test(await page.locator('.eval-delay').innerText()));

    // ---- perfect take ----
    await scenario({ kind: 'perfect' });
    await tap('[data-action="eval-start"]');
    await page.waitForFunction(() => /Count-in/.test(document.getElementById('eval-status')?.textContent || ''), null, { timeout: 8000 });
    ok(`${label}: count-in shown`, /Count-in \d of 4/.test(await status()), await status());
    ok(`${label}: start button becomes Stop, settings locked`, /Stop/.test(await page.locator('[data-action="eval-start"]').innerText()) && await page.locator('#eval-guide').isDisabled());
    await page.waitForFunction(() => document.querySelector('#eval-strip .eval-now'), null, { timeout: 8000 });
    ok(`${label}: cursor moves on the strip`, await page.locator('#eval-strip .eval-now').count() === 1, await status());
    await page.waitForTimeout(1600);
    if (shots) { await page.locator('#playalong').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-live.png` }); }
    ok(`${label}: notes turn green while playing`, await page.locator('#eval-strip .eval-note.right').count() >= 2, `${await page.locator('#eval-strip .eval-note.right').count()} green`);
    let done = await waitDone(/Passed|Done|could not judge/);
    ok(`${label}: perfect take passes`, /Passed at 75 BPM/.test(done), done);
    const scores = await page.locator('.eval-score b').allInnerTexts();
    ok(`${label}: accuracy, timing, fluency shown`, scores.length === 3 && scores[0] === '100%', scores.join(' '));
    ok(`${label}: clean take message`, /Clean take/.test(await page.locator('.eval-card').innerText()));
    ok(`${label}: all 12 notes marked right`, await page.locator('#eval-strip .eval-note.right').count() === 12);
    ok(`${label}: attempt saved to history`, await page.locator('.eval-tries li').count() === 1 && /1 of the 3 passes you need at 75 BPM/.test(await page.locator('.eval-advice').innerText()), await page.locator('.eval-advice').innerText());
    if (shots) { await page.locator('#eval-result').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-pass.png` }); }

    // ---- wrong note + a late group ----
    const strings = await page.evaluate(() => window.__last.notes.map((note) => note.midi));
    await scenario({ kind: 'mistakes', wrong: [3, 9], wrongMidi: strings[4], late: [6, 9, 0.14] });
    await tap('[data-action="eval-start"]');
    done = await waitDone(/Passed|Done|could not judge/);
    const feedback = await page.locator('.eval-feedback').innerText().catch(() => '');
    ok(`${label}: wrong note named with group and string`, /group 1 \(123456\), the 4th note should be string 4; I heard string 5/.test(feedback), feedback.replace(/\n/g, ' | '));
    ok(`${label}: late notes reported`, /Notes 1–3 of group 2 \(654321\) came late by about 1\d\d ms/.test(feedback), feedback.replace(/\n/g, ' | '));
    ok(`${label}: two wrong notes: not passed, marked red`, /Not yet at 75 BPM/.test(await page.locator('.eval-verdict').innerText()) && await page.locator('#eval-strip .eval-note.wrong').count() === 2, await page.locator('.eval-verdict').innerText());
    if (shots) { await page.locator('#eval-result').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-feedback.png`, fullPage: false }); }

    // ---- silence: unreliable, not saved ----
    await scenario({ kind: 'silent' });
    const before = await page.locator('.eval-tries li').count();
    await tap('[data-action="eval-start"]');
    done = await waitDone(/Passed|Done|could not judge/);
    ok(`${label}: silence is not scored`, /could not judge/.test(done) && /Couldn't judge/.test(await page.locator('.eval-card').innerText()), done);
    ok(`${label}: unscored take not saved`, await page.locator('.eval-tries li').count() === before);

    // ---- two more passes unlock the next tempo ----
    await scenario({ kind: 'perfect' });
    for (let i = 0; i < 2; i += 1) { await tap('[data-action="eval-start"]'); await waitDone(/Passed|Done|could not judge/); }
    const tip = await page.locator('.eval-advice').innerText();
    ok(`${label}: three passes in five suggest 80 BPM`, /Passed 3 of your last 4 tries at 75 BPM\. You're ready for 80 BPM/.test(tip), tip);
    await tap('[data-action="eval-tempo"]');
    ok(`${label}: Set button changes the lesson tempo`, await page.inputValue('#tempo') === '80');
    if (shots) { await page.locator('#eval-history').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-advance.png` }); }

    // ---- wait mode ----
    await scenario({ kind: 'wait' });
    await tap('[data-action="eval-wait"]');
    await page.waitForFunction(() => /Play string 1/.test(document.getElementById('eval-status')?.textContent || ''), null, { timeout: 8000 });
    ok(`${label}: wait mode asks for the first string by name`, /Play string 1 \(\S+\) · note 1 of 12/.test(await status()), await status());
    done = await waitDone(/Finished|Stopped/, 30000);
    const waitCard = await page.locator('.eval-card').innerText();
    ok(`${label}: wait mode result with first-try accuracy`, /Finished/.test(done) && /Accuracy/.test(waitCard) && /11 of 12|1 of 12 notes took more than one try/.test(waitCard), waitCard.replace(/\n/g, ' | '));
    ok(`${label}: retried note marked`, await page.locator('#eval-strip .eval-note.retried').count() === 1);

    // ---- variations lesson has a part picker ----
    await page.goto(BASE + '#lessons/qenet-tizita-major'); await page.waitForSelector('#playalong').catch(() => {});
    const lessonId = await page.evaluate(() => location.hash);
    if (await page.locator('#eval-part').count()) {
      const options = await page.locator('#eval-part option').allInnerTexts();
      ok(`${label}: qenet lesson offers all variations or one`, options.length === 6 && options[0] === 'All variations', options.join(' | '));
      await page.selectOption('#eval-part', '1');
      ok(`${label}: choosing a variation updates the strip`, await page.locator('#eval-strip .eval-note').count() === 20, `${await page.locator('#eval-strip .eval-note').count()} notes`);
    } else ok(`${label}: qenet lesson offers a part picker`, false, lessonId);

    // ---- mezmur page ----
    await page.goto(BASE + '#mezmur/selam-leki'); await page.waitForSelector('.score .n');
    ok(`${label}: song panel hidden until asked`, await page.locator('#playalong-wrap').isHidden());
    await tap('[data-action="eval-open"]');
    ok(`${label}: Score my playing opens the panel`, await page.locator('#playalong').isVisible());
    const parts = await page.locator('#eval-part option').allInnerTexts();
    ok(`${label}: whole song or a line`, parts[0] === 'Whole song' && parts[1] === 'Line 1', parts.slice(0, 3).join(' | '));
    await page.selectOption('#eval-part', 'line-0');
    await scenario({ kind: 'perfect' });
    await tap('[data-action="eval-start"]');
    await page.waitForFunction(() => document.querySelector('.score .n.eval-now'), null, { timeout: 12000 });
    ok(`${label}: cursor follows on the score itself`, await page.locator('.score .n.eval-now').count() === 1);
    done = await waitDone(/Passed|Done|could not judge/, 40000);
    ok(`${label}: line 1 played cleanly passes`, /Passed at 72 BPM/.test(done), done);
    ok(`${label}: score notes of line 1 marked right`, await page.locator('.score-line[data-line="0"] .n.right').count() >= 5, `${await page.locator('.score-line[data-line="0"] .n.right').count()} marked`);
    if (shots) { await page.locator('#playalong').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-mezmur-pass.png` }); }

    ok(`${label}: no horizontal overflow`, await overflow() <= 0, `${await overflow()} px`);
    ok(`${label}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((item) => !item.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
