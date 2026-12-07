import { caseThumbnail } from '../../utils/casePhoto';
import { trackConversion } from '../../services/conversions';
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, FileSearch, Loader2, MapPin, Newspaper, Search, ShieldCheck } from 'lucide-react';
import { fetchSearchSuggestions, searchPublicRecords } from '../../services/searchService';
import type { PublicSearchItem, PublicSearchResponse, PublicSearchState, PublicSearchTab } from '../../types/search';
import { hasPrivateInput, useSearchState } from './use-search-state';
import { addressRegion } from '../../utils/addressRegion';
import { regions } from '../display/regions';
import { nearbyRegions } from './nearbyRegions';
import OfficialCaseFinder from './OfficialCaseFinder';
import CaseImpressionTracker from '../../components/analytics/CaseImpressionTracker';
import { logPublicImpactEvent } from '../../services/analyticsService';
import { getSidoCode, PUBLIC_IMPACT_EVENT_NAMES } from '../../services/analytics/events';
import '../../styles/features/search-discovery.css';

interface SearchPageProps {
  enabled: boolean;
  onOpenMap: () => void;
}

const TABS: Array<{ id: PublicSearchTab; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'cases', label: '공식 사건' },
  { id: 'reports', label: '승인 제보' },
  { id: 'news', label: '뉴스' },
];

const kindLabel: Record<PublicSearchItem['kind'], string> = {
  case: '공식 사건',
  report: '승인 제보',
  news: '뉴스',
};

// Keep district words when handing a free-text region to the province selector.
function splitRegion(value: string) {
  const [first, ...rest] = value.trim().split(/\s+/);
  const province = regions.find(item => item.slug !== 'all' && (
    item.slug === first || item.name === addressRegion(first) || item.name === addressRegion(first.replace(/시$/, ''))
  ));
  return {province, rest: province ? rest.join(' ') : value.trim()};
}

const tooShort = (q: string, region: string) => [q, region].every(value => value.replace(/\s/g, '').length < 2);

function resultDate(item: PublicSearchItem) {
  if (item.kind === 'case') return item.missingDate ? item.missingDate + ' 실종' : '실종일 미상';
  if (!item.publishedAt || !Number.isFinite(Date.parse(item.publishedAt))) return '';
  return new Date(item.publishedAt).toLocaleDateString('ko-KR', {timeZone:'Asia/Seoul'}) + ' 게시';
}

export default function SearchPage({ enabled, onOpenMap }: SearchPageProps) {
  const {state, commit} = useSearchState();
  const [draftQuery, setDraftQuery] = useState(state.q);
  const [draftRegion, setDraftRegion] = useState(state.region);
  useEffect(() => { setDraftQuery(state.q); setDraftRegion(state.region); }, [state]);
  const active = state.mode === 'appearance' || !enabled;
  const changeMode = (appearance: boolean) => {
    if (appearance === active) return;
    const changed = draftQuery.trim() !== state.q || draftRegion.trim() !== state.region;
    commit({...state, mode: appearance ? 'appearance' : 'unified', q: draftQuery, region: draftRegion, page: changed ? 1 : state.page});
  };
  const location = splitRegion(state.region);
  const queryLocation = splitRegion(state.q);
  const inferredProvince = !state.region && queryLocation.province;
  const privateInput = hasPrivateInput(state.q, state.region);
  return <div className="f-discovery space-y-4">
    {enabled && <div className="f-discovery__modes" role="group" aria-label="검색 방법">
      {[false, true].map(mode => <button key={String(mode)} type="button" aria-pressed={mode === active}
        onClick={() => changeMode(mode)}
        className={'min-h-[44px] rounded border px-4 py-2 font-bold ' + (mode === active ? 'border-transparent bg-[var(--portal-navy-950)] text-white' : 'border-slate-300 bg-white text-slate-800')}>
        {mode ? '옷차림·특징으로 찾기' : '통합 검색'}
      </button>)}
    </div>}
    {active && <>
      <h2 className="text-xl font-bold text-slate-950">기억나는 특징으로 공식 사건 찾기</h2>
      {privateInput && <p role="alert">연락처와 개인 식별번호는 제외하고 다시 입력해 주세요.</p>}
      <OfficialCaseFinder key={state.q + '/' + state.region} initialRegion={location.province?.slug || (inferredProvince ? inferredProvince.slug : undefined)}
        initialQuery={privateInput ? '' : [inferredProvince ? queryLocation.rest : state.q,location.rest].filter(Boolean).join(' ').slice(0,80)} />
    </>}
    {(!enabled || !active) && <UnifiedSearch enabled={enabled} onOpenMap={onOpenMap} onAppearance={() => changeMode(true)}
      {...{state,commit,draftQuery,draftRegion,setDraftQuery,setDraftRegion}} />}
  </div>;
}

function ResultPhoto({item}: {item: PublicSearchItem}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="px-1 text-center text-sm">사진을 불러올 수 없습니다</span>;
  if (!item.thumbnailUrl) return item.kind === 'news' ? <Newspaper size={25} /> : <FileSearch size={25} />;
  return <img {...caseThumbnail(item.thumbnailUrl, '120px')} width="120" height="150" decoding="async"
    referrerPolicy="no-referrer" alt="" className="h-full w-full object-contain" loading="lazy"
    onError={() => setFailed(true)} />;
}

function UnifiedSearch({ enabled, onOpenMap, onAppearance, state, commit, draftQuery, draftRegion, setDraftQuery, setDraftRegion }:
  SearchPageProps & ReturnType<typeof useSearchState> & {
    onAppearance: () => void;
    draftQuery: string;
    draftRegion: string;
    setDraftQuery: (value: string) => void;
    setDraftRegion: (value: string) => void;
  }) {
  const [result, setResult] = useState<PublicSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [validationRequested, setInvalid] = useState(false);
  const changed = draftQuery.trim() !== state.q || draftRegion.trim() !== state.region;
  const searched = Boolean(state.q || state.region);
  const privateInput = hasPrivateInput(draftQuery, draftRegion);
  const invalid = privateInput || validationRequested || (!changed && searched && tooShort(state.q, state.region));
  const regionInput = splitRegion(state.region);
  const queryInput = splitRegion(state.q);
  const province = regionInput.province || queryInput.province;
  const nearby = province ? nearbyRegions(province.slug) : [];
  const unavailable = result?.unavailableSources || [];
  const headingRef = useRef<HTMLParagraphElement>(null);
  const focusAfterLoad = useRef(false);
  const navigateResults = (next: Partial<PublicSearchState>) => {
    focusAfterLoad.current = true;
    commit({...state, page: 1, ...next});
  };
  const [suggestions, setSuggestions] = useState<Array<{ id: string; label: string; regionLabel?: string; href: string }>>([]);
  const trackedSearch = useRef<string>('');
  const trackedResult = useRef<PublicSearchResponse | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const chooseSuggestion = (label: string) => {
    setDraftQuery(label);
    setSuggestions([]);
    setActiveSuggestion(-1);
    commit({ ...state, q: label, region: draftRegion, page: 1 });
  };

  useEffect(() => { setInvalid(false); }, [state]);

  useEffect(() => {
    if (focusAfterLoad.current && !loading && (result || error || !searched)) {
      focusAfterLoad.current = false;
      headingRef.current?.focus();
      headingRef.current?.scrollIntoView?.({block: 'start'});
    }
  }, [result, error, loading, searched]);

  useEffect(() => {
    if (!result || result.items.length === 0 || trackedResult.current === result) return;
    trackedResult.current = result;
    logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.SEARCH_RESULT_VIEW, {
      surface: 'search',
      ...(getSidoCode(state.region) ? { sido_code: getSidoCode(state.region) } : {}),
    });
  }, [result, state.region]);

  useEffect(() => {
    const query = draftQuery.trim();
    setActiveSuggestion(-1);
    setSuggestions([]);
    if (!enabled || privateInput || query.length < 2 || query === state.q) {
      setSuggestions([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchSearchSuggestions(query, controller.signal, draftRegion.trim())
        .then(items => {
          if (!controller.signal.aborted && document.activeElement === inputRef.current) setSuggestions(items);
        })
        .catch(() => !controller.signal.aborted && setSuggestions([]));
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [draftQuery, draftRegion, enabled, privateInput, state.q]);

  useEffect(() => {
    if (!enabled || tooShort(state.q, state.region) || hasPrivateInput(state.q, state.region)) {
      setResult(null);
      setError(null);
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setResult(null);
    setError(null);
    const searchKey = JSON.stringify([state.q,state.region,state.tab]);
    if (trackedSearch.current !== searchKey && (state.tab === 'all' || state.tab === 'cases')) {
      trackedSearch.current = searchKey;
      trackConversion('missing_search');
    }
    searchPublicRecords(state, controller.signal)
      .then(response => { if (!controller.signal.aborted) setResult(response); })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        const status = (requestError as {response?: {status?: number}})?.response?.status;
        setError(status === 400 ? '검색 조건을 확인해 주세요.' : '검색 결과를 불러오지 못했습니다. 연결 상태를 확인해 주세요.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, state, reloadKey]);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setResult(null);
        setSuggestions([]);
        setReloadKey(key => key + 1);
      }
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const submit = (tab = state.tab, allowEmpty = false) => {
    const empty = !draftQuery.trim() && !draftRegion.trim();
    if (privateInput || (tooShort(draftQuery.trim(), draftRegion.trim()) && !(allowEmpty && empty))) {
      setInvalid(true);
      inputRef.current?.focus();
      return;
    }
    const sidoCode = getSidoCode(draftRegion);
    if (draftRegion.trim() && sidoCode) {
      logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.REGION_FILTER, {
        sido_code: sidoCode,
        surface: 'search',
      });
    }
    setInvalid(false);
    commit({ ...state, tab, q: draftQuery, region: draftRegion, page: 1 });
  };

  if (!enabled) {
    return (
      <div className="rounded-none border border-slate-200 bg-white p-8 text-center ">
        <FileSearch className="mx-auto text-slate-300" size={44} />
        <h2 className="mt-4 text-xl font-bold text-slate-950">지도에서도 찾아보세요</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">위에서는 공식 사건을 검색할 수 있습니다. 공개 제보와 뉴스를 함께 찾는 통합 검색은 준비 중입니다.</p>
        <button type="button" onClick={onOpenMap} className="mt-5 rounded-sm bg-[var(--portal-navy-950)] px-4 py-2 text-sm font-bold text-white">지도에서 찾기</button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <form onSubmit={event => { event.preventDefault(); submit(); }} className="f-search-form" role="search">
        <div className="f-discovery__fields">
          <div className="f-discovery__query">
            <label htmlFor="public-search-query">이름, 지역, 인상착의 검색</label>
            <div className="f-discovery__input">
              <Search size={21} aria-hidden="true" />
              <input id="public-search-query" ref={inputRef} role="combobox" value={draftQuery}
                aria-invalid={invalid} aria-describedby={invalid ? "search-validation" : undefined}
                onChange={event => { setInvalid(false); setDraftQuery(event.target.value); }} maxLength={80} autoComplete="off"
                aria-autocomplete="list" aria-expanded={suggestions.length > 0}
                aria-controls={suggestions.length ? 'public-search-suggestions' : undefined}
                aria-activedescendant={activeSuggestion >= 0 ? 'search-option-' + activeSuggestion : undefined}
                placeholder="예: 서울 마포구, 파란 외투" enterKeyHint="search"
                onBlur={() => { setSuggestions([]); setActiveSuggestion(-1); }}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing || !suggestions.length) return;
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setSuggestions([]); setActiveSuggestion(-1);
                  } else if (event.key === 'Enter' && suggestions[activeSuggestion]) {
                    event.preventDefault();
                    chooseSuggestion(suggestions[activeSuggestion].label);
                  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const next = event.key === 'ArrowDown' ? (activeSuggestion + 1) % suggestions.length
                      : activeSuggestion <= 0 ? suggestions.length - 1 : activeSuggestion - 1;
                    setActiveSuggestion(next);
                    document.getElementById('search-option-' + next)?.scrollIntoView({block:'nearest'});
                  }
                }} />
            </div>
            {suggestions.length > 0 && <div id="public-search-suggestions" role="listbox" aria-label="추천 검색어">
              {suggestions.map((suggestion,index) => <button key={suggestion.id} id={'search-option-' + index}
                type="button" role="option" tabIndex={-1} aria-selected={index === activeSuggestion}
                onMouseDown={event => event.preventDefault()} onClick={() => chooseSuggestion(suggestion.label)}>
                <strong>{suggestion.label}</strong><span>{suggestion.regionLabel || '공식 사건'}</span>
              </button>)}
            </div>}
          </div>
          <label className="f-discovery__region">지역 필터
            <input aria-invalid={invalid} aria-describedby={invalid ? "search-validation" : undefined} value={draftRegion} onChange={event => { setInvalid(false); setDraftRegion(event.target.value); }} maxLength={40} autoComplete="off" placeholder="전국 · 선택 입력" />
          </label>
          <button type="submit" className="c-button"><Search size={18} aria-hidden="true" />검색</button>
        </div>
        {invalid && <p id="search-validation" role="alert" className="text-sm font-bold text-red-700">{privateInput ? '연락처나 개인 식별번호는 검색할 수 없습니다.' : '검색어나 지역 중 하나를 두 글자 이상 입력해 주세요.'}</p>}
        <div className="f-discovery__tabs" role="group" aria-label="검색 결과 종류">
          {TABS.map(tab => <button key={tab.id} type="button" onClick={() => submit(tab.id, true)} aria-pressed={state.tab === tab.id}>{tab.label}</button>)}
        </div>
        <div className="f-discovery__refine">
          <button type="button" className="f-discovery__advanced" onClick={onAppearance}>연령·성별·실종 기간으로 좁히기 <ArrowRight size={15} aria-hidden="true" /></button>
        </div>
      </form>
      <div className="c-content-columns">
      <div className="space-y-4">
      <div className="f-discovery__count flex flex-wrap items-center justify-between gap-3">
        <p ref={headingRef} tabIndex={-1} role="status" className="text-sm font-bold text-slate-700">{!changed && !invalid && result ? `검색 결과 ${result.total}건` : '공개 정보 통합 검색'}</p>
        {result && !changed && !invalid && result.total > 0 && <label className="f-discovery__sort">정렬
          <select value={state.sort} onChange={e => navigateResults({sort:e.target.value === 'date' ? 'date' : 'relevance'})}>
            <option value="relevance">관련도순</option>
            <option value="date">{state.tab === 'cases' ? '실종일 최신순' : state.tab === 'all' ? '날짜 최신순' : '게시일 최신순'}</option>
          </select>
        </label>}
        <p className="flex items-center gap-1 text-sm text-slate-500"><ShieldCheck size={14} aria-hidden="true" /> 공식·승인 공개정보만 표시</p>
      </div>

      {!invalid && !changed && result && <>
        {state.tab === 'all' && result.counts && <p className="text-sm text-slate-600">
          공식 사건 {result.counts.cases}건
          {' · '}승인 제보 {unavailable.includes('reports') ? '확인 불가' : result.counts.reports + '건'}
          {' · '}뉴스 {unavailable.includes('news') ? '확인 불가' : result.counts.news + '건'}
        </p>}
        {state.sort === 'date' && state.tab === 'all' && <p className="text-sm text-slate-600">공식 사건은 실종일, 제보와 뉴스는 게시일을 기준으로 정렬합니다.</p>}
        {unavailable.length > 0 && <div role="alert" className="f-discovery__partial">
          <span>{unavailable.map(value => value === 'news' ? '뉴스' : '승인 제보').join('·')} 자료를 불러오지 못해 확인된 결과만 표시합니다.</span>
          <button type="button" onClick={() => setReloadKey(key => key + 1)}>다시 시도</button>
        </div>}
        {result.capped && <p className="text-sm text-slate-600">검색 가능한 자료의 범위가 제한되어 일부 결과가 빠질 수 있습니다.</p>}
      </>}
      {invalid ? null : changed ? (
        <p className="rounded-lg bg-white p-5 text-sm text-slate-700">변경한 조건으로 찾으려면 검색을 누르세요.</p>
      ) : loading ? (
        <div className="rounded-none border border-slate-200 bg-white py-16 text-center text-sm text-slate-500" role="status"><Loader2 className="mx-auto mb-3 animate-spin" size={28} />검색 중입니다</div>
      ) : error ? (
        <div className="rounded-none border border-red-100 bg-red-50 p-5 text-sm text-red-700" role="alert"><AlertCircle className="mr-2 inline" size={17} />{error}<div className="mt-4"><button type="button" onClick={() => setReloadKey((key) => key + 1)} className="c-button" data-variant="secondary">다시 시도</button></div></div>
      ) : result && result.items.length > 0 ? (
        <><ul className="f-search-results border-y border-slate-200 bg-white">
          {result.items.map((item) => (
            <CaseImpressionTracker key={`${item.kind}:${item.id}`} caseKey={item.id} caseCategory="unknown" address={item.regionLabel} surface="search" enabled={item.kind === 'case'}>
              {(impressionRef) => (
                <li ref={impressionRef} data-kind={item.kind}>
                  <a href={item.href} referrerPolicy="no-referrer" target={item.kind === 'news' ? '_blank' : undefined} rel={item.kind === 'news' ? 'noopener noreferrer' : undefined} className="group flex gap-4 p-4 hover:bg-slate-50 sm:p-5">
                    <div className="f-search-results__photo">
                      <ResultPhoto key={item.thumbnailUrl} item={item} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="f-discovery__badge">{kindLabel[item.kind]}</span>{item.statusLabel && <span className="text-sm font-bold text-slate-500">{item.statusLabel}</span>}</div>
                      <h2 className="mt-1.5 font-bold text-slate-950 group-hover:text-[var(--portal-navy-800)]">{item.title}</h2>
                      <p className={`mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-600 ${item.kind === 'report' ? '' : 'line-clamp-2'}`}>{item.summary}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">{resultDate(item) && <span>{resultDate(item)}</span>}{item.regionLabel && !item.title.includes(item.regionLabel) && <span className="flex items-center gap-1"><MapPin size={13} />{item.regionLabel}</span>}<span>{item.sourceLabel}</span></div>
                    </div>
                    <span className="f-discovery__open">{item.kind === 'news' ? '기사 보기' : item.kind === 'case' ? '상세 보기' : '제보 보기'}<ArrowRight size={16} aria-hidden="true" />{item.kind === 'news' && <span className="sr-only">새 창</span>}</span>
                  </a>
                  {item.kind === 'case' && <a className="mx-4 mb-4 inline-flex min-h-[44px] items-center rounded border border-slate-300 px-4 font-bold text-blue-900" href={'/reports/new?personId=' + encodeURIComponent(item.id)}>이 사건 제보하기</a>}
                </li>
              )}
            </CaseImpressionTracker>
          ))}
        </ul>
        {(state.page > 1 || result.page?.hasMore) && <nav aria-label="검색 결과 페이지" className="f-discovery__pagination">
          <button type="button" disabled={state.page === 1} onClick={() => navigateResults({page:state.page - 1})}>이전 페이지</button>
          <span aria-current="page">{state.page} / {Math.max(state.page, Math.ceil(result.total / (result.page?.limit || 30)))}</span>
          <button type="button" disabled={!result.page?.hasMore} onClick={() => navigateResults({page:state.page + 1})}>다음 페이지</button>
        </nav>}</>
      ) : result && state.page > 1 ? (
        <div className="f-discovery__start"><div><h2>이 페이지에 표시할 결과가 없습니다.</h2>
          <div><button type="button" onClick={() => navigateResults({page:1})}>첫 페이지로 이동</button></div>
        </div></div>
      ) : (
        <div className="c-empty-state f-discovery__start">
          <FileSearch size={30} aria-hidden="true" />
          <div>
            <h2>{!searched ? '어떤 단서가 기억나시나요?' : unavailable.length ? '확인된 자료에서 일치하는 결과가 없습니다.' : '조건에 맞는 공개 정보가 없습니다.'}</h2>
            <p>{searched ? '검색어를 짧게 바꾸거나 지역과 결과 종류를 넓혀 보세요. 검색 결과만으로 수색 종결 여부를 판단할 수 없습니다.' : '검색어나 지역을 두 글자 이상 입력하세요. 이름을 몰라도 옷 색상이나 신체 특징으로 찾을 수 있습니다.'}</p>
            <div>
              {(state.region || state.tab !== 'all') && <button type="button" onClick={() => {
                navigateResults({tab:'all',region:''});
              }}>필터 초기화</button>}
              <button type="button" onClick={() => {inputRef.current?.focus(); inputRef.current?.select();}}>
                {state.q ? '검색어 수정' : '검색어 입력'}
              </button>
              <button type="button" onClick={onAppearance}>특징 선택하기 <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
            {searched && <>
              {nearby.length > 0 && <section className="f-discovery__alternatives" aria-label="인접 지역 검색">
                <h3>인접 지역에서 다시 검색</h3>
                <div>{nearby.map(region => <button key={region.slug} type="button" onClick={() => navigateResults({
                  q: queryInput.province ? queryInput.rest : state.q, region: region.name,
                })}>{region.name}</button>)}</div>
              </section>}
              <nav className="f-discovery__alternatives" aria-label="다른 확인 방법">
                <h3>공개 정보와 알림 확인</h3>
                <div>
                  <a href="/missing/recent">최근 실종자</a>
                  <a href="https://www.safe182.go.kr/" rel="noreferrer">경찰청 안전Dream</a>
                  <a href={province ? '/alerts?region=' + province.slug : '/alerts'}>{province ? province.name + ' 알림 설정' : '지역 알림 설정'}</a>
                </div>
              </nav>
            </>}
          </div>
        </div>
      )}
      </div>
      <aside className="c-information-panel" aria-labelledby="search-help-title">
        <h2 id="search-help-title">검색 요령</h2>
        <dl><dt>이름</dt><dd>이름 일부나 초성을 입력하세요. 이름 사이에 공백이 있어도 검색할 수 있습니다.</dd><dt>지역·인상착의</dt><dd>목격한 지역이나 옷차림 등 기억나는 정보로 범위를 좁혀보세요.</dd><dt>출처 확인</dt><dd>공식 사건, 승인 제보와 뉴스는 출처와 정보의 성격이 다릅니다.</dd></dl>
        <button type="button" onClick={onOpenMap} className="c-button" data-variant="secondary">지도에서 찾기 <ArrowRight size={15} aria-hidden="true" /></button>
      </aside>
      </div>
    </div>
  );
}
