import type { MissingPerson } from '../../types';
import type {
  PublicCaseCollaborationSummary,
  PublicCollaborationItem,
  PublicCommunityPostDto,
} from './types';

export const COMMUNITY_KIND_LABELS = {
  free: '자유소통',
  question: '질문',
  support: '응원',
  info: '정보공유',
  verified_sighting: '검토된 목격',
} as const;

export const isDiscussionPost = (item: PublicCollaborationItem): item is PublicCommunityPostDto =>
  item.kind !== 'verified_sighting';

export const communityPostTitle = (item: PublicCollaborationItem): string => {
  if (isDiscussionPost(item) && item.title?.trim()) return item.title.trim();
  const body = isDiscussionPost(item) ? item.content : item.publicDescription;
  const firstLine = body.trim().split(/\r?\n/, 1)[0].trim();
  const chars = Array.from(firstLine);
  if (chars.length > 80) return chars.slice(0, 79).join('') + '…';
  return firstLine || COMMUNITY_KIND_LABELS[item.kind];
};

export const formatCommunityRelativeTime = (value: string, now = Date.now()): string => {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '시각 확인 필요';
  const diff = Math.max(0, now - timestamp);
  if (diff < 60_000) return '방금 전';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}분 전`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}시간 전`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}일 전`;
  return new Date(timestamp).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
};

export const buildSummaryMap = (summaries: PublicCaseCollaborationSummary[]) =>
  new Map(summaries.map((summary) => [summary.caseId, summary]));

export const searchEligibleCases = (persons: MissingPerson[], query: string, limit = 30): MissingPerson[] => {
  const normalized = query.trim().toLocaleLowerCase('ko-KR');
  return persons
    .filter((person) => person.status === 'active')
    .filter((person) => !normalized || [person.name, person.location.address, person.id]
      .some((value) => String(value || '').toLocaleLowerCase('ko-KR').includes(normalized)))
    .slice(0, limit);
};

export const summarizeCaseSignals = (summary?: PublicCaseCollaborationSummary) => ({
  free: summary?.freeCount || 0,
  info: summary?.infoCount || 0,
  question: summary?.questionCount || 0,
  support: summary?.supportCount || 0,
  verified: summary?.verifiedSightingCount || 0,
  capped: summary?.capped === true,
});
