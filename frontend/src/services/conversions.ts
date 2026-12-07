const actions = [
  'missing_search', 'alert_subscribe', 'missing_share', 'report_start',
  'report_submit', 'official_report_click', 'pwa_install',
] as const;

// Keep this API closed to arbitrary labels, URLs, account data and form values.
export function trackConversion(event: typeof actions[number]): void {
  if (!actions.includes(event) || typeof fetch !== 'function') return;
  const pageGroup = window.location.pathname === '/' ? 'home' : 'other';
  void fetch('/api/seo/events', {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, pageGroup }),
  }).catch(() => undefined);
}
