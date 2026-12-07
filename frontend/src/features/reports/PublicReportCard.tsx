import React, { useState } from 'react';
import { ArrowRight, UserCircle } from 'lucide-react';
import type { PublicMapReportDto } from '../../types/publicReport';
import { reportPersonMeta } from './ReportPersonSummary';
import '../../styles/components/public-report-card.css';

const STATUS_LABELS = { approved: '운영 검토 완료', forwarded: '관계기관 전달', confirmed: '관계기관 확인' };
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '시각 미상' : date.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
};

interface Props {
  report: PublicMapReportDto;
  compact?: boolean;
  collapsible?: boolean;
  selected?: boolean;
  onOpenMap?: (id: string) => void;
}

export default function PublicReportCard({ report, compact = false, collapsible = false, selected, onOpenMap }: Props) {
  const person = report.publicPerson;
  const photo = report.media?.find((media) => media.mediaType === 'image')?.url;
  const [failedPhoto, setFailedPhoto] = useState<string | undefined>();
  const name = person?.name || '이름 미입력';
  const personFacts = <>
    <div><dt>실종일</dt><dd>{person?.missingDate || '미입력'}</dd></div>
    <div><dt>옷차림</dt><dd>{person?.clothing || '미입력'}</dd></div>
    {person?.characteristics && <div><dt>신체 특징</dt><dd>{person.characteristics}</dd></div>}
  </>;
  const description = <div className="c-public-report-card__description"><strong>제보 내용</strong><p>{report.publicDescription}</p></div>;
  const note = <p className="c-public-report-card__note">지도 좌표는 약 {report.publicRadiusM.toLocaleString()}m 안전 반경으로 비식별화</p>;
  return <article className="c-public-report-card" data-compact={compact} data-collapsible={collapsible || undefined} data-selected={selected || undefined}>
    <div className="c-public-report-card__identity">
      <div className="c-public-report-card__photo">
        {photo && failedPhoto !== photo
          ? <img src={photo} alt={`${name} 관련 공개 승인 제보 사진`} loading="lazy" onError={() => setFailedPhoto(photo)} />
          : <><UserCircle size={40} aria-hidden="true" /><span>사진 없음</span></>}
      </div>
      <div className="c-public-report-card__heading">
        <span className="c-public-report-card__badge">사용자 제보</span>
        <h3>{name}</h3>
        <p>{reportPersonMeta(person)}</p>
        <span className="c-public-report-card__status">{STATUS_LABELS[report.publicStatus]}</span>
      </div>
    </div>
    <dl className="c-public-report-card__facts">
      <div><dt>제보 장소</dt><dd>{report.publicLocationText}</dd></div>
      <div><dt>목격·발생</dt><dd><time dateTime={report.occurredAt}>{formatDate(report.occurredAt)}</time></dd></div>
      {compact && !collapsible && personFacts}
    </dl>
    {collapsible ? <details>
      <summary>제보 내용과 인상착의</summary>
      {description}
      <dl className="c-public-report-card__facts">{personFacts}</dl>
      {note}
    </details> : <>
      {description}
      {!compact && <details className="f-report-person-details"><summary>실종일과 인상착의</summary><dl className="c-public-report-card__facts">{personFacts}</dl></details>}
      {note}
    </>}
    <div className="c-public-report-card__actions">
      {onOpenMap && <button type="button" onClick={() => onOpenMap(report.id)} aria-pressed={selected} aria-label={`${name} 제보 지도에서 보기`}>지도에서 보기 <ArrowRight size={14} aria-hidden="true" /></button>}
      {report.caseId && <a href={report.href}>공식 사건 보기 <ArrowRight size={14} aria-hidden="true" /></a>}
    </div>
  </article>;
}
