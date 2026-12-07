import React from 'react';
import { FilePlus2, Home, Map, Search, UserCircle } from 'lucide-react';
import type { AppView } from '../../app-routing/route-contract';

interface MobileNavigationProps {
  activeView: AppView;
  onHome: () => void;
  onSearch: () => void;
  onMap: () => void;
  onReport: () => void;
  onProfile: () => void;
}

export default function MobileNavigation({ activeView, onHome, onSearch, onMap, onReport, onProfile }: MobileNavigationProps) {
  return (
    <nav
      className="c-mobile-nav"
      aria-label="모바일 주요 메뉴"
    >
      <button type="button" onClick={onHome} aria-current={activeView === 'dashboard' ? 'page' : undefined} className="c-mobile-nav__item"><Home size={22} aria-hidden="true" />홈</button>
      <button type="button" onClick={onSearch} aria-current={activeView === 'search' ? 'page' : undefined} className="c-mobile-nav__item"><Search size={22} aria-hidden="true" />검색</button>
      <button type="button" onClick={onMap} aria-current={activeView === 'map' ? 'page' : undefined} className="c-mobile-nav__item"><Map size={22} aria-hidden="true" />지도</button>
      <button type="button" onClick={onReport} aria-current={activeView === 'report' ? 'page' : undefined} className="c-mobile-nav__item"><FilePlus2 size={22} aria-hidden="true" />제보</button>
      <button type="button" onClick={onProfile} aria-current={activeView === 'profile' || activeView === 'reports' || activeView === 'alerts' ? 'page' : undefined} className="c-mobile-nav__item"><UserCircle size={22} aria-hidden="true" />프로필</button>
    </nav>
  );
}
