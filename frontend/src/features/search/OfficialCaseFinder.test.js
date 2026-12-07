import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ReportCasePicker from '../reports/ReportCasePicker';
import OfficialCaseFinder from './OfficialCaseFinder';

import { trackConversion } from '../../services/conversions';

jest.mock('../../services/conversions', () => ({ trackConversion: jest.fn() }));

const originalFetch = global.fetch;
const item = {
  id: 'demo',
  name: '예시인물',
  region: '서울특별시 종로구',
  missingDate: '2024-02-03',
  age: 23,
  gender: 'F',
  photoUrl: null,
  href: '/missing/demo',
  features: ['빨강 상의', '모자'],
};
const response = (items = [item], hasMore = false, page = 1) => ({
  ok: true,
  json: async () => ({ success: true, items, total: items.length, hasMore, page }),
});
let host, root;
const render = async (node) =>
  act(async () => {
    root.render(node);
  });
const click = async (text, scope = host) =>
  act(async () => {
    [...scope.querySelectorAll('button')].find((button) => button.textContent === text).click();
  });
const lastQuery = () => JSON.parse(fetch.mock.calls[fetch.mock.calls.length - 1][1].body);
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.fetch = jest.fn(async () => response());
  jest.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.useRealTimers();
  global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('case selection resolves the exact ID and clears on a later public withdrawal', async () => {
  const onChange = jest.fn(),
    onResolved = jest.fn();
  const picker = (id) => <ReportCasePicker caseId={id} onChange={onChange} onResolved={onResolved} />;
  await render(picker(''));
  await click('이 사건 선택');
  expect(onChange).toHaveBeenCalledWith('demo');
  await render(picker('demo'));
  expect(lastQuery()).toEqual({ id: 'demo' });
  expect(onResolved).toHaveBeenLastCalledWith('예시인물 · 서울특별시 종로구 · 2024-02-03 실종');
  fetch.mockResolvedValueOnce(response([]));
  await act(async () => {
    jest.advanceTimersByTime(60000);
  });
  expect(onResolved).toHaveBeenLastCalledWith('');
  expect(host.textContent).not.toContain(item.name);
  await click('다른 사건 찾기');
  expect(onChange).toHaveBeenLastCalledWith('');
});

test('an earlier lookup cannot replace a newer ID or validate a mismatched result', async () => {
  let finish;
  fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const onResolved = jest.fn();
  const picker = (id) => <ReportCasePicker caseId={id} onChange={jest.fn()} onResolved={onResolved} />;
  await render(picker('demo'));
  await render(picker('another'));
  await act(async () => {
    finish(response());
  });
  expect(onResolved).toHaveBeenLastCalledWith('');
  expect(host.textContent).toContain('현재 연결할 수 없는 사건');
});

test('color and accessory selections support keyword-free search, pagination, report link and reset', async () => {
  await render(<OfficialCaseFinder />);
  await click('실종일·성별·연령·옷차림 선택하기');
  const groups = host.querySelectorAll('fieldset');
  await click('빨강', groups[0]);
  await click('검정', groups[1]);
  await click('모자', groups[2]);
  await click('안경', groups[2]);
  await click('안경', groups[2]);
  expect(host.textContent).not.toContain(item.name);
  fetch.mockResolvedValueOnce(response([item], true));
  await click('공식 사건 찾기');
  expect(trackConversion).toHaveBeenCalledWith('missing_search');
  expect(fetch.mock.calls[1][0]).toMatch(/\/api\/search\/official-cases$/);
  expect(lastQuery()).toMatchObject({
    q: '',
    topColor: 'red',
    bottomColor: 'black',
    accessories: ['hat'],
    page: 1,
  });
  expect(host.querySelector('a[href="/reports/new?personId=demo"]')).toBeTruthy();
  await click('다음');
  expect(lastQuery()).toMatchObject({ page: 2, topColor: 'red' });
  await click('조건 초기화');
  expect(lastQuery()).toMatchObject({ page: 1, topColor: '', bottomColor: '', accessories: [] });
});

test('network failure blocks resolution until successful retry', async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 503 });
  const onResolved = jest.fn();
  await render(<ReportCasePicker caseId="demo" onChange={jest.fn()} onResolved={onResolved} />);
  expect(onResolved).toHaveBeenLastCalledWith('');
  await click('다시 시도');
  expect(onResolved).toHaveBeenLastCalledWith(expect.stringContaining(item.name));
});

test('returning from preview rechecks publication and falls back to search when the case is withdrawn', async () => {
  const finder = (active) => <OfficialCaseFinder active={active} onSelect={() => {}} />;
  await render(finder(true));
  await click('이 사건 선택');
  await render(finder(false));
  expect(host.textContent).not.toContain(item.name);
  const search = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === '공식 사건 찾기');
  search.scrollIntoView = jest.fn();
  fetch.mockResolvedValueOnce(response([]));
  await render(finder(true));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(host.textContent).not.toContain(item.name);
  expect(document.activeElement).toBe(search);
});

const change = (element, value) =>
  act(async () => {
    const prototype = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });

test('date ranges combine with names, regions and appearance; invalid dates do not reach the API', async () => {
  await render(<OfficialCaseFinder initialQuery="김 예" initialRegion="seoul" />);
  expect(lastQuery()).toMatchObject({ q: '김 예', region: 'seoul', sort: 'relevance' });
  await click('실종일·성별·연령·옷차림 선택하기');
  const [from, to] = host.querySelectorAll('input[type=date]');
  await change(from, '2025-03-10');
  await change(to, '2025-03-09');
  await click('공식 사건 찾기');
  expect(host.querySelector('[role=alert]').textContent).toContain('시작일');
  expect(fetch).toHaveBeenCalledTimes(1);
  await change(to, '2025-03-10');
  await click('안경', host.querySelectorAll('fieldset')[2]);
  await click('공식 사건 찾기');
  expect(lastQuery()).toMatchObject({
    dateFrom: '2025-03-10',
    dateTo: '2025-03-10',
    accessories: ['glasses'],
    region: 'seoul',
  });
  expect(document.activeElement.textContent).toContain('공식 사건 1건');
  await change(
    [...host.querySelectorAll('select')].find((s) => s.textContent.includes('관련도순')),
    'date',
  );
  expect(lastQuery()).toMatchObject({ sort: 'date', page: 1, q: '김 예' });
  await act(async () => host.querySelector('[aria-label="안경 조건 해제"]').click());
  expect(lastQuery()).toMatchObject({ sort: 'date', page: 1, accessories: [], dateFrom: '2025-03-10' });
});

test('no matches offer another region, broader search, official guidance and scoped alerts', async () => {
  fetch.mockImplementation(async () => response([]));
  await render(<OfficialCaseFinder initialQuery="ㄱㅁ" initialRegion="seoul" />);
  expect(host.textContent).toContain('일치하는 공개 사건이 없습니다.');
  for (const href of ['/alerts?region=seoul', '/missing/recent', 'https://www.safe182.go.kr/']) {
    expect(host.querySelector('a[href="' + href + '"]')).toBeTruthy();
  }
  await click('경기도');
  expect(lastQuery()).toMatchObject({ region: 'gyeonggi', q: 'ㄱㅁ', page: 1 });
  await click('전국으로 넓혀 찾기');
  expect(lastQuery()).toMatchObject({ region: 'all', q: 'ㄱㅁ', page: 1 });
  expect(host.querySelector('a[href="/alerts"]')).toBeTruthy();
});

test('contacts never leave the finder and a failed request does not present an empty search', async () => {
  await render(<OfficialCaseFinder initialQuery="010 1234 5678" />);
  await click('공식 사건 찾기');
  expect(fetch).not.toHaveBeenCalled();
  expect(host.querySelector('[role=alert]').textContent).toContain('개인정보');
  await change(host.querySelector('input[type=search]'), '김예');
  fetch.mockResolvedValueOnce({ ok: false, status: 503 });
  await click('공식 사건 찾기');
  expect(host.textContent).toContain('조회 실패');
  expect(host.textContent).not.toContain('일치하는 공개 사건이 없습니다.');
  await click('다시 시도');
  expect(host.textContent).toContain(item.name);
});

test('when the last page empties after closure the first page remains reachable', async () => {
  fetch.mockResolvedValueOnce(response([item], true)).mockResolvedValueOnce(response([], false, 2));
  await render(<OfficialCaseFinder />);
  await click('다음');
  expect(host.textContent).not.toContain(item.name);
  await click('첫 페이지로 돌아가기');
  expect(lastQuery().page).toBe(1);
  expect(host.textContent).toContain(item.name);
});
