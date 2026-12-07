import type {Firestore} from "firebase-admin/firestore";
import {randomUUID} from "node:crypto";
import type {Express, Request, Response} from "express";
import type {PublicSearchTab} from "./contracts";
import {AlgoliaConfig, searchAlgoliaPublicRecords} from "./algolia-client";
import {normalizeKoreanSearchText} from "./normalize-korean";
import {searchPublicRecords, SearchOptions} from "./search-service";
import {registerOfficialCaseFinder} from "./official-cases";
import {loadReportingFeatureFlags, loadSearchFeatureFlags} from "../runtimeConfig";

const tabs: PublicSearchTab[] = ["all", "cases", "reports", "news"];
const sensitive = /(?:\d{2,3}[.\s-]?\d{3,4}[.\s-]?\d{4}|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\d{6}[\s-]?[1-4]\d{6})/;
type Input = Omit<SearchOptions, "includeReports" | "preferred">;

function parse(source: Record<string, unknown>, suggestions: boolean): Input | string {
  const filters = source.filters && typeof source.filters === "object" ? source.filters as Record<string, unknown> : {};
  const q = source.q ?? "";
  const area = source.region ?? filters.region ?? "";
  const tab = suggestions ? "cases" : source.tab ?? "all";
  const sort = source.sort ?? "relevance";
  const page = suggestions ? 1 : Number(source.page ?? 1);
  const limit = Number(source.limit ?? (suggestions ? 8 : 30));
  if (typeof q !== "string" || typeof area !== "string" || !tabs.includes(tab as PublicSearchTab) ||
      (sort !== "date" && sort !== "relevance") || !Number.isInteger(page) || page < 1 || page > 100000 ||
      !Number.isInteger(limit) || limit < 1) return "검색 조건을 확인해 주세요.";
  if (q.length > 80 || area.length > 40) return "검색어는 80자, 지역은 40자 이하로 입력해 주세요.";
  if ([q, area].some(value => sensitive.test(value.normalize("NFKC")))) return "연락처·주민번호는 검색할 수 없습니다.";
  const query = normalizeKoreanSearchText(q);
  const region = normalizeKoreanSearchText(area);
  if ((q.trim() && !query) || (area.trim() && !region)) return "검색 조건을 확인해 주세요.";
  if (query.replace(/ /g, "").length < 2 && region.replace(/ /g, "").length < 2) {
    return "검색어나 지역을 2자 이상 입력해 주세요.";
  }
  return {query, region, tab: tab as PublicSearchTab, page, sort, limit: Math.min(suggestions ? 8 : 50, limit)};
}

export interface PublicSearchRouteOptions {
  getAlgoliaConfig?: () => Partial<AlgoliaConfig> | Promise<Partial<AlgoliaConfig>>;
}

export const registerPublicSearchRoutes = (app: Express, db: Firestore, options: PublicSearchRouteOptions = {}) => {
  registerOfficialCaseFinder(app, db, sensitive);
  const run = async (req: Request, res: Response, suggestions = false) => {
    res.set("Cache-Control", "private, no-store");
    const startedAt = Date.now();
    const input = parse(req.method === "GET" ? req.query : req.body || {}, suggestions);
    if (typeof input === "string") return res.status(400).json({success: false, error: input});
    try {
      const [reporting, search] = await Promise.all([loadReportingFeatureFlags(db), loadSearchFeatureFlags(db)]);
      const includeReports = reporting.reports_public_indexing_enabled;
      let preferred;
      if (search.algolia_search_enabled && options.getAlgoliaConfig && input.sort === "relevance" && input.query) {
        try {
          const external = await searchAlgoliaPublicRecords(await options.getAlgoliaConfig(), {...input, limit: 50, includeReports});
          preferred = external.items;
        } catch {
          console.warn("External ranking unavailable. Using local search.");
        }
      }
      const result = await searchPublicRecords(db, {...input, includeReports, preferred});
      const provider = preferred ? "algolia" : "firestore-fallback";
      if (suggestions) {
        return res.json({success: true, provider, suggestions: result.items.map(item => ({
          id: item.id, kind: item.kind, label: item.title, regionLabel: item.regionLabel, href: item.href,
        }))});
      }
      return res.json({
        success: true, requestId: randomUUID(), provider, tab: input.tab, sort: input.sort,
        items: result.items, total: result.total, counts: result.counts, capped: result.capped,
        unavailableSources: result.unavailableSources,
        page: {number: input.page, hasMore: result.hasMore, limit: input.limit},
        appliedFilters: {region: input.region}, processingMs: Date.now() - startedAt,
      });
    } catch {
      return res.status(503).json({success: false, error: "검색 서비스를 잠시 사용할 수 없습니다. 다시 시도해 주세요."});
    }
  };
  app.post("/api/search/query", (req, res) => run(req, res));
  app.post("/api/search/suggestions", (req, res) => run(req, res, true));
  app.get("/api/search", (req, res) => run(req, res));
};
