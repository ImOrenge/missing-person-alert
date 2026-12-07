import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const seo = require('../functions/lib/missingPersonSeo.js');
const seoMetrics = require('../functions/lib/seoMetrics.js');
const sharePage = require('../functions/lib/share/sharePage.js');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const frontendRequire = createRequire(path.join(repoRoot, 'frontend', 'package.json'));
const { JSDOM } = frontendRequire('jsdom');

const assertInlineScriptsParse = (document, label) => {
  const scripts = [...document.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter((match) => !/application\/ld\+json/i.test(match[1]))
    .map((match) => match[2]);
  assert.ok(scripts.length > 0, `${label} should contain an executable inline script`);
  scripts.forEach((script, index) => new vm.Script(script, { filename: `${label}-inline-${index + 1}.js` }));
};

const runCollectionTracking = (document, referrer) => {
  const beacons = [];
  const dom = new JSDOM(document, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://missingalert.kr/missing/region/seoul',
    referrer,
    beforeParse(window) {
      window.Blob = class TestBlob {
        constructor(parts) { this.payload = parts.join(''); }
      };
      Object.defineProperty(window.navigator, 'sendBeacon', {
        configurable: true,
        value: (url, blob) => {
          beacons.push({ url, body: JSON.parse(blob.payload) });
          return true;
        },
      });
    },
  });
  const card = dom.window.document.querySelector('[data-seo-case-id]');
  card?.addEventListener('click', (event) => event.preventDefault(), { capture: true });
  card?.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  dom.window.close();
  return beacons;
};

const runDetailActionTracking = (document) => {
  const beacons = [];
  const dom = new JSDOM(document, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://missingalert.kr/missing/safe-182-case-1',
    beforeParse(window) {
      window.Blob = class TestBlob {
        constructor(parts) { this.payload = parts.join(''); }
      };
      Object.defineProperty(window.navigator, 'sendBeacon', {
        configurable: true,
        value: (url, blob) => {
          beacons.push({ url, body: JSON.parse(blob.payload) });
          return true;
        },
      });
    },
  });
  const mapLinks = [...dom.window.document.querySelectorAll('[data-seo-event="seo_app_cta_click"]')];
  mapLinks.forEach((link) => link.addEventListener('click', (event) => event.preventDefault(), { capture: true }));
  mapLinks.forEach((link) => link.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })));
  mapLinks[0]?.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  dom.window.close();
  return beacons;
};

const person = {
  id: 'safe-182-case-1',
  name: '김○○',
  age: 72,
  ageAtMissing: null,
  gender: 'M',
  address: '서울특별시 강서구 화곡동',
  missingDate: '2026-08-20T01:00:00.000Z',
  description: '회색 상의와 검은 바지',
  type: 'dementia',
  photo: null,
  height: 168,
  clothes: '회색 상의와 검은 바지',
  updatedAt: new Date('2026-08-20T03:00:00.000Z'),
};

const photo = 'https://missingalert.kr/api/public/case-photo/safe-182-case-1';
const photoDetail = seo.buildMissingPersonHtml({...person, photo});
assert.ok(photoDetail.includes('class="seo-photo" src="' + photo + '?size=320"'));
assert.ok(photoDetail.includes('class="seo-photo-link" href="' + photo + '"'));
const photoList = seo.buildMissingPersonCollectionHtml({
  title: '목록', description: '사진 검사', canonicalPath: '/missing', eyebrow: '전국', persons: [{...person, photo}],
});
assert.ok(photoList.includes('srcset="' + photo + '?size=160 160w, ' + photo + '?size=320 320w"'));
const html = seo.buildMissingPersonHtml(person);
assert.match(html, /<title>\[실종 치매환자 찾습니다\]/);
assert.match(html, /사진·인상착의와 지도에서 확인/);
assert.match(html, /지도에서 바로 확인/);
assert.match(html, /서울특별시 강서구 화곡동 실종 치매환자 김○○님을 찾습니다/);
assert.match(html, /현재 수색 중/);
assert.match(html, /\/map\?personId=safe-182-case-1/);
assert.doesNotMatch(html, /utm_(source|medium|campaign|content)/);
assert.match(html, /data-seo-event="seo_app_cta_click"/);
assert.match(html, /data-seo-event="report_started"/);
assert.match(html, /seo_detail_view/);
assert.match(html, /seo_return_visit/);
assert.match(html, /missingalert_search_first_seen/);
assert.match(html, /seo_search_entry/);
assert.match(html, /seo_detail_started/);
assert.match(html, /pageGroup:"detail"/);
assert.match(html, /seo_action:/);
assertInlineScriptsParse(html, 'detail');
assert.deepEqual(runDetailActionTracking(html).map((beacon) => beacon.body.event), ['seo_app_cta_click']);
assert.match(html, /google|naver|bing|daum/);
assert.match(html, /href="tel:112"/);
assert.match(html, /공식 페이지 공유/);
assert.match(html, /"url":"https:\/\/missingalert\.kr\/share\/safe-182-case-1"/);
assert.equal((html.match(/<h1/g) || []).length, 1);
assert.match(html, /<link rel="canonical" href="https:\/\/missingalert\.kr\/missing\/safe-182-case-1"/);
assert.equal((html.match(/class="c-app-header"/g) || []).length, 1);
assert.equal((html.match(/class="c-page-hero"/g) || []).length, 1);
assert.match(html, /href="https:\/\/missingalert\.kr\/portal-shell\.css"/);
assert.match(html, /href="https:\/\/missingalert\.kr\/community\?personId=safe-182-case-1"/);

const collaborationHtml = seo.buildMissingPersonHtml(person, [], [], {
  summary: {
    caseId: person.id,
    questionCount: 2,
    supportCount: 1,
    verifiedSightingCount: 1,
    latestActivityAt: '2026-08-26T03:00:00.000Z',
    capped: true,
  },
  latestItems: [
    { id: 'question/1', caseId: person.id, kind: 'question', parentId: null, authorLabel: '안전이', content: '공개 문의입니다.', replyCount: 0, likeCount: 2, createdAt: '2026-08-26T03:00:00.000Z', updatedAt: '2026-08-26T03:00:00.000Z', edited: false, ownerUid: 'private-user' },
    { id: 'support-1', caseId: person.id, kind: 'support', parentId: null, authorLabel: '익명', content: '<script>private</script> 응원', replyCount: 0, likeCount: 1, createdAt: '2026-08-26T02:00:00.000Z', updatedAt: '2026-08-26T02:00:00.000Z', edited: false },
    { id: 'report-1', caseId: person.id, kind: 'verified_sighting', occurredAt: '2026-08-25T01:00:00.000Z', createdAt: '2026-08-26T01:00:00.000Z', publicDescription: '검토된 공개 목격', publicLocationText: '서울 중구 일대', publicStatus: 'approved', sourceLabel: '사용자 제보 · 운영 검토 완료', href: '/private', readOnly: true, exactLocation: {lat: 37.123456, lng: 127.123456} },
    { id: 'support-hidden-by-limit', caseId: person.id, kind: 'support', parentId: null, authorLabel: '익명', content: '네 번째 항목', replyCount: 0, likeCount: 0, createdAt: '2026-08-25T00:00:00.000Z', updatedAt: '2026-08-25T00:00:00.000Z', edited: false },
  ],
  capped: true,
});
assert.match(collaborationHtml, /사건별 안전 소통/);
assert.match(collaborationHtml, /문의 2\+/);
assert.match(collaborationHtml, /응원 1\+/);
assert.match(collaborationHtml, /검토된 목격 1\+/);
assert.match(collaborationHtml, /community\?personId=safe-182-case-1&amp;itemId=question%2F1/);
assert.equal((collaborationHtml.match(/class="collaboration-item"/g) || []).length, 3);
assert.doesNotMatch(collaborationHtml, /네 번째 항목|private-user|37\.123456|127\.123456|<script>private<\/script>/);
assert.match(collaborationHtml, /&lt;script&gt;private&lt;\/script&gt;/);
const collaborationErrorHtml = seo.buildMissingPersonHtml(person, [], [], null);
assert.match(collaborationErrorHtml, /소통 현황을 불러오지 못했습니다/);
assert.match(collaborationErrorHtml, /community\?personId=safe-182-case-1/);

const malicious = seo.buildMissingPersonHtml({...person, name: '<script>alert(1)</script>'});
assert.doesNotMatch(malicious, /<h1><script>/);
assert.match(malicious, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

assert.equal(seo.getPublicRegionForAddress(person.address)?.slug, 'seoul');
assert.equal(seo.getPublicRegionForAddress('경기도 수원시')?.slug, 'gyeonggi');
assert.equal(seo.getPublicRegionForAddress('해외')?.slug, undefined);
assert.equal(seo.getPublicMissingType('child')?.types[0], 'missing_child');
assert.equal(seo.getPublicMissingTypeForType('dementia')?.slug, 'dementia');
assert.equal(seo.getPublicMissingType('invalid'), undefined);
assert.equal(seo.PUBLIC_REGIONS.length, 17);
assert.deepEqual(seo.PUBLIC_MISSING_TYPES.map((item) => item.slug), ['child', 'dementia', 'disability']);
assert.equal(seo.getPublicSubRegionName('서울특별시 강서구 화곡동', seo.getPublicRegion('seoul')), '강서구');
assert.equal(seo.getPublicSubRegionName('경기도 수원시 팔달구 인계동', seo.getPublicRegion('gyeonggi')), '수원시 팔달구');
assert.equal(seo.getPublicSubRegionName('세종특별자치시 조치원읍', seo.getPublicRegion('sejong')), null);
assert.equal(seo.getPublicSubRegionName('서울특별시 101호/입구', seo.getPublicRegion('seoul')), null);
const subRegionPersons = [person, {...person, id: 'safe-182-case-2'}, {...person, id: 'safe-182-case-3'}];
const subRegionCandidates = seo.buildPublicSubRegionCandidates(subRegionPersons);
assert.equal(subRegionCandidates.length, 1);
assert.equal(subRegionCandidates[0].name, '강서구');
assert.equal(subRegionCandidates[0].slug, '강서구');
assert.equal(seo.buildPublicSubRegionCandidates(subRegionPersons.slice(0, 2)).length, 0);
const pilotPersons = ['강서구', '강남구', '강동구', '강북구', '관악구', '광진구', '구로구', '금천구', '노원구', '도봉구', '동작구']
  .flatMap((district, districtIndex) => Array.from({length: 3}, (_, caseIndex) => ({
    ...person, id: `pilot-${districtIndex}-${caseIndex}`, address: `서울특별시 ${district} 테스트동`,
  })));
assert.equal(seo.buildPublicSubRegionCandidates(pilotPersons).length, 11);
const regionPage = (page) => seo.buildMissingPersonCollectionHtml({
  title: '서울 실종자 현황', description: '서울특별시 공개 수색', eyebrow: '서울',
  canonicalPath: '/missing/region/seoul', region: seo.getPublicRegion('seoul'),
  ...seo.paginateCollection(pilotPersons, page, 24),
});
const firstPage = regionPage(undefined);
const secondPage = regionPage('2');
assert.equal((firstPage.match(/data-seo-case-id=/g) || []).length, 24);
assert.equal((secondPage.match(/data-seo-case-id=/g) || []).length, 9);
assert.ok(firstPage.includes('rel="next" href="/missing/region/seoul?page=2"'));
assert.ok(secondPage.includes('rel="prev" href="/missing/region/seoul"'));
assert.ok(secondPage.includes('rel="canonical" href="https://missingalert.kr/missing/region/seoul?page=2"'));
assert.ok(!secondPage.includes('rel="next"'));
assert.ok(secondPage.includes('치매환자 실종 33건'));
assert.ok(secondPage.includes('href="/alerts?region=seoul"'));
assert.ok(secondPage.includes('href="/map?region=seoul"'));
assert.ok(secondPage.includes('BreadcrumbList'));
assert.ok(secondPage.includes('2026-08-20T03:00:00.000Z'));
assert.ok(!secondPage.includes('data-seo-case-id="pilot-0-0"'));
for (const invalid of ['0', '01', '3', '-1', '2.5', '1e1', ['2'], {}]) {
  assert.equal(seo.paginateCollection(pilotPersons, invalid, 24), null);
}
assert.equal(seo.paginateCollection([], undefined, 24).totalCount, 0);
assert.equal(seo.paginateCollection([], '2', 24), null);
assert.match(seo.buildGuideHtml(seo.getPublicGuide('missing-alert-message')), /발송 이력을 제공하지 않습니다/);
assert.equal(seo.getPublicMissingType('child').title, '전국 실종아동 명단·사진 및 실종아동 찾기');

const collection = seo.buildMissingPersonCollectionHtml({
  title: '서울특별시 실종자 현황 - 최신 공개 정보',
  description: '현재 공개 수색 중인 실종자 정보입니다.',
  canonicalPath: '/missing/region/seoul',
  eyebrow: '서울특별시 공개 수색 정보',
  supportingCopy: '서울 지역에서 이름과 인상착의로 실종자를 검색할 수 있습니다.',
  relatedLinks: [
    { href: '/missing', label: '전체 실종자 검색·조회' },
    { href: '/missing/type/dementia', label: '치매환자 실종' },
  ],
  linkSections: [
    { heading: '지역별 실종자 현황', links: [{ href: '/missing/region/seoul', label: '서울특별시 실종자 현황' }] },
  ],
  totalCount: 307,
  persons: [person],
});
assert.match(collection, /<meta name="robots" content="index,follow/);
assert.equal((collection.match(/<h1/g) || []).length, 1);
assert.match(collection, /ItemList/);
assert.match(collection, /이름·지역·인상착의로 검색하기/);
assert.match(collection, /href="\/missing\/type\/dementia"/);
assert.match(collection, /서울 지역에서 이름과 인상착의로 실종자를 검색/);
assert.match(collection, /현재 공개 수색 정보 307건/);
assert.match(collection, /실종 일자순 1–1건 표시/);
assert.match(collection, /지역별 실종자 현황/);
assert.match(collection, /data-seo-case-id="safe-182-case-1"/);
assert.equal((collection.match(/class="c-app-header"/g) || []).length, 1);
assert.equal((collection.match(/class="c-page-hero"/g) || []).length, 1);
assert.match(collection, /aria-current="page" data-active="true">실종자 허브/);
assert.match(collection, /seo_search_entry/);
assert.match(collection, /pageGroup:"region"/);
assertInlineScriptsParse(collection, 'collection');
const organicCollectionBeacons = runCollectionTracking(collection, 'https://www.google.com/search?q=서울+실종자');
assert.deepEqual(organicCollectionBeacons.map((beacon) => beacon.body.event), ['seo_search_entry', 'seo_detail_started']);
assert.equal(organicCollectionBeacons[0].body.pageGroup, 'region');
assert.equal(organicCollectionBeacons[1].body.caseId, person.id);
assert.equal(runCollectionTracking(collection, 'https://missingalert.kr/missing').length, 0);
assert.doesNotMatch(collection, /utm_(source|medium|campaign|content)/);

const nationwideGrid = seo.buildMissingPersonCollectionHtml({
  title: '실종자 검색·조회·찾기 - 최신 실종자 현황',
  description: '경찰청 안전Dream에서 현재 공개 수색 중인 최근 실종자를 이름, 지역, 인상착의로 검색하고 사진, 실종 날짜와 실종 발생 지역을 조회하세요.',
  canonicalPath: '/missing', eyebrow: '전국', persons: [person], totalCount: 307,
  linkSections: [{
    heading: '지역별 실종자 현황',
    links: seo.PUBLIC_REGIONS.map((region) => ({href: `/missing/region/${region.slug}`, label: `${region.name} 실종자 현황`})),
  }],
});
assert.equal((nationwideGrid.match(/href="\/missing\/region\//g) || []).length, 17);

const subRegionCollection = seo.buildMissingPersonCollectionHtml({
  title: '강서구 실종자 현황·검색 | 서울특별시', description: '강서구 공개 수색 정보',
  canonicalPath: '/missing/region/seoul/%EA%B0%95%EC%84%9C%EA%B5%AC', eyebrow: '강서구', persons: subRegionPersons,
  region: seo.getPublicRegion('seoul'), district: '강서구',
});
assert.match(subRegionCollection, /강서구 실종자 현황/);
const districtQuery = encodeURIComponent('서울특별시 강서구');
assert.ok(subRegionCollection.includes('/search?region=' + districtQuery));
assert.ok(subRegionCollection.includes('/search?mode=appearance&amp;region=' + districtQuery));
assert.match(subRegionCollection, /pageGroup:"region"/);
assert.match(subRegionCollection, /canonical" href="https:\/\/missingalert\.kr\/missing\/region\/seoul\/%EA%B0%95%EC%84%9C%EA%B5%AC"/);

assert.match(html, /href="https:\/\/missingalert\.kr\/missing">실종자 검색·조회/);
assert.match(html, /href="https:\/\/missingalert\.kr\/missing\/type\/dementia"/);

const emptyCollection = seo.buildMissingPersonCollectionHtml({
  title: '오늘 접수된 실종자 현황',
  description: '현재 공개 중인 정보입니다.',
  canonicalPath: '/missing/today',
  eyebrow: '오늘의 공개 수색 정보',
  persons: [],
});
assert.match(emptyCollection, /<meta name="robots" content="noindex,follow"/);
assert.match(emptyCollection, /전국 공개 정보 보기/);

const normalizedUnknowns = seo.toPublicMissingPerson('unknown-values', {
  source: 'api', status: 'active', seoVisible: true, age: 0, height: '0', type: 'missing_child',
});
assert.equal(normalizedUnknowns.age, null);
assert.equal(normalizedUnknowns.height, null);
assert.equal(normalizedUnknowns.address, '');
const unknownHtml = seo.buildMissingPersonHtml(normalizedUnknowns);
assert.doesNotMatch(unknownHtml, /0cm|0세/);
assert.match(unknownHtml, /실종 당시 아동으로 분류/);
assert.doesNotMatch(unknownHtml, /대한민국|마지막 확인 지역|<span class="label">실종 발생 지역/);
assert.match(unknownHtml, /안전Dream 공개 분류/);
assert.match(unknownHtml, /안전Dream 현재 공개 중/);

const childHtml = seo.buildMissingPersonHtml({...person, type: 'missing_child', age: 52, ageAtMissing: 13});
assert.match(childHtml, /실종 당시 13세 · 현재 52세 추정/);
assert.match(seo.buildMissingPersonTitle({...person, type: 'missing_child', age: 52, ageAtMissing: 13}), /\(실종 당시 13세\)/);
assert.doesNotMatch(seo.buildMissingPersonTitle({...person, type: 'missing_child', age: 52, ageAtMissing: null}), /52세/);
const childCollection = seo.buildMissingPersonCollectionHtml({
  title: '실종아동 찾기', description: '실종아동 공개 정보', canonicalPath: '/missing/type/child',
  eyebrow: '실종아동 공개 수색 정보', persons: [{...person, type: 'missing_child', age: 52, ageAtMissing: 13}],
});
assert.match(childCollection, /<p>실종 당시 13세<\/p><p>현재 52세 추정<\/p>/);
const childUnknownAgeCollection = seo.buildMissingPersonCollectionHtml({
  title: '실종아동 찾기', description: '실종아동 공개 정보', canonicalPath: '/missing/type/child',
  eyebrow: '실종아동 공개 수색 정보', persons: [{...person, type: 'missing_child', age: 52, ageAtMissing: null}],
});
assert.match(childUnknownAgeCollection, /<p>현재 공개 연령 52세<\/p><p>실종 당시 아동으로 분류된 사건<\/p>/);
const recentPerson = {...person, missingDate: new Date().toISOString()};
const relatedHtml = seo.buildMissingPersonHtml(recentPerson, [], [{...person, id: 'related-case-1'}]);
assert.match(relatedHtml, /href="https:\/\/missingalert\.kr\/missing\/recent"/);
assert.match(relatedHtml, /같은 지역의 최근 공개 정보/);

const statistics = seo.buildMissingPersonStatisticsHtml([person]);
assert.match(statistics, /전체 신고 건수와 혼합하지 않습니다/);
assert.match(statistics, /서울특별시 <strong>1건/);
assert.match(statistics, /pageGroup:"statistics"/);
assert.match(statistics, /집계 기준: 안전Dream 공개 데이터의 최신 실제 변경/);
assert.match(statistics, /"dateModified":"2026-08-20T03:00:00.000Z"/);
assert.match(statistics, /<strong>자료 출처: 경찰청\.<\/strong>/);
assert.match(statistics, /데이터 이용조건\(라이선스\):/);
assert.match(statistics, /비상업적 목적으로 이용하며 자료 출처를 경찰청으로 표시합니다/);
assert.match(statistics, /<link rel="license" href="https:\/\/www\.safe182\.go\.kr\/home\/api\/provision\.do"/);
assert.match(statistics, /"provider":\{"@type":"GovernmentOrganization","name":"경찰청"\}/);
assert.match(statistics, /"license":"https:\/\/www\.safe182\.go\.kr\/home\/api\/provision\.do"/);
assert.equal((statistics.match(/class="c-app-header"/g) || []).length, 1);
assert.equal((statistics.match(/class="c-page-hero"/g) || []).length, 1);
assertInlineScriptsParse(statistics, 'statistics');

const rss = seo.buildMissingPersonsRss([person]);
assert.match(rss, /^<\?xml version="1\.0" encoding="UTF-8"\?><rss version="2\.0">/);
assert.match(rss, /https:\/\/missingalert\.kr\/missing\/safe-182-case-1/);
assert.match(rss, /인상착의 및 특징: 회색 상의와 검은 바지/);
assert.match(rss, /공개 신장: 168cm/);
assert.match(rss, /경찰 112 또는 안전Dream 182/);
assert.doesNotMatch(rss, /utm_/);

assert.equal(seo.PUBLIC_GUIDES.length, 9);
const guide = seo.getPublicGuide('missing-report');
assert.ok(guide);
const guideHtml = seo.buildGuideHtml(guide);
assert.match(guideHtml, /실종 신고 방법과 신고 후 확인/);
assert.match(guideHtml, /href="tel:112"/);
assert.match(guideHtml, /href="tel:182"/);
assert.match(guideHtml, /#0182/);
assert.match(guideHtml, /경찰청 안전Dream 신고·처리 안내/);
assert.match(guideHtml, /최근 검토일: 2026년 12월 7일/);
assert.match(guideHtml, /pageGroup:"guide"/);
assertInlineScriptsParse(guideHtml, 'guide');
for (const publicGuide of seo.PUBLIC_GUIDES) {
  const publicGuideHtml = seo.buildGuideHtml(publicGuide);
  assert.match(publicGuideHtml, /href="\/missing\/type\/(?:child|dementia|disability)"/, `${publicGuide.slug} must link a related type hub`);
}

const regionEmbed = seo.buildRegionEmbedHtml(seo.getPublicRegion('seoul'), {nonce: 'fixture'});
assert.match(regionEmbed, /api\/v2\/display\/feed/);
assert.ok(!regionEmbed.includes(person.id));
assert.match(regionEmbed, /서울특별시 현재 공개 수색/);
assert.match(regionEmbed, /<meta name="robots" content="noindex,follow,noarchive"/);
assert.match(regionEmbed, /서울특별시 전체 정보 확인/);
assert.match(regionEmbed, /공식 기관 제휴·보증 표시는 아닙니다/);
assert.equal((regionEmbed.match(/<h1/g) || []).length, 1);
assert.equal((regionEmbed.match(/<main\b/g) || []).length, 1);

const sitemap = seo.buildMissingPersonsSitemap([person]);
assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?><urlset/);
assert.match(sitemap, /https:\/\/missingalert\.kr\/missing\/safe-182-case-1/);
assert.match(sitemap, /<lastmod>2026-08-20T03:00:00\.000Z<\/lastmod>/);
assert.ok(seo.buildCollectionSitemap(['/guide/missing-report'], {'/guide/missing-report': guide.reviewed})
  .includes('<lastmod>2026-12-07</lastmod>'));
const sitemapIndex = seo.buildSitemapIndex(['/sitemaps/public-cases-1.xml']);
assert.match(sitemapIndex, /<sitemapindex/);
assert.match(sitemapIndex, /public-cases-1\.xml/);
assert.match(seo.buildGoneHtml(), /noindex,nofollow,noarchive/);

const firebaseConfig = JSON.parse(await readFile(path.join(repoRoot, 'firebase.json'), 'utf8'));
const rewriteSources = firebaseConfig.hosting.rewrites.map((rewrite) => rewrite.source);
assert.equal(rewriteSources[0], '/');
assert.ok(firebaseConfig.hosting.ignore.includes('index.html'));
assert.equal(firebaseConfig.hosting.rewrites.find(r => r.source === '/share/**').function.functionId, 'renderSharePage');
assert.ok(rewriteSources.includes('/rss.xml'));
assert.ok(rewriteSources.includes('/guide/**'));
assert.ok(rewriteSources.includes('/embed/**'));
const indexHtml = await readFile(path.join(repoRoot, 'frontend', 'public', 'index.html'), 'utf8');
assert.match(indexHtml, /<title>전국 실종자 현황·지도·지역 알림 \| MissingAlert<\/title>/);
assert.doesNotMatch(indexHtml, /<title>실종자 현황·검색·지도/);
assert.match(indexHtml, /<h1>전국 실종자 현황 및 실종 알림<\/h1>/);
assert.match(indexHtml, /href="\/missing\/recent"/);
assert.match(indexHtml, /href="https:\/\/missingalert\.kr\/rss\.xml"/);
assert.match(indexHtml, /event: 'seo_search_entry'/);
assert.match(indexHtml, /pageGroup: 'home'/);
assert.match(indexHtml, /missingalert-share-fallback-v1\.png/);
assert.match(indexHtml, /portal-shell\.css/);
const portalShellCss = await readFile(path.join(repoRoot, 'frontend', 'public', 'portal-shell.css'), 'utf8');
assert.match(portalShellCss, /\.c-app-header/);
assert.match(portalShellCss, /\.c-page-hero/);
assert.match(portalShellCss, /\.c-public-portal-page/);
assertInlineScriptsParse(indexHtml, 'home');
const activeShareHtml = sharePage.buildActiveShareHtml({...person, location: {address: person.address}});
assert.match(activeShareHtml, /<meta property="og:title"/);
assert.match(activeShareHtml, /<meta property="og:image"/);
assert.match(activeShareHtml, /<meta property="og:url" content="https:\/\/missingalert\.kr\/share\/safe-182-case-1"/);
assert.match(activeShareHtml, /<link rel="canonical" href="https:\/\/missingalert\.kr\/missing\/safe-182-case-1"/);
assert.doesNotMatch(sharePage.buildActiveShareHtml({...person, name: '<script>alert(1)</script>', photo: 'javascript:alert(1)'}), /<script>alert\(1\)<\/script>/);
assert.match(sharePage.buildUnavailableShareHtml(), /noindex,nofollow,noarchive/);
const functionsIndex = await readFile(path.join(repoRoot, 'functions', 'src', 'index.ts'), 'utf8');
assert.match(functionsIndex, /SEO_COLLECTION_PAGE_SIZE = 24/);
assert.doesNotMatch(functionsIndex, /const persons = (?:allPersons|recentPersons)\.slice\(0, 100\)/);
assert.match(functionsIndex, /app\.get\("\/api\/admin\/seo-metrics", requireAdmin/);
assert.match(functionsIndex, /app\.get\("\/rss\.xml"[\s\S]*?private, no-store/);
assert.match(functionsIndex, /normalizeSeoSource\(req\.body\?\.source\)/);
assert.match(functionsIndex, /Cache-Control", "private, no-store"/);
assert.match(functionsIndex, /app\.get\("\/embed\/region\/:regionSlug"/);
assert.match(functionsIndex, /frame-ancestors \*/);
assert.match(functionsIndex, /app\.get\("\/missing\/region\/:regionSlug\/:subRegionSlug"/);
assert.match(functionsIndex, /buildPublicSubRegionCandidates\(persons\).*publicSubRegionPath/s);
const { officialUpdateKind } = require('../functions/lib/officialSync.js');
const removedCase = { source: 'api', status: 'found', foundReason: 'official_source_removed', contentFingerprint: 'same' };
assert.equal(officialUpdateKind(undefined, 'same', true), 'update');
assert.equal(officialUpdateKind({ contentFingerprint: 'same' }, 'same', true), 'unchanged');
assert.equal(officialUpdateKind(removedCase, 'same', true), 'restore');
assert.equal(officialUpdateKind(removedCase, 'same', false), 'unchanged');
assert.equal(officialUpdateKind({ ...removedCase, foundReason: 'manual' }, 'changed', true), 'update');
assert.match(functionsIndex, /if \(change === "unchanged"\) continue;[\s\S]*?sourceLastSeenAt: FieldValue\.serverTimestamp\(\)/);
assert.match(functionsIndex, /previousSnapshotFingerprint === snapshotFingerprint[\s\S]*?문서 동기화 생략/);

const metricDay = seoMetrics.normalizeSeoMetricDay('2026-08-24', {
  totals: {seo_detail_view: 100, seo_app_cta_click: 12, share_started: 4, report_started: 2, call_112_click: 1, call_182_click: 3, seo_return_visit: 7, seo_search_entry: 100, seo_detail_started: 45},
  sources: {google: {seo_search_entry: 60}, naver: {seo_search_entry: 30}, bing: {seo_search_entry: 5}, daum: {seo_search_entry: 5}},
  pageGroups: {home: {seo_search_entry: 35}, nationwide: {seo_search_entry: 10}, region: {seo_search_entry: 15}, type: {seo_search_entry: 10}, recent: {seo_search_entry: 10}, statistics: {seo_search_entry: 8}, guide: {seo_search_entry: 7}, detail: {seo_search_entry: 5}},
});
assert.equal(metricDay.searchEntries, 100);
assert.equal(metricDay.detailStarts, 45);
const metricSummary = seoMetrics.buildSeoMetricsSummary([metricDay], 28, '2026-07-28', '2026-08-24');
assert.equal(metricSummary.totals.detailViews, 100);
assert.equal(metricSummary.rates.mapViewRate, 12);
assert.equal(metricSummary.rates.shareRate, 4);
assert.equal(metricSummary.rates.reportStartRate, 2);
assert.equal(metricSummary.rates.callRate, 4);
assert.equal(metricSummary.rates.searchToDetailRate, 45);
assert.equal(metricSummary.totals.returnVisits, 7);
assert.equal(metricSummary.rates.returnVisitRate, 7);
assert.equal(metricSummary.rates.homeSearchShare, 35);
assert.equal(metricSummary.rates.expansionSearchShare, 35);
assert.equal(seoMetrics.normalizeSeoSource('unexpected-source'), 'other');
assert.equal(seoMetrics.normalizeSeoPageGroup('unexpected-page'), 'other');

if (process.argv.includes('--fixtures')) {
  const fixtureDir = process.env.PORTAL_SEO_FIXTURE_DIR || path.join(repoRoot, 'artifacts', 'seo-run');
  await mkdir(fixtureDir, { recursive: true });
  await writeFile(path.join(fixtureDir, 'case-detail.html'), html, 'utf8');
  const {focusOptions} = require('../functions/lib/focusedCollections.js');
  for (const kind of ['long-term', 'elderly']) {
    const options = focusOptions({kind, region:'seoul', years:'all', today:'2026-12-07'});
    const sample = {...person, address:'서울특별시 강서구', missingDate:'2011-06-02'};
    await writeFile(path.join(fixtureDir, kind + '.html'),
      seo.buildMissingPersonCollectionHtml({...options, ...seo.paginateCollection([sample], undefined, 24)}), 'utf8');
  }
  await writeFile(path.join(fixtureDir, 'nationwide.html'), nationwideGrid, 'utf8');
  await writeFile(path.join(fixtureDir, 'region-seoul.html'), collection, 'utf8');
  await writeFile(path.join(fixtureDir, 'type-child.html'), childCollection, 'utf8');
  await writeFile(path.join(fixtureDir, 'statistics.html'), statistics, 'utf8');
  await writeFile(path.join(fixtureDir, 'guide.html'), guideHtml, 'utf8');
  await writeFile(path.join(fixtureDir, 'region-embed.html'), regionEmbed, 'utf8');
  await writeFile(path.join(fixtureDir, 'gone.html'), seo.buildGoneHtml(), 'utf8');
  await writeFile(path.join(fixtureDir, 'share.html'), activeShareHtml, 'utf8');
  await writeFile(path.join(fixtureDir, 'share-unavailable.html'), sharePage.buildUnavailableShareHtml(), 'utf8');
}

console.log('SEO contract checks passed');
