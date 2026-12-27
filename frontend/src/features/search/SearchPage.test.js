import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { fetchSearchSuggestions, searchPublicRecords } from '../../services/searchService';
import SearchPage from './SearchPage';

jest.mock('../../services/searchService', () => ({ searchPublicRecords: jest.fn(), fetchSearchSuggestions: jest.fn() }));
jest.mock('../../services/conversions', () => ({trackConversion:jest.fn()}));
jest.mock('../../services/analyticsService', () => ({ logPublicImpactEvent: jest.fn() }));
jest.mock('./OfficialCaseFinder', () => ({initialQuery, initialRegion}) => <output>{initialRegion}/{initialQuery}</output>);
jest.mock('../../components/analytics/CaseImpressionTracker', () => ({children}) => children(null));

let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  fetchSearchSuggestions.mockReset().mockResolvedValue([]);
  searchPublicRecords.mockReset().mockResolvedValue({ total: 0, items: [] });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState({}, '', '/');
});
async function open(url) {
  window.history.replaceState({}, '', url);
  await act(async () => { root.render(<SearchPage enabled onOpenMap={() => {}} />); });
}
async function edit(text) {
  const input = host.querySelector('#public-search-query');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
}
const button = label => Array.from(host.querySelectorAll('button')).find(node => node.textContent.trim() === label);

it('runs a region-only deep link with the same region constraint', async () => {
  await open('/search?region=서울특별시');
  expect(searchPublicRecords.mock.calls[0][0]).toMatchObject({ q: '', region: '서울특별시', tab: 'all', page: 1, sort: 'relevance' });
  expect(host.textContent).toContain('검색 결과 0건');
  await act(async () => button('필터 초기화').click());
  expect(host.textContent).not.toContain('검색 결과 0건');
});

it('focuses invalid input without offering a stale retry or stale count', async () => {
  await open('/search?q=서울');
  const input = await edit('김');
  await act(async () => button('검색').click());
  expect(document.activeElement).toBe(input);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(button('다시 시도')).toBeUndefined();
  expect(host.textContent).not.toContain('검색 결과 0건');
  expect(searchPublicRecords).toHaveBeenCalledTimes(1);
  await edit('부산');
  await act(async () => button('뉴스').click());
  expect(searchPublicRecords.mock.calls[1][0]).toMatchObject({ q: '부산', tab: 'news' });
});

it('permits retry for a failed request while the displayed conditions match', async () => {
  searchPublicRecords.mockRejectedValueOnce(new Error('연결 오류'));
  await open('/search?q=서울');
  await act(async () => button('다시 시도').click());
  expect(searchPublicRecords).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain('검색 결과 0건');
});

const resultRow = {
  id: '42', kind: 'case', title: '공개 사례', summary:'회색 상의', sourceLabel:'안전Dream',
  missingDate:'2026-11-09', href:'/missing/42', thumbnailUrl:'/api/public/case-photo/42',
};

it('sorts and paginates with URL history, focus restoration and date labels', async () => {
  searchPublicRecords.mockImplementation(async ({page}) => ({
    total:31, items:[resultRow], page:{limit:30,hasMore:page===1}, capped:false,
  }));
  await open('/search?q=서울');
  expect(host.textContent).toContain('2026-11-09 실종');
  const api = (process.env.REACT_APP_API_URL || '').replace(/\/+$/, '');
  expect(host.querySelector('img').getAttribute('src')).toBe(api + '/api/public/case-photo/42?size=thumb');
  await act(async () => host.querySelector('img').dispatchEvent(new Event('error')));
  expect(host.textContent).toContain('사진을 불러올 수 없습니다');
  expect(host.querySelector('a[href="/missing/42"]')).toBeTruthy();
  await act(async () => button('다음 페이지').click());
  expect(window.location.search).toContain('page=2');
  expect(searchPublicRecords.mock.calls[1][0].page).toBe(2);
  expect(document.activeElement.textContent).toContain('검색 결과 31건');
  expect(button('다음 페이지').disabled).toBe(true);
  const sort=host.querySelector('select');
  await act(async () => {sort.value='date';sort.dispatchEvent(new Event('change',{bubbles:true}));});
  expect(window.location.search).toContain('sort=date');
  expect(window.location.search).not.toContain('page=');
  expect(searchPublicRecords.mock.calls[2][0]).toMatchObject({page:1,sort:'date'});
  await act(async () => {
    window.history.replaceState({},'', '/search?q=서울&page=2');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(searchPublicRecords.mock.calls[3][0]).toMatchObject({page:2,sort:'relevance'});
});

it('provides nearby reruns and official links when no matches are found', async () => {
  await open('/search?q=서울%20회색');
  expect(host.querySelector('a[href="/alerts?region=seoul"]')).not.toBeNull();
  expect(host.querySelector('a[href="/missing/recent"]')).not.toBeNull();
  expect(host.querySelector('a[href="https://www.safe182.go.kr/"]')).not.toBeNull();
  await act(async () => button('경기도').click());
  expect(searchPublicRecords.mock.calls[1][0]).toMatchObject({region:'경기도',q:'회색',page:1});
});

it('hands draft clues and district words to the detailed finder and supports slug deep links', async () => {
  await open('/search?region=서울%20강서구');
  await edit('김');
  await act(async () => button('연령·성별·실종 기간으로 좁히기').click());
  expect(host.querySelector('output').textContent).toBe('seoul/김 강서구');
  expect(window.location.search).toContain('mode=appearance');
  await act(async () => {
    window.history.replaceState({},'', '/search?mode=appearance&region=busan');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(host.querySelector('output').textContent).toBe('busan/');
});

it('distinguishes partial data from no matches and retries the unavailable source', async () => {
  searchPublicRecords.mockResolvedValueOnce({total:0,items:[],unavailableSources:['news'],capped:true});
  await open('/search?q=서울');
  expect(host.querySelector('[role="alert"]').textContent).toContain('뉴스');
  expect(host.textContent).toContain('확인된 자료에서');
  expect(host.textContent).toContain('범위가 제한');
  expect(button('다음 페이지')).toBeUndefined();
  await act(async () => button('다시 시도').click());
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

it('blocks private input in either field before sending a search or suggestion and strips deep-link details', async () => {
  jest.useFakeTimers();
  try {
    await open('/search?q=서울&region=010-1234-5678');
    expect(window.location.search).not.toContain('1234');
    expect(host.querySelector('[role="alert"]').textContent).toContain('연락처');
    await edit('서울시');
    await act(async () => {jest.advanceTimersByTime(500);button('검색').click();});
    expect(searchPublicRecords).not.toHaveBeenCalled();
    expect(fetchSearchSuggestions).not.toHaveBeenCalled();
  } finally {jest.useRealTimers();}
});

it('recovers from an empty later page without losing the query', async () => {
  await open('/search?q=서울&page=5');
  await act(async () => button('첫 페이지로 이동').click());
  expect(searchPublicRecords.mock.calls[1][0]).toMatchObject({q:'서울',page:1});
});
