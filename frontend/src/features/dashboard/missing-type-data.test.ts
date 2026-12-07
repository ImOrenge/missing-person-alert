// @ts-nocheck -- CRA's production compiler does not load Jest globals for colocated tests.
import { buildMissingTypeOverviews, countRecentCases, getMissingPersonAgeLabel, getMissingPersonRegion } from './missing-type-data';

const person = (id: string, type: string, missingDate: string, address: string, status = 'active', ages = {age: 20}) => ({
  id, type, missingDate, status, name: id, gender: 'U', description: '', ...ages,
  location: {address, lat: 37.5, lng: 127},
}) as any;

describe('missing type data overview', () => {
  test('counts only known active missing dates inside the rolling window', () => {
    const now = Date.parse('2026-08-26');
    const cases = ['2026-08-26', '2026-08-19', '2026-08-27', 'unknown', '2026-07-27']
      .map(date => ({...person(date, 'dementia', date, '서울'), updatedAt: now}));
    cases.push(person('closed', 'dementia', '2026-08-25', '서울', 'found'));
    expect(countRecentCases(cases, 7, now)).toBe(1);
    expect(countRecentCases(cases, 30, now)).toBe(2);
  });
  test('keeps only active types with data in semantic order', () => {
    const result = buildMissingTypeOverviews([
      person('d1', 'dementia', '2026-08-25T00:00:00.000Z', '부산 해운대구'),
      person('c1', 'missing_child', '2026-08-20T00:00:00.000Z', '서울 중구', 'active', {age: 16}),
      person('closed', 'runaway', '2026-08-25T00:00:00.000Z', '서울 중구', 'found'),
    ], Date.parse('2026-08-26T00:00:00.000Z'));
    expect(result.map((item) => item.type)).toEqual(['missing_child', 'dementia']);
  });

  test('computes real recent-seven-day counts and top regions without fallback', () => {
    const result = buildMissingTypeOverviews([
      person('old', 'dementia', '2026-08-01T00:00:00.000Z', '서울 중구'),
      person('new', 'dementia', '2026-08-25T00:00:00.000Z', '서울 강남구'),
      person('busan', 'dementia', '2026-08-24T00:00:00.000Z', '부산 해운대구'),
    ], Date.parse('2026-08-26T00:00:00.000Z'))[0];
    expect(result.recent7dCount).toBe(2);
    expect(result.topRegions[0]).toEqual({region: '서울특별시', count: 2});
  });

  test('normalizes short region names', () => {
    expect(getMissingPersonRegion(person('one', 'dementia', '2026-08-25', '경기 수원시'))).toBe('경기도');
  });

  test('keeps long-term child cases in totals but features only people who are currently minors', () => {
    const result = buildMissingTypeOverviews([
      person('current-minor', 'missing_child', '2026-08-09', '부산 강서구', 'active', {age: 10}),
      person('adult-now', 'missing_child', '2010-12-19', '충남 공주시', 'active', {age: 25, currentAge: 25, ageAtMissing: 10}),
      person('another-adult', 'missing_child', '2007-01-07', '서울 마포구', 'active', {age: 35, currentAge: 35, ageAtMissing: 16}),
    ], Date.parse('2026-08-26T00:00:00.000Z'))[0];

    expect(result.count).toBe(3);
    expect(result.latestPersons.map((item) => item.id)).toEqual(['current-minor']);
  });

  test('labels long-term child cases with age at missing and current estimated age', () => {
    expect(getMissingPersonAgeLabel(person(
      'adult-now', 'missing_child', '2010-12-19', '충남 공주시', 'active',
      {age: 25, currentAge: 25, ageAtMissing: 10},
    ))).toBe('실종 당시 10세 · 현재 25세 추정');
  });
});
