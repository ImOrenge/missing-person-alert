import React, { useEffect, useMemo, useState } from 'react';
import { useVisitField } from '../../app-routing/use-visit-field';
import { AlertTriangle, FileSearch, Plus, Search, ShieldCheck } from 'lucide-react';
import { fetchPublicReportFeed } from '../../services/exploreService';
import type { PublicReportFeedResponse } from '../../services/exploreService';
import type { PublicMapReportDto } from '../../types/publicReport';
import PublicReportCard from './PublicReportCard';
import '../../styles/features/report-journey.css';

interface PublicReportsPageProps {
  enabled: boolean;
  onOpenMap: (reportId: string) => void;
  onStartReport: () => void;
}

type StatusFilter = 'all' | PublicMapReportDto['publicStatus'];

const getRegion = (location: string) => {
  const tokens = location.trim().split(/\s+/).filter(Boolean);
  return tokens.find((token) => token !== '대한민국') || '지역 미상';
};

export default function PublicReportsPage({ enabled, onOpenMap, onStartReport }: PublicReportsPageProps) {
  const [feed, setFeed] = useState<PublicReportFeedResponse>({ items: [], total: 0, capped: false });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [keyword, setKeyword] = useVisitField<string>('reports.keyword', '');
  const [status, setStatus] = useVisitField<StatusFilter>('reports.status', 'all');
  const [region, setRegion] = useVisitField<string>('reports.region', 'all');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setFeed({ items: [], total: 0, capped: false });
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchPublicReportFeed(controller.signal)
      .then(response => { if (!controller.signal.aborted) setFeed(response); })
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError?.name !== 'CanceledError' && requestError?.name !== 'AbortError') setError('공개 제보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, reloadKey]);

  const regions = useMemo(() => Array.from(new Set(feed.items.map((item) => getRegion(item.publicLocationText)))).sort((a, b) => a.localeCompare(b, 'ko-KR')), [feed.items]);
  const items = useMemo(() => {
    const query = keyword.trim().toLocaleLowerCase('ko-KR');
    return feed.items.filter((item) => {
      if (status !== 'all' && item.publicStatus !== status) return false;
      if (region !== 'all' && getRegion(item.publicLocationText) !== region) return false;
      if (!query) return true;
      return `${item.publicPerson?.name || ''} ${item.publicPerson?.clothing || ''} ${item.publicPerson?.characteristics || ''} ${item.publicDescription} ${item.publicLocationText}`.toLocaleLowerCase('ko-KR').includes(query);
    });
  }, [feed.items, keyword, region, status]);

  if (!enabled) return <section className="rounded-none border border-amber-200 bg-amber-50 p-8 text-center"><FileSearch className="mx-auto text-amber-600" size={40} /><h2 className="mt-4 text-xl font-bold text-amber-950">사용자 제보 공개 페이지를 준비 중입니다</h2><p className="mt-2 text-sm text-amber-800">운영 검토와 개인정보 보호 절차가 활성화되면 공개 승인된 제보만 이곳에 표시합니다.</p><button type="button" onClick={onStartReport} className="mt-5 inline-flex items-center gap-2 rounded-sm bg-[var(--portal-navy-950)] px-4 py-2.5 text-sm font-bold text-white"><Plus size={16} />비공개로 제보 접수</button></section>;

  const filtered = Boolean(keyword.trim() || region !== 'all' || status !== 'all');
  const reset = () => { setKeyword(''); setStatus('all'); setRegion('all'); };

  return (
    <div className="f-public-reports space-y-5">
      <section className="c-filter-panel" aria-label="공개 제보 필터">
        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-2 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="relative col-span-2 lg:col-span-1"><span className="c-field-label">공개 제보 검색</span><Search className="absolute left-3 bottom-3 text-slate-400" size={17} /><input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="이름·지역·인상착의 검색" className="h-11 w-full rounded-sm border border-slate-200 pl-10 pr-3 text-sm outline-none focus:border-[var(--portal-navy-800)]" /></label>
          <label><span className="c-field-label">검토 상태</span><select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)} className="h-11 w-full min-w-0 rounded-sm border border-slate-200 bg-white px-1 sm:px-3 text-sm text-slate-700 lg:w-44"><option value="all">모든 검토 상태</option><option value="approved">운영 검토 완료</option><option value="forwarded">관계기관 전달</option><option value="confirmed">관계기관 확인</option></select></label>
          <label><span className="c-field-label">지역</span><select value={region} onChange={(event) => setRegion(event.target.value)} className="h-11 w-full min-w-0 rounded-sm border border-slate-200 bg-white px-1 sm:px-3 text-sm text-slate-700 lg:w-40"><option value="all">모든 지역</option>{regions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        </div>
        {filtered && <button type="button" className="f-public-reports__reset" onClick={reset}>필터 초기화</button>}
      </section>

      {!loading && !error && <div className="f-public-reports__count">
        <span role="status"><strong>{items.length.toLocaleString()}건</strong> · 최신 목격 시각순</span>
        <span><ShieldCheck size={16} aria-hidden="true" />검토 후 공개된 제보</span>
      </div>}

      {feed.capped && <div className="flex items-start gap-2 rounded-none border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status"><AlertTriangle className="mt-0.5 flex-none" size={18} />최근 공개 제보 중 최대 조회 건수까지만 표시하고 있습니다. 검색 조건을 이용해 필요한 정보를 확인해주세요.</div>}

      {loading ? <div className="f-report-notice" role="status">검토된 사용자 제보를 불러오는 중입니다.</div>
        : error ? <div className="f-report-notice"><p role="alert">{error}</p><button type="button" onClick={() => setReloadKey(value => value + 1)}>다시 시도</button></div>
        : items.length === 0 ? (
          <div className="c-empty-state f-report-notice">
            <FileSearch size={32} aria-hidden="true" />
            <h2>{filtered ? '조건에 맞는 공개 제보가 없습니다' : '아직 공개된 제보가 없습니다'}</h2>
            <p>{filtered ? '검색어를 줄이거나 지역과 검토 상태를 변경해 보세요.' : '운영자가 검토해 공개를 승인한 제보가 이곳에 표시됩니다.'}</p>
            <div>
              {filtered && <button type="button" onClick={reset}>전체 제보 보기</button>}
              <button type="button" onClick={onStartReport}><Plus size={18} aria-hidden="true" />제보하기</button>
            </div>
          </div>
        ) : (
        <section className="f-public-reports__grid" aria-label="검토된 사용자 제보 목록">
          {items.map((item) => <PublicReportCard key={item.id} report={item} onOpenMap={onOpenMap} />)}
        </section>
      )}
    </div>
  );
}
