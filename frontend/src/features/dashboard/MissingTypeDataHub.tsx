import { caseThumbnail } from '../../utils/casePhoto';
import React, { useState } from 'react';
import { ArrowRight, MapPin, MessageCircle, ShieldCheck, UserCircle } from 'lucide-react';
import type { MissingPerson, MissingPersonType } from '../../types';
import type { PublicCaseCollaborationSummary, PublicCollaborationItem } from '../community/types';
import { COMMUNITY_KIND_LABELS, communityPostTitle, formatCommunityRelativeTime, summarizeCaseSignals } from '../community/community-utils';
import { getMissingPersonAgeLabel, MISSING_TYPE_LABELS } from './missing-type-data';
import type { MissingTypeOverview } from './missing-type-data';

interface MissingTypeDataHubProps {
  preview: React.ReactNode;
  selectedPersonId?: string;
  overviews: (Omit<MissingTypeOverview, 'type'> & {type: MissingPersonType | null})[];
  onOpenRegion: (region: string) => void;
  selectedType: MissingPersonType | null;
  hasLoadedPersons: boolean;
  snapshotTotalCount: number;
  snapshotCapped: boolean;
  collaborationSummaries: Map<string, PublicCaseCollaborationSummary>;
  latestCollaborationItems: PublicCollaborationItem[];
  collaborationLoading: boolean;
  onSelectType: (type: MissingPersonType | null) => void;
  onSelectPerson: (personId: string) => void;
  onOpenFilteredMap: (filter: {type: MissingPersonType; region?: string; personId?: string}) => void;
  onOpenCommunity: (personId?: string, itemId?: string) => void;
  onOpenGrid: () => void;
}

const formatDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '날짜 확인 필요' : new Intl.DateTimeFormat('ko-KR', {year: 'numeric', month: 'long', day: 'numeric'}).format(date);
};

const genderLabel = (gender: string): string => gender === 'M' ? '남성' : gender === 'F' ? '여성' : '성별 미상';

function CasePhoto({ person }: {person: MissingPerson}) {
  const [failed, setFailed] = useState(false);
  const source = person.photos?.[0] || person.photo;
  if (!source || failed) return <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400"><UserCircle size={38} strokeWidth={1.4} /></div>;
  return <img {...caseThumbnail(source)} alt={`${person.name} 실종자 사진`} width={96} height={128} decoding="async" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain" />;
}

export default function MissingTypeDataHub({
  preview, selectedPersonId, overviews, selectedType, hasLoadedPersons, snapshotTotalCount, snapshotCapped,
  collaborationSummaries, latestCollaborationItems, collaborationLoading,
  onSelectType, onSelectPerson, onOpenFilteredMap, onOpenCommunity, onOpenGrid, onOpenRegion,
}: MissingTypeDataHubProps) {
  const overview = overviews.find((item) => item.type === selectedType) || overviews[0];
  const maxRegionCount = Math.max(1, ...(overview?.topRegions.map((item) => item.count) || [1]));
  const isMissingChildOverview = overview?.type === 'missing_child';

  return (
    <div className="f-type-hub" data-scope={overview?.type ?? 'all'}>
      <header className="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
        <h2 className="text-lg font-bold text-slate-950 sm:text-xl">최근 공개 사건</h2>
        <button type="button" onClick={onOpenGrid} className="inline-flex flex-none items-center gap-1 text-sm font-bold text-[var(--portal-navy-800)]">전체 사건 보기 <ArrowRight size={14} aria-hidden="true" /></button>
      </header>

      {overview && <select className="f-type-hub__select c-input" aria-label="실종 유형" value={overview.type ?? 'all'}
        onChange={event => {
          const next = overviews.find(item => (item.type ?? 'all') === event.target.value);
          if (next) onSelectType(next.type);
        }}>
        {overviews.map(item => <option key={item.type ?? 'all'} value={item.type ?? 'all'}>{item.label} · {item.count}명</option>)}
      </select>}
      <div className="f-type-hub__tabs" role="group" aria-label="실종 유형">
        {overviews.map((item) => <button key={item.type ?? 'all'} type="button" aria-pressed={overview?.type === item.type} onClick={() => onSelectType(item.type)} className="f-type-hub__tab flex flex-none items-center gap-2 border border-b-0 border-slate-200 bg-slate-50 px-4 py-2 text-sm font-bold tabular-nums text-slate-500">{item.label} <span>{item.count}</span></button>)}
      </div>

      {!overview ? <div id="dashboard-explore" data-dashboard-module="case-details" role="status" className="mt-5 rounded-none border border-dashed border-slate-200 bg-slate-50 py-14 text-center text-sm text-slate-500">{hasLoadedPersons ? '현재 공개 중인 공식 사건이 없습니다.' : '공식 사건을 확인하고 있습니다.'}</div> : <>
        {snapshotCapped && <p className="mt-3 rounded-sm bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">공개 API 응답 상한에 도달해 이 영역은 현재 제공된 {snapshotTotalCount || '최대'}건 범위의 현황입니다.</p>}

        <div className="f-type-hub__workspace">
          <section className="min-w-0" aria-labelledby="type-latest-cases"><div className="flex items-center justify-between"><div><h3 tabIndex={-1} id="type-latest-cases" className="font-bold text-slate-950">{isMissingChildOverview ? '현재 18세 미만 실종 아동' : overview.type ? `${overview.label} · 실종일순` : '최근 실종일순'}</h3></div></div>
            {overview.latestPersons.length > 0 ? <div className="f-type-hub__cases">
              {overview.latestPersons.map((person) => {
                const signals = summarizeCaseSignals(collaborationSummaries.get(person.id));
                return <article key={person.id} className="f-type-hub__case min-w-0 border border-slate-200 bg-white">
                  <button type="button" aria-pressed={person.id === selectedPersonId} aria-controls="dashboard-mini-map" onClick={() => onSelectPerson(person.id)} className="flex w-full gap-4 p-4 text-left">
                    <div className="f-type-hub__photo h-32 w-24 flex-none overflow-hidden bg-slate-50"><CasePhoto person={person} /></div>
                    <div className="min-w-0 text-sm text-slate-500">
                      <h4 className="mt-1 break-words text-lg font-bold text-slate-950">{person.name} <span className="home-case-type">{MISSING_TYPE_LABELS[person.type]}</span></h4>
                      <p className="mt-1">{getMissingPersonAgeLabel(person)} · {genderLabel(person.gender)}</p>
                      <time className="mt-1 block" dateTime={person.missingDate}>실종일 {formatDate(person.missingDate)}</time>
                      <p className="mt-1 flex items-start gap-1"><MapPin className="mt-1 flex-none" size={14} aria-hidden="true" /><span>{person.location.address}</span></p>
                    </div>
                  </button>
                  {person.source === 'api' && person.visibility?.searchable !== false && <a className="flex min-h-[44px] items-center justify-center gap-1 text-sm font-bold underline" href={`/missing/${encodeURIComponent(person.id)}`} aria-label={`${person.name} 공개 정보 보기`}>공개 정보 보기 <ArrowRight size={14} aria-hidden="true" /></a>}
                  {(signals.free + signals.question + signals.support + signals.info + signals.verified > 0) && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-500">
                      {(['free', 'question', 'support', 'info', 'verified'] as const).map((kind) => signals[kind] > 0 && (
                        <span key={kind}>{COMMUNITY_KIND_LABELS[kind === 'verified' ? 'verified_sighting' : kind]} {signals[kind]}{signals.capped ? '+' : ''}</span>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 border-t border-slate-200 text-sm font-bold"><button type="button" onClick={() => onOpenCommunity(person.id)} className="text-[var(--portal-navy-800)]">사건별 소통</button><button type="button" onClick={() => onOpenFilteredMap({type: person.type, personId: person.id})} className="border-l border-slate-200 bg-[var(--portal-navy-950)] text-white">지도에서 보기</button></div>
                </article>;
              })}
            </div> : <div className="mt-3 rounded-none border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center"><p className="text-sm font-bold text-slate-600">{isMissingChildOverview ? '현재 공개 연령 18세 미만인 사례가 없습니다.' : '최근 목록에 표시할 사건이 없습니다.'}</p><button type="button" onClick={onOpenGrid} className="mt-2 text-sm font-bold text-[var(--portal-navy-800)]">{isMissingChildOverview ? '장기 아동실종 사건 전체 보기' : '전체 사건 확인'}</button></div>}
            <p className="mt-1 text-sm text-slate-500">{isMissingChildOverview || !overview.type
              ? '실종 아동은 현재 공개 연령이 18세 미만인 경우만 여기에 표시합니다. 장기 사건은 전체 사건 보기에서 확인하세요.'
              : '사건을 선택하면 지도에서 확인할 수 있습니다.'}</p>
          </section>

          {preview}
        </div>
        <div className="mt-4">
        <dl className="f-type-hub__metrics grid grid-cols-3 border-b border-slate-200 bg-slate-50 py-3 text-sm text-slate-500" aria-live="polite">
          <div className="min-w-0 px-2 sm:px-4"><dt>{snapshotCapped ? '현재 표시 사건' : '현재 실종'}</dt><dd className="text-xl font-bold tabular-nums text-slate-950">{overview.count}<small className="ml-1 text-sm font-normal">명</small></dd><dd className="hidden sm:block">현재 선택 범위 기준</dd></div>
          <div className="min-w-0 border-l border-slate-200 px-2 sm:px-4"><dt>최근 7일 실종</dt><dd className="text-xl font-bold tabular-nums text-[var(--portal-red-600)]">{overview.recent7dCount}<small className="ml-1 text-sm font-normal">명</small></dd><dd className="hidden sm:block">공개된 실종일 기준</dd></div>
          <div className="min-w-0 border-l border-slate-200 px-2 sm:px-4"><dt>주요 지역</dt><dd className="text-base font-bold text-slate-950 sm:text-lg">{overview.topRegions[0]?.region || '지역 미상'}</dd><dd className="hidden sm:block">{overview.topRegions[0] ? `${overview.topRegions[0].count}명 · 유형 내 최다` : '공개 위치 기준'}</dd></div>
        </dl>

          <aside className="mt-3 grid gap-4 sm:grid-cols-2"><section className="rounded-none border border-slate-200 bg-slate-50/70 p-4"><h3 className="font-bold text-slate-950">상위 지역</h3><p className="mt-1 text-sm text-slate-500">공개 위치 기준입니다.</p><div className="mt-4 space-y-3">{overview.topRegions.map((item, index) => <button key={item.region} type="button" onClick={() => overview.type ? onOpenFilteredMap({type: overview.type, region: item.region}) : onOpenRegion(item.region)} className="block w-full text-left"><div className="mb-1 flex justify-between text-sm font-bold"><span>{index + 1}. {item.region}</span><span>{item.count}명</span></div><div className="h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-[var(--portal-navy-800)]" style={{width: `${Math.max(10, item.count / maxRegionCount * 100)}%`}} /></div></button>)}</div></section>
            <section className="rounded-none border border-slate-200 bg-white p-4"><div className="flex items-center gap-2"><MessageCircle size={17} className="text-[var(--portal-navy-800)]" /><h3 className="font-bold text-slate-950">최근 안전 소통</h3></div><p className="mt-1 text-sm leading-5 text-slate-500">선택된 사례의 공개 가능한 항목만 최대 2건 표시합니다.</p><div className="mt-3 space-y-2">{collaborationLoading ? <p className="py-6 text-center text-sm text-slate-400">소통 현황 확인 중...</p> : latestCollaborationItems.length > 0 ? latestCollaborationItems.slice(0, 2).map((item) => <button key={`${item.kind}-${item.id}`} type="button" onClick={() => onOpenCommunity(item.caseId || undefined, item.id)} className="block w-full rounded-sm border border-slate-200 p-3 text-left hover:bg-slate-50"><span className={`text-sm font-bold ${item.kind === 'verified_sighting' ? 'text-emerald-700' : item.kind === 'question' ? 'text-violet-700' : 'text-blue-700'}`}>{COMMUNITY_KIND_LABELS[item.kind]}</span><p className="mt-1 line-clamp-2 text-sm font-bold leading-5 text-slate-700">{communityPostTitle(item)}</p><p className="mt-1 text-sm text-slate-400">{item.caseId && personName(item.caseId, overview.latestPersons) + ' · '}{formatCommunityRelativeTime(item.createdAt)}</p></button>) : <div className="py-5 text-center"><ShieldCheck className="mx-auto text-slate-300" size={23} /><p className="mt-2 text-sm font-bold text-slate-600">아직 공개 소통이 없습니다.</p><button type="button" onClick={() => onOpenCommunity(overview.latestPersons[0]?.id)} className="mt-2 text-sm font-bold text-[var(--portal-navy-800)]">소통 게시판 보기</button></div>}</div></section></aside>
        </div>
      </>}
    </div>
  );
}

const personName = (caseId: string, persons: MissingPerson[]) => persons.find((person) => person.id === caseId)?.name || '연결 사건';
