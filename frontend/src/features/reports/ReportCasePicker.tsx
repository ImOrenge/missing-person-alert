import React, { useEffect, useMemo, useRef } from 'react';
import OfficialCaseFinder, { caseLabel, CaseSummary } from '../search/OfficialCaseFinder';
import { useOfficialCases } from '../search/useOfficialCases';

interface Props {
  caseId: string;
  onChange: (id: string) => void;
  onResolved: (label: string) => void;
}

export default function ReportCasePicker({ caseId, onChange, onResolved }: Props) {
  const query = useMemo(() => (caseId ? { id: caseId } : null), [caseId]);
  const { data, error, retry } = useOfficialCases(query);
  const item = data?.items.find((row) => row.id === caseId);
  const label = item ? caseLabel(item) : '';
  const notify = useRef(onResolved);
  useEffect(() => {
    notify.current = onResolved;
  }, [onResolved]);
  useEffect(() => {
    notify.current(label);
  }, [caseId, label]);
  const select = (id: string) => {
    onResolved('');
    onChange(id);
  };
  if (!caseId) return <OfficialCaseFinder onSelect={select} />;
  return (
    <section className="space-y-3 rounded border border-slate-300 bg-white p-4" aria-label="연결할 공식 사건">
      {item ? (
        <>
          <h3 className="font-bold text-blue-900">선택한 사건을 확인해 주세요</h3>
          <CaseSummary item={item} />
        </>
      ) : error ? (
        <p role="alert">
          {error}{' '}
          <button type="button" className="min-h-[44px] font-bold underline" onClick={retry}>
            다시 시도
          </button>
        </p>
      ) : (
        <p role="status">
          {data
            ? '현재 연결할 수 없는 사건입니다. 다른 사건을 찾거나 새 실종 관련 단서로 제보해 주세요.'
            : '선택한 사건의 공개 상태를 확인하고 있습니다.'}
        </p>
      )}
      <button
        type="button"
        className="min-h-[44px] rounded border border-slate-300 px-4 py-2 font-bold"
        onClick={() => select('')}
      >
        다른 사건 찾기
      </button>
    </section>
  );
}
