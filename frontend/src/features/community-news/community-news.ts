import { useCallback, useEffect, useRef, useState } from 'react';
import apiClient from '../../services/apiClient';

export const labels = { dcinside: '디시인사이드', bobaedream: '보배드림', theqoo: '더쿠' };
export type Source = keyof typeof labels;
export interface PublishedItem {
  id: string; source: Source; url: string; title: string; summary: string;
  kind: 'initial' | 'followup'; postDate: string; publishedAt: number;
}
export interface Story { id: string; items: PublishedItem[] }
export interface Candidate {
  id: string; source: Source; url: string; title: string; snippet: string; originalExcerpt?: string;
  version: number; feedDate: string | null; firstSeen: number; storyId?: string; unavailable?: boolean;
}
export interface Feed { source: Source; urls: string[]; lastRun?: number; count?: number; errors?: number }
export const adminBase = '/api/admin/community-news';
export const latestFirst = (items: PublishedItem[]) => [...items].sort((a, b) =>
  b.postDate.localeCompare(a.postDate) || b.publishedAt - a.publishedAt);

export function useCommunityStories() {
  const [stories, setStories] = useState<Story[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const load = useCallback(async (after: string | null = null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get<{ stories: Story[]; nextCursor: string | null }>('/api/community-news',
        { params: after ? { cursor: after } : {}, signal: controller.signal });
      if (controller.signal.aborted) return;
      setStories(old => after ? Array.from(new Map([...old, ...data.stories].map(s => [s.id, s])).values()) : data.stories);
      setCursor(data.nextCursor);
    } catch {
      if (!controller.signal.aborted) setError('게시된 소식을 불러오지 못했습니다.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);
  return { stories, cursor, loading, error, load };
}
