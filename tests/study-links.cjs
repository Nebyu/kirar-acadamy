// YouTube study links: a plain "Listen · ያዳምጡ" link on song pages for high-confidence matches only,
// opening a new tab, never embedding, hiding the confidence, and harmless offline.
// Serve public/ at http://localhost:8765. Usage: node tests/study-links.cjs [screenshot dir]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:8765/';
const library = JSON.parse(fs.readFileSync(`${__dirname}/../public/data/mezmur-library.json`, 'utf8'));
const all = [...library.songs, ...library.recommended, ...library.lyricsOnly];
const byId = Object.fromEntries(all.map((entry) => [entry.id, entry]));
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shots = process.argv[2];

// Data rules, checked once.
const linked = all.filter((entry) => entry.youtube);
ok('data: every public link is a high-confidence match', linked.every((entry) => entry.internal?.youtube?.confidence === 'high'), `${linked.length} linked`);
ok('data: every high-confidence match has a public link', all.filter((entry) => entry.internal?.youtube?.confidence === 'high').every((entry) => entry.youtube));
ok('data: links are plain YouTube watch URLs', linked.every((entry) => /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(entry.youtube.url)));
ok('data: confidence is only stored under internal', linked.every((entry) => !('confidence' in entry.youtube)));

(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 860 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    const context = await browser.newContext(opts);
    // YouTube is not reachable from the test machine; answer it locally so a new tab can be observed.
    await context.route(/youtube\.com|youtube-nocookie\.com|ytimg\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
    const open = async (id) => { await page.goto(`${BASE}#mezmur/${id}`); await page.waitForSelector('.song-head h1'); };

    // Notated song with a link
    await open('mz-03');
    const link = page.locator('.listen-link');
    ok(`${label}: notated song shows one Listen link`, await link.count() === 1);
    ok(`${label}: link text is bilingual`, /Listen/.test(await link.innerText()) && /ያዳምጡ/.test(await link.innerText()), await link.innerText());
    ok(`${label}: link points at the stored URL`, await link.getAttribute('href') === byId['mz-03'].youtube.url);
    ok(`${label}: link opens a new tab safely`, await link.getAttribute('target') === '_blank' && /noopener/.test(await link.getAttribute('rel')));
    const note = await page.locator('.study-link').innerText();
    ok(`${label}: labelled as a reference recording`, /Reference recording on YouTube/.test(note), note.replace(/\s+/g, ' '));
    const viewText = await page.locator('main').innerText();
    ok(`${label}: confidence is not shown`, !/confidence|high-confidence|medium/i.test(viewText));
    ok(`${label}: nothing is embedded`, await page.locator('iframe').count() === 0);
    ok(`${label}: melody player still present`, await page.locator('#player .play-button').count() === 1);
    ok(`${label}: no horizontal scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (shots) await page.locator('.song-head').scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${shots}/${label}-notated-link.png` }));
    const [popup] = await Promise.all([context.waitForEvent('page'), link.click()]);
    await popup.waitForLoadState().catch(() => {});
    ok(`${label}: click opens YouTube in a new tab`, popup.url().startsWith('https://www.youtube.com/watch?v='), popup.url());
    ok(`${label}: app tab stays on the song`, page.url().endsWith('#mezmur/mz-03'));
    await popup.close();

    // Song without a confident match
    await open('mz-08');
    ok(`${label}: unmatched song has no link`, await page.locator('.listen-link').count() === 0);
    await open('mz-10');
    ok(`${label}: medium-confidence song has no link`, byId['mz-10'].internal.youtube.confidence === 'medium' && await page.locator('.listen-link').count() === 0);

    // Recommended titles
    await open('rec-01');
    ok(`${label}: recommended title with a match shows the link`, await page.locator('.listen-link').count() === 1);
    if (shots) await page.screenshot({ path: `${shots}/${label}-recommended-link.png` });
    await open('rec-02');
    ok(`${label}: recommended title with a medium match has no link`, await page.locator('.listen-link').count() === 0);

    // Existing source video on እሰይ ነጋ is untouched (still a click-to-load button)
    await open('esey-nega');
    ok(`${label}: existing Load video button kept`, await page.locator('[data-action="load-video"]').count() === 1 && await page.locator('iframe').count() === 0);
    ok(`${label}: እሰይ ነጋ also gets a plain link`, await page.locator('.listen-link').count() === 1);

    // Lyrics-only songs are not part of this pass
    const lyricsOnly = library.lyricsOnly.find((entry) => entry.lyrics.length);
    await open(lyricsOnly.id);
    ok(`${label}: lyrics-only song has no link`, await page.locator('.listen-link').count() === 0);

    // Offline: the page still renders from cache and the link is just a link
    await open('mz-05');
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 10000 }).catch(() => {});
    await context.setOffline(true);
    await page.reload(); await page.waitForSelector('.song-head h1');
    ok(`${label}: offline song page still renders`, await page.locator('#player .play-button').count() === 1);
    ok(`${label}: offline link is still a plain link`, await page.locator('.listen-link').count() === 1 && await page.locator('.listen-link').getAttribute('target') === '_blank');
    await context.setOffline(false);

    // The optional progress API is absent on a static server, and offline fetches fail by design.
    const real = errors.filter((e) => !/api\/progress|Failed to load resource/.test(e));
    ok(`${label}: no console or page errors`, !real.length, real.join(' | '));
    await context.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
