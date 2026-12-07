import { publication, reviewDay } from './flyer';
const now = Date.parse('2026-12-31T15:05:00Z');
const item = {
  id: '1',
  name: '가상',
  region: '서울특별시',
  missingDate: '2022-03-10',
  age: null,
  detailUrl: '/api/v2/display/case/1?channel=flyer',
  photoUrl: null,
};
const data = { item, checkedAt: new Date(now).toISOString(), expiresAt: new Date(now + 120000).toISOString() };

test('uses the Korean issue date, seven-day review date and bounded server lease', () => {
  const result = publication('1', data, now - 1200, now);
  expect(result.day).toBe('2027-01-01');
  expect(reviewDay(result.day)).toBe('2027-01-08');
  expect(result.until).toBe(now + 118800);
});
test('expired, mismatched and untrusted export inputs are rejected', () => {
  expect(() => publication('1', data, now, now + 120000)).toThrow();
  expect(() => publication('2', data, now, now)).toThrow();
  for (const patch of [
    { detailUrl: 'https://example.invalid' },
    { photoUrl: 'https://example.invalid' },
    { detailUrl: '/api/v2/display/case/1?channel=widget' },
  ]) {
    expect(() => publication('1', { ...data, item: { ...item, ...patch } }, now, now)).toThrow();
  }
});
