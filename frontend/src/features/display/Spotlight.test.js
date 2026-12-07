import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Spotlight from './Spotlight';
import ParticipationPage from './ParticipationPage';

const originalFetch = global.fetch;
const item = {
  id: 'demo', name: '가상 예시', age: '7', region: '서울', missingDate: '2010-05-01',
  photoUrl: null, isLong: true, detailUrl: '/api/v2/display/case/demo?channel=spotlight',
};
const response = (ttl = 120000, items = [item]) => ({
  ok: true, json: async () => ({
    items, total: items.length, checkedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + ttl).toISOString(),
  }),
});
let root, host;
const render = async element => { await act(async () => { root.render(element); }); };
const select = async (index, value) => {
  const field = host.querySelectorAll('select')[index];
  await act(async () => { field.value = value; field.dispatchEvent(new Event('change', { bubbles: true })); });
};

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  global.fetch = jest.fn(async () => response());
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

test('home requests three cases without caching and links through the checked detail', async () => {
  await render(<Spotlight home />);
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('size=3'), expect.objectContaining({ cache: 'no-store' }));
  expect(host.querySelector('li a').getAttribute('href')).toBe(item.detailUrl);
  expect(host.textContent).toContain('실종 당시 7세');
  expect(host.querySelector('a[href="/spotlight"]')).toBeTruthy();
});

test('filter changes immediately clear previous data and ignore a superseded response', async () => {
  let release;
  await render(<Spotlight />);
  fetch.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })).mockResolvedValueOnce(response(120000, []));
  await select(0, 'seoul');
  expect(host.textContent).not.toContain(item.name);
  await select(1, '10');
  await act(async () => { release(response()); });
  expect(fetch.mock.calls[2][0]).toContain('region=seoul&years=10&page=1');
  expect(host.textContent).not.toContain(item.name);
});

test('lease expiry clears the card while a refresh is still pending', async () => {
  fetch.mockResolvedValueOnce(response(6000)).mockImplementation(() => new Promise(() => {}));
  await render(<Spotlight home />);
  expect(host.textContent).toContain(item.name);
  await act(async () => { jest.advanceTimersByTime(6001); });
  expect(host.textContent).not.toContain(item.name);
});

test('back/forward cache restore requires another check and rejects expired data', async () => {
  await render(<Spotlight home />);
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(host.textContent).not.toContain(item.name);
  fetch.mockResolvedValueOnce(response(-1));
  await act(async () => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(host.textContent).not.toContain(item.name);
});

test('widget code and preview use the same selected region, feed and theme', async () => {
  await render(<ParticipationPage widget />);
  await select(0, 'busan');
  await select(1, 'long');
  await select(2, 'dark');
  const parsed = new DOMParser().parseFromString(host.querySelector('textarea').value, 'text/html');
  const src = host.querySelector('iframe').src;
  expect(src).toContain('/embed/region/busan?feed=long&theme=dark');
  expect(parsed.querySelector('iframe').getAttribute('src')).toBe(src);
});

test('page changes focus the new result count only after the new feed arrives', async () => {
  const paged = () => ({
    ok: true,
    json: async () => ({...await response().json(), total: 24}),
  });
  fetch.mockResolvedValueOnce(paged());
  await render(<Spotlight />);
  const heading = host.querySelector('p[tabindex="-1"]');
  heading.scrollIntoView = jest.fn();
  let release;
  fetch.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  await act(async () => host.querySelector('nav button:last-child').click());
  expect(heading.scrollIntoView).not.toHaveBeenCalled();
  await act(async () => { release(paged()); });
  expect(heading.textContent).toContain('2쪽');
  expect(document.activeElement).toBe(heading);
  expect(heading.scrollIntoView).toHaveBeenCalledTimes(1);
});

test('regional participation keeps only the province in notices and tools', async () => {
  window.history.replaceState({}, '', '/participate?region=seoul&personId=private&q=private');
  await render(<ParticipationPage widget={false} />);
  const notice = host.querySelector('#local-notice');
  expect(notice.value).toContain('서울특별시');
  expect(notice.value).toContain('https://missingalert.kr/missing/long-term?region=seoul');
  expect(notice.value).not.toContain('private');
  for (const path of ['/missing/long-term', '/spotlight', '/alerts', '/display', '/participate/widget', '/flyer']) {
    expect(host.querySelector('a[href="' + path + '?region=seoul"]')).toBeTruthy();
  }
  await select(0, 'busan');
  expect(location.search).toBe('?region=busan');
  expect(host.querySelector('#local-notice').value).toContain('부산광역시');
  expect(host.querySelector('#local-notice').value).not.toContain('seoul');
  await select(0, 'all');
  expect(host.querySelector('a[href="/missing/long-term"]')).toBeTruthy();
});

test('notice copy falls back to selecting text and never forwards unrecognized input', async () => {
  window.history.replaceState({}, '', '/participate?region=private');
  await render(<ParticipationPage widget={false} />);
  const notice = host.querySelector('#local-notice');
  expect(notice.value).not.toContain('private');
  const copy = [...host.querySelectorAll('button')].find(b => b.textContent.includes('안내문 복사'));
  await act(async () => copy.click());
  expect(document.activeElement).toBe(notice);
  expect(notice.selectionEnd).toBe(notice.value.length);
});

test('incoming region sets widget preview and return link', async () => {
  window.history.replaceState({}, '', '/participate/widget?region=jeju');
  await render(<ParticipationPage widget />);
  expect(host.querySelector('iframe').src).toContain('/embed/region/jeju?');
  expect(host.querySelector('a[href="/participate?region=jeju"]')).toBeTruthy();
});

test('spotlight and full list share validated province and elapsed-year filters', async () => {
  window.history.replaceState({}, '', '/spotlight?region=seoul&years=5&personId=private');
  await render(<Spotlight />);
  expect(fetch.mock.calls[0][0]).toContain('region=seoul&years=5');
  expect(host.querySelector('a[href="/missing/long-term?region=seoul&years=5"]')).toBeTruthy();
  await select(0, 'all');
  expect(host.querySelector('a[href="/missing/long-term?years=5"]')).toBeTruthy();
  await select(1, 'all');
  expect(host.querySelector('a[href="/missing/long-term"]')).toBeTruthy();
});
