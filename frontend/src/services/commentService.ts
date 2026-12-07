import { getAuth } from 'firebase/auth';
import { toast } from 'react-toastify';
import { COMMENT_RECAPTCHA_ACTIONS, executeRecaptcha, loadRecaptchaScript } from '../utils/recaptcha';
import { isDiscussionPost } from '../features/community/community-utils';
import type {
  CaseCollaborationSummaryResponse,
  CommentReportReason,
  CommunityFeedKind,
  PublicCollaborationItem,
  PublicCommunityKind,
  PublicCommunityPostDto,
} from '../features/community/types';

const API_BASE = process.env.REACT_APP_API_URL || '';

const parsePayload = async (response: Response) => {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || '요청을 처리하지 못했습니다');
  return payload;
};

const getAuthToken = async () => {
  const user = getAuth().currentUser;
  if (!user) throw new Error('로그인이 필요합니다');
  return user.getIdToken();
};

const getOptionalAuthHeaders = async (): Promise<Record<string, string>> => {
  const user = getAuth().currentUser;
  if (!user) return {};
  try {
    return { Authorization: `Bearer ${await user.getIdToken()}` };
  } catch {
    return {};
  }
};

export interface CommunityFeedOptions {
  board?: boolean;
  order?: 'latest' | 'popular';
  kind?: CommunityFeedKind;
  caseId?: string;
  cursor?: string;
  limit?: number;
  signal?: AbortSignal;
}

export interface CommunityFeedResponse {
  items: PublicCollaborationItem[];
  nextCursor: string | null;
  capped: boolean;
}

export const fetchCommunityFeed = async (options: CommunityFeedOptions = {}): Promise<CommunityFeedResponse> => {
  const params = new URLSearchParams();
  if (options.board) params.set('board', 'true');
  if (options.order) params.set('order', options.order);
  if (options.kind && options.kind !== 'all') params.set('kind', options.kind);
  if (options.caseId) params.set('caseId', options.caseId);
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.limit) params.set('limit', String(options.limit));
  const response = await fetch(`${API_BASE}/api/v2/community/feed?${params.toString()}`, {
    headers: await getOptionalAuthHeaders(),
    signal: options.signal,
  });
  const payload = await parsePayload(response);
  return {
    items: Array.isArray(payload.items) ? payload.items : [],
    nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
    capped: payload.capped === true,
  };
};

export const fetchCommunityPost = async (
  id: string,
  signal?: AbortSignal,
): Promise<{ item: PublicCollaborationItem; replies: PublicCommunityPostDto[] }> => {
  const response = await fetch(`${API_BASE}/api/v2/community/posts/${encodeURIComponent(id)}`, {
    headers: await getOptionalAuthHeaders(),
    signal,
  });
  const payload = await parsePayload(response);
  if (!payload.item) throw new Error('게시글을 찾을 수 없습니다.');
  return {item: payload.item, replies: Array.isArray(payload.replies) ? payload.replies : []};
};

export const fetchCaseCollaborationSummaries = async (
  caseIds: string[],
  signal?: AbortSignal,
): Promise<CaseCollaborationSummaryResponse> => {
  const unique = Array.from(new Set(caseIds.filter(Boolean))).slice(0, 12);
  if (unique.length === 0) return {summaries: [], latestItems: []};
  const params = new URLSearchParams({caseIds: unique.join(',')});
  const response = await fetch(`${API_BASE}/api/v2/community/case-summaries?${params.toString()}`, {signal});
  const payload = await parsePayload(response);
  return {
    summaries: Array.isArray(payload.summaries) ? payload.summaries : [],
    latestItems: Array.isArray(payload.latestItems) ? payload.latestItems.slice(0, 2) : [],
  };
};

export const fetchComments = async (caseId: string, options: {kind?: PublicCommunityKind; order?: 'latest' | 'popular'} = {}) => {
  const result = await fetchCommunityFeed({caseId, kind: options.kind, order: options.order, limit: 100});
  return result.items.filter(isDiscussionPost);
};

export const createComment = async (caseId: string | null, payload: {
  title?: string;
  content: string;
  kind: PublicCommunityKind;
  isAnonymous: boolean;
}): Promise<PublicCommunityPostDto> => {
  await loadRecaptchaScript();
  const [token, recaptcha] = await Promise.all([getAuthToken(), executeRecaptcha(COMMENT_RECAPTCHA_ACTIONS.create)]);
  const response = await fetch(`${API_BASE}/api/comments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'x-recaptcha-token': recaptcha,
      'x-recaptcha-action': COMMENT_RECAPTCHA_ACTIONS.create,
    },
    body: JSON.stringify({missingPersonId: caseId || '', title: payload.title, content: payload.content, type: payload.kind, isAnonymous: payload.isAnonymous, imageUrls: []}),
  });
  return (await parsePayload(response)).comment;
};

export const createReply = async (commentId: string, payload: {
  content: string;
  isAnonymous: boolean;
}): Promise<PublicCommunityPostDto> => {
  await loadRecaptchaScript();
  const [token, recaptcha] = await Promise.all([getAuthToken(), executeRecaptcha(COMMENT_RECAPTCHA_ACTIONS.reply)]);
  const response = await fetch(`${API_BASE}/api/comments/${commentId}/replies`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'x-recaptcha-token': recaptcha,
      'x-recaptcha-action': COMMENT_RECAPTCHA_ACTIONS.reply,
    },
    body: JSON.stringify({content: payload.content, isAnonymous: payload.isAnonymous, imageUrls: []}),
  });
  return (await parsePayload(response)).comment;
};

export const updateComment = async (commentId: string, content: string, title?: string): Promise<PublicCommunityPostDto> => {
  const response = await fetch(`${API_BASE}/api/comments/${commentId}`, {
    method: 'PATCH',
    headers: {'Content-Type': 'application/json', 'Authorization': `Bearer ${await getAuthToken()}`},
    body: JSON.stringify({content, title}),
  });
  return (await parsePayload(response)).comment;
};

export const deleteComment = async (commentId: string) => {
  await parsePayload(await fetch(`${API_BASE}/api/comments/${commentId}`, {
    method: 'DELETE',
    headers: {'Authorization': `Bearer ${await getAuthToken()}`},
  }));
};

export const toggleLikeComment = async (commentId: string): Promise<{liked: boolean; likes: number}> =>
  parsePayload(await fetch(`${API_BASE}/api/comments/${commentId}/like`, {
    method: 'POST',
    headers: {'Authorization': `Bearer ${await getAuthToken()}`},
  }));

export const reportComment = async (commentId: string, reason: CommentReportReason, description?: string) => {
  await loadRecaptchaScript();
  const [token, recaptcha] = await Promise.all([getAuthToken(), executeRecaptcha(COMMENT_RECAPTCHA_ACTIONS.report)]);
  await parsePayload(await fetch(`${API_BASE}/api/comments/${commentId}/report`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'x-recaptcha-token': recaptcha,
      'x-recaptcha-action': COMMENT_RECAPTCHA_ACTIONS.report,
    },
    body: JSON.stringify({reason, description}),
  }));
};

export const fetchCommunityProfile = async (): Promise<{publicNickname: string | null}> => {
  const response = await fetch(`${API_BASE}/api/v2/community/profile`, {
    headers: {'Authorization': `Bearer ${await getAuthToken()}`},
  });
  const payload = await parsePayload(response);
  return {publicNickname: typeof payload.publicNickname === 'string' ? payload.publicNickname : null};
};

export const saveCommunityProfile = async (publicNickname: string): Promise<{publicNickname: string}> => {
  const response = await fetch(`${API_BASE}/api/v2/community/profile`, {
    method: 'PATCH',
    headers: {'Content-Type': 'application/json', 'Authorization': `Bearer ${await getAuthToken()}`},
    body: JSON.stringify({publicNickname}),
  });
  const payload = await parsePayload(response);
  return {publicNickname: payload.publicNickname};
};

export const ensureCommentAuth = () => {
  const user = getAuth().currentUser;
  if (!user) {
    toast.error('로그인이 필요합니다');
    throw new Error('로그인이 필요합니다');
  }
  return user;
};

export type CommentModel = PublicCommunityPostDto;
