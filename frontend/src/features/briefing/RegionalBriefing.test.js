import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import RegionalBriefing from './RegionalBriefing';
import AlertSubscriptionsPage from '../alerts/AlertSubscriptionsPage';
import { regions } from '../display/regions';
import { getAlertSubscriptions, saveAlertSubscriptions } from '../../services/alertSubscriptionService';
jest.mock('../../services/alertSubscriptionService', () => ({
  getAlertSubscriptions: jest.fn(),
  saveAlertSubscriptions: jest.fn(),
}));
const originalFetch = global.fetch;
let root, container;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  global.fetch = jest.fn();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT;
  jest.clearAllMocks();
});
const reply = (data) => ({ ok: true, json: async () => data });
const click = async (text) =>
  act(async () =>
    Array.from(container.querySelectorAll('button'))
      .find((el) => el.textContent.includes(text))
      .click(),
  );
test('regional choice persists and zero counts are distinct from missing data', async () => {
  const totals = Object.fromEntries(
    regions.map(({ slug }) => [slug, { active: slug === 'seoul' ? 123 : 0, added: 0, removed: 0 }]),
  );
  fetch.mockResolvedValue(
    reply({
      totals,
      since: '2026-11-30',
      through: '2026-12-06',
      checkedAt: '2026-12-06',
      generatedAt: '2026-12-06',
    }),
  );
  await act(async () => root.render(<RegionalBriefing />));
  expect(container.textContent).toContain('0건');
  const select = container.querySelector('select');
  act(() => {
    select.value = 'seoul';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.textContent).toContain('123건');
  expect(container.querySelector('a').pathname).toBe('/missing/region/seoul');
  await act(async () => root.render(<RegionalBriefing key="again" />));
  expect(container.querySelector('select').value).toBe('seoul');
  fetch.mockRejectedValue(new Error());
  await act(async () => root.render(<RegionalBriefing key="failed" />));
  expect(container.textContent).toContain('최신 집계를 확인할 수 없습니다');
  expect(container.textContent).not.toContain('0건');
});
test('favorite edits preserve regional and quiet settings, remove closed identities and never prompt for push on an unchanged preference', async () => {
  window.history.replaceState({}, '', '/alerts?personId=new');
  const settings = {
    caseIds: ['old'],
    regionCodes: ['seoul'],
    radius: { regionCode: 'seoul', distanceKm: 10 },
    quietHours: { enabled: true, start: '20:30', end: '06:00', allowEmergency: false },
    pushEnabled: true,
  };
  getAlertSubscriptions.mockResolvedValue({ ...settings, deliveryReady: true });
  saveAlertSubscriptions.mockResolvedValue(true);
  fetch.mockResolvedValue(
    reply({
      items: [
        { id: 'old', state: 'closed', name: '숨겨야할이름' },
        { id: 'new', state: 'active', name: '공개예시' },
      ],
    }),
  );
  const enable = jest.fn();
  await act(async () => root.render(<AlertSubscriptionsPage pushStatus="prompt" enablePush={enable} />));
  expect(container.textContent).not.toContain('숨겨야할이름');
  expect(container.textContent).toContain('공개 종료');
  await click('관심 목록에 추가');
  await click('삭제');
  await click('설정 저장');
  expect(saveAlertSubscriptions).toHaveBeenCalledWith({ ...settings, caseIds: ['new'] });
  expect(enable).not.toHaveBeenCalled();
});
