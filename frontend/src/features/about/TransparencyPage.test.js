import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import TransparencyPage from './TransparencyPage';

jest.mock('../../services/apiClient', () => ({}));
test('transparency keeps correction contacts and removal guidance available during a sync outage', async () => {
  const previousFetch = global.fetch;
  const previousAct = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.fetch = jest.fn().mockResolvedValue({ok: false});
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<TransparencyPage />));
    expect(host.querySelector('[data-sync-status]').textContent).toContain('수집 상태를 확인하지 못했습니다');
    expect(host.querySelector('#withdrawal').textContent).toContain('인쇄물을 회수');
    expect(host.querySelector('#correction a[href^="mailto:"]')).toBeTruthy();
    for (const href of ['/privacy', '/missing/long-term', '/participate', '/about/data']) {
      expect(host.querySelector('a[href="' + href + '"]')).toBeTruthy();
    }
    for (const link of host.querySelectorAll('nav a')) expect(host.querySelector(link.hash)).toBeTruthy();
  } finally {
    act(() => root.unmount());
    global.fetch = previousFetch;
    global.IS_REACT_ACT_ENVIRONMENT = previousAct;
  }
});
