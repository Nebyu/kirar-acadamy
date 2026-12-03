// Words under notation lines (sing along): stacked layout, verse picker, side-by-side
// toggle, guessed matches flagged, fixing a match by hand, and the line highlight in
// step with playback. Needs the app served at http://localhost:8765 (see tests/README.md).
// Optional first argument: a folder for screenshots.
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: shots ? 2 : 1 }]]) {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const tap = (sel) => (opts.hasTouch ? page.tap(sel) : page.click(sel));
    const open = async (id) => { await page.goto(BASE + '#mezmur/' + id); await page.waitForSelector('#study-area'); };
    const shot = async (name, sel) => { if (!shots) return; if (sel) { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -200)); } await page.screenshot({ path: `${shots}/${label}-${name}.png` }); };

    // A song that lines up one to one.
    await open('mz-13');
    const layout = await page.evaluate(() => {
      const score = document.querySelector('.sing-panel .score');
      const kids = [...score.children];
      return { rows: document.querySelectorAll('.sung-rows').length, pairs: kids.every((el, i) => i % 2 ? el.matches(`.sung-rows[data-line="${(i - 1) / 2}"]`) : el.matches(`.score-line[data-line="${i / 2}"]`)), note: document.getElementById('match-note')?.textContent, grid: !!document.querySelector('.study-grid'), size: parseFloat(getComputedStyle(document.querySelector('.sung-text')).fontSize) };
    });
    ok(`${label}: words sit under each of the 8 notation lines`, layout.rows === 8 && layout.pairs && !layout.grid, JSON.stringify({ rows: layout.rows, pairs: layout.pairs }));
    ok(`${label}: clean match says so`, /one to one/.test(layout.note), layout.note);
    ok(`${label}: lyric text is large enough to read while playing (≥18px)`, layout.size >= 18, `${layout.size}px`);
    const verseChips = await page.locator('.sing-verses .chip').allInnerTexts();
    ok(`${label}: verse picker lists 4 verses and All`, verseChips.length === 5 && verseChips[4] === 'All verses', verseChips.join(' | '));
    const firstVerse = await page.locator('.sung-rows[data-line="4"] .sung-text').allInnerTexts();
    ok(`${label}: verse 1 is shown by default under the verse lines`, firstVerse.length === 1 && firstVerse[0].includes('በአይሁድ መንደር'), firstVerse.join(' / '));
    await tap('.sing-verses .chip >> nth=2');
    const third = await page.locator('.sung-rows[data-line="4"] .sung-text').allInnerTexts();
    ok(`${label}: picking verse 3 shows its words under the same line`, third.length === 1 && third[0].includes('አላስደነገጠኝም'), third.join(' / '));
    const chorus = await page.locator('.sung-rows[data-line="0"] .sung-text').allInnerTexts();
    ok(`${label}: the chorus stays under the chorus lines`, chorus.length === 1 && chorus[0].includes('ኢየሱስ ልበል'), chorus.join(' / '));
    await tap('.sing-verses .chip >> text=All verses');
    ok(`${label}: All verses stacks every verse under a verse line`, await page.locator('.sung-rows[data-line="4"] .sung').count() === 4);
    await shot('all-verses', '.sung-rows[data-line="4"]');
    await tap('.sing-verses .chip >> nth=0');

    // Highlight in step with playback.
    await page.evaluate(() => { const r = document.getElementById('bpm'); r.value = 180; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await tap('.score-line[data-line="4"] .line-loop');
    const samples = [];
    for (let i = 0; i < 16; i += 1) {
      await page.waitForTimeout(250);
      samples.push(await page.evaluate(() => {
        const n = document.querySelector('.n.sounding');
        const rows = [...document.querySelectorAll('.sung.now')];
        return { note: n ? Number(n.dataset.n.split('-')[0]) : null, rows: rows.map((r) => Number(r.dataset.line)), line: document.querySelector('.score-line.now')?.dataset.line, stanza: rows.map((r) => r.dataset.stanza) };
      }));
    }
    const lit = samples.filter((s) => s.note !== null);
    ok(`${label}: the playing line and its words light up together`, lit.length >= 6 && lit.every((s) => s.rows.length === 1 && s.rows[0] === s.note && Number(s.line) === s.note), JSON.stringify(lit.slice(0, 3)));
    ok(`${label}: only the chosen verse's row is lit`, lit.every((s) => s.stanza[0] === '0'), JSON.stringify(lit.map((s) => s.stanza).slice(0, 4)));
    await shot('playing', '.score-line.now');
    await tap('[data-action="melody-toggle"]');
    await page.waitForTimeout(300);
    ok(`${label}: pausing clears the line highlight`, await page.locator('.sung.now').count() === 0);

    // Side by side, remembered.
    await tap('[data-action="lyric-layout"][data-id="split"]');
    ok(`${label}: Side by side brings back the two panels`, await page.locator('.study-grid').count() === 1 && await page.locator('.sung-rows').count() === 0);
    await page.reload(); await page.waitForSelector('#study-area');
    ok(`${label}: layout choice is remembered`, await page.locator('.study-grid').count() === 1);
    await shot('side-by-side', '.study-grid');
    await tap('[data-action="lyric-layout"][data-id="stacked"]');
    ok(`${label}: Words under lines switches back`, await page.locator('.sung-rows').count() === 8);

    // Matched from the print's marks: brackets carry new words.
    await open('mz-16');
    const bracket = await page.evaluate(() => ({ note: document.getElementById('match-note').textContent, passes: [...document.querySelectorAll('.sung-rows[data-line="0"] .sung-pass')].map((e) => e.textContent), words: [...document.querySelectorAll('.sung-rows[data-line="0"] .sung-text')].map((e) => e.textContent) }));
    ok(`${label}: bracketed line shows 1st and 2nd time words`, bracket.passes.join() === '1st,2nd' && bracket.words[0].includes('ቤተ ስብሐት') && bracket.words[1].includes('የንጉሥ አዳራሽ'), JSON.stringify(bracket.words));
    ok(`${label}: automatic match says how and asks to check`, /Matched by the print/.test(bracket.note) && /check it/.test(bracket.note), bracket.note);
    await shot('bracket', '.sung-rows[data-line="0"]');

    // Chorus-only notation: verses listed separately.
    await open('mz-06');
    ok(`${label}: chorus-only song lists its verses below without numbers`, await page.locator('.sing-leftovers .lyric-section.verse').count() === 3 && await page.locator('.sung-rows').count() === 2);

    // A guess: not shown under the lines until asked, then flagged.
    await open('hager-alen');
    ok(`${label}: guessed song opens side by side with a warning`, await page.locator('.study-grid').count() === 1 && /do not line up/.test(await page.locator('#match-note').innerText()));
    await shot('guess-banner', '#match-note');
    await tap('[data-action="sing-show-guess"]');
    ok(`${label}: showing the guess marks its lines with ?`, await page.locator('.sung-rows').count() > 0 && await page.locator('.sung-flag').count() > 0 && /Guessed match/.test(await page.locator('#match-note').innerText()));
    await shot('guess-shown', '.sung-flag');

    // Fixing the match by hand.
    await tap('[data-action="sing-edit"]');
    ok(`${label}: Fix line matching shows a picker per line`, await page.locator('select[data-sing-slot]').count() >= 8);
    await page.selectOption('select[data-sing-slot="4"][data-item="0"]', 'verse:0');
    await page.selectOption('select[data-sing-slot="5"][data-item="0"]', 'verse:1');
    await page.selectOption('select[data-sing-slot="6"][data-item="0"]', 'verse:2');
    await page.selectOption('select[data-sing-slot="7"][data-item="0"]', 'verse:3');
    await page.selectOption('select[data-sing-slot="2"][data-item="0"]', '');
    await page.selectOption('select[data-sing-slot="3"][data-item="0"]', '');
    await shot('fix-matching', 'select[data-sing-slot="4"]');
    await tap('.match-tools [data-action="sing-edit"]');
    await page.reload(); await page.waitForSelector('#study-area');
    const mine = await page.evaluate(() => ({ note: document.getElementById('match-note')?.textContent, l4: [...document.querySelectorAll('.sung-rows[data-line="4"] .sung-text')].map((e) => e.textContent), flags: document.querySelectorAll('.sung-flag').length }));
    ok(`${label}: my match is saved for the song and used after reload`, /Your match/.test(mine.note) && mine.l4[0]?.includes('የተከልነው') && mine.flags === 0, JSON.stringify(mine));
    await tap('[data-action="sing-reset"]');
    ok(`${label}: Undo my matching goes back to the automatic guess`, /Guessed match/.test(await page.locator('#match-note').innerText()));

    ok(`${label}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

    // Loop: the next pass sings the next verse (desktop only; takes ~30 s).
    if (label === 'desktop') {
      await open('mz-08');
      await page.evaluate(() => { const r = document.getElementById('bpm'); r.value = 180; r.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.check('#melody-loop');
      await tap('[data-action="melody-toggle"]');
      await page.waitForFunction(() => document.querySelector('.sing-verses .chip.active')?.textContent === 'Verse 2', null, { timeout: 45000 }).catch(() => {});
      const active = await page.locator('.sing-verses .chip.active').innerText();
      ok(`${label}: with Loop on, the next pass moves to verse 2`, active === 'Verse 2', active);
      await tap('[data-action="melody-toggle"]');
    }
    const real = errors.filter((e) => !/api\/progress|Failed to load resource/.test(e));
    ok(`${label}: no console/page errors`, real.length === 0, real.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
