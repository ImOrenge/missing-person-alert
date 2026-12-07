import { useCallback, useEffect, useState } from 'react';

export type ExploreViewMode = 'split' | 'map' | 'list' | 'cards';
const modes = new Set<ExploreViewMode>(['split', 'map', 'list', 'cards']);
const desktopQuery = '(min-width: 768px)';
export const EXPLORE_NAVIGATION = 'portal:explore-navigation';

function readLocation() {
  const desktop = window.matchMedia(desktopQuery).matches;
  const params = new URLSearchParams(window.location.search);
  const personId = params.get('personId') || null;
  const publicReportId = params.get('publicReportId') || null;
  const candidate = params.get('view') as ExploreViewMode;
  const requested = modes.has(candidate) ? candidate : publicReportId ? 'map' : 'split';
  const view: ExploreViewMode = !desktop && requested === 'split' ? 'map' : requested;
  const entryPersonId = typeof window.history.state?.entryPersonId === 'string'
    ? window.history.state.entryPersonId : personId;
  return {desktop, view, personId, publicReportId, entryPersonId};
}

type Change = Partial<Pick<ReturnType<typeof readLocation>, 'view' | 'personId' | 'publicReportId'>>;

export const useExploreState = () => {
  const [location, setLocation] = useState(readLocation);
  useEffect(() => {
    const media = window.matchMedia(desktopQuery);
    const sync = () => setLocation(readLocation());
    window.addEventListener('popstate', sync);
    window.addEventListener(EXPLORE_NAVIGATION, sync);
    media.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(EXPLORE_NAVIGATION, sync);
      media.removeEventListener?.('change', sync);
    };
  }, []);

  const navigate = useCallback((change: Change) => {
    const url = new URL(window.location.href);
    url.pathname = '/map';
    Object.entries(change).forEach(([key, value]) => {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    });
    // Keep the original direct-link exception while browsing neighbouring cases.
    if (url.href !== window.location.href) window.history.pushState({entryPersonId:readLocation().entryPersonId}, '', url);
    setLocation(readLocation());
  }, []);

  return {...location, navigate};
};
