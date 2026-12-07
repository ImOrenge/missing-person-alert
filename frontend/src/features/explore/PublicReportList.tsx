import React, {useState} from 'react';
import {ChevronDown, ChevronUp} from 'lucide-react';
import type { PublicMapReportDto } from '../../types/publicReport';
import PublicReportCard from '../reports/PublicReportCard';

interface Props { items: PublicMapReportDto[]; selectedId: string | null; onSelect: (id: string) => void; }

export default function PublicReportList({ items, selectedId, onSelect }: Props) {
  const [expanded, setExpanded] = useState(true);
  if (items.length === 0) return null;
  const title = '승인 공개 제보 ' + items.length.toLocaleString() + '건';
  return <section className="f-public-report-list" aria-labelledby="public-report-map-list-title">
    <h2 id="public-report-map-list-title">
      <button type="button" aria-expanded={expanded} aria-controls="public-report-map-items" onClick={() => setExpanded(value => !value)}>
        {title}
        {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
    </h2>
    <div id="public-report-map-items" hidden={!expanded}>
      {expanded && <div className="f-public-report-list__items">{items.map(item =>
        <PublicReportCard key={item.id} report={item} compact selected={selectedId === item.id} onOpenMap={onSelect} />
      )}</div>}
    </div>
  </section>;
}
