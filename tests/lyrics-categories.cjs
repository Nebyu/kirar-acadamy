// Lyrics-only collection and thematic categories: chips and counts, category filter,
// search by title, lyric phrase and category, favorites, lyrics-only song page,
// and offline reading after the first visit. Serve public/ at http://localhost:8765.
// Usage: node tests/lyrics-categories.cjs [screenshot dir]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:8765/';
const library = JSON.parse(fs.readFileSync(`${__dirname}/../public/data/mezmur-library.json`, 'utf8'));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shots = process.argv[2];
const lyricEntries = [...library.songs, ...library.lyricsOnly];
const count = (id) => lyricEntries.filter((entry) => entry.category === id).length;

(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const rows = () => page.locator('#song-results .song-row').count();
    const resultCount = async () => Number((await page.locator('.result-count').innerText()).match(/\d+/)[0]);

    await page.goto(BASE + '#mezmur'); await page.waitForSelector('.cat-chip');
    const heading = await page.locator('.compact-heading .quiet').innerText();
    ok(`${label}: heading counts lyrics-only songs`, heading.includes(`${library.lyricsOnly.filter((e) => e.lyrics.length).length} with lyrics only`), heading);
    const chips = await page.locator('.cat-chip').evaluateAll((els) => els.map((el) => ({ id: el.dataset.id, n: Number(el.querySelector('b')?.textContent || 0) })));
    const expected = library.categories.filter((c) => count(c.id));
    ok(`${label}: one chip per used category plus "All"`, chips.length === expected.length + 1, `${chips.length} chips`);
    ok(`${label}: chip counts match the data`, expected.every((c) => chips.find((chip) => chip.id === c.id)?.n === count(c.id)), chips.map((c) => `${c.id}:${c.n}`).join(' '));

    // Category filter
    await page.click('.cat-chip[data-id="mary"]'); await page.waitForSelector('.cat-chip.active[data-id="mary"]');
    ok(`${label}: Saint Mary filter lists ${count('mary')}`, await resultCount() === count('mary'), `${await resultCount()} listed`);
    await page.click('.cat-chip[data-id="cross"]');
    ok(`${label}: Cross filter lists ${count('cross')}`, await resultCount() === count('cross') && await rows() === count('cross'));
    if (shots) await page.screenshot({ path: `${shots}/${label}-categories.png` });
    // Category + collection: lyrics-only within the cross category
    await page.click('[data-action="mezmur-collection"][data-id="lyrics-only"]');
    const crossLyricsOnly = library.lyricsOnly.filter((e) => e.category === 'cross').length;
    ok(`${label}: category combines with the Lyrics-only collection`, await resultCount() === crossLyricsOnly, `${await resultCount()} of ${crossLyricsOnly}`);
    await page.click('.cat-chip[data-id="all"]');
    ok(`${label}: Lyrics-only collection lists all ${library.lyricsOnly.length}`, await resultCount() === library.lyricsOnly.length);
    ok(`${label}: long list is capped for speed`, await rows() === Math.min(300, library.lyricsOnly.length));
    await page.click('[data-action="mezmur-collection"][data-id="all"]');

    // Search: title, lyric phrase, category name
    await page.fill('#song-search', 'እንደ ኤልሳቤጥ'); await page.waitForTimeout(150);
    ok(`${label}: title search finds the notebook song`, await page.locator('#song-results a[href="#mezmur/ende-elsabet"]').count() === 1);
    await page.fill('#song-search', 'የሰላሙ መሪ የሰላሙ ዳኛ'); await page.waitForTimeout(150);
    ok(`${label}: lyric phrase search finds a notated song`, await page.locator('#song-results a[href="#mezmur/mz-04"]').count() === 1);
    const sample = library.lyricsOnly.find((e) => e.id === 'ts-0036');
    const phrase = sample.lyrics[0].lines[1].split(' ').slice(0, 3).join(' ');
    await page.fill('#song-search', phrase); await page.waitForTimeout(150);
    ok(`${label}: lyric phrase search finds a hymn-book song`, await page.locator('#song-results a[href="#mezmur/ts-0036"]').count() === 1, phrase);
    await page.fill('#song-search', 'wedding'); await page.waitForTimeout(150);
    ok(`${label}: search by category name`, await resultCount() === lyricEntries.filter((e) => e.category === 'wedding').length + library.recommended.filter((e) => e.category === 'wedding').length, `${await resultCount()} for "wedding"`);
    await page.fill('#song-search', 'ሠርግ ሙሽራ'); await page.waitForTimeout(150);
    ok(`${label}: Amharic category name works with other words`, await resultCount() >= 1, `${await resultCount()} hits`);
    await page.fill('#song-search', ''); await page.dispatchEvent('#song-search', 'input');

    // Lyrics-only song page
    await page.goto(BASE + '#mezmur/ende-elsabet'); await page.waitForSelector('.lyrics-block');
    const body = await page.locator('main').innerText();
    ok(`${label}: notebook song shows its own wording`, body.includes('አዛኝነትሽ ከልብ ፍጹም የምህረት') && body.includes('እጅሽ ይዘረጋ ለመባረክ'));
    ok(`${label}: lyrics-only page has no melody player`, await page.locator('#player').count() === 0 && body.includes('Lyrics only'));
    ok(`${label}: category tag on the song`, await page.locator('.category-tag').innerText().then((t) => t.includes('Saint Mary')));
    ok(`${label}: no source details in the page`, !/Sunday school|notebook|ተክለ ሳዊሮስ|internal|bookNumber/i.test(await page.content()));
    await page.click('[data-action="toggle-favorite"]');
    await page.goto(BASE + '#mezmur/ts-0221'); await page.waitForSelector('.lyrics-block');
    ok(`${label}: Ge'ez song shows its translation`, await page.locator('.lyric-section.translation').count() === 1 && (await page.locator('main').textContent()).includes('Translation · ትርጉም'));
    ok(`${label}: unproofread note shown`, (await page.locator('.lyrics-only-note').innerText()).includes('not yet proofread'));
    if (shots) await page.screenshot({ path: `${shots}/${label}-lyrics-song.png`, fullPage: label === 'phone' });
    await page.click('.category-tag'); await page.waitForSelector('.cat-chip.active');
    ok(`${label}: category tag opens that category`, await page.locator('.cat-chip.active').getAttribute('data-id') === library.lyricsOnly.find((e) => e.id === 'ts-0221').category);
    await page.click('[data-action="mezmur-collection"][data-id="favorites"]');
    await page.click('.cat-chip[data-id="all"]');
    ok(`${label}: favorite lyrics-only song listed under Favorites`, await page.locator('#song-results a[href="#mezmur/ende-elsabet"]').count() === 1);

    // Pending song completed from the hymn book
    await page.goto(BASE + '#mezmur/mz-07'); await page.waitForSelector('.lyrics-block, .sung-rows');
    ok(`${label}: ወምድርኒ complete (no pending note, filled letter)`, (await page.locator('main').innerText()).includes('ተኃጺባ በደመ ክርስቶስ') && await page.locator('.review-note').count() === 0);

    ok(`${label}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    // Offline: the service worker keeps the library; reading still works with the network off.
    await page.goto(BASE + '#mezmur');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload(); await page.waitForSelector('.cat-chip');
    await page.waitForTimeout(800);
    await context.setOffline(true);
    await page.reload(); await page.waitForSelector('.cat-chip', { timeout: 10000 }).catch(() => {});
    ok(`${label}: library and categories load offline`, await page.locator('.cat-chip').count() > 1);
    await page.goto(BASE + '#mezmur/ts-0150'); await page.waitForSelector('.lyrics-block', { timeout: 10000 }).catch(() => {});
    ok(`${label}: a lyrics-only song opens offline`, await page.locator('.lyrics-block p').count() > 1);
    await context.setOffline(false);

    ok(`${label}: no console errors`, !errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|ERR_FAILED|status of 404/.test(e)).length, errors.join(' | '));
    await context.close();
  }
  await browser.close();
  console.log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
})();
