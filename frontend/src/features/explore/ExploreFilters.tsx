import React, {useLayoutEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import type {FilterState} from '../../types';
import {regions} from '../display/regions';
import {allTypes, labels, periods} from './explore-cases';

export const unrestricted: FilterState = {regions: [], types: allTypes, timeRange: 'all'};

export default function ExploreFilters({filters, onApply, onClose}: {
  filters: FilterState;
  onApply: (value: FilterState) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(filters);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement) trigger.focus({preventScroll: true});
    };
  }, []);
  const currentRegion = draft.regions.join(' · ');
  return <dialog ref={ref} className="f-map-filters" aria-labelledby="map-filters-title"
    onCancel={onClose} onClick={event => { if (event.target === ref.current) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); onApply(draft); onClose(); }}>
      <header><h2 id="map-filters-title">공식 사건 필터</h2>
        <button type="button" aria-label="필터 닫기" onClick={onClose}><X size={20}/></button>
      </header>
      <div className="f-map-filters__body">
        <label>실종 지역
          <select value={currentRegion} onChange={event => setDraft({...draft, regions:event.target.value ? [event.target.value] : []})}>
            <option value="">전국</option>
            {currentRegion && !regions.slice(1).some(r => r.name === currentRegion) && <option>{currentRegion}</option>}
            {regions.slice(1).map(region => <option key={region.slug}>{region.name}</option>)}
          </select>
        </label>
        <label>실종 기간
          <select value={draft.timeRange} onChange={event => setDraft({...draft, timeRange:event.target.value as FilterState['timeRange']})}>
            <option value="all">전체 기간</option>
            {Object.entries(periods).filter(([,label]) => label).map(([key,label]) => <option key={key} value={key}>최근 {label}</option>)}
          </select>
        </label>
        <fieldset><legend>실종 유형</legend>
          <div>{allTypes.map(type => <label key={type}>
            <input type="checkbox" checked={draft.types.includes(type)} onChange={event => setDraft({...draft,
              types:event.target.checked ? [...draft.types,type] : draft.types.filter(t => t !== type)})}/>
            {labels[type]}
          </label>)}</div>
          {!draft.types.length && <p role="status">유형을 하나 이상 선택하세요.</p>}
        </fieldset>
      </div>
      <footer><button type="button" onClick={() => setDraft(unrestricted)}>전체 조건 선택</button>
        <button type="submit" disabled={!draft.types.length}>필터 적용</button>
      </footer>
    </form>
  </dialog>;
}
