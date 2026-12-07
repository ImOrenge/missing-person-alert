import React, { useEffect, useState } from 'react';
import OfficialCaseFinder from '../search/OfficialCaseFinder';
import { checkShares, type ShareStatus as Item } from '../../services/shareHistory';

const valid = /^[a-zA-Z0-9_-]{1,200}$/;
const button =
  'min-h-[44px] rounded border border-slate-400 bg-white px-3 py-2 text-sm font-bold disabled:opacity-60';
const max = 50;
export function FavoriteLink({ caseId }: { caseId: string }) {
  return valid.test(caseId) ? (
    <a
      href={'/alerts?personId=' + encodeURIComponent(caseId)}
      className="inline-flex min-h-[44px] items-center font-bold underline"
    >
      관심 사건 설정
    </a>
  ) : null;
}
function useStatuses(ids: string[]) {
  const query = JSON.stringify(ids);
  const [snapshot, setSnapshot] = useState<{ query: string; rows: Item[] }>();
  useEffect(() => {
    const values = JSON.parse(query) as string[];
    if (!values.length) return;
    let request: AbortController | undefined;
    async function load() {
      request?.abort();
      request = undefined;
      if (document.hidden) {
        setSnapshot(undefined);
        return;
      }
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const rows = await checkShares(values, controller.signal);
        if (request === controller) setSnapshot({ query, rows });
      } catch {
        if (request === controller) setSnapshot({ query, rows: [] });
      } finally {
        window.clearTimeout(timeout);
      }
    }
    const hide = () => {
      request?.abort();
      request = undefined;
      setSnapshot(undefined);
    };
    void load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('offline', hide);
    window.addEventListener('online', load);
    window.addEventListener('pagehide', hide);
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) void load();
    };
    window.addEventListener('pageshow', restore);
    return () => {
      request?.abort();
      request = undefined;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('offline', hide);
      window.removeEventListener('online', load);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [query]);
  return snapshot?.query === query ? snapshot.rows : undefined;
}

export default function FavoriteCases({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const [searching, setSearching] = useState(false);
  const [candidate, setCandidate] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('personId') || '';
    return valid.test(id) ? id : '';
  });
  const pending = candidate && !ids.includes(candidate) ? candidate : '';
  const statuses = useStatuses(ids);
  const suggested = useStatuses(pending ? [pending] : []);
  const format = (id: string, rows: Item[] | undefined) => {
    const item = rows?.find((row) => row.id === id);
    if (!rows) return '공개 상태 확인 중';
    if (item?.state === 'closed') return '공개 종료 · 이전에 공유한 자료를 내려 주세요.';
    if (item?.state !== 'active') return '현재 공개 상태를 확인할 수 없습니다.';
    return (
      <a className="font-bold text-blue-800 underline" href={'/missing/' + encodeURIComponent(id)}>
        {item.name || '공개 사건'} · 상세 보기
      </a>
    );
  };
  return (
    <section className="c-section-panel space-y-3" aria-labelledby="favorite-title">
      <h2 id="favorite-title" className="font-bold text-slate-950">
        관심 사건 ({ids.length}/{max})
      </h2>
      <p className="text-sm leading-6 text-slate-700">
        관심 목록은 푸시를 켜지 않아도 저장할 수 있습니다. 변경 후 아래 ‘설정 저장’을 눌러 주세요.
      </p>
      {pending && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-blue-50 p-3 text-sm">
          <span>{format(pending, suggested)}</span>
          <button
            className={button}
            type="button"
            disabled={ids.length >= max || !suggested?.some((row) => row.id === pending && row.state === 'active')}
            onClick={() => {
              onChange([...ids, pending]);
              setCandidate('');
            }}
          >
            관심 목록에 추가
          </button>
        </div>
      )}
      {ids.length > 0 && (
        <ul>
          {ids.map((id, index) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
              <div className="min-w-0 break-words">
                <span>
                  {index + 1}. {format(id, statuses)}
                </span>
                <small className="block break-all text-slate-600">사건 번호 {id}</small>
              </div>
              <button
                className={button}
                type="button"
                aria-label={index + 1 + '번 관심 사건 삭제'}
                onClick={() => {
                  onChange(ids.filter((value) => value !== id));
                  setCandidate('');
                }}
              >
                삭제
              </button>
            </li>
          ))}
        </ul>
      )}
      {ids.length >= max ? (
        <p role="status">관심 사건을 더 추가하려면 기존 항목을 삭제해 주세요.</p>
      ) : (
        <>
          <button
            className={button}
            type="button"
            aria-expanded={searching}
            onClick={() => setSearching(!searching)}
          >
            {searching ? '검색 닫기' : '관심 사건 검색'}
          </button>
          {searching && (
            <OfficialCaseFinder
              onSelect={(id) => {
                setCandidate(id);
                setSearching(false);
              }}
            />
          )}
        </>
      )}
      {candidate && ids.includes(candidate) && <p role="status">이미 관심 목록에 있는 사건입니다.</p>}
    </section>
  );
}
