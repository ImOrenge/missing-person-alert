// @ts-nocheck -- CRA's development compiler does not load Jest globals for colocated tests.
import React from 'react';
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import MarkerWithInfo from './MarkerWithInfo';

jest.mock('@vis.gl/react-google-maps', () => {
  const mockReact = require('react');
  return {
    AdvancedMarker: mockReact.forwardRef(({ children }: any, _ref: any) => <div>{children}</div>),
    Pin: () => <span data-testid="pin" />,
    InfoWindow: ({ children }: any) => <section>{children}</section>,
    useAdvancedMarkerRef: () => [jest.fn(), { id: 'marker' }],
  };
});

jest.mock('./ShareModal', () => () => null);
jest.mock('./cases/CaseSourceTraceCard', () => () => null);
jest.mock('../hooks/useViewCount', () => ({
  useViewCount: () => ({ viewCount: 0 }),
  formatViewCount: () => '0',
}));
jest.mock('../services/analyticsService', () => ({ logPublicImpactEvent: jest.fn() }));
jest.mock('../services/analytics/events', () => ({
  buildCaseImpactContext: () => ({}),
  PUBLIC_IMPACT_EVENT_NAMES: { CASE_VIEW: 'case_view', REPORT_CTA_CLICK: 'report_cta_click' },
}));

const person = {
  id: 'case/서울 1',
  name: '홍길동',
  age: 12,
  gender: '남성',
  location: { lat: 37.5, lng: 127, address: '서울특별시' },
  description: '공개 설명',
  missingDate: '2026-08-01',
  type: 'missing_child',
  status: 'active',
};

describe('MarkerWithInfo public navigation contract', () => {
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
    jest.clearAllMocks();
  });

  it('links the detail and collaboration actions to encoded public URLs', () => {
    act(() => root.render(
      <MarkerWithInfo
        person={person}
        isSelected
        onClick={jest.fn()}
        onClose={jest.fn()}
      />
    ));

    const detailLink = Array.from(container.querySelectorAll('a')).find((link) => link.textContent?.includes('상세 정보'));
    const collaborationLink = Array.from(container.querySelectorAll('a')).find((link) => link.textContent?.includes('소통 피드'));

    expect(detailLink?.getAttribute('href')).toBe('/missing/case%2F%EC%84%9C%EC%9A%B8%201');
    expect(collaborationLink?.getAttribute('href')).toBe('/community?personId=case%2F%EC%84%9C%EC%9A%B8%201');
  });

  it('keeps the mobile map clear and mounts actions only in the expanded sheet', () => {
    const target = document.createElement('div');
    const render = (detailTarget: HTMLDivElement | null) => {
      act(() => root.render(
        <MarkerWithInfo person={person} isSelected onClick={jest.fn()} onClose={jest.fn()} detailTarget={detailTarget} />
      ));
    };

    render(null);
    expect(container.querySelector('[data-testid="pin"]')).toBeTruthy();
    expect(container.querySelector('section')).toBeNull();
    render(target);
    expect(container.querySelector('section')).toBeNull();
    expect(target.querySelector('a[href^="/missing/"]')).toBeTruthy();
    expect(target.querySelector('a[href^="/community"]')).toBeTruthy();
    render(null);
    expect(target.childElementCount).toBe(0);
  });

  it('keeps the semantic community URL while supporting SPA navigation', () => {
    const onOpenCommunity = jest.fn();
    act(() => root.render(
      <MarkerWithInfo
        person={person}
        isSelected
        onClick={jest.fn()}
        onClose={jest.fn()}
        onOpenCommunity={onOpenCommunity}
      />
    ));

    const collaborationLink = Array.from(container.querySelectorAll('a')).find((link) => link.textContent?.includes('소통 피드'));
    expect(collaborationLink?.getAttribute('href')).toBe('/community?personId=case%2F%EC%84%9C%EC%9A%B8%201');

    act(() => collaborationLink?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    expect(onOpenCommunity).toHaveBeenCalledWith(person.id);
  });
});
