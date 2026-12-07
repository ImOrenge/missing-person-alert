// Keep third-party images and signed URLs untouched. Only the public case
// proxy supports these variants and checks publication on every request.
export function caseThumbnail(source: string, sizes = '96px') {
  const match = source.match(/^((?:https?:\/\/[^/?#\s,]+)?\/api\/(?:public\/case-photo|safe182\/photo)\/[\w-]+)(?:\?size=(?:thumb|160|320))*$/);
  if (!match) return {src: source};
  const base = match[1];
  return {
    src: base + '?size=thumb',
    srcSet: base + '?size=160 160w, ' + base + '?size=320 320w',
    sizes,
  };
}
