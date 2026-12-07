import React from 'react';
import PageHeroBanner, { type PageHeroBannerProps } from './layout/PageHeroBanner';

interface PageShellProps extends Omit<PageHeroBannerProps, 'title'> {
  /** Omit when the content provides its own page heading. */
  title?: string;
  children: React.ReactNode;
}

export default function PageShell({
  view,
  title,
  description,
  eyebrow,
  assurances,
  action,
  children,
}: PageShellProps) {
  return (
    <div className="c-portal-shell">
      <main id="portal-main" tabIndex={-1} className="c-portal-main">
        <div className="c-portal-main__inner">
          {title && <PageHeroBanner view={view} eyebrow={eyebrow} title={title} description={description} assurances={assurances} action={action} />}
          <div className="c-portal-content"><React.Suspense fallback={<div role="status" className="border-y border-slate-200 bg-slate-50 p-8 text-slate-600">화면을 불러오고 있습니다.</div>}>{children}</React.Suspense></div>
          <footer className="c-portal-footer">
            <span>경찰청 공공데이터 기반 공개 정보</span>
            <span className="flex flex-wrap items-center gap-3"><a href="/privacy" className="font-bold underline underline-offset-2">개인정보 처리방침</a><a href="tel:112">긴급신고 112</a><a href="tel:182">경찰민원 182</a></span>
          </footer>
        </div>
      </main>
    </div>
  );
}
