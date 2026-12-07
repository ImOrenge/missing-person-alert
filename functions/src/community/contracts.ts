import {MissingPersonComment} from "../types/missingPersonComments";

export const communityKinds = ["free", "question", "support", "info"] as const;
export type PublicCommunityKind = typeof communityKinds[number];
export const isCommunityKind = (value: unknown): value is PublicCommunityKind =>
  communityKinds.some((kind) => value === kind);

export const isDocumentId = (value: unknown): value is string =>
  typeof value === "string" && !!value.trim() && !value.includes("/") && value !== "." && value !== ".." && Buffer.byteLength(value) <= 1500;

export interface PublicCommunityViewerState {
  liked: boolean;
  canEdit: boolean;
}

export interface PublicCommunityPostDto {
  id: string;
  caseId: string;
  kind: PublicCommunityKind;
  parentId: string | null;
  authorLabel: string;
  title?: string;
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
  kind: "verified_sighting";
  occurredAt: string;
  createdAt: string;
  publicDescription: string;
  publicLocationText: string;
  publicStatus: "approved" | "forwarded" | "confirmed";
  sourceLabel: string;
  href: string;
  readOnly: true;
}

export type PublicCollaborationItem = PublicCommunityPostDto | PublicVerifiedSightingDto;

export interface PublicCaseCollaborationSummary {
  caseId: string;
  questionCount: number;
  freeCount?: number;
  infoCount?: number;
  supportCount: number;
  verifiedSightingCount: number;
  latestActivityAt: string | null;
  capped: boolean;
}

export interface PublicCaseCollaborationPreview {
  summary: PublicCaseCollaborationSummary;
  latestItems: PublicCollaborationItem[];
  capped: boolean;
}

export type UnsafePublicTextReason = "email" | "phone" | "url" | "resident-id" | "coordinates";

const EMAIL_PATTERN = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/i;
const PHONE_PATTERN = /(?:01[016789]|0(?:2|[3-6][1-5]?))[-\s]?\d{3,4}[-\s]?\d{4}/;
const URL_PATTERN = /(?:https?:\/\/|www\.|mailto:|tel:)\S+/i;
const RESIDENT_ID_PATTERN = /\b\d{6}-?[1-4]\d{6}\b/;
const COORDINATE_PATTERN = /\b(?:3[3-9](?:\.\d{3,}))\s*[,/]\s*(?:(?:12[4-9]|13[0-2])(?:\.\d{3,}))\b/;
const PUBLIC_NICKNAME_PATTERN = /^[가-힣A-Za-z0-9][가-힣A-Za-z0-9 _.-]*$/;

export const findUnsafePublicText = (value: string): UnsafePublicTextReason | null => {
  if (EMAIL_PATTERN.test(value)) return "email";
  if (URL_PATTERN.test(value)) return "url";
  if (PHONE_PATTERN.test(value)) return "phone";
  if (RESIDENT_ID_PATTERN.test(value)) return "resident-id";
  if (COORDINATE_PATTERN.test(value)) return "coordinates";
  return null;
};

export const normalizeCommunityTitle = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const title = value.replace(/\s+/g, " ").trim();
  return title && title.length <= 80 && !findUnsafePublicText(title) ? title : null;
};

export const normalizePublicNickname = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length < 2 || normalized.length > 20) return null;
  if (!PUBLIC_NICKNAME_PATTERN.test(normalized) || findUnsafePublicText(normalized)) return null;
  return normalized;
};

export const publicTextErrorMessage = (reason: UnsafePublicTextReason): string => {
  const labels: Record<UnsafePublicTextReason, string> = {
    email: "이메일 주소",
    phone: "전화번호",
    url: "외부 링크",
    "resident-id": "주민등록번호 형태",
    coordinates: "정확한 좌표",
  };
  return `공개 글에는 ${labels[reason]}를 포함할 수 없습니다. 목격 정보는 비공개 제보를 이용해 주세요.`;
};

const toIsoString = (value: any): string => {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date(0).toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value.toDate === "function") return value.toDate().toISOString();
  if (value && typeof value.toMillis === "function") return new Date(value.toMillis()).toISOString();
  if (value && typeof value.seconds === "number") return new Date(value.seconds * 1000).toISOString();
  return new Date(0).toISOString();
};

const publicAuthorLabel = (comment: MissingPersonComment): string => {
  if (comment.isAnonymous) return "익명";
  return normalizePublicNickname(comment.nickname) || "익명";
};

export const toPublicCommunityPost = (
  comment: MissingPersonComment,
  viewer?: {uid?: string; isAdmin?: boolean},
): PublicCommunityPostDto | null => {
  if (comment.isDeleted || comment.isHidden || !isCommunityKind(comment.type)) return null;
  // Missing legacy case references must never turn into public standalone posts.
  if (comment.standalone === true ? comment.missingPersonId !== "" : !isDocumentId(comment.missingPersonId)) return null;
  const title = normalizeCommunityTitle(comment.title);
  if (comment.title !== undefined && !title) return null;
  if (comment.parentCommentId != null && !isDocumentId(comment.parentCommentId)) return null;
  const content = String(comment.content || "").trim().slice(0, 500);
  if (!content || findUnsafePublicText(content)) return null;
  const uid = viewer?.uid;
  return {
    id: comment.commentId,
    caseId: comment.missingPersonId,
    kind: comment.type,
    ...(title ? {title} : {}),
    parentId: comment.parentCommentId || null,
    authorLabel: publicAuthorLabel(comment),
    content,
    replyCount: Math.max(0, Number(comment.replyCount) || 0),
    likeCount: Math.max(0, Number(comment.likes) || 0),
    createdAt: toIsoString(comment.createdAt),
    updatedAt: toIsoString(comment.updatedAt),
    edited: comment.isEdited === true,
    ...(uid ? {
      viewer: {
        liked: Array.isArray(comment.likedBy) && comment.likedBy.includes(uid),
        canEdit: comment.userId === uid || viewer?.isAdmin === true,
      },
    } : {}),
  };
};

// Do not expose replies when their parent is hidden, unavailable or in another case.
export const projectThreads = (comments: MissingPersonComment[], viewer?: {uid?: string; isAdmin?: boolean}) => {
  const posts = comments.flatMap((comment) => {
    const post = toPublicCommunityPost(comment, viewer);
    return post ? [post] : [];
  });
  const parents = new Map(posts.filter((post) => !post.parentId).map((post) => [post.id, post]));
  return posts.filter((post) => !post.parentId || parents.get(post.parentId)?.caseId === post.caseId);
};

export const toPublicVerifiedSighting = (
  id: string,
  data: Record<string, any>,
  now = Date.now(),
): PublicVerifiedSightingDto | null => {
  const status = String(data.status || "");
  const expiresAt = data.expiresAt && typeof data.expiresAt.toMillis === "function"
    ? data.expiresAt.toMillis()
    : Date.parse(String(data.expiresAt || ""));
  if (
    data.visibility !== "public" ||
    !["approved", "forwarded", "confirmed"].includes(status) ||
    (Number.isFinite(expiresAt) && expiresAt <= now)
  ) return null;

  const caseId = String(data.caseId || "").trim();
  const description = String(data.publicDescription || "").trim().slice(0, 2000);
  if (!caseId || !description || findUnsafePublicText(description)) return null;
  const rawLocationText = String(data.publicLocationText || "지역 비공개").trim().slice(0, 200);
  const publicLocationText = findUnsafePublicText(rawLocationText) ? "지역 비공개" : rawLocationText;
  const occurredAt = toIsoString(data.occurredAt);
  const createdAt = toIsoString(data.publishedAt || data.updatedAt || data.occurredAt);
  return {
    id,
    caseId,
    kind: "verified_sighting",
    occurredAt,
    createdAt,
    publicDescription: description,
    publicLocationText,
    publicStatus: status as PublicVerifiedSightingDto["publicStatus"],
    sourceLabel: status === "confirmed"
      ? "사용자 제보 · 관계기관 확인"
      : status === "forwarded"
        ? "사용자 제보 · 관계기관 전달"
        : "사용자 제보 · 운영 검토 완료",
    href: `/missing/${encodeURIComponent(caseId)}#public-report-${encodeURIComponent(id)}`,
    readOnly: true,
  };
};

export const collaborationItemTimestamp = (item: PublicCollaborationItem): number =>
  Date.parse(item.createdAt) || 0;
