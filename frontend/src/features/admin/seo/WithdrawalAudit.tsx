import IndexInspection from './IndexInspection';
import React, {useState} from 'react';
import apiClient from '../../../services/apiClient';

type Check = {surface: 'detail' | 'share' | 'photo' | 'legacyPhoto'; status: number | null; blocked: boolean; noindex: boolean};
const searchLabels = {unchecked: '미확인', visible: '검색 결과에 남아 있음', requested: '삭제 요청 제출', absent: '검색 결과에서 보이지 않음'};
type SearchStatus = keyof typeof searchLabels;
type Audit = {search: {status: SearchStatus; checkedAt: string} | null;state: 'active' | 'withdrawn' | 'missing'; publicReports: number; pendingCleanup: number; checks: Check[]};
const labels = {detail: '사건 상세', share: '공유 링크', photo: '사진', legacyPhoto: '기존 사진 링크'};

export default function WithdrawalAudit() {
  const [id, setId] = useState('');
  const [result, setResult] = useState<Audit>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selection, setSelection] = useState<SearchStatus>('unchecked');
  const load = async () => {
    const {data} = await apiClient.post<Audit>('/api/admin/withdrawal-audit', {caseId: id.trim()});
    setResult(data);
    setSelection(data.search?.status ?? 'unchecked');
  };
  return <section className="border border-slate-200 bg-white p-5" aria-labelledby="withdrawal-title">
    <h2 id="withdrawal-title" className="text-lg font-bold">종결 사건 공개 차단 점검</h2>
    <p className="my-2 text-sm">사건 번호로 원본 공개 상태와 서비스 응답을 확인합니다. 검색엔진 색인과 외부에 저장된 사본은 별도로 확인하세요.</p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={async e => {
      e.preventDefault();
      setBusy(true); setFailed(false); setResult(undefined);
      try { await load(); }
      catch { setFailed(true); }
      finally { setBusy(false); }
    }}>
      <label>사건 번호<input className="block max-w-full border p-2" autoComplete="off" required maxLength={200}
        pattern="[A-Za-z0-9_\-]+" value={id} disabled={busy} onChange={e => {setId(e.target.value); setResult(undefined); setFailed(false);}} /></label>
      <button className="rounded bg-blue-900 px-4 py-3 text-white" disabled={busy}>{busy ? '확인 중' : '공개 상태 확인'}</button>
    </form>
    <div role="status" className="mt-3">
      {failed && '점검하지 못했습니다. 권한과 연결 상태를 확인하세요.'}
      {result && <>
        <p>{({active:'현재 공개 중',withdrawn:'공개 대상에서 제외됨',missing:'원본 없음 · 사건 번호 확인 필요'})[result.state]}</p>
        <p>연결된 공개 제보 {result.publicReports}건 · 비공개 잔여 문서 {result.pendingCleanup}건</p>
        {!result.checks.length && result.state !== 'active' && <p>외부 경로는 검사하지 않았습니다.</p>}
        <ul>{result.checks.map(c => <li key={c.surface}>{labels[c.surface]} · {c.status ?? '응답 없음'} · {c.blocked ? '접근 차단' : '확인 필요'} · {c.noindex ? '색인 제외 헤더 있음' : '색인 제외 헤더 미확인'}</li>)}</ul>
      </>}
    </div>
    {result && <IndexInspection key={id.trim()} caseId={id.trim()} />}
    {result?.state === 'withdrawn' && <form className="mt-4 space-y-2" onSubmit={async e => {
      e.preventDefault();
      setBusy(true); setFailed(false);
      try {
        await apiClient.post('/api/admin/withdrawal-audit/search', {caseId: id.trim(), status: selection});
        await load();
      } catch { setFailed(true); }
      finally { setBusy(false); }
    }}>
      <p>Google 검색 결과를 직접 확인한 뒤 기록하세요. 여기서 외부 삭제 요청이 전송되지는 않습니다.</p>
      <p>저장된 상태 · {result.search ? searchLabels[result.search.status] + ' · ' + new Date(result.search.checkedAt).toLocaleString('ko-KR') : '기록 없음'}</p>
      <label>확인 결과 <select className="border p-2" disabled={busy} value={selection} onChange={e => setSelection(e.target.value as SearchStatus)}>
        {Object.entries(searchLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <button disabled={busy} className="ml-2 rounded border px-4 py-2">상태 기록</button>
    </form>}
  </section>;
}
