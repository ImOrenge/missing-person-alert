import { addressRegion } from '../../utils/addressRegion';
import type { MissingPerson, MissingPersonType } from '../../types';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MISSING_TYPE_ORDER: MissingPersonType[] = ['missing_child', 'runaway', 'disabled', 'dementia', 'facility', 'unknown'];
export const MISSING_TYPE_LABELS: Record<MissingPersonType, string> = {
  missing_child: '실종 아동', runaway: '가출인', disabled: '지적장애인',
  dementia: '치매환자', facility: '시설보호자', unknown: '신원불상',
};

export interface MissingRegionStat { region: string; count: number }
export interface MissingTypeOverview {
  type: MissingPersonType;
  label: string;
  count: number;
  recent7dCount: number;
  latestPersons: MissingPerson[];
  topRegions: MissingRegionStat[];
}

const positiveAge = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const getMissingPersonCurrentAge = (person: MissingPerson): number | null =>
  positiveAge(person.currentAge) ?? positiveAge(person.age);

export const getMissingPersonAgeLabel = (person: MissingPerson): string => {
  const currentAge = getMissingPersonCurrentAge(person);
  const ageAtMissing = positiveAge(person.ageAtMissing);

  if (person.type === 'missing_child') {
    if (ageAtMissing !== null && currentAge !== null) {
      return `실종 당시 ${ageAtMissing}세 · 현재 ${currentAge}세 추정`;
    }
    if (ageAtMissing !== null) return `실종 당시 ${ageAtMissing}세`;
    if (currentAge !== null) return `현재 공개 연령 ${currentAge}세`;
    return '공개 연령 정보 없음';
  }

  return currentAge === null ? '나이 미상' : `${currentAge}세`;
};

export const isCurrentlyMinorMissingChild = (person: MissingPerson): boolean => {
  const currentAge = getMissingPersonCurrentAge(person);
  return person.type === 'missing_child' && currentAge !== null && currentAge < 18;
};

export const getMissingPersonTimestamp = (person: MissingPerson): number => {
  const missing = Date.parse(person.missingDate);
  return Number.isFinite(missing) ? missing : person.updatedAt || 0;
};

export const getMissingPersonRegion = (person: MissingPerson): string => addressRegion(person.location?.address);

export const countRecentCases = (persons: MissingPerson[], days: number, now: number): number =>
  persons.filter(person => {
    const elapsed = now - Date.parse(person.missingDate);
    return person.status === 'active' && elapsed >= 0 && elapsed < days * DAY_MS;
  }).length;

export const buildMissingTypeOverviews = (persons: MissingPerson[], now = Date.now()): MissingTypeOverview[] => {
  const active = persons.filter((person) => person.status === 'active');
  return MISSING_TYPE_ORDER.flatMap((type) => {
    const typePersons = active.filter((person) => person.type === type).sort((a, b) => getMissingPersonTimestamp(b) - getMissingPersonTimestamp(a));
    if (typePersons.length === 0) return [];
    const regionCounts = new Map<string, number>();
    typePersons.forEach((person) => {
      const region = getMissingPersonRegion(person);
      regionCounts.set(region, (regionCounts.get(region) || 0) + 1);
    });
    const featuredPersons = type === 'missing_child'
      ? typePersons.filter(isCurrentlyMinorMissingChild)
      : typePersons;
    return [{
      type,
      label: MISSING_TYPE_LABELS[type],
      count: typePersons.length,
      recent7dCount: countRecentCases(typePersons, 7, now),
      latestPersons: featuredPersons.slice(0, 6),
      topRegions: Array.from(regionCounts.entries())
        .map(([region, count]) => ({region, count}))
        .sort((left, right) => right.count - left.count || left.region.localeCompare(right.region, 'ko-KR'))
        .slice(0, 3),
    }];
  });
};
