import type {
  CommentReportReason,
  PublicCommunityKind,
  PublicCommunityPostDto,
} from '../features/community/types';

/** @deprecated Use PublicCommunityKind from features/community/types. */
export type CommentType = PublicCommunityKind;
/** @deprecated Public discussion data is exposed only through the sanitized DTO. */
export type MissingPersonComment = PublicCommunityPostDto;

export type { CommentReportReason };
export type CommentReportStatus = 'pending' | 'resolved' | 'dismissed';

export interface CommentReport {
  reportId: string;
  commentId: string;
  reason: CommentReportReason;
  description?: string;
  status: CommentReportStatus;
}

export type CommentNotificationType = 'reply' | 'like' | 'mention';

export interface CommentNotification {
  notificationId: string;
  commentId: string;
  missingPersonId?: string;
  replyCommentId?: string;
  type: CommentNotificationType;
  isRead: boolean;
}
