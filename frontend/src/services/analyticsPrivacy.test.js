import {logCustomEvent, logPublicImpactEvent, logCoupangAdClick} from './analyticsService';
import {clearLegacyPrivateCache} from '../utils/offlineCache';
import {useEmergencyStore} from '../stores/emergencyStore';

const originalFetch = global.fetch;
const originalFlag = process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED;
beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ok: true});
  process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED = 'true';
});
afterEach(() => {
  global.fetch = originalFetch;
  if (originalFlag === undefined) delete process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED;
  else process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED = originalFlag;
  localStorage.clear();
  sessionStorage.clear();
});

test('all transports discard free text, credentials, identifiers and referring URLs', () => {
  logCustomEvent('private-name', {email:'private'});
  logCustomEvent('seo_app_landing', {campaign:'private', path:'?q=private'});
  logPublicImpactEvent('case_view', {name:'private', case_id:'private', surface:'map'});
  logCoupangAdClick({unitId:'private', placement:'private'});
  expect(global.fetch.mock.calls).toHaveLength(3);
  for (const [url, options] of global.fetch.mock.calls) {
    expect(url).toBe('/api/public/metrics/count');
    expect(options).toMatchObject({credentials:'omit',referrerPolicy:'no-referrer',method:'POST'});
    expect(Object.keys(JSON.parse(options.body))).toEqual(['event']);
    expect(JSON.stringify(options)).not.toContain('private');
  }
});

test('impact collection respects its feature flag', () => {
  process.env.REACT_APP_PUBLIC_IMPACT_ANALYTICS_ENABLED = 'false';
  logPublicImpactEvent('case_view', {});
  expect(global.fetch).not.toHaveBeenCalled();
});

test('upgrade removes legacy names, persistent guest IDs and campaign keys only', () => {
  localStorage.setItem('mp-offline-missing-persons','private');
  localStorage.setItem('missing_person_guest_id','private');
  localStorage.setItem('mp-offline-announcements','public');
  sessionStorage.setItem('seo_landing:private','1');
  clearLegacyPrivateCache();
  expect(JSON.stringify(localStorage)).not.toContain('private');
  expect(JSON.stringify(sessionStorage)).not.toContain('private');
  expect(localStorage.getItem('mp-offline-announcements')).toBe('public');
});

test('queued alerts follow corrected records and discard removed cases', () => {
  const store = useEmergencyStore.getState();
  store.enqueueNewPersonAlert([{id:'closed',name:'private'},{id:'active',name:'old'}]);
  store.setMissingPersons([{id:'active',name:'corrected'}]);
  expect(useEmergencyStore.getState().newPersonAlerts[0].persons).toEqual([{id:'active',name:'corrected'}]);
  store.setMissingPersons([]);
  expect(useEmergencyStore.getState().newPersonAlerts).toEqual([]);
});
