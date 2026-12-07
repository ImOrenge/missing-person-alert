import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import type { MissingPerson } from '../../types';
import { searchEligibleCases } from './community-utils';

interface CaseSearchPickerProps {
  persons: MissingPerson[];
  value: string | null;
  onChange: (caseId: string | null) => void;
  label: string;
  allowAll?: boolean;
}

export default function CaseSearchPicker({ persons, value, onChange, label, allowAll = false }: CaseSearchPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => persons.find((person) => person.id === value), [persons, value]);
  const results = useMemo(() => searchEligibleCases(persons, query), [persons, query]);
  const listId = `case-search-${label.replace(/\s+/g, '-')}`;

  return (
    <div className="relative" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
    }}>
      <label className="block text-sm font-bold text-slate-700" htmlFor={`${listId}-input`}>{label}</label>
      {value ? (
        <div className="mt-2 flex min-h-11 items-center gap-2 rounded-sm border border-[var(--portal-navy-800)]/30 bg-blue-50 px-3">
          <Check size={15} className="text-[var(--portal-navy-800)]" />
          <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-900">{selected?.name || '연결된 공개 사건'}</strong><span className="block truncate text-sm text-slate-500">{selected?.location.address || value}</span></span>
          <button type="button" onClick={() => onChange(null)} className="rounded p-1 text-slate-500 hover:bg-white" aria-label="선택한 사건 해제"><X size={15} /></button>
        </div>
      ) : (
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            id={`${listId}-input`}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setOpen(false);
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                // Searching for a case must never submit the surrounding post form.
                event.preventDefault();
                setOpen(true);
                document.getElementById(listId)?.querySelector<HTMLButtonElement>('button')?.focus();
              }
            }}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            placeholder="이름·지역·사건 ID 검색"
            className="h-11 w-full rounded-sm border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-[var(--portal-navy-800)] focus:ring-2 focus:ring-blue-100"
          />
        </div>
      )}
      {!value && open && (
        <div id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-sm border border-slate-200 bg-white p-1 ">
          {allowAll && <button type="button" role="option" aria-selected={!value} onClick={() => { onChange(null); setOpen(false); }} className="w-full rounded-md px-3 py-2 text-left text-sm font-bold text-[var(--portal-navy-800)] hover:bg-blue-50">전체 사건 보기</button>}
          {results.map((person) => (
            <button key={person.id} type="button" role="option" aria-selected={person.id === value} onClick={() => { onChange(person.id); setQuery(''); setOpen(false); }} className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-50">
              <strong className="block truncate text-sm text-slate-900">{person.name}</strong>
              <span className="mt-0.5 block truncate text-sm text-slate-500">{person.location.address}</span>
            </button>
          ))}
          {results.length === 0 && <p className="px-3 py-5 text-center text-sm text-slate-500">검색 조건에 맞는 공개 사건이 없습니다.</p>}
        </div>
      )}
    </div>
  );
}
