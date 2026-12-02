// Home page: Kirar Academy hero, streak chips, continue shortcut, today's mezmur,
// the ten-qenet strip, library counts and the About the krar section.
// Needs the app served at http://localhost:8765 (see tests/README.md).
const { chromium } = require('playwright');
const base = 'http://localhost:8765/';
let failed = 0;
const ok = (name, pass, detail = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); if (!pass) failed += 1; };

(async () => {
  const browser = await chromium.launch();
  for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base);
    await page.waitForSelector('.today-mezmur h2.amharic');
    ok(`${label}: hero says Kirar Academy`, (await page.textContent('#hero-heading')).trim() === 'Kirar Academy');
    ok(`${label}: motto kept`, (await page.textContent('.motto')).includes('ዘምር') && (await page.textContent('.motto-glory')).includes('ክብር'));
    ok(`${label}: daily routine and progress kept`, await page.isVisible('#daily-title') && await page.isVisible('#home-progress-title'));
    ok(`${label}: streak chip in hero`, (await page.textContent('.hero-status')).includes('streak'));
    ok(`${label}: new visitor sees lesson 01`, (await page.getAttribute('.continue-main', 'href')) === '#lessons/first-strings');
    ok(`${label}: ten qenet chips`, (await page.locator('.qenet-chip').count()) === 10);
    const counts = await page.textContent('.quick-card[href="#mezmur"]');
    ok(`${label}: library counts shown`, /\d+ with melody · \d+ lyrics only · \d+ qenet · \d+ recommended/.test(counts), counts.trim().replace(/\s+/g, ' '));
    const song = await page.getAttribute('.today-mezmur .button', 'href');
    ok(`${label}: today's mezmur links to a song`, /^#mezmur\/[\w-]+$/.test(song), song);
    await page.click('.about-more summary');
    ok(`${label}: about section opens`, (await page.locator('.about-more dt').count()) === 4 && await page.isVisible('.about-more dd'));
    ok(`${label}: practice cross shows today's steps`, (await page.getAttribute('.daily-cross', 'aria-label')).includes('0 of 7'));
    const motion = await page.evaluate(() => getComputedStyle(document.querySelector('.cross-trace')).animationName);
    ok(`${label}: cross traces in`, motion === 'cross-trace', motion);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`${label}: no horizontal page scroll`, overflow <= 0, `${overflow}px`);

    // Visit a lesson then a song; home should offer the song first and the lesson as "also recent".
    await page.goto(`${base}#lessons/qenet-bati`);
    await page.waitForSelector('h1');
    await page.goto(`${base}${song}`);
    await page.waitForSelector('h1');
    await page.goto(`${base}#home`);
    await page.waitForSelector('.continue-main');
    ok(`${label}: continue points to last mezmur`, (await page.getAttribute('.continue-main', 'href')) === song);
    ok(`${label}: last lesson listed as also recent`, (await page.getAttribute('.continue-other', 'href')) === '#lessons/qenet-bati');
    // Finish every step today: the cross completes and the tibeb band fills.
    await page.evaluate(() => { const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; localStorage.setItem('krar-academy:v3:entries', JSON.stringify(['tune', 'voice', 'fingers', 'rhythm', 'melody', 'mezmur', 'reflect'].map((id) => ({ kind: 'step', item: `${day}:${id}`, day, minutes: 4, note: '' })))); });
    await page.reload();
    await page.waitForSelector('.daily-cross');
    ok(`${label}: cross completes when all steps are done`, await page.locator('.daily-cross .practice-cross.complete').count() === 1);
    ok(`${label}: tibeb band fills with progress`, (await page.getAttribute('.hero-edge span', 'style')).includes('100%'));
    const reduced = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    await reduced.goto(base);
    await reduced.waitForSelector('.cross-trace');
    const still = await reduced.evaluate(() => getComputedStyle(document.querySelector('.cross-trace')).animationName);
    ok(`${label}: no cross animation with reduced motion`, still === 'none', still);
    await reduced.close();
    ok(`${label}: no page errors`, !errors.length, errors.join('; '));
    await page.close();
  }
  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
