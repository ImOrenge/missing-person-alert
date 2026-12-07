import apiClient from './apiClient';
import type { Dashboard, InspectionResult, RangeDays } from '../types/searchConsole';

const endpoint = '/api/admin/search-console';

export async function readConsole(range: RangeDays, signal: AbortSignal): Promise<Dashboard> {
  return (await apiClient.get<Dashboard>(endpoint, {params: {range}, signal})).data;
}

export async function syncConsole(range: RangeDays, signal: AbortSignal): Promise<Dashboard> {
  return (await apiClient.post<Dashboard>(endpoint + '/sync', {}, {
    params: {range}, signal, timeout: 150_000,
  })).data;
}

export async function inspectPath(path: string, signal: AbortSignal): Promise<InspectionResult> {
  return (await apiClient.post<InspectionResult>(endpoint + '/inspect', {path}, {signal})).data;
}

export function consoleError(error: unknown) {
  const message = (error as {response?: {data?: {error?: unknown}}})?.response?.data?.error;
  return typeof message === 'string' && message ? message : '요청을 완료하지 못했습니다. 연결과 관리자 권한을 확인해 주세요.';
}

export const koreanTime = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('ko-KR', {timeZone: 'Asia/Seoul'}) + ' (한국 시간)' : '기록 없음';
