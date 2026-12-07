import React from 'react';
import { getPathForView, type AppView } from '../../app-routing/route-contract';

const sections: { label: string; links: [AppView, string][] }[] = [
  { label: '공공데이터', links: [['statistics', '통계'], ['impact', '공익성과'], ['about-data', '출처와 방법'], ['transparency', '운영·정정 안내']] },
  { label: '시민 참여 도구', links: [['participate', '안내'], ['flyer', '전단지'], ['display', '전광판'], ['widget', '위젯'], ['shares', '공유 내역'], ['spotlight', '장기 실종자']] },
];

export interface PageHeroBannerProps {
  view?: AppView;
  eyebrow?: string;
  title: string;
  description?: string;
  assurances?: string[];
  action?: React.ReactNode;
}

export default function PageHeroBanner({
  view,
  title,
  description,
  assurances,
  action,
}: PageHeroBannerProps) {
  const section = sections.find(group => group.links.some(([id]) => id === view));
  return (
    <>
      <header className="c-page-hero" data-view={view}>
        <div className="c-page-hero__content">
          <h1 className="c-page-hero__title">{title}</h1>
          {description && <p className="c-page-hero__description">{description}</p>}
          {assurances && assurances.length > 0 && <p className="c-page-meta" aria-label="정보 제공 원칙">{assurances.join(' · ')}</p>}
        </div>
        {action && <div className="c-page-hero__side"><div className="c-page-hero__action">{action}</div></div>}
      </header>
      {section && (
        <nav className={`c-section-links${section.links.some(([id]) => id === 'spotlight') ? ' !grid grid-cols-3 sm:!flex' : ''}`} aria-label={section.label}>
          {section.links.map(([id, label]) => (
            <a key={id} href={getPathForView(id)} aria-current={view === id ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
      )}
    </>
  );
}
