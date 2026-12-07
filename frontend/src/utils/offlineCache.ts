import type { Announcement } from '../types/announcement';

const STORAGE_KEYS = {
  announcements: 'mp-offline-announcements'
} as const;

type OfflineCachePayload<T> = {
  updatedAt: number;
  data: T;
};

export type OfflineAnnouncementSummary = {
  id: string;
  title?: string;
  text?: string;
};

const isBrowser = () => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const safeWrite = <T>(key: string, value: OfflineCachePayload<T>) => {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn('[OfflineCache] 데이터 저장 실패:', error);
  }
};

const safeRead = <T>(key: string): OfflineCachePayload<T> | null => {
  if (!isBrowser()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as OfflineCachePayload<T>;
  } catch (error) {
    console.warn('[OfflineCache] 데이터 읽기 실패:', error);
    return null;
  }
};

// Older builds persisted names and addresses without an expiry. Never hydrate them.
export const clearLegacyPrivateCache = () => {
  try {
    for (const key of ['mp-offline-missing-persons', 'missing_person_guest_id', 'missing_person_guest_id_created']) {
      window.localStorage.removeItem(key);
    }
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith('seo_landing:')) window.sessionStorage.removeItem(key);
    }
  } catch { /* Private browsing can deny storage access. */ }
};

export const cacheAnnouncements = (announcements: Announcement[]) => {
  if (!announcements || announcements.length === 0) {
    return;
  }

  const summaries: OfflineAnnouncementSummary[] = [];
  const seen = new Set<string>();

  announcements.forEach((announcement) => {
    if (seen.has(announcement.id)) {
      return;
    }
    seen.add(announcement.id);
    const titleCandidate = announcement.popupTitle?.trim();
    const fallbackTitle = announcement.text?.slice(0, 24) ?? '공지';
    summaries.push({
      id: announcement.id,
      title: titleCandidate || fallbackTitle,
      text: announcement.text
    });
  });

  safeWrite(STORAGE_KEYS.announcements, {
    updatedAt: Date.now(),
    data: summaries.slice(0, 20)
  });
};

export const hydrateAnnouncementsFromCache = (): OfflineAnnouncementSummary[] | null => {
  const payload = safeRead<OfflineAnnouncementSummary[]>(STORAGE_KEYS.announcements);
  return payload?.data ?? null;
};
