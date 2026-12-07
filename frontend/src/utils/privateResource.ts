export const isPrivateResource = (url: URL, origin: string) =>
  url.pathname.startsWith('/api/') || url.hostname === 'firebasestorage.googleapis.com' ||
  /(^|\.)safe182\.go\.kr$/i.test(url.hostname) ||
  (url.origin === origin && (
    ['/', '/portal-entry.js', '/missing'].includes(url.pathname) ||
    ['/missing/', '/share/', '/embed/region/'].some(prefix => url.pathname.startsWith(prefix)) ||
    url.searchParams.has('personId') || url.searchParams.has('q')
  ));
