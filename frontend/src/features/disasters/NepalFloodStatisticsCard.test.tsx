// @ts-nocheck -- CRA's production compiler does not load Jest globals for colocated tests.
import React from 'react';
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import NepalFloodStatisticsCard from './NepalFloodStatisticsCard';
import { fetchNepalFloodStatistics } from '../../services/disasterStatisticsService';

jest.mock('../../services/disasterStatisticsService', () => ({fetchNepalFloodStatistics: jest.fn()}));

const response = {
  success: true,
  visible: true,
  event: {
    id: 'nepal-rasuwa-flood-2026', title: '네팔 라수와·보테코시 홍수', countryCode: 'NP', hazard: 'flood', provisional: true, status: 'stale',
    lastOfficialUpdateAt: '2026-08-27T00:00:00.000Z', lastCheckedAt: '2026-08-28T00:00:00.000Z',
    sourceFeed: {title: 'Nepal Disaster Update Live', url: 'https://nepaldisasterupdatelive.nxtimaginelabs.com/feed.xml', role: 'discovery_only'},
    metrics: [
      {key: 'death', value: 489, measure: 'dead', asOf: null, verifiedAt: '2026-08-27T00:00:00.000Z', source: {agency: '네팔 경찰', title: '공식 공지', url: 'https://nepalpolice.gov.np/news/10264/'}},
      {key: 'missing', value: null, measure: 'missing', asOf: null, verifiedAt: null, source: null},
      {key: 'injured', value: 22, measure: 'injured', asOf: '2026-08-27T01:00:00.000Z', verifiedAt: '2026-08-27T02:00:00.000Z', source: {agency: '네팔 국가재난위험경감관리청', title: '상황 보고', url: 'https://ndrrma.gov.np/update'}},
      {key: 'assisted', value: 81, measure: 'evacuated', asOf: null, verifiedAt: '2026-08-27T00:00:00.000Z', source: {agency: '유엔 네팔', title: '상황 보고', url: 'https://nepal.un.org/en/example'}},
    ],
    combinedSummary: {
      title: '중·네팔 국경권 최신 공식 발표 종합', derived: true, method: 'non_overlapping_jurisdiction_sum_without_partial_subtotals',
      metrics: [
        {key: 'death', value: 492, measure: 'dead', completeness: 'all_published_jurisdictions', derived: true, components: [
          {jurisdiction: 'NP', value: 489, asOf: null, verifiedAt: '2026-08-27T00:00:00.000Z', source: {agency: '네팔 경찰', title: '공식 공지', url: 'https://nepalpolice.gov.np/news/10264/'}},
          {jurisdiction: 'CN-XZ', value: 3, asOf: '2026-08-27T03:15:00.000Z', verifiedAt: '2026-08-28T00:00:00.000Z', source: {agency: '중국 티베트 자치구 인민정부', title: '공식 발표', url: 'https://www.xizang.gov.cn/example.html'}},
        ]},
        {key: 'missing', value: 558, measure: 'missing', completeness: 'known_minimum', derived: true, components: [{jurisdiction: 'CN-XZ', value: 558, asOf: '2026-08-27T03:15:00.000Z', verifiedAt: '2026-08-28T00:00:00.000Z', source: {agency: '중국 티베트 자치구 인민정부', title: '공식 발표', url: 'https://www.xizang.gov.cn/example.html'}}]},
        {key: 'injured', value: null, measure: 'injured', completeness: 'unavailable', derived: true, components: []},
        {key: 'rescued', value: 2, measure: 'rescued', derived: false, jurisdiction: 'CN-XZ', asOf: '2026-08-27T03:15:00.000Z', verifiedAt: '2026-08-28T00:00:00.000Z', source: {agency: '중국 티베트 자치구 인민정부', title: '공식 발표', url: 'https://www.xizang.gov.cn/example.html'}},
        {key: 'evacuated', value: 499, measure: 'evacuated', derived: false, jurisdiction: 'CN-XZ', asOf: '2026-08-27T13:52:21.000Z', verifiedAt: '2026-08-28T00:00:00.000Z', source: {agency: '중국 신화통신', title: '공식 발표', url: 'https://www.news.cn/example.html'}},
      ],
    },
  },
};

describe('NepalFloodStatisticsCard', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    jest.clearAllMocks();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('renders values, pending metrics, stale state and safe official links', async () => {
    (fetchNepalFloodStatistics as jest.Mock).mockResolvedValue(response);
    await act(async () => { root.render(<NepalFloodStatisticsCard enabled />); await Promise.resolve(); });
    expect(container.textContent).toContain('492명');
    expect(container.textContent).toContain('네팔 489 + 티베트 측 3');
    expect(container.textContent).toContain('최소 558명');
    expect(container.textContent).toContain('공식 집계 확인 중');
    expect(container.textContent).toContain('구조 2명 · 대피 499명');
    expect(container.textContent).toContain('구조와 대피는 서로 더하지 않습니다');
    expect(container.textContent).toContain('업데이트 지연');
    const officialLink = container.querySelector('a[href="https://nepalpolice.gov.np/news/10264/"]');
    expect(officialLink?.getAttribute('target')).toBe('_blank');
    expect(officialLink?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(container.querySelectorAll('.f-nepal-flood-stats__metric')).toHaveLength(4);
  });

  it('does not fetch or render while the flag is disabled', async () => {
    await act(async () => { root.render(<NepalFloodStatisticsCard enabled={false} />); await Promise.resolve(); });
    expect(fetchNepalFloodStatistics).not.toHaveBeenCalled();
    expect(container.childElementCount).toBe(0);
  });

  it('keeps the home usable when the public API fails', async () => {
    (fetchNepalFloodStatistics as jest.Mock).mockRejectedValue(new Error('offline'));
    await act(async () => { root.render(<NepalFloodStatisticsCard enabled />); await Promise.resolve(); });
    expect(container.textContent).toContain('공식 통계 연결 상태 확인 중');
    expect(container.textContent).toContain('핵심 검색·지도 기능은 계속 이용');
  });

  it('hides an archived or otherwise invisible event', async () => {
    (fetchNepalFloodStatistics as jest.Mock).mockResolvedValue({success: true, visible: false, status: 'archived'});
    await act(async () => { root.render(<NepalFloodStatisticsCard enabled />); await Promise.resolve(); });
    expect(container.childElementCount).toBe(0);
  });
});
