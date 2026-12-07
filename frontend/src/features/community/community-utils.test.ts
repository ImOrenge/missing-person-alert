// @ts-nocheck -- CRA's production compiler does not load Jest globals for colocated tests.
import { buildSummaryMap, communityPostTitle, isDiscussionPost, formatCommunityRelativeTime, searchEligibleCases, summarizeCaseSignals } from './community-utils';

describe('community utilities', () => {
  test('maps bounded case summaries without inventing activity', () => {
    const summaries = [{
      caseId: 'case-1', freeCount: 1, infoCount: 4, questionCount: 2, supportCount: 3, verifiedSightingCount: 1,
      latestActivityAt: '2026-08-25T12:00:00.000Z', capped: false,
    }];
    const signals = summarizeCaseSignals(buildSummaryMap(summaries).get('case-1'));
    expect(signals).toEqual({free: 1, info: 4, question: 2, support: 3, verified: 1, capped: false});
    expect(summarizeCaseSignals(undefined)).toEqual({free: 0, info: 0, question: 0, support: 0, verified: 0, capped: false});
  });

  test('uses titles and readable fallbacks for older posts and sightings', () => {
    expect(isDiscussionPost({kind: 'free'})).toBe(true);
    expect(isDiscussionPost({kind: 'info'})).toBe(true);
    expect(isDiscussionPost({kind: 'verified_sighting'})).toBe(false);
    expect(communityPostTitle({kind: 'free', title: '  제목  ', content: '본문'})).toBe('제목');
    expect(communityPostTitle({kind: 'support', content: '첫 줄\n둘째 줄'})).toBe('첫 줄');
    expect(communityPostTitle({kind: 'info', title: ' ', content: '가'.repeat(100)})).toBe('가'.repeat(79) + '…');
    expect(communityPostTitle({kind: 'verified_sighting', publicDescription: '검토된 내용'})).toBe('검토된 내용');
  });

  test('searches all active cases instead of truncating the source list', () => {
    const people = Array.from({length: 240}, (_, index) => ({
      id: `case-${index}`,
      name: index === 230 ? '찾는 사람' : `사람 ${index}`,
      status: 'active',
      location: {address: '서울특별시 중구', lat: 37.5, lng: 127},
    })) as any;
    expect(searchEligibleCases(people, '찾는 사람')[0].id).toBe('case-230');
  });

  test('formats recent activity relative to the supplied clock', () => {
    expect(formatCommunityRelativeTime('2026-08-26T00:59:30.000Z', Date.parse('2026-08-26T01:00:00.000Z'))).toBe('방금 전');
  });
});
