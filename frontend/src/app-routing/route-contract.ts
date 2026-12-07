export type AppView =
  | 'dashboard'
  | 'search'
  | 'alerts'
  | 'map'
  | 'community'
  | 'news'
  | 'statistics'
  | 'impact'
  | 'spotlight'
  | 'participate'
  | 'widget'
  | 'display'
  | 'flyer'
  | 'shares'
  | 'accessibility'
  | 'about-data'
  | 'transparency'
  | 'public-reports'
  | 'profile'
  | 'reports'
  | 'admin'
  | 'report'
  | 'privacy';

export interface AppLocation {
  pathname: string;
  search: string;
}

const TRACKING_PARAM = /^(?:utm_.+|gclid|fbclid|msclkid)$/i;

export const stripInternalTrackingParams = (search: string): string => {
  const params = new URLSearchParams(search);
  Array.from(params.keys()).forEach((key) => { if (TRACKING_PARAM.test(key)) params.delete(key); });
  const normalized = params.toString();
  return normalized ? `?${normalized}` : '';
};

const normalizePathname = (pathname: string) => pathname.replace(/\/+$/, '') || '/';

export const getViewFromAppLocation = ({ pathname, search }: AppLocation): AppView => {
  const normalizedPathname = normalizePathname(pathname);
  const legacyView = new URLSearchParams(search).get('view');

  if (normalizedPathname === '/spotlight') return 'spotlight';
  if (normalizedPathname === '/participate') return 'participate';
  if (normalizedPathname === '/participate/widget') return 'widget';
  if (normalizedPathname === '/display') return 'display';
  if (normalizedPathname === '/flyer') return 'flyer';
  if (normalizedPathname === '/shares') return 'shares';
  if (normalizedPathname === '/accessibility') return 'accessibility';

  if (normalizedPathname === '/search' || legacyView === 'search') return 'search';
  if (normalizedPathname === '/alerts' || legacyView === 'alerts') return 'alerts';
  if (normalizedPathname === '/statistics' || legacyView === 'statistics') return 'statistics';
  if (normalizedPathname === '/impact' || legacyView === 'impact') return 'impact';
  if (normalizedPathname === '/about/transparency') return 'transparency';
  if (normalizedPathname === '/about/data' || legacyView === 'about-data') return 'about-data';
  if (normalizedPathname === '/reports/public' || legacyView === 'public-reports') return 'public-reports';
  if (normalizedPathname === '/profile' || legacyView === 'profile') return 'profile';
  if (normalizedPathname === '/reports' || legacyView === 'reports') return 'reports';
  if (normalizedPathname === '/reports/new' || legacyView === 'report') return 'report';
  if (normalizedPathname === '/privacy') return 'privacy';
  if (normalizedPathname === '/admin' || normalizedPathname.startsWith('/admin/')) return 'admin';
  if (normalizedPathname === '/community' || legacyView === 'community') return 'community';
  if (normalizedPathname === '/news' || legacyView === 'news') return 'news';
  if (normalizedPathname === '/map' || legacyView === 'map') return 'map';
  return 'dashboard';
};

export const getViewFromLocation = (): AppView => {
  if (typeof window === 'undefined') return 'dashboard';
  return getViewFromAppLocation(window.location);
};

export const getPathForView = (view: AppView, personId?: string, itemId?: string) => {
  if (view === 'transparency') return '/about/transparency';
  if (view === 'widget') return '/participate/widget';
  const path = view === 'dashboard' ? '/' : view === 'report' ? '/reports/new' : view === 'public-reports' ? '/reports/public' : view === 'about-data' ? '/about/data' : `/${view}`;

  if (view === 'community' && itemId && !personId) return `/community?itemId=${encodeURIComponent(itemId)}`;
  if (personId && (view === 'map' || view === 'community' || view === 'report' || view === 'flyer' || view === 'alerts')) {
    const itemQuery = view === 'community' && itemId ? `&itemId=${encodeURIComponent(itemId)}` : '';
    return `${path}?personId=${encodeURIComponent(personId)}${itemQuery}`;
  }
  if (personId && view === 'news') {
    return `${path}?articleId=${encodeURIComponent(personId)}`;
  }
  return path;
};
