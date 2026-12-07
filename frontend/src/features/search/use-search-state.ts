import { useCallback, useEffect, useState } from 'react';
import type { PublicSearchState, PublicSearchTab } from '../../types/search';

const SEARCH_TABS = new Set<PublicSearchTab>(['all', 'cases', 'reports', 'news']);
const SENSITIVE_QUERY = /(?:\d{2,3}[.\s-]?\d{3,4}[.\s-]?\d{4}|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\d{6}[\s-]?[1-4]\d{6})/;
export const hasPrivateInput = (q: string, region: string) =>
  [q, region].some(value => SENSITIVE_QUERY.test(value.normalize('NFKC')));

const defaults: PublicSearchState = { q: '', tab: 'all', region: '', page: 1, sort: 'relevance', mode: 'unified' };

function readSearchState(): PublicSearchState {
  if (typeof window === 'undefined') return defaults;
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab') as PublicSearchTab | null;
  const transientQuery = typeof window.history.state?.transientSearchQuery === 'string' ? window.history.state.transientSearchQuery : '';
  const page = Number(params.get('page'));
  return {
    q: (params.get('q') || transientQuery).trim().slice(0, 80),
    tab: tab && SEARCH_TABS.has(tab) ? tab : 'all',
    region: (params.get('region') || '').trim().slice(0, 40),
    page: Number.isInteger(page) && page > 0 && page <= 100000 ? page : 1,
    sort: params.get('sort') === 'date' ? 'date' : 'relevance',
    mode: params.get('mode') === 'appearance' ? 'appearance' : 'unified',
  };
}

function searchPath(state: PublicSearchState) {
  const params = new URLSearchParams();
  if (state.q && !hasPrivateInput(state.q, '')) params.set('q', state.q);
  if (state.tab !== 'all') params.set('tab', state.tab);
  if (state.region && !hasPrivateInput('', state.region)) params.set('region', state.region);
  if (state.sort !== 'relevance') params.set('sort', state.sort);
  if (state.page > 1) params.set('page', String(state.page));
  if (state.mode === 'appearance') params.set('mode', state.mode);
  const query = params.toString();
  return query ? '/search?' + query : '/search';
}

export const useSearchState = () => {
  const [state, setState] = useState<PublicSearchState>(readSearchState);

  useEffect(() => {
    const restore = () => setState(readSearchState());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    if (hasPrivateInput(state.q, state.region) || window.history.state?.transientSearchQuery) {
      window.history.replaceState({}, document.title, searchPath(state));
    }
  }, [state]);

  const commit = useCallback((next: PublicSearchState) => {
    const normalized = { ...next, q: next.q.trim().slice(0, 80), region: next.region.trim().slice(0, 40) };
    const path = searchPath(normalized);
    if (path !== window.location.pathname + window.location.search) window.history.pushState({}, document.title, path);
    setState(normalized);
  }, []);

  return { state, commit };
};
