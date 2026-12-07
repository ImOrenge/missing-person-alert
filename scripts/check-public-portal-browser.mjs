import {auditTextContrast} from '../tests/helpers/public-portal-contrast.js';
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureRoot = process.env.PORTAL_SEO_FIXTURE_DIR || path.join(repoRoot, 'artifacts', 'seo-run');
const screenRoot = process.env.PORTAL_DESIGN_SCREEN_DIR || path.join(repoRoot, 'artifacts', 'design-refactor', 'screens');
const portalCss = await readFile(path.join(repoRoot, 'frontend', 'public', 'portal-shell.css'), 'utf8');
const cases = [
  { name: 'long-term', file: 'long-term.html', kind: 'focus' },
  { name: 'elderly', file: 'elderly.html', kind: 'focus' },
  { name: 'nationwide', file: 'nationwide.html', kind: 'hub' },
  { name: 'region', file: 'region-seoul.html', kind: 'hub' },
  { name: 'type', file: 'type-child.html', kind: 'hub' },
  { name: 'detail', file: 'case-detail.html', kind: 'detail' },
  { name: 'statistics', file: 'statistics.html', kind: 'document' },
  { name: 'guide', file: 'guide.html', kind: 'document' },
  { name: 'gone', file: 'gone.html', kind: 'document' },
  { name: 'embed', file: 'region-embed.html', kind: 'compact' },
  { name: 'share', file: 'share.html', kind: 'compact' },
  { name: 'share-unavailable', file: 'share-unavailable.html', kind: 'compact' },
];
const viewports = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'small-mobile', width: 320, height: 640 },
];
const failures = [];
const evidence = [];

const check = (condition, label, details = '') => {
  evidence.push({ label, passed: Boolean(condition) });
  if (!condition) failures.push(`${label}${details ? `: ${details}` : ''}`);
};

const fixtures = new Map(await Promise.all(cases.map(async (item) => [
  item.file,
  await readFile(path.join(fixtureRoot, item.file), 'utf8'),
])));
const browser = await chromium.launch({ headless: true });

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      locale: 'ko-KR',
    });

    for (const fixture of cases) {
      const page = await context.newPage();
      await page.route('**/*', route => route.abort());
      await page.route('https://missingalert.kr/portal-shell.css', (route) => route.fulfill({
        body: portalCss,
        contentType: 'text/css; charset=utf-8',
      }));
      // Serve HTML from a mock origin so root-relative CSS resolves in the same order as production.
      const fixtureHtml = fixtures.get(fixture.file).replace(/<meta http-equiv="refresh"[^>]*>/gi, '');
      const fixtureUrl = `https://missingalert.kr/test-fixture/${fixture.file}`;
      await page.route(fixtureUrl, route => route.fulfill({contentType: 'text/html; charset=utf-8', body: fixtureHtml}));
      await page.goto(fixtureUrl);

      const label = `${fixture.name}/${viewport.name}`;
      if (fixture.name === 'guide') {
        const phones = page.locator('.c-page-hero a[href^="tel:"]');
        check(await phones.count() === 2, label + ' exposes both telephone actions in the introduction');
        for (const link of await phones.all()) {
          const box = await link.boundingBox();
          check(box && box.height >= 44 && box.y + box.height <= viewport.height,
            label + ' keeps the telephone action in the first viewport');
        }
      }
      const structure = await page.evaluate(() => ({
        headers: document.querySelectorAll('header.c-app-header').length,
        heroes: document.querySelectorAll('header.c-page-hero').length,
        h1s: document.querySelectorAll('h1').length,
        activeHubLinks: document.querySelectorAll('a[aria-current="page"][data-active="true"]').length,
        scrollWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
      }));
      check(structure.headers === (fixture.kind === 'compact' ? 0 : 1), `${label} has one app header`, `count=${structure.headers}`);
      check(structure.heroes === (fixture.kind === 'compact' ? 0 : 1), `${label} has one page hero`, `count=${structure.heroes}`);
      check(structure.h1s === 1, `${label} has one H1`, `count=${structure.h1s}`);
      if (fixture.kind !== 'compact') check(structure.activeHubLinks >= 1, `${label} marks the missing hub active`, `count=${structure.activeHubLinks}`);
      check(structure.scrollWidth <= structure.viewportWidth, `${label} has no horizontal overflow`, `${structure.scrollWidth}>${structure.viewportWidth}`);

      if (fixture.kind === 'focus') {
        const form = page.locator('.focus-filters form');
        check(await form.getAttribute('action') === '/missing/' + fixture.name, label + ' submits to this list');
        check(await form.locator('[name=region]').inputValue() === 'seoul', label + ' retains province');
        check(await page.locator('a[href="/participate?region=seoul"]').count() >= 1, label + ' links local participation');
        check(await page.locator('.person-card').isVisible(), label + ' shows a current case');
        const firstName = await page.locator('.person-card h2').first().boundingBox();
        check(firstName && firstName.y + firstName.height <= viewport.height, label + ' keeps first name above the fold');
        if (fixture.name === 'long-term') {
          check(await form.locator('[name=years] option').count() === 4, label + ' offers duration filters');
          check(await page.locator('.elapsed').innerText() === '실종 후 15년 경과', label + ' labels elapsed years');
        }
      }
      if (fixture.kind === 'hub') {
        const searchCta = page.getByRole('link', { name: '이름·지역·인상착의로 검색하기' });
        check(await searchCta.count() === 1 && new URL(await searchCta.getAttribute('href')).pathname === '/search', `${label} opens unified search`);
        const searchCtaBox = await searchCta.boundingBox();
        check(Boolean(searchCtaBox) && searchCtaBox.height >= 44, `${label} keeps the search action at least 44px high`, `height=${searchCtaBox?.height || 0}`);
        check(await page.locator('.collection .back[href$="/map"]').isVisible(), `${label} retains the map link`);
        check(await page.getByRole('link', { name: '소통 피드' }).count() >= 1, `${label} exposes the collaboration CTA`);
        const nameBox = await page.locator('.person-card h2').first().boundingBox();
        check(nameBox && nameBox.y + nameBox.height <= viewport.height, `${label} shows the first case name without scrolling`);
        if (fixture.name === 'nationwide') {
          const regions = page.locator('.collection-options .link-grid a');
          const summary = page.locator('.collection-options summary');
          check(await regions.count() === 17 && !await regions.first().isVisible(), `${label} retains all regional links in the disclosure`);
          await summary.press('Enter');
          await page.keyboard.press('Tab');
          check(await regions.first().evaluate(link => link === document.activeElement), `${label} reaches the first region by keyboard`);
          await summary.press('Enter');
          await page.evaluate(() => window.scrollTo(0, 0));
        }
      } else if (fixture.kind === 'detail') {
        const detailMapCta = page.getByRole('link', { name: '지도에서 확인', exact: true });
        check(await detailMapCta.count() === 1, `${label} exposes the detail map CTA`);
        const detailMapCtaBox = await detailMapCta.boundingBox();
        check(Boolean(detailMapCtaBox) && detailMapCtaBox.height >= 44, `${label} keeps the detail map CTA at least 44px high`, `height=${detailMapCtaBox?.height || 0}`);
        check(await page.getByRole('link', { name: /전체 소통 보기/ }).count() === 1, `${label} exposes the full collaboration link`);
        check(await page.getByRole('link', { name: '이 사건에 온라인 제보', exact: true }).count() === 1, `${label} exposes the report action`);
      }

      if (fixture.kind !== 'compact' && viewport.width >= 1200) {
        const desktopNav = page.locator('.c-app-header__primary');
        check(await desktopNav.isVisible(), `${label} shows desktop navigation`);
        await desktopNav.locator('a').first().focus();
        await page.keyboard.press('Tab');
        check(await page.evaluate(() => document.activeElement?.textContent?.trim() === '실종자 검색'), `${label} supports keyboard navigation to search`);
        const more = page.locator('.c-app-header__actions details');
        await more.locator('summary').press('Enter');
        await more.locator('a').first().press('Escape');
        check(await more.evaluate(el => !el.open && document.activeElement === el.querySelector('summary')), `${label} restores desktop menu focus on Escape`);
      } else if (fixture.kind !== 'compact') {
        const mobileToggle = page.locator('.c-app-header__mobile-toggle');
        check(await mobileToggle.isVisible(), `${label} shows the mobile menu control`);
        await mobileToggle.focus();
        await page.keyboard.press('Enter');
        check(await page.locator('.c-app-header__mobile-details').evaluate((element) => element.hasAttribute('open')), `${label} opens the mobile menu by keyboard`);
        check(await page.locator('.c-app-header__mobile-menu a[aria-current="page"]').count() === 1, `${label} keeps the active hub in the mobile menu`);
      }

      if (fixture.kind !== 'compact' && viewport.width < 1200) {
        await page.screenshot({path: path.join(screenRoot,`server-${fixture.name}-menu-${viewport.name}.png`)});
        const menu = page.locator('.c-app-header__mobile-details');
        const toggle = menu.locator('summary');
        await menu.locator('a').last().press('Tab');
        check(await menu.evaluate(el => !el.open), `${label} closes when tabbing into content`);
        check(await page.evaluate(() => {
          const el = document.activeElement;
          const rect = el.getBoundingClientRect();
          return el.closest('main') && el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }), `${label} leaves the next link unobscured`);
        await toggle.press('Enter');
        await menu.locator('a').first().press('Escape');
        check(await toggle.evaluate(el => el === document.activeElement && !el.parentElement.open), `${label} restores focus on Escape`);
        await toggle.press('Enter');
        await toggle.press('Shift+Tab');
        check(await menu.evaluate(el => !el.open), `${label} closes on reverse Tab`);
      }
      const shapes = await page.locator('.seo-content, .person-card, .count-note, .link-grid a, .sticky:not(a.cta), .card').evaluateAll(elements => elements.map(element => ({selector:element.className,radius:parseFloat(getComputedStyle(element).borderTopLeftRadius)})));
      check(shapes.every(shape=>shape.radius <= 2), `${label} uses rectangular information surfaces`, JSON.stringify(shapes));
      if (fixture.kind === 'detail') {
        const controls = await page.locator('a.cta.sticky').evaluateAll(links => links.map(link => {
          const token = getComputedStyle(link).getPropertyValue('--portal-radius-control').trim();
          // Resolve relative units in the link's own font context.
          const probe = document.createElement('span');
          probe.style.cssText = 'position:absolute;visibility:hidden;font:inherit;border-radius:var(--portal-radius-control)';
          link.append(probe);
          const expected = getComputedStyle(probe).borderRadius;
          probe.remove();
          return { token, expected, actual: getComputedStyle(link).borderRadius };
        }));
        check(controls.length === 1 && controls.every(({token, expected, actual}) => token && actual === expected),
          `${label} sticky map action matches the control radius token`, JSON.stringify(controls));
      }
      const contrast = await page.evaluate(auditTextContrast);
      check(contrast.failures.length === 0, `${label} has readable text contrast`, JSON.stringify(contrast.failures.slice(0,3)));
      await page.screenshot({path: path.join(screenRoot,`server-${fixture.name}-${viewport.name}.png`)});
      if (fixture.name === 'guide' || fixture.name === 'nationwide') {
        await page.evaluate(() => localStorage.setItem('ma.accessibility.v1',
          JSON.stringify({large:true, contrast:true, still:true, simple:true})));
        await page.reload();
        const prefs = await page.evaluate(() => ({
          flags: ['large','contrast','still'].every(name => document.documentElement.classList.contains('ma-' + name)),
          size: parseFloat(getComputedStyle(document.querySelector('main p')).fontSize),
          overflow: document.documentElement.scrollWidth - innerWidth,
        }));
        check(prefs.flags && prefs.size >= 20 && prefs.overflow <= 0, label + ' restores device preferences', JSON.stringify(prefs));
        const contrast = await page.evaluate(auditTextContrast);
        check(!contrast.failures.length, label + ' remains readable with device preferences', JSON.stringify(contrast.failures.slice(0,2)));
        await page.evaluate(() => localStorage.removeItem('ma.accessibility.v1'));
      }
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify({
  checkedAt: new Date().toISOString(),
  cases: cases.length,
  viewports: viewports.length,
  passed: evidence.filter((item) => item.passed).length,
  failed: failures.length,
  failures,
}, null, 2));

if (failures.length > 0) process.exitCode = 1;
