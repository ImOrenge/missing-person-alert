import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {useApiData} from './useApiData';
import {useEmergencyStore} from '../stores/emergencyStore';
import {fetchMissingPersonsSnapshot} from '../services/apiService';
import {isPrivateResource} from '../utils/privateResource';

jest.mock('../services/apiService', () => ({fetchMissingPersonsSnapshot: jest.fn()}));

test('private resources bypass caches even when the API uses a separate origin', () => {
  const origin = 'https://missingalert.kr';
  for (const url of ['/missing/123', '/share/123', '/map?personId=123', '/search?q=private',
    '/api/safe182/photo/123', '/api/public/case-photo/123', 'https://api.example.org/api/v2/display/case/123',
    'https://www.safe182.go.kr/api/lcm/imgView.do']) {
    expect(isPrivateResource(new URL(url, origin), origin)).toBe(true);
  }
  expect(isPrivateResource(new URL('/icons/app.png', origin), origin)).toBe(false);
});

test('offline, failed refresh and restored tabs cannot resurrect an old snapshot', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.createElement('div'));
  const snapshot = {persons:[{id:'case'}],totalCount:1,capped:false};
  const persons = () => useEmergencyStore.getState().missingPersons;
  let release;
  fetchMissingPersonsSnapshot.mockImplementationOnce(() => new Promise(resolve => {release = resolve;}))
    .mockResolvedValueOnce(snapshot).mockRejectedValueOnce(new Error('network'));
  function Consumer() { useApiData(); return null; }
  await act(async () => root.render(<Consumer/>));
  await act(async () => {window.dispatchEvent(new Event('offline')); release(snapshot);});
  expect(persons()).toEqual([]);
  await act(async () => {window.dispatchEvent(new Event('online'));});
  expect(persons()).toEqual(snapshot.persons);
  await act(async () => {window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));});
  expect(persons()).toEqual([]);
  act(() => root.unmount());
});

test('hidden tabs skip snapshot reads and refresh once when visible and stale', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  const root = createRoot(document.createElement('div'));
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const show = async visible => {
    hidden.mockReturnValue(!visible);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  };
  const advance = async minutes => act(async () => { jest.advanceTimersByTime(minutes * 60_000); });
  fetchMissingPersonsSnapshot.mockReset().mockResolvedValue({persons: [{id:'case'}], totalCount:1, capped:false});
  function Consumer() { useApiData(); return null; }
  try {
    await act(async () => root.render(<Consumer/>));
    await advance(10);
    expect(fetchMissingPersonsSnapshot).not.toHaveBeenCalled();
    await show(true);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(1);
    await advance(9);
    await show(false);
    await show(true);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(2);
    await advance(9);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(3);
    await show(false);
    await advance(20);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(3);
    await show(true);
    await show(false);
    await show(true);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(4);
    await show(false);
    await act(async () => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), {persisted:true}));
      window.dispatchEvent(new Event('online'));
    });
    expect(useEmergencyStore.getState().missingPersons).toEqual([]);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(4);
    await show(true);
    expect(fetchMissingPersonsSnapshot).toHaveBeenCalledTimes(5);
  } finally {
    act(() => root.unmount());
    hidden.mockRestore();
    jest.useRealTimers();
  }
});
