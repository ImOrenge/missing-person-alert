import React, { useState } from 'react';
import { ArrowRight, Bell, BarChart3, ChevronDown, ChevronRight, Clock3, FileText, MapPin, Monitor, QrCode, Share2 } from 'lucide-react';

interface RegionPanelProps {
  regions: { region: string; count: number }[];
  loaded: boolean;
  capped: boolean;
  failed: boolean;
  onSearch: (region: string) => void;
  onStatistics: () => void;
}

export function HomeRegions({ regions, loaded, capped, failed, onSearch, onStatistics }: RegionPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? regions : regions.slice(0, 7);
  const maximum = regions[0]?.count || 1;
  return <>
    <h2><MapPin size={19} aria-hidden="true" />지역별 공개 사건</h2>
    {regions.length > 0 && <p>{failed ? '최근에 불러온 자료입니다.' : capped ? '불러온 일부 사건 기준입니다.' : '전체 유형 · 지역을 누르면 검색됩니다.'}</p>}
    {regions.length ? <ul id="home-region-list">
      {visible.map(({region, count}) => (
        <li key={region}>
          <button type="button" onClick={() => onSearch(region)}>
            <span>{region}</span><strong>{count.toLocaleString('ko-KR')}건</strong>
            <span className="home-region-bar" aria-hidden="true"><span style={{width: (count / maximum * 100) + '%'}} /></span>
          </button>
        </li>
      ))}
    </ul> : <p role="status">{failed ? '지역 정보를 확인할 수 없습니다.' : loaded ? '표시할 지역이 없습니다.' : '지역 정보를 확인하고 있습니다.'}</p>}
    {regions.length > 7 && <button type="button" className="home-region-more" aria-expanded={expanded}
      aria-controls="home-region-list" onClick={() => setExpanded(value => !value)}>
      {expanded ? '상위 7개만 보기' : '나머지 ' + (regions.length - 7) + '개 지역 보기'}<ChevronDown size={16} aria-hidden="true" />
    </button>}
    <div className="home-region-links">
      <a href="/missing/statistics">전국 공개 현황 <ArrowRight size={16} aria-hidden="true" /></a>
      <button type="button" onClick={onStatistics}><BarChart3 size={17} aria-hidden="true" />경찰청 연도별 통계</button>
    </div>
  </>;
}

export function HomeShortcuts({ onAlerts, onReports }: {onAlerts: () => void; onReports: () => void}) {
  return <nav className="home-shortcuts" aria-label="홈에서 바로가기">
    <section>
      <h2>수색에 참여하기</h2>
      <a href="/missing/long-term"><Clock3 aria-hidden="true" />장기 실종자 명단<ChevronRight aria-hidden="true" /></a>
      <a href="/flyer"><QrCode aria-hidden="true" />QR 전단지 만들기<ChevronRight aria-hidden="true" /></a>
      <a href="/display"><Monitor aria-hidden="true" />전광판 설정<ChevronRight aria-hidden="true" /></a>
      <a href="/shares"><Share2 aria-hidden="true" />공유 내역 확인<ChevronRight aria-hidden="true" /></a>
    </section>
    <section>
      <h2>나의 활동</h2>
      <button type="button" onClick={onAlerts}><Bell aria-hidden="true" />관심 알림<ChevronRight aria-hidden="true" /></button>
      <button type="button" onClick={onReports}><FileText aria-hidden="true" />내 제보 확인<ChevronRight aria-hidden="true" /></button>
    </section>
    <a className="home-guide-link" href="/guide/missing-report">실종 신고 방법<ArrowRight aria-hidden="true" /></a>
  </nav>;
}
