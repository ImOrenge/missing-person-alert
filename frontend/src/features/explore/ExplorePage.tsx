import {CaseShareButton} from '../../components/ShareModal';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Grid3X3, List, Map as MapIcon, PanelLeft, Search, SlidersHorizontal, X, Layers, ChevronLeft, ChevronRight, ArrowLeft, LocateFixed, MapPinned } from 'lucide-react';
import EmergencyMap from '../../components/DeferredEmergencyMap';
import publicMetadata from '../../app-routing/public-metadata.json';
import { useEmergencyStore } from '../../stores/emergencyStore';
import type { MissingPerson } from '../../types';
import ExploreCaseList from './ExploreCaseList';
import ExploreMapSheet from './ExploreMapSheet';
import { useExploreState } from './use-explore-state';
import type { ExploreViewMode } from './use-explore-state';
import {regions} from '../display/regions';
import ExploreFilters, {unrestricted} from './ExploreFilters';
import { describeCompactFilters, describeFilters, resolveExploreCases } from './explore-cases';
import { fetchPublicMapReports } from '../../services/exploreService';
import type { PublicMapBounds } from '../../services/exploreService';
import type { PublicMapReportDto } from '../../types/publicReport';
import PublicReportList from './PublicReportList';
import { logPublicImpactEvent } from '../../services/analyticsService';
import { PUBLIC_IMPACT_EVENT_NAMES } from '../../services/analytics/events';

interface ExplorePageProps {
  persons: MissingPerson[];
  snapshot: MissingPerson[];
  loaded: boolean;
  connected: boolean;
  capped: boolean;
  reportMapLayerEnabled: boolean;
  onOpenCommunity: (personId?: string) => void;
  onOpenCaseNews: (personId: string) => void;
  sourceTraceEnabled?: boolean;
}

const VIEW_ITEMS: Array<{ id: ExploreViewMode; label: string; icon: React.ReactNode }> = [
  { id: 'split', label: '분할', icon: <PanelLeft size={16} /> },
  { id: 'map', label: '지도', icon: <MapIcon size={16} /> },
  { id: 'list', label: '목록', icon: <List size={16} /> },
  { id: 'cards', label: '카드', icon: <Grid3X3 size={16} /> },
];

export default function ExplorePage({ persons: filtered, snapshot, loaded, connected, capped, reportMapLayerEnabled, onOpenCommunity, onOpenCaseNews, sourceTraceEnabled = false }: ExplorePageProps) {
  const { view, desktop, personId, publicReportId, entryPersonId, navigate } = useExploreState();
  const filters = useEmergencyStore(state => state.filters);
  const updateFilters = useEmergencyStore(state => state.updateFilters);
  useLayoutEffect(() => {
    const url = new URL(window.location.href);
    const slug = url.searchParams.get('region');
    const region = regions.find(item => item.slug === slug && item.slug !== 'all');
    if (!region) return;
    updateFilters({...unrestricted, regions: [region.name]});
    // Consume this entry filter so later map navigation respects manual changes.
    url.searchParams.delete('region');
    window.history.replaceState(window.history.state, '', url);
  }, [updateFilters]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [reportStatus, setReportStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const conditions = describeFilters(filters);
  const verified = loaded && connected;
  const {persons: candidates, selected, outsideFilters} = resolveExploreCases(verified ? snapshot : [], verified ? filtered : [], personId, entryPersonId);
  const [query, setQuery] = useState('');
  const term = React.useDeferredValue(query.trim().toLocaleLowerCase('ko-KR'));
  const persons = term ? candidates.filter(person =>
    [person.name, person.location.address, person.clothes, person.description].some(value => value?.toLocaleLowerCase('ko-KR').includes(term))
  ) : candidates;
  const selectedPersonId = selected && persons.includes(selected) ? selected.id : null;
  const [publicReports, setPublicReports] = useState<PublicMapReportDto[]>([]);
  const [reportLayerEnabled, setReportLayerEnabled] = useState(reportMapLayerEnabled);
  const [appliedBounds, setAppliedBounds] = useState<PublicMapBounds>({ west: 124, south: 33, east: 132, north: 39.5, zoom: 7 });
  const [pendingBounds, setPendingBounds] = useState<PublicMapBounds | null>(null);
  const showMap = view === 'split' || view === 'map';
  const showList = view !== 'map';
  const [detailTarget, setDetailTarget] = useState<HTMLDivElement | null>(null);
  const [splitTarget, setSplitTarget] = useState<HTMLDivElement | null>(null);
  const splitDetail = view === 'split' && !!selectedPersonId;
  const selectedIndex = splitDetail ? persons.findIndex(person => person.id === selectedPersonId) : -1;
  const stage = useRef<HTMLDivElement>(null);
  const splitBody = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!splitDetail || !splitBody.current) return;
    splitBody.current.scrollTop = 0;
    if (document.activeElement === document.body || stage.current?.querySelector('.f-explore-list-content')?.contains(document.activeElement)) {
      splitBody.current.focus({preventScroll: true});
    }
  }, [splitDetail, selectedPersonId]);
  const lastList = useRef<ExploreViewMode | null>(null);
  const listTop = useRef(0);
  const previousView = useRef(view);
  const previousSplitDetail = useRef(splitDetail);
  const previousResult = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    setToolsOpen(false);
  }, [view, selectedPersonId, publicReportId]);

  // Keep list scroll and keyboard focus when moving between the map and results.
  useLayoutEffect(() => {
    const node = stage.current;
    const page = node?.closest<HTMLElement>('.c-portal-main');
    if (!node || !page) return;
    const previous = previousView.current;
    const leftDetail = previousSplitDetail.current && !splitDetail;
    previousSplitDetail.current = splitDetail;
    previousView.current = view;
    const currentResult = node.querySelector<HTMLButtonElement>('.f-case-result[aria-pressed="true"]');
    const fallback = previousResult.current;
    previousResult.current = currentResult;
    if (view === 'list' || view === 'cards') lastList.current = view;
    if (previous !== view && view === 'map' && !desktop) {
      node.focus({preventScroll: true});
      page.scrollTop = 0;
    } else if (showList && !splitDetail && (previous === 'map' || leftDetail)) {
      if (previous === 'map') page.scrollTop = listTop.current;
      const target = currentResult ?? (fallback?.isConnected ? fallback : null);
      // Search edits can hide the selected case. Keep the caret in the search field.
      if (!document.activeElement?.closest('.f-explore-toolbar')) {
        (target ?? node).focus({preventScroll: true});
      }
      if (target) {
        const list = target.closest('.f-case-results__scroll');
        const bounds = list?.getBoundingClientRect();
        const row = target.getBoundingClientRect();
        if (bounds && (row.top < bounds.top || row.bottom > bounds.bottom)) {
          target.scrollIntoView({block: 'nearest', inline: 'nearest'});
        }
      }
    }
    if (!showList) return;
    const remember = () => { listTop.current = page.scrollTop; };
    remember();
    page.addEventListener('scroll', remember);
    return () => page.removeEventListener('scroll', remember);
  }, [desktop, showList, view, splitDetail, selectedPersonId]);

  useEffect(() => {
    if (showMap) logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.MAP_VIEW, { route_group: 'map' });
  }, [showMap]);

  useEffect(() => {
    setReportLayerEnabled(reportMapLayerEnabled);
  }, [reportMapLayerEnabled]);

  useEffect(() => {
    const controller = new AbortController();
    if (!reportLayerEnabled) {
      setPublicReports([]);
      return () => controller.abort();
    }
    setReportStatus('loading');
    setPublicReports([]);
    fetchPublicMapReports(controller.signal, appliedBounds).then(items => {
      if (!controller.signal.aborted) setReportStatus('ready');
      if (!controller.signal.aborted) setPublicReports(items);
    }).catch(() => { if (!controller.signal.aborted) setReportStatus('error'); });
    return () => controller.abort();
  }, [appliedBounds, reportLayerEnabled]);

  const selectPerson = (id: string | null) => navigate({
    personId: id, publicReportId: null,
    view: view === 'map' || !desktop ? 'map' : 'split',
  });
  const selectPublicReport = (id: string | null) => navigate({personId: null, publicReportId: id, view: 'map'});
  const updateBounds = (bounds: PublicMapBounds) => {
    const changed = Math.abs(bounds.west - appliedBounds.west) > 0.02 || Math.abs(bounds.east - appliedBounds.east) > 0.02
      || Math.abs(bounds.south - appliedBounds.south) > 0.02 || Math.abs(bounds.north - appliedBounds.north) > 0.02
      || Math.abs(bounds.zoom - appliedBounds.zoom) >= 1;
    setPendingBounds(changed ? bounds : null);
  };

  return (
    <div className="f-explore-workspace" data-view={view}>
      <div className="f-explore-toolbar" data-tools-open={toolsOpen}>
        <button type="button" className="f-explore-tools-toggle" ref={toolsButton}
          aria-expanded={toolsOpen} aria-controls="explore-controls" onClick={() => setToolsOpen(open => !open)}>
          <SlidersHorizontal size={17} aria-hidden="true"/>{toolsOpen ? '도구 접기' : '검색·필터·보기'}
        </button>
        <div className="f-explore-toolbar__heading">
          <div className="f-explore-title">
            <MapPinned aria-hidden="true" size={24}/>
            <h1>{publicMetadata['/map'].heading}</h1>
          <span className="f-explore-count" aria-live="polite">공식 사건 <strong>{verified ? persons.length.toLocaleString('ko-KR') : '–'}</strong>건</span>
          </div>
          {reportMapLayerEnabled && <button type="button" className="f-report-toggle" aria-pressed={reportLayerEnabled}
            onClick={() => {if (reportLayerEnabled && publicReportId) selectPublicReport(null); setReportLayerEnabled(!reportLayerEnabled);}}>
            <Layers size={16} aria-hidden="true"/>승인 제보 {reportLayerEnabled ? reportStatus === 'ready' ? publicReports.length + '건' : reportStatus === 'error' ? '오류' : '조회 중' : '꺼짐'}
          </button>}
        </div>
        <div className="f-explore-toolbar__controls" id="explore-controls">
          <form role="search" aria-label="공식 사건 검색" onSubmit={event => {
            event.preventDefault();
            if (query.trim().toLocaleLowerCase('ko-KR') !== term) return;
            if (persons.length === 1) selectPerson(persons[0].id);
            else if (view === 'map') navigate({view:desktop ? 'split' : 'list'});
            stage.current?.focus({preventScroll:true});
          }}>
            <input aria-label="현재 결과에서 검색" placeholder="이름·지역·인상착의" enterKeyHint="search"
              value={query} onChange={event => setQuery(event.target.value)} />
            {query && <button type="button" aria-label="검색어 지우기" onClick={event => {
              event.currentTarget.form?.querySelector('input')?.focus(); setQuery('');
            }}><X size={17}/></button>}
            <button type="submit" aria-label="검색 결과 보기"><Search size={21}/></button>
          </form>
          <button type="button" ref={filterButton} className="f-filter-button" data-active={!!conditions} aria-haspopup="dialog" onClick={() => setEditing(true)}>
            <SlidersHorizontal size={17} aria-hidden="true"/>필터
          </button>
          <div className="f-explore-mode-row">
          <div className="f-explore-views" role="group" aria-label="탐색 보기 방식">
            {VIEW_ITEMS.filter(item => desktop || item.id !== 'split').map(item =>
              <button key={item.id} type="button" aria-label={item.label} onClick={() => navigate({view:item.id})} aria-pressed={view === item.id}>
                {item.icon}<span>{item.label}</span>
              </button>
            )}
          </div>
          {reportLayerEnabled && showMap && <button type="button" className="f-area-search" disabled={!pendingBounds}
            aria-label="이 지역 제보 검색" title="현재 지도 범위의 승인 제보만 다시 검색"
            onClick={() => {if (pendingBounds) setAppliedBounds(pendingBounds); setPendingBounds(null);}}><LocateFixed size={16} aria-hidden="true"/>지역 제보 검색</button>}
          </div>
        </div>
        {editing && <ExploreFilters filters={filters} onApply={updateFilters} onClose={() => setEditing(false)} />}
        {(conditions || (reportLayerEnabled && reportStatus === 'error')) && <div className="f-explore-conditions">
          {conditions && <button type="button" aria-label="지도 조건 해제" title={conditions + ' · 조건 해제'} aria-describedby="explore-active-conditions" onClick={() => {
            updateFilters(unrestricted);
            const target = filterButton.current?.getClientRects().length ? filterButton.current : toolsButton.current;
            target?.focus({preventScroll:true});
          }}>
            <span id="explore-active-conditions">{conditions}</span>
            <span className="f-compact-conditions" aria-hidden="true">{describeCompactFilters(filters)}</span>
            <b>조건 해제</b><X size={16} aria-hidden="true"/>
          </button>}
          {reportLayerEnabled && reportStatus === 'error' && <button type="button" onClick={() => setAppliedBounds({...appliedBounds})}>제보 조회 실패 · 다시 시도</button>}
        </div>}
        {outsideFilters && selectedPersonId && <p className="text-sm">선택한 사건은 필터와 관계없이 함께 표시합니다.</p>}
        {verified && query && !persons.length && view === 'map' && <p role="status">일치하는 공식 사건이 없습니다. 검색어나 필터를 변경하세요.</p>}
        {!verified ? <p role="status">{loaded ? '현재 공개 여부를 확인할 수 없습니다. 연결 상태를 확인하고 다시 시도하세요.' : '공개 사건을 확인하고 있습니다.'}</p>
          : personId && !selected ? <p role="status">이 목록에서 요청한 사건을 확인할 수 없습니다. 공개가 종료됐거나 목록에 포함되지 않았을 수 있습니다. <a className="font-bold underline" href={'/missing/' + encodeURIComponent(personId)}>공개 상태 확인</a></p>
          : capped && <p className="text-sm">불러온 일부 공개 사건만 표시합니다.</p>}
      </div>
      <div ref={stage} tabIndex={-1} aria-label="탐색 결과" role="region" className="f-explore-stage grid min-h-0 flex-1 grid-cols-1" data-view={view}>
        {showMap && <div className="f-explore-stage__map relative min-h-0">
          <div className="f-explore-map-canvas">
            <EmergencyMap exploration={{persons, selectedId:selectedPersonId, onSelect:selectPerson, detailTarget:desktop ? (view === 'split' ? splitTarget : undefined) : detailTarget}} onOpenCommunity={onOpenCommunity} onOpenCaseNews={onOpenCaseNews} publicReports={reportLayerEnabled ? publicReports : []} selectedPublicReportId={publicReportId} onSelectPublicReport={selectPublicReport} onViewportChange={updateBounds} sourceTraceEnabled={sourceTraceEnabled} />
          </div>
          {!desktop && <ExploreMapSheet persons={persons} selectedId={selectedPersonId} onSelect={selectPerson}
            detailRef={setDetailTarget} onClear={() => selectPerson(null)}
            onReturn={() => navigate({view:lastList.current ?? 'list'})}
            returnLabel={lastList.current === 'cards' ? '카드로 돌아가기' : lastList.current || selectedPersonId ? '목록으로 돌아가기' : '목록 보기'} />}
        </div>}
        <div hidden={!showList} className="f-explore-stage__list min-h-0 flex-col">
          {splitDetail && <section className="f-split-detail" aria-label="선택한 사건">
            <div className="f-split-nav">
              <button type="button" onClick={() => selectPerson(null)}><ArrowLeft size={18} aria-hidden="true"/>목록으로</button>
              <span aria-live="polite">{selectedIndex + 1} / {persons.length.toLocaleString('ko-KR')}</span>
              <button type="button" disabled={selectedIndex <= 0} aria-label="이전 사건" onClick={() => selectPerson(persons[selectedIndex - 1].id)}><ChevronLeft size={20}/></button>
              <button type="button" disabled={selectedIndex >= persons.length - 1} aria-label="다음 사건" onClick={() => selectPerson(persons[selectedIndex + 1].id)}><ChevronRight size={20}/></button>
            </div>
            <div className="f-split-detail__body" ref={splitBody} tabIndex={-1}>
              <h2>{persons[selectedIndex].name}</h2>
              <p>{persons[selectedIndex].location.address || '지역 미상'}</p>
              <a className="f-split-report" href={'/reports/new?personId=' + encodeURIComponent(persons[selectedIndex].id)}>이 사건 제보하기</a>
              <CaseShareButton key={persons[selectedIndex].id} person={persons[selectedIndex]} />
              <div ref={setSplitTarget} />
            </div>
          </section>}
          <div className="f-explore-list-content" hidden={splitDetail}>
          {reportLayerEnabled && <PublicReportList items={publicReports} selectedId={publicReportId} onSelect={selectPublicReport} />}
          <div className="min-h-0 flex-1"><ExploreCaseList persons={persons} view={showList ? view : lastList.current ?? 'list'} selectedPersonId={selectedPersonId} onSelect={selectPerson} query={query} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
