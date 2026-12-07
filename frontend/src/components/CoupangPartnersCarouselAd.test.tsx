// @ts-nocheck -- CRA's production compiler does not load Jest globals for colocated tests.
import React from 'react';
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import CoupangPartnersCarouselAd from './CoupangPartnersCarouselAd';
import { logCoupangAdImpression } from '../services/analyticsService';

jest.mock('../services/analyticsService', () => ({
  logCoupangAdImpression: jest.fn(),
}));

describe('CoupangPartnersCarouselAd', () => {
  let container: HTMLDivElement;
  let root: Root;
  let constructorMock: jest.Mock;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440, writable: true });
    constructorMock = jest.fn().mockImplementation(({ container: adContainer }) => {
      adContainer.appendChild(document.createElement('iframe'));
    });
    (window as any).PartnersCoupang = { G: constructorMock };
    (globalThis as any).ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    (globalThis as any).IntersectionObserver = class {
      callback: Function;
      constructor(callback: Function) { this.callback = callback; }
      observe(target: Element) {
        this.callback([{ isIntersecting: true, intersectionRatio: 1, target }], this);
      }
      disconnect() {}
    };
    jest.clearAllMocks();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete (window as any).PartnersCoupang;
    delete (globalThis as any).ResizeObserver;
    delete (globalThis as any).IntersectionObserver;
  });

  it('renders the supplied carousel contract in the home placement', async () => {
    await act(async () => {
      root.render(<CoupangPartnersCarouselAd placement="dashboard_support_bottom" />);
      await Promise.resolve();
    });

    expect(constructorMock).toHaveBeenCalledTimes(1);
    expect(constructorMock.mock.calls[0][0]).toMatchObject({
      id: 1023355,
      template: 'carousel',
      trackingCode: 'AF8218124',
      width: 680,
      height: 140,
      tsource: '',
    });
    expect(constructorMock.mock.calls[0][0].container).toBeInstanceOf(HTMLElement);
    expect(container.querySelector('[data-ad-placement="dashboard_support_bottom"]')).not.toBeNull();
    expect(container.textContent).toContain('쿠팡 파트너스 추천 상품');
    expect(container.textContent).toContain('일정액의 수수료');
    expect(logCoupangAdImpression).toHaveBeenCalledWith({
      unitId: '1023355',
      placement: 'dashboard_support_bottom',
      creativeType: 'carousel',
    });
  });

  it('uses a legible native mobile size instead of shrinking the desktop creative', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390, writable: true });

    await act(async () => {
      root.render(<CoupangPartnersCarouselAd placement="statistics_content_end" />);
      await Promise.resolve();
    });

    expect(constructorMock).toHaveBeenCalledTimes(1);
    expect(constructorMock.mock.calls[0][0]).toMatchObject({
      id: 1023355,
      template: 'carousel',
      trackingCode: 'AF8218124',
      width: 320,
      height: 100,
      tsource: '',
    });
    expect(container.querySelector('[data-ad-placement="statistics_content_end"]')).not.toBeNull();
  });
});
