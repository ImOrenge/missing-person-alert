import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Activity, ArrowRight, BarChart3, ExternalLink, Info, Map, MousePointerClick, Share2, ShieldCheck} from 'lucide-react';
import {logPublicImpactEvent} from '../../services/analyticsService';
import {PUBLIC_IMPACT_EVENT_NAMES} from '../../services/analytics/events';
import {loadPublicImpactMonths} from './impactService';
import type {PublicImpactMonth} from './types';

interface PublicImpactPageProps { onOpenMap: () => void; onOpenStatistics: () => void; }
const number = new Intl.NumberFormat('ko-KR');
const KPI = [
  {key:'caseImpressions',label:'실종정보 노출',description:'카드가 화면 50% 이상에서 1초 유지된 횟수',icon:Activity},
  {key:'caseViews',label:'상세조회',description:'공개 active 상세가 정상 렌더링된 횟수',icon:MousePointerClick},
  {key:'mapViews',label:'지도 탐색',description:'지도 화면이 정상 표시된 횟수',icon:Map},
  {key:'shareClicks',label:'정보 공유 UI 선택',description:'기기 공유 또는 문구 복사를 선택한 횟수입니다. 이전 버전의 공유 채널 선택도 포함합니다.',icon:Share2},
  {key:'officialSourceClicks',label:'공식정보 이동',description:'공식 원문 경로로 이동한 횟수',icon:ExternalLink},
  {key:'reportCtaClicks',label:'제보·신고 경로 이동',description:'112 또는 공식 제보 경로를 선택한 횟수',icon:ArrowRight},
] as const;

const formatTimestamp = (value: unknown): string => {
  if (!value) return '확인 중';
  const raw = value as any;
  const milliseconds = typeof raw === 'string' ? Date.parse(raw) : typeof raw === 'number' ? raw : Number(raw.seconds ?? raw._seconds) * 1000;
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toLocaleString('ko-KR') : '확인 중';
};

export default function PublicImpactPage({onOpenMap,onOpenStatistics}: PublicImpactPageProps) {
  const requestedMonth = new URLSearchParams(window.location.search).get('month') || '';
  const [items,setItems] = useState<PublicImpactMonth[]>([]);
  const [stale,setStale] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const [selectedMonth,setSelectedMonth] = useState(requestedMonth);
  const [fallbackNotice,setFallbackNotice] = useState(false);
  const tracked = useRef(false);

  useEffect(() => { const controller = new AbortController(); loadPublicImpactMonths(controller.signal).then((result) => {setItems(result.items);setStale(result.stale);setLoaded(true);}); return () => controller.abort(); }, []);
  const latestMonth = items[items.length-1]?.month || '';
  useEffect(() => {
    if (!latestMonth) return;
    if (!items.some((item) => item.month === selectedMonth)) {
      setFallbackNotice(Boolean(selectedMonth)); setSelectedMonth(latestMonth);
      const url = new URL(window.location.href);
      if (!url.searchParams.has('month')) return;
      url.searchParams.set('month',latestMonth);
      window.history.replaceState({},'',`${url.pathname}${url.search}${url.hash}`);
    }
  },[items,latestMonth,selectedMonth]);
  useEffect(() => { if (loaded && !stale && !tracked.current) {tracked.current=true;logPublicImpactEvent(PUBLIC_IMPACT_EVENT_NAMES.IMPACT_VIEW,{route_group:'impact'});} },[loaded,stale]);
  const selected = useMemo(() => items.find((item) => item.month===selectedMonth) || items[items.length-1],[items,selectedMonth]);
  const recent = useMemo(() => items.slice(-12),[items]);

  if (!loaded) return <div aria-label="공익성과 불러오는 중" className="space-y-4"><div className="h-44 animate-pulse rounded-none bg-slate-200"/><div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{[1,2,3,4,5,6].map((key)=><div key={key} className="h-28 animate-pulse rounded-none bg-slate-100"/>)}</div></div>;
  if (!selected) return (
    <section className="c-empty-state" aria-labelledby="impact-empty-title">
      <ShieldCheck size={42} aria-hidden="true" className="text-[var(--portal-navy-800)]" />
      <h2 id="impact-empty-title" className="mt-4 text-xl font-bold text-slate-950">
        {stale ? '공익성과를 불러오지 못했습니다' : '아직 공개된 월별 성과가 없습니다'}
      </h2>
      {stale ? <p className="mt-2">잠시 후 다시 확인해 주세요.</p> : (
        <details className="mt-2 max-w-xl text-sm leading-6 text-slate-600">
          <summary className="min-h-[44px] cursor-pointer py-3 font-bold">성과는 어떻게 확인하나요?</summary>
          월별 이용 기록을 일별 합계와 대조합니다. 검증 전 숫자를 임의로 표시하지 않습니다. 운영자가 승인한 달부터 공개합니다.
        </details>
      )}
      <button type="button" onClick={onOpenMap} className="c-button mt-4">현재 공개 사건 보기</button>
    </section>
  );

  const maxImpressions = Math.max(1,...recent.map((item)=>item.events.caseImpressions));
  const changeMonth=(month:string)=>{setSelectedMonth(month);setFallbackNotice(false);const url=new URL(window.location.href);url.searchParams.set('month',month);window.history.pushState({},'',`${url.pathname}${url.search}${url.hash}`);};

  return <div className="space-y-6">
    {stale&&<div role="status" className="flex items-start gap-2 rounded-none border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><Info size={17} className="mt-0.5 shrink-0"/>최신 요청에 실패해 이전에 확인한 공개 월을 표시합니다.</div>}
    {fallbackNotice&&<div role="status" className="rounded-none border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">요청한 월이 미래이거나 미공개 상태라 최신 승인 월인 {latestMonth}로 이동했습니다.</div>}
    <section className="c-summary-band" aria-labelledby="impact-hero-title"><div className="c-summary-band__header"><div><h2 id="impact-hero-title" className="mt-2 text-2xl font-bold sm:text-3xl">공개 실종정보가 시민 행동으로 이어진 과정</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">방문자 수가 아니라 정보 노출·상세조회·공유·공식 경로 이동을 엄격한 이벤트 정의로 집계합니다.</p></div><label className="text-sm font-bold text-slate-700">공개 월<select aria-label="Impact 공개 월" value={selected.month} onChange={(event)=>changeMonth(event.target.value)} className="mt-1 block rounded-sm bg-white px-3 py-2 text-sm font-bold text-slate-950">{items.map((item)=><option key={item.month} value={item.month}>{item.month}</option>)}</select></label></div><div className="flex flex-wrap gap-3 p-4 text-sm text-slate-600"><span className="rounded-sm border-l border-slate-200 bg-transparent px-3 py-1.5">집계 기준 {selected.aggregation.timezone||'Asia/Seoul'}</span><span className="rounded-sm border-l border-slate-200 bg-transparent px-3 py-1.5">방법론 v{selected.aggregation.methodologyVersion||1}</span><span className="rounded-sm border-l border-slate-200 bg-transparent px-3 py-1.5">검토 완료 {formatTimestamp(selected.review.reviewedAt)}</span></div></section>
    <section aria-labelledby="impact-kpi-title"><h2 id="impact-kpi-title" className="text-lg font-bold text-slate-950">{selected.month} 공개 KPI</h2><p className="mt-1 text-sm text-slate-500">모든 값은 사람 수가 아닌 정의된 이벤트 발생 횟수입니다.</p><div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">{KPI.map(({key,label,description,icon:Icon})=><article key={key} className="rounded-none border border-slate-200 bg-white p-4 "><Icon size={18} className="text-[var(--portal-navy-800)]"/><strong className="mt-3 block text-2xl text-slate-950">{number.format(selected.events[key]||0)}회</strong><h3 className="mt-1 text-sm font-bold text-slate-800">{label}</h3><p className="mt-2 text-sm leading-5 text-slate-500">{description}</p></article>)}</div></section>
    <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]"><section className="rounded-none border border-slate-200 bg-white p-5 " aria-labelledby="impact-trend-title"><div className="flex items-center gap-2"><BarChart3 size={18} className="text-[var(--portal-navy-800)]"/><h2 id="impact-trend-title" className="font-bold text-slate-950">월별 실종정보 노출 추이</h2></div><p className="mt-1 text-sm text-slate-500">최근 최대 12개 공개 승인 월 · 단위: 회</p><div className="mt-5 space-y-3" role="img" aria-label="월별 실종정보 노출 횟수 추이">{recent.map((item)=><div key={item.month} className="grid grid-cols-[72px_1fr_76px] items-center gap-2"><span className="text-sm font-bold text-slate-600">{item.month}</span><span className="h-3 rounded-full bg-slate-100"><span className="block h-3 rounded-full bg-[var(--portal-navy-800)]" style={{width:`${Math.max(2,item.events.caseImpressions/maxImpressions*100)}%`}}/></span><strong className="text-right text-sm">{number.format(item.events.caseImpressions)}</strong></div>)}</div></section><section className="rounded-none border border-slate-200 bg-white p-5 " aria-labelledby="impact-supply-title"><h2 id="impact-supply-title" className="font-bold text-slate-950">서비스 공급 지표</h2><dl className="mt-4 space-y-4"><div className="rounded-none bg-slate-50 p-4"><dt className="text-sm font-bold text-slate-500">집계 시점 공개 active 사건</dt><dd className="mt-1 text-2xl font-bold text-slate-950">{number.format(selected.service.activeCasesPublishedEndOfMonth||0)}건</dd><p className="mt-2 text-sm leading-5 text-slate-500">월말 역사 스냅샷이 아니라 월 draft를 다시 계산한 시점의 공개 건수입니다.</p></div><div className="rounded-none bg-slate-50 p-4"><dt className="text-sm font-bold text-slate-500">기존 GA4 월간 추정 사용자</dt><dd className="mt-1 text-2xl font-bold text-slate-950">{selected.estimatedUsers ? number.format(selected.estimatedUsers) : '자료 없음'}</dd><p className="mt-2 text-sm leading-5 text-slate-500">이전 GA4 자료에 한정된 추정치입니다. 현재 웹에서는 사용자 식별자 없이 행동 횟수만 집계합니다.</p></div></dl></section></div>
    <section className="overflow-hidden rounded-none border border-slate-200 bg-white " aria-labelledby="impact-table-title"><div className="border-b border-slate-200 p-5"><h2 id="impact-table-title" className="font-bold text-slate-950">공개 월별 상세 표</h2><p className="mt-1 text-sm text-slate-500">차트와 KPI의 정확값을 같은 단위로 제공합니다.</p></div><div className="overflow-x-auto"><table className="min-w-full text-sm"><caption className="sr-only">MissingAlert 공개 Impact 월별 이벤트 횟수</caption><thead className="bg-slate-50 text-left text-sm text-slate-600"><tr><th className="px-4 py-3">월</th>{KPI.map(({key,label})=><th key={key} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{items.map((item)=><tr key={item.month} className="border-t border-slate-100"><th className="px-4 py-3 font-bold">{item.month}</th>{KPI.map(({key})=><td key={key} className="px-4 py-3">{number.format(item.events[key]||0)}</td>)}</tr>)}</tbody></table></div></section>
    <section className="rounded-none border border-emerald-200 bg-emerald-50 p-5" aria-labelledby="impact-method-title"><div className="flex items-start gap-3"><ShieldCheck size={20} className="mt-0.5 shrink-0 text-emerald-800"/><div><h2 id="impact-method-title" className="font-bold text-emerald-950">측정 방법과 한계</h2><ul className="mt-3 space-y-2 text-sm leading-6 text-emerald-950"><li>노출은 50% 이상·1초·visible tab·동일 세션 사건 1회 조건입니다.</li><li>공유는 공유 기능을 선택한 횟수입니다. 외부 앱의 실제 전송 여부는 확인할 수 없습니다.</li><li>제보·신고 경로 이동은 실제 제보 제출이나 발견 기여를 의미하지 않습니다.</li><li>이전 GA4 자료와 자체 일별 행동 집계를 구분해 합산합니다.</li><li>운영자가 원본 집계와 일별 합계를 대조한 뒤 공개를 승인합니다.</li></ul><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={onOpenMap} className="rounded-sm bg-emerald-900 px-3 py-2 text-sm font-bold text-white">현재 공개 사건</button><button type="button" onClick={onOpenStatistics} className="rounded-sm border border-emerald-300 bg-white px-3 py-2 text-sm font-bold text-emerald-950">공식 연도별 통계</button></div></div></div></section>
  </div>;
}
