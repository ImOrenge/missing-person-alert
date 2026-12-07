import axios from 'axios';
import type { MissingPerson } from '../types';
import { mapPublicPerson, numberOrUndefined } from './public-person-mapper';

const API_BASE_URL = process.env.REACT_APP_API_URL || '';

interface PublicMissingPersonsResponse {
  result: string;
  msg?: string;
  message?: string;
  error?: string;
  list?: unknown[];
  totalCount?: number;
  capped?: boolean;
}

export interface PublicMissingPersonsSnapshot {
  persons: MissingPerson[];
  totalCount: number;
  capped: boolean;
}

/**
 * 공개 API에서 지도/목록용 실종자 스냅샷을 가져옵니다.
 * 브라우저가 Firestore 전체 컬렉션을 직접 구독하지 않도록 이 경로를 사용합니다.
 */
export async function fetchMissingPersonsSnapshot(): Promise<PublicMissingPersonsSnapshot> {
  const apiUrl = `${API_BASE_URL}/api/safe182/missing-persons`;
  const response = await axios.get<PublicMissingPersonsResponse>(apiUrl, { timeout: 15_000 });
  const payload = response.data;

  if (!payload || payload.error || payload.result !== '00' || !Array.isArray(payload.list)) {
    throw new Error(payload?.message || payload?.msg || '실종자 공개정보 응답이 올바르지 않습니다');
  }

  const persons = payload.list.map(mapPublicPerson);
  const totalCount = numberOrUndefined(payload.totalCount) ?? persons.length;
  return {persons, totalCount, capped: payload.capped === true || totalCount > persons.length};
}

export async function fetchMissingPersons(): Promise<MissingPerson[]> {
  return (await fetchMissingPersonsSnapshot()).persons;
}
