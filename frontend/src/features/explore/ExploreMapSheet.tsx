import {CaseShareButton} from '../../components/ShareModal';
import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown, List, ArrowRight } from 'lucide-react';
import type { MissingPerson } from '../../types';
import {CasePhoto, formatCaseDate} from './ExploreCaseList';

interface Props {
  persons: MissingPerson[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReturn: () => void;
  returnLabel: string;
  detailRef: React.Ref<HTMLDivElement>;
  onClear: () => void;
}

// Gestures belong to the sheet only. The map keeps its own pan and zoom handlers.
export default function ExploreMapSheet({persons, selectedId, onSelect, onReturn, returnLabel, detailRef, onClear}: Props) {
  const [level, setLevel] = useState(1);
  const start = useRef<{id:number; x:number; y:number} | null>(null);
  const dragged = useRef(false);
  const index = persons.findIndex(person => person.id === selectedId);
  const selected = persons[index];
  const step = (delta: number) => {
    const next = persons[index + delta];
    if (next) onSelect(next.id);
  };
  const resize = (delta: number) => setLevel(current => Math.max(0, Math.min(2, current + delta)));

  if (!selected) return (
    <section className="f-explore-sheet" aria-label="지도 사건 정보" data-level="0">
      <div className="f-explore-sheet__actions">
        <button type="button" onClick={onReturn}><List size={17} aria-hidden="true"/>{returnLabel}</button>
        {persons.length > 0 && <button type="button" className="f-sheet-primary" onClick={() => step(1)}>첫 사건 보기<ArrowRight size={17} aria-hidden="true"/></button>}
      </div>
    </section>
  );

  return <section className="f-explore-sheet" aria-label="지도 사건 정보" data-level={level}>
    <div className="f-explore-sheet__handle"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        dragged.current = false;
        start.current = {id:event.pointerId, x:event.clientX, y:event.clientY};
        (event.target as HTMLElement).setPointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {start.current = null;}}
      onPointerUp={event => {
        const origin = start.current;
        if (!origin || origin.id !== event.pointerId) return;
        start.current = null;
        const dx = event.clientX - origin.x;
        const dy = event.clientY - origin.y;
        dragged.current = Math.max(Math.abs(dx), Math.abs(dy)) > 12;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) step(dx < 0 ? 1 : -1);
        else if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx) * 1.2) resize(dy < 0 ? 1 : -1);
      }}>
      <button type="button" aria-controls="explore-sheet-body explore-sheet-detail" aria-expanded={level === 2} aria-describedby="explore-sheet-help"
        onClick={event => {if (!event.detail || !dragged.current) setLevel(level === 2 ? 0 : level + 1);}}
        onKeyDown={event => {
          if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
          event.preventDefault();
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') resize(event.key === 'ArrowUp' ? 1 : -1);
          else step(event.key === 'ArrowLeft' ? -1 : 1);
        }}>
        {level === 2 ? <ChevronDown size={16} aria-hidden="true"/> : <ChevronUp size={16} aria-hidden="true"/>}
        {level === 0 ? '요약 열기' : level === 1 ? '상세 열기' : '접기'}
      </button>
      <span className="sr-only" id="explore-sheet-help">위아래로 밀거나 위아래 방향키로 높이를 바꾸세요. 좌우로 밀거나 좌우 방향키로 사건을 바꿀 수 있습니다.</span>
      <div className="f-sheet-identity" aria-live="polite" aria-atomic="true">
        {level > 0 && <CasePhoto person={selected} />}
        <div>
          <strong>{selected.name}</strong>
          <span className="f-sheet-position">{index + 1} / {persons.length.toLocaleString('ko-KR')}</span>
          {level > 0 && <><p>{selected.location.address || '지역 미상'}</p><p>실종일 {formatCaseDate(selected.missingDate)}</p></>}
        </div>

      </div>
    </div>
    <div className="f-explore-sheet__actions">
      <button type="button" disabled={index <= 0} onClick={() => step(-1)}><ChevronLeft size={16} aria-hidden="true"/>이전</button>
      <button type="button" onClick={onReturn}><List size={17} aria-hidden="true"/>{returnLabel}</button>
      <button type="button" disabled={index >= persons.length - 1} onClick={() => step(1)}>다음<ChevronRight size={16} aria-hidden="true"/></button>
    </div>
    <div id="explore-sheet-body" hidden={level !== 2}>
      {level === 2 && <div className="f-explore-sheet__details">
        <a href={'/reports/new?personId=' + encodeURIComponent(selected.id)}>이 사건 제보하기</a>
        <CaseShareButton key={selected.id} person={selected} />
        <button type="button" className="min-h-[44px] underline" onClick={onClear}>사건 선택 해제</button>
      </div>}
    </div>
    <div id="explore-sheet-detail" hidden={level !== 2}>
      {level === 2 && <>
        <p className="f-sheet-clothing">{selected.clothes || '공개된 옷차림 정보가 없습니다.'}</p>
        <div ref={detailRef} />
      </>}
    </div>
  </section>;
}
