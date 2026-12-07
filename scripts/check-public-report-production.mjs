import {strict as assert} from 'node:assert';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';

const origin = 'https://missingalert.kr';
const output = 'artifacts/public-report-cards/production';
const manifest = JSON.parse(await readFile(`${output}/release-manifest.json`, 'utf8'));
await mkdir(output, {recursive: true});
const checks = [];
const record = (name, detail) => checks.push({name, passed: true, detail});
const feedResponse = await fetch(`${origin}/api/v2/explore/reports?west=124&south=33&east=132&north=39.5&zoom=7&limit=200`);
assert.equal(feedResponse.status, 200);
const feed = await feedResponse.json();
assert.equal(feed.success, true);
for (const item of feed.items) {
  assert.ok(Object.hasOwn(item, 'publicPerson'), 'new person projection must be deployed');
  assert.ok(Array.isArray(item.media), 'approved media projection must be deployed');
  assert.ok(['approved', 'forwarded', 'confirmed'].includes(item.publicStatus));
  for (const field of ['ownerUid', 'rawText', 'contact', 'exactLocation']) assert.equal(Object.hasOwn(item, field), false);
}
record('live-public-api', {count: feed.items.length, withPerson: feed.items.filter(item => item.publicPerson).length, withMedia: feed.items.filter(item => item.media.length).length});
const index = await (await fetch(`${origin}/?release-check=${Date.now()}`)).text();
for (const asset of manifest.hostingAssets.entrypoints) assert.ok(index.includes(asset), `live bundle mismatch: ${asset}`);
record('hosting-bundle', manifest.hostingAssets.entrypoints);

const browser = await chromium.launch({headless: true});
let completed = false;
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({viewport: {width, height: 1000}, serviceWorkers: 'block'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && /Google Maps JavaScript API error/.test(message.text())) errors.push(message.text());
    });
    // Keep this smoke read-only and avoid adding synthetic analytics events.
    await page.route(/google-analytics\.com|firebaseinstallations\.googleapis\.com|fcmregistrations\.googleapis\.com/, route => route.abort());
    await page.route('**/api/**', route => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.fulfill({json: {success: true}}));
    await page.goto(`${origin}/reports/public`, {waitUntil: 'domcontentloaded'});
    await page.locator('h1').waitFor();
    const closeAnnouncement = page.getByRole('button', {name: '공지 닫기', exact: true});
    await closeAnnouncement.waitFor({timeout: 5000}).catch(() => undefined);
    for (let index = 0; index < 10 && await closeAnnouncement.isVisible(); index++) await closeAnnouncement.click();
    if (feed.items.length) {
      await page.locator('.c-public-report-card').first().waitFor();
      assert.equal(await page.locator('.c-public-report-card').count(), feed.items.length);
      assert.equal(await page.locator('.c-public-report-card__badge').count(), feed.items.length);
      assert.ok((await page.locator('.c-public-report-card__badge').allTextContents()).every(text => text === '사용자 제보'));
      const report = feed.items[0];
      const card = page.locator('.c-public-report-card').first();
      assert.equal(await card.locator('h3').innerText(), report.publicPerson?.name || '이름 미입력');
      assert.ok((await card.innerText()).includes(report.publicDescription));
      assert.ok((await card.innerText()).includes(report.publicLocationText));
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({path: `${output}/live-reports-${width}.png`});
      await card.getByRole('button', {name: /지도에서 보기/}).click();
      await page.waitForURL(url => url.pathname === '/map' && url.searchParams.get('publicReportId') === report.id);
      const popup = page.locator('.gm-style-iw .c-public-report-card');
      await popup.waitFor({timeout: 45000});
      assert.equal(await popup.locator('.c-public-report-card__badge').innerText(), '사용자 제보');
      assert.ok((await popup.innerText()).includes(report.publicDescription));
      await page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => undefined);
      await page.screenshot({path: `${output}/live-map-${width}.png`});
      record(`live-report-map-${width}`, {count: feed.items.length, badge: true, detailsMatchPublicApi: true});
    } else {
      await page.getByText('조건에 맞는 공개 제보가 없습니다').waitFor();
      record(`live-empty-state-${width}`, {count: 0});
    }
    await page.goto(origin, {waitUntil: 'domcontentloaded'});
    await page.locator('#dashboard-public-reports').waitFor();
    if (feed.items.length) {
      await page.locator('#dashboard-public-reports .c-public-report-card').first().waitFor();
      assert.equal(await page.locator('#dashboard-public-reports .c-public-report-card').count(), Math.min(3, feed.items.length));
    }
    const dimensions = await page.evaluate(() => ({viewport: innerWidth, content: document.documentElement.scrollWidth}));
    assert.ok(dimensions.content <= dimensions.viewport, 'horizontal overflow');
    await page.screenshot({path: `${output}/live-home-${width}.png`});
    assert.deepEqual(errors, [], 'uncaught browser errors');
    record(`live-home-${width}`, {noHorizontalOverflow: true, uncaughtErrors: errors.length});
    await context.close();
  }
  completed = true;
} finally {
  await browser.close();
  await writeFile(`${output}/live-checks.json`, JSON.stringify({success: completed, origin, checkedAt: new Date().toISOString(), checks}, null, 2));
}
console.log(JSON.stringify({success: true, origin, checks}, null, 2));
