import type {Firestore} from "firebase-admin/firestore";
import {listNaverNews} from "../news";
import {liveSearchResults, type SearchCandidate} from "../liveSearchResults";
import {PublicSearchItem, PublicSearchTab} from "./contracts";
import {getFinderIndex, projectFinder, scoreFinderQuery, type Row} from "./official-cases";
import {prepareCaseFields, prepareCaseQuery, regionMatches, scorePreparedCase} from "./case-match";
import {projectCaseRow, projectNewsSearchItem, projectPublicReportSearchItem} from "./project-public-record";
import {getPublicRegionForAddress} from "../missingPersonSeo";

export interface SearchOptions {
  query: string;
  tab: PublicSearchTab;
  region: string;
  limit: number;
  page: number;
  sort: "relevance" | "date";
  includeReports: boolean;
  preferred?: PublicSearchItem[];
}

type Auxiliary = {items: PublicSearchItem[]; capped: boolean};
type Source = "reports" | "news";
type Entry = {until: number; result: Promise<Auxiliary>};
const caches = new WeakMap<Firestore, Map<Source, Entry>>();

async function loadReports(db: Firestore): Promise<Auxiliary> {
  const snapshot = await db.collection("publicReports").where("visibility", "==", "public").limit(1001).get();
  const items = snapshot.docs.slice(0, 1000).flatMap(doc => projectPublicReportSearchItem(doc.id, doc.data()) || []);
  return {items, capped: snapshot.size > 1000};
}

async function loadNews(db: Firestore): Promise<Auxiliary> {
  const items: PublicSearchItem[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const result = await listNaverNews(db, {limit: 50, cursor});
    for (const article of result.items) {
      const item = projectNewsSearchItem({...article});
      if (item) items.push(item);
    }
    cursor = result.nextCursor || undefined;
    if (!cursor) break;
  }
  return {items, capped: !!cursor};
}

function auxiliary(db: Firestore, source: Source) {
  let cache = caches.get(db);
  if (!cache) {cache = new Map(); caches.set(db, cache);}
  const previous = cache.get(source);
  if (previous && previous.until > Date.now()) return previous.result;
  const result = source === "reports" ? loadReports(db) : loadNews(db);
  cache.set(source, {until: Date.now() + 60_000, result});
  result.catch(() => { if (cache.get(source)?.result === result) cache.delete(source); });
  return result;
}

const key = (item: SearchCandidate) => item.kind + "/" + item.id;
type Ranked = {item: SearchCandidate; score: number; day: string; preference: number};
const koreanDay = (iso?: string) => iso ? new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 10) : "";

export async function searchPublicRecords(db: Firestore, options: SearchOptions) {
  const {query, tab, region, limit, page, sort} = options;
  const prepared = prepareCaseQuery(query);
  const area = prepareCaseQuery(region);
  const caseScore = (row: Row) => {
    if (region && !regionMatches(region, row.item.region, row.slug)) return 0;
    return query ? scoreFinderQuery(row, prepared) : 1;
  };
  const otherScore = (item: PublicSearchItem) => {
    const location = item.regionLabel || "";
    const slug = getPublicRegionForAddress(location)?.slug;
    const fields = prepareCaseFields({name: item.title, region: location, regionSlug: slug,
      extra: item.summary + " " + (item.statusLabel || "")}, false);
    // Articles have no structured occurrence address.
    if (region && (item.kind === "news" ? !scorePreparedCase(area, fields) : !regionMatches(region, location, slug))) return 0;
    return query ? scorePreparedCase(prepared, fields) : 1;
  };
  const unavailableSources: Source[] = [];
  const read = async (source: Source, enabled: boolean): Promise<Auxiliary> => {
    if (enabled) {
      try { return await auxiliary(db, source); }
      catch (error) {
        if (tab !== "all") throw error;
        unavailableSources.push(source);
      }
    }
    return {items: [], capped: false};
  };
  const [cases, reports, news] = await Promise.all([
    tab === "all" || tab === "cases" ? getFinderIndex(db) : undefined,
    read("reports", options.includeReports && (tab === "all" || tab === "reports")),
    read("news", tab === "all" || tab === "news"),
  ]);
  // Optional external ranking only breaks ties between locally eligible results.
  // Never use an external index's cached personal fields as the response.
  const preference = new Map((options.preferred || []).map((item, index) => [key(item), index]));
  const matches: Ranked[] = [];
  const add = (item: SearchCandidate, score: number, day: string) => {
    if (score > 0) matches.push({item, score, day, preference: preference.get(key(item)) ?? Number.MAX_SAFE_INTEGER});
  };
  if (cases) for (const row of cases.values()) {
    add({id: row.item.id, kind: "case"}, caseScore(row), row.item.missingDate || "");
  }
  for (const item of [...reports.items, ...news.items]) add(item, otherScore(item), koreanDay(item.publishedAt));
  matches.sort((a, b) => {
    const date = b.day.localeCompare(a.day);
    const relevance = b.score - a.score || a.preference - b.preference;
    return (sort === "date" ? date || relevance : relevance || date) || key(a.item).localeCompare(key(b.item));
  });

  const offset = (page - 1) * limit;
  const rejected = new Set<string>();
  const items: PublicSearchItem[] = [];
  let cursor = offset;
  // Bound reads even during mass withdrawals. Never fill gaps with cached rows.
  for (let batch = 0; batch < 3 && items.length < limit && cursor < matches.length; batch++) {
    const selected = matches.slice(cursor, cursor + limit - items.length).map(match => match.item);
    cursor += selected.length;
    const refreshed = await liveSearchResults(db, selected, (id, data) => {
      const row = projectFinder(id, data);
      if (row) cases?.set(id, row);
      else cases?.delete(id);
      return row && data && caseScore(row) > 0 ? projectCaseRow(row, data) : null;
    });
    const checked = new Set(selected.filter(item => item.kind === "report").map(item => item.id));
    if (checked.size) {
      const current = new Map(refreshed.filter(item => item.kind === "report").map(item => [item.id, item]));
      reports.items = reports.items.flatMap(item => checked.has(item.id) ? current.get(item.id) || [] : [item]);
    }
    const live = refreshed.filter(item => item.kind !== "report" || otherScore(item) > 0);
    const allowed = new Set(live.map(key));
    for (const candidate of selected) if (!allowed.has(key(candidate))) rejected.add(key(candidate));
    items.push(...live);
  }
  if (items.length < limit && cursor < matches.length) throw new Error("Search index changed during pagination");
  const counts = {cases: 0, reports: 0, news: 0};
  for (const {item} of matches) {
    if (!rejected.has(key(item))) counts[item.kind === "case" ? "cases" : item.kind === "report" ? "reports" : "news"]++;
  }
  return {items, counts, total: matches.length - rejected.size, hasMore: cursor < matches.length,
    capped: reports.capped || news.capped, unavailableSources};
}
