const {test, expect} = require('@playwright/test');

const reports = [
  {
    id: 'user-person-1', kind: 'report', caseId: '', reportType: 'new_case_lead',
    publicPerson: {name: '테스트 인물', age: 32, gender: 'female', missingDate: '2026-10-15', clothing: '노란색 외투, 검정 바지', characteristics: '짧은 머리, 안경 착용'},
    occurredAt: '2026-10-17T02:00:00Z', publicDescription: '버스 정류장에서 공원 방향으로 걸어가는 모습을 보았습니다.',
    publicLocationText: '서울특별시 중구', publicLocation: {lat: 37.56, lng: 126.98}, publicRadiusM: 500,
    publicStatus: 'approved', sourceLabel: '사용자 제보 · 운영 검토 완료', href: '/map?publicReportId=user-person-1',
    media: [{id: 'photo', mediaType: 'image', url: 'http://127.0.0.1:4173/test-report-photo.svg'}],
  },
  {
    id: 'legacy-person-2', kind: 'report', caseId: 'official-case', reportType: 'sighting',
    occurredAt: '2026-10-16T02:00:00Z', publicDescription: '회색 상의를 입은 유사 인물을 보았다는 기존 제보입니다.',
    publicLocationText: '부산광역시 해운대구', publicLocation: {lat: 35.16, lng: 129.16}, publicRadiusM: 1000,
    publicStatus: 'confirmed', sourceLabel: '사용자 제보 · 관계기관 확인', href: '/missing/official-case',
  },
];

test.beforeEach(async ({page}) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/test-report-photo.svg') return route.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="120"><rect width="96" height="120" fill="#e2e8f0"/><circle cx="48" cy="38" r="19" fill="#64748b"/><path d="M14 110V90a34 34 0 0 1 68 0v20" fill="#64748b"/></svg>'});
    if (url.pathname.startsWith('/api/')) {
      let json = {success: true, items: [], total: 0, summaries: [], latestItems: [], page: {hasMore: false}};
      if (url.pathname === '/api/config/ui') json = {success: true, schemaVersion: 1, flags: {
        dashboard_v2_enabled: true, mobile_nav_v2_enabled: true, unified_explorer_enabled: true,
        reports_map_layer_enabled: true, reports_public_timeline_enabled: true,
      }};
      if (url.pathname === '/api/safe182/missing-persons') json = {result: '00', list: [], totalCount: 0, capped: false};
      if (url.pathname === '/api/v2/explore/reports') json = {success: true, items: reports, total: reports.length, capped: false};
      return route.fulfill({json});
    }
    if (url.hostname !== '127.0.0.1') return route.abort();
    return route.continue();
  });
});

for (const width of [360, 768, 1440]) {
  test(`${width}px: report identity, badge, search and map navigation`, async ({page}) => {
    await page.setViewportSize({width, height: 1000});
    await page.goto('/reports/public');
    const cards = page.locator('.c-public-report-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.first().getByRole('heading', {name: '테스트 인물'})).toBeVisible();
    await expect(cards.first().getByText('사용자 제보', {exact: true})).toBeVisible();
    await expect(cards.first().getByText('32세 · 여성')).toBeVisible();
    await expect(cards.last().getByRole('heading', {name: '이름 미입력'})).toBeVisible();
    await expect(cards.first().locator('img')).toBeVisible();
    const dimensions = await page.evaluate(() => ({width: innerWidth, scroll: document.documentElement.scrollWidth}));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
    await page.screenshot({path: `artifacts/public-report-cards/reports-${width}.png`, fullPage: true});
    await page.getByRole('textbox', {name: '공개 제보 검색'}).fill('노란색');
    await expect(cards).toHaveCount(1);
    const openMap = cards.first().getByRole('button', {name: '테스트 인물 제보 지도에서 보기'});
    await openMap.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/map\?publicReportId=user-person-1/);
    await expect(page.locator('.f-explore-workspace')).toHaveAttribute('data-view', 'map');
  });
}

test('home and explorer show the same report and open its map selection', async ({page}) => {
  await page.goto('/');
  const homeCard = page.locator('#dashboard-public-reports .c-public-report-card').first();
  await expect(homeCard.getByRole('heading', {name: '테스트 인물'})).toBeVisible();
  const disclosure = homeCard.locator('summary');
  const description = homeCard.getByText(reports[0].publicDescription);
  await expect(description).toBeHidden();
  await disclosure.press('Enter');
  await expect(description).toBeVisible();
  await expect(homeCard.getByText(reports[0].publicPerson.clothing)).toBeVisible();
  await disclosure.press('Space');
  await expect(description).toBeHidden();
  await homeCard.getByRole('button', {name: /지도에서 보기/}).click();
  await expect(page).toHaveURL(/publicReportId=user-person-1/);
  await page.goto('/map?view=list');
  const explorerCard = page.locator('.f-public-report-list .c-public-report-card').first();
  await expect(explorerCard.getByText('사용자 제보', {exact: true})).toBeVisible();
  await explorerCard.getByRole('button', {name: /지도에서 보기/}).click();
  await expect(page).toHaveURL(/publicReportId=user-person-1/);
  await expect(page.locator('.f-explore-workspace')).toHaveAttribute('data-view', 'map');
});
