import type { MissingPerson } from '../types';

export const numberOrUndefined = (value: unknown): number | undefined => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const timestampOrUndefined = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const seconds = numberOrUndefined(source.seconds ?? source._seconds);
    if (seconds !== undefined) return seconds * 1000;
  }
  return undefined;
};

export const mapPublicPerson = (value: unknown, index: number): MissingPerson => {
  const item = value && typeof value === 'object' ? value as Record<string, any> : {};
  const rawLocation = item.location && typeof item.location === 'object' ? item.location : {};
  const photos = Array.isArray(item.photos)
    ? item.photos.filter((photo: unknown): photo is string => typeof photo === 'string' && photo.length > 0)
    : [];
  const photo = typeof item.photo === 'string' && item.photo.length > 0 ? item.photo : photos[0];

  return {
    id: String(item.id || `public-case-${index}`),
    name: typeof item.name === 'string' ? item.name : '이름 미상',
    age: numberOrUndefined(item.age) ?? 0,
    currentAge: numberOrUndefined(item.currentAge),
    ageAtMissing: numberOrUndefined(item.ageAtMissing),
    gender: item.gender === 'M' || item.gender === 'F' ? item.gender : 'U',
    location: {
      lat: numberOrUndefined(rawLocation.lat) ?? 0,
      lng: numberOrUndefined(rawLocation.lng) ?? 0,
      address: typeof rawLocation.address === 'string' ? rawLocation.address : '대한민국'
    },
    photo,
    photos,
    description: typeof item.description === 'string' ? item.description : '',
    missingDate: typeof item.missingDate === 'string' ? item.missingDate : '',
    type: item.type || 'unknown',
    status: item.status || 'active',
    height: numberOrUndefined(item.height),
    weight: numberOrUndefined(item.weight),
    clothes: typeof item.clothes === 'string' ? item.clothes : undefined,
    updatedAt: timestampOrUndefined(item.updatedAt),
    source: item.source,
    schemaVersion: numberOrUndefined(item.schemaVersion),
    sourceTrace: item.sourceTrace && typeof item.sourceTrace === 'object' ? {
      agency: typeof item.sourceTrace.agency === 'string' ? item.sourceTrace.agency : '출처 확인 중',
      sourceId: typeof item.sourceTrace.sourceId === 'string' ? item.sourceTrace.sourceId : 'legacy',
      officialUrl: typeof item.sourceTrace.officialUrl === 'string' ? item.sourceTrace.officialUrl : undefined,
      sourcePublishedAt: timestampOrUndefined(item.sourceTrace.sourcePublishedAt),
      sourceUpdatedAt: timestampOrUndefined(item.sourceTrace.sourceUpdatedAt),
      lastCheckedAt: timestampOrUndefined(item.sourceTrace.lastCheckedAt),
    } : undefined,
    visibility: item.visibility && typeof item.visibility === 'object' ? {
      public: item.visibility.public === true,
      searchable: item.visibility.searchable === true,
      shareable: item.visibility.shareable === true,
    } : undefined,
    sync: item.sync && typeof item.sync === 'object' ? {
      normalizerVersion: numberOrUndefined(item.sync.normalizerVersion),
    } : undefined,
    bodyType: item.bodyType,
    faceShape: item.faceShape,
    hairShape: item.hairShape,
    hairColor: item.hairColor,
    reportedBy: item.reportedBy,
    commentCount: numberOrUndefined(item.commentCount),
    commentStats: item.commentStats,
    viewCount: numberOrUndefined(item.viewCount) ?? 0,
    viewStats: item.viewStats,
    apiTargetCode: item.apiTargetCode
  } as MissingPerson;
};
