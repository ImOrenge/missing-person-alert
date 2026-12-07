import React, { useCallback, useEffect, useRef, useState } from 'react';
import { consoleError, koreanTime, readConsole, syncConsole } from '../../../services/searchConsoleService';
import type { Dashboard, RangeDays } from '../../../types/searchConsole';
import IndexInspection from './IndexInspection';
import SearchConsoleReport from './SearchConsoleReport';
import './search-console.css';

export default function SearchConsolePanel({range, refresh}: {range: RangeDays; refresh: number}) {
  const [data, setData] = useState<Dashboard>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController>();
  const load = useCallback(async (sync = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await (sync ? syncConsole : readConsole)(range, controller.signal);
      if (!controller.signal.aborted) setData(result);
    } catch (e) {
      if (!controller.signal.aborted) setError(consoleError(e));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [range]);
  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load, refresh]);
  useEffect(() => {
    if (!data?.syncing || busy || error) return;
    const timer = window.setTimeout(() => void load(), 8000);
    return () => window.clearTimeout(timer);
  }, [data, busy, error, load]);

  return <section className="gsc-panel min-w-0 border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800 sm:p-5" aria-labelledby="gsc-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="gsc-heading" className="text-lg font-bold text-slate-950">Google Search Console</h3>
        <p>Google 웹 검색 성과 · 최근 {range}일과 직전 {range}일 비교</p>
        {data?.configured && <p className="text-slate-600">{data.site} · 마지막 성공 {koreanTime(data.lastSuccess)}</p>}
      </div>
      {data?.configured && <button type="button" disabled={busy || data.syncing} onClick={() => void load(true)}
        className="min-h-11 rounded bg-blue-900 px-4 font-bold text-white disabled:opacity-60">전체 기간 동기화</button>}
    </div>
    {error && <div className="mt-3 bg-red-50 p-3 text-red-900"><p role="alert">{error}</p>
      <button type="button" className="min-h-11 font-bold underline" onClick={() => void load()}>검색 성과 다시 조회</button>
    </div>}
    {data?.configured === false && <p className="mt-3 bg-slate-50 p-3">연동 전입니다. 서버에 Search Console 속성을 설정하고 서비스 계정에 해당 속성의 읽기 권한을 부여하세요. 연결 후 전체 기간을 동기화하면 성과가 표시됩니다.</p>}
    <div role="status">
      {data?.syncing && !error ? <p className="mt-3">Google 자료를 동기화하고 있습니다. 완료되면 자동으로 갱신합니다.</p>
        : busy && <p className="mt-3">검색 성과를 확인하고 있습니다.</p>}
      {data?.error && <p className="mt-3 bg-amber-50 p-3 text-amber-950">최근 시도 {koreanTime(data.lastAttempt)} · {data.error}</p>}
      {data?.configured && !data.report && !data.syncing && !busy && <p className="mt-3">저장된 확정 자료가 없습니다. 동기화 상태와 속성의 검색 데이터를 확인하세요.</p>}
      {data?.report && (error || data.error || data.syncing) && <p>아래는 마지막으로 불러온 자료입니다.</p>}
    </div>
    {data?.report && <SearchConsoleReport report={data.report} actions={data.regionalActions} />}
    {data?.configured && <IndexInspection />}
  </section>;
}
