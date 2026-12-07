import React, { useEffect, useRef, useState } from 'react';
import { consoleError, inspectPath, koreanTime } from '../../../services/searchConsoleService';
import type { InspectionResult } from '../../../types/searchConsole';

const verdicts: Record<string, string> = {
  PASS: '색인됨', PARTIAL: '일부 문제 있음', FAIL: '색인 문제 있음', NEUTRAL: '색인 제외 또는 미확인',
};
const states: Record<string, string> = {
  INDEXING_ALLOWED: '허용', BLOCKED_BY_META_TAG: '메타 태그로 차단', BLOCKED_BY_HTTP_HEADER: 'HTTP 헤더로 차단',
  BLOCKED_BY_ROBOTS_TXT: 'robots.txt로 차단', ALLOWED: '허용', DISALLOWED: '차단',
  SUCCESSFUL: '성공', NOT_FOUND: '페이지 없음', SERVER_ERROR: '서버 오류', REDIRECT_ERROR: '이동 오류',
};
const label = (value: string) => states[value] || value || '미확인';

export default function IndexInspection({caseId}: {caseId?: string}) {
  const [path, setPath] = useState(caseId ? '/missing/' + caseId : '');
  const [result, setResult] = useState<InspectionResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController>();
  useEffect(() => () => pending.current?.abort(), []);
  const check = async () => {
    const target = path.trim();
    setError('');
    setResult(undefined);
    if (!/^\/(?!\/)[^?#\\]*$/.test(target)) {
      setError('슬래시로 시작하는 사이트 경로만 입력하세요. 검색 조건과 # 뒤의 내용은 제외해 주세요.');
      return;
    }
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const data = await inspectPath(target, controller.signal);
      if (!controller.signal.aborted) setResult(data);
    } catch (e) {
      if (!controller.signal.aborted) setError(consoleError(e));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return <section className="mt-4 border-t border-slate-200 pt-4 text-sm leading-6">
    <h4 className="font-bold text-slate-950">Google 색인 확인</h4>
    <p className="mt-1 text-slate-600">Google이 마지막으로 수집한 상태입니다. 실제 검색 노출과 차이가 있을 수 있습니다.</p>
    <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={e => {e.preventDefault(); void check();}}>
      {caseId ? <span className="break-all py-2">{path}</span> : <label className="min-w-0 flex-1" style={{flexBasis:'16rem'}}>사이트 경로
        <input required autoComplete="off" spellCheck={false} placeholder="/missing/region/seoul" value={path}
          className="mt-1 block min-h-11 w-full rounded border border-slate-400 px-3" disabled={busy}
          onChange={e => {setPath(e.target.value); setResult(undefined); setError('');}} />
      </label>}
      <button disabled={busy} className="min-h-11 rounded border border-slate-400 bg-white px-4 font-bold">
        {busy ? '확인 중…' : caseId ? '이 사건 색인 확인' : '색인 확인'}
      </button>
    </form>
    {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    {result && <div role="status" className="mt-3 space-y-2 bg-slate-50 p-3">
      <p className="font-bold">{verdicts[result.verdict] || '판정 불가'} · {result.coverageState || '세부 사유 없음'}</p>
      {result.caseStatus && <p>서비스 상태 · {({active:'공개 중', withdrawn:'공개 종료', missing:'원본 없음'})[result.caseStatus]}</p>}
      {result.caseStatus && result.caseStatus !== 'active' && ['PASS','PARTIAL'].includes(result.verdict) &&
        <p className="bg-amber-50 p-2 font-bold text-amber-950">공개 대상에서 제외된 주소가 색인에 남아 있을 수 있습니다. 검색 결과를 확인하고 필요하면 Search Console에서 삭제를 요청하세요.</p>}
      <p>색인 허용 여부 · {label(result.indexingState)}<br/>페이지 수집 · {label(result.pageFetchState)}<br/>robots.txt · {label(result.robotsTxtState)}</p>
      <p>마지막 수집 · {koreanTime(result.lastCrawlTime)}<br/>검사 시각 · {koreanTime(result.checkedAt)}</p>
    </div>}
  </section>;
}
