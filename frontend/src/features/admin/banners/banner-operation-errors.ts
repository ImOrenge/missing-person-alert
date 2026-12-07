const BANNER_ERROR_MESSAGES: Record<string, string> = {
  SEPARATION_OF_DUTIES_REQUIRED:
    '이 배너를 작성한 계정으로는 승인할 수 없습니다. 작성자가 아닌 다른 선임 운영자 또는 시스템 관리자에게 승인을 요청해 주세요.',
  ADMIN_ROLE_REQUIRED: '이 배너 작업을 수행할 운영 권한이 없습니다.',
  INVALID_BANNER: '배너 내용을 확인해 주세요. 제목, 안내 문구, 게시 기간과 이동 경로가 모두 필요합니다.',
  INVALID_BANNER_TRANSITION: '배너 상태가 이미 변경되었습니다. 목록을 새로 불러온 뒤 다시 시도해 주세요.',
  BANNER_NOT_FOUND: '배너를 찾을 수 없습니다. 목록을 새로 불러와 주세요.',
};

const getResponseStatus = (requestError: unknown): number | undefined => {
  if (!requestError || typeof requestError !== 'object' || !('response' in requestError)) return undefined;
  const response = (requestError as {response?: unknown}).response;
  if (!response || typeof response !== 'object' || !('status' in response)) return undefined;
  return typeof (response as {status?: unknown}).status === 'number'
    ? (response as {status: number}).status
    : undefined;
};

const getResponseErrorCode = (requestError: unknown): string | undefined => {
  if (!requestError || typeof requestError !== 'object' || !('response' in requestError)) return undefined;
  const response = (requestError as {response?: unknown}).response;
  if (!response || typeof response !== 'object' || !('data' in response)) return undefined;
  const data = (response as {data?: unknown}).data;
  if (!data || typeof data !== 'object' || !('error' in data)) return undefined;
  return typeof (data as {error?: unknown}).error === 'string'
    ? (data as {error: string}).error
    : undefined;
};

export const getBannerOperationErrorMessage = (requestError: unknown, fallback: string): string => {
  const errorCode = getResponseErrorCode(requestError);
  if (errorCode && BANNER_ERROR_MESSAGES[errorCode]) return BANNER_ERROR_MESSAGES[errorCode];

  const status = getResponseStatus(requestError);
  if (status === 401) return '로그인이 만료되었습니다. 다시 로그인한 뒤 시도해 주세요.';
  if (status === 403) return '이 배너 작업을 수행할 운영 권한이 없습니다.';
  if (status === 429) return '요청이 많습니다. 잠시 후 다시 시도해 주세요.';

  if (requestError instanceof Error && requestError.message === '로그인이 필요합니다.') {
    return requestError.message;
  }

  return fallback;
};
