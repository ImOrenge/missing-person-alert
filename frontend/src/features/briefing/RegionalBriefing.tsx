import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { regions } from '../display/regions';

type Counts = { active: number; added: number; removed: number };
type Briefing = {
  since: string;
  through: string;
  checkedAt: string;
  generatedAt: string;
  totals: Record<string, Counts>;
};
const key = 'missingalert.briefing.region';
function initialRegion() {
  try {
    return regions.find((region) => region.slug === localStorage.getItem(key))?.slug || 'all';
  } catch {
    return 'all';
  }
}
const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export default function RegionalBriefing() {
  const [slug, setSlug] = useState(initialRegion);
  const [result, setResult] = useState<Briefing | null>();
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let request: AbortController | undefined;
    const load = async () => {
      request?.abort();
      if (document.hidden) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch('/api/v2/briefing', {
          signal: controller.signal,
          credentials: 'omit',
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (
          !regions.every(({ slug }) =>
            ['active', 'added', 'removed'].every((k) => Number.isSafeInteger(data.totals?.[slug]?.[k])),
          ) ||
          !Number.isFinite(Date.parse(data.checkedAt)) ||
          !Number.isFinite(Date.parse(data.generatedAt))
        )
          throw Error();
        if (request === controller) setResult(data);
      } catch {
        if (request === controller) setResult(null);
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void load();
    const timer = window.setInterval(load, 300000);
    document.addEventListener('visibilitychange', load);
    return () => {
      request?.abort();
      request = undefined;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [reload]);
  const counts = result?.totals[slug];
  const label = regions.find((region) => region.slug === slug)?.name;
  return (
    <section aria-labelledby="briefing-title" className="mt-5 border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="briefing-title" className="flex items-center gap-2 text-lg font-bold text-slate-950">
          <MapPin aria-hidden="true" size={21} />
          우리 동네 브리핑
        </h2>
        <label className="flex items-center gap-2 text-sm font-bold">
          브리핑 지역
          <select
            className="min-h-[44px] rounded border border-slate-300 bg-white px-3"
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              try {
                localStorage.setItem(key, event.target.value);
              } catch {
                /* The selection still works in this tab. */
              }
            }}
          >
            {regions.map((region) => (
              <option key={region.slug} value={region.slug}>
                {region.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {result && counts ? (
        <div aria-live="polite" aria-atomic="true">
          <p className="mt-2 text-sm text-slate-700">
            {label} · 최근 7일 ({result.since} ~ {result.through}, 한국 시간)
          </p>
          <dl className="mt-4 grid gap-2 sm:grid-cols-3">
            {(
              [
                ['현재 공개 중', counts.active],
                ['최근 등록 · 공개 중', counts.added],
                ['최근 공개 종료', counts.removed],
              ] as const
            ).map(([title, value]) => (
              <div
                key={title}
                className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-4 sm:block"
              >
                <dt className="text-sm font-bold text-slate-700">{title}</dt>
                <dd className="text-xl font-bold text-[var(--portal-navy-950)]">
                  {value.toLocaleString('ko-KR')}건
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            최근 등록은 이 서비스에 처음 수집된 날짜를 기준으로 합니다. 공개 종료는 공식 목록에서 내려간 건으로,
            발견 여부는 알 수 없습니다.
          </p>
          <p className="text-sm text-slate-600">
            경찰청 안전Dream · 원자료 확인 {formatTime(result.checkedAt)} · 집계 {formatTime(result.generatedAt)}
          </p>
        </div>
      ) : result === null ? (
        <p role="status" className="mt-3 text-sm">
          최신 집계를 확인할 수 없습니다.{' '}
          <button
            type="button"
            className="min-h-[44px] font-bold underline"
            onClick={() => {
              setResult(undefined);
              setReload((n) => n + 1);
            }}
          >
            다시 시도
          </button>
        </p>
      ) : (
        <p role="status" className="mt-3 text-sm">
          지역 현황을 확인하고 있습니다.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-x-5 text-sm font-bold text-blue-800">
        <a
          className="inline-flex min-h-[44px] items-center underline"
          href={slug === 'all' ? '/missing' : '/missing/region/' + slug}
        >
          {label} 공개 사건 보기
        </a>
        <a className="inline-flex min-h-[44px] items-center underline" href="/alerts">
          관심 사건·지역 알림 설정
        </a>
      </div>
    </section>
  );
}
