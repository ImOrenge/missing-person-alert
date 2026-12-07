// @ts-nocheck -- CRA's development compiler does not load Jest globals for colocated tests.
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import ShareModal from './ShareModal';
import { logPublicImpactEvent } from '../services/analyticsService';

jest.mock('../services/analyticsService', () => ({ logPublicImpactEvent: jest.fn() }));

const person = {
  id: 'case-sensitive-id',
  name: '테스트 이름',
  age: 14,
  gender: 'M',
  location: { lat: 35.1, lng: 129.1, address: '부산광역시 부산진구 테스트로 1' },
  description: '테스트 설명',
  missingDate: '2026-08-25',
  type: 'missing_child',
  status: 'active',
  source: 'api',
};

describe('ShareModal public impact analytics', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete window.openCaseShare;
    jest.clearAllMocks();
  });

  it('connects the map to the shared dialog, records photo use and disposes on case change', async () => {
    const dispose = jest.fn();
    window.openCaseShare = jest.fn(() => dispose);
    localStorage.clear();
    const render = id => act(async () => root.render(<ShareModal person={{...person,id}} isOpen onClose={jest.fn()} />));
    await render(person.id);
    const options = window.openCaseShare.mock.calls[0][0];
    expect(options.url).toMatch(/\/share\/case-sensitive-id$/);
    options.onAttempt('native');
    expect(logPublicImpactEvent).toHaveBeenCalledWith('share_click', expect.objectContaining({share_channel:'native'}));
    expect(JSON.stringify(logPublicImpactEvent.mock.calls)).not.toContain(person.id);
    expect(localStorage.getItem('ma.shares.v1')).toBeNull();
    options.onResult('native', true);
    expect(JSON.parse(localStorage.getItem('ma.shares.v1'))[0]).toMatchObject({id:person.id,action:'native',photo:true});
    await render('second');
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(window.openCaseShare.mock.calls[1][0].id).toBe('second');
  });
});
