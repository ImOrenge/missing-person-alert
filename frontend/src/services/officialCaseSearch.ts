export interface OfficialCase {
  id: string;
  name: string;
  region: string;
  missingDate: string | null;
  age: number | null;
  gender: 'M' | 'F' | 'U';
  photoUrl: string | null;
  href: string;
  features: string[];
}

export interface OfficialCaseResults {
  items: OfficialCase[];
  total: number;
  hasMore: boolean;
  page: number;
}

export interface AppearanceFilters {
  q: string;
  region: string;
  gender: string;
  ageGroup: string;
  topColor: string;
  bottomColor: string;
  accessories: string[];
  dateFrom: string;
  dateTo: string;
  sort: 'relevance' | 'date';
}

export type CaseQuery = { id: string } | (AppearanceFilters & { page: number; size: number });

export async function searchOfficialCases(
  query: CaseQuery,
  signal: AbortSignal,
): Promise<OfficialCaseResults> {
  const response = await fetch((process.env.REACT_APP_API_URL || '') + '/api/search/official-cases', {
    method: 'POST',
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  });
  if (!response.ok)
    throw new Error(
      response.status === 400
        ? '검색 조건을 확인해 주세요. 연락처 등 개인정보는 입력하지 마세요.'
        : '공개 사건을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    );
  const data = await response.json();
  if (!data.success || !Array.isArray(data.items)) throw new Error('공개 정보를 확인할 수 없습니다.');
  return data;
}
