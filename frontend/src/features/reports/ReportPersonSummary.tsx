import React from 'react';
import type { ReportPersonInfo } from '../../types/publicReport';

export const reportPersonMeta = (person?: ReportPersonInfo | null) => [
  person?.age !== undefined ? `${person.age}세` : '나이 미입력',
  person?.gender === 'male' ? '남성' : person?.gender === 'female' ? '여성' : '성별 미상',
].join(' · ');

export default function ReportPersonSummary({ person }: { person?: ReportPersonInfo | null }) {
  if (!person || Object.keys(person).length === 0) return null;
  return <section className="rounded-sm border border-slate-200 bg-white p-3 text-sm" aria-label="제보된 실종자 정보">
    <h3 className="font-bold text-slate-900">실종자 정보 · 사용자 입력</h3>
    <p className="mt-2">{person.name || '이름 미입력'} · {reportPersonMeta(person)}</p>
    {person.missingDate && <p className="mt-1">실종일: {person.missingDate}</p>}
    {person.clothing && <p className="mt-1 whitespace-pre-wrap">옷차림: {person.clothing}</p>}
    {person.characteristics && <p className="mt-1 whitespace-pre-wrap">신체 특징: {person.characteristics}</p>}
  </section>;
}
