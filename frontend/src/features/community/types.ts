export type PublicCommunityKind = 'free' | 'question' | 'support' | 'info';
export type CommunityFeedKind = 'all' | PublicCommunityKind | 'verified_sighting';

export interface PublicCommunityViewerState {
  liked: boolean;
  canEdit: boolean;
}

export interface PublicCommunityPostDto {
  id: string;
  /** Empty for posts without a linked case. */
  caseId: string;
  title?: string;
  kind: PublicCommunityKind;
  parentId: string | null;
  authorLabel: string;
  content: string;
  replyCount: number;
  likeCount: number;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  viewer?: PublicCommunityViewerState;
}

export interface PublicVerifiedSightingDto {
  id: string;
  caseId: string;
  kind: 'verified_sighting';
  occurredAt: string;
  createdAt: string;
  publicDescription: string;
  publicLocationText: string;
  publicStatus: 'approved' | 'forwarded' | 'confirmed';
  sourceLabel: string;
  href: string;
  readOnly: true;
}

export type PublicCollaborationItem = PublicCommunityPostDto | PublicVerifiedSightingDto;

export interface PublicCaseCollaborationSummary {
  caseId: string;
  freeCount?: number;
  infoCount?: number;
  questionCount: number;
  supportCount: number;
  verifiedSightingCount: number;
  latestActivityAt: string | null;
  capped: boolean;
}

export interface CaseCollaborationSummaryResponse {
  summaries: PublicCaseCollaborationSummary[];
  latestItems: PublicCollaborationItem[];
}

export type CommentReportReason = 'spam' | 'inappropriate' | 'false' | 'other';
