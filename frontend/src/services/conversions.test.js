import { trackConversion } from './conversions';

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  window.history.replaceState({}, '', '/');
});

test('search conversions omit query, referrer, credentials and arbitrary labels', () => {
  window.history.replaceState({}, '', '/search?q=private&region=private');
  global.fetch = jest.fn().mockResolvedValue({});
  trackConversion('missing_search', { contact: 'private' });
  trackConversion('missing_search:private');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith('/api/seo/events', expect.objectContaining({
    credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
    body: JSON.stringify({ event: 'missing_search', pageGroup: 'other' }),
  }));
});

test('offline analytics does not block a completed submission', () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  expect(() => trackConversion('report_submit')).not.toThrow();
});
