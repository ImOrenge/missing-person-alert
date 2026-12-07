// Only coarse grades leave the device. Never serialize a PerformanceEntry,
// which may include a person's name, an element selector or an image URL.
(() => {
  if (!/^\/(?:$|search\/?$|missing(?:\/|$)|guide(?:\/|$)|map\/?$|alerts\/?$)/.test(location.pathname)) return;
  const allowed = () => {
    try {
      return navigator.doNotTrack !== '1' && window.doNotTrack !== '1' &&
        !navigator.globalPrivacyControl && localStorage.getItem('missingalert.disableVitals') !== '1';
    } catch { return false; }
  };
  if (!allowed() || typeof PerformanceObserver === 'undefined' || typeof fetch !== 'function') return;
  const screen = innerWidth < 768 ? 'small' : 'large';
  import('/portal-vitals-lib.js').then(({onLCP, onINP, onCLS}) => {
    const seen = new Map();
    let pending = {};
    const flush = () => {
      const grades = pending;
      pending = {};
      if (!Object.keys(grades).length || !allowed()) return;
      void fetch('/api/public/metrics/vitals', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        keepalive: true, headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({screen, grades}),
      }).catch(() => {});
    };
    const record = ({name, rating, id}) => {
      // First final grade per metric and document visit, including bfcache restores.
      if (seen.get(name) === id || !['LCP','INP','CLS'].includes(name) ||
          !['good','needs-improvement','poor'].includes(rating)) return;
      seen.set(name, id);
      pending[name] = rating;
      if (document.visibilityState === 'hidden') setTimeout(flush, 0);
    };
    onLCP(record);
    onINP(record);
    onCLS(record);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    }, true);
    addEventListener('pagehide', flush, true);
  }).catch(() => {});
})();
