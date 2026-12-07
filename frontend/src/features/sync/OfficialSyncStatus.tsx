import React, { useEffect, useState } from 'react';
import apiClient from '../../services/apiClient';

type Health = {
  status: 'healthy' | 'delayed' | 'partial' | 'failed' | 'unknown';
  completeAt: string | null;
  message: string;
};
type Incident = {issues: string[]; previous: number | null; received: number | null};
type AdminHealth = Health & Incident & {
  attemptedAt: string | null;
  evaluatedAt: string | null;
  monitorStale: boolean;
  history: (Incident & {at: string})[];
};
const source = 'https://www.safe182.go.kr/';
const format = (value: string | null) => value
  ? new Date(value).toLocaleString('ko-KR', {dateStyle:'short', timeStyle:'short', timeZone:'Asia/Seoul'})
  : '기록 없음';

async function readPublic(signal: AbortSignal): Promise<Health> {
  const res = await fetch((process.env.REACT_APP_API_URL || '') + '/api/public/sync-health', {
    signal, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
  });
  if (!res.ok) throw new Error('sync unavailable');
  const health = await res.json();
  if (typeof health.message !== 'string' || typeof health.status !== 'string') throw new Error('invalid sync response');
  return health;
}
async function readAdmin(signal: AbortSignal): Promise<AdminHealth> {
  const {data} = await apiClient.get<AdminHealth>('/api/admin/sync-health', {signal});
  if (!Array.isArray(data?.issues) || !Array.isArray(data.history)) throw new Error('invalid monitor response');
  return data;
}

// Refresh on resume too. A stale successful response must not mask an outage.
function useHealth<T>(read: (signal: AbortSignal) => Promise<T>, interval: number) {
  const [value, setValue] = useState<T | null | undefined>(undefined);
  useEffect(() => {
    let active: AbortController | undefined;
    const refresh = async () => {
      if (document.hidden || active) return;
      const controller = new AbortController();
      active = controller;
      const timer = window.setTimeout(() => controller.abort(), 10000);
      try {
        const result = await read(controller.signal);
        if (active === controller) setValue(result);
      } catch {
        if (active === controller) setValue(null);
      } finally {
        window.clearTimeout(timer);
        if (active === controller) active = undefined;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, interval);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active?.abort();
      active = undefined;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [read, interval]);
  return value;
}

export function OfficialSyncNotice() {
  const health = useHealth(readPublic, 300000);
  const warning = health !== undefined && health?.status !== 'healthy';
  return <div role="status" data-sync-status={health?.status || 'unknown'}
    className={warning ? 'border-l-4 border-amber-700 bg-amber-50 p-3 text-sm text-amber-950' : 'py-2 text-sm text-slate-700'}>
    <strong>경찰청 안전Dream</strong> · {health?.message || (health === undefined ? '수집 상태 확인 중' : '수집 상태를 확인하지 못했습니다.')}
    {health && <span> 마지막 전체 확인 {format(health.completeAt)} (한국 시간)</span>}
    {warning && <> <a className="font-semibold underline" href={source}>안전Dream에서 확인</a></>}
  </div>;
}

const issueLabels: Record<string,string> = {
  delayed:'갱신 지연', partial:'일부 수집', failed:'수집 실패', unknown:'상태 미확인',
  stalled:'수집 결과 미기록', count_drop:'수집 건수 급감', empty:'수집 자료 없음',
};
function describe({issues, previous, received}: Incident) {
  const label = issues.length ? issues.map(key => issueLabels[key] || '확인 필요').join(' · ') : '정상';
  return label + (received === null ? '' : ` · 수집 ${received}건`) + (previous === null ? '' : ` (직전 전체 ${previous}건)`);
}

export function AdminSyncStatus() {
  const report = useHealth(readAdmin, 60000);
  if (!report) return <p role="status" className="px-4 py-2 text-sm">{report === undefined ? '공식 자료 수집 상태 확인 중' : '수집 상태 조회 실패 · 관리자 권한과 서버 연결을 확인하세요.'}</p>;
  const warning = report.issues.length > 0 || report.monitorStale;
  return <section aria-label="공식 자료 수집 감시" className={'px-4 py-3 text-sm ' + (warning ? 'bg-amber-50 text-amber-950' : 'bg-slate-50 text-slate-900')}>
    <div role="status"><strong>안전Dream 수집</strong> · {describe(report)}
      {report.monitorStale && <strong> · 감시 작업 기록 지연</strong>}
    </div>
    <details>
      <summary className="cursor-pointer py-2">최근 상태 변경과 점검 기준</summary>
      <p>한국 시간 기준 마지막 수집 결과 {format(report.attemptedAt)} · 전체 확인 {format(report.completeAt)} · 상태 점검 {format(report.evaluatedAt)}</p>
      <p>30분마다 수집합니다. 결과가 75분 이상 늦거나 직전 전체 수집보다 25% 이상이면서 10건 이상 줄면 수집 실행 기록과 공식 원본을 확인하세요. 점검 기록이 35분 이상 늦으면 감시 작업도 확인하세요.</p>
      <ol className="mt-2 space-y-1">{report.history.map((item,i) => <li key={i}>{format(item.at)} · {describe(item)}</li>)}</ol>
    </details>
  </section>;
}
