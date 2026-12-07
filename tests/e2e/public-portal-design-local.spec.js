const { test, expect } = require('@playwright/test');
const {auditTextContrast} = require('../helpers/public-portal-contrast');

const flags = {
  dashboard_v2_enabled: true, mobile_nav_v2_enabled: true, unified_search_enabled: true,
  unified_explorer_enabled: true, reports_map_layer_enabled: true, case_detail_v2_enabled: true,
  reporting_flow_v2_enabled: true, reports_submission_enabled: true, reports_media_enabled: true,
  reports_admin_enabled: true, reports_public_timeline_enabled: true,
  public_statistics_enabled: true, public_impact_enabled: true, case_source_trace_enabled: true,
};
const cases = [
  { id: 'design-child', name: '김○○', age: 12, currentAge: 12, gender: 'M', type: 'missing_child', status: 'active', missingDate: '2026-10-15', location: {lat: 37.56, lng: 126.98, address: '서울특별시 중구'}, description: '파란색 외투', source: 'api' },
  { id: 'design-adult', name: '이○○', age: 37, currentAge: 37, gender: 'F', type: 'runaway', status: 'active', missingDate: '2026-10-14', location: {lat: 35.16, lng: 129.16, address: '부산광역시 해운대구'}, description: '회색 상의', source: 'api' },
];
const searchItem = { id: 'design-child', kind: 'case', title: '김○○ · 서울특별시 중구', summary: '파란색 외투를 착용한 공개 수색 정보입니다.', sourceLabel: '경찰청 안전Dream', regionLabel: '서울특별시', statusLabel: '현재 수색 중', href: '/map?personId=design-child' };

test.beforeEach(async ({ page }) => {
  // Keep browser checks local, including background Firebase/analytics writes.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort();
  });
  await page.route(/firestore\.googleapis\.com|google-analytics\.com|firebaseinstallations\.googleapis\.com|fcmregistrations\.googleapis\.com/, route => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async route => {
    const pathname = new URL(route.request().url()).pathname;
    let json = {success:true, items:[], total:0, summaries:[], latestItems:[], nextCursor:null};
    if (pathname === '/api/config/ui') json = {success:true, schemaVersion:1, flags};
    if (pathname === '/api/safe182/missing-persons') json = {result:'00', list:cases, totalCount:2, capped:false};
    if (pathname === '/api/search/query') {
      const request = route.request().postDataJSON();
      const items = request.q === '빈결과' ? [] : [searchItem];
      json = {success:true, provider:'firestore-fallback', items, total:items.length, capped:false};
    }
    if (pathname === '/api/search/suggestions') json = {success:true, suggestions:[]};
    if (pathname === '/api/news') json = {success:true, items:[], page:{hasMore:false}};
    await route.fulfill({json});
  });
});

for (const viewport of [
  {name:'small-mobile',width:360,height:800}, {name:'mobile',width:390,height:844},
  {name:'tablet',width:768,height:1024}, {name:'small-desktop',width:1024,height:768},
  {name:'desktop',width:1440,height:900},
]) {
  test(`${viewport.name}: public pages preserve headings, layout and navigation`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [name,url] of [
      ['home','/'], ['search','/search?q=김○○'], ['map','/map?view=list'],
      ['reports','/reports/public'], ['community','/community'], ['news','/news'],
      ['statistics','/statistics'], ['impact','/impact'], ['data','/about/data'],
      ['privacy','/privacy'], ['profile','/profile'], ['own-reports','/reports'],
      ['alerts','/alerts'], ['admin','/admin'], ['new-report','/reports/new'],
    ]) {
      await page.goto(url, {waitUntil:'domcontentloaded'});
      if (name === 'search') await expect(page.getByText('검색 결과 1건')).toBeVisible();
      await expect(page.locator('.c-app-header')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveCount(1);
      const dimensions = await page.evaluate(() => ({width:innerWidth,scroll:document.documentElement.scrollWidth}));
      expect(dimensions.scroll, url).toBeLessThanOrEqual(dimensions.width);
      await page.screenshot({path:`${process.env.PORTAL_DESIGN_SCREEN_DIR || 'artifacts/design-refactor/screens'}/${name}-${viewport.name}.png`});
      if (name === 'privacy' || name === 'data') {
        const targets = await page.locator('.c-reading-nav a').evaluateAll(links => links.map(link => ({href:link.getAttribute('href'),exists:Boolean(document.getElementById(link.hash.slice(1)))})));
        expect(targets.length).toBeGreaterThan(0);
        expect(targets.every(target => target.exists), `${url}: document navigation targets`).toBe(true);
      }
    }
    expect(errors).toEqual([]);
  });
}

test('public search pages retain their metadata and crawlable links after React loads', async ({page}) => {
  const metadata = require('../../frontend/src/app-routing/public-metadata.json');
  await page.setViewportSize({width:390,height:844});
  for (const [path, entry] of Object.entries(metadata)) {
    // Reproduce Hosting rewrites when using the local SPA fallback server.
    if (path !== '/') {
      await page.route(url => url.pathname === path, route => route.fulfill({
        path: require('node:path').resolve(__dirname, '../../frontend/build/landing' + path.replaceAll('/', '-') + '.html'),
        contentType: 'text/html; charset=utf-8',
      }));
    }
    await page.goto(path + '?utm_term=example&gclid=example');
    await expect(page.locator('.c-app-header')).toBeVisible();
    await expect(page).toHaveURL(url => url.pathname === path && !url.search);
    await expect(page).toHaveTitle(entry.title);
    await expect(page.locator('h1')).toHaveText(entry.heading);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://missingalert.kr' + path);
    await expect(page.locator('meta[name=description]')).toHaveAttribute('content', entry.description);
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /^index,follow/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', entry.ogTitle || entry.title);
    await expect(page.locator('#public-page-schema')).toHaveCount(1);
    if (path === '/') {
      await expect(page.locator('.home-directory a[href^="/missing/region/"]')).toHaveCount(17);
      await expect(page.locator('a[href="/missing/design-child"]')).toBeVisible();
    }
    if (path === '/alerts') await expect(page.getByRole('button', {name:'로그인하고 알림 설정'})).toBeVisible();
  }
});

test('home search carries region, restores browser history and supports empty results', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', {name:'검색어',exact:true}).fill('김○○');
  await page.getByRole('combobox', {name:'지역',exact:true}).selectOption('서울특별시');
  await page.getByRole('button',{name:'검색',exact:true}).click();
  await expect(page).toHaveURL(/region=/);
  await expect(page.locator('#public-page-schema')).toHaveCount(0);
  await expect(page.getByRole('textbox',{name:'지역 필터'})).toHaveValue('서울특별시');
  await expect(page.getByRole('link',{name:/김○○ · 서울특별시 중구/})).toBeVisible();
  await page.getByRole('combobox',{name:'이름, 지역, 인상착의 검색'}).fill('빈결과');
  await page.getByRole('button',{name:'검색',exact:true}).click();
  await expect(page.getByText('조건에 맞는 공개 정보가 없습니다.')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('combobox',{name:'이름, 지역, 인상착의 검색'})).toHaveValue('김○○');
  await expect(page.getByRole('link',{name:/김○○ · 서울특별시 중구/})).toBeVisible();
});

test('public reporting actions open an unbound report without a spurious case identifier', async ({page}) => {
  for (const [url, section] of [['/', '.f-dashboard-help'], ['/', '#dashboard-actions'], ['/reports/public', '.c-empty-state']]) {
    await page.goto(url);
    await page.locator(section).getByRole('button', {name:/제보하기/}).click();
    await expect(page).toHaveURL(/\/reports\/new$/);
  }
});

test('mobile full menu and login dialog support keyboard focus and dismissal', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/profile');
  const menu = page.getByRole('button',{name:'메뉴 열기'});
  await menu.click();
  await expect(page.getByRole('navigation',{name:'모바일 전체 메뉴'}).getByRole('link',{name:'실종자 허브'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.getByRole('navigation',{name:'모바일 주요 메뉴'})).toBeVisible();
  const login = page.getByRole('button',{name:'로그인',exact:true}).last();
  await login.click();
  const dialog = page.getByRole('dialog',{name:'로그인'});
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(node=>node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => dialog.evaluate(node=>node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(login).toBeFocused();
});

test('public text keeps readable contrast on flat surfaces', async ({page}) => {
  const results=[];
  for (const url of ['/', '/search?q=김○○', '/map?view=list', '/statistics', '/impact', '/about/data', '/privacy', '/reports/public', '/community', '/news', '/profile', '/reports', '/alerts', '/admin', '/reports/new']) {
    await page.goto(url);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByText('화면을 불러오고 있습니다.',{exact:true})).toHaveCount(0);
    results.push({url,...await page.evaluate(auditTextContrast)});
  }
  const fs=require('node:fs');
  fs.mkdirSync('artifacts/design-refactor',{recursive:true});
  fs.writeFileSync('artifacts/design-refactor/text-contrast.json',JSON.stringify(results,null,2));
  expect(results.flatMap(result=>result.failures.map(failure=>({url:result.url,...failure})))).toEqual([]);
});

test('search error can be retried without losing the entered conditions', async ({page}) => {
  let attempts=0;
  await page.route('**/api/search/query', route => {
    attempts++;
    return attempts===1
      ? route.fulfill({status:503,json:{error:'검색 결과를 불러오지 못했습니다.'}})
      : route.fulfill({json:{success:true,provider:'firestore-fallback',items:[searchItem],total:1,capped:false}});
  });
  await page.goto('/search?q=김○○&region=서울특별시');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button',{name:'다시 시도',exact:true}).click();
  await expect(page.getByText('검색 결과 1건')).toBeVisible();
  await expect(page.getByRole('textbox',{name:'지역 필터'})).toHaveValue('서울특별시');
  expect(attempts).toBe(2);
});

test('enlarged desktop reflow and forced colors retain navigation and input', async ({page}) => {
  // 720 CSS pixels represent the layout space of a 1440px desktop at 200% zoom.
  await page.setViewportSize({width:720,height:450});
  await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
  await page.goto('/');
  await expect(page.getByRole('textbox',{name:'검색어',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'메뉴 열기'}).click();
  await expect(page.getByRole('navigation',{name:'모바일 전체 메뉴'})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('textbox',{name:'검색어',exact:true}).focus();
  expect(await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle)).not.toBe('none');
  expect(await page.evaluate(()=>getComputedStyle(document.body).forcedColorAdjust)).toBe('auto');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(720);
  await page.screenshot({path:'artifacts/design-refactor/screens/reflow-forced-colors.png'});
});

test('direct public case survives default filters, reload and browser history', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/map?personId=design-adult');
  const sheet = page.locator('.f-explore-sheet');
  await expect(sheet).toContainText('이○○');
  await page.reload();
  await expect(sheet).toContainText('이○○');
  await page.getByRole('button',{name:'지도 조건 해제'}).click();
  await sheet.getByRole('button',{name:'목록으로 돌아가기'}).click();
  const query = page.getByRole('textbox',{name:'현재 결과에서 검색'});
  await query.fill('부산');
  await page.locator('.f-explore-stage__list').getByRole('button',{name:/이○○/}).click();
  await expect(sheet).toContainText('이○○');
  await page.goBack();
  await expect(query).toHaveValue('부산');
  await expect(page.locator('.f-explore-stage')).toHaveAttribute('data-view','list');
  await expect(page.locator('.f-explore-views').getByRole('button',{name:'지도',exact:true})).toBeVisible();
  await page.goto('/map?personId=not-in-snapshot');
  await expect(page.getByRole('link',{name:'공개 상태 확인'})).toBeVisible();
  await expect(sheet).not.toContainText('이○○');
});

test('home region persists only the chosen district and offers local cases without loading a map', async ({page}) => {
  await page.setViewportSize({width:320, height:640});
  const requests = [];
  await page.route('**/api/home/region', route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{success:true,districts:['중구'],total:3,order:'firstIngested',
      items:[1,2,3].map(id => ({id:String(id),name:'예시'+id,region:'서울특별시 중구',missingDate:'2026-10-01',
        href:'/missing/example-'+id,photoUrl:'/api/public/case-photo/example-'+id}))}});
  });
  await page.route('**/api/public/case-photo/example-*', route => route.fulfill({status:404}));
  await page.goto('/');
  const panel = page.locator('.home-interest');
  await panel.getByRole('button',{name:'내 관심 지역 선택'}).click();
  expect(requests).toHaveLength(0);
  await panel.getByLabel('시·도').selectOption('seoul');
  await panel.getByLabel('시·군·구').selectOption('중구');
  await panel.getByRole('button',{name:'관심 지역 저장'}).click();
  await expect(panel.getByRole('heading')).toHaveText('서울특별시 중구 공개 수색');
  await page.reload();
  await expect(panel.getByRole('img',{name:'사진 없음'})).toHaveCount(3);
  expect(requests.at(-1)).toEqual({region:'seoul',district:'중구'});
  await expect(panel.getByRole('link',{name:'서울특별시 알림 설정'})).toHaveAttribute('href','/alerts?region=seoul');
  const href = await panel.getByRole('link',{name:'지역 전체 보기'}).getAttribute('href');
  expect(new URL(href,page.url()).searchParams.get('region')).toBe('서울특별시 중구');
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:800});
    if (process.env.PORTAL_DESIGN_SCREEN_DIR) await page.screenshot({path:process.env.PORTAL_DESIGN_SCREEN_DIR+'/home-region-'+width+'.png'});
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.getByRole('button',{name:'지도 미리보기 불러오기'}).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button',{name:'지도 미리보기 불러오기'})).toBeVisible();
  await panel.getByRole('button',{name:'내 관심 지역 변경'}).click();
  await panel.getByRole('button',{name:'저장 해제'}).click();
  await page.reload();
  await expect(panel.getByRole('button',{name:'내 관심 지역 선택'})).toBeVisible();
  await expect(panel.locator('li')).toHaveCount(0);
});

test('home keeps the first case visible and links the correct report', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const first = page.locator('.f-type-hub__case > button').first();
  await expect(first).toBeVisible();
  const type = page.locator('.f-type-hub__select');
  await expect(type).toHaveValue('all');
  await expect(page.locator('.f-type-hub__case')).toHaveCount(2);
  await expect(page.locator('.f-dashboard-entry a[href="tel:112"]')).toBeVisible();
  await expect(page.getByRole('button',{name:'지도 찾기',exact:true})).toBeVisible();
  await type.selectOption('runaway');
  await expect(first).toContainText('이○○');
  await expect(page.locator('#dashboard-mini-map')).toContainText('이○○');
  await type.selectOption('all');
  await expect(first).toContainText('김○○');
  for (const [width,height] of [[320,640],[390,844]]) {
    await page.setViewportSize({width,height});
    const card=await first.boundingBox();
    const nav=await page.getByRole('navigation',{name:'모바일 주요 메뉴'}).boundingBox();
    expect(card.y+card.height).toBeLessThanOrEqual(nav.y);
  }
  await first.click();
  await page.getByRole('button',{name:'이 사건 제보',exact:true}).click();
  await expect(page).toHaveURL(/reports\/new\?personId=design-child$/);
  await page.keyboard.press('Escape');
  await expect(page.getByText(/승인 후 실종자 정보, 본문, 주소가 공개될 수 있습니다/)).toBeVisible();
  await page.getByRole('navigation',{name:'모바일 주요 메뉴'}).getByRole('button',{name:'제보',exact:true}).click();
  await expect(page).toHaveURL(/reports\/new$/);
});

test.describe('home side panels', () => {
  const regions = ['서울특별시', '부산광역시', '인천광역시', '광주광역시', '대전광역시',
    '울산광역시', '세종특별자치시', '강원특별자치도', '제주특별자치도'];
  const types = ['missing_child', 'runaway', 'disabled', 'dementia', 'facility', 'unknown'];
  const sample = regions.map((region, index) => ({
    ...cases[0], id: `side-${index}`, name: `예시${index + 1}`, type: types[index % types.length],
    location: {...cases[0].location, address: region + ' 가상지역'},
  }));
  test.beforeEach(async ({page}) => {
    await page.route(/\/api\/safe182\/missing-persons(?:\?|$)/, route => route.fulfill({
      json: {result: '00', list: sample, totalCount: sample.length, capped: false},
    }));
  });

  for (const expanded of [false, true]) {
    test(`sticky panels stop before lower content while scrolling (expanded=${expanded})`, async ({page}) => {
      await page.setViewportSize({width: 1440, height: 900});
      await page.goto('/');
      const region = page.locator('#dashboard-region');
      await expect(region.locator('li button')).toHaveCount(7);
      if (expanded) {
        await region.locator('[aria-controls="home-region-list"]').click();
        await expect(region.locator('li button')).toHaveCount(regions.length);
      }
      await expect(page.locator('.home-support')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const samples = await page.locator('.home-board').evaluate(async board => {
        const rect = selector => board.querySelector(selector).getBoundingClientRect();
        const boundary = board.scrollTop + rect('#dashboard-actions').top - board.getBoundingClientRect().top;
        const positions = [0, 160, boundary - board.clientHeight / 2, boundary, board.scrollHeight, boundary - 200, 0];
        const results = [];
        for (const top of positions) {
          board.scrollTo({top, behavior: 'instant'});
          await new Promise(resolve => requestAnimationFrame(resolve));
          const actions = rect('#dashboard-actions');
          results.push({
            scroll: board.scrollTop,
            supportTop: rect('.home-support').top,
            leftGap: actions.top - rect('#dashboard-region').bottom,
            rightGap: actions.top - rect('.home-support').bottom,
          });
        }
        return results;
      });
      expect(samples[1].scroll).toBeGreaterThan(100);
      expect(Math.abs(samples[1].supportTop - samples[0].supportTop)).toBeLessThan(40);
      for (const sample of samples) {
        expect(Math.min(sample.leftGap, sample.rightGap), JSON.stringify(sample)).toBeGreaterThanOrEqual(-1);
      }
    });
  }

  for (const [width, height] of [[320, 640], [390, 844], [1199, 800], [1200, 800], [1440, 900], [1920, 1080]]) {
    test(`${width}px keeps search, cases and map clear of the panels`, async ({page}) => {
      await page.setViewportSize({width, height});
      await page.goto('/');
      const region = page.locator('.home-regions');
      const shortcuts = page.locator('.home-shortcuts');
      const first = page.locator('.f-type-hub__case > button').first();
      await expect(first).toBeVisible();
      await expect(region.locator('li button')).toHaveCount(7);
      await expect(page.locator('#dashboard-search input')).toBeInViewport();
      await expect(page.locator('.f-dashboard-entry a[href="tel:112"]')).toBeInViewport();
      await page.evaluate(() => document.fonts.ready);
      const search = await page.locator('#dashboard-search').boundingBox();
      const workspace = await page.locator('#dashboard-urgent').boundingBox();
      const map = await page.locator('#dashboard-mini-map').boundingBox();
      const card = await first.boundingBox();
      const left = await region.boundingBox();
      if (width >= 1200) {
        await expect(shortcuts).toBeVisible();
        const right = await shortcuts.boundingBox();
        expect(left.x + left.width).toBeLessThanOrEqual(Math.min(search.x, workspace.x) + 1);
        expect(right.x).toBeGreaterThanOrEqual(Math.max(search.x + search.width, workspace.x + workspace.width) - 1);
        expect(right.x + right.width).toBeLessThanOrEqual(width + 1);
        expect(left.y).toBeLessThan(height);
        expect(right.y).toBeLessThan(height);
        expect(card.x + card.width).toBeLessThanOrEqual(map.x + 1);
        expect(map.width).toBeGreaterThanOrEqual(300);
        expect(map.y).toBeLessThan(height);
        await expect(shortcuts.locator('a[href="/spotlight"]')).toBeInViewport();
      } else {
        await expect(shortcuts).toBeHidden();
        expect(left.y).toBeGreaterThanOrEqual(workspace.y + workspace.height - 1);
      }
      if (width < 768) {
        const nav = await page.getByRole('navigation', {name: '모바일 주요 메뉴'}).boundingBox();
        expect(card.y + card.height).toBeLessThanOrEqual(nav.y + 1);
        expect(map.y).toBeGreaterThanOrEqual(card.y + card.height - 1);
      }
      const overflow = () => page.evaluate(() => ['html', '.home-board', '#portal-main', '.home-regions',
        '.home-shortcuts', '#dashboard-urgent', '#dashboard-mini-map'].some(selector => {
        const element = document.querySelector(selector);
        return element && element.scrollWidth > element.clientWidth + 1;
      }));
      expect(await overflow()).toBe(false);
      const more = region.locator('button[aria-controls="home-region-list"]');
      await more.click();
      await expect(more).toHaveAttribute('aria-expanded', 'true');
      await expect(region.locator('li button')).toHaveCount(regions.length);
      expect(await overflow()).toBe(false);
      await more.press('Enter');
      await expect(more).toHaveAttribute('aria-expanded', 'false');
      await expect(region.locator('li button')).toHaveCount(7);
      await more.click();
      const last = region.locator('li button').last();
      const selectedRegion = await last.locator('span').first().innerText();
      expect(regions).toContain(selectedRegion);
      await last.click();
      await expect(page).toHaveURL(url => url.pathname === '/search' && url.searchParams.get('region') === selectedRegion);
      await expect(page.getByRole('textbox', {name: '지역 필터'})).toHaveValue(selectedRegion);
    });
  }
});

test('closed submission gate precedes login and keeps emergency contact available', async ({page}) => {
  await page.route('**/api/config/ui',r=>r.fulfill({json:{success:true,schemaVersion:1,flags:{...flags,reports_submission_enabled:false}}}));
  await page.goto('/reports/new');
  await expect(page.getByText('현재 온라인 제보를 받지 않습니다')).toBeVisible();
  await expect(page.locator('main a[href="tel:112"]').first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('direct entry renders each public tool instead of silently returning home', async ({page}) => {
  const pages = [
    ['/spotlight','장기 실종자'], ['/participate','시민 참여'],
    ['/participate/widget','홈페이지 위젯 만들기'], ['/display','디지털 실종자 게시판'],
    ['/flyer','QR 전단지 만들기'], ['/shares','공유 내역'], ['/accessibility','화면·음성 설정'],
  ];
  for (const width of [390,1280]) {
    await page.setViewportSize({width,height:844});
    for (const [url,title] of pages) {
      await page.goto(url);
      await expect(page.locator('h1'),url).toHaveText(title);
      await expect(page.locator('#dashboard-search')).toHaveCount(0);
    }
  }
});

test('mobile sheet supports touch selection, expansion and list return', async ({page,browserName}) => {
  test.skip(browserName !== 'chromium','Touch injection uses Chromium CDP');
  await page.setViewportSize({width:390,height:844});
  await page.goto('/map?view=list');
  await page.getByRole('button',{name:'지도 조건 해제'}).click();
  await page.locator('.f-explore-stage__list button[aria-pressed]').first().click();
  const sheet=page.locator('.f-explore-sheet');
  await expect(sheet).toContainText('김○○');
  const cdp=await page.context().newCDPSession(page);
  const drag=async (dx,dy)=>{
    const box=await sheet.locator('.f-explore-sheet__handle').boundingBox();
    const x=box.x+box.width/2, y=box.y+(dy?22:box.height-20);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(let i=1;i<=8;i++) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+dy*i/8}]});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await drag(-96,0);
  await expect(sheet).toContainText('이○○');
  await drag(0,-80);
  await expect(sheet.getByRole('link',{name:'이 사건 제보하기'})).toHaveAttribute('href','/reports/new?personId=design-adult');
  await drag(0,72);
  await expect(sheet).toHaveAttribute('data-level','1');
  await sheet.getByRole('button',{name:'목록으로 돌아가기'}).click();
  await expect(page.locator('.f-explore-stage__list button[aria-pressed=true]')).toContainText('이○○');
});

test('desktop menu keyboard navigation and login controls have accessible names', async ({page}) => {
  await page.setViewportSize({width:1280,height:800});
  await page.goto('/admin');
  const more=page.getByRole('button',{name:'더보기',exact:true});
  await more.press('ArrowDown');
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await page.getByRole('button',{name:'관리자 로그인'}).click();
  const dialog=page.getByRole('dialog',{name:'로그인'});
  await expect(dialog.getByLabel(/^이메일/)).toBeVisible();
  await expect(dialog.getByLabel(/^비밀번호/)).toBeVisible();
  await dialog.getByRole('button',{name:'닫기',exact:true}).click();
  await expect(dialog).toHaveCount(0);
});

test('mobile map opens first, filters official cases and searches without leaving the map', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/map');
  const stage = page.locator('.f-explore-stage');
  await expect(stage).toHaveAttribute('data-view','map');
  const filters = page.getByRole('button',{name:'필터',exact:true});
  await filters.click();
  const dialog = page.getByRole('dialog',{name:'공식 사건 필터'});
  await dialog.getByRole('button',{name:'전체 조건 선택'}).click();
  await dialog.getByLabel('실종 지역').selectOption({label:'부산광역시'});
  await dialog.getByRole('button',{name:'필터 적용'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.f-explore-count')).toContainText('1건');
  await filters.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(filters).toBeFocused();
  await page.getByRole('button',{name:'지도 조건 해제'}).click();
  await expect(page.locator('.f-explore-count')).toContainText('2건');
  const input = page.getByRole('textbox',{name:'현재 결과에서 검색'});
  await input.fill('없는이름');
  await expect(page.getByText(/일치하는 공식 사건이 없습니다/).first()).toBeVisible();
  await input.fill('부산');
  await input.press('Enter');
  await expect(page.locator('.f-explore-sheet')).toContainText('이○○');
  await page.getByRole('button',{name:'검색어 지우기'}).click();
  await expect(input).toHaveValue('');
  await expect(page.locator('.f-explore-count')).toContainText('2건');
});

test('mobile participation tools and data sections keep the current destination visible', async ({page}) => {
  await page.setViewportSize({width:320,height:640});
  await page.goto('/');
  await page.getByRole('button',{name:'시민 참여 바로가기'}).click();
  const tools=page.getByRole('navigation',{name:'시민 참여 도구'});
  await expect(tools.locator('[aria-current=page]')).toHaveText('안내');
  await tools.getByRole('link',{name:'전단지'}).click();
  await expect(tools.locator('[aria-current=page]')).toHaveText('전단지');
  const guide=page.locator('.ma-participation-guide');
  await guide.locator('summary').click();
  await expect(guide.locator('ol')).toBeVisible();
  await expect(guide.locator('li')).toHaveCount(3);
  await page.goto('/statistics');
  const data=page.getByRole('navigation',{name:'공공데이터',exact:true});
  await data.getByRole('link',{name:'출처와 방법'}).click();
  await expect(data.locator('[aria-current=page]')).toHaveText('출처와 방법');
  await expect(page.locator('footer a[href="tel:112"]')).toBeVisible();
});

for (const width of [390, 1200, 1440]) {
  test(`home lower sections at ${width}px keep navigation usable without partner ads`, async ({page}) => {
    const ads = [];
    page.on('request', request => {
      if (new URL(request.url()).hostname.endsWith('.coupang.com')) ads.push(request.url());
    });
    await page.setViewportSize({width, height: 850});
    await page.goto('/');
    const footer = page.locator('.home-footer');
    await footer.scrollIntoViewIfNeeded();
    await expect(page.locator('[data-ad-placement="dashboard_support_bottom"], .c-coupang-carousel')).toHaveCount(0);
    expect(ads).toEqual([]);
    await expect(footer.getByRole('link', {name:'QR 전단지'})).toHaveAttribute('href','/flyer');
    const box = selector => page.locator(selector).boundingBox();
    for (const [a,b] of [['.home-updates > section:first-child','.home-updates > section:last-child'],['.home-reports','#dashboard-news']]) {
      const [first, second] = await Promise.all([box(a),box(b)]);
      if (width >= 1200) {
        expect(Math.abs(first.y-second.y)).toBeLessThan(2);
        expect(first.x+first.width).toBeLessThan(second.x);
      } else {
        expect(first.y+first.height).toBeLessThan(second.y);
      }
    }
    await footer.getByRole('button',{name:'맨 위로'}).click();
    await expect(page.locator('#portal-main')).toBeFocused();
    await expect.poll(() => page.locator('.home-board').evaluate(el => el.scrollTop)).toBe(0);
  });
}

for (const width of [360, 1280]) {
  test(`unified search at ${width}px supports sorting, history, nearby regions and finder handoff`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    await page.route('**/api/search/query', route => {
      const {q, filters, page: number, sort} = route.request().postDataJSON();
      const empty = filters.region === '서울' && q === '빈결과';
      const item = {...searchItem, title: [filters.region, sort, number].join(' '), missingDate:'2026-10-15'};
      return route.fulfill({json:{
        success:true, provider:'firestore-fallback', items:empty ? [] : [item], total:empty ? 0 : 2,
        capped:true, page:{number, limit:1, hasMore:!empty && number === 1},
      }});
    });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/search?region=서울');
    await expect(page.getByRole('heading',{name:'서울 relevance 1'})).toBeVisible();
    await page.getByLabel('정렬',{exact:false}).selectOption('date');
    await expect(page.getByRole('heading',{name:'서울 date 1'})).toBeVisible();
    await page.getByRole('button',{name:'다음 페이지'}).click();
    await expect(page.getByRole('heading',{name:'서울 date 2'})).toBeVisible();
    await expect(page.getByRole('button',{name:'다음 페이지'})).toBeDisabled();
    await fits();
    await page.goBack();
    await expect(page.getByRole('heading',{name:'서울 date 1'})).toBeVisible();
    const query = page.getByRole('combobox',{name:'이름, 지역, 인상착의 검색'});
    await query.fill('빈결과');
    await query.press('Enter');
    const nearby = page.getByRole('region',{name:'인접 지역 검색'});
    await expect(nearby).toBeVisible();
    await expect(page.getByRole('link',{name:'경찰청 안전Dream',exact:true})).toHaveAttribute('href','https://www.safe182.go.kr/');
    await fits();
    await nearby.getByRole('button').first().click();
    await expect(page.getByRole('heading',{name:/date 1$/})).toBeVisible();
    await query.fill('파란 외투');
    await page.getByLabel('지역 필터').fill('서울 마포구');
    await page.getByRole('button',{name:'옷차림·특징으로 찾기'}).click();
    const finder = page.getByRole('region',{name:'공식 사건 찾기'});
    await expect(finder.getByRole('searchbox')).toHaveValue('파란 외투 마포구');
    await expect(finder.getByLabel('실종 지역')).toHaveValue('seoul');
    await fits();
  });
}

test('transparency page exposes live status, publication withdrawal and correction links', async ({page}) => {
  await page.route('**/api/public/sync-health', route => route.fulfill({json: {
    status: 'delayed', completeAt: '2026-11-15T03:00:00Z', message: '테스트 수집 지연',
  }}));
  await page.route('**/about/transparency', route => route.fulfill({
    path: require('node:path').resolve('frontend/build/landing-about-transparency.html'), contentType: 'text/html; charset=utf-8',
  }));
  await page.goto('/about/transparency');
  await expect(page.locator('[data-sync-status="delayed"]')).toContainText('테스트 수집 지연');
  await expect(page.locator('h1')).toHaveText('공개 정보 관리와 정정 요청');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href','https://missingalert.kr/about/transparency');
  await expect(page.locator('#correction a[href^="mailto:"]')).toHaveCount(1);
  await expect(page.locator('#withdrawal a[href="/missing/long-term"]')).toHaveCount(1);
  await expect(page.locator('#withdrawal a[href="/participate"]')).toHaveCount(1);
  for (const width of [320, 1280]) {
    await page.setViewportSize({width, height: 800});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('regional participation shares only a current list link and carries filters into local tools', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({width, height:844});
    await page.goto('/participate?region=seoul&personId=private');
    const choice = page.getByRole('combobox', {name:'알릴 지역'});
    await expect(choice).toHaveValue('seoul');
    await choice.selectOption('busan');
    await expect(page.locator('#local-notice')).toHaveValue(/부산광역시/);
    await page.getByRole('button',{name:'안내문 복사'}).click();
    await expect(page.getByText('안내문을 복사했습니다. 게시할 곳에 붙여 넣으세요.')).toBeVisible();
    const notice = await page.evaluate(() => navigator.clipboard.readText());
    expect(notice).toContain('https://missingalert.kr/missing/long-term?region=busan');
    expect(notice).not.toContain('private');
    for (const path of ['/alerts','/missing/long-term','/spotlight','/display','/participate/widget','/flyer']) {
      await expect(page.locator('main a[href="' + path + '?region=busan"]')).toHaveCount(1);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:'artifacts/stage11-participation/region-'+width+'.png'});
  }
  await page.route('**/embed/region/**', route => route.fulfill({contentType:'text/html',body:'<p>지역 위젯</p>'}));
  await page.getByRole('link',{name:'위젯 만들기',exact:true}).click();
  await expect(page.locator('#widget-code')).toHaveValue(/embed\/region\/busan/);
  await page.getByRole('link',{name:'시민 참여로 돌아가기'}).click();
  await page.getByRole('link',{name:'게시판 설정하기',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'표시 지역'})).toHaveValue('busan');
  await page.goto('/flyer?region=busan');
  await expect(page.getByRole('combobox',{name:'실종 지역'})).toHaveValue('busan');
  await page.goto('/spotlight?region=busan&years=10');
  await expect(page.locator('main a[href="/missing/long-term?region=busan&years=10"]')).toBeVisible();
});

test('Web Share uses identical JPEG, message and link on map and public detail', async ({page}) => {
  const sharp = require('node:module').createRequire(require.resolve('../../functions/package.json'))('sharp');
  const {buildMissingPersonHtml} = require('../../functions/lib/missingPersonSeo');
  const {renderShareCard,shareMessage} = require('../../functions/lib/share/shareCard');
  const person = cases[1];
  const jpeg = await renderShareCard(sharp({create:{width:80,height:110,channels:3,background:'#56789a'}}),person.id);
  let state = 'active', allowed = true, broken = false;
  await page.route('**/api/v2/shares/status', r => r.fulfill({json:{shareMessage,items:[{id:person.id,state,sharePhotoAllowed:allowed}]}}));
  await page.route('**/api/v2/shares/photo/*', r => r.fulfill({contentType:'image/jpeg',body:broken ? Buffer.from('bad') : jpeg}));
  await page.route('**/missing/design-adult', r => r.fulfill({contentType:'text/html',body:buildMissingPersonHtml({
    ...person,address:person.location.address,seoVisible:true,updatedAt:new Date('2026-12-01'),
  })}));
  await page.addInitScript(() => {
    window.sent = [];
    Object.defineProperty(navigator,'canShare',{value:data => !data.files || !window.noFiles});
    Object.defineProperty(navigator,'share',{configurable:true,value:async data => {
      if (window.failure) throw new DOMException('',window.failure);
      const file = data.files?.[0];
      window.sent.push({text:data.text,url:data.url,type:file?.type,bytes:file && [...new Uint8Array(await file.arrayBuffer())]});
    }});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value => {
      if (window.denyCopy) throw Error();
      window.copied = value;
    }}});
  });
  const dialog = page.locator('dialog.ma-share');
  const button = name => dialog.getByRole('button',{name,exact:true});
  const share = button('사진과 함께 공유');
  const copy = button('문구·링크 복사');
  let first;
  for (const map of [true,false]) {
    await page.setViewportSize({width:map ? 390 : 1280,height:844});
    await page.goto(map ? '/map?personId=design-adult' : '/missing/design-adult');
    if (map) {
      await page.getByRole('button',{name:'상세 열기'}).click();
      await page.getByRole('button',{name:'정보 공유',exact:true}).click();
    } else await page.locator('#share-case').click();
    await expect(share).toBeVisible();
    await expect(dialog.locator('img')).toBeVisible();
    const preview = dialog.locator('.preview');
    await preview.click();
    await expect(preview).toHaveAttribute('aria-expanded','true');
    await preview.click();
    await expect(preview).toHaveAttribute('aria-expanded','false');
    expect(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);
    await page.screenshot({path:'artifacts/share-check/'+(map?'map':'detail')+'.png'});
    for (const failure of ['AbortError','NotAllowedError']) {
      const before = await page.evaluate(()=>localStorage.getItem('ma.shares.v1'));
      await page.evaluate(f=>window.failure=f,failure);
      await share.click();
      await expect(dialog.getByRole('alert')).toHaveText(failure==='AbortError' ? '' : /다시 시도/);
      expect(await page.evaluate(()=>localStorage.getItem('ma.shares.v1'))).toBe(before);
    }
    await page.evaluate(()=>window.failure=null);
    await share.click();
    await expect.poll(()=>page.evaluate(()=>window.sent.length)).toBe(1);
    const sent = await page.evaluate(()=>window.sent[0]);
    expect(sent.bytes).toEqual([...jpeg]);
    expect(sent.type).toBe('image/jpeg');
    expect(sent.text).toBe(shareMessage);
    expect(sent.url).toBe('https://missingalert.kr/share/design-adult');
    if (first) expect(sent).toEqual(first);
    first = sent;
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('ma.shares.v1'))[0])).toMatchObject({action:'native',photo:true});
    await copy.click();
    expect(await page.evaluate(()=>window.copied)).toBe(sent.text+'\n\n'+sent.url);
    const download = page.waitForEvent('download');
    await button('사진 저장').click();
    expect(require('node:fs').readFileSync(await (await download).path())).toEqual(jpeg);
    await button('공유 창 닫기').click();
  }
  const reopen = async () => {
    if (await dialog.count()) await button('공유 창 닫기').click();
    await page.locator('#share-case').click();
  };
  await reopen();
  await expect(share).toBeVisible();
  state = 'closed';
  await page.evaluate(()=>{const now=Date.now; Date.now=()=>now()+61000;});
  await share.click();
  await expect(dialog.getByRole('status')).toContainText('종료');
  expect(await page.evaluate(()=>window.sent.length)).toBe(1);
  await expect(dialog.locator('img')).toBeHidden();
  state = 'active';
  await page.evaluate(()=>window.noFiles=true);
  await reopen();
  await expect(button('사진 저장')).toBeVisible();
  await expect(button('문구와 링크만 공유')).toBeVisible();
  await page.evaluate(()=>{Object.defineProperty(navigator,'share',{value:undefined});window.denyCopy=true;});
  await reopen();
  await copy.click();
  await expect(dialog.getByRole('alert')).toContainText('직접 복사');
  await expect(button('문구와 링크만 공유')).toBeHidden();
  broken = true;
  await reopen();
  await expect(button('다시 확인')).toBeVisible();
  await expect(button('사진 저장')).toBeHidden();
  broken = false;
  allowed = false;
  await button('다시 확인').click();
  await expect(dialog.getByRole('status')).toContainText('사진이 없습니다');
  for (const next of ['closed','unknown']) {
    state = next;
    await reopen();
    await expect(dialog.getByRole('status')).toContainText(state==='closed'?'종료':'확인할 수 없습니다');
    await expect(copy).toBeHidden();
    await expect(button('사진 저장')).toBeHidden();
  }
});
