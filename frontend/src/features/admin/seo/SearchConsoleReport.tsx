import React, { useState } from 'react';
import type { Dashboard, Metrics, Report } from '../../../types/searchConsole';
import { regions } from '../../display/regions';

const labels = {clicks: '클릭', impressions: '노출', ctr: '클릭률', position: '평균 순위'};
type Metric = keyof typeof labels;
const metrics = Object.keys(labels) as Metric[];
const number = (n: number) => n.toLocaleString('ko-KR', {maximumFractionDigits: 2});
const value = (row: Metrics, metric: Metric) => {
  if (metric === 'ctr' && !row.impressions) return null;
  return row[metric];
};
function format(row: Metrics, metric: Metric) {
  const n = value(row, metric);
  if (n === null) return '—';
  return metric === 'ctr' ? number(100 * n) + '%' : number(n);
}

function Delta({current, previous, metric}: {current: Metrics; previous: Metrics; metric: Metric}) {
  const a = value(current, metric);
  const b = value(previous, metric);
  if (a === null || b === null) return <small>비교 불가</small>;
  const d = Number(((a - b) * (metric === 'ctr' ? 100 : 1)).toFixed(2));
  const better = metric === 'position' ? d < 0 : d > 0;
  return <small className={!d ? '' : better ? 'text-emerald-800' : 'text-red-800'}>
    {!d ? '변동 없음' : metric === 'position' ? number(Math.abs(d)) + (better ? '위 상승' : '위 하락')
      : (d > 0 ? '+' : '') + number(d) + (metric === 'ctr' ? '%p' : '')}
  </small>;
}

function Trend({report}: {report: Report}) {
  const [metric, setMetric] = useState<Metric>('clicks');
  const days = report.daily;
  const max = Math.max(0, ...days.map(day => value(day, metric) ?? 0));
  return <>
    <p className="mb-3">미국 태평양 시간 기준 확정 자료입니다. 자료가 없는 날짜는 클릭과 노출을 0으로 계산하며 순위와 클릭률은 —로 표시합니다. 지표를 선택하면 일별 추이를 볼 수 있습니다.</p>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {metrics.map(key => <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
        className={'rounded border p-3 text-left ' + (key === metric ? 'border-blue-800 bg-blue-50' : 'border-slate-300 bg-white')}>
        <span className="font-bold">{labels[key]}</span>
        <strong className="my-1 block text-xl">{format(report.current.totals,key)}</strong>
        <span>이전 {format(report.previous.totals,key)}</span>
        <Delta current={report.current.totals} previous={report.previous.totals} metric={key} />
      </button>)}
    </div>
    {days.length > 0 && <figure className="mt-4">
      <figcaption className="flex flex-wrap justify-between gap-1"><strong>일별 {labels[metric]}</strong>
        <span>{metric === 'position' ? '순위는 숫자가 작을수록 높습니다' : '기간 내 최댓값 ' + number(metric === 'ctr' ? max * 100 : max) + (metric === 'ctr' ? '%' : '')}</span>
      </figcaption>
      <div className="mt-2 flex h-24 items-end gap-px border-b border-slate-400 bg-slate-50" aria-hidden="true">
        {days.map(day => <span key={day.date} className="flex-1 bg-blue-700" style={{height: ((value(day,metric) || 0) / (max || 1) * 100) + '%'}}
          title={day.date + ' · ' + format(day,metric)} />)}
      </div>
      <div className="flex justify-between"><span>{days[0].date}</span><span>{days[days.length-1].date}</span></div>
      <details><summary className="cursor-pointer py-3 font-bold">일별 수치 보기</summary>
        <Rows rows={days.slice().reverse().map(day => ({name:day.date, current:day}))} />
      </details>
    </figure>}
  </>;
}

type Row = {name: string; current?: Metrics; previous?: Metrics; note?: string; link?: boolean};
function Rows({rows}: {rows: Row[]}) {
  const [limit, setLimit] = useState(10);
  if (!rows.length) return <p className="my-3 bg-slate-50 p-3">이 조건에 표시할 항목이 없습니다.</p>;
  return <>
    <ul className="divide-y divide-slate-200">
      {rows.slice(0, limit).map(row => <li key={row.name} className="gsc-row">
        <div className="min-w-0">
          {row.link && /^\/(?!\/)[^\\?#]*$/.test(row.name)
            ? <a className="break-all font-bold text-blue-900 underline" href={row.name} target="_blank" rel="noreferrer">{row.name}</a>
            : <strong>{row.name}</strong>}
          {row.note && <p className="text-slate-600">{row.note}</p>}
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {metrics.map(metric => <div key={metric}>
            <dt className="text-slate-600">{labels[metric]}</dt>
            <dd className="font-bold">{row.current ? format(row.current, metric) : '—'}
              {row.previous && row.current && <Delta current={row.current} previous={row.previous} metric={metric} />}</dd>
          </div>)}
        </dl>
      </li>)}
    </ul>
    {limit < rows.length && <button type="button" className="min-h-11 rounded border px-4" onClick={() => setLimit(n => n + 10)}>더 보기 ({limit}/{rows.length})</button>}
  </>;
}

const tabs = {pages:'페이지별 증감', opportunities:'클릭률 개선 후보', queries:'주요 검색어', overlaps:'검색어 중복', regions:'지역별 성과'};
type Tab = keyof typeof tabs;
function regionRows(report: Report, actions: Dashboard['regionalActions']): Row[] {
  const slugs = Array.from(new Set([...report.regions.map(r => r.slug), ...(actions || []).map(r => r.slug)]));
  return slugs.map(slug => {
    const item = report.regions.find(r => r.slug === slug);
    const local = actions?.find(r => r.slug === slug);
    return {name: regions.find(r => r.slug === slug)?.name || slug, current:item?.current, previous:item?.previous,
      note: actions ? '지역 조회 ' + number(local?.entries ?? 0) + '건 · 알림 설정 ' + number(local?.subscriptions ?? 0) + '건' : undefined};
  });
}

export default function SearchConsoleReport({report, actions}: {report: Report; actions: Dashboard['regionalActions']}) {
  const [tab, setTab] = useState<Tab>('pages');
  return <div className="mt-4">
    <p className="font-bold">{report.current.start} ~ {report.current.end}</p>
    <p className="mb-1 text-slate-600">비교 기간 {report.previous.start} ~ {report.previous.end}</p>
    <Trend report={report}/>
    <div role="group" aria-label="Google 검색 분석 항목" className="my-3 flex flex-wrap gap-2">
      {(Object.keys(tabs) as Tab[]).map(key => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
        className={'min-h-11 rounded border px-3 font-bold ' + (key === tab ? 'border-blue-900 bg-blue-900 text-white' : 'border-slate-300 bg-white')}>{tabs[key]}</button>)}
    </div>
    <div key={tab}>
      {(tab === 'pages' || tab === 'opportunities') && <>
        <p>{tab === 'pages' ? '공개 안내 페이지와 시·도별 페이지의 직전 기간 대비 증감입니다.' : '노출 100회 이상, 클릭률 3% 미만인 페이지를 노출순으로 최대 20개 표시합니다. 제목과 설명이 검색 의도에 맞는지 확인하세요.'}</p>
        <Rows rows={report[tab].map(row => ({...row, name:row.path, link:true}))}/>
      </>}
      {tab === 'queries' && <><p>승인된 일반 검색어 중 상위 30개까지 표시합니다.</p>
        <Rows rows={report.queries.map(row => ({name:row.query,current:row}))}/></>}
      {tab === 'overlaps' && <>
        <p>같은 검색어로 여러 페이지가 노출된 사례입니다. 각 페이지의 목적을 비교한 뒤 제목이나 내부 링크를 조정하세요. 검색어별 최대 5개 주소를 표시합니다.</p>
        {!report.overlaps.length && <p className="my-3 bg-slate-50 p-3">표시할 중복 검색어가 없습니다.</p>}
        {report.overlaps.map(row => <section key={row.query} className="mt-4">
          <h4 className="bg-slate-100 px-3 py-2 font-bold">{row.query}</h4>
          <Rows rows={row.pages.map(page => ({name:page.path,current:page,link:true}))}/>
        </section>)}
      </>}
      {tab === 'regions' && <>
        <p>Google 수치는 시·군·구를 포함한 지역 페이지의 검색 성과입니다. 지역 조회와 알림 설정은 같은 달력 날짜의 한국 시간 기준 사이트 집계입니다. 검색 클릭과 직접 연결되지 않습니다.</p>
        <p>알림 설정은 집계 도입 후 새로 켠 횟수이며 다시 켠 경우도 포함합니다.</p>
        {!actions && <p role="status">사이트의 지역별 집계를 불러오지 못했습니다.</p>}
        <Rows rows={regionRows(report,actions)} />
      </>}
    </div>
    <p className="mt-3 text-slate-600">개별 사건 주소와 민감한 검색어는 상세 목록에서 제외합니다. Google의 익명 처리와 집계 기준에 따라 목록의 합계는 전체와 다를 수 있습니다.</p>
    {report.truncated && <p className="mt-1 text-amber-900">수집 또는 표시 한도에 도달해 일부 항목만 표시합니다.</p>}
  </div>;
}
