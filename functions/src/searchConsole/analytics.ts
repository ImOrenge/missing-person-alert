import {PUBLIC_GUIDES, PUBLIC_MISSING_TYPES, PUBLIC_REGIONS} from "../missingPersonSeo";
import type {Metrics, Query, RangeDays, Report} from "./contracts";

type Row = NonNullable<Awaited<ReturnType<Query>>["rows"]>[number];
const shift = (day: string, n: number) =>
  new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const blank = (): Metrics => ({clicks: 0, impressions: 0, ctr: 0, position: null});

function add(total: Metrics, row: Metrics) {
  const weighted = (total.position ?? 0) * total.impressions + (row.position ?? 0) * row.impressions;
  total.clicks += row.clicks;
  total.impressions += row.impressions;
  total.ctr = total.impressions ? total.clicks / total.impressions : 0;
  total.position = total.impressions ? weighted / total.impressions : null;
}
function addTo(map: Map<string, Metrics>, key: string, row: Metrics) {
  const total = map.get(key) ?? blank();
  add(total, row);
  map.set(key, total);
}
const byExposure = (a: Metrics, b: Metrics) => b.impressions - a.impressions || b.clicks - a.clicks;

// Never include raw response keys in errors. Queries and URLs may name people.
function validate(row: Row, dimensions: number) {
  if (!Array.isArray(row?.keys) || row.keys.length !== dimensions || row.keys.some(k => typeof k !== "string") ||
      !Number.isSafeInteger(row.clicks) || row.clicks < 0 || !Number.isSafeInteger(row.impressions) ||
      row.impressions < 0 || !Number.isFinite(row.position) || row.position < 0) {
    throw new Error("Invalid Search Analytics row");
  }
}

const slugs = new Set(PUBLIC_REGIONS.map(r => r.slug));
const paths = new Set([
  "/", "/missing", "/missing/recent", "/missing/statistics", "/map", "/statistics", "/search",
  "/alerts", "/about/data", "/about/transparency", "/spotlight", "/participate", "/missing/long-term", "/missing/elderly",
  ...PUBLIC_GUIDES.map(g => "/guide/" + g.slug),
  ...PUBLIC_MISSING_TYPES.map(t => "/missing/type/" + t.slug),
  ...PUBLIC_REGIONS.map(r => "/missing/region/" + r.slug),
]);

// District pages contribute only to province totals. No free-form address
// components, parameters, case identifiers or fragments enter the report.
function landing(raw: string) {
  try {
    const url = new URL(raw);
    if (!["https://missingalert.kr", "https://www.missingalert.kr",
      "http://missingalert.kr", "http://www.missingalert.kr"].includes(url.origin)) return null;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const region = /^\/missing\/region\/([a-z]+)(?:\/([^/]+))?$/.exec(path);
    const slug = region && slugs.has(region[1]) ? region[1] : null;
    if (region?.[2] && !/^[가-힣]{1,10}[시군구]([ -][가-힣]{1,10}구)?$/.test(decodeURIComponent(region[2]))) return null;
    return {path: paths.has(path) ? path : null, slug};
  } catch {
    return null;
  }
}

// Allow only known generic phrases, optional known prefixes and ordinary spaces.
const generic = new Set([
  "missingalert", "미싱알럿", "미싱얼럿", "안전드림", "경찰청안전드림", "실종", "실종신고", "실종신고방법",
  "지문사전등록", "실종예방", "성인실종신고", "실종신고조회", "실종신고통계", "실종경보", "실종경보문자", "실종자알림", "실종문자",
  "치매환자실종", "장애인실종", "실종자제보", "실종자신고", "실종자정보", "실종자사이트",
]);
for (const subject of ["실종자", "실종아동", "장기실종자", "장기실종아동", "실종노인", "고령실종자", "실종어린이"]) {
  for (const suffix of ["", "조회", "명단", "검색", "찾기", "현황", "지도", "통계", "사진", "목록"]) {
    generic.add(subject + suffix);
  }
}
const prefixes = ["전국", "현재", "오늘", "최근", "경찰청", ...PUBLIC_REGIONS.flatMap(r => r.aliases)];
function approvedQuery(raw: string) {
  if (raw.length > 64 || !/^[가-힣a-zA-Z ]+$/.test(raw)) return null;
  const query = raw.trim().replace(/ +/g, " ").toLowerCase();
  const compact = query.replace(/ /g, "");
  return generic.has(compact) || prefixes.some(p => compact.startsWith(p) && generic.has(compact.slice(p.length)))
    ? query : null;
}

const base = {type: "web", dataState: "final"};
// Narrow requests at Google too. Never apply these filters to property totals.
const pageFilter = {dimension: "page", operator: "includingRegex",
  expression: "^https?://(www[.])?missingalert[.]kr/($|[?#]|(map|statistics|search|alerts|spotlight|participate|about/(data|transparency)|guide/[^/?#]+|missing(/(recent|statistics|long-term|elderly|type/[^/?#]+|region/[^?#]+))?)/?([?#]|$))"};
const queryFilter = {dimension: "query", operator: "includingRegex", expression: "실 *종|안 *전 *드 *림|미 *싱|지문 *사전 *등록|missingalert"};
const batchSize = 2500;
async function collect(query: Query, startDate: string, endDate: string, dimensions: string[],
  accept: (row: Row) => void): Promise<boolean> {
  const filters = dimensions.map(d => d === "page" ? pageFilter : queryFilter);
  for (let batch = 0; batch < 3; batch++) {
    const {rows = []} = await query({...base, startDate, endDate, dimensions,
      aggregationType: dimensions.includes("page") ? "byPage" : "byProperty",
      dimensionFilterGroups: [{filters}], rowLimit: batchSize, startRow: batch * batchSize});
    for (const row of rows) {
      validate(row, dimensions.length);
      if (row.impressions) accept(row);
    }
    if (rows.length < batchSize) return false;
  }
  return true;
}

function period(dates: Map<string, Metrics>, end: string, days: number) {
  const start = shift(end, 1 - days);
  const totals = blank();
  const daily = Array.from({length: days}, (_, i) => {
    const date = shift(start, i);
    const row = dates.get(date) ?? blank();
    add(totals, row);
    return {date, ...row};
  });
  return {summary: {start, end, totals}, daily};
}

async function report(query: Query, dates: Map<string, Metrics>, end: string, days: RangeDays): Promise<Report> {
  const {summary: current, daily} = period(dates, end, days);
  const {summary: previous} = period(dates, shift(end, -days), days);
  const queries = new Map<string, Metrics>();
  const pairs = new Map<string, Map<string, Metrics>>();
  const pageData = () => ({pages: new Map<string, Metrics>(), regions: new Map<string, Metrics>()});
  const now = pageData(), before = pageData();
  const loadPages = (window: typeof current, data: typeof now) =>
    collect(query, window.start, window.end, ["page"], row => {
      const target = landing(row.keys![0]);
      if (target?.path) addTo(data.pages, target.path, row);
      if (target?.slug) addTo(data.regions, target.slug, row);
    });
  const caps = await Promise.all([
    loadPages(current, now), loadPages(previous, before),
    collect(query, current.start, end, ["query"], row => {
      const key = approvedQuery(row.keys![0]);
      if (key) addTo(queries, key, row);
    }),
    collect(query, current.start, end, ["query", "page"], row => {
      const key = approvedQuery(row.keys![0]);
      const path = landing(row.keys![1])?.path;
      if (!key || !path) return;
      const group = pairs.get(key) ?? new Map<string, Metrics>();
      addTo(group, path, row);
      pairs.set(key, group);
    }),
  ]);
  let truncated = caps.some(Boolean);
  const top = <T>(items: T[], size: number) => {
    if (items.length > size) truncated = true;
    return items.slice(0, size);
  };
  const pages = [...new Set([...now.pages.keys(), ...before.pages.keys()])]
    .map(path => ({path, current: now.pages.get(path) ?? blank(), previous: before.pages.get(path) ?? blank()}))
    .sort((a, b) => byExposure(a.current, b.current) || byExposure(a.previous, b.previous) || a.path.localeCompare(b.path));
  const regions = PUBLIC_REGIONS.map(({slug}) => ({
    slug, current: now.regions.get(slug) ?? blank(), previous: before.regions.get(slug) ?? blank(),
  }));
  const overlaps = [...pairs].filter(([, group]) => group.size > 1).map(([query, group]) => {
    const rows = [...group].map(([path, values]) => ({path, ...values})).sort(byExposure);
    return {query, pages: top(rows, 5), exposure: rows.reduce((sum, r) => sum + r.impressions, 0)};
  }).sort((a, b) => b.exposure - a.exposure);
  return {
    current, previous, daily, pages, regions,
    opportunities: top(pages.filter(p => p.current.impressions >= 100 && p.current.ctr < 0.03), 20),
    queries: top([...queries].map(([query, values]) => ({query, ...values})).sort(byExposure), 30),
    overlaps: top(overlaps, 20).map(({query, pages}) => ({query, pages})),
    truncated,
  };
}

export async function buildReports(query: Query, now: Date): Promise<Record<RangeDays, Report> | null> {
  // Pacific calendar labels include daylight saving. Shift labels using UTC
  // to avoid a 23- or 25-hour local day changing the comparison length.
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone: "America/Los_Angeles"}).format(now);
  const earliest = shift(today, -364);
  const startDate = shift(earliest, -179);
  const {rows = []} = await query({...base, startDate, endDate: today, dimensions: ["date"],
    aggregationType: "byProperty", rowLimit: 600});
  const dates = new Map<string, Metrics>();
  let end = "";
  for (const row of rows) {
    validate(row, 1);
    const date = row.keys![0];
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        shift(date, 0) !== date || date < startDate || date > today || dates.has(date)) {
      throw new Error("Invalid Search Analytics date");
    }
    addTo(dates, date, row);
    if (date > end) end = date;
  }
  if (end < earliest) return null;
  const reports = {} as Record<RangeDays, Report>;
  for (const days of [7, 28, 90] as const) reports[days] = await report(query, dates, end, days);
  return reports;
}
