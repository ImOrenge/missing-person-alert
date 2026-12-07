import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

export interface DisplayItem {
  id: string;
  name: string;
  region: string;
  missingDate: string;
  age: string | null;
  photoUrl: string | null;
  detailUrl: string;
  isLong: boolean;
}

interface Feed {
  items: DisplayItem[];
  total: number;
  status: 'loading' | 'ready' | 'error';
  checkedAt: string;
  state?: string;
}
const empty: Feed = { items: [], total: 0, status: 'loading', checkedAt: '' };
const failed: Feed = { ...empty, status: 'error' };
const isItem = (item: DisplayItem) =>
  item && ['id', 'name', 'region', 'missingDate'].every(key => typeof item[key as keyof DisplayItem] === 'string')
  && (item.age === null || typeof item.age === 'string')
  && typeof item.isLong === 'boolean'
  && typeof item.detailUrl === 'string' && item.detailUrl.startsWith('/api/v2/display/case/')
  && (item.photoUrl === null || (typeof item.photoUrl === 'string' && item.photoUrl.startsWith('/api/v2/display/case/')));

export function useDisplayFeed(query: string): Feed {
  const [snapshot, setSnapshot] = useState<{ query: string; feed: Feed }>();
  useEffect(() => {
    setSnapshot(undefined);
    let controller: AbortController | undefined;
    let retry: number | undefined;
    let expiry: number | undefined;
    const stop = () => {
      controller?.abort();
      controller = undefined;
      window.clearTimeout(retry);
      window.clearTimeout(expiry);
    };
    const load = async () => {
      if (document.hidden || !query) return;
      const request = new AbortController();
      controller = request;
      const started = performance.now();
      const timeout = window.setTimeout(() => request.abort(), 15000);
      let delay = 60000;
      try {
        const response = await fetch('/api/v2/display/feed?' + query, {
          signal: request.signal, cache: 'no-store', credentials: 'omit',
        });
        if (!response.ok) throw new Error('Feed unavailable');
        const { items, total, checkedAt, expiresAt, state } = await response.json();
        if (controller !== request) return;
        // Never extend a lease because the local clock is slow or the response was delayed.
        const ttl = Math.min(Date.parse(expiresAt) - Date.now(),
          Math.min(120000, Date.parse(expiresAt) - Date.parse(checkedAt)) - (performance.now() - started));
        if (request.signal.aborted || !Number.isFinite(ttl) || ttl <= 0 || !Array.isArray(items)
          || !items.every(isItem) || !Number.isSafeInteger(total) || total < 0) throw new Error('Invalid feed');
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => setSnapshot({ query, feed: failed }), ttl);
        delay = Math.max(1000, Math.min(delay, ttl / 2));
        setSnapshot({ query, feed: { items, total, checkedAt, state, status: 'ready' } });
      } catch {
        if (controller === request) setSnapshot({ query, feed: failed });
      } finally {
        window.clearTimeout(timeout);
        if (controller === request) retry = window.setTimeout(load, delay);
      }
    };
    const hide = () => {
      stop();
      // Clear personal data before a page is frozen in the browser's back/forward cache.
      flushSync(() => setSnapshot(undefined));
    };
    const resume = () => {
      hide();
      void load();
    };
    const offline = () => {
      stop();
      flushSync(() => setSnapshot({ query, feed: failed }));
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    window.addEventListener('online', resume);
    window.addEventListener('offline', offline);
    void load();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', offline);
    };
  }, [query]);
  return snapshot?.query === query ? snapshot.feed : empty;
}
