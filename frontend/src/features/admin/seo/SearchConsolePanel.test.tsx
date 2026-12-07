// @ts-nocheck -- CRA excludes Jest globals from application type checking.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import SearchConsolePanel from './SearchConsolePanel';
import IndexInspection from './IndexInspection';
import api from '../../../services/apiClient';

jest.mock('../../../services/apiClient', () => ({get: jest.fn(), post: jest.fn()}));

const current = {clicks: 2, impressions: 200, ctr: 0.01, position: 4};
const previous = {clicks: 5, impressions: 100, ctr: 0.05, position: 6};
const page = {path: '/missing', current, previous};
const dashboard = {
  configured:true, site:'sc-domain:missingalert.kr', syncing:false, lastSuccess:'2026-12-03T00:00:00Z',
  lastAttempt:null, error:null,
  regionalActions:[{slug:'seoul',entries:32,subscriptions:4},{slug:'busan',entries:1,subscriptions:0}],
  report:{
    current:{start:'2026-11-24',end:'2026-11-30',totals:current},
    previous:{start:'2026-11-17',end:'2026-11-23',totals:previous},
    daily:[{date:'2026-11-24',...current}], pages:[page], opportunities:[page],
    queries:[{query:'실종자 찾기',...current}],
    overlaps:[{query:'실종자 찾기',pages:[{path:'/missing',...current},{path:'/missing/recent',...previous}]}],
    regions:[{slug:'seoul',current,previous}], truncated:true,
  },
};
let host, root;
const render = async node => act(async () => {root.render(node);});
const show = (range = 7) => render(<SearchConsolePanel key={range} range={range} refresh={0}/>);
const button = label => Array.from(host.querySelectorAll('button')).find(b => b.textContent.includes(label));
const click = async label => act(async () => {button(label).click();});
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  api.get.mockResolvedValue({data:dashboard});
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.resetAllMocks();
  jest.useRealTimers();
});

test('shows percentage points, improved rank, page candidates, overlapping paths and distinct local actions', async () => {
  await show();
  expect(api.get).toHaveBeenCalledWith('/api/admin/search-console',{params:{range:7},signal:expect.any(AbortSignal)});
  expect(host.textContent).toContain('-4%p');
  expect(host.textContent).toContain('2위 상승');
  expect(host.textContent).toContain('표시 한도');
  await click('평균 순위');
  expect(host.textContent).toContain('일별 평균 순위');
  await click('클릭률 개선 후보');
  expect(host.textContent).toContain('노출 100회 이상');
  await click('주요 검색어');
  expect(host.textContent).toContain('실종자 찾기');
  await click('검색어 중복');
  expect(host.querySelector('a[href="/missing/recent"]')).not.toBeNull();
  await click('지역별 성과');
  expect(host.textContent).toContain('서울특별시');
  expect(host.textContent).toContain('지역 조회 32건 · 알림 설정 4건');
  expect(host.textContent).toContain('부산광역시');
});

test('unconfigured deployments show setup without sync or inspection requests', async () => {
  api.get.mockResolvedValueOnce({data:{configured:false,report:null}});
  await show();
  expect(host.textContent).toContain('연동 전');
  expect(button('동기화')).toBeUndefined();
  expect(host.querySelector('form')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});

test('manual sync polls the current range to completion and keeps last successful figures on failure', async () => {
  jest.useFakeTimers();
  await show(90);
  api.post.mockResolvedValueOnce({data:{...dashboard,syncing:true}});
  await click('전체 기간 동기화');
  expect(api.post).toHaveBeenCalledWith('/api/admin/search-console/sync',{},expect.objectContaining({params:{range:90}}));
  expect(button('전체 기간 동기화').disabled).toBe(true);
  api.get.mockResolvedValueOnce({data:{...dashboard,error:'권한을 확인하세요.'}});
  await act(async () => {jest.advanceTimersByTime(8000);});
  expect(host.textContent).toContain('권한을 확인하세요.');
  expect(host.textContent).toContain('마지막으로 불러온 자료');
  expect(host.textContent).toContain('2026-11-30');
  await act(async () => {jest.advanceTimersByTime(8000);});
  expect(api.get).toHaveBeenCalledTimes(2);
});

test('late responses cannot overwrite a newly selected range and request errors can be retried', async () => {
  let finish;
  api.get.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
  await show();
  api.get.mockRejectedValueOnce({response:{data:{error:'권한 부족'}}});
  await show(28);
  expect(api.get.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => {finish({data:dashboard});});
  expect(host.textContent).toContain('권한 부족');
  expect(host.textContent).not.toContain('2026-11-30');
  await click('검색 성과 다시 조회');
  expect(host.textContent).toContain('2026-11-30');
});

test('rejects external paths and query strings before calling inspection', async () => {
  await show();
  const input = host.querySelector('input');
  for (const path of ['//example.com', '/search?q=private', '/missing#fragment']) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,path);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await click('색인 확인');
    expect(host.textContent).toContain('사이트 경로만');
  }
  expect(api.post).not.toHaveBeenCalled();
  api.post.mockResolvedValueOnce({data:{verdict:'NEUTRAL', caseStatus:null}});
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,'/missing/region/gyeonggi/수원시 팔달구');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await click('색인 확인');
  expect(api.post).toHaveBeenCalledWith('/api/admin/search-console/inspect',{path:'/missing/region/gyeonggi/수원시 팔달구'},expect.any(Object));
});

test('withdrawn indexed cases prompt separate manual review and never submit a removal', async () => {
  api.post.mockResolvedValueOnce({data:{caseStatus:'withdrawn', verdict:'PASS', checkedAt:'2026-12-03T00:00:00Z',
    coverageState:'색인에 등록됨', indexingState:'INDEXING_ALLOWED',pageFetchState:'SUCCESSFUL',robotsTxtState:'ALLOWED',lastCrawlTime:null}});
  await render(<IndexInspection caseId="42" />);
  await click('이 사건 색인 확인');
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith('/api/admin/search-console/inspect',{path:'/missing/42'},expect.any(Object));
  expect(host.textContent).toContain('색인에 남아 있을 수 있습니다');
});
