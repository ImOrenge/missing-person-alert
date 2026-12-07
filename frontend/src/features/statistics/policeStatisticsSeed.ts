import type {PoliceStatisticsYear} from './types';
import seed from './policeStatisticsSeedData.json';

export const POLICE_STATISTICS_SOURCE_URL = seed.source.officialPageUrl;
export const POLICE_STATISTICS_SOURCE_HASH = seed.source.sourceHash;
export const POLICE_STATISTICS_SEED: PoliceStatisticsYear[] = seed.years.map(item => ({
  ...item,
  derived: {...item.derived, yearOverYearPercent: Object.fromEntries(Object.entries(item.derived.yearOverYearPercent).map(([key, value]) => [key, value ?? null]))},
  source: seed.source,
  published: true,
  schemaVersion: 1,
}));
