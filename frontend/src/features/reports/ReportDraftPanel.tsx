import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  commitDraft,
  deleteSubmittedDraft,
  openDraft,
  readDraft,
  sealDraft,
  unlock,
  type Envelope,
  type ReportDraft,
  type Unlock,
} from './reportDraft';

interface Props {
  owner: string;
  draft: ReportDraft;
  onRestore: (draft: ReportDraft) => void;
  disabled: boolean;
}
const button = 'rounded border border-slate-400 bg-white px-3 py-2 font-bold disabled:opacity-50';

export default function ReportDraftPanel({ owner, draft, onRestore, disabled }: Props) {
  const [stored, setStored] = useState<Envelope | null>(() => {
    try {
      return readDraft(owner);
    } catch {
      return null;
    }
  });
  const [secret, setSecret] = useState<Unlock | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const current = useRef(stored);
  const version = useRef(0);
  const mounted = useRef(false);
  const submitting = useRef(disabled);
  useLayoutEffect(() => {
    submitting.current = disabled;
  }, [disabled]);
  const locked = disabled || busy;
  function remember(value: Envelope | null) {
    current.current = value;
    setStored(value);
  }
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    const token = ++version.current;
    if (!secret || disabled) return;
    const previous = current.current;
    let cancelled = false;
    setMessage('저장 중…');
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    void sealDraft(owner, draft, secret)
      .then((next) => {
        if (cancelled || version.current !== token) return;
        commitDraft(owner, next, previous);
        remember(next);
        setMessage('이 기기에 암호화해 저장했습니다.');
      })
      .catch(() => {
        if (cancelled || version.current !== token) return;
        setSecret(null);
        setMessage(
          '자동 저장이 중단되었습니다. 다른 탭의 변경이나 브라우저 저장 설정을 확인한 뒤 새로고침해 주세요.',
        );
      })
      .finally(() => window.removeEventListener('beforeunload', warn));
    // The deadline is checked again on every read and restore.
    return () => {
      cancelled = true;
      window.removeEventListener('beforeunload', warn);
    };
  }, [owner, draft, secret, disabled]);
  useLayoutEffect(() => {
    if (!stored) return;
    const timer = window.setTimeout(
      () => {
        if (current.current !== stored) return;
        version.current++;
        setSecret(null);
        remember(null);
        try {
          readDraft(owner);
        } catch {
          /* Expired records cannot be restored. */
        }
        setMessage('임시 저장 기간이 끝났습니다. 필요하면 다시 저장해 주세요.');
      },
      Math.max(0, stored.expires - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [stored, owner]);

  async function start() {
    if (locked || password.trim().length < 8) return;
    if (
      stored &&
      !window.confirm(
        '저장본으로 현재 입력 내용을 교체합니다. 사진과 연락처는 다시 입력해야 합니다. 이어 쓰시겠습니까?',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const key = await unlock(password, stored?.salt);
      const restored = stored ? await openDraft(owner, stored, key) : null;
      if (!mounted.current || submitting.current) return;
      if (readDraft(owner)?.iv !== stored?.iv) throw Error('CONFLICT');
      if (restored) onRestore(restored);
      setPassword('');
      setSecret(key);
    } catch {
      if (mounted.current)
        setMessage(
          stored
            ? '복원하지 못했습니다. 암호와 저장 기간을 확인해 주세요.'
            : '저장 기능을 시작하지 못했습니다. 보안 연결과 브라우저 저장 설정을 확인해 주세요.',
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  function discard() {
    if (
      !stored ||
      !window.confirm('이 기기의 임시 저장본을 삭제하고 자동 저장을 끕니다. 현재 입력 내용은 유지됩니다.')
    )
      return;
    try {
      if (readDraft(owner)?.iv !== stored.iv) throw Error('CONFLICT');
      version.current++;
      deleteSubmittedDraft(owner, stored.id);
      remember(null);
      setSecret(null);
      setPassword('');
      setMessage('저장본을 삭제했습니다.');
    } catch {
      setMessage('저장본을 삭제하지 못했습니다. 새로고침 후 다시 시도해 주세요.');
    }
  }
  return (
    <details className="mb-5 border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
      <summary className="cursor-pointer font-bold">
        {secret ? '자동 저장 중' : stored ? '임시 저장한 제보 이어 쓰기' : '이 기기에 임시 저장하기 (선택)'}
        {message && (
          <span className="ml-2 font-normal" role="status">
            {message}
          </span>
        )}
      </summary>
      <p className="my-3 leading-6">
        개인 기기에서만 사용하세요. 암호를 설정하면 대상, 시각, 위치, 작성 내용을 이 브라우저에 자동 저장합니다.
        계정당 한 건이며 마지막 저장 후 24시간 동안 복원할 수 있습니다. 제출하면 해당 저장본을 지웁니다.
      </p>
      <p>사진, 연락처, 동의 항목은 다시 입력해야 합니다. 암호를 잊으면 복원할 수 없습니다.</p>
      {stored && <p className="mt-2">복원 기한 {new Date(stored.expires).toLocaleString('ko-KR')}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {!secret && (
          <>
            <label className="grid gap-1">
              저장용 암호 (8자 이상)
              <input
                type="password"
                autoComplete="new-password"
                maxLength={128}
                value={password}
                disabled={locked}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded border border-slate-400 p-2"
              />
            </label>
            <button
              type="button"
              className={button}
              disabled={locked || !owner || password.trim().length < 8}
              onClick={start}
            >
              {stored ? '이어 쓰기' : '암호화 및 자동 저장 시작'}
            </button>
          </>
        )}
        {stored && (
          <button type="button" className={button} disabled={locked} onClick={discard}>
            저장본 삭제
          </button>
        )}
      </div>
    </details>
  );
}
