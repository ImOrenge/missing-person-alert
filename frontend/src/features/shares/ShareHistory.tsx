import React, { useEffect, useState } from 'react';
import ParticipationGuide from '../display/ParticipationGuide';
import {
  checkShares,
  historyEnabled,
  historyEvent,
  needsRemoval,
  readShares,
  saveShares,
  setHistoryEnabled,
  shareActions,
  ShareRecord,
  ShareStatus,
} from '../../services/shareHistory';

function useHistory(detailed: boolean) {
  const [rows, setRows] = useState(readShares);
  const [statuses, setStatuses] = useState<Map<string, ShareStatus>>(new Map());
  const [refresh, setRefresh] = useState(0);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let request: AbortController | undefined, timer: number, expiry: number;
    const reset = () => {
      request?.abort();
      request = undefined;
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      setStatuses(new Map());
      setChecking(false);
    };
    const load = async () => {
      request?.abort();
      window.clearTimeout(timer);
      const current = readShares();
      setRows(current);
      const ids = Array.from(new Set(current.filter((row) => detailed || !row.done).map((row) => row.id)));
      if (document.hidden || !ids.length) {
        reset();
        return;
      }
      const controller = new AbortController();
      request = controller;
      setChecking(true);
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const result = await checkShares(ids, controller.signal);
        if (request !== controller) return;
        setStatuses(new Map(result.map((row) => [row.id, row])));
        window.clearTimeout(expiry);
        if (detailed) expiry = window.setTimeout(() => setStatuses(new Map()), 110000);
      } catch {
        if (request === controller) setStatuses(new Map());
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) {
          setChecking(false);
          timer = window.setTimeout(load, detailed ? 60000 : 300000);
        }
      }
    };
    const events = [historyEvent, 'storage', 'online', 'pageshow'];
    events.forEach((name) => window.addEventListener(name, load));
    window.addEventListener('offline', reset);
    window.addEventListener('pagehide', reset);
    document.addEventListener('visibilitychange', load);
    void load();
    return () => {
      events.forEach((name) => window.removeEventListener(name, load));
      window.removeEventListener('offline', reset);
      window.removeEventListener('pagehide', reset);
      document.removeEventListener('visibilitychange', load);
      reset();
    };
  }, [detailed, refresh]);
  return { rows, statuses, checking, reload: () => setRefresh((n) => n + 1) };
}

export function ShareNotice() {
  const { rows, statuses } = useHistory(false);
  const count = rows.filter((row) => !row.done && needsRemoval(row, statuses.get(row.id))).length;
  return count ? (
    <aside className="shrink-0 bg-amber-100 px-4 py-2 text-center text-sm font-bold text-amber-950" role="status">
      <a className="underline" href="/shares">
        정리가 필요한 공유 기록 {count}건이 있습니다. 게시물과 전단지를 확인해 주세요.
      </a>
    </aside>
  ) : null;
}

const button = 'min-h-[44px] rounded border border-slate-400 px-3 py-2 font-bold';
export default function ShareHistory() {
  const { rows, statuses, checking, reload } = useHistory(true);
  const [error, setError] = useState('');
  const result = (ok: boolean) => setError(ok ? '' : '이 브라우저에 변경 내용을 저장할 수 없습니다.');
  const update = (row: ShareRecord, remove: boolean) => {
    const same = (r: ShareRecord) => r.at === row.at && r.id === row.id && r.action === row.action;
    result(saveShares(readShares().flatMap((r) => (!same(r) ? [r] : remove ? [] : [{ ...r, done: !r.done }]))));
  };
  return (
    <div className="space-y-4">
      <ParticipationGuide kind="shares" />
      <section className="space-y-3 border bg-white p-5 leading-7">
        <h2 className="text-xl font-bold">이 브라우저의 기록</h2>
        <p>
          공유 창 열기, 복사, 인쇄 요청도 기록합니다. 실제 게시 여부는 직접 확인해 주세요. 공개가 끝나면 SNS
          게시물과 저장한 사진을 삭제하고 인쇄물을 회수해 주세요.
        </p>
        <p>
          이름과 사진은 저장하지 않습니다. 사건 번호, 작업 종류, 시각과 정리 여부를 이 브라우저에 최대 50건, 90일간
          보관합니다. 같은 브라우저를 쓰는 사람도 기록을 볼 수 있습니다. 공개 상태 확인을 위해 사건 번호를 서버에
          보냅니다.
        </p>
        <label className="inline-flex min-h-[44px] items-center gap-2 font-bold">
          <input
            type="checkbox"
            checked={historyEnabled()}
            onChange={(e) => result(setHistoryEnabled(e.target.checked))}
          />
          앞으로 이 기기에 기록 남기기
        </label>
        <div className="flex flex-wrap gap-3">
          <button className={button} onClick={reload} disabled={checking}>
            {checking ? '확인 중…' : '공개 상태 다시 확인'}
          </button>
          <button
            className={button}
            disabled={!rows.length}
            onClick={() => {
              if (window.confirm('이 기기의 기록만 모두 지웁니다. 외부 게시물은 직접 삭제해야 합니다.'))
                result(saveShares([]));
            }}
          >
            기록 모두 지우기
          </button>
          <a className="p-2 font-bold underline" href="/alerts">
            관심 사건과 푸시 설정
          </a>
        </div>
        <p className="text-sm">
          기록을 끄면 기존 기록은 남습니다. 다른 기기에서 공유했거나 기록이 없어도 공개 종료 알림을 받았다면 직접
          게시물을 확인해 주세요.
        </p>
        {error && <p role="alert">{error}</p>}
      </section>
      {!rows.length && <p className="border bg-white p-5">이 기기에 남은 공유 기록이 없습니다.</p>}
      <ul className="space-y-3">
        {rows.map((row, i) => {
          const status = statuses.get(row.id);
          const remove = needsRemoval(row, status);
          const flyer = row.action === 'png' || row.action === 'print';
          const active = !remove && status?.state === 'active' && (!flyer || status.flyerAllowed);
          return (
            <li key={row.at + '-' + i} className="space-y-2 border bg-white p-5">
              <p className="text-sm">
                {new Date(row.at).toLocaleString('ko-KR')} · {shareActions[row.action]}{row.photo ? ' · 사진 포함' : ''} · 기록 끝번호{' '}
                {row.id.slice(-6)}
              </p>
              <h2 className="text-lg font-bold">
                {remove
                  ? '공유 중단 · 게시물을 정리해 주세요'
                  : active
                    ? (status?.name || '공식 사건') + ' · 공개 중'
                    : checking
                      ? '확인 중'
                      : '공개 여부를 확인할 수 없습니다'}
              </h2>
              {remove && <p>공개 종료 사유는 다를 수 있습니다. 발견 여부는 공식 안내를 확인해 주세요.</p>}
              <div className="flex flex-wrap items-center gap-3">
                {active && (
                  <a className="font-bold underline" href={'/missing/' + encodeURIComponent(row.id)}>
                    최신 정보
                  </a>
                )}
                {active && (
                  <a className="font-bold underline" href={'/alerts?personId=' + encodeURIComponent(row.id)}>
                    관심 사건 설정
                  </a>
                )}
                <button className={button} aria-pressed={!!row.done} onClick={() => update(row, false)}>
                  {row.done ? '정리 완료 · 되돌리기' : '게시물 정리 완료 표시'}
                </button>
                <button className={button} onClick={() => update(row, true)}>
                  기록만 삭제
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
