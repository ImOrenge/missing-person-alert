import {strict as assert} from 'node:assert';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '@playwright/test';

const live = process.argv.includes('--live');
const origin = live ? 'https://missingalert.kr' : String(process.env.NEPAL_FLOOD_CHECK_ORIGIN || 'http://127.0.0.1:4173');
const artifactDir = path.resolve('artifacts', 'nepal-flood');
await mkdir(artifactDir, {recursive: true});

const fixture = {
  success: true,
  visible: true,
  event: {
    id: 'nepal-rasuwa-flood-2026', title: '네팔 라수와·보테코시 홍수', countryCode: 'NP', hazard: 'flood', provisional: true, status: 'active',
    lastOfficialUpdateAt: '2026-08-28T06:15:00.000Z', lastCheckedAt: '2026-08-28T06:15:00.000Z',
    metrics: [
      {key: 'death', value: 489, measure: 'dead', asOf: null, verifiedAt: '2026-08-28T06:15:00.000Z', source: {agency: '네팔 경찰', title: '공식 공지', url: 'https://nepalpolice.gov.np/news/10264/'}},
      {key: 'missing', value: null, measure: 'missing', asOf: null, verifiedAt: null, source: null},
      {key: 'injured', value: null, measure: 'injured', asOf: null, verifiedAt: null, source: null},
      {key: 'assisted', value: null, measure: 'rescued', asOf: null, verifiedAt: null, source: null},
    ],
    combinedSummary: {
      title: '중·네팔 국경권 최신 공식 발표 종합', derived: true, method: 'non_overlapping_jurisdiction_sum_without_partial_subtotals',
      metrics: [
        {key: 'death', value: 492, measure: 'dead', completeness: 'all_published_jurisdictions', derived: true, components: [
          {jurisdiction: 'NP', value: 489, asOf: null, verifiedAt: '2026-08-28T06:15:00.000Z', source: {agency: '네팔 경찰', title: '공식 공지', url: 'https://nepalpolice.gov.np/news/10264/'}},
          {jurisdiction: 'CN-XZ', value: 3, asOf: '2026-08-27T03:15:00.000Z', verifiedAt: '2026-08-28T06:15:00.000Z', source: {agency: '중국 티베트 자치구 인민정부', title: '공식 발표', url: 'https://www.xizang.gov.cn/xwzx_406/bmkx/202608/t20260827_555415.html'}},
        ]},
        {key: 'missing', value: 558, measure: 'missing', completeness: 'known_minimum', derived: true, components: [{jurisdiction: 'CN-XZ', value: 558, asOf: '2026-08-27T03:15:00.000Z', verifiedAt: '2026-08-28T06:15:00.000Z', source: {agency: '중국 티베트 자치구 인민정부', title: '공식 발표', url: 'https://www.xizang.gov.cn/xwzx_406/bmkx/202608/t20260827_555415.html'}}]},
        {key: 'injured', value: null, measure: 'injured', completeness: 'unavailable', derived: true, components: []},
        {key: 'rescued', value: 2, measure: 'rescued', derived: false, jurisdiction: 'CN-XZ', asOf: '2026-08-27T03:15:00.000Z', verifiedAt: '2026-08-28T06:15:00.000Z', source: {agency: '중국 티베트 자치구 인민정부', title: '공식 발표', url: 'https://www.xizang.gov.cn/xwzx_406/bmkx/202608/t20260827_555415.html'}},
        {key: 'evacuated', value: 499, measure: 'evacuated', derived: false, jurisdiction: 'CN-XZ', asOf: '2026-08-27T13:52:21.000Z', verifiedAt: '2026-08-28T06:15:00.000Z', source: {agency: '중국 신화통신', title: '공식 발표', url: 'https://www.news.cn/local/20260827/e5e2379cf38f444eb0612bc42670a314/c.html'}},
      ],
    },
    sourceFeed: {title: 'Nepal Disaster Update Live', url: 'https://nepaldisasterupdatelive.nxtimaginelabs.com/feed.xml', role: 'discovery_only'},
  },
};

const browser = await chromium.launch({headless: true});
const results = [];
try {
  for (const viewport of [{name: 'desktop', width: 1440, height: 1100, columns: 4}, {name: 'mobile', width: 390, height: 844, columns: 2}]) {
    const context = await browser.newContext({viewport: {width: viewport.width, height: viewport.height}, serviceWorkers: 'block'});
    const page = await context.newPage();
    if (!live) {
      await page.route('**/api/config/ui', (route) => route.fulfill({contentType: 'application/json', body: JSON.stringify({success: true, flags: {nepal_flood_statistics_enabled: true}})}));
      await page.route('**/api/public/disasters/nepal-rasuwa-flood-2026', (route) => route.fulfill({contentType: 'application/json', body: JSON.stringify(fixture)}));
    }
    await page.goto(`${origin}/`, {waitUntil: 'domcontentloaded', timeout: 30_000});
    const card = page.locator('.f-nepal-flood-stats');
    await card.waitFor({state: 'visible', timeout: 20_000});
    await page.locator('.f-nepal-flood-stats[data-nepal-flood-statistics-state="active"]').waitFor({state: 'visible', timeout: 20_000});
    await page.getByText('492명', {exact: true}).waitFor({state: 'visible', timeout: 20_000});
    await page.locator('.f-nepal-flood-stats__metric').first().waitFor({state: 'visible'});
    assert.equal(await page.locator('#dashboard-search + .f-nepal-flood-stats').count(), 1, 'card must immediately follow search hero');
    assert.equal(await page.locator('.f-nepal-flood-stats__metric').count(), 4);
    assert.match(await card.innerText(), /492명/);
    assert.match(await card.innerText(), /최소 558명/);
    assert.match(await card.innerText(), /구조 2명 · 대피 499명/);
    const link = page.locator('.f-nepal-flood-stats__source').first();
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await link.getAttribute('target'), '_blank');
    const template = await page.locator('.f-nepal-flood-stats__metrics').evaluate((element) => getComputedStyle(element).gridTemplateColumns);
    assert.equal(template.split(' ').length, viewport.columns);
    const dismissAnnouncements = page.getByText('오늘 하루 보지 않기', {exact: true});
    for (let index = 0; index < 5 && await dismissAnnouncements.isVisible().catch(() => false); index += 1) {
      await dismissAnnouncements.click();
      await page.waitForTimeout(100);
    }
    await page.evaluate(() => document.querySelector('.f-nepal-flood-stats')?.scrollIntoView({block: 'center'}));
    await page.waitForTimeout(150);
    await page.screenshot({path: path.join(artifactDir, `${live ? 'live' : 'local'}-${viewport.name}.png`), fullPage: false});
    results.push({viewport: viewport.name, columns: viewport.columns, state: await card.getAttribute('data-nepal-flood-statistics-state')});
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({origin, live, results}, null, 2));
