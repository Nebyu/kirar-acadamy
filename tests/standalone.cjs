const { chromium } = require('playwright');
const res = []; const ok = (n, p, d = '') => { res.push({ name: n, pass: !!p, detail: d }); console.log(`${p ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); };
(async () => {
  const browser = await chromium.launch();
  for (const vp of [{ width: 1200, height: 850 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: vp });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await page.goto('file://' + process.argv[2]);
    await page.waitForSelector('.list button');
    const tag = `${vp.width}px`;
    ok(`${tag} standalone opens from file, lists notated songs`, await page.locator('.list button').count() === 34);
    ok(`${tag} 14 filter chips`, await page.locator('.chip').count() === 14);
    await page.fill('#q', 'ማርያም'); await page.waitForTimeout(100);
    ok(`${tag} lyric search`, await page.locator('.list button').count() >= 2, `${await page.locator('.list button').count()} hits for ማርያም`);
    await page.fill('#q', ''); await page.dispatchEvent('#q', 'input');
    await page.click('.chip >> nth=7'); ok(`${tag} qenet filter`, await page.locator('.list button').count() === 2);
    await page.click('.chip >> nth=12'); ok(`${tag} lyrics-only collection`, await page.locator('.list button').count() === 3);
    await page.click('.chip >> nth=13'); ok(`${tag} recommended titles`, await page.locator('.list button').count() === 57);
    await page.click('.chip >> nth=0'); await page.click('.list button >> nth=20');
    await page.click('#play'); await page.waitForTimeout(1600);
    ok(`${tag} melody highlight moves`, await page.locator('.n.on').count() === 1);
    await page.click('#play');
    ok(`${tag} no internal page refs`, !/"internal"|"images"/.test(await page.content()));
    ok(`${tag} no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (process.argv[3]) await page.screenshot({ path: `${process.argv[3]}/standalone-${vp.width}.png` });
    ok(`${tag} no errors`, !errs.length, errs.join(' | '));
    await page.close();
  }
  await browser.close();
  require('fs').writeFileSync(__dirname + '/standalone-results.json', JSON.stringify(res, null, 1));
  console.log(`${res.filter((r) => r.pass).length}/${res.length} passed`);
})();
