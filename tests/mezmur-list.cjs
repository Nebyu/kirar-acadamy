// Mezmur list update: new songs, opening-notes songs, notation versions, merged entries.
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://localhost:8765';
const shots = process.argv[2];
let failed = 0;
const ok = (name, pass) => { if (!pass) failed += 1; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`); };

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const [tag, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, hasTouch: tag === 'phone' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const open = async (id) => { await page.goto(`${base}/#mezmur${id ? `/${id}` : ''}`); await page.waitForSelector(id ? '.song-head' : '.song-row'); };
    const shot = (name) => shots && page.screenshot({ path: `${shots}/${tag}-${name}.png`, fullPage: true });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

    await open('');
    ok(`${tag} 51 notated mezmurs listed`, await page.locator('.song-row').count() === 51);
    ok(`${tag} 7 rows say Opening notes`, await page.locator('.status-tag', { hasText: 'Opening notes' }).count() === 7);
    await page.fill('#song-search', 'እንተ በምድር');
    ok(`${tag} merged song appears once in search`, await page.locator('.song-row strong', { hasText: 'እንተ በምድር' }).count() === 1);

    await open('moged-simetagn');
    ok(`${tag} new song: 4 notation lines`, await page.locator('.score-line').count() === 4);
    ok(`${tag} new song: words on the page`, (await page.locator('#view, main').first().innerText()).includes('ማን ያድነዋል ሁሉም ሲሉ'));
    await page.click('[data-action="melody-toggle"]');
    await page.waitForFunction(() => document.querySelector('.n.sounding'), null, { timeout: 5000 }).then(() => ok(`${tag} new song plays`, true), () => ok(`${tag} new song plays`, false));
    ok(`${tag} new song fits the screen`, await fits());
    await shot('new-song');

    await open('yelben-hulu');
    ok(`${tag} opening-notes song says so`, /Only the opening notes/.test(await page.locator('.review-note').innerText()));
    await shot('opening-notes');

    await open('mz-31');
    ok(`${tag} two versions offered, first current`, await page.locator('.version-switch a').count() === 2 && await page.locator('.version-switch a').first().getAttribute('aria-current') === 'page');
    const first = await page.locator('.score').innerText();
    await page.locator('.fav-button').click();
    await page.locator('.version-switch a').nth(1).click();
    await page.waitForFunction(() => location.hash === '#mezmur/mz-31-v2' && document.querySelectorAll('.version-switch a')[1]?.getAttribute('aria-current') === 'page');
    ok(`${tag} version 2 has its own notation and tuning`, await page.locator('.score').innerText() !== first && /Bati Major/.test(await page.locator('.song-qenet').innerText()));
    ok(`${tag} favorite is shared by both versions`, await page.locator('.fav-button').getAttribute('aria-pressed') === 'true');
    ok(`${tag} version page fits the screen`, await fits());
    await shot('version-2');

    await open('ts-0896');
    ok(`${tag} old link opens the merged song`, (await page.locator('.song-head h1').innerText()).trim() === 'እንተ በምድር');
    await open('mz-14');
    ok(`${tag} ሙሽራዬ bracket on lines 2 and 3`, (await page.locator('.score-line').evaluateAll((lines) => lines.map((line) => line.classList.contains('bracketed')).join())) === 'false,true,true');
    await shot('mushraye');
    ok(`${tag} no page errors ${errors.join(' ')}`, !errors.length);
    await context.close();
  }
  await browser.close();
  if (failed) process.exit(1);
})();
