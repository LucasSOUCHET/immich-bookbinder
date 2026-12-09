// README screenshots against the fake Immich (synthetic photos and people only).
// Runs inside the bookbinder image: `run.sh drive .claude/skills/run-bookbinder/screenshots.cjs`.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain CommonJS, run by node in the image
const { chromium } = require(process.env.PW);
const { BASE, OUT } = process.env;
let page;
(async () => {
  const browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.request.post(`${BASE}/api/auth/login`, { data: { password: 'localtest' } });

  await page.goto(`${BASE}/new`);
  await page.getByRole('radio', { name: /Year in review/ }).click();
  await page.getByRole('group', { name: 'Key people' }).waitFor();
  await page.getByLabel('Year').selectOption('2026');
  await page.getByRole('group', { name: 'Key people' }).getByRole('checkbox', { name: 'Kevin' }).check();
  await page.getByRole('group', { name: 'Key people' }).getByRole('checkbox', { name: 'Sam' }).check();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/new-book.png` });

  await page.getByRole('button', { name: /Create/ }).click();
  await page.waitForURL(/\/review/);
  await page.getByRole('group', { name: 'Trips' }).getByRole('checkbox', { name: /^Include / }).first().waitFor({ timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/review.png` });
  const id = page.url().match(/books\/([^/]+)/)[1];

  await page.goto(`${BASE}/books/${id}`);
  const layOut = page.getByRole('button', { name: /Lay out pages/ }).first();
  await layOut.waitFor({ timeout: 60000 });
  await layOut.click();
  await page.getByText(/Print readiness/).first().waitFor({ timeout: 120000 });
  // Let the page thumbnails load.
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/book.png` });

  await page.goto(`${BASE}/books/${id}/edit`);
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
  // Spread 1 is the title page; step to a photo spread.
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next spread' }).click();
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/editor.png` });

  console.log('book', id);
  console.log('errors', JSON.stringify(errors));
  await browser.close();
})().catch(async (e) => {
  console.error(String(e).slice(0, 300));
  await page?.screenshot({ path: `${OUT}/fail.png`, fullPage: true });
  console.log('at', page?.url());
  process.exit(1);
});
