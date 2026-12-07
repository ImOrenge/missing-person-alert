import {
  PUBLIC_IMPACT_EVENT_NAMES,
  serializePublicImpactEvent,
  type PublicImpactEventInput,
  type PublicImpactEventName,
  type SerializedPublicImpactEvent,
} from './analytics/events';

// The browser analytics SDK can attach location, referrer, title and client IDs
// outside the event payload. Only send a fixed action name to our own counters.
const actions = new Set<string>([
  ...Object.values(PUBLIC_IMPACT_EVENT_NAMES), 'seo_app_landing', 'statistics_filter',
  'statistics_to_cases_click', 'affiliate_ad_impression', 'affiliate_ad_click', 'login', 'logout',
]);

export function logCustomEvent(event: string, _params?: unknown): void {
  if (!actions.has(event) || typeof fetch !== 'function') return;
  if (process.env.NODE_ENV !== 'production' && process.env.REACT_APP_ANALYTICS_DEBUG_ENABLED !== 'true'
    && process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED !== 'true') return;
  void fetch('/api/public/metrics/count', {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({event}),
  }).catch(() => undefined);
}

export function logPublicImpactEvent(
  eventName: PublicImpactEventName,
  input: PublicImpactEventInput,
): SerializedPublicImpactEvent {
  const event = serializePublicImpactEvent(eventName, input);
  if (process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED === 'true') logCustomEvent(event.name);
  return event;
}

export interface CoupangAdTrackingParams {
  unitId: string;
  placement: string;
  creativeType?: string;
  productId?: string;
}

export function logCoupangAdImpression(_params: CoupangAdTrackingParams): void {
  logCustomEvent('affiliate_ad_impression');
}

export function logCoupangAdClick(_params: CoupangAdTrackingParams): void {
  logCustomEvent('affiliate_ad_click');
}

export function logLoginEvent(): void { logCustomEvent('login'); }
export function logLogoutEvent(): void { logCustomEvent('logout'); }
