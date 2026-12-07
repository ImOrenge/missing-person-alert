import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import apiClient from '../../services/apiClient';
import {AdminSyncStatus, OfficialSyncNotice} from './OfficialSyncStatus';

jest.mock('../../services/apiClient', () => ({get:jest.fn()}));
let root, host;
const previousFetch = global.fetch;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  jest.useFakeTimers();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  global.fetch = previousFetch;
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('a later failure replaces the healthy notice with the official source link', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({ok:true,json:async()=>({status:'healthy',message:'전체 확인 완료',completeAt:'2026-12-07T00:00:00Z'})})
    .mockRejectedValueOnce(Error('offline'));
  await act(async()=>root.render(<OfficialSyncNotice/>));
  expect(host.textContent).toContain('전체 확인 완료');
  expect(global.fetch.mock.calls[0][1]).toMatchObject({credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
  await act(async()=>jest.advanceTimersByTime(300000));
  expect(host.textContent).not.toContain('전체 확인 완료');
  expect(host.querySelector('a').href).toBe('https://www.safe182.go.kr/');
});

test('operators see collection anomalies, stale watchdog and recovery history', async () => {
  apiClient.get.mockResolvedValue({data:{issues:['count_drop'],previous:200,received:100,monitorStale:true,
    history:[{at:null,issues:[],previous:null,received:200}]}});
  await act(async()=>root.render(<AdminSyncStatus/>));
  expect(host.textContent).toContain('수집 건수 급감');
  expect(host.textContent).toContain('감시 작업 기록 지연');
  expect(host.querySelector('ol').textContent).toContain('정상');
});
