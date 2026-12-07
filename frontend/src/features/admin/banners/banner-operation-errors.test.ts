// @ts-nocheck -- CRA's production compiler does not load Jest globals for colocated tests.
import { getBannerOperationErrorMessage } from './banner-operation-errors';

describe('banner operation error messages', () => {
  it('explains the separate-approver requirement without exposing the internal code', () => {
    const message = getBannerOperationErrorMessage({
      response: {status: 403, data: {error: 'SEPARATION_OF_DUTIES_REQUIRED'}},
    }, '배너 상태를 변경하지 못했습니다.');

    expect(message).toContain('작성한 계정으로는 승인할 수 없습니다');
    expect(message).toContain('다른 선임 운영자 또는 시스템 관리자');
    expect(message).not.toContain('SEPARATION_OF_DUTIES_REQUIRED');
  });

  it('does not expose unknown server error strings', () => {
    expect(getBannerOperationErrorMessage({
      response: {status: 500, data: {error: 'INTERNAL_DATABASE_FAILURE'}},
    }, '배너를 불러오지 못했습니다.')).toBe('배너를 불러오지 못했습니다.');
  });

  it('maps authentication and authorization statuses to safe guidance', () => {
    expect(getBannerOperationErrorMessage({response: {status: 401}}, '실패')).toContain('다시 로그인');
    expect(getBannerOperationErrorMessage({response: {status: 403}}, '실패')).toContain('운영 권한');
  });
});
