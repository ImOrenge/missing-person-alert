import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock3, ExternalLink, ShieldCheck, Waves } from 'lucide-react';
import { fetchNepalFloodStatistics } from '../../services/disasterStatisticsService';
import type { NepalFloodCombinedMetric, NepalFloodMetricKey, NepalFloodOfficialSource, NepalFloodPublicMetric, NepalFloodPublicResponse } from './types';

interface NepalFloodStatisticsCardProps { enabled: boolean; }

type CardState =
  | {kind: 'loading'}
  | {kind: 'ready'; response: NepalFloodPublicResponse}
  | {kind: 'error'};

const ORDER: NepalFloodMetricKey[] = ['death', 'missing', 'injured', 'assisted'];
const LABELS: Record<Exclude<NepalFloodMetricKey, 'assisted'>, string> = {death: '사망', missing: '실종', injured: '부상'};

interface DisplayMetric {
  key: string;
  label: string;
  valueText: string;
  pending: boolean;
  paired?: boolean;
  detail?: string;
  timestamp: string | null;
  sources: NepalFloodOfficialSource[];
}

const formatTimestamp = (value: string | null): string => {
  if (!value) return '공식 기준시각 확인 중';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '공식 기준시각 확인 중';
  return `${new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false}).format(date)} KST`;
};

const metricLabel = (metric: NepalFloodPublicMetric): string => metric.key === 'assisted'
  ? metric.measure === 'evacuated' ? '대피' : '구조'
  : LABELS[metric.key];

const latestTimestamp = (values: Array<string | null | undefined>): string | null => {
  const valid = values.filter((value): value is string => Boolean(value) && !Number.isNaN(new Date(value as string).getTime()));
  if (!valid.length) return null;
  return valid.sort((left, right) => new Date(right).getTime() - new Date(left).getTime())[0];
};

const uniqueSources = (values: Array<NepalFloodOfficialSource | null | undefined>): NepalFloodOfficialSource[] => {
  const seen = new Set<string>();
  return values.filter((source): source is NepalFloodOfficialSource => {
    if (!source?.url || seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });
};

const jurisdictionLabel = (code: string): string => code === 'NP' ? '네팔' : code === 'CN-XZ' ? '티베트 측' : code;

const combinedDisplayMetrics = (metrics: NepalFloodCombinedMetric[]): DisplayMetric[] => {
  const byKey = new Map(metrics.map((metric) => [metric.key, metric]));
  const aggregate = (key: 'death' | 'missing' | 'injured', label: string): DisplayMetric => {
    const metric = byKey.get(key);
    const components = metric?.components || [];
    const knownMinimum = metric?.completeness === 'known_minimum';
    return {
      key,
      label,
      valueText: metric?.value === null || metric?.value === undefined ? '공식 집계 확인 중' : `${knownMinimum ? '최소 ' : ''}${metric.value.toLocaleString('ko-KR')}명`,
      pending: metric?.value === null || metric?.value === undefined,
      detail: components.length > 1
        ? components.map((component) => `${jurisdictionLabel(component.jurisdiction)} ${component.value.toLocaleString('ko-KR')}`).join(' + ')
        : knownMinimum ? '다른 관할 공식 총계 확인 중' : undefined,
      timestamp: latestTimestamp(components.map((component) => component.asOf || component.verifiedAt)),
      sources: uniqueSources(components.map((component) => component.source)),
    };
  };
  const rescued = byKey.get('rescued');
  const evacuated = byKey.get('evacuated');
  const assistanceParts = [
    rescued?.value === null || rescued?.value === undefined ? null : `구조 ${rescued.value.toLocaleString('ko-KR')}명`,
    evacuated?.value === null || evacuated?.value === undefined ? null : `대피 ${evacuated.value.toLocaleString('ko-KR')}명`,
  ].filter((value): value is string => Boolean(value));
  return [
    aggregate('death', '사망'),
    aggregate('missing', '실종'),
    aggregate('injured', '부상'),
    {
      key: 'assistance',
      label: '구조·대피',
      valueText: assistanceParts.length ? assistanceParts.join(' · ') : '공식 집계 확인 중',
      pending: assistanceParts.length === 0,
      paired: assistanceParts.length > 1,
      detail: assistanceParts.length === 1 ? '다른 지원 지표 확인 중' : '서로 합산하지 않은 별도 공식 수치',
      timestamp: latestTimestamp([rescued?.asOf || rescued?.verifiedAt, evacuated?.asOf || evacuated?.verifiedAt]),
      sources: uniqueSources([rescued?.source, evacuated?.source]),
    },
  ];
};

const legacyDisplayMetrics = (metrics: NepalFloodPublicMetric[]): DisplayMetric[] => metrics.map((metric) => ({
  key: metric.key,
  label: metricLabel(metric),
  valueText: metric.value === null ? '공식 집계 확인 중' : `${metric.value.toLocaleString('ko-KR')}명`,
  pending: metric.value === null,
  timestamp: metric.asOf || metric.verifiedAt,
  sources: uniqueSources([metric.source]),
}));

export default function NepalFloodStatisticsCard({enabled}: NepalFloodStatisticsCardProps) {
  const [state, setState] = useState<CardState>({kind: 'loading'});

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    setState({kind: 'loading'});
    fetchNepalFloodStatistics(controller.signal)
      .then((response) => !controller.signal.aborted && setState({kind: 'ready', response}))
      .catch(() => !controller.signal.aborted && setState({kind: 'error'}));
    return () => controller.abort();
  }, [enabled]);

  const metrics = useMemo(() => {
    if (state.kind !== 'ready' || !state.response.visible) return [];
    const byKey = new Map(state.response.event.metrics.map((metric) => [metric.key, metric]));
    const legacyMetrics = ORDER.map((key) => byKey.get(key) || ({key, value: null, measure: key, asOf: null, verifiedAt: null, source: null} as NepalFloodPublicMetric));
    return state.response.event.combinedSummary
      ? combinedDisplayMetrics(state.response.event.combinedSummary.metrics)
      : legacyDisplayMetrics(legacyMetrics);
  }, [state]);

  if (!enabled || (state.kind === 'ready' && !state.response.visible)) return null;
  const event = state.kind === 'ready' && state.response.visible ? state.response.event : null;
  const isStale = event?.status === 'stale';
  const isCombined = Boolean(event?.combinedSummary);

  return (
    <section className={`f-nepal-flood-stats${isStale ? ' f-nepal-flood-stats--stale' : ''}`} aria-labelledby="nepal-flood-statistics-title" data-nepal-flood-statistics-state={state.kind === 'error' ? 'error' : event?.status || 'loading'}>
      <header className="f-nepal-flood-stats__header">
        <div className="f-nepal-flood-stats__heading"><span className="f-nepal-flood-stats__icon" aria-hidden="true"><Waves size={21} /></span><div><p className="f-nepal-flood-stats__eyebrow">해외 재난 · 최신 공식 발표 종합</p><h2 id="nepal-flood-statistics-title">{event?.combinedSummary?.title || '네팔 라수와·보테코시 홍수'}</h2></div></div>
        {isStale && <span className="f-nepal-flood-stats__status"><AlertTriangle size={15} /> 업데이트 지연</span>}
      </header>

      {state.kind === 'error' ? (
        <div className="f-nepal-flood-stats__connection" role="status"><Clock3 size={19} aria-hidden="true" /><div><strong>공식 통계 연결 상태 확인 중</strong><p>핵심 검색·지도 기능은 계속 이용할 수 있습니다.</p></div></div>
      ) : (
        <div className="f-nepal-flood-stats__metrics" aria-busy={state.kind === 'loading'}>
          {(state.kind === 'loading' ? ORDER : metrics).map((item) => {
            const metric = typeof item === 'string' ? null : item;
            const key = typeof item === 'string' ? item : item.key;
            return <article className="f-nepal-flood-stats__metric" key={key}>
              <p className="f-nepal-flood-stats__metric-label">{metric ? metric.label : key === 'assisted' ? '구조·대피' : LABELS[key as keyof typeof LABELS]}</p>
              {metric ? <><strong className={`${metric.pending ? 'f-nepal-flood-stats__pending' : ''}${metric.paired ? ' f-nepal-flood-stats__paired' : ''}`.trim()}>{metric.valueText}</strong>{metric.detail && <span className="f-nepal-flood-stats__metric-detail">{metric.detail}</span>}<span className="f-nepal-flood-stats__time">{formatTimestamp(metric.timestamp)}</span>{metric.sources.length ? <span className="f-nepal-flood-stats__source-list">{metric.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="f-nepal-flood-stats__source" aria-label={`${metric.label} ${source.agency} 공식 원문: ${source.title}`}>{source.agency}<ExternalLink size={13} aria-hidden="true" /></a>)}</span> : <span className="f-nepal-flood-stats__source-muted">공식 원문 확인 중</span>}</> : <><span className="f-nepal-flood-stats__skeleton" /><span className="f-nepal-flood-stats__skeleton f-nepal-flood-stats__skeleton--short" /></>}
            </article>;
          })}
        </div>
      )}

      <footer className="f-nepal-flood-stats__notes"><p><ShieldCheck size={15} aria-hidden="true" /> {isCombined ? '사망은 관할이 겹치지 않는 네팔·티베트 측 최신 공식 발표를 합산한 파생값입니다.' : 'RSS는 업데이트 감지에만 사용하며 수치는 허용된 공식 원문에서 확인합니다.'}</p><p>{isCombined ? '실종은 미발표 관할이 있으면 확인된 최소값이며, 구조와 대피는 서로 더하지 않습니다.' : '국적·지역·기관별 부분 집계를 합산하지 않으며, 수색 과정에서 수치가 변경될 수 있습니다.'}</p>{isCombined && <p>네팔 RSS는 탐지에만 쓰고, 중국·티베트 자료는 공식 원문을 직접 확인합니다.</p>}{event?.lastCheckedAt && <p className="f-nepal-flood-stats__checked">마지막 확인 {formatTimestamp(event.lastCheckedAt)}</p>}</footer>
    </section>
  );
}
