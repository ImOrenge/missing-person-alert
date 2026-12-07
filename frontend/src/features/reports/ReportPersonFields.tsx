import React from 'react';
import type { ReportPersonInfo } from '../../types/publicReport';

interface Props { value: ReportPersonInfo; onChange: (value: ReportPersonInfo) => void; }
const inputClass = 'mt-1 h-11 w-full rounded-sm border border-slate-200 bg-white px-3 font-normal';

export default function ReportPersonFields({ value, onChange }: Props) {
  const update = (key: keyof ReportPersonInfo, next: string | number) => {
    const updated = { ...value, [key]: next };
    if (next === '') delete updated[key];
    onChange(updated);
  };
  return <fieldset className="mt-6 rounded-none border border-slate-200 p-4">
    <legend className="px-1 text-sm font-bold text-slate-800">실종자 정보 <span className="font-normal text-slate-500">선택</span></legend>
    <p className="mb-4 text-sm leading-6 text-slate-500">알고 있는 정보만 작성해주세요. 공개 승인 후 사용자 제보 배지와 함께 표시됩니다. 모르는 항목은 비워둘 수 있습니다.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-bold text-slate-700">실종자 이름<input value={value.name || ''} maxLength={80} onChange={(event) => update('name', event.target.value)} className={inputClass} /></label>
      <label className="text-sm font-bold text-slate-700">나이<input type="number" min={0} max={120} step={1} value={value.age ?? ''} onChange={(event) => update('age', event.target.value === '' ? '' : Number(event.target.value))} className={inputClass} /></label>
      <label className="text-sm font-bold text-slate-700">성별<select value={value.gender || ''} onChange={(event) => update('gender', event.target.value)} className={inputClass}><option value="">미상</option><option value="male">남성</option><option value="female">여성</option></select></label>
      <label className="text-sm font-bold text-slate-700">실종일<input type="date" value={value.missingDate || ''} onChange={(event) => update('missingDate', event.target.value)} className={inputClass} /></label>
      <label className="text-sm font-bold text-slate-700 sm:col-span-2">옷차림<input value={value.clothing || ''} maxLength={300} onChange={(event) => update('clothing', event.target.value)} placeholder="상의·하의 색상, 신발 등" className={inputClass} /></label>
      <label className="text-sm font-bold text-slate-700 sm:col-span-2">신체 특징<input value={value.characteristics || ''} maxLength={500} onChange={(event) => update('characteristics', event.target.value)} placeholder="키, 체형, 머리 모양 등" className={inputClass} /></label>
    </div>
  </fieldset>;
}
