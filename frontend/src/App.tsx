import { hasPrivateInput } from './features/search/use-search-state';
import { trackConversion } from './services/conversions';
import './styles/components/app-notices.css';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Plus, FileText } from 'lucide-react';
import EmergencyMap from './components/DeferredEmergencyMap';
import Sidebar from './components/Sidebar';
import FilterPanel from './components/FilterPanel';
import LoginModal from './components/LoginModal';
import AnnouncementBanner from './components/AnnouncementBanner';
import AnnouncementPopup from './components/AnnouncementPopup';
import { useEmergencyStore } from './stores/emergencyStore';
import { ToastContainer, toast } from 'react-toastify';
import { onAuthChange, logout as firebaseLogout } from './services/firebase';
import { EMPTY_ADMIN_ROLES, getAdminRoles, hasAnyAdminRole } from './utils/adminUtils';
import type { AdminRoles } from './utils/adminUtils';
import { getBannerAnnouncements, getPopupAnnouncements } from './services/announcementService';
import type { User } from 'firebase/auth';
import type { Announcement } from './types/announcement';
import 'react-toastify/dist/ReactToastify.css';
import { onForegroundMessage } from './services/firebaseMessaging';
import { detachFcmToken, getLocalTokenState } from './services/userTokenService';
import { usePushNotifications, PUSH_PROMPT_STORAGE_KEY } from './hooks/usePushNotifications';
import { useApiData } from './hooks/useApiData';
import { getRegionStatsUpdateInfo } from './services/regionStatsService';
import { logCustomEvent, logLoginEvent, logLogoutEvent } from './services/analyticsService';
import { logger } from './utils/logger';
import { clearLegacyPrivateCache, cacheAnnouncements } from './utils/offlineCache';
import { hasUndismissedPopupForToday } from './utils/announcementPopupStorage';
import type { MissingPersonType } from './types';
import { useActiveSessionTracker } from './hooks/useActiveSessionTracker';
import { DesktopGridView } from './components/DesktopGridView';
import DashboardHome from './components/DashboardHome';
import CommunityFeed from './components/CommunityFeed';
import PageShell from './components/PageShell';
import ServiceAccessPanel from './components/layout/ServiceAccessPanel';
import NewsPage from './components/news/NewsPage';
import { useNewsFeed } from './hooks/useNewsFeed';
import { getPathForView, getViewFromLocation, stripInternalTrackingParams } from './app-routing/route-contract';
import publicMetadata from './app-routing/public-metadata.json';
import type { AppView } from './app-routing/route-contract';
import { useUiFeatureFlags } from './hooks/useUiFeatureFlags';
import EmergencySiteAlert from './components/alerts/EmergencySiteAlert';
import MobileNavigation from './components/layout/MobileNavigation';
import SearchPage from './features/search/SearchPage';
import ExplorePage from './features/explore/ExplorePage';
import { EXPLORE_NAVIGATION } from './features/explore/use-explore-state';
import { allTypes } from './features/explore/explore-cases';
import DashboardPersonalizationPanel from './features/dashboard/DashboardPersonalizationPanel';
import { useSiteBanners } from './hooks/useSiteBanners';
import PrivacyPolicyPage from './features/privacy/PrivacyPolicyPage';
import GlobalHeader from './components/layout/GlobalHeader';
import ShareHistory, {ShareNotice} from './features/shares/ShareHistory';
import {AccessibilityPage, SimpleHome, useAccessibility} from './features/accessibility/Accessibility';
import PublicReportsPage from './features/reports/PublicReportsPage';
import type {StatisticsCategoryKey} from './features/statistics/types';
import TransparencyPage from './features/about/TransparencyPage';
import PublicDataAboutPage from './features/about/PublicDataAboutPage';

const AdminDashboard = React.lazy(() => import('./components/AdminDashboard'));
const StatisticsModal = React.lazy(() => import('./components/StatisticsModal'));
const ReportsModerationV2 = React.lazy(() => import('./features/admin/reports/ReportsModerationV2'));
const BannerOperationsV2 = React.lazy(() => import('./features/admin/banners/BannerOperationsV2'));
const PublicDataOperations = React.lazy(() => import('./features/admin/public-data/PublicDataOperations'));
const PublicStatisticsPage = React.lazy(() => import('./features/statistics/PublicStatisticsPage'));
const PublicImpactPage = React.lazy(() => import('./features/impact/PublicImpactPage'));
const ParticipationPage = React.lazy(() => import('./features/display/ParticipationPage'));
const Spotlight = React.lazy(() => import('./features/display/Spotlight'));
const BoardPage = React.lazy(() => import('./features/display/BoardPage'));
const FlyerPage = React.lazy(() => import('./features/flyer/FlyerPage'));
const ProfileHubPage = React.lazy(() => import('./features/profile/ProfileHubPage'));
const UserProfileModal = React.lazy(() => import('./components/UserProfileModal'));
const ReportWizard = React.lazy(() => import('./features/reports/ReportWizard'));
const OwnReportsPage = React.lazy(() => import('./features/reports/OwnReportsPage'));
const AlertSubscriptionsPage = React.lazy(() => import('./features/alerts/AlertSubscriptionsPage'));

const GRID_VIEW_PREF_KEY = 'missing_person_desktop_grid_view';
const INSTALL_PROMPT_DISMISSED_KEY = 'missing_person_install_prompt_snooze_until';
const INSTALL_PROMPT_SNOOZE_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

function App() {
  // The TV opens its own document, without portal subscriptions, banners or modals.
  if (getViewFromLocation() === 'display') {
    return <React.Suspense fallback={<p role="status">게시판을 준비하고 있습니다.</p>}><BoardPage /></React.Suspense>;
  }
  return <PortalApp />;
}

function PortalApp() {
  const accessibility = useAccessibility();
  const [activeView, setActiveView] = useState<AppView>(getViewFromLocation);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRoles, setAdminRoles] = useState<AdminRoles>(EMPTY_ADMIN_ROLES);
  const alertsEnabled = true;
  const [currentAnnouncementIndex, setCurrentAnnouncementIndex] = useState(0);
  const [bannerAnnouncements, setBannerAnnouncements] = useState<Announcement[]>([]);
  const [popupAnnouncements, setPopupAnnouncements] = useState<Announcement[]>([]);
  const [showPopup, setShowPopup] = useState(false);
  const pushPromptToastRef = useRef<React.ReactText | null>(null);
  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const installToastRef = useRef<React.ReactText | null>(null);
  const swUpdateRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const swUpdateToastRef = useRef<React.ReactText | null>(null);
  const swRefreshingRef = useRef(false);
  const shareTargetHandledRef = useRef(false);
  const [statsUpdatedAt, setStatsUpdatedAt] = useState<number | undefined>(undefined);
  const [showGridView, setShowGridView] = useState(false);
  const [communityPersonId, setCommunityPersonId] = useState<string | null>(null);
  const [communityWriting, setCommunityWriting] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'write'
  );
  const [communityItemId, setCommunityItemId] = useState<string | null>(null);
  const dashboardNews = useNewsFeed({ limit: 5, enabled: activeView === 'dashboard' });
  const { flags: uiFlags, loading: flagsLoading, unavailable: flagsUnavailable } = useUiFeatureFlags();
  const caseSourceTraceEnabled = uiFlags.case_source_trace_enabled || process.env.REACT_APP_CASE_SOURCE_TRACE_ENABLED === 'true';
  const publicStatisticsEnabled = uiFlags.public_statistics_enabled || process.env.REACT_APP_PUBLIC_STATISTICS_ENABLED === 'true';
  const publicImpactEnabled = uiFlags.public_impact_enabled || process.env.REACT_APP_PUBLIC_IMPACT_ENABLED === 'true';
  const publicDataAdminEnabled = uiFlags.public_data_admin_enabled || process.env.REACT_APP_PUBLIC_DATA_ADMIN_ENABLED === 'true';
  const siteBanners = useSiteBanners(uiFlags.emergency_banner_v2_enabled);

  const { hasLoadedPersons, isConnected, totalCount: missingPersonTotalCount, capped: missingPersonSnapshotCapped } = useApiData();
  useActiveSessionTracker(Boolean(currentUser));

  const missingPersons = useEmergencyStore(state => state.missingPersons);
  const filteredPersons = useEmergencyStore(state => state.getFilteredPersons());
  const setSelectedPersonId = useEmergencyStore(state => state.setSelectedPersonId);
  const setHoveredPersonId = useEmergencyStore(state => state.setHoveredPersonId);
  const updateFilters = useEmergencyStore(state => state.updateFilters);
  const newPersonAlerts = useEmergencyStore(state => state.newPersonAlerts);
  const shiftNewPersonAlert = useEmergencyStore(state => state.shiftNewPersonAlert);

  const {
    status: pushStatus,
    isProcessing: isPushProcessing,
    enablePush,
    disablePush,
    syncExistingToken
  } = usePushNotifications(currentUser);
  const [pendingPersonId, setPendingPersonId] = useState<string | null>(null);
  const pendingPersonReasonRef = useRef<'deeplink' | 'notification' | null>(null);
  const newAlertProcessingRef = useRef(false);
  const activeAlertToastIdRef = useRef<React.ReactText | null>(null);
  const alertsEnabledRef = useRef(alertsEnabled);
  const newPersonAlertCount = newPersonAlerts.length;
  const emergencyAnnouncement = useMemo(() => siteBanners.find((banner) => banner.kind === 'emergency'), [siteBanners]);
  const informationBannerAnnouncements = useMemo(
    () => bannerAnnouncements.filter((announcement) => announcement.kind !== 'emergency'),
    [bannerAnnouncements]
  );

  const navigateTo = useCallback((view: AppView, personId?: string, replace = false, itemId?: string, writing = false) => {
    const path = getPathForView(view, personId, itemId);
    const nextUrl = writing ? path + (path.includes('?') ? '&' : '?') + 'mode=write' : path;
    setCommunityWriting(view === 'community' && writing);
    if (typeof window !== 'undefined') {
      const method = replace ? 'replaceState' : 'pushState';
      const visit = view === 'community' && window.location.pathname === '/community'
        ? window.history.state?.portalVisit : undefined;
      window.history[method](visit ? { portalVisit: visit } : {}, document.title, nextUrl);
      if (view === 'map') window.dispatchEvent(new Event(EXPLORE_NAVIGATION));
    }
    setCommunityPersonId(view === 'community' ? personId || null : null);
    setCommunityItemId(view === 'community' ? itemId || null : null);
    setActiveView(view);
  }, []);

  const statsUpdatedLabel = useMemo(() => {
    if (!statsUpdatedAt) {
      return undefined;
    }
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        dateStyle: 'short',
        timeStyle: 'short',
        hour12: false
      }).format(new Date(statsUpdatedAt));
    } catch (error) {
      logger.warn('통계 업데이트 시각 포맷 실패', error);
      return undefined;
    }
  }, [statsUpdatedAt]);

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncLocation = () => {
      const nextView = getViewFromLocation();
      const params = new URLSearchParams(window.location.search);
      setActiveView(nextView);
      setCommunityWriting(nextView === 'community' && params.get('mode') === 'write');
      setCommunityPersonId(nextView === 'community' ? params.get('personId') : null);
      setCommunityItemId(nextView === 'community' ? params.get('itemId') : null);
      const personId = params.get('personId');
      if (personId && (nextView === 'map' || nextView === 'community')) {
        setPendingPersonId(personId);
        pendingPersonReasonRef.current = 'deeplink';
      }
    };

    syncLocation();
    window.addEventListener('popstate', syncLocation);
    return () => window.removeEventListener('popstate', syncLocation);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('utm_source') !== 'organic' || params.get('utm_medium') !== 'seo') return;
    try {
      if (sessionStorage.getItem('seo_landing')) return;
      sessionStorage.setItem('seo_landing', '1');
    } catch { /* Storage can be unavailable. */ }
    logCustomEvent('seo_app_landing');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cleanSearch = stripInternalTrackingParams(window.location.search);
    if (cleanSearch === window.location.search) return;
    const cleanUrl = `${window.location.pathname}${cleanSearch}${window.location.hash}`;
    window.history.replaceState(window.history.state, document.title, cleanUrl);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const hasFunctionalState = typeof window !== 'undefined' && window.location.search.length > 0;
    const indexableView = activeView === 'dashboard' || activeView === 'map' || activeView === 'about-data' || activeView === 'transparency'
      || (activeView === 'alerts' && !currentUser)
      || (activeView === 'statistics' && publicStatisticsEnabled)
      || (activeView === 'impact' && publicImpactEnabled);
    const indexable = indexableView && !hasFunctionalState;
    const canonicalPath = getPathForView(activeView).split('?')[0];
    const titles: Partial<Record<AppView, string>> = {
      search: '실종자 통합 검색 | MissingAlert',
      reports: '내 제보 | MissingAlert',
      report: '안전한 제보 접수 | MissingAlert',
      admin: '운영자 검토 | MissingAlert',
      profile: '내 정보 | MissingAlert',
      privacy: '개인정보 처리방침 | MissingAlert',
      spotlight: '장기 실종자 | MissingAlert',
      participate: '시민 참여 | MissingAlert',
      widget: '홈페이지 위젯 만들기 | MissingAlert',
      flyer: 'QR 전단지 | MissingAlert',
      shares: '공유 내역 | MissingAlert',
      accessibility: '화면·음성 설정 | MissingAlert',
    };
    const metadata = publicMetadata[canonicalPath as keyof typeof publicMetadata];
    document.title = metadata?.title || titles[activeView] || 'MissingAlert';
    const description = metadata?.description || 'MissingAlert에서 경찰청 공개정보 기반 실종자 현황과 안전한 제보 경로를 확인하세요.';
    const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    descriptionMeta?.setAttribute('content', description);
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    robots?.setAttribute('content', indexable ? 'index,follow,max-image-preview:large' : 'noindex,follow,noarchive');
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical?.href && new URL(canonical.href).pathname !== canonicalPath) document.getElementById('public-page-schema')?.remove();
    canonical?.setAttribute('href', `https://missingalert.kr${canonicalPath}`);
    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    const ogDescription = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    const ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    const socialTitle = activeView === 'dashboard' ? publicMetadata['/'].ogTitle : document.title;
    ogTitle?.setAttribute('content', socialTitle);
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', socialTitle);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description);
    ogDescription?.setAttribute('content', description);
    ogUrl?.setAttribute('content', `https://missingalert.kr${canonicalPath}`);
  }, [activeView, currentUser, publicImpactEnabled, publicStatisticsEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const stored = window.localStorage.getItem(GRID_VIEW_PREF_KEY);
    if (stored === 'true') {
      const isDesktop = window.matchMedia('(min-width: 768px)').matches;
      if (isDesktop) {
        setShowGridView(true);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const isDesktop = window.matchMedia('(min-width: 768px)').matches;
    if (!isDesktop && !showGridView) {
      return;
    }
    window.localStorage.setItem(GRID_VIEW_PREF_KEY, showGridView ? 'true' : 'false');
  }, [showGridView]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    const handleChange = () => {
      if (!mediaQuery.matches) {
        setShowGridView(false);
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    handleChange();
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  useEffect(clearLegacyPrivateCache, []);

  useEffect(() => {
    if (!pendingPersonId) {
      return;
    }

    const target = missingPersons.find((person) => person.id === pendingPersonId);
    if (!target) {
      return;
    }

    setSelectedPersonId(target.id);
    setHoveredPersonId(target.id);

    if (pendingPersonReasonRef.current === 'notification') {
      toast.info(
        <div className="c-app-surface-d08feb79" >
          <strong className="c-app-surface-8ada2de8" >새로운 실종자 알림</strong>
          <span className="c-app-surface-4bf9a962" >
            {target.name}님의 상세 정보를 열었습니다.
          </span>
        </div>,
        { autoClose: 4000, position: 'bottom-right' }
      );
    }

    // The route owns personId. A delayed lookup must never erase a newer selection.
    pendingPersonReasonRef.current = null;
    setPendingPersonId(null);
  }, [pendingPersonId, missingPersons, setSelectedPersonId, setHoveredPersonId]);

  useEffect(() => {
    if (shareTargetHandledRef.current || typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('share-target') !== '1') {
      return;
    }

    shareTargetHandledRef.current = true;
    const sharedTitle = params.get('title');
    const sharedText = params.get('text');
    const sharedUrl = params.get('url');

    toast.info(
      <div className="c-app-surface-d08feb79" >
        <span className="c-app-surface-4bf9a962" >공유 받은 정보를 제보로 남기시겠어요?</span>
        {sharedTitle && <strong className="c-app-surface-05854e51" >{sharedTitle}</strong>}
        {sharedText && <span className="c-app-surface-45f67cc9" >{sharedText}</span>}
        {sharedUrl && (
          <a
            href={sharedUrl}
            className="c-app-surface-c54e4c67"
            target="_blank"
            rel="noreferrer"
          >
            {sharedUrl}
          </a>
        )}
      </div>,
      { autoClose: 6000, position: 'bottom-right' }
    );

    if (currentUser) {
      navigateTo('report');
    } else {
      setShowLoginModal(true);
    }

    if (window.history && window.history.replaceState) {
      const cleanUrl = window.location.origin + window.location.pathname + window.location.hash;
      window.history.replaceState({}, document.title, cleanUrl);
    }
  }, [currentUser, navigateTo]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const { data } = event;
      if (!data || typeof data !== 'object') {
        return;
      }

      const clicked = data.messageType === 'notification-clicked' ? data.data :
        data.type === 'OPEN_MISSING_PERSON' ? data.payload : null;
      if (clicked && (clicked.link === '/shares' || clicked.url === '/shares')) {
        navigateTo('shares');
        return;
      }
      if (data.type === 'OPEN_MISSING_PERSON') {
        const payload = data.payload || {};
        if (payload.intent === 'community-reply') {
          navigateTo(
            'community',
            typeof payload.missingPersonId === 'string' ? payload.missingPersonId : undefined,
            false,
            typeof payload.replyCommentId === 'string' ? payload.replyCommentId : typeof payload.commentId === 'string' ? payload.commentId : undefined
          );
          return;
        }
        const candidateId =
          (typeof payload.missingPersonId === 'string' && payload.missingPersonId.trim().length > 0
            ? payload.missingPersonId
            : typeof payload.id === 'string'
            ? payload.id
            : null);

        if (candidateId) {
          setPendingPersonId(candidateId);
          pendingPersonReasonRef.current = 'notification';

          navigateTo('map', candidateId);
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
    };
  }, [navigateTo]);

  const processNewPersonAlerts = useCallback(() => {
    if (!alertsEnabledRef.current) {
      return;
    }

    if (newAlertProcessingRef.current) {
      return;
    }

    const nextAlert = shiftNewPersonAlert();
    if (!nextAlert || !Array.isArray(nextAlert.persons) || nextAlert.persons.length === 0) {
      return;
    }

    newAlertProcessingRef.current = true;
    const persons = nextAlert.persons;
    const topPersons = persons.slice(0, 3);
    const extraCount = Math.max(0, persons.length - topPersons.length);
    const primaryPerson = topPersons[0];

    let toastId: React.ReactText;

    const handleSelectPerson = (personId?: string) => {
      if (!personId) {
        return;
      }
      setSelectedPersonId(personId);
      setHoveredPersonId(personId);
      navigateTo('map', personId);
      toast.dismiss(toastId);
    };

    const handleDismiss = () => {
      toast.dismiss(toastId);
    };

    toastId = toast.info(
      <div className="c-app-surface-90543b1c" >
        <div className="c-app-surface-d1396f2d" >
          {persons.length === 1
            ? '새로운 실종자 제보가 도착했습니다.'
            : `새로운 실종자 ${persons.length}건이 업데이트되었습니다.`}
        </div>
        <div className="c-app-surface-d08feb79" >
          {topPersons.map((person) => (
            <div
              key={person.id}
              className="c-app-surface-d2a150dd"
            >
              <span className="c-app-surface-21a1be8a" >{person.name}</span>
              <span className="c-app-surface-a47a96e7" >
                {person.location?.address || '위치 미상'}
              </span>
            </div>
          ))}
          {extraCount > 0 && (
            <div className="c-app-surface-947e6105" >
              외 {extraCount}건의 실종 정보가 추가되었습니다.
            </div>
          )}
        </div>
        <div className="c-app-surface-b7fb32e1" >
          {primaryPerson && (
            <button
              type="button"
              onClick={() => handleSelectPerson(primaryPerson.id)}
              className="c-app-surface-c4fabd34"
            >
              지도에서 보기
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="c-app-surface-d62b6498"
          >
            닫기
          </button>
        </div>
      </div>,
      {
        position: 'top-center',
        autoClose: 10000,
        closeOnClick: false,
        pauseOnHover: true,
        hideProgressBar: false,
        onClose: () => {
          activeAlertToastIdRef.current = null;
          newAlertProcessingRef.current = false;
          setTimeout(() => {
            if (alertsEnabledRef.current) {
              processNewPersonAlerts();
            }
          }, 200);
        }
      }
    );

    activeAlertToastIdRef.current = toastId;
  }, [shiftNewPersonAlert, setSelectedPersonId, setHoveredPersonId, navigateTo]);

  useEffect(() => {
    if (!alertsEnabled) {
      if (activeAlertToastIdRef.current) {
        toast.dismiss(activeAlertToastIdRef.current);
        activeAlertToastIdRef.current = null;
      }
      newAlertProcessingRef.current = false;
      return;
    }
    processNewPersonAlerts();
  }, [alertsEnabled, newPersonAlertCount, processNewPersonAlerts]);

  const handleEnablePush = useCallback(async () => {
    try {
      const result = await enablePush();
      if (result.status === 'enabled') {
        toast.success('푸시 알림이 활성화되었습니다', { autoClose: 4000 });
      } else if (result.status === 'blocked') {
        toast.warning('브라우저 알림이 차단되어 있습니다. 설정에서 허용한 뒤 다시 시도해주세요.');
      }
    } catch (error: any) {
      logger.error('푸시 알림 설정 실패:', error);
      toast.error(error?.message || '푸시 알림 설정 중 오류가 발생했습니다');
    } finally {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(PUSH_PROMPT_STORAGE_KEY, 'true');
      }
      if (pushPromptToastRef.current) {
        toast.dismiss(pushPromptToastRef.current);
        pushPromptToastRef.current = null;
      }
    }
  }, [enablePush]);

  const dismissPushPrompt = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PUSH_PROMPT_STORAGE_KEY, 'true');
    }
    if (pushPromptToastRef.current) {
      toast.dismiss(pushPromptToastRef.current);
      pushPromptToastRef.current = null;
    }
  }, []);

  const dismissInstallPrompt = useCallback((reason?: 'later' | 'auto') => {
    if (typeof window !== 'undefined' && reason === 'later') {
      const snoozeUntil = Date.now() + INSTALL_PROMPT_SNOOZE_DURATION_MS;
      window.localStorage.setItem(INSTALL_PROMPT_DISMISSED_KEY, String(snoozeUntil));
    }
    if (installToastRef.current && toast.isActive(installToastRef.current)) {
      toast.dismiss(installToastRef.current);
    }
    installToastRef.current = null;
    if (reason !== 'later') {
      installPromptRef.current = null;
    }
  }, []);

  const handleInstallApp = useCallback(async () => {
    try {
      const promptEvent = installPromptRef.current;
      if (!promptEvent) {
        toast.info('브라우저 메뉴에서 "홈 화면에 추가"를 선택해 설치할 수 있습니다.', { autoClose: 4000 });
        return;
      }
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        toast.success('앱 설치를 시작합니다.', { autoClose: 3500 });
      } else {
        toast.info('언제든지 앱 메뉴에서 다시 설치할 수 있습니다.', { autoClose: 3500 });
      }
    } catch (error) {
      logger.warn('앱 설치 프롬프트 표시 실패', error);
      toast.error('앱 설치 프롬프트를 여는 동안 문제가 발생했습니다.');
    } finally {
      dismissInstallPrompt();
    }
  }, [dismissInstallPrompt]);

  const requestServiceWorkerUpdate = useCallback(() => {
    const registration = swUpdateRegistrationRef.current;
    if (!registration || !registration.waiting) {
      toast.info('현재 적용할 업데이트가 없습니다.', { autoClose: 3000 });
      return;
    }
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    if (swUpdateToastRef.current && toast.isActive(swUpdateToastRef.current)) {
      toast.update(swUpdateToastRef.current, {
        render: '새로운 버전을 적용하는 중입니다...',
        autoClose: 2000
      });
    } else {
      toast.info('새로운 버전을 적용하는 중입니다...', { autoClose: 2000 });
    }
  }, []);

  useEffect(() => {
    const isInstallPromptSnoozed = () => {
      if (typeof window === 'undefined') {
        return false;
      }
      const stored = window.localStorage.getItem(INSTALL_PROMPT_DISMISSED_KEY);
      if (!stored) {
        return false;
      }
      const snoozeUntil = Number.parseInt(stored, 10);
      if (!Number.isFinite(snoozeUntil)) {
        window.localStorage.removeItem(INSTALL_PROMPT_DISMISSED_KEY);
        return false;
      }
      if (snoozeUntil > Date.now()) {
        return true;
      }
      window.localStorage.removeItem(INSTALL_PROMPT_DISMISSED_KEY);
      return false;
    };

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      installPromptRef.current = event as BeforeInstallPromptEvent;
      if (isInstallPromptSnoozed()) {
        return;
      }

      if (installToastRef.current && toast.isActive(installToastRef.current)) {
        toast.dismiss(installToastRef.current);
      }
      installToastRef.current = toast.info(
        <div className="c-app-surface-a4aea48c" >
          <span className="c-app-surface-4bf9a962" >
            앱을 홈 화면에 설치해 오프라인에서도 빠르게 접근할 수 있습니다.
          </span>
          <div className="c-app-surface-71b76f5d" >
            <button
              onClick={() => dismissInstallPrompt('later')}
              className="c-app-surface-53eecc73"
            >
              나중에
            </button>
            <button
              onClick={handleInstallApp}
              className="c-app-surface-caccdd23"
            >
              설치하기
            </button>
          </div>
        </div>,
        {
          position: 'bottom-right',
          autoClose: false,
          closeOnClick: false
        }
      );
    };

    const handleOfficialClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href="tel:112"], a[href="tel:182"]')) {
        trackConversion('official_report_click');
      }
    };
    document.addEventListener('click', handleOfficialClick, true);

    const handleAppInstalled = () => {
      trackConversion('pwa_install');
      dismissInstallPrompt();
      toast.success('🎉 앱이 홈 화면에 추가되었습니다!', { autoClose: 4000 });
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt as EventListener);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt as EventListener);
      document.removeEventListener('click', handleOfficialClick, true);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [handleInstallApp, dismissInstallPrompt]);

  useEffect(() => {
    const handleUpdateAvailable = (event: Event) => {
      const registration = (event as CustomEvent<ServiceWorkerRegistration>).detail;
      swUpdateRegistrationRef.current = registration;
      if (swUpdateToastRef.current && toast.isActive(swUpdateToastRef.current)) {
        toast.dismiss(swUpdateToastRef.current);
      }
      swUpdateToastRef.current = toast.info(
        <div className="c-app-surface-a4aea48c" >
          <span className="c-app-surface-4bf9a962" >
            새로운 버전이 준비되었습니다. 업데이트하면 최신 데이터를 바로 받을 수 있습니다.
          </span>
          <div className="c-app-surface-71b76f5d" >
            <button
              onClick={() => {
                if (swUpdateToastRef.current && toast.isActive(swUpdateToastRef.current)) {
                  toast.dismiss(swUpdateToastRef.current);
                  swUpdateToastRef.current = null;
                }
              }}
              className="c-app-surface-53eecc73"
            >
              나중에
            </button>
            <button
              onClick={requestServiceWorkerUpdate}
              className="c-app-surface-caccdd23"
            >
              지금 업데이트
            </button>
          </div>
        </div>,
        {
          position: 'bottom-right',
          autoClose: false,
          closeOnClick: false
        }
      );
    };

    const handleReady = () => {
      if (swUpdateToastRef.current && toast.isActive(swUpdateToastRef.current)) {
        toast.dismiss(swUpdateToastRef.current);
        swUpdateToastRef.current = null;
      }
      toast.success('✅ 오프라인 모드가 준비되었습니다.', { autoClose: 3500 });
    };

    window.addEventListener('pwaUpdateAvailable', handleUpdateAvailable as EventListener);
    window.addEventListener('pwaReady', handleReady);

    return () => {
      window.removeEventListener('pwaUpdateAvailable', handleUpdateAvailable as EventListener);
      window.removeEventListener('pwaReady', handleReady);
    };
  }, [requestServiceWorkerUpdate]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) {
      return;
    }

    const handleControllerChange = () => {
      if (swRefreshingRef.current) {
        return;
      }
      swRefreshingRef.current = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const loadStatsInfo = async () => {
      try {
        const info = await getRegionStatsUpdateInfo();
        if (!mounted) return;
        setStatsUpdatedAt(info.updatedAt);
      } catch (error) {
        logger.warn('통계 최신 정보 조회 실패', error);
      }
    };

    loadStatsInfo().catch((err) => {
      logger.error('통계 정보 초기 로드 실패', err);
    });
    const interval = window.setInterval(() => {
      loadStatsInfo().catch((err) => {
        logger.error('통계 정보 주기적 로드 실패', err);
      });
    }, 60 * 60 * 1000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  // Firebase 인증 상태 감지
  useEffect(() => {
    let revision = 0;
    const unsubscribe = onAuthChange(async (user) => {
      const currentRevision = ++revision;
      setAdminRoles(EMPTY_ADMIN_ROLES);
      setIsAdmin(false);
      setCurrentUser(user);
      if (user) {
        const roles = await getAdminRoles(user);
        if (currentRevision !== revision) return;
        const adminAccess = hasAnyAdminRole(roles);
        setAdminRoles(roles);
        setIsAdmin(adminAccess);

        logLoginEvent();

        if (adminAccess) {
          toast.success(`🛡️ 관리자 권한으로 로그인되었습니다!`);
        } else {
          toast.success(`환영합니다, ${user.displayName || user.email}님!`);
        }

      }
    });

    return () => {
      revision++;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    onForegroundMessage((payload) => {
      const notification = (payload as any)?.notification;
      if (notification?.title || notification?.body) {
        toast.info(
          <div>
            <div className="c-app-surface-21a1be8a" >{notification.title ?? '실시간 실종자 알림'}</div>
            {notification.body && (
              <div className="c-app-surface-cc4c12ba" >{notification.body}</div>
            )}
            {(payload as any)?.data?.link === '/shares' && <a className="font-bold underline" href="/shares">공유 내역 확인</a>}
          </div>,
          { position: 'bottom-right' }
        );
      }
    }).then((fn) => {
      unsubscribe = fn;
    });

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      if (pushPromptToastRef.current) {
        toast.dismiss(pushPromptToastRef.current);
        pushPromptToastRef.current = null;
      }
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }

    if (pushStatus === 'enabled') {
      window.localStorage.setItem(PUSH_PROMPT_STORAGE_KEY, 'true');
      syncExistingToken()
        .catch((error) => {
          logger.error('FCM 토큰 동기화 실패:', error);
          // 토큰 동기화 실패 시 사용자에게 알림 (선택적)
          // toast.warning('푸시 알림 설정을 확인해주세요');
        });
      return;
    }

    if (pushStatus === 'blocked' || pushStatus === 'off') {
      window.localStorage.setItem(PUSH_PROMPT_STORAGE_KEY, 'true');
      return;
    }

    if (pushStatus !== 'prompt') {
      return;
    }

    const alreadyPrompted = window.localStorage.getItem(PUSH_PROMPT_STORAGE_KEY) === 'true';
    if (alreadyPrompted) {
      return;
    }

    if (!pushPromptToastRef.current || !toast.isActive(pushPromptToastRef.current)) {
      pushPromptToastRef.current = toast.info(
        <div className="c-app-surface-a4aea48c" >
          <span className="c-app-surface-4bf9a962" >
            실시간 실종자 속보를 푸시 알림으로 받아보시겠어요?
          </span>
          <div className="c-app-surface-71b76f5d" >
            <button
              onClick={dismissPushPrompt}
              className="c-app-surface-53eecc73"
            >
              나중에
            </button>
            <button
              onClick={handleEnablePush}
              className="c-app-surface-caccdd23"
            >
              알림 활성화
            </button>
          </div>
        </div>,
        {
          position: 'bottom-right',
          autoClose: false,
          closeOnClick: false,
          closeButton: true,
          pauseOnFocusLoss: false
        }
      );
    }

    return () => {
      if (pushPromptToastRef.current) {
        toast.dismiss(pushPromptToastRef.current);
        pushPromptToastRef.current = null;
      }
    };
  }, [currentUser, pushStatus, syncExistingToken, dismissPushPrompt, handleEnablePush]);

  // Firestore에서 공지사항 불러오기
  useEffect(() => {
    const loadAnnouncements = async () => {
      const [banners, popups] = await Promise.all([
        getBannerAnnouncements(),
        getPopupAnnouncements()
      ]);
      setBannerAnnouncements(banners);
      setPopupAnnouncements(popups);
      setShowPopup(hasUndismissedPopupForToday(popups));
    };

    loadAnnouncements();

    // 5분마다 새로고침
    const interval = setInterval(loadAnnouncements, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (bannerAnnouncements.length === 0 && popupAnnouncements.length === 0) {
      return;
    }
    cacheAnnouncements([...bannerAnnouncements, ...popupAnnouncements]);
  }, [bannerAnnouncements, popupAnnouncements]);

  // 배너 공지사항 자동 슬라이드 (입력 필드에 포커스가 없을 때만)
  useEffect(() => {
    if (bannerAnnouncements.length === 0) return;

    const interval = setInterval(() => {
      const activeElement = document.activeElement;
      const isTyping =
        activeElement instanceof HTMLInputElement ||
        activeElement instanceof HTMLTextAreaElement ||
        (activeElement instanceof HTMLElement && activeElement.getAttribute('contenteditable') === 'true');

      if (isTyping) {
        return;
      }

      setCurrentAnnouncementIndex((prev) => (prev + 1) % bannerAnnouncements.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [bannerAnnouncements.length]);

  const handleLogout = async () => {
    if (currentUser) {
      const localTokenState = getLocalTokenState();
      const tokenToDetach = localTokenState?.token ?? null;
      if (tokenToDetach) {
        try {
          await detachFcmToken(currentUser.uid, tokenToDetach);
        } catch (error) {
          logger.warn('푸시 토큰 해제 실패 (무시 가능):', error);
        }
      }
    }

    logLogoutEvent();

    const result = await firebaseLogout();
    if (result.success) {
      setCurrentUser(null);
      toast.info('로그아웃되었습니다');
    } else {
      toast.error('로그아웃 실패');
    }
  };

  const handleReportClick = (personId?: string) => {
    navigateTo('report', personId);
    if (!currentUser && uiFlags.reporting_flow_v2_enabled && uiFlags.reports_submission_enabled) {
      setShowLoginModal(true);
    }
  };

  const handleOpenStatistics = () => {
    navigateTo('statistics');
  };

  const handleOpenStatisticsCases = useCallback((category?: StatisticsCategoryKey) => {
    const typeByCategory = {
      children: 'missing_child',
      disabled: 'disabled',
      dementia: 'dementia',
      adult: 'runaway',
    } as const;
    updateFilters({types: category ? [typeByCategory[category]] : allTypes, regions: [], timeRange: 'all'});
    setShowSidebar(true);
    navigateTo('map');
  }, [navigateTo, updateFilters]);

  const handleOpenMap = useCallback((personId?: string) => {
    if (personId) {
      setSelectedPersonId(personId);
      setHoveredPersonId(personId);
    }
    setShowSidebar(true);
    navigateTo('map', personId);
  }, [navigateTo, setHoveredPersonId, setSelectedPersonId]);

  const handleOpenFilteredMap = useCallback((filter: {type: MissingPersonType; region?: string; personId?: string}) => {
    updateFilters({types: [filter.type], regions: filter.region ? [filter.region] : [], timeRange: 'all'});
    if (filter.personId) {
      setSelectedPersonId(filter.personId);
      setHoveredPersonId(filter.personId);
    }
    setShowSidebar(true);
    navigateTo('map', filter.personId);
  }, [navigateTo, setHoveredPersonId, setSelectedPersonId, updateFilters]);

  const handleOpenSearch = useCallback((query?: string, region?: string, appearance = false) => {
    const normalizedQuery = query?.trim().slice(0, 80) || '';
    const sensitiveQuery = hasPrivateInput(normalizedQuery, region || '');
    const searchParams = new URLSearchParams();
    if (appearance) searchParams.set('mode', 'appearance');
    if (normalizedQuery && !sensitiveQuery) searchParams.set('q', normalizedQuery);
    if (region && !hasPrivateInput('', region)) searchParams.set('region', region);
    const nextUrl = `/search${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    if (typeof window !== 'undefined') {
      window.history.pushState(sensitiveQuery ? { transientSearchQuery: normalizedQuery } : {}, document.title, nextUrl);
    }
    setCommunityPersonId(null);
    setCommunityItemId(null);
    setActiveView('search');
  }, []);

  const handleOpenCommunity = useCallback((personId?: string, itemId?: string) => {
    navigateTo('community', personId, false, itemId);
  }, [navigateTo]);

  const handleOpenNews = useCallback((articleId?: string) => {
    navigateTo('news', articleId);
  }, [navigateTo]);

  const handleOpenCaseNews = useCallback((personId: string) => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, document.title, `/news?caseId=${encodeURIComponent(personId)}`);
    }
    setCommunityPersonId(null);
    setCommunityItemId(null);
    setActiveView('news');
  }, []);

  const handleOpenRegion = useCallback((region: string) => {
    updateFilters({ regions: [region], types: allTypes, timeRange: 'all' });
    setShowSidebar(true);
    navigateTo('map');
  }, [navigateTo, updateFilters]);

  const handleOpenGrid = useCallback(() => {
    if (uiFlags.unified_explorer_enabled) {
      window.history.pushState({}, document.title, '/map?view=cards');
      setActiveView('map');
      return;
    }
    setShowGridView(true);
  }, [uiFlags.unified_explorer_enabled]);

  const handleOpenPublicReport = useCallback((reportId: string) => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, document.title, `/map?publicReportId=${encodeURIComponent(reportId)}`);
    }
    setCommunityPersonId(null);
    setCommunityItemId(null);
    setActiveView('map');
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-gray-50">
      {uiFlags.emergency_banner_v2_enabled && emergencyAnnouncement && (
        <EmergencySiteAlert announcement={emergencyAnnouncement} />
      )}
      <GlobalHeader
        activeView={activeView}
        currentUser={currentUser}
        isAdmin={isAdmin}
        onNavigate={(view) => navigateTo(view)}
        onReport={() => handleReportClick()}
        onLogin={() => setShowLoginModal(true)}
        onLogout={handleLogout}
        onOpenCommunity={handleOpenCommunity}
      />
      {activeView !== 'shares' && activeView !== 'flyer' && <ShareNotice />}
      {activeView === 'flyer' ? (
        <PageShell view={activeView} title="QR 전단지 만들기" description="게시하기 전에 최신 공개 상태를 확인하세요."><FlyerPage /></PageShell>
      ) : activeView === 'shares' ? (
        <PageShell view={activeView} title="공유 내역" description="공개가 끝난 게시물과 전단지를 확인하세요."><ShareHistory /></PageShell>
      ) : activeView === 'accessibility' ? (
        <PageShell view={activeView} title="화면·음성 설정"><AccessibilityPage {...accessibility} /></PageShell>
      ) : activeView === 'dashboard' && accessibility.options.simple && new URLSearchParams(window.location.search).get('full') !== '1' ? (
        <PageShell view={activeView} title="간편 홈"><SimpleHome /></PageShell>
      ) : activeView === 'dashboard' ? (
        <DashboardHome
          persons={missingPersons}
          hasLoadedPersons={hasLoadedPersons}
          dataError={hasLoadedPersons && !isConnected}
          snapshotTotalCount={missingPersonTotalCount}
          snapshotCapped={missingPersonSnapshotCapped}
          announcements={[...bannerAnnouncements, ...popupAnnouncements]}
          currentUser={currentUser}
          statsUpdatedLabel={statsUpdatedLabel}
          pushStatus={pushStatus}
          newsItems={dashboardNews.items}
          newsLoading={dashboardNews.loading}
          newsError={dashboardNews.error}
          reportMapLayerEnabled={uiFlags.reports_map_layer_enabled}
          nepalFloodStatisticsEnabled={uiFlags.nepal_flood_statistics_enabled}
          onOpenSearch={handleOpenSearch}
          onOpenMap={handleOpenMap}
          onOpenCommunity={handleOpenCommunity}
          onOpenFilteredMap={handleOpenFilteredMap}
          onOpenNews={handleOpenNews}
          onOpenCaseNews={handleOpenCaseNews}
          onRetryNews={dashboardNews.reload}
          onOpenRegion={handleOpenRegion}
          onOpenStatistics={handleOpenStatistics}
          onOpenGrid={handleOpenGrid}
          onOpenReport={handleReportClick}
          onOpenAlerts={() => navigateTo('alerts')}
          onOpenMyReports={() => navigateTo('reports')}
          onOpenPublicReports={() => navigateTo('public-reports')}
          onOpenPublicReportMap={handleOpenPublicReport}
          onOpenLogin={() => setShowLoginModal(true)}
          onOpenProfile={() => navigateTo('profile')}
          onEnablePush={handleEnablePush}
          hideLegacyMobileNav={uiFlags.mobile_nav_v2_enabled}
          personalizationEnabled={uiFlags.dashboard_personalization_enabled}
        />
      ) : activeView === 'spotlight' ? (
        <PageShell view={activeView} title="장기 실종자" description="실종일로부터 1년 이상 지난 공개 사건을 돌아가며 소개합니다. 1년은 이 코너의 선정 기준입니다.">
          <Spotlight />
        </PageShell>
      ) : activeView === 'participate' || activeView === 'widget' ? (
        <PageShell view={activeView} title={activeView === 'widget' ? '홈페이지 위젯 만들기' : '시민 참여'}
          description={activeView === 'widget' ? '지역과 디자인을 고르고 설치 코드를 복사하세요.' : '전단지, 매장 화면, 홈페이지로 수색을 도울 수 있습니다. 로그인 없이 시작하세요.'}>
          <ParticipationPage widget={activeView === 'widget'} />
        </PageShell>
      ) : activeView === 'search' ? (
        <PageShell view={activeView}
          title={uiFlags.unified_search_enabled ? '통합 검색' : '실종자 찾기'}
          description={uiFlags.unified_search_enabled ? '이름, 지역, 옷차림으로 사건과 제보, 뉴스를 찾으세요.' : '이름을 몰라도 기억나는 옷차림과 특징으로 공개 사건을 찾을 수 있습니다.'}
          action={uiFlags.unified_search_enabled ? <button type="button" onClick={() => handleOpenMap()}>전체 지도 보기</button> : undefined}
        >
          <SearchPage enabled={uiFlags.unified_search_enabled} onOpenMap={() => handleOpenMap()} />
        </PageShell>
      ) : activeView === 'map' && uiFlags.unified_explorer_enabled ? (
        <PageShell>
          <ExplorePage persons={filteredPersons} snapshot={missingPersons} loaded={hasLoadedPersons} connected={isConnected} capped={missingPersonSnapshotCapped} reportMapLayerEnabled={uiFlags.reports_map_layer_enabled} onOpenCommunity={handleOpenCommunity} onOpenCaseNews={handleOpenCaseNews} sourceTraceEnabled={caseSourceTraceEnabled} />
        </PageShell>
      ) : activeView === 'public-reports' ? (
        <PageShell view={activeView}
          eyebrow="PUBLIC REPORTS / SAFETY REVIEW"
          title="검토된 사용자 제보"
          description="공개된 목격 정보를 지도와 공식 사건에서 함께 확인하세요."
          action={<button type="button" onClick={() => handleReportClick()}><Plus size={15} />제보하기</button>}
        >
          <PublicReportsPage enabled={uiFlags.reports_public_timeline_enabled && uiFlags.reports_map_layer_enabled} onOpenMap={handleOpenPublicReport} onStartReport={() => handleReportClick()} />
        </PageShell>
      ) : activeView === 'community' ? (
        <PageShell view={activeView}
          title={communityWriting ? '글쓰기' : communityItemId ? undefined : '커뮤니티'}
        >
          <CommunityFeed
            persons={missingPersons}
            currentUser={currentUser}
            initialMissingPersonId={communityPersonId}
            initialItemId={communityItemId}
            writing={communityWriting}
            onNavigate={(id, writing, replace, itemId) => navigateTo('community', id || undefined, replace, itemId, writing)}
            onOpenMap={handleOpenMap}
            onOpenReport={handleReportClick}
            onOpenLogin={() => setShowLoginModal(true)}
          />
        </PageShell>
      ) : activeView === 'news' ? (
        <PageShell view={activeView}
          title="관련 뉴스"
          description="실종 관련 언론 보도와 커뮤니티 소식을 확인하세요."
          action={<button type="button" onClick={() => handleOpenSearch()}>공개 사건 검색</button>}
        >
          <NewsPage />
        </PageShell>
      ) : activeView === 'statistics' ? (
        <PageShell view={activeView}
          eyebrow={publicStatisticsEnabled ? 'OFFICIAL DATA / YEARLY STATISTICS' : undefined}
          title={publicStatisticsEnabled ? publicMetadata['/statistics'].heading : '지역 통계'}
          description={publicStatisticsEnabled ? '연도별 접수·해제·미해제 건수를 비교하세요.' : '기간과 지역별 실종자 현황을 지도와 차트로 확인하세요.'}
          action={<button type="button" onClick={() => handleOpenMap()}>현재 수색 정보</button>}
        >
          {publicStatisticsEnabled
            ? <PublicStatisticsPage onOpenCases={handleOpenStatisticsCases} />
            : <StatisticsModal isOpen onClose={() => navigateTo('dashboard')} isPage />}
        </PageShell>
      ) : activeView === 'impact' ? (
        <PageShell view={activeView}
          eyebrow="PUBLIC IMPACT / TRANSPARENCY"
          title={publicMetadata['/impact'].heading}
          description="승인된 월별 집계만 공개하고, 각 지표의 정의와 한계를 함께 설명합니다."
        >
          {publicImpactEnabled
            ? <PublicImpactPage onOpenMap={() => handleOpenMap()} onOpenStatistics={handleOpenStatistics} />
            : <div className="rounded-none border border-slate-200 bg-white p-8 text-center"><h2 className="text-xl font-bold text-slate-950">공익성과 공개 준비 중</h2><p className="mt-2 text-sm text-slate-600">검증과 운영 승인을 마친 월별 집계부터 순차적으로 공개합니다.</p></div>}
        </PageShell>
      ) : activeView === 'transparency' ? (
        <PageShell view={activeView}
          title={publicMetadata['/about/transparency'].heading}
          description={publicMetadata['/about/transparency'].description}
        >
          <TransparencyPage />
        </PageShell>
      ) : activeView === 'about-data' ? (
        <PageShell view={activeView}
          eyebrow="PUBLIC DATA / METHODOLOGY"
          title={publicMetadata['/about/data'].heading}
          description="공식 원문을 어떻게 확인·정규화·공개하고, 종결 정보와 개인정보를 어떻게 보호하는지 설명합니다."
        >
          <PublicDataAboutPage onOpenMap={() => handleOpenMap()} onOpenStatistics={handleOpenStatistics} onOpenImpact={() => navigateTo('impact')} />
        </PageShell>
      ) : activeView === 'profile' || activeView === 'reports' || activeView === 'alerts' ? (
        <PageShell view={activeView}
          title={activeView === 'reports' ? '내 제보' : activeView === 'alerts' ? publicMetadata['/alerts'].heading : '내 프로필'}
          description={activeView === 'alerts' ? '관심 지역과 사건을 선택하고 이 기기의 알림 수신 여부를 관리하세요.' : '내 정보, 제보 처리 상태와 관심 알림을 한곳에서 관리하세요.'}
        >
          <ProfileHubPage activeSection={activeView} onNavigate={(section) => navigateTo(section)}>
            {activeView === 'alerts' ? (
              currentUser ? <AlertSubscriptionsPage key={currentUser.uid} pushStatus={pushStatus} pushProcessing={isPushProcessing} enablePush={enablePush} disablePush={disablePush} /> : (
                <>
                  <ServiceAccessPanel title="내 지역 실종 알림 설정" description="로그인 후 관심 지역이나 사건을 선택하세요. 알림을 받을 기기에서 푸시 권한을 허용하고 설정을 저장해 주세요."
                    guidanceTitle="알림을 받으려면"
                    features={['관심 지역을 최대 5개까지 선택할 수 있습니다.', '야간 수신 시간을 조정하거나 푸시를 끌 수 있습니다.', '발송이 중지된 기간에는 설정만 저장됩니다. 로그인 후 발송 상태를 확인하세요.']}
                    action={<button type="button" onClick={() => setShowLoginModal(true)} className="c-button">로그인하고 알림 설정</button>} />
                  <section className="mt-5 space-y-2 leading-7">
                    <h3 className="font-bold">경찰 실종경보문자와 어떻게 다른가요?</h3>
                    <p>MissingAlert는 공개 정보를 바탕으로 관심 지역과 사건의 앱·브라우저 알림을 제공합니다. 경찰의 경보문자 수신 설정에는 영향을 주지 않으며, 정보 갱신이나 기기 상태에 따라 알림이 늦어질 수 있습니다.</p>
                    <nav aria-label="공개 정보 확인" className="flex flex-wrap gap-x-5 font-bold underline">
                      <a className="py-2" href="/guide/missing-alert-message">실종경보문자 확인 방법</a>
                      <a className="py-2" href="/missing/recent">최근 실종자 조회</a>
                    </nav>
                  </section>
                </>
              )
            ) : activeView === 'reports' ? (
              currentUser ? (uiFlags.reporting_flow_v2_enabled ? <OwnReportsPage key={currentUser.uid} mediaEnabled={uiFlags.reports_media_enabled} submissionEnabled={uiFlags.reports_submission_enabled} /> : (
              <div className="rounded-none border border-amber-200 bg-amber-50 p-8 text-center ">
                <FileText className="mx-auto text-amber-800" size={44} />
                <h2 className="mt-4 text-xl font-bold text-slate-950">제보 시스템 전환 준비 중</h2>
                <p className="mt-2 text-sm text-slate-600">기존 제보 경로는 개인정보 보호를 위해 종료되었습니다. 안전한 신규 제보 시스템이 활성화되면 이곳에서 처리 상태를 확인할 수 있습니다.</p>
              </div>
              )) : (
                <ServiceAccessPanel title="로그인이 필요합니다" description="내 제보를 확인하려면 로그인해주세요." features={['접수 번호와 처리 상태 확인', '제출한 내용 다시 보기', '추가정보 요청 확인·응답']} action={<button type="button" onClick={() => setShowLoginModal(true)} className="c-button">로그인</button>} />
              )
            ) : currentUser ? (
              <>{uiFlags.dashboard_personalization_enabled && <DashboardPersonalizationPanel user={currentUser} />}<UserProfileModal isOpen onClose={() => navigateTo('dashboard')} isPage /></>
            ) : (
              <ServiceAccessPanel title="로그인이 필요합니다" description="내 정보를 관리하려면 로그인해주세요." features={['계정과 인증 정보 관리', '접수한 제보 확인', '관심 알림 설정']} action={<button type="button" onClick={() => setShowLoginModal(true)} className="c-button">로그인</button>} />
            )}
          </ProfileHubPage>
        </PageShell>
      ) : activeView === 'admin' ? (
        <PageShell view={activeView}
          title="관리자"
          description="제보·사용자·공지·댓글 신고를 관리합니다."
        >
          {isAdmin && currentUser ? (
            <>{publicDataAdminEnabled && <PublicDataOperations roles={adminRoles} />}{uiFlags.reporting_flow_v2_enabled && <ReportsModerationV2 key={currentUser.uid} roles={adminRoles} adminEnabled={uiFlags.reports_admin_enabled} publicApprovalEnabled={uiFlags.reports_public_timeline_enabled} />}{uiFlags.admin_banner_v2_enabled && <BannerOperationsV2 roles={adminRoles} />}<AdminDashboard isOpen onClose={() => navigateTo('dashboard')} isPage /></>
          ) : (
            <ServiceAccessPanel title={currentUser ? '관리자 권한이 필요합니다' : '관리자 로그인이 필요합니다'} description={currentUser ? '현재 계정에는 이 페이지에 접근할 수 있는 역할이 없습니다.' : '승인된 관리자 계정으로 로그인하면 제보 검토 화면으로 돌아옵니다.'} features={['승인된 운영 계정 전용', '역할에 따른 관리 권한', '제보·공지·신고 검토']} action={<>{!currentUser && <button type="button" onClick={() => setShowLoginModal(true)} className="c-button">관리자 로그인</button>}<button type="button" onClick={() => navigateTo('dashboard')} className="c-button" data-variant="secondary">현황으로 돌아가기</button></>} />
          )}
        </PageShell>
      ) : activeView === 'privacy' ? (
        <PageShell view={activeView}
          title="개인정보 처리방침"
          description="서비스가 처리하는 정보, 보호 조치와 이용자의 권리를 공개합니다."
        >
          <PrivacyPolicyPage />
        </PageShell>
      ) : activeView === 'report' ? (
        <PageShell view={activeView}
          title="실종자 제보"
          description="확인 가능한 정보와 위치를 정확히 남겨주세요."
        >
          {flagsLoading ? (
            <p role="status">제보 접수 상태를 확인하고 있습니다.</p>
          ) : flagsUnavailable || !uiFlags.reporting_flow_v2_enabled || !uiFlags.reports_submission_enabled ? (
            <div className="c-empty-state" role="status">
              <h2 className="text-xl font-bold text-slate-950">{flagsUnavailable ? '접수 상태를 확인할 수 없습니다' : '현재 온라인 제보를 받지 않습니다'}</h2>
              {flagsUnavailable && <button type="button" className="c-button" onClick={() => window.location.reload()}>다시 확인</button>}
              <p>지금 위험하다면 <a className="font-bold underline" href="tel:112">112에 신고하세요</a>.</p>
            </div>
          ) : currentUser ? (
            <ReportWizard key={currentUser.uid} onComplete={() => navigateTo('reports')} mediaEnabled={uiFlags.reports_media_enabled} submissionEnabled={uiFlags.reports_submission_enabled} />
          ) : (
            <ServiceAccessPanel guidanceTitle="제보 전 확인하세요" emergency title="로그인이 필요합니다" description="제보는 비공개로 접수합니다. 승인 후 실종자 정보, 본문, 주소가 공개될 수 있습니다." features={['목격한 시간·장소 확인', '본문과 주소에 연락처를 적지 마세요']} action={<button type="button" onClick={() => setShowLoginModal(true)} className="c-button">로그인</button>} />
          )}
        </PageShell>
      ) : (
        <>
      {/* 상단 헤더 */}

      {/* 메인 콘텐츠 */}
      <div id="portal-main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col overflow-hidden pb-20 md:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 ">
          <div className="flex items-center gap-2"><strong className="text-sm text-slate-900">실종자 지도</strong><span className="rounded-sm bg-red-50 px-2 py-1 text-sm font-bold text-red-700">{filteredPersons.length}명</span></div>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setShowSidebar((visible) => !visible)} className="rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700">{showSidebar ? '목록 닫기' : '목록 열기'}</button><button type="button" onClick={() => setShowFilters((visible) => !visible)} className="rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700">필터</button><button type="button" onClick={handleOpenGrid} className="rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700">격자 보기</button><button type="button" onClick={handleOpenStatistics} className="rounded-sm bg-[var(--portal-navy-950)] px-3 py-2 text-sm font-bold text-white">지역 통계</button></div>
        </div>
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 사이드바 */}
        {showSidebar && (
          <Sidebar
            onShowFilters={() => setShowFilters(!showFilters)}
            showFilters={showFilters}
          />
        )}

        {/* 지도 */}
        <div className="flex-1 relative">
          <EmergencyMap onOpenCommunity={handleOpenCommunity} onOpenCaseNews={handleOpenCaseNews} sourceTraceEnabled={caseSourceTraceEnabled} />
        </div>

        {/* 필터 패널 (오버레이 - 모바일은 전체 화면, 데스크톱은 적당한 크기) */}
        {showFilters && (
          <>
            {/* 배경 오버레이 (데스크톱에서만 표시) */}
            <div
              className="hidden md:block absolute inset-0 bg-black bg-opacity-30 z-40"
              onClick={() => setShowFilters(false)}
            />
            {/* 필터 패널 */}
            <div className="absolute inset-0 md:inset-auto md:top-4 md:left-1/2 md:-translate-x-1/2 md:w-[600px] md:max-h-[calc(100vh-8rem)] md:rounded-none z-50 bg-white  overflow-y-auto">
              <FilterPanel onClose={() => setShowFilters(false)} />
            </div>
          </>
        )}
        </div>
      </div>

      {/* 제보하기 버튼 (로그인 시에만 표시) */}
      {currentUser && (
        <button
          onClick={() => handleReportClick()}
          className="fixed bottom-20 right-6 bg-red-600 hover:bg-red-700 text-white px-6 py-3 rounded-sm  flex items-center gap-2 transition-all hover:scale-105 z-40"
        >
          <Plus size={20} />
          <span className="font-semibold">실종자 제보</span>
        </button>
      )}
        </>
      )}

      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
      />

      {/* 토스트 알림 */}
      <ToastContainer
        position="bottom-left"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
      />

      {uiFlags.mobile_nav_v2_enabled && (
        <MobileNavigation
          activeView={activeView}
          onHome={() => navigateTo('dashboard')}
          onSearch={() => navigateTo('search')}
          onMap={() => handleOpenMap()}
          onReport={() => handleReportClick()}
          onProfile={() => currentUser ? navigateTo('profile') : setShowLoginModal(true)}
        />
      )}

      {/* 공지사항 배너 (하단) */}
      {activeView === 'map' && informationBannerAnnouncements.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30">
          <AnnouncementBanner
            announcement={informationBannerAnnouncements[currentAnnouncementIndex % informationBannerAnnouncements.length]}
            onPrev={() => setCurrentAnnouncementIndex((prev) => (prev - 1 + informationBannerAnnouncements.length) % informationBannerAnnouncements.length)}
            onNext={() => setCurrentAnnouncementIndex((prev) => (prev + 1) % informationBannerAnnouncements.length)}
          />
        </div>
      )}

      <DesktopGridView
        isOpen={!uiFlags.unified_explorer_enabled && showGridView}
        onClose={() => setShowGridView(false)}
        persons={filteredPersons}
      />

      {/* 공지사항 팝업 */}
      {showPopup && popupAnnouncements.length > 0 && (
        <AnnouncementPopup
          announcements={popupAnnouncements}
          onClose={() => setShowPopup(false)}
        />
      )}

    </div>
  );
}

export default App;
