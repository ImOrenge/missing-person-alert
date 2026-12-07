export type NepalFloodMetricKey = 'death' | 'missing' | 'injured' | 'assisted';
export type NepalFloodMetricMeasure = 'dead' | 'missing' | 'injured' | 'rescued' | 'evacuated';
export type NepalFloodStatus = 'active' | 'stale' | 'archived';

export interface NepalFloodOfficialSource {
  agency: string;
  title: string;
  url: string;
}

export interface NepalFloodPublicMetric {
  key: NepalFloodMetricKey;
  value: number | null;
  measure: NepalFloodMetricMeasure;
  asOf: string | null;
  verifiedAt: string | null;
  source: NepalFloodOfficialSource | null;
}

export interface NepalFloodCombinedMetric {
  key: 'death' | 'missing' | 'injured' | 'rescued' | 'evacuated';
  value: number | null;
  measure: NepalFloodMetricMeasure;
  completeness?: 'all_published_jurisdictions' | 'known_minimum' | 'unavailable';
  derived: boolean;
  jurisdiction?: string;
  asOf?: string | null;
  verifiedAt?: string | null;
  source?: NepalFloodOfficialSource | null;
  components?: Array<{jurisdiction: string; value: number; asOf: string | null; verifiedAt: string | null; source: NepalFloodOfficialSource | null}>;
}

export interface NepalFloodPublicEvent {
  id: 'nepal-rasuwa-flood-2026';
  title: string;
  countryCode: 'NP';
  hazard: 'flood';
  provisional: true;
  status: NepalFloodStatus;
  lastOfficialUpdateAt: string | null;
  lastCheckedAt: string | null;
  metrics: NepalFloodPublicMetric[];
  combinedSummary?: {
    title: string;
    derived: true;
    method: string;
    metrics: NepalFloodCombinedMetric[];
  } | null;
  jurisdictions?: Array<{
    code: string;
    label: string;
    provisional: true;
    status: NepalFloodStatus;
    lastOfficialUpdateAt: string | null;
    lastCheckedAt: string | null;
    metrics: Array<{
      key: NepalFloodMetricKey | 'rescued' | 'evacuated';
      value: number | null;
      measure: NepalFloodMetricMeasure;
      asOf: string | null;
      verifiedAt: string | null;
      source: NepalFloodOfficialSource | null;
    }>;
  }>;
  sourceFeed: {title: string; url: string; role: 'discovery_only'};
}

export type NepalFloodPublicResponse =
  | {success: true; visible: false; status?: NepalFloodStatus}
  | {success: true; visible: true; event: NepalFloodPublicEvent};
