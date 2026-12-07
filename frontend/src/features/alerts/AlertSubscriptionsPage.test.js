import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import AlertSubscriptionsPage from './AlertSubscriptionsPage';
import { getAlertSubscriptions, saveAlertSubscriptions } from '../../services/alertSubscriptionService';
import { trackConversion } from '../../services/conversions';

jest.mock('./FavoriteCases', () => () => null);
jest.mock('../../services/conversions', () => ({ trackConversion: jest.fn() }));
jest.mock('../../services/alertSubscriptionService', () => ({
  getAlertSubscriptions: jest.fn(), saveAlertSubscriptions: jest.fn(),
}));

test('regional suggestion preserves prior choices and counts only a newly saved subscription', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState({}, '', '/alerts?region=seoul');
  getAlertSubscriptions.mockResolvedValue({
    caseIds: [], regionCodes: ['busan'], radius: null, pushEnabled: true,
    quietHours: { enabled: false, start: '22:00', end: '07:00', allowEmergency: true },
    deliveryReady: false,
  });
  saveAlertSubscriptions.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(false);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const click = (label) => act(async () => {
    [...host.querySelectorAll('button')].find(button => button.textContent === label).click();
  });
  try {
    await act(async () => root.render(<AlertSubscriptionsPage pushStatus="enabled" />));
    await click('서울 관심 지역에 추가');
    expect(saveAlertSubscriptions).not.toHaveBeenCalled();
    await click('설정 저장');
    expect(trackConversion).not.toHaveBeenCalled();
    await click('설정 저장');
    await click('설정 저장');
    expect(saveAlertSubscriptions).toHaveBeenLastCalledWith(expect.objectContaining({ regionCodes: ['busan', 'seoul'] }));
    expect(trackConversion.mock.calls).toEqual([['alert_subscribe']]);
  } finally {
    act(() => root.unmount());
    host.remove();
    window.history.replaceState({}, '', '/');
  }
});
