import {missingDay, yearsSince} from "../caseDates";
export {yearsSince} from "../caseDates";
import {getPublicRegion, getPublicRegionForAddress, getPublicSubRegionName} from "../missingPersonSeo";

export type Channel = "board" | "spotlight" | "widget" | "flyer";
type Data = Record<string, any>;
// Existing installations inherit the general switch until the flyer has its own setting.
export function flyerPhotosEnabled(controls: Data): boolean {
  return (controls.flyerPhotosEnabled === undefined ? controls.photosEnabled : controls.flyerPhotosEnabled) === true;
}
export const base = "/api/v2/display";
export const leaseMs = 120_000;
const dayMs = 86_400_000;
export const koreanDay = (now: number) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
export const validId = (id: string) => /^[A-Za-z0-9_-]{1,128}$/.test(id);
export const channel = (x: unknown): x is Channel => x === "board" || x === "spotlight" || x === "widget" || x === "flyer";

export function sourceDeadline(sync: Data | undefined, now: number): number {
  // Unchanged full polls only touch dataset metadata. Per-person timestamps can be years old.
  const checked = sync?.lastCheckedAt?.toMillis?.();
  if (sync?.lastSnapshotComplete !== true || !Number.isFinite(checked) || checked > now) return 0;
  return checked + 90 * 60_000;
}

export function parseOptions(query: Data) {
  const {channel: ch, region = "all", years = "all", page = "1", size = "3"} = query;
  const feed = query.feed ?? (ch === "spotlight" ? "long" : "mixed");
  if (
    !channel(ch) || ch === "flyer" ||
    typeof region !== "string" ||
    (region !== "all" && !getPublicRegion(region)) ||
    !["all", "1", "5", "10"].includes(years) ||
    (!["mixed", "recent", "long"].includes(feed) && !(ch === "widget" && feed === "latest")) ||
    [page, size].some((v) => typeof v !== "string" || !/^[1-9]\d{0,6}$/.test(v)) ||
    Number(size) > 30
  )
    return null;
  return {channel: ch, region, years, page: Number(page), size: Number(size), feed: ch === "spotlight" ? "long" : feed};
}
export type Options = NonNullable<ReturnType<typeof parseOptions>>;

import {officialPhoto} from "../publicEligibility";
export {officialPhoto};

export function candidate(id: string, data: Data | undefined) {
  if (
    !validId(id) ||
    !data ||
    data.source !== "api" ||
    data.status !== "active" ||
    data.seoVisible !== true ||
    data.visibility?.public !== true ||
    data.visibility?.shareable !== true ||
    data.visibility?.searchable === false ||
    data.visibility?.display === false
  )
    return null;
  const date = missingDay(data.missingDate);
  if (!date) return null;
  const address = typeof data.location?.address === "string" ? data.location.address : "";
  const region = getPublicRegionForAddress(address);
  return {id, date, slug: region?.slug, photo: !!officialPhoto(id, data)};
}
export type Candidate = NonNullable<ReturnType<typeof candidate>>;

export function eligible(row: Candidate, options: Options, today: string, photos: boolean) {
  if (
    row.date > today ||
    (options.region !== "all" && row.slug !== options.region) ||
    (options.channel === "board" && (!photos || !row.photo))
  )
    return false;
  const years = yearsSince(row.date, today);
  if (options.years !== "all" && options.years !== (years >= 10 ? "10" : years >= 5 ? "5" : years >= 1 ? "1" : ""))
    return false;
  return options.feed === "mixed" || options.feed === "latest" || (options.feed === "long" ? years >= 1 : years < 1);
}

export function order(rows: Candidate[], options: Options, today: string, photos: boolean) {
  const recent: Candidate[] = [],
    long: Candidate[] = [];
  for (const row of rows) {
    if (eligible(row, options, today, photos)) (yearsSince(row.date, today) >= 1 ? long : recent).push(row);
  }
  const newestFirst = (a: Candidate, b: Candidate) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
  if (options.feed === "latest") return [...recent, ...long].sort(newestFirst);
  recent.sort(newestFirst);
  long.sort((a, b) => a.id.localeCompare(b.id));
  // Three consecutive slots per Korean day cover a stable pool before repeating.
  const offset = ((Date.parse(today) / dayMs) * 3) % (long.length || 1);
  const rotated = [...long.slice(offset), ...long.slice(0, offset)];
  const stride = options.channel === "board" ? 4 : 2;
  const mixed: Candidate[] = [];
  let i = 0,
    j = 0;
  while (i < recent.length || j < rotated.length) {
    for (let k = 0; k < stride && i < recent.length; k++) mixed.push(recent[i++]);
    if (j < rotated.length) mixed.push(rotated[j++]);
  }
  return mixed;
}

export function project(row: Candidate, data: Data, ch: Channel, today: string, photos: boolean) {
  const region = row.slug && getPublicRegion(row.slug);
  const sub = region && getPublicSubRegionName(data.location.address, region);
  const path = base + "/case/" + row.id;
  const suffix = "?channel=" + ch;
  return {
    id: row.id,
    name: typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 48) : "이름 미상",
    region: region
      ? region.name + (sub && /^[가-힣]{1,10}[시군구]( [가-힣]{1,10}구)?$/.test(sub) ? " " + sub : "")
      : "지역 미상",
    missingDate: row.date,
    age:
      Number.isInteger(data.ageAtMissing) && data.ageAtMissing >= 0 && data.ageAtMissing <= 125
        ? String(data.ageAtMissing)
        : null,
    photoUrl: photos && row.photo ? path + "/photo" + suffix : null,
    ...(ch === "flyer" && !photos ? {photoDisabled: true} : {}),
    detailUrl: path + suffix,
    isLong: yearsSince(row.date, today) >= 1,
  };
}
