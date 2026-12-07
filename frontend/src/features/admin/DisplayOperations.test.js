import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { getAuth } from 'firebase/auth';
import apiClient from '../../services/apiClient';
import DisplayOperations from './DisplayOperations';

jest.mock('firebase/auth', () => ({ getAuth: jest.fn() }));
jest.mock('../../services/apiClient', () => ({ get: jest.fn(), post: jest.fn() }));

let root, container;
const renew = jest.fn();
const settings = {
  controls: { paused: true, flyer: true, photosEnabled: false, flyerPhotosEnabled: false },
  flyerPhotosInherited: true,
  canEnablePhotos: false,
  holds: [],
};
const button = (label) => Array.from(container.querySelectorAll('button')).find((el) => (el.getAttribute('aria-label') || el.textContent) === label);
const hint = (el) => el.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id).textContent).join(' ');
const enterReason = () => act(() => {
  const input = container.querySelector('input[required]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '권한 확인');
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  getAuth.mockReturnValue({ currentUser: { getIdToken: renew } });
  apiClient.get.mockResolvedValue({ data: settings });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<DisplayOperations />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
  jest.resetAllMocks();
});

test('explains permissions, required reason and channel pauses next to the flyer switches', () => {
  const allow = button('전단지 사진 게시 허용하기');
  const pin = button('전단지 사진을 현재 상태(중단)로 별도 설정');
  expect(hint(allow)).toContain('전체 게시 중단');
  expect(hint(allow)).toContain('QR 전단지 채널이 중단');
  expect(hint(allow)).toContain('전단지 사진 게시 권한');
  expect(hint(pin)).toContain('변경 사유');
  expect(hint(button('QR 전단지 제작 허용하기'))).toContain('전단지 사진 게시도 허용');
  expect(pin.disabled).toBe(true);
  enterReason();
  expect(hint(allow)).not.toContain('변경 사유');
  expect(allow.disabled).toBe(true);
  expect(pin.disabled).toBe(false);
});

test('refresh renews the token before loading permissions and preserves the reason', async () => {
  enterReason();
  expect(renew).not.toHaveBeenCalled();
  apiClient.get.mockImplementationOnce(async () => {
    expect(renew).toHaveBeenCalledWith(true);
    return { data: { ...settings, canEnablePhotos: true } };
  });
  await act(async () => button('새로고침').click());
  const allow = button('전단지 사진 게시 허용하기');
  expect(allow.disabled).toBe(false);
  expect(hint(allow)).not.toContain('권한이 없습니다');
  expect(apiClient.post).not.toHaveBeenCalled();
});

test('failed token renewal clears stale controls', async () => {
  renew.mockRejectedValueOnce(new Error('expired'));
  await act(async () => button('새로고침').click());
  expect(button('전단지 사진 게시 허용하기')).toBeUndefined();
  expect(container.textContent).toContain('다시 로그인');
  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

test('a flyer operator can enable flyer photos without changing general photo permissions', async () => {
  apiClient.get.mockResolvedValue({ data: { ...settings, canEnableFlyerPhotos: true } });
  await act(async () => button('새로고침').click());
  enterReason();
  const general = button('공통 사진 게시 (전단지 포함) 허용하기');
  expect(general.disabled).toBe(true);
  expect(hint(general)).toContain('공통 사진 게시 권한이 필요합니다');
  const flyer = button('전단지 사진 게시 허용하기');
  expect(flyer.disabled).toBe(false);
  expect(hint(flyer)).not.toContain('권한이 없습니다');
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    await act(async () => flyer.click());
    expect(apiClient.post).toHaveBeenCalledWith('/api/v2/admin/display', {
      target: 'flyerPhotosEnabled', value: true, reason: '권한 확인',
    });
  } finally {
    confirm.mockRestore();
  }
});

test('explicit flyer denial takes precedence over the legacy general permission', async () => {
  apiClient.get.mockResolvedValue({ data: { ...settings, canEnablePhotos: true, canEnableFlyerPhotos: false } });
  await act(async () => button('새로고침').click());
  enterReason();
  expect(button('전단지 사진 게시 허용하기').disabled).toBe(true);
  const general = button('공통 사진 게시 (전단지 포함) 허용하기');
  expect(general.disabled).toBe(true);
  expect(hint(general)).toContain('현재 상태(중단)로 별도 설정');
  expect(button('전단지 사진을 현재 상태(중단)로 별도 설정').disabled).toBe(false);
  apiClient.get.mockResolvedValue({ data: {
    ...settings, flyerPhotosInherited: false, canEnablePhotos: true, canEnableFlyerPhotos: false,
  } });
  await act(async () => button('새로고침').click());
  expect(button('공통 사진 게시 (전단지 제외) 허용하기').disabled).toBe(false);
  expect(button('전단지 사진 게시 허용하기').disabled).toBe(true);
});

test('flyer controls are adjacent and distinguish current state from the next action', async () => {
  apiClient.get.mockResolvedValue({ data: {
    ...settings, flyerPhotosInherited: false,
    controls: { ...settings.controls, paused: false, flyer: false, flyerPhotosEnabled: true },
  } });
  await act(async () => button('새로고침').click());
  const create = button('QR 전단지 제작 중단하기');
  const photo = button('전단지 사진 게시 중단하기');
  const general = button('공통 사진 게시 (전단지 제외) 허용하기');
  expect(create.closest('li').nextElementSibling).toBe(photo.closest('li'));
  expect(hint(photo)).toContain('현재 허용 중');
  expect(photo.textContent).toBe('중단하기');
  expect(hint(general)).toContain('현재 중단됨');
  expect(hint(general)).toContain('별도로 관리');
  expect(general.textContent).toBe('허용하기');
});
