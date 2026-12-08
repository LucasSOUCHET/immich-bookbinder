// Year-in-review flow: wizard -> create -> review panel -> rename a trip.
// Runs inside the bookbinder image (see run.sh drive); PW, BASE and OUT come from the env.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain CommonJS, run by node in the image
const { chromium } = require(process.env.PW);
const { BASE, OUT } = process.env;
let page;
(async () => {
  const browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.request.post(`${BASE}/api/auth/login`, { data: { password: 'localtest' } });
  await page.goto(`${BASE}/new`);
  await page.getByRole('radio', { name: /Year in review/ }).click();
  await page.getByRole('group', { name: 'Key people' }).waitFor();
  await page.getByLabel('Year').selectOption('2026');
  await page.getByRole('group', { name: 'Key people' }).getByRole('checkbox', { name: 'Kevin' }).check();
  await page.getByRole('group', { name: 'Also in the book' }).getByRole('checkbox', { name: 'Sam' }).check();
  await page.screenshot({ path: `${OUT}/1-wizard.png`, fullPage: true });
  await page.getByRole('button', { name: /Create/ }).click();
  await page.waitForURL(/\/review/);
  // The Trips group renders before the gather ends ("No trip found"); wait for a real trip row.
  const trips = page.getByRole('group', { name: 'Trips' });
  await trips.getByRole('checkbox', { name: /^Include / }).first().waitFor({ timeout: 90000 });
  const panel = page.locator('.retro-panel');
  await panel.screenshot({ path: `${OUT}/2-panel.png` });
  const title = trips.getByLabel(/^Title of /).first();
  await title.fill('Renamed trip');
  await title.blur();
  await trips.getByLabel('Title of Renamed trip').waitFor({ timeout: 60000 });
  await page.waitForTimeout(3000); // let the re-run repaint the grid
  await page.screenshot({ path: `${OUT}/3-review.png`, fullPage: true });
  console.log('url', page.url());
  console.log('errors', JSON.stringify(errors));
  await browser.close();
})().catch(async (e) => {
  console.error(String(e).slice(0, 300));
  await page?.screenshot({ path: `${OUT}/fail.png`, fullPage: true });
  console.log('at', page?.url());
  process.exit(1);
});
