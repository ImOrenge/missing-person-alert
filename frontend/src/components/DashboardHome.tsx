import { OfficialSyncNotice } from '../features/sync/OfficialSyncStatus';
import { addressRegion } from '../utils/addressRegion';
import { regions } from '../features/display/regions';
import publicMetadata from '../app-routing/public-metadata.json';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVisitField } from '../app-routing/use-visit-field';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Bell,
  ChevronRight,
  ClipboardCheck,
  Home,
  ArrowUp,
  LocateFixed,
  Map as MapIcon,
  MessageCircle,
  PhoneCall,
  Plus,
  Search,
  ShieldCheck,
  Siren,
  UserCircle,
} from 'lucide-react';
import '../styles/features/dashboard-home.css';
import { HomeRegions, HomeShortcuts } from '../features/dashboard/HomeSidePanels';
import type { Announcement } from '../types/announcement';
import type { MissingPerson, MissingPersonType } from '../types';
import type { NaverNewsItem } from '../types/news';
import DeferredDashboardMiniMap from './DeferredDashboardMiniMap';
import HomeRegion from '../features/dashboard/HomeRegion';
import { caseThumbnail } from '../utils/casePhoto';
import NewsSummarySection from './news/NewsSummarySection';
import Spotlight from '../features/display/Spotlight';
import RegionalBriefing from '../features/briefing/RegionalBriefing';
import { useDashboardPreferences } from '../features/dashboard/use-dashboard-preferences';
import DashboardSectionSurface from '../features/dashboard/DashboardSectionSurface';
import { fetchPublicMapReports } from '../services/exploreService';
import { listOwnReportsV2 } from '../services/reportingService';
import type { PublicMapReportDto } from '../types/publicReport';
import PublicReportCard from '../features/reports/PublicReportCard';
import type { OwnReportListItemDto } from '../types/reporting';
import { logPublicImpactEvent } from '../services/analyticsService';
import { PUBLIC_IMPACT_EVENT_NAMES } from '../services/analytics/events';
import MissingTypeDataHub from '../features/dashboard/MissingTypeDataHub';
import { buildMissingTypeOverviews, countRecentCases } from '../features/dashboard/missing-type-data';
import { buildSummaryMap } from '../features/community/community-utils';
import type { PublicCaseCollaborationSummary, PublicCollaborationItem } from '../features/community/types';
import { fetchCaseCollaborationSummaries } from '../services/commentService';
import NepalFloodStatisticsCard from '../features/disasters/NepalFloodStatisticsCard';

interface DashboardHomeProps {
  persons: MissingPerson[];
  hasLoadedPersons: boolean;
  dataError?: boolean;
  snapshotTotalCount: number;
  snapshotCapped: boolean;
  announcements: Announcement[];
  currentUser: User | null;
  statsUpdatedLabel?: string;
  pushStatus: string;
  newsItems: NaverNewsItem[];
  newsLoading: boolean;
  newsError: string | null;
  reportMapLayerEnabled: boolean;
  nepalFloodStatisticsEnabled: boolean;
  onOpenSearch: (query?: string, region?: string, appearance?: boolean) => void;
  onOpenMap: (personId?: string) => void;
  onOpenCommunity: (personId?: string, itemId?: string) => void;
  onOpenFilteredMap: (filter: {type: MissingPersonType; region?: string; personId?: string}) => void;
  onOpenNews: (articleId?: string) => void;
  onOpenCaseNews: (personId: string) => void;
  onRetryNews: () => void;
  onOpenRegion: (region: string) => void;
  onOpenStatistics: () => void;
  onOpenGrid: () => void;
  onOpenReport: (personId?: string) => void;
  onOpenAlerts: () => void;
  onOpenMyReports: () => void;
  onOpenPublicReports: () => void;
  onOpenPublicReportMap: (reportId: string) => void;
  onOpenLogin: () => void;
  onOpenProfile: () => void;
  onEnablePush: () => void | Promise<void>;
  hideLegacyMobileNav?: boolean;
  personalizationEnabled?: boolean;
}

const knownRegions = new Set(regions.filter(item => item.slug !== 'all').map(item => item.name));

const getTimestamp = (person: MissingPerson): number => {
  const missingDate = new Date(person.missingDate).getTime();
  return Number.isFinite(missingDate) ? missingDate : person.updatedAt ?? 0;
};

const getRegion = (person: MissingPerson) => addressRegion(person.location?.address);

const formatDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '날짜 미상';
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
};

const elapsed = (value: string): string => {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return '등록일 확인 필요';
  const hours = Math.max(0, Math.floor((Date.now() - time) / (60 * 60 * 1000)));
  if (hours < 1) return '방금 전';
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.floor(hours / 24)}일 전`;
};

function PersonPhoto({ person, compact = false }: { person: MissingPerson; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  const source = person.photos?.[0] || person.photo;
  if (!source || failed) {
    return (
      <div className={`flex h-full w-full items-center justify-center bg-slate-100 text-slate-400 ${compact ? '' : 'rounded-none'}`}>
        <UserCircle size={compact ? 30 : 44} strokeWidth={1.4} />
      </div>
    );
  }
  return <img {...caseThumbnail(source, '64px')} alt={`${person.name} 실종자 사진`} width={64} height={64} decoding="async" className="h-full w-full object-contain" loading="lazy" onError={() => setFailed(true)} />;
}

export default function DashboardHome({
  persons, hasLoadedPersons, snapshotTotalCount, snapshotCapped, currentUser, dataError = false,
  newsItems, newsLoading, newsError, reportMapLayerEnabled, nepalFloodStatisticsEnabled, onOpenSearch, onOpenMap, onOpenCommunity, onOpenFilteredMap, onOpenNews, onOpenCaseNews, onRetryNews,
  onOpenRegion, onOpenStatistics, onOpenGrid, onOpenReport,
  onOpenAlerts,
  onOpenMyReports, onOpenPublicReports, onOpenPublicReportMap, onOpenLogin, onOpenProfile,
  hideLegacyMobileNav = false,
  personalizationEnabled = false,
}: DashboardHomeProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegion, setSelectedRegion] = useVisitField<string>('home.region', '전체');
  const [selectedMapPersonId, setSelectedMapPersonId] = useState<string | null>(null);
  const [publicReports, setPublicReports] = useState<PublicMapReportDto[]>([]);
  const [publicError, setPublicError] = useState(false);
  const [ownError, setOwnError] = useState(false);
  const [publicReportsLoading, setPublicReportsLoading] = useState(true);
  const [ownReports, setOwnReports] = useState<OwnReportListItemDto[]>([]);
  const [ownReportsLoading, setOwnReportsLoading] = useState(false);
  const [selectedMissingType, setSelectedMissingType] = useState<MissingPersonType | null>(null);
  const [collaborationSummaries, setCollaborationSummaries] = useState<PublicCaseCollaborationSummary[]>([]);
  const [latestCollaborationItems, setLatestCollaborationItems] = useState<PublicCollaborationItem[]>([]);
  const [collaborationLoading, setCollaborationLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const activePersons = useMemo(() => persons.filter(person =>
    person.status === 'active' && person.source !== 'user_report' && person.visibility?.public !== false
  ), [persons]);
  const { typeOverviews, recent30 } = useMemo(() => {
    const now = Date.now();
    return { typeOverviews: buildMissingTypeOverviews(activePersons, now), recent30: countRecentCases(activePersons, 30, now) };
  }, [activePersons]);
  const selectedTypePersons = useMemo(() => activePersons
    .filter((person) => !selectedMissingType || person.type === selectedMissingType)
    .sort((a, b) => getTimestamp(b) - getTimestamp(a)), [activePersons, selectedMissingType]);
  const regionStats = useMemo(() => {
    const counts = new Map<string, number>();
    activePersons.forEach((person) => {
      const region = getRegion(person);
      if (!knownRegions.has(region)) return;
      counts.set(region, (counts.get(region) ?? 0) + 1);
    });
    return Array.from(counts.entries()).map(([region, count]) => ({ region, count })).sort((a, b) => b.count - a.count);
  }, [activePersons]);
  // Use the same eligible cases as the individual tabs, including their age rules.
  const overviews = useMemo(() => typeOverviews.length ? [{
    type: null,
    label: '전체',
    count: activePersons.length,
    recent7dCount: typeOverviews.reduce((total, item) => total + item.recent7dCount, 0),
    latestPersons: typeOverviews.flatMap(item => item.latestPersons)
      .sort((a, b) => getTimestamp(b) - getTimestamp(a)).slice(0, 6),
    topRegions: regionStats.slice(0, 3),
  }, ...typeOverviews] : [], [activePersons.length, regionStats, typeOverviews]);
  const selectedTypeOverview = overviews.find(item => item.type === selectedMissingType) ?? overviews[0];
  const openPreviewMap = (personId?: string) => selectedMissingType
    ? onOpenFilteredMap({type: selectedMissingType, personId})
    : onOpenMap(personId);

  const visiblePersons = useMemo(() => selectedTypePersons
    .filter(person => selectedRegion === '전체' || getRegion(person) === selectedRegion)
    .slice(0, 4), [selectedTypePersons, selectedRegion]);

  const { preferences, moduleOrder } = useDashboardPreferences(currentUser, personalizationEnabled);
  const moduleStyle = (id: 'news' | 'region-summary') => personalizationEnabled ? {
    '--home-module-order': 50 + (moduleOrder.get(id) ?? 0),
    display: preferences.hidden.includes(id) ? 'none' : undefined,
  } : undefined;

  useEffect(() => {
    if (selectedMissingType && !typeOverviews.some(item => item.type === selectedMissingType)) {
      setSelectedMissingType(null);
      setSelectedMapPersonId(null);
    }
  }, [selectedMissingType, typeOverviews]);

  useEffect(() => {
    const caseIds = selectedTypeOverview?.latestPersons.map((person) => person.id).slice(0, 12) || [];
    if (caseIds.length === 0) {
      setCollaborationSummaries([]);
      setLatestCollaborationItems([]);
      setCollaborationLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setCollaborationLoading(true);
    fetchCaseCollaborationSummaries(caseIds, controller.signal)
      .then((result) => {
        setCollaborationSummaries(result.summaries);
        setLatestCollaborationItems(result.latestItems.slice(0, 2));
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCollaborationSummaries([]);
          setLatestCollaborationItems([]);
        }
      })
      .finally(() => !controller.signal.aborted && setCollaborationLoading(false));
    return () => controller.abort();
  }, [selectedTypeOverview]);

  useEffect(() => {
    if (!reportMapLayerEnabled) {
      setPublicReports([]);
      setPublicReportsLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setPublicError(false);
    setPublicReportsLoading(true);
    fetchPublicMapReports(controller.signal)
      .then((items) => setPublicReports(items.slice(0, 3)))
      .catch(() => !controller.signal.aborted && setPublicError(true))
      .finally(() => !controller.signal.aborted && setPublicReportsLoading(false));
    return () => controller.abort();
  }, [reportMapLayerEnabled]);

  useEffect(() => {
    if (!currentUser) {
      setOwnReports([]);
      setOwnReportsLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setOwnError(false);
    setOwnReportsLoading(true);
    listOwnReportsV2(controller.signal)
      .then((items) => setOwnReports(items.slice(0, 3)))
      .catch(() => !controller.signal.aborted && setOwnError(true))
      .finally(() => !controller.signal.aborted && setOwnReportsLoading(false));
    return () => controller.abort();
  }, [currentUser]);

  const goTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  const focusSearch = () => {
    searchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    searchRef.current?.focus();
  };

  const selectMiniMapPerson = (personId: string) => {
    setSelectedMapPersonId(personId);
    const preview = document.getElementById('dashboard-mini-map');
    preview?.focus({preventScroll: true});
    preview?.scrollIntoView({block: 'nearest'});
  };

  const selectedMapPerson = visiblePersons.find((person) => person.id === selectedMapPersonId)
    || selectedTypePersons.find((person) => person.id === selectedMapPersonId)
    || selectedTypeOverview?.latestPersons[0] || selectedTypePersons[0];

  const miniMapPersons = useMemo(() => {
    const recent = selectedTypePersons.slice(0, 80);
    if (!selectedMapPerson || recent.some(person => person.id === selectedMapPerson.id)) return recent;
    return [...recent.slice(0, 79), selectedMapPerson];
  }, [selectedTypePersons, selectedMapPerson]);

  const submitSearch = () => onOpenSearch(searchQuery.trim() || undefined, selectedRegion === '전체' ? undefined : selectedRegion);

  return (
    <div ref={scrollRef} className="f-dashboard home-board min-h-0 flex-1 overflow-y-auto bg-white text-slate-900">

      <main id="portal-main" tabIndex={-1} className={`mx-auto flex max-w-7xl flex-col px-4 sm:px-6 lg:px-8 ${hideLegacyMobileNav ? 'pb-2 lg:pb-4' : 'pb-20 lg:pb-8'} ${personalizationEnabled && preferences.density === 'compact' ? 'text-[0.96rem]' : ''}`}>
        <div className="f-dashboard-entry">
        <section id="dashboard-search" className="f-dashboard-search" aria-labelledby="dashboard-search-title" data-dashboard-module="search">
          <div className="f-dashboard-search__heading">
            <h1 id="dashboard-search-title" className="m-0 text-3xl font-bold leading-tight text-slate-950">{publicMetadata['/'].heading}</h1><button type="button" className="home-map-link" title="지도 찾기" onClick={() => onOpenMap()}><LocateFixed size={18} aria-hidden="true" />지도 찾기</button>
          </div>
          <form className="f-dashboard-search__form" role="search" onSubmit={(event) => { event.preventDefault(); submitSearch(); }}>
            <label className="f-dashboard-search__query min-w-0"><span className="c-field-label">검색어</span><span className="relative block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={20} aria-hidden="true" /><input ref={searchRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} maxLength={80} autoComplete="off" placeholder="이름·초성·특징" className="c-input pl-11" /></span></label>
            <label><span className="c-field-label">지역</span><select value={selectedRegion} onChange={(event) => setSelectedRegion(event.target.value)} className="c-input"><option value="전체">전국</option>{Array.from(knownRegions).map((region) => <option key={region} value={region}>{region}</option>)}</select></label>
            <button type="submit" title="검색" className="c-button"><Search size={18} aria-hidden="true" />검색</button>
          </form>
          <HomeRegion onAppearance={() => onOpenSearch(searchQuery.trim(), selectedRegion === '전체' ? undefined : selectedRegion, true)} />
        </section>
        <div className="home-support-rail">
          <div className="home-support">
            <aside className="f-dashboard-help" aria-labelledby="dashboard-help-title">
              <div className="f-dashboard-help__heading hidden items-center gap-2 md:flex"><ShieldCheck size={22} aria-hidden="true" /><h2 id="dashboard-help-title" className="text-xl font-bold">목격하셨나요?</h2></div>
              <p className="mt-2 text-sm leading-6 text-slate-200">검토 후 본문과 주소 문구가 공개될 수 있습니다.</p>
              <button type="button" onClick={() => onOpenReport()} className="c-button mt-5 w-full justify-between px-3 py-2 text-sm font-bold" data-variant="secondary">목격 정보 제보하기 <ArrowRight size={18} aria-hidden="true" /></button>
              <div className="f-dashboard-help__emergency mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm"><span className="text-slate-200">긴급 상황은</span><a href="tel:112" className="inline-flex min-h-[44px] items-center gap-1 font-bold text-white underline underline-offset-4" onClick={() => logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.REPORT_CTA_CLICK, { case_category: 'unknown', surface: 'home', route_group: 'home', source_agency: 'police' })}><PhoneCall size={16} aria-hidden="true" />112 신고</a></div>
            </aside>
            <HomeShortcuts onAlerts={onOpenAlerts} onReports={onOpenMyReports} />
          </div>
        </div>
        </div>

        <div className="home-status">
        <OfficialSyncNotice />
        {dataError && <p role="status" className="mt-6 border-l-4 border-amber-700 bg-amber-50 p-4 text-amber-950">최신 공개 정보를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>}
        <div className="home-source"><p className="f-dashboard-source">
          {dataError ? '현황 확인 필요' : hasLoadedPersons
            ? <>공개 수색 <strong>{activePersons.length.toLocaleString('ko-KR')}건</strong> · 최근 7일 {overviews[0]?.recent7dCount ?? 0}건 · 30일 {recent30}건 (실종일 기준{snapshotCapped && ', 일부 사건'})</>
            : '현황 확인 중'}

        </p>
          <a href="/missing">실종자 명단 <ArrowRight size={14} aria-hidden="true" /></a>
        </div>

        </div>
        <DashboardSectionSurface id="dashboard-urgent" label="유형별 현재 실종 데이터" moduleId="urgent-cases" className="f-dashboard-cases">
          <MissingTypeDataHub
            overviews={overviews}
            onOpenRegion={onOpenRegion}
            selectedType={selectedMissingType}
            hasLoadedPersons={hasLoadedPersons}
            snapshotTotalCount={snapshotTotalCount}
            snapshotCapped={snapshotCapped}
            collaborationSummaries={buildSummaryMap(collaborationSummaries)}
            latestCollaborationItems={latestCollaborationItems}
            collaborationLoading={collaborationLoading}
            onSelectType={(type) => { setSelectedMissingType(type); setSelectedMapPersonId(null); }}
            onSelectPerson={selectMiniMapPerson}
            selectedPersonId={selectedMapPerson?.id}
            preview={
              <DashboardSectionSurface id="dashboard-explore" label="선택 사건과 지도" moduleId="case-details">
                <div id="dashboard-mini-map" tabIndex={-1} className="p-3 focus-visible:outline-blue-700">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="home-map-title"><MapIcon size={20} aria-hidden="true" />지도 미리보기</h3>
                    <button type="button" onClick={() => openPreviewMap(selectedMapPerson?.id)}>전체 지도 <ArrowRight className="inline" size={14} /></button>
                  </div>
                  <p className="mb-2 text-sm text-slate-600">공개 가능한 위치를 최대 80건 표시합니다.</p>
                  <div className="home-map-frame">
                    <DeferredDashboardMiniMap persons={miniMapPersons} selectedPersonId={selectedMapPerson?.id ?? null} onSelectPerson={setSelectedMapPersonId} onOpenMap={openPreviewMap} />
                  </div>
                  {selectedMapPerson && <>
                    <div className="my-3 flex gap-3" aria-live="polite">
                      <div className="h-16 w-16 flex-none"><PersonPhoto key={selectedMapPerson.id} person={selectedMapPerson} compact /></div>
                      <div><strong>{selectedMapPerson.name}</strong>
                        <p className="text-sm">{formatDate(selectedMapPerson.missingDate)} · {elapsed(selectedMapPerson.missingDate)}</p>
                        <p className="text-sm">{selectedMapPerson.location.address}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="c-button" onClick={() => onOpenReport(selectedMapPerson.id)}>이 사건 제보</button>
                      <button type="button" className="c-button" data-variant="secondary" onClick={() => onOpenCommunity(selectedMapPerson.id)}>사건별 소통</button>
                      <button type="button" className="px-2" onClick={() => {
                        const target = document.querySelector<HTMLElement>('.f-type-hub__case [aria-pressed="true"]') ?? document.getElementById('type-latest-cases');
                        target?.focus({preventScroll: true});
                        target?.scrollIntoView({block: 'center'});
                      }}>목록으로</button>
                    </div>
                  </>}
                  {selectedRegion !== '전체' && <details className="mt-2 border-t border-slate-200">
                    <summary className="cursor-pointer py-3 text-sm font-bold">선택한 지역의 지도 미리보기 (최대 4건)</summary>
                    {visiblePersons.length === 0 && <p>지도에 미리 볼 사건이 없습니다. 전체 공개 사건은 검색에서 확인하세요.</p>}
                    <div className="mt-3 space-y-2">{visiblePersons.map((person) => <button key={`list-${person.id}`} type="button" onClick={() => selectMiniMapPerson(person.id)} className={`flex w-full items-center gap-3 rounded-sm border p-3 text-left ${selectedMapPerson?.id === person.id ? 'border-[var(--portal-navy-800)] bg-white' : 'border-slate-200 bg-white/70'}`}><div className="h-10 w-10 flex-none overflow-hidden rounded-md"><PersonPhoto person={person} compact /></div><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-900">{person.name}</strong><span className="block truncate text-sm text-slate-500">{person.location.address}</span></span><ChevronRight size={16} className="text-slate-300" /></button>)}</div>
                  </details>}
                </div>
              </DashboardSectionSurface>
            }
            onOpenFilteredMap={onOpenFilteredMap}
            onOpenCommunity={onOpenCommunity}
            onOpenGrid={onOpenGrid}
          />
        </DashboardSectionSurface>



        <section id="dashboard-actions" aria-label="빠른 안전 행동" data-dashboard-module="quick-actions">
          <button type="button" onClick={() => onOpenReport()}><Plus />목격 제보하기</button>
          <button type="button" onClick={onOpenAlerts}><Bell />지역 알림 받기</button>
          <a href="tel:112" onClick={() => logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.REPORT_CTA_CLICK, { case_category: 'unknown', surface: 'home', route_group: 'home', source_agency: 'police' })}><PhoneCall />긴급 신고 112</a>
        </section>

        <div className="home-updates">
          <RegionalBriefing />
          <Spotlight home />
        </div>

        <section className="home-reports" aria-label="제보 요약">
          <DashboardSectionSurface id="dashboard-public-reports" label="검토된 최근 공개 제보" moduleId="public-reports">
            <header><h2>최근 공개 제보</h2>
              <button type="button" onClick={onOpenPublicReports}>전체 보기 <ArrowRight size={15} /></button>
            </header>
            <p>운영자가 검토하고 민감정보를 가린 제보입니다.</p>
            {publicReportsLoading ? <p role="status">공개 제보를 불러오는 중입니다.</p>
              : !reportMapLayerEnabled || publicError ? <p role="status">공개 제보 미리보기를 이용할 수 없습니다.</p>
              : publicReports.length ? publicReports.map(report =>
                <PublicReportCard key={report.id} report={report} compact collapsible onOpenMap={onOpenPublicReportMap} />)
              : <p className="home-report-note">아직 공개된 제보가 없습니다.</p>}
          </DashboardSectionSurface>
          <DashboardSectionSurface id="dashboard-own-reports" label="내 제보 상태" moduleId="own-reports">
            <header><h2><ClipboardCheck size={20} />내 제보 상태</h2>
              <button type="button" onClick={currentUser ? onOpenMyReports : onOpenLogin}>{currentUser ? '내 제보 확인' : '로그인'} <ArrowRight size={15} /></button>
            </header>
            {!currentUser ? <p>로그인하면 접수와 검토 진행 상황, 추가 정보 요청을 확인할 수 있습니다.</p>
              : ownReportsLoading ? <p role="status">내 제보를 확인하는 중입니다.</p>
              : ownError ? <p role="status">제보 상태를 불러오지 못했습니다. 내 제보에서 다시 확인해 주세요.</p>
              : ownReports.length ? ownReports.map(report =>
                <button key={report.reportId} type="button" onClick={onOpenMyReports} className="home-report-row">
                  <span><strong>{report.receiptNumber}</strong><br />{report.locationLabel}</span>
                  <strong>{report.displayStatus}</strong>
                </button>)
              : <button type="button" onClick={() => onOpenReport()}>첫 제보 작성하기 <ArrowRight size={15} /></button>}
          </DashboardSectionSurface>

        </section>

        <section className="home-summaries mt-5 grid gap-5 lg:grid-cols-2" aria-label="지역과 뉴스 요약">
          <div className="home-region-rail" style={moduleStyle('region-summary')}>
            <DashboardSectionSurface id="dashboard-region" label="지역 요약 통계" moduleId="region-summary" className="home-regions">
              <HomeRegions regions={regionStats} loaded={hasLoadedPersons} capped={snapshotCapped} failed={Boolean(dataError)}
                onSearch={region => onOpenSearch(undefined, region)} onStatistics={onOpenStatistics} />
            </DashboardSectionSurface>
          </div>
          <DashboardSectionSurface id="dashboard-news" label="관련 뉴스 요약" moduleId="news" style={moduleStyle('news')} className="px-5 sm:px-6"><NewsSummarySection items={newsItems} loading={newsLoading} error={newsError} onRetry={onRetryNews} onOpenAll={() => onOpenNews()} onOpenArticle={(articleId) => onOpenNews(articleId)} /></DashboardSectionSurface>
        </section>


        <nav className="home-directory" aria-labelledby="home-directory-title">
          <h2 id="home-directory-title">전국 지역별 실종자 현황</h2>
          <div>{regions.filter(region => region.slug !== 'all').map(region =>
            <a key={region.slug} href={`/missing/region/${region.slug}`}>{region.name}</a>)}</div>
          <div>
            <a href="/missing/recent">최근 실종자</a><a href="/map">전국 실종자 지도</a>
            <a href="/missing/type/child">실종아동 찾기</a><a href="/alerts">내 지역 알림 설정</a>
            <a href="/about/data">정보 출처와 갱신 기준</a>
          </div>
        </nav>
        <section className="home-safety" aria-label="안전한 참여 원칙">
          <h2><ShieldCheck size={20} />안전하게 제보하려면</h2>
          <p>사진, 정확한 위치, 연락처는 공개 글에 남기지 말고 제보 양식으로 전달해 주세요. 검토 후 제보 본문과 주소 일부가 공개될 수 있습니다.</p>
          <p>직접 접근하거나 추적하지 마세요. 지금 위험하다면 먼저 <a href="tel:112">112에 신고</a>해 주세요.</p>
        </section>

        <NepalFloodStatisticsCard enabled={nepalFloodStatisticsEnabled} />

      </main>

      <footer className={hideLegacyMobileNav ? 'home-footer' : 'home-footer pb-24 md:pb-0'}>
        <div>
          <strong><Siren size={18} />실종자 안전정보</strong>
          <nav aria-label="하단 주요 서비스">
            <a href="/guide/missing-report">실종 신고 방법</a><a href="/flyer">QR 전단지</a>
            <a href="/display">전광판</a><a href="/privacy">개인정보 처리방침</a>
          </nav>
          <button type="button" onClick={() => { goTop(); document.getElementById('portal-main')?.focus({preventScroll: true}); }}>맨 위로 <ArrowUp size={16} /></button>
          <p>경찰청 공공데이터 기반 공개 정보 · 긴급신고 <a href="tel:112">112</a> · 경찰민원 <a href="tel:182">182</a></p>
        </div>
      </footer>
      {!hideLegacyMobileNav && <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white px-2 py-2 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] md:hidden" aria-label="모바일 빠른 메뉴"><button onClick={goTop} className="flex flex-col items-center gap-1 text-sm font-bold text-[var(--portal-navy-800)]"><Home size={19} />홈</button><button onClick={focusSearch} className="flex flex-col items-center gap-1 text-sm font-bold text-slate-500"><Search size={19} />검색</button><button onClick={() => onOpenMap()} className="flex flex-col items-center gap-1 text-sm font-bold text-slate-500"><MapIcon size={19} />지도</button><button onClick={() => onOpenCommunity()} className="flex flex-col items-center gap-1 text-sm font-bold text-slate-500"><MessageCircle size={19} />소통</button><button onClick={currentUser ? onOpenProfile : onOpenLogin} className="flex flex-col items-center gap-1 text-sm font-bold text-slate-500"><UserCircle size={19} />내 정보</button></nav>}
    </div>
  );
}
