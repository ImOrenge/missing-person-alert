import { caseThumbnail } from '../../utils/casePhoto';
import React, { useState } from 'react';
import { Check, ChevronRight, UserCircle, MapPin, CalendarDays, SearchX } from 'lucide-react';
import type { MissingPerson } from '../../types';
import type { ExploreViewMode } from './use-explore-state';
import CaseImpressionTracker from '../../components/analytics/CaseImpressionTracker';
import '../../styles/features/explore-results.css';

interface ExploreCaseListProps {
  persons: MissingPerson[];
  view: ExploreViewMode;
  selectedPersonId: string | null;
  onSelect: (personId: string) => void;
  query: string;
}

const dateFormatter = new Intl.DateTimeFormat('ko-KR', {dateStyle:'medium', timeZone:'Asia/Seoul'});
export const formatCaseDate = (value: string) => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? dateFormatter.format(new Date(parsed)) : '날짜 미상';
};

export function CasePhoto({ person }: { person: MissingPerson }) {
  const [failed, setFailed] = useState<string>();
  const source = person.photos?.[0] || person.photo;
  return <span className="f-result-photo" aria-hidden="true">
    {source && source !== failed
      ? <img {...caseThumbnail(source, '80px')} alt="" loading="lazy" draggable={false} onError={() => setFailed(source)} />
      : <UserCircle size={32} />}
  </span>;
}

export default function ExploreCaseList({ persons, view, selectedPersonId, onSelect, query }: ExploreCaseListProps) {
  const [limit, setLimit] = useState(500);
  const visiblePersons = persons.slice(0, limit);
  const selectedIndex = persons.findIndex(person => person.id === selectedPersonId);
  if (selectedIndex >= limit) visiblePersons.unshift(persons[selectedIndex]);
  const hasMore = visiblePersons.length < persons.length;

  return (
    <section className="f-case-results" aria-label="실종자 탐색 결과">
      <h2 className="f-case-results__title">
        <strong>공식 공개 수색정보</strong>
        {hasMore && <span>{persons.length.toLocaleString()}건 중 {visiblePersons.length.toLocaleString()}건 표시</span>}
      </h2>
      <div className="f-case-results__scroll">
        <div className={view === 'cards' ? 'f-case-results__cards' : 'f-case-results__rows'}>
          {visiblePersons.map(person => {
            const selected = selectedPersonId === person.id;
            return (
              <CaseImpressionTracker
                key={person.id}
                caseKey={person.id}
                caseCategory={person.type}
                address={person.location.address}
                surface="map"
                sourceAgency={person.source === 'api' ? 'police' : 'other_public'}
                enabled={person.status === 'active'}
              >
                {impressionRef => (
                  <button ref={impressionRef} type="button" onClick={() => onSelect(person.id)}
                    aria-pressed={selected} className="f-case-result">
                    <CasePhoto person={person} />
                    <span className="f-case-result__text">
                      <strong>{person.name}</strong>
                      <span><MapPin size={15} aria-hidden="true"/>{person.location.address || '지역 미상'}</span>
                      <span><CalendarDays size={15} aria-hidden="true"/>실종일 {formatCaseDate(person.missingDate)}</span>
                    </span>
                    {selected ? <Check size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
                  </button>
                )}
              </CaseImpressionTracker>
            );
          })}
        </div>
        {hasMore && <button type="button" className="min-h-[44px] w-full font-bold underline" onClick={() => setLimit(value => value + 500)}>더 보기</button>}
        {!persons.length && <p role="status" className="f-case-results__empty">
          <SearchX size={30} aria-hidden="true"/>
          {query.trim() ? '검색어와 일치하는 공식 사건이 없습니다. 이름이나 지역을 짧게 입력해 보세요.' : '조건에 맞는 정보가 없습니다.'}
        </p>}
      </div>
    </section>
  );
}
