import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import HomeRegion from './HomeRegion';
import DeferredDashboardMiniMap from '../../components/DeferredDashboardMiniMap';

jest.mock('../../components/DashboardMiniMap', () => () => '요청한 지도');

const key = 'missingalert.home.region.v1';
const originalFetch = global.fetch;
const item = {id: 'test', name: '예시인물', missingDate: '2025-01-15', region: '서울특별시 중구',
  photoUrl: '/api/public/case-photo/test', href: '/missing/test'};
const response = (items = [item]) => ({ok: true, json: async () => ({
  success: true, districts: ['중구'], total: items.length, items, order: 'firstIngested',
})});
let host, root;
const render = async (node = <HomeRegion onAppearance={jest.fn()} />) => act(async () => { root.render(node); });
const click = async text => act(async () => {
  [...host.querySelectorAll('button')].find(button => button.textContent.includes(text)).click();
});
const select = async (n, value) => act(async () => {
  const element = host.querySelectorAll('select')[n];
  element.value = value;
  element.dispatchEvent(new Event('change', {bubbles: true}));
});
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.fetch = jest.fn(async () => response());
  localStorage.clear();
  jest.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.useRealTimers();
  jest.restoreAllMocks();
  localStorage.clear();
  global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('only saves a manually confirmed region and district, restores and removes it', async () => {
  await render();
  expect(fetch).not.toHaveBeenCalled();
  await click('관심 지역 선택');
  await select(0, 'seoul');
  await select(1, '중구');
  expect(localStorage.getItem(key)).toBeNull();
  await click('관심 지역 저장');
  const choice = {region: 'seoul', district: '중구'};
  expect(JSON.parse(localStorage.getItem(key))).toEqual(choice);
  await render(null);
  await render();
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual(choice);
  expect(host.textContent).toContain('서비스에 처음 등록된');
  expect(host.querySelector('img').srcset).toContain('?size=160');
  expect(host.querySelector('a[href^="/alerts"]').search).toBe('?region=seoul');
  expect(new URLSearchParams(host.querySelector('a[href^="/search"]').search).get('region')).toBe('서울특별시 중구');
  await click('관심 지역 변경');
  await click('저장 해제');
  expect(localStorage.getItem(key)).toBeNull();
  expect(host.textContent).not.toContain(item.name);
});

test('ignores corrupt preferences and still previews if storage is disabled', async () => {
  localStorage.setItem(key, '{"region":"seoul","district":"010-0000-0000"}');
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error(); });
  await render();
  expect(fetch).not.toHaveBeenCalled();
  await click('관심 지역 선택');
  await select(0, 'seoul');
  await click('관심 지역 저장');
  expect(host.textContent).toContain('이번 화면에만');
  expect(host.textContent).toContain(item.name);
});

test('withdrawal refresh removes old cards and failed reads allow retry', async () => {
  localStorage.setItem(key, JSON.stringify({region:'seoul',district:'중구'}));
  await render();
  fetch.mockResolvedValueOnce(response([]));
  await act(async () => jest.advanceTimersByTime(60000));
  expect(host.textContent).not.toContain(item.name);
  expect(host.textContent).toContain('표시할 공개 사건이 없습니다');
  fetch.mockRejectedValueOnce(new Error());
  await act(async () => jest.advanceTimersByTime(60000));
  await click('다시 시도');
  expect(host.textContent).toContain(item.name);
});

test('changing region discards a late response and clears the previous district', async () => {
  localStorage.setItem(key, JSON.stringify({region:'seoul',district:'중구'}));
  let finish;
  fetch.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
  fetch.mockResolvedValueOnce(response([]));
  await render();
  await click('관심 지역 변경');
  await select(0, 'busan');
  await act(async () => finish(response()));
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({region:'busan',district:''});
  expect(host.textContent).not.toContain(item.name);
});

test('map component is loaded only after a deliberate request', async () => {
  await render(<DeferredDashboardMiniMap />);
  expect(host.textContent).not.toContain('요청한 지도');
  await click('지도 미리보기 불러오기');
  expect(host.textContent).toContain('요청한 지도');
});
