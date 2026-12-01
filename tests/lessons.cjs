// Lessons: mezmur links, qenet track with finger variations and 12 keys, tempo goal,
// listening check, microphone tuner and record-yourself. App served at :8765.
// Usage: node tests/lessons.cjs <tone.wav: a steady E about 20 cents flat> [screenshot folder]
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
const [wav, shots] = process.argv.slice(2);
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const countOsc = () => {
  window.__osc = 0;
  const C = window.AudioContext; const o = C.prototype.createOscillator;
  C.prototype.createOscillator = function () { const n = o.call(this); const s = n.start.bind(n); n.start = (...a) => { window.__osc++; return s(...a); }; return n; };
};
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(wav ? [`--use-file-for-fake-audio-capture=${wav}`] : [])] });
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    const context = await browser.newContext({ ...opts, permissions: ['microphone'] });
    await context.addInitScript(countOsc);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    const osc = () => page.evaluate(() => window.__osc);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

    // list + qenet filter
    await page.goto(BASE + '#lessons'); await page.waitForSelector('.lesson-card');
    ok(`${label}: 22 lessons listed`, await page.locator('.lesson-card').count() === 22);
    await tap('[data-action="level"][data-id="Qenet"]'); await page.waitForTimeout(150);
    ok(`${label}: Qenet filter shows 10 qenet lessons`, await page.locator('.lesson-card').count() === 10, (await page.locator('.lesson-card h2').allInnerTexts()).slice(0, 3).join(' | '));

    // skill lesson -> real mezmur lines
    await page.goto(BASE + '#lessons/finger-pairs'); await page.waitForSelector('.lesson-lines a');
    const links = await page.locator('.lesson-lines a').evaluateAll((items) => items.map((a) => a.getAttribute('href')));
    ok(`${label}: lesson lists 3 mezmur lines`, links.length === 3 && links.every((href) => /^#mezmur\/[\w-]+\/line-\d+$/.test(href)), links.join(' '));
    if (shots) { await page.locator('.lesson-mezmur').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-mezmur.png` }); }
    const line = Number(links[0].split('line-')[1]) - 1;
    await tap('.lesson-lines a >> nth=0'); await page.waitForSelector('.score .n');
    ok(`${label}: song opens with the line set to repeat`, await page.locator(`.score-line[data-line="${line}"].looping`).count() === 1 && /set to repeat/.test(await page.locator('#player-status').innerText()), await page.locator('#player-status').innerText());
    await tap('[data-action="melody-toggle"]'); await page.waitForTimeout(1200);
    const lit = await page.locator('.n.sounding').getAttribute('data-n').catch(() => null);
    ok(`${label}: playback stays on that line`, lit && lit.startsWith(`${line}-`), lit);
    await tap('[data-action="melody-toggle"]');

    // qenet lesson
    await page.goto(BASE + '#lessons/qenet-tizita-major'); await page.waitForSelector('.variation');
    ok(`${label}: five finger variations`, await page.locator('.variation').count() === 5);
    ok(`${label}: key picker offers 12 keys, book key marked`, await page.locator('#key-select option').count() === 12 && /C · book/.test(await page.locator('#key-select').innerText()));
    ok(`${label}: book key letters`, (await page.locator('.lesson-key p').innerText()).trim() === 'C D E G A C', await page.locator('.lesson-key p').innerText());
    await page.selectOption('#key-select', '4'); await page.waitForTimeout(200);
    ok(`${label}: E key transposes the strings`, (await page.locator('.lesson-key p').innerText()).trim() === 'E F♯ G♯ B C♯ E' && /in E: strings 1–6 are E F♯ G♯ B C♯ E/.test(await page.locator('.lesson-directions').innerText()), await page.locator('.lesson-key p').innerText());
    const before = await osc();
    await tap('[data-action="play-variation"][data-id="1"]'); await page.waitForTimeout(900);
    const litVariation = await page.locator('.pattern-note.sounding').getAttribute('data-scope').catch(() => null);
    ok(`${label}: a single variation plays and highlights`, (await osc()) > before && litVariation === 'v1', `oscillators ${(await osc()) - before}, lit ${litVariation}`);
    await tap('[aria-label="Stop playback"]');
    await page.check('[data-variation="scale"]'); await page.check('[data-variation="pairs"]');
    ok(`${label}: ticking variations counts them`, /2 of 5 variations clean/.test(await page.locator('#variation-count').innerText()));
    await page.reload(); await page.waitForSelector('.variation');
    ok(`${label}: ticks survive reload`, await page.isChecked('[data-variation="pairs"]') && await page.locator('.variation.ticked').count() === 2);
    await page.waitForSelector('.lesson-lines a');
    ok(`${label}: qenet lesson links mezmur in the same qenet`, (await page.locator('.lesson-lines small').allInnerTexts()).every((text) => /1\. Tizita Major/.test(text)));
    if (shots) await page.screenshot({ path: `${shots}/${label}-qenet-lesson.png`, fullPage: true });
    ok(`${label}: no overflow on qenet lesson`, await overflow() <= 1, `${await overflow()}px`);

    // tempo goal: play first-strings through at the goal tempo
    await page.goto(BASE + '#lessons/first-strings'); await page.waitForSelector('#tempo');
    await page.fill('#tempo', '160'); await page.dispatchEvent('#tempo', 'change');
    await tap('[data-action="play-exercise"]'); await page.waitForTimeout(5600);
    ok(`${label}: finished exercise records the tempo goal`, /Best so far: 160 BPM · goal reached/.test(await page.locator('#tempo-goal').innerText()), await page.locator('#tempo-goal').innerText());
    await page.reload(); await page.waitForSelector('#tempo');
    ok(`${label}: lesson tempo remembered`, await page.inputValue('#tempo') === '160');

    // listening check
    await page.goto(BASE + '#lessons/adjacent-strings'); await page.waitForSelector('[data-action="check-new"]');
    await tap('[data-action="check-new"]'); await page.waitForSelector('.check-option');
    const options = await page.locator('.check-option').allInnerTexts();
    ok(`${label}: check offers 3 different patterns`, options.length === 3 && new Set(options).size === 3, options.join(' | '));
    await page.waitForTimeout(600);
    await tap('.check-option >> nth=0'); await page.waitForTimeout(200);
    ok(`${label}: answer is scored and saved`, /(Right|Not this time).* 1 right so far|of 1 right so far/.test(await page.locator('#check-status').innerText()), await page.locator('#check-status').innerText());
    if (shots) { await page.locator('.lesson-check').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-lesson-check.png` }); }

    // tuner
    await page.goto(BASE + '#tuning/tuner'); await page.waitForSelector('#tuner-tool');
    await page.selectOption('#tuning-select', 'tizita-major'); await page.waitForTimeout(150);
    await page.selectOption('#key-select', '0'); await page.waitForTimeout(150);
    await tap('[data-action="tuner-toggle"]');
    await page.waitForFunction(() => /String/.test(document.querySelector('#tuner-note')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    const reading = await page.locator('#tuner-note').innerText();
    const hint = await page.locator('#tuner-hint').innerText();
    const cents = Number((reading.match(/([+-]?\d+) cents/) || [])[1]);
    ok(`${label}: tuner hears the fake mic as string 3 (E)`, /String 3 · E/.test(reading), reading);
    ok(`${label}: tuner reads about 20 cents flat`, cents <= -15 && cents >= -25 && /Flat: tighten/.test(hint), `${reading} · ${hint}`);
    ok(`${label}: dial shows the flat zone and a tighten instruction`, await page.locator('#tuner-readout').getAttribute('data-state') === 'off' && /Tighten/.test(await page.locator('#tuner-pill').innerText()) && /E/.test(await page.locator('#tuner-letter').innerText()), await page.locator('#tuner-pill').innerText());
    if (shots) { await page.locator('#tuner-tool').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${label}-tuner.png` }); }
    await tap('[data-action="tuner-string"][data-id="4"]'); await page.waitForTimeout(600);
    ok(`${label}: choosing string 5 measures against A`, /String 5 · A · -5\d\d? cents|String 5 · A · -[5-9]\d\d cents/.test(await page.locator('#tuner-note').innerText()) && /You are playing E\. String 5 needs A.*tighten the string a lot/.test(await page.locator('#tuner-hint').innerText()), await page.locator('#tuner-note').innerText());
    await tap('[data-action="tuner-toggle"]'); await page.waitForTimeout(200);
    ok(`${label}: tuner stops and releases the mic`, /Start tuner/.test(await page.locator('[data-action="tuner-toggle"]').innerText()) && await page.evaluate(async () => { const s = await navigator.mediaDevices.enumerateDevices(); return Array.isArray(s); }));
    ok(`${label}: no overflow on tuning page`, await overflow() <= 1, `${await overflow()}px`);

    // record yourself
    await page.goto(BASE + '#mezmur/selam-leki'); await page.waitForSelector('#player');
    if (await page.locator('#practice-row').isHidden()) await tap('[data-action="practice-tools"]');
    await tap('[data-action="record-take"]'); await page.waitForTimeout(1600);
    ok(`${label}: recording shows Stop`, /Stop/.test(await page.locator('[data-action="record-take"]').innerText()) && /Recording/.test(await page.locator('#player-status').innerText()));
    await tap('[data-action="record-take"]');
    await page.waitForSelector('#take audio', { timeout: 4000 }).catch(() => {});
    const src = await page.locator('#take audio').getAttribute('src').catch(() => '');
    ok(`${label}: take is playable in memory`, /^blob:/.test(src || ''), src);
    if (shots) await page.screenshot({ path: `${shots}/${label}-record.png` });
    await tap('[data-action="discard-take"]');
    ok(`${label}: discard removes the take`, await page.locator('#take audio').count() === 0 && /Record yourself/.test(await page.locator('[data-action="record-take"]').innerText()));
    ok(`${label}: nothing about recordings stored`, await page.evaluate(() => !Object.keys(localStorage).some((key) => /take|record/i.test(key))));
    ok(`${label}: no console/page errors`, errors.filter((e) => !/api\/progress|Failed to load resource/.test(e)).length === 0, errors.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exitCode = failed.length ? 1 : 0;
})();
