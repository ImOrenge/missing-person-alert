import React, { useEffect, useRef, useState } from 'react';
import {ReadAloud} from '../accessibility/Accessibility';
import { ArrowRight, UserRound } from 'lucide-react';
import { regions, regionFromUrl, regionalPath } from './regions';
import { useDisplayFeed } from './useDisplayFeed';

export default function Spotlight({ home = false }: { home?: boolean }) {
  const [region, setRegion] = useState(() => home ? 'all' : regionFromUrl());
  const [years, setYears] = useState(() => {
    const value = new URLSearchParams(window.location.search).get('years') || '';
    return !home && ['1', '5', '10'].includes(value) ? value : 'all';
  });
  const filters = new URLSearchParams();
  if (region !== 'all') filters.set('region', region);
  if (years !== 'all') filters.set('years', years);
  const list = '/missing/long-term' + (filters.toString() ? '?' + filters : '');
  const [page, setPage] = useState(1);
  const size = home ? 3 : 12;
  const query = new URLSearchParams({ channel: 'spotlight', feed: 'long', region, years, page: String(page), size: String(size) });
  const { items, status, total, state } = useDisplayFeed(query.toString());
  const pages = Math.max(1, Math.ceil(total / size));
  const resultsHeading = useRef<HTMLParagraphElement>(null);
  const pendingPage = useRef<number | null>(null);
  const goToPage = (next: number) => {
    pendingPage.current = next;
    setPage(next);
  };
  useEffect(() => {
    if (pendingPage.current !== page || status === 'loading') return;
    pendingPage.current = null;
    resultsHeading.current?.focus({preventScroll: true});
    resultsHeading.current?.scrollIntoView({block: 'start'});
  }, [page, status]);
  const message = status === 'loading' ? '공개 정보를 확인하고 있습니다.'
    : status === 'error' ? '최신 정보를 확인할 수 없어 표시를 중단했습니다. 잠시 후 자동으로 다시 확인합니다.'
    : state === 'paused' ? '현재 장기 실종자 게시를 잠시 쉬고 있습니다.'
    : '현재 이 조건으로 표시할 공개 사건이 없습니다.';

  return (
    <section className={home ? 'mt-5 border border-slate-200 bg-white p-5' : 'space-y-5'} aria-label="장기 실종자 재조명">
      {home ? <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold text-slate-950">오래 기다리고 있습니다</h2>
          <p className="mt-1 text-sm text-slate-600">실종 후 1년 이상 지난 공개 사건을 매일 돌아가며 소개합니다.</p></div>
        <a className="inline-flex items-center gap-2 py-2 font-bold text-blue-800" href="/spotlight">돌아가며 소개하는 사건 보기 <ArrowRight size={16} /></a>
      </div> : <div className="flex flex-wrap items-end gap-4 border border-slate-200 bg-white p-4">
        <label className="grid gap-1 text-sm font-bold">실종 지역
          <select className="h-11 border border-slate-300 bg-white px-3" value={region} onChange={e => { pendingPage.current = null; setRegion(e.target.value); setPage(1); }}>
            {regions.map(r => <option key={r.slug} value={r.slug}>{r.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-bold">실종 경과 기간
          <select className="h-11 border border-slate-300 bg-white px-3" value={years} onChange={e => { pendingPage.current = null; setYears(e.target.value); setPage(1); }}>
            <option value="all">전체 기간</option><option value="1">1년 이상 5년 미만</option>
            <option value="5">5년 이상 10년 미만</option><option value="10">10년 이상</option>
          </select>
        </label>
      </div>}
      {!home && <p ref={resultsHeading} tabIndex={-1} role="status" className="scroll-mt-24 text-sm font-bold text-slate-700">
        {status === 'ready' ? `공개 ${total.toLocaleString()}건 · ${page}쪽` : status === 'loading' ? '목록 확인 중' : '목록을 확인하지 못했습니다.'}
      </p>}
      {items.length ? <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {items.map(item => <li key={item.id} className="flex flex-col">
          <a href={item.detailUrl} className="flex h-full items-center gap-4 border border-slate-200 bg-white p-4 hover:border-blue-800 focus-visible:outline-blue-800">
            <span className="relative grid h-28 w-20 shrink-0 place-items-center bg-slate-100 text-slate-500">
              <UserRound aria-hidden="true" size={30} />
              {item.photoUrl && <img src={item.photoUrl} alt="" className="absolute inset-0 h-full w-full bg-slate-100 object-contain" onError={e => { e.currentTarget.hidden = true; }} />}
            </span>
            <span className="min-w-0 break-words">
              <strong className="block text-lg text-slate-950">{item.name}</strong>
              {item.age && <span className="text-sm text-slate-700">실종 당시 {item.age}세</span>}
              <span className="mt-1 block text-sm text-slate-600">{item.region} · {item.missingDate}</span>
              <span className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-blue-800">상세 정보 확인 <ArrowRight size={14} /></span>
            </span>
          </a>
          <ReadAloud text={[item.name,item.region,item.missingDate+' 실종',item.age?'실종 당시 '+item.age+'세':''].filter(Boolean).join('. ')} />
        </li>)}
      </ul> : <p role="status" className="bg-slate-50 p-5 text-sm text-slate-600">{message}</p>}
      {!home && (page > 1 || pages > 1) && <nav aria-label="장기 실종자 목록 페이지" className="flex items-center justify-center gap-4">
        <button className="border bg-white px-4 py-2 disabled:opacity-40" disabled={page === 1} onClick={() => goToPage(page - 1)}>이전</button>
        <span>{page}쪽{status === 'ready' && page <= pages ? ' / ' + pages : ''}</span>
        <button className="border bg-white px-4 py-2 disabled:opacity-40" disabled={page >= pages} onClick={() => goToPage(page + 1)}>다음</button>
      </nav>}
      <p className="mt-4 flex flex-wrap justify-between gap-2 text-sm text-slate-600">
        <span>경찰청 공개 정보 기준 · 사진은 현재 모습과 다를 수 있습니다.</span>
        <a href={list} className="inline-flex min-h-[44px] items-center font-bold text-blue-800 underline">장기 실종자 명단 보기</a>
        <a href={regionalPath('/participate', region)} className="inline-flex min-h-[44px] items-center font-bold text-blue-800 underline">매장이나 홈페이지에서 알리기</a>
      </p>
    </section>
  );
}
