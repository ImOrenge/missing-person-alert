import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import BoardPage from './BoardPage';

const originalFetch = global.fetch;
const sample = id => ({
  id, name: '가상 사례 ' + id, region: '서울', missingDate: '2020-01-01', age: '10',
  isLong: true, detailUrl: '/api/v2/display/case/' + id + '?channel=board',
  photoUrl: '/api/v2/display/case/' + id + '/photo?channel=board',
});
const response = (items, total = items.length) => ({
  ok: true, json: async () => ({
    items, total, checkedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 120000).toISOString(),
  }),
});

let root, container;
const open = async (query = '?play=1') => {
  window.history.replaceState({}, '', '/display' + query);
  await act(async () => { root.render(<BoardPage />); });
};
const click = async label => {
  await act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === label).click(); });
};
const advance = async ms => { await act(async () => { jest.advanceTimersByTime(ms); }); };

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  global.fetch = jest.fn(async () => response([sample('one'), sample('two')]));
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.useRealTimers();
  global.fetch = originalFetch;
  window.history.replaceState({}, '', '/');
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('settings generate a reusable address with validated options without fetching personal data', async () => {
  await open('?region=seoul&speed=1&orientation=bad&feed=recent');
  const url = new URL(container.querySelector('input[readonly]').value);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    region: 'seoul', speed: '20', orientation: 'auto', feed: 'recent', play: '1',
  });
  expect(fetch).not.toHaveBeenCalled();
});

test('photo and locally rendered QR link change together, even across a page boundary', async () => {
  const first = Array.from({ length: 5 }, (_, i) => sample(String(i)));
  fetch.mockImplementation(async url => response(url.includes('page=2') ? [sample('5')] : first, 6));
  await open('?play=1&speed=15');
  const code = () => container.querySelector('.ma-board-qr svg').innerHTML;
  const before = code();
  await advance(15000);
  expect(code()).not.toEqual(before);
  expect(container.querySelector('img').src).toContain('/1/photo');
  expect(container.querySelector('.ma-board-qr').href).toContain('/1?channel=board');
  await click('이전');
  await click('이전');
  expect(container.querySelector('img').src).toContain('/5/photo');
  await click('다음');
  expect(container.querySelector('img').src).toContain('/0/photo');
});

test('pause stops rotation while withdrawal still removes the photo, name and QR', async () => {
  await open();
  await click('일시 정지');
  await advance(20000);
  expect(container.textContent).toContain('가상 사례 one');
  fetch.mockImplementation(async () => response([]));
  await advance(40000);
  expect(container.textContent).not.toContain('가상 사례');
  expect(container.querySelector('img,svg')).toBeNull();
});

test('one case alternates with guidance and an offline event clears identifying information', async () => {
  fetch.mockImplementation(async () => response([sample('one')]));
  await open();
  await advance(20000);
  expect(container.textContent).toContain('감사합니다');
  await advance(20000);
  expect(container.querySelector('img')).not.toBeNull();
  act(() => window.dispatchEvent(new Event('offline')));
  expect(container.querySelector('img,svg')).toBeNull();
  expect(container.textContent).not.toContain('가상 사례');
});
