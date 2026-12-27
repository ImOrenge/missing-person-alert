// Keep third-party images and signed URLs untouched. Only the public case
// proxy supports these variants and checks publication on every request.
export function caseThumbnail(source: string, sizes = '96px') {
  const match = source.match(/^((?:https?:\/\/[^/?#\s,]+)?\/api\/(?:public\/case-photo|safe182\/photo)\/[\w-]+)(?:\?size=(?:thumb|160|320))*$/);
  if (!match) return {src: source};
  // The snapshot uses relative paths even when React and the API run on different hosts.
  const api = (process.env.REACT_APP_API_URL || '').replace(/\/+$/, '');
  const base = match[1].startsWith('/') ? api + match[1] : match[1];
  return {
    src: base + '?size=thumb',
    srcSet: base + '?size=160 160w, ' + base + '?size=320 320w',
    sizes,
  };
}
