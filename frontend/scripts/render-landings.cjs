const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const transparency = require('../src/features/about/transparency.json');
const metadata = require('../src/app-routing/public-metadata.json');
const {source, years} = require('../src/features/statistics/policeStatisticsSeedData.json');
const build = path.resolve(__dirname, '../build');
const read = file => fs.readFileSync(path.join(build, file), 'utf8');
const write = (file, text) => fs.writeFileSync(path.join(build, file), text);
// Serve the installed ESM bundle locally for both React and server-rendered pages.
const vitalsDir = path.dirname(require.resolve('web-vitals'));
fs.copyFileSync(path.join(vitalsDir, 'web-vitals.js'), path.join(build, 'portal-vitals-lib.js'));
const shell = read('index.html');
const origin = 'https://missingalert.kr';
const links = '<nav class="static-home-links" aria-label="관련 정보"><a href="/">전국 현황</a><a href="/missing">실종자 명단</a><a href="/missing/statistics">현재 공개 수색 통계</a><a href="/guide/missing-report">신고 방법</a><a href="/about/data">자료 출처</a><a href="/about/transparency">운영·정정 안내</a></nav>';
const content = {
  '/statistics': `<h2>경찰청 연도별 실종아동등·가출인 접수 및 해제 현황</h2>
    <p>공개 원자료 기준일 ${source.datasetCutoff}. 미해제는 원자료의 분류별 합계입니다. 이월 등의 영향이 있어 현재 공개 수색 인원과 다를 수 있습니다.</p>
    <table><caption>연도별 신고 통계 (건)</caption><thead><tr><th>연도</th><th>접수</th><th>해제</th><th>미해제</th></tr></thead><tbody>${years.map(y =>
      '<tr><th scope="row">' + y.year + '</th>' + ['received','released','unresolved'].map(k => '<td>' + y.totals[k].toLocaleString('ko-KR') + '</td>').join('') + '</tr>').join('')}</tbody></table>
    <a href="${source.officialPageUrl}">공공데이터포털 경찰청 자료</a>`,
  '/about/transparency': transparency.map(({id, title, text, links}) =>
    '<section id="' + id + '"><h2>' + title + '</h2>' + text.map(line => '<p>' + line + '</p>').join('') +
    '<p>' + links.map(([label, href]) => '<a href="' + href + '">' + label + '</a>').join(' · ') + '</p></section>'
  ).join(''),
  '/about/data': '<h2>공개 수색 정보는 어디에서 오나요?</h2><p>MissingAlert는 <a href="https://www.safe182.go.kr/">경찰청 안전Dream</a> 공개 자료를 정기적으로 확인하는 민간 서비스입니다. 원본 변경이 반영되기까지 시간이 걸릴 수 있습니다.</p><h2>정보가 보이지 않을 때</h2><p>공개가 종료된 사건은 동기화 후 공개 명단에서 제외합니다. 목록에서 사라진 이유를 발견으로 단정하지 마세요. 이전 사진이나 개인정보의 재공유를 멈추고 공식 경로에서 확인하세요.</p><a href="/statistics">경찰청 연도별 신고 통계와 집계 기준</a>',
  '/map': '<h2>발생 지역으로 찾기</h2><p>지도는 공개된 실종 발생 지역을 보여 줍니다. 현재 위치를 나타내지 않으며 주소를 확인할 수 없는 사건은 목록에서 찾아보세요.</p><a href="/missing/recent">최근 실종자 목록</a> · <a href="/alerts">지역 알림 설정</a>',
  '/impact': '<h2>지표 읽는 방법</h2><p>상세 조회는 공개 사건의 상세 화면이 표시된 횟수입니다. 공유와 신고 경로 선택은 참여 의사를 보여 주며 실제 전송이나 신고 접수, 발견 여부까지 확인할 수는 없습니다.</p><a href="/statistics">경찰청 연도별 통계</a>',
  '/alerts': '<h2>관심 지역 알림 받기</h2><p>로그인 후 관심 지역을 선택하고 사용하는 기기에서 알림 권한과 수신 설정을 확인하세요. 서비스 운영 상태, 자료 갱신 시점과 기기 설정에 따라 발송이 지연되거나 중단될 수 있습니다.</p><p>경찰이 발송하는 실종경보문자는 별도로 운영됩니다.</p><a href="/guide/missing-alert-message">실종경보문자를 다시 확인하는 방법</a>',
};

// Keep the Functions HTML independent of each Hosting release’s hashed asset names.
const entries = JSON.parse(read('asset-manifest.json')).entrypoints;
if (!entries.some(x => x.endsWith('.js'))) throw Error('Missing React entry point');
write('portal-entry.js', entries.map(file => {
  const url = JSON.stringify('/' + file);
  return file.endsWith('.css')
    ? `document.head.append(Object.assign(document.createElement('link'),{rel:'stylesheet',href:${url}}));`
    : `document.head.append(Object.assign(document.createElement('script'),{async:false,src:${url}}));`;
}).join('\n'));
// Unknown and account routes should never enter the index as copies of the home page.
const fallback = new JSDOM(shell);
const fallbackDoc = fallback.window.document;
fallbackDoc.querySelector('meta[name=robots]').content = 'noindex,follow,noarchive';
fallbackDoc.querySelector('#public-page-schema').remove();
write('app-shell.html', fallback.serialize());
fallback.window.close();
for (const [route, body] of Object.entries(content)) {
  const dom = new JSDOM(shell);
  const doc = dom.window.document;
  const page = metadata[route];
  doc.title = page.title;
  doc.querySelector('link[rel=canonical]').href = origin + route;
  doc.querySelector('meta[name=description]').content = page.description;
  for (const [key,value] of Object.entries({title:page.ogTitle || page.title, description:page.description, url:origin + route})) {
    doc.querySelector('meta[property="og:' + key + '"]').content = value;
  }
  doc.querySelector('#public-page-schema').textContent = JSON.stringify({
    '@context':'https://schema.org', '@type':'BreadcrumbList',
    itemListElement:[{name:'MissingAlert',item:origin+'/'},{name:page.heading,item:origin+route}]
      .map((item,i) => ({'@type':'ListItem',position:i+1,...item})),
  });
  doc.querySelector('main').innerHTML = '<h1>' + page.heading + '</h1><p>' + page.description + '</p>' + body + links;
  write('landing' + route.replaceAll('/', '-') + '.html', dom.serialize());
  dom.window.close();
}
