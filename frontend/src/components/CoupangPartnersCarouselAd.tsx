import React, { useEffect, useRef, useState } from 'react';
import { logCoupangAdImpression } from '../services/analyticsService';

const COUPANG_SCRIPT_ID = 'coupang-partners-carousel-script';
const COUPANG_SCRIPT_SRC = 'https://ads-partners.coupang.com/g.js';
const COUPANG_AD_ID = 1023355;
const MOBILE_BREAKPOINT = 560;

type CoupangPartnersOptions = {
  container: HTMLElement;
  id: number;
  template: 'carousel';
  trackingCode: 'AF8218124';
  width: number;
  height: number;
  tsource: '';
};

type CoupangPartnersApi = {
  G: new (options: CoupangPartnersOptions) => unknown;
};

type CarouselSize = 'desktop' | 'mobile';
type CarouselConfig = Pick<CoupangPartnersOptions, 'width' | 'height'>;

const CAROUSEL_CONFIGS: Record<CarouselSize, CarouselConfig> = {
  desktop: { width: 680, height: 140 },
  mobile: { width: 320, height: 100 },
};

declare global {
  interface Window {
    PartnersCoupang?: CoupangPartnersApi;
  }
}

export type CoupangCarouselPlacement = 'dashboard_support_bottom' | 'statistics_content_end';

interface CoupangPartnersCarouselAdProps {
  placement: CoupangCarouselPlacement;
}

let coupangScriptPromise: Promise<CoupangPartnersApi> | null = null;

const loadCoupangScript = (): Promise<CoupangPartnersApi> => {
  if (window.PartnersCoupang) return Promise.resolve(window.PartnersCoupang);
  if (coupangScriptPromise) return coupangScriptPromise;

  coupangScriptPromise = new Promise<CoupangPartnersApi>((resolve, reject) => {
    const existingScript = document.getElementById(COUPANG_SCRIPT_ID) as HTMLScriptElement | null;
    const script = existingScript ?? document.createElement('script');

    const handleLoad = () => {
      if (window.PartnersCoupang) {
        resolve(window.PartnersCoupang);
      } else {
        coupangScriptPromise = null;
        reject(new Error('Coupang Partners runtime did not initialize.'));
      }
    };
    const handleError = () => {
      coupangScriptPromise = null;
      reject(new Error('Failed to load the Coupang Partners runtime.'));
    };

    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });

    if (!existingScript) {
      script.async = true;
      script.id = COUPANG_SCRIPT_ID;
      script.src = COUPANG_SCRIPT_SRC;
      document.head.appendChild(script);
    }
  });

  return coupangScriptPromise;
};

export default function CoupangPartnersCarouselAd({ placement }: CoupangPartnersCarouselAdProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const impressionSentRef = useRef(false);
  const [carouselSize, setCarouselSize] = useState<CarouselSize>(() => window.innerWidth < MOBILE_BREAKPOINT ? 'mobile' : 'desktop');
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const config = CAROUSEL_CONFIGS[carouselSize];

  useEffect(() => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage) return undefined;

    let cancelled = false;
    const updateScale = () => {
      const availableWidth = viewport.clientWidth || window.innerWidth;
      const nextSize: CarouselSize = availableWidth < MOBILE_BREAKPOINT ? 'mobile' : 'desktop';
      if (nextSize !== carouselSize) {
        setCarouselSize(nextSize);
        return;
      }
      const scale = Math.min(1, availableWidth / config.width);
      viewport.style.setProperty('--coupang-ad-native-width', `${config.width}px`);
      viewport.style.setProperty('--coupang-ad-native-height', `${config.height}px`);
      viewport.style.setProperty('--coupang-ad-scale', String(scale));
      viewport.style.setProperty('--coupang-ad-rendered-height', `${config.height * scale}px`);
    };

    updateScale();
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateScale);
    resizeObserver?.observe(viewport);
    if (!resizeObserver) window.addEventListener('resize', updateScale);

    void loadCoupangScript()
      .then((PartnersCoupang) => {
        if (cancelled) return;
        stage.replaceChildren();
        new PartnersCoupang.G({
          container: stage,
          id: COUPANG_AD_ID,
          template: 'carousel',
          trackingCode: 'AF8218124',
          width: config.width,
          height: config.height,
          tsource: '',
        });
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('failed');
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (!resizeObserver) window.removeEventListener('resize', updateScale);
      stage.replaceChildren();
    };
  }, [carouselSize, config.height, config.width]);

  useEffect(() => {
    if (state !== 'ready' || impressionSentRef.current) return undefined;
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    const sendImpression = () => {
      if (impressionSentRef.current) return;
      impressionSentRef.current = true;
      logCoupangAdImpression({
        unitId: String(COUPANG_AD_ID),
        placement,
        creativeType: 'carousel',
      });
    };

    if (typeof IntersectionObserver === 'undefined') {
      sendImpression();
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
          sendImpression();
          observer.disconnect();
        }
      },
      { threshold: [0.5] }
    );
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [placement, state]);

  return (
    <aside
      aria-label="쿠팡 파트너스 상품 광고"
      className="c-coupang-carousel"
      data-ad-network="coupang_partners"
      data-ad-placement={placement}
      data-ad-state={state}
      data-ad-unit-id={COUPANG_AD_ID}
    >
      <div className="c-coupang-carousel__heading">
        <span className="c-coupang-carousel__label">광고</span>
        <span>쿠팡 파트너스 추천 상품</span>
      </div>
      <div className="c-coupang-carousel__viewport" ref={viewportRef}>
        <div className="c-coupang-carousel__stage" ref={stageRef} />
      </div>
      <p className="c-coupang-carousel__disclosure">
        이 포스팅은 쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받을 수 있습니다.
      </p>
    </aside>
  );
}
