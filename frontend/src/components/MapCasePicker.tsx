import React, { useLayoutEffect, useRef, useState } from 'react';
import type { MissingPerson } from '../types';

interface Props {
  persons: MissingPerson[];
  onSelect: (id: string) => void;
  onClose: () => void;
}

export default function MapCasePicker({persons, onSelect, onClose}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0);
  const size = 12;
  const pages = Math.ceil(persons.length / size);
  const current = Math.min(page, pages - 1);

  useLayoutEffect(() => {
    const node = dialog.current!;
    const trigger = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll: true});
    };
  }, []);

  return <dialog ref={dialog} aria-label="가까운 사건 선택" onCancel={onClose}
    className="m-auto w-80 max-w-[92vw] rounded-lg bg-white p-4 text-slate-900 shadow-lg backdrop:bg-black/40">
    <div className="flex items-center justify-between">
      <strong>가까운 사건 {persons.length}건</strong>
      <button type="button" className="min-h-[44px] px-3 underline" onClick={onClose}>닫기</button>
    </div>
    <ul key={current} className="max-h-[48vh] overflow-y-auto">
      {persons.slice(current * size, (current + 1) * size).map(person =>
        <li key={person.id}>
          <button type="button" className="min-h-[44px] w-full border-t border-slate-200 py-2 text-left" onClick={() => onSelect(person.id)}>
            <strong>{person.name}</strong> · {person.missingDate?.slice(0, 10) || '날짜 미상'}
            <span className="block text-sm">{person.location.address || '지역 미상'}</span>
          </button>
        </li>
      )}
    </ul>
    {pages > 1 && <div className="flex items-center justify-between">
      <button type="button" className="min-h-[44px] px-3 disabled:opacity-50" disabled={!current} onClick={() => setPage(current - 1)}>이전</button>
      <span aria-live="polite">{current + 1} / {pages}</span>
      <button type="button" className="min-h-[44px] px-3 disabled:opacity-50" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>다음</button>
    </div>}
  </dialog>;
}
