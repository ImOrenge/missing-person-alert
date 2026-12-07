import {publishedFocusPaths, registerFocusedCollections} from "./focusedCollections";
import {registerSearchConsole} from "./searchConsole/routes";
import {configuredSite} from "./searchConsole/google";
import {enqueue as enqueueSearchConsole, jobPath, runJob as runSearchConsole} from "./searchConsole/service";
export {prunePrivateMetrics} from "./privateMetricsRetention";
import {registerWithdrawalAudit} from "./withdrawalAudit";
import {revisionCache} from "./revisionCache";
import {registerCasePhotos} from "./casePublication";
import {completeBaseline, monitorSync, publicSyncHealth, registerSyncHealth, SYNC_PATH} from "./syncHealth";
import {servePublicHome} from "./publicHome";
import {recaptchaActionForRoute, verifyRecaptcha} from "./recaptcha";
import {registerCommunityNews} from "./communityNews/routes";
import {collectCommunityNews} from "./communityNews/service";
import {onRequest} from "firebase-functions/v2/https";
import {onSchedule} from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import {FieldValue, Timestamp} from "firebase-admin/firestore";
import express, {NextFunction, Request, Response} from "express";
import cors from "cors";
import axios from "axios";
import {onDocumentWritten} from "firebase-functions/v2/firestore";
import {defineSecret} from "firebase-functions/params";
import {
  CommentReport,
  CommentReportReason,
  CommentReportStatus,
  MissingPersonComment
} from "./types/missingPersonComments";
import {
  REGION_METADATA,
  REGION_ALIAS_LOOKUP,
  findRegionByName,
  RegionMetadata
} from "./regionMetadata";
import * as crypto from "crypto";
import {
  buildCaseNewsSearchPlan,
  cleanupExpiredNaverNews,
  DEFAULT_NAVER_NEWS_QUERY,
  listNaverNews,
  NAVER_NEWS_CACHE_DAYS,
  searchCaseNaverNews,
  syncNaverNews,
} from "./news";
import {
  buildCollectionSitemap,
  buildGuideHtml,
  buildGoneHtml,
  buildPublicSubRegionCandidates,
  buildMissingPersonCollectionHtml,
  paginateCollection,
  buildMissingPersonHtml,
  buildMissingPersonStatisticsHtml,
  buildMissingPersonsRss,
  buildMissingPersonsSitemap,
  buildRegionEmbedHtml,
  buildSitemapIndex,
  getPublicMissingType,
  getPublicGuide,
  getPublicRegion,
  getPublicRegionForAddress,
  isMissingPersonWithinDays,
  isSearchIndexableMissingPerson,
  PublicMissingPerson,
  PUBLIC_GUIDES,
  PUBLIC_MISSING_TYPES,
  PUBLIC_REGIONS,
  toPublicMissingPerson,
} from "./missingPersonSeo";
import {loadUiFeatureFlags, registerPublicRuntimeConfigRoute} from "./runtimeConfig";
import {registerPublicSearchRoutes} from "./search/routes";
import {getAlgoliaSearchConfig} from "./search/algolia-runtime";
import {registerReportRoutesV2} from "./reports/routes";
import {consumeReportingRateLimit} from "./reports/rate-limit";
import {registerAdminReportRoutes} from "./reports/admin-routes";
import {registerNotificationSubscriptionRoutes} from "./notifications/routes";
import {registerDashboardPreferenceRoutes} from "./dashboard/routes";
import {registerBannerRoutes} from "./banners/routes";
import {registerPublicExploreRoutes} from "./explore/routes";
import {loadPublicCaseCollaborationPreview, registerCommunityRoutes} from "./community/routes";
import {
  findUnsafePublicText,
  isCommunityKind,
  isDocumentId,
  normalizeCommunityTitle,
  normalizePublicNickname,
  projectThreads,
  PublicCaseCollaborationPreview,
  publicTextErrorMessage,
  toPublicCommunityPost,
} from "./community/contracts";
import {
  aggregateEvents,
  isAggregateOnly,
  buildSeoMetricsSummary,
  isSeoEventName,
  normalizeSeoMetricDay,
  normalizeSeoPageGroup,
  normalizeSeoSource,
  SEO_PAGE_GROUP_NAMES,
  SEO_SOURCE_NAMES,
  SeoEventName,
  SeoPageGroupName,
  SeoSourceName,
} from "./seoMetrics";
import {summarizeVitals} from "./impact/vitals";
import {isPublicOfficialMissingPerson, projectPublicMissingPerson} from "./publicMissingPersons";
import {registerPublicStatisticsRoutes} from "./statistics/routes";
import {registerPublicImpactRoutes} from "./impact/routes";
import {registerPublicDataAdminRoutes} from "./publicDataAdminRoutes";
import {registerDisplayRoutes} from "./display/routes";
import {registerShareStatus} from "./share/status";
import {registerBriefingRoutes} from "./briefing/routes";
import {officialUpdateKind, uniqueOfficialRows} from "./officialSync";
import {registerDisplayAdmin} from "./displayAdmin";
import {registerPublicDisasterRoutes} from "./disasters/routes";
import {syncNepalFloodStatistics} from "./disasters/nepalFlood";
import {syncChinaXizangFloodStatistics} from "./disasters/chinaXizangFlood";
export {importPoliceStatistics} from "./statistics/importStatistics";
export {publishImpactMonth, rejectImpactMonth, updateDataQualityIssue} from "./impact/callables";
export {renderSharePage} from "./share/renderSharePage";
export {processReportMediaUpload} from "./reports/media-pipeline";
export {enforceReportRetention} from "./reports/retention";
export {enforceClosedCasePolicy} from "./reports/case-lifecycle";
export {
  queueNotificationEvent,
  createNewMissingCaseNotification,
  targetNotificationEventTask,
  deliverNotificationTask,
  requeuePendingNotificationEvents,
} from "./notifications/dispatcher";
export {
  syncAlgoliaOfficialCase,
  syncAlgoliaPublicReport,
  syncAlgoliaNewsArticle,
} from "./search/algolia-sync";

// Firebase Admin 초기화
admin.initializeApp();

// Express 앱 생성
const app = express();
type AuthedRequest = Request & {user?: admin.auth.DecodedIdToken};
const db = admin.firestore();
const safe182EsntlId = defineSecret("SAFE182_ESNTL_ID");
const safe182AuthKey = defineSecret("SAFE182_AUTH_KEY");
const recaptchaSecret = defineSecret("RECAPTCHA_SECRET_KEY");
const naverApiHubClientId = defineSecret("NAVER_API_HUB_CLIENT_ID");
const naverApiHubClientSecret = defineSecret("NAVER_API_HUB_CLIENT_SECRET");

const REGION_DAILY_DOC = () => db.collection("stats").doc("regionDaily");
const REGION_METADATA_DOC = () => db.collection("stats").doc("regionMetadata");

const DEFAULT_REGION = REGION_ALIAS_LOOKUP["기타/미상"] ?? REGION_METADATA.find((region) => region.id === "unknown")!;
const REGION_STATS_HISTORY_DAYS = 120;
const SUB_REGION_FALLBACK_NAME = "기타";

const formatDateKey = (date: Date): string => {
  const year = date.getUTCFullYear();
  const month = `${date.getUTCMonth() + 1}`.padStart(2, "0");
  const day = `${date.getUTCDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateValue = (value: unknown): Date | null => {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    if (/^\d{8}$/.test(trimmed)) {
      const year = trimmed.slice(0, 4);
      const month = trimmed.slice(4, 6);
      const day = trimmed.slice(6, 8);
      const formatted = `${year}-${month}-${day}T00:00:00Z`;
      const parsed = new Date(formatted);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  if (typeof value === "number") {
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  if (value instanceof Date) {
    return new Date(value.getTime());
  }

  if (typeof value === "object" && value && "toDate" in value && typeof (value as any).toDate === "function") {
    try {
      const parsed = (value as any).toDate();
      return parsed instanceof Date && !isNaN(parsed.getTime()) ? parsed : null;
    } catch (error) {
      logger.warn("날짜 변환 실패", error);
      return null;
    }
  }

  return null;
};

const normalizeRegionToken = (token: string): string => {
  return token
    .replace(/\s+/g, "")
    .replace(/[^\u3131-\uD79D\w]/g, "")
    .trim();
};

const resolveRegionFromAddress = (address: unknown): RegionMetadata => {
  if (typeof address !== "string" || address.trim().length === 0) {
    return DEFAULT_REGION;
  }

  const tokens = address.trim().split(/\s+/);
  if (tokens.length === 0) {
    return DEFAULT_REGION;
  }

  const firstToken = normalizeRegionToken(tokens[0]);
  const firstMatch = REGION_ALIAS_LOOKUP[firstToken] || REGION_ALIAS_LOOKUP[tokens[0]] || findRegionByName(tokens[0]);
  if (firstMatch && firstMatch.id !== "unknown") {
    return firstMatch;
  }

  if (tokens.length > 1) {
    const combined = normalizeRegionToken(`${tokens[0]} ${tokens[1]}`);
    const combinedMatch = REGION_ALIAS_LOOKUP[combined] || REGION_ALIAS_LOOKUP[`${tokens[0]}${tokens[1]}`];
    if (combinedMatch && combinedMatch.id !== "unknown") {
      return combinedMatch;
    }
  }

  if (tokens.length > 1) {
    const secondToken = normalizeRegionToken(tokens[1]);
    const secondMatch = REGION_ALIAS_LOOKUP[secondToken] || REGION_ALIAS_LOOKUP[tokens[1]];
    if (secondMatch && secondMatch.id !== "unknown") {
      return secondMatch;
    }
  }

  return DEFAULT_REGION;
};

const buildSubRegionId = (parentId: string, name: string): string => {
  const normalized = normalizeRegionToken(name);
  const suffix = normalized.length > 0 ? normalized.toLowerCase() : "misc";
  return `${parentId}-${suffix}`;
};

const resolveSubRegionFromAddress = (address: unknown, parentRegion: RegionMetadata): {id: string; name: string} => {
  if (typeof address !== "string" || address.trim().length === 0) {
    return {id: buildSubRegionId(parentRegion.id, SUB_REGION_FALLBACK_NAME), name: SUB_REGION_FALLBACK_NAME};
  }

  const tokens = address.trim().split(/\s+/);
  if (tokens.length < 2) {
    return {id: buildSubRegionId(parentRegion.id, SUB_REGION_FALLBACK_NAME), name: SUB_REGION_FALLBACK_NAME};
  }

  let candidate = tokens[1];

  if (tokens.length >= 3) {
    const second = tokens[1];
    const third = tokens[2];
    if ((/시$/.test(second) || /군$/.test(second)) && (/구$/.test(third) || /군$/.test(third) || /동$/.test(third))) {
      candidate = `${second} ${third}`;
    }
  }

  if (normalizeRegionToken(candidate).length === 0 || candidate === parentRegion.name) {
    candidate = SUB_REGION_FALLBACK_NAME;
  }

  return {id: buildSubRegionId(parentRegion.id, candidate), name: candidate};
};

// CORS 설정
const corsOptions = {
  origin: function (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
    // 개발 환경 origin 목록
    const devOrigins = [
      "http://localhost:5173",
      "http://localhost:3001",
      "http://localhost:4173",
      "https://localhost:5173",
    ];

    // 배포 환경 origin 목록
    const prodOrigins = [
      "https://missing-person-alram.web.app",
      "https://missing-person-alram.firebaseapp.com",
    ];

    const allowedOrigins = [...devOrigins, ...prodOrigins];

    // origin이 없는 경우 (서버 간 통신)
    if (!origin) {
      return callback(null, true);
    }

    // 허용된 origin인 경우
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // development 환경에서는 모든 origin 허용
    logger.warn(`CORS 요청: ${origin}`);
    callback(null, true);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-recaptcha-token", "x-guest-id"],
};

app.use(cors(corsOptions));
app.use(express.json());
registerPublicRuntimeConfigRoute(app, db);
registerPublicSearchRoutes(app, db, {getAlgoliaConfig: getAlgoliaSearchConfig});
registerPublicExploreRoutes(app, db);
registerCommunityRoutes(app, db);
registerPublicStatisticsRoutes(app, db);
registerPublicImpactRoutes(app, db);
registerPublicDisasterRoutes(app, db);
registerDisplayRoutes(app, db);
registerShareStatus(app, db);
registerBriefingRoutes(app, db);

const SEO_SITEMAP_PAGE_SIZE = 1000;
const SEO_SITEMAP_MAX_PAGES = 50;
const SEO_COLLECTION_PAGE_SIZE = 24;
const isSafeCaseId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 200 && !/[\/\u0000-\u001f\u007f]/.test(value);

const seoulDateKey = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
};

const recordSeoEvent = async (
  event: SeoEventName,
  caseId: string | null,
  source: SeoSourceName,
  pageGroup: SeoPageGroupName,
  region?: string
): Promise<void> => {
  const day = seoulDateKey(new Date());
  const totalRef = db.collection("seoMetrics").doc(day);
  const batch = db.batch();
  const increments = Object.fromEntries(aggregateEvents(event).map((name) => [name, FieldValue.increment(1)]));
  batch.set(totalRef, {
    day,
    totals: increments,
    ...(region ? {regionViews: {[region]: FieldValue.increment(1)}} : {}),
    sources: {[source]: increments},
    pageGroups: {[pageGroup]: increments},
    updatedAt: FieldValue.serverTimestamp(),
  }, {merge: true});
  if (caseId) {
    const caseKey = crypto.createHash("sha256").update(caseId).digest("hex").slice(0, 24);
    const caseRef = totalRef.collection("cases").doc(caseKey);
    batch.set(caseRef, {
      caseKey,
      events: {[event]: FieldValue.increment(1)},
      updatedAt: FieldValue.serverTimestamp(),
    }, {merge: true});
  }
  await batch.commit();
};

// Both surfaces use one revision and one scan. Never retain private source documents.
const cachedPublication = revisionCache(async () => {
  const snapshot = await db.collection("missingPersons").where("seoVisible", "==", true).get();
  const visible = snapshot.docs.filter(doc => isSearchIndexableMissingPerson(doc.data()));
  return {
    persons: visible.map(doc => toPublicMissingPerson(doc.id, doc.data()))
      .sort((a, b) => (b.missingDate || "").localeCompare(a.missingDate || "")),
    api: visible.sort((a, b) => (b.get("updatedAt")?.toMillis?.() || 0) - (a.get("updatedAt")?.toMillis?.() || 0))
      .map(doc => projectPublicMissingPerson(doc.id, doc.data())!),
  };
});

const loadPublicSnapshot = async () => {
  let state: FirebaseFirestore.DocumentData | undefined;
  const {value, hit} = await cachedPublication(async () => {
    state = (await db.doc(SYNC_PATH).get()).data();
    return [state?.lastChangedAt, state?.publicationChangedAt].map(t => t?.toMillis?.() ?? 0).join("/");
  });
  const health = publicSyncHealth(state);
  const checkedAt = health.completeAt ? new Date(health.completeAt) : null;
  return {...value, hit, checkedAt, health};
};
const loadIndexablePersons = async () => (await loadPublicSnapshot()).persons;

app.get("/", servePublicHome(loadPublicSnapshot));

const collectionResponseHeaders = (hasPersons: boolean) => ({
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": hasPersons ? "index, follow, max-image-preview:large" : "noindex, follow",
});

const activeRegionLinks = (persons: ReturnType<typeof toPublicMissingPerson>[], limit = PUBLIC_REGIONS.length) => {
  const slugs = new Set(persons.map((person) => getPublicRegionForAddress(person.address)?.slug).filter(Boolean));
  return PUBLIC_REGIONS.filter((region) => slugs.has(region.slug)).slice(0, limit)
    .map((region) => ({href: `/missing/region/${region.slug}`, label: `${region.name} 실종자 현황`}));
};

const allRegionLinks = () => PUBLIC_REGIONS.map((region) => ({
  href: `/missing/region/${region.slug}`,
  label: `${region.name} 실종자 현황`,
}));

const allTypeLinks = () => PUBLIC_MISSING_TYPES.map((missingType) => ({
  href: `/missing/type/${missingType.slug}`,
  label: missingType.name,
}));

const publicSubRegionPath = (candidate: {regionSlug: string; slug: string}) =>
  `/missing/region/${candidate.regionSlug}/${encodeURIComponent(candidate.slug)}`;

app.get("/embed/region/:regionSlug", async (req: Request, res: Response) => {
  const region = req.params.regionSlug === "all" ? {slug: "all", name: "전국"} : getPublicRegion(req.params.regionSlug || "");
  if (!region) return res.status(404).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
  const nonce = crypto.randomBytes(18).toString("base64");
  return res.set({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, follow, noarchive",
    "Content-Security-Policy": `default-src 'none'; connect-src 'self'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors *; base-uri 'none'; form-action 'none'`,
  }).send(buildRegionEmbedHtml(region, {nonce, feed: req.query.feed, theme: req.query.theme}));
});

app.get("/guide/:guideSlug", (req: Request, res: Response) => {
  const guide = getPublicGuide(req.params.guideSlug || "");
  if (!guide) return res.status(404).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
  return res.status(200).set({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=0, s-maxage=3600, must-revalidate",
    "X-Robots-Tag": "index, follow, max-image-preview:large",
  }).send(buildGuideHtml(guide));
});

app.get("/missing", async (req: Request, res: Response) => {
  try {
    const allPersons = await loadIndexablePersons();
    const page = paginateCollection(allPersons, req.query.page, SEO_COLLECTION_PAGE_SIZE);
    if (!page) return res.status(404).set("X-Robots-Tag", "noindex, follow").send('해당 목록 페이지가 없습니다. <a href="/missing">전국 실종자 명단 보기</a>');
    const html = buildMissingPersonCollectionHtml({
      title: "전국 실종자 검색·조회·찾기 및 실종자 명단",
      description: "경찰청 안전Dream에서 현재 공개 수색 중인 최근 실종자를 이름, 지역, 인상착의로 검색하고 사진, 실종 날짜와 실종 발생 지역을 조회하세요.",
      canonicalPath: "/missing",
      eyebrow: "전국 실종자 공개 검색",
      supportingCopy: "경기·강원·충북·충남·전북·전남·경북·경남 8도와 제주, 서울·부산·대구·인천·광주·대전·울산·세종까지 전국 17개 시·도의 최근 실종자와 실종아동·치매환자·장애인 공개 수색 정보를 찾아볼 수 있습니다.",
      ...page,
      linkSections: [
        {heading: "지역별 실종자 현황", links: allRegionLinks()},
        {heading: "유형별 실종 정보", links: [
          ...allTypeLinks(),
          {href: "/missing/long-term", label: "장기 실종자 명단"},
          {href: "/missing/elderly", label: "고령 실종자 명단"},
          {href: "/missing/recent", label: "최근 실종자 현황"},
          {href: "/missing/statistics", label: "현재 공개 수색 정보 통계"},
        ]},
        {heading: "신고·목격 대응 안내", links: PUBLIC_GUIDES.map((guide) => ({
          href: `/guide/${guide.slug}`,
          label: guide.heading,
        }))},
      ],
    });
    return res.status(200).set(collectionResponseHeaders(page.totalCount > 0)).send(html);
  } catch (error) {
    logger.error("실종자 검색 SEO 페이지 생성 실패", error);
    return res.status(503).set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"}).send(buildGoneHtml());
  }
});

app.get("/missing/type/:typeSlug", async (req: Request, res: Response) => {
  const missingType = getPublicMissingType(req.params.typeSlug || "");
  if (!missingType) return res.status(404).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
  try {
    const allPersons = (await loadIndexablePersons()).filter((person) => missingType.types.includes(person.type));
    const page = paginateCollection(allPersons, req.query.page, SEO_COLLECTION_PAGE_SIZE);
    if (!page) return res.status(404).set("X-Robots-Tag", "noindex, follow").send('해당 목록 페이지가 없습니다. <a href="/missing">전국 실종자 명단 보기</a>');
    const html = buildMissingPersonCollectionHtml({
      title: missingType.title,
      description: missingType.description,
      canonicalPath: `/missing/type/${missingType.slug}`,
      eyebrow: missingType.eyebrow,
      listHeading: `${missingType.name} 공개 명단`,
      countDefinition: missingType.slug === "child"
        ? "실종 당시 아동으로 분류된 공개 사건입니다. 장기 실종의 경우 당시 나이와 현재 추정 나이를 함께 확인하세요."
        : `경찰청 안전Dream의 ${missingType.name} 공개 수색 정보입니다. 실종 일자와 발생 지역, 사진과 인상착의를 확인하세요.`,
      supportingCopy: "공식 출처에서 공개 중인 사건만 제공하며 이름, 지역, 실종 날짜와 인상착의를 확인해 수색 정보를 찾을 수 있습니다.",
      relatedLinks: [
        {href: "/missing", label: "전체 실종자 검색·조회"},
        {href: "/missing/recent", label: "최근 실종자 현황"},
        {href: "/missing/statistics", label: "현재 공개 수색 정보 통계"},
        missingType.slug === "child" ? {href: "/guide/missing-child-response", label: "아동 실종 시 대응 방법"} :
          missingType.slug === "dementia" ? {href: "/guide/dementia-missing-response", label: "치매환자 실종 시 대응 방법"} :
            {href: "/guide/missing-report", label: "실종 신고 방법"},
        ...activeRegionLinks(allPersons),
      ],
      ...page,
    });
    return res.status(200).set(collectionResponseHeaders(page.totalCount > 0)).send(html);
  } catch (error) {
    logger.error("대상별 실종자 SEO 페이지 생성 실패", {type: missingType.slug, error});
    return res.status(503).set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"}).send(buildGoneHtml());
  }
});

app.get("/missing/today", async (_req: Request, res: Response) => {
  return res.status(301).set({Location: "/missing/recent", "X-Robots-Tag": "noindex, follow"}).send();
});

app.get("/missing/recent", async (req: Request, res: Response) => {
  try {
    const allPersons = await loadIndexablePersons();
    const recentPersons = allPersons.filter((person) => isMissingPersonWithinDays(person, 30));
    const page = paginateCollection(recentPersons, req.query.page, SEO_COLLECTION_PAGE_SIZE);
    if (!page) return res.status(404).set("X-Robots-Tag", "noindex, follow").send('해당 목록 페이지가 없습니다. <a href="/missing">전국 실종자 명단 보기</a>');
    const today = seoulDateKey(new Date());
    const todayCount = recentPersons.filter((person) => person.missingDate && seoulDateKey(new Date(person.missingDate)) === today).length;
    const weekCount = recentPersons.filter((person) => isMissingPersonWithinDays(person, 7)).length;
    const html = buildMissingPersonCollectionHtml({
      title: "최근 실종자 현황·오늘 실종자 조회",
      description: "경찰청 안전Dream에서 현재 공개 중인 최근 30일 실종자 정보를 오늘·최근 7일·최근 30일 기준으로 확인하세요.",
      canonicalPath: "/missing/recent",
      eyebrow: "최근 공개 수색 정보",
      supportingCopy: `오늘 ${todayCount}건 · 최근 7일 ${weekCount}건 · 최근 30일 ${recentPersons.length}건입니다. 날짜는 공식 공개정보의 실종 일자를 기준으로 합니다.`,
      relatedLinks: [
        {href: "/missing", label: "전체 실종자 검색·조회"},
        {href: "/missing/statistics", label: "지역·유형별 공개 현황"},
        ...activeRegionLinks(recentPersons),
        ...PUBLIC_MISSING_TYPES.filter((missingType) => recentPersons.some((person) => missingType.types.includes(person.type)))
          .map((missingType) => ({href: `/missing/type/${missingType.slug}`, label: missingType.name})),
      ],
      listHeading: "최근 30일 공개 실종자",
      ...page,
    });
    return res.status(200).set(collectionResponseHeaders(page.totalCount > 0)).send(html);
  } catch (error) {
    logger.error("최근 실종자 SEO 페이지 생성 실패", error);
    return res.status(503).set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"}).send(buildGoneHtml());
  }
});

app.get("/missing/statistics", async (_req: Request, res: Response) => {
  try {
    const persons = await loadIndexablePersons();
    return res.status(200).set(collectionResponseHeaders(persons.length > 0))
      .send(buildMissingPersonStatisticsHtml(persons));
  } catch (error) {
    logger.error("실종자 공개정보 통계 페이지 생성 실패", error);
    return res.status(503).set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"}).send(buildGoneHtml());
  }
});

app.get("/missing/region/:regionSlug/:subRegionSlug", async (req: Request, res: Response) => {
  const region = getPublicRegion(req.params.regionSlug || "");
  if (!region) return res.status(404).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
  try {
    const candidates = buildPublicSubRegionCandidates(await loadIndexablePersons());
    const requestedSlug = (req.params.subRegionSlug || "").normalize("NFKC");
    const candidate = candidates.find((item) => item.regionSlug === region.slug && item.slug === requestedSlug);
    if (!candidate) return res.status(404).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
    const canonicalPath = publicSubRegionPath(candidate);
    const page = paginateCollection(candidate.persons, req.query.page, SEO_COLLECTION_PAGE_SIZE);
    if (!page) return res.status(404).set("X-Robots-Tag", "noindex, follow").send('해당 목록 페이지가 없습니다. <a href="/missing">전국 실종자 명단 보기</a>');
    const html = buildMissingPersonCollectionHtml({
      title: `${candidate.name} 실종자 현황·검색 | ${region.name}`,
      description: `${region.name} ${candidate.name}에서 현재 공개 수색 중인 실종자 정보를 사진, 인상착의, 실종 날짜와 함께 확인하세요.`,
      canonicalPath,
      district: candidate.name,
      eyebrow: `${region.name} ${candidate.name} 공개 수색 정보`,
      supportingCopy: `${candidate.name}에서 현재 공개 수색 중인 실종 정보는 ${candidate.persons.length}건입니다. 공개 수색 정보가 3건 이상인 시·군·구를 별도로 안내합니다.`,
      relatedLinks: [
        {href: `/missing/region/${region.slug}`, label: `${region.name} 전체 실종자 현황`},
        {href: "/missing", label: "전국 실종자 검색·조회"},
        {href: "/missing/recent", label: "최근 실종자 현황"},
      ],
      ...page,
      region,
    });
    return res.status(200).set(collectionResponseHeaders(true)).send(html);
  } catch (error) {
    logger.error("시·군·구 실종자 SEO 페이지 생성 실패", {region: region.slug, subRegion: req.params.subRegionSlug, error});
    return res.status(503).set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"}).send(buildGoneHtml());
  }
});

app.get("/missing/region/:regionSlug", async (req: Request, res: Response) => {
  const region = getPublicRegion(req.params.regionSlug || "");
  if (!region) return res.status(404).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
  try {
    const indexablePersons = await loadIndexablePersons();
    const allPersons = indexablePersons.filter((person) =>
      getPublicRegionForAddress(person.address)?.slug === region.slug);
    const subRegionLinks = buildPublicSubRegionCandidates(allPersons)
      .filter((candidate) => candidate.regionSlug === region.slug)
      .map((candidate) => ({href: publicSubRegionPath(candidate), label: `${candidate.name} 실종자 정보 ${candidate.persons.length}건`}));
    const page = paginateCollection(allPersons, req.query.page, SEO_COLLECTION_PAGE_SIZE);
    if (!page) return res.status(404).set("X-Robots-Tag", "noindex, follow").send('해당 목록 페이지가 없습니다. <a href="/missing">전국 실종자 명단 보기</a>');
    const html = buildMissingPersonCollectionHtml({
      region,
      title: `${region.aliases[region.aliases.length - 1]} 실종자 현황·최근 실종자 조회`,
      description: `${region.name}에서 현재 공개 수색 중인 최근 실종자를 찾고 사진, 인상착의, 실종 날짜와 실종 발생 지역을 조회하세요.`,
      canonicalPath: `/missing/region/${region.slug}`,
      eyebrow: `${region.name} 공개 수색 정보`,
      supportingCopy: `${region.name}에서 현재 공개 수색 중인 실종 정보는 ${allPersons.length}건입니다. 실종자 지도와 목록을 통해 최근 공개 수색 정보를 확인할 수 있으며, 공식 출처에서 종결된 사건은 검색 결과에서 제외됩니다.`,
      relatedLinks: [
        {href: "/missing", label: "전체 실종자 검색·조회"},
        {href: "/missing/recent", label: "최근 실종자 현황"},
        {href: "/missing/statistics", label: "지역·유형별 공개 현황"},
        ...allTypeLinks(),
      ],
      linkSections: subRegionLinks.length ? [{heading: `${region.name} 시·군·구 공개 수색 정보`, links: subRegionLinks}] : undefined,
      ...page,
    });
    return res.status(200).set(collectionResponseHeaders(page.totalCount > 0)).send(html);
  } catch (error) {
    logger.error("지역 실종자 SEO 페이지 생성 실패", {region: region.slug, error});
    return res.status(503).set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"}).send(buildGoneHtml());
  }
});

registerFocusedCollections(app, db, loadIndexablePersons, SEO_COLLECTION_PAGE_SIZE);

app.get("/missing/:caseId", async (req: Request, res: Response) => {
  const caseId = req.params.caseId?.trim();
  if (!caseId || caseId.length > 200) {
    return res.status(400).set("X-Robots-Tag", "noindex, nofollow").send(buildGoneHtml());
  }

  try {
    const snapshot = await db.collection("missingPersons").doc(caseId).get();
    const data = snapshot.data();
    if (!snapshot.exists || !data) {
      return res
        .status(404)
        .set({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=0, s-maxage=60, must-revalidate",
          "X-Robots-Tag": "noindex, nofollow, noarchive",
        })
        .send(buildGoneHtml());
    }
    if (!isSearchIndexableMissingPerson(data)) {
      return res
        .status(410)
        .set({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=0, s-maxage=60, must-revalidate",
          "X-Robots-Tag": "noindex, nofollow, noarchive",
        })
        .send(buildGoneHtml());
    }

    const person = toPublicMissingPerson(snapshot.id, data);
    const region = getPublicRegionForAddress(person.address);
    const relatedPersons = region ? (await loadIndexablePersons())
      .filter((candidate) => candidate.id !== person.id && getPublicRegionForAddress(candidate.address)?.slug === region.slug)
      .slice(0, 3) : [];
    let collaborationPreview: PublicCaseCollaborationPreview | null = null;
    try {
      collaborationPreview = await loadPublicCaseCollaborationPreview(db, caseId, 3);
    } catch (collaborationError) {
      logger.warn("실종자 SEO 상세 소통 미리보기 조회 실패", {caseId, error: collaborationError});
    }

    return res
      .status(200)
      .set({
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "index, follow, max-image-preview:large",
      })
      .send(buildMissingPersonHtml(person, [], relatedPersons, collaborationPreview));
  } catch (error) {
    logger.error("실종자 SEO 상세 페이지 생성 실패", {caseId, error});
    return res
      .status(503)
      .set({"Retry-After": "300", "X-Robots-Tag": "noindex, nofollow"})
      .send(buildGoneHtml());
  }
});

app.post("/api/seo/events", async (req: Request, res: Response) => {
  const {event, caseId} = req.body || {};
  const source = normalizeSeoSource(req.body?.source);
  const pageGroup = normalizeSeoPageGroup(req.body?.pageGroup);
  const normalizedCaseId = caseId == null || caseId === "" ? null : caseId;
  if (!isSeoEventName(event) || (normalizedCaseId !== null && !isSafeCaseId(normalizedCaseId))) {
    return res.status(400).json({success: false});
  }
  try {
    const region = event === "region_view" ? getPublicRegion(req.body?.region)?.slug : undefined;
    await recordSeoEvent(event, isAggregateOnly(event) ? null : normalizedCaseId, source, pageGroup, region);
    return res.status(204).send();
  } catch (error) {
    logger.warn("SEO 전환 이벤트 기록 실패", {event, error});
    return res.status(204).send();
  }
});

app.get("/sitemap-missing-persons.xml", async (_req: Request, res: Response) => {
  try {
    const count = (await loadIndexablePersons()).length;
    const pageCount = Math.min(SEO_SITEMAP_MAX_PAGES, Math.ceil(count / SEO_SITEMAP_PAGE_SIZE));
    const paths = Array.from({length: pageCount}, (_, index) => `/sitemaps/public-cases-${index + 1}.xml`);
    paths.push("/sitemaps/missing-collections.xml");
    paths.push("/sitemaps/missing-guides.xml");
    return res
      .status(200)
      .set({
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "private, no-store",
      })
      .send(buildSitemapIndex(paths));
  } catch (error) {
    logger.error("실종자 사이트맵 인덱스 생성 실패", error);
    return res.status(503).set("Retry-After", "300").send("Service Unavailable");
  }
});

app.get("/rss.xml", async (_req: Request, res: Response) => {
  try {
    const persons = [...(await loadIndexablePersons())].sort((a, b) =>
      (b.updatedAt?.getTime() || new Date(b.missingDate || 0).getTime()) -
      (a.updatedAt?.getTime() || new Date(a.missingDate || 0).getTime())).slice(0, 50);
    return res.status(200).set({
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "private, no-store",
    }).send(buildMissingPersonsRss(persons));
  } catch (error) {
    logger.error("실종자 RSS 생성 실패", error);
    return res.status(503).set("Retry-After", "300").send("Service Unavailable");
  }
});

const serveMissingPersonsSitemapPage = async (req: Request, res: Response) => {
  const page = Number(req.params.page);
  if (!Number.isInteger(page) || page < 1 || page > SEO_SITEMAP_MAX_PAGES) {
    return res.status(404).set("X-Robots-Tag", "noindex").send("Not Found");
  }
  try {
    // Count and slice the same eligible set so excluded records cannot displace the last page.
    const start = (page - 1) * SEO_SITEMAP_PAGE_SIZE;
    const persons = [...await loadIndexablePersons()].sort((a, b) => a.id.localeCompare(b.id))
      .slice(start, start + SEO_SITEMAP_PAGE_SIZE);
    if (!persons.length) return res.status(404).set("X-Robots-Tag", "noindex").send("Not Found");
    return res.status(200).set({
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "private, no-store",
    }).send(buildMissingPersonsSitemap(persons));
  } catch (error) {
    logger.error("실종자 분할 사이트맵 생성 실패", {page, error});
    return res.status(503).set("Retry-After", "300").send("Service Unavailable");
  }
};

app.get("/sitemaps/public-cases-:page.xml", serveMissingPersonsSitemapPage);
// Keep the previous child URL available while crawlers transition to the new sitemap index.
app.get("/sitemaps/missing-persons-:page.xml", serveMissingPersonsSitemapPage);

app.get("/sitemaps/missing-collections.xml", async (_req: Request, res: Response) => {
  try {
    const persons = await loadIndexablePersons();
    const regionSlugs = new Set(persons.map((person) => getPublicRegionForAddress(person.address)?.slug).filter(Boolean));
    const recentPersons = persons.filter((person) => isMissingPersonWithinDays(person, 30));
    const paths = PUBLIC_REGIONS.filter((region) => regionSlugs.has(region.slug))
      .map((region) => `/missing/region/${region.slug}`);
    PUBLIC_MISSING_TYPES.filter((missingType) => persons.some((person) => missingType.types.includes(person.type)))
      .reverse()
      .forEach((missingType) => paths.unshift(`/missing/type/${missingType.slug}`));
    if (persons.length) paths.unshift("/missing");
    if (persons.length) paths.push("/missing/statistics");
    if (recentPersons.length) paths.push("/missing/recent");
    paths.push(...await publishedFocusPaths(db, persons, seoulDateKey(new Date())));
    buildPublicSubRegionCandidates(persons).forEach((candidate) => paths.push(publicSubRegionPath(candidate)));
    return res.status(200).set({
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "private, no-store",
    }).send(buildCollectionSitemap(paths));
  } catch (error) {
    logger.error("실종자 컬렉션 사이트맵 생성 실패", error);
    return res.status(503).set("Retry-After", "300").send("Service Unavailable");
  }
});

app.get("/sitemaps/missing-guides.xml", (_req: Request, res: Response) => {
  return res.status(200).set({
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": "public, max-age=0, s-maxage=3600, must-revalidate",
  }).send(buildCollectionSitemap(PUBLIC_GUIDES.map((guide) => `/guide/${guide.slug}`),
    Object.fromEntries(PUBLIC_GUIDES.map((guide) => [`/guide/${guide.slug}`, guide.reviewed]))));
});

const ANONYMOUS_PREFIX = "익명";
const COMMENT_COLLECTION = "missingPersonComments";
const REPORT_COLLECTION = "commentReports";
const NOTIFICATION_COLLECTION = "commentNotifications";
const VIEW_LOG_COLLECTION = "viewLogs";
const MISSING_PERSON_COLLECTION = "missingPersons";
const DATA_DELETION_COLLECTION = "dataDeletionLogs";
const DATA_DELETION_SECRET = process.env.DATA_DELETION_SECRET;
const META_APP_SECRET = process.env.META_APP_SECRET || process.env.THREADS_APP_SECRET || process.env.FACEBOOK_APP_SECRET;

const rateLimitCache = new Map<string, {count: number; resetAt: number}>();
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5분

const isAdminUser = (user?: admin.auth.DecodedIdToken | null): boolean => {
  if (!user) return false;
  return ["reportModerator", "seniorModerator", "agencyOperator", "privacyOfficer", "systemAdmin"]
    .some((claim) => (user as Record<string, unknown>)[claim] === true);
};

const base64UrlDecode = (input: string): Buffer => {
  let normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4;
  if (pad === 2) {
    normalized += "==";
  } else if (pad === 3) {
    normalized += "=";
  } else if (pad !== 0) {
    normalized += "=".repeat(4 - pad);
  }
  return Buffer.from(normalized, "base64");
};

const decodeMetaSignedRequest = (signedRequest: string, secret: string) => {
  const [encodedSig, payload] = signedRequest.split(".", 2);
  if (!encodedSig || !payload) {
    throw new Error("INVALID_SIGNED_REQUEST_FORMAT");
  }

  const signature = base64UrlDecode(encodedSig);
  const expectedSignature = crypto.createHmac("sha256", secret).update(payload).digest();

  if (signature.length !== expectedSignature.length || !crypto.timingSafeEqual(signature, expectedSignature)) {
    throw new Error("INVALID_SIGNED_REQUEST_SIGNATURE");
  }

  const decodedPayload = base64UrlDecode(payload).toString("utf8");
  try {
    return JSON.parse(decodedPayload);
  } catch (error) {
    throw new Error("INVALID_SIGNED_REQUEST_PAYLOAD");
  }
};

type DeletionTaskResult = {
  task: string;
  success: boolean;
  count?: number;
  skipped?: boolean;
  message?: string;
};

const performDeletionTask = async (
  task: string,
  fn: () => Promise<{count?: number; skipped?: boolean}>,
  results: DeletionTaskResult[]
) => {
  try {
    const outcome = await fn();
    results.push({
      task,
      success: true,
      count: outcome.count,
      skipped: outcome.skipped,
    });
  } catch (error: any) {
    results.push({
      task,
      success: false,
      message: error?.message || "unknown-error",
    });
  }
};

const deleteDocIfExists = async (ref: FirebaseFirestore.DocumentReference): Promise<boolean> => {
  const snapshot = await ref.get();
  if (!snapshot.exists) {
    return false;
  }
  await ref.delete();
  return true;
};

const deleteDocsByQuery = async (
  collectionName: string,
  fieldPath: string,
  value: unknown
): Promise<number> => {
  const snapshot = await db.collection(collectionName).where(fieldPath, "==", value).get();
  if (snapshot.empty) {
    return 0;
  }

  let batch = db.batch();
  let writesInBatch = 0;
  let total = 0;
  const commits: Array<Promise<FirebaseFirestore.WriteResult[]>> = [];

  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref);
    writesInBatch += 1;
    total += 1;

    if (writesInBatch >= 400) {
      commits.push(batch.commit());
      batch = db.batch();
      writesInBatch = 0;
    }
  });

  if (writesInBatch > 0) {
    commits.push(batch.commit());
  }

  await Promise.all(commits);
  return total;
};

const removeUserFromCommentLikes = async (uid: string): Promise<number> => {
  const snapshot = await db.collection(COMMENT_COLLECTION).where("likedBy", "array-contains", uid).get();
  if (snapshot.empty) {
    return 0;
  }

  await Promise.all(
    snapshot.docs.map(async (doc) => {
      const data = doc.data() as MissingPersonComment;
      const newLikedBy = (data.likedBy || []).filter((likeUid) => likeUid !== uid);
      const newLikes = Math.max(0, newLikedBy.length);
      await doc.ref.update({
        likedBy: newLikedBy,
        likes: newLikes,
        updatedAt: Timestamp.now(),
      });
    })
  );

  return snapshot.size;
};

const removeUserFromCommentReports = async (uid: string): Promise<number> => {
  const snapshot = await db.collection(COMMENT_COLLECTION).where("reportedBy", "array-contains", uid).get();
  if (snapshot.empty) {
    return 0;
  }

  await Promise.all(
    snapshot.docs.map(async (doc) => {
      const data = doc.data() as MissingPersonComment;
      const newReportedBy = (data.reportedBy || []).filter((reportUid) => reportUid !== uid);
      const reportCount = newReportedBy.length;
      await doc.ref.update({
        reportedBy: newReportedBy,
        reportCount,
        reported: reportCount > 0,
        updatedAt: Timestamp.now(),
      });
    })
  );

  return snapshot.size;
};

const maskName = (name: unknown): string => {
  if (typeof name !== "string") {
    return "미상";
  }
  const trimmed = name.trim();
  if (!trimmed) {
    return "미상";
  }
  if (trimmed.length === 1) {
    return `${trimmed}**`;
  }
  return `${trimmed[0]}**`;
};

const REGION_NAME_REGEX = /^([가-힣]+(?:특별시|광역시|특별자치시|도|특별자치도))$/;
const EXCLUDED_REGIONS = new Set(["대한민국"]);

const pickRegionFromAddress = (address: string): string | null => {
  if (typeof address !== "string") {
    return null;
  }

  const tokens = address.trim().split(/\s+/);
  for (const token of tokens) {
    if (!token || EXCLUDED_REGIONS.has(token)) {
      continue;
    }
    if (REGION_NAME_REGEX.test(token)) {
      return token;
    }
  }

  return null;
};

const extractRegionFromData = (data: FirebaseFirestore.DocumentData | undefined): string => {
  if (!data) return "미상";
  const location = data.location;
  if (location && typeof location === "object") {
    const address = (location as any).address;
    if (typeof address === "string" && address.trim().length > 0) {
      const regionFromAddress = pickRegionFromAddress(address);
      if (regionFromAddress) {
        return regionFromAddress;
      }
    }
    const region = (location as any).region;
    if (typeof region === "string") {
      const trimmed = region.trim();
      if (trimmed && !EXCLUDED_REGIONS.has(trimmed)) {
        return trimmed;
      }
    }
  }
  return "미상";
};

const normalizeDateValue = (value: unknown): number | null => {
  if (!value) return null;
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
};

const getReportTimestamp = (report: any): number | null => {
  if (!report || typeof report !== "object") {
    return null;
  }

  const candidates: unknown[] = [
    report?.reportedBy?.reportedAt,
    report?.createdAt,
    report?.reportedAt,
    report?.syncedAt,
    report?.fetchedAt,
    report?.missingDate,
  ];

  for (const value of candidates) {
    const normalized = normalizeDateValue(value);
    if (normalized !== null) {
      return normalized;
    }
  }

  return null;
};

const getComparableSnapshot = (data: FirebaseFirestore.DocumentData | undefined) => {
  if (!data) {
    return null;
  }
  return {
    status: typeof data.status === "string" ? data.status : "unknown",
    type: typeof data.type === "string" ? data.type : "unknown",
    gender: typeof data.gender === "string" ? data.gender : "unknown",
    region: extractRegionFromData(data),
    missingDate: normalizeDateValue(data.missingDate),
  };
};

const shouldRecalculateMissingPersonStats = (
  before: FirebaseFirestore.DocumentData | undefined,
  after: FirebaseFirestore.DocumentData | undefined
): boolean => {
  if (!before && after) return true;
  if (before && !after) return true;
  if (!before || !after) return true;

  const prev = getComparableSnapshot(before);
  const next = getComparableSnapshot(after);
  if (!prev || !next) return true;

  return (
    prev.status !== next.status ||
    prev.type !== next.type ||
    prev.gender !== next.gender ||
    prev.region !== next.region ||
    prev.missingDate !== next.missingDate
  );
};

const aggregateMissingPersonSummary = async () => {
  const snapshot = await db.collection(MISSING_PERSON_COLLECTION).get();

  const totals = {
    total: snapshot.size,
    active: 0,
    found: 0,
    investigating: 0,
    other: 0,
  };

  const statusCounts: Record<string, number> = {};
  const typeCounts: Record<string, number> = {};
  const genderCounts: Record<string, number> = {};
  const regionCounts: Record<string, number> = {};

  const recentRecords: Array<{
    id: string;
    maskedName: string;
    status: string;
    type: string;
    gender: string;
    region: string;
    missingDateMs: number | null;
    missingDate: string | null;
    updatedAt: string | null;
    source: string;
  }> = [];

  snapshot.docs.forEach((doc) => {
    const data = doc.data() || {};

    const status = typeof data.status === "string" ? data.status : "unknown";
    statusCounts[status] = (statusCounts[status] || 0) + 1;
    if (status === "active") totals.active += 1;
    else if (status === "found") totals.found += 1;
    else if (status === "investigating") totals.investigating += 1;
    else totals.other += 1;

    const type = typeof data.type === "string" ? data.type : "unknown";
    typeCounts[type] = (typeCounts[type] || 0) + 1;

    const gender = typeof data.gender === "string" ? data.gender : "unknown";
    genderCounts[gender] = (genderCounts[gender] || 0) + 1;

    const region = extractRegionFromData(data);
    regionCounts[region] = (regionCounts[region] || 0) + 1;

    const missingDateMs = normalizeDateValue(data.missingDate);
    const updatedAtMs = normalizeDateValue(data.updatedAt);

    recentRecords.push({
      id: doc.id,
      maskedName: maskName(data.name),
      status,
      type,
      gender,
      region,
      missingDateMs,
      missingDate: missingDateMs ? new Date(missingDateMs).toISOString().slice(0, 10) : null,
      updatedAt: updatedAtMs ? new Date(updatedAtMs).toISOString() : null,
      source: typeof data.source === "string" ? data.source : "unknown",
    });
  });

  recentRecords.sort((a, b) => {
    const aValue = a.missingDateMs ?? 0;
    const bValue = b.missingDateMs ?? 0;
    return bValue - aValue;
  });

  const recent = recentRecords.slice(0, 20).map(({missingDateMs, ...rest}) => rest);

  const timestamp = Timestamp.now();

  const statusArray = Object.entries(statusCounts).map(([status, count]) => ({status, count}));
  statusArray.sort((a, b) => b.count - a.count);

  const typeArray = Object.entries(typeCounts).map(([type, count]) => ({type, count}));
  typeArray.sort((a, b) => b.count - a.count);

  const genderArray = Object.entries(genderCounts).map(([gender, count]) => ({gender, count}));
  genderArray.sort((a, b) => b.count - a.count);

  const regionArray = Object.entries(regionCounts).map(([region, count]) => ({region, count}));
  regionArray.sort((a, b) => b.count - a.count);

  const summaryDoc = {
    totals,
    statuses: statusArray,
    types: typeArray,
    genders: genderArray,
    regions: regionArray,
    recent,
    generatedAt: timestamp.toDate().toISOString(),
    updatedAt: timestamp,
  };

  await db.collection("stats").doc("summary").set(summaryDoc, {merge: false});
  return summaryDoc;
};

const serializeSummaryDocument = (data: FirebaseFirestore.DocumentData | null | undefined) => {
  if (!data) {
    return null;
  }

  const {updatedAt, ...rest} = data;
  let updatedAtIso: string | null = null;
  if (updatedAt instanceof Timestamp) {
    updatedAtIso = updatedAt.toDate().toISOString();
  } else if (updatedAt instanceof Date) {
    updatedAtIso = updatedAt.toISOString();
  } else if (typeof updatedAt === "string") {
    updatedAtIso = updatedAt;
  }

  return {
    ...rest,
    updatedAt: updatedAtIso,
  };
};

export const missingPersonSummaryUpdater = onDocumentWritten(
  {
    document: `${MISSING_PERSON_COLLECTION}/{personId}`,
    region: "asia-northeast3",
  },
  async (event) => {
    const beforeSnapshot = event.data?.before;
    const afterSnapshot = event.data?.after;

    const beforeData = beforeSnapshot && beforeSnapshot.exists ? beforeSnapshot.data() : undefined;
    const afterData = afterSnapshot && afterSnapshot.exists ? afterSnapshot.data() : undefined;

    if (!shouldRecalculateMissingPersonStats(beforeData, afterData)) {
      return;
    }

    try {
      await aggregateMissingPersonSummary();
    } catch (error: any) {
      logger.error("missingPersonSummaryUpdater 실패", error);
      throw error;
    }
  }
);

const authenticate = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({success: false, error: "인증이 필요합니다"});
    }

    const token = authHeader.split("Bearer ")[1];
    const decoded = await admin.auth().verifyIdToken(token);
    req.user = decoded;
    next();
  } catch (error: any) {
    logger.error("인증 실패", error);
    res.status(401).json({success: false, error: "인증 토큰이 유효하지 않습니다"});
  }
};

const requireAdmin = [
  authenticate,
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({success: false, error: "관리자 권한이 필요합니다"});
    }
    next();
  }
];

registerSyncHealth(app, db, requireAdmin);
registerWithdrawalAudit(app, db, requireAdmin);
registerSearchConsole(app, db, requireAdmin);

app.get("/api/admin/seo-metrics", requireAdmin, async (req: AuthedRequest, res: Response) => {
  const requestedRange = Number(req.query.range || 28);
  const rangeDays = [7, 28, 90].includes(requestedRange) ? requestedRange : 28;
  const end = new Date();
  const start = new Date(end.getTime() - (rangeDays - 1) * 24 * 60 * 60 * 1000);
  const startDate = seoulDateKey(start);
  const endDate = seoulDateKey(end);
  try {
    const snapshot = await db.collection("seoMetrics")
      .where(admin.firestore.FieldPath.documentId(), ">=", startDate)
      .where(admin.firestore.FieldPath.documentId(), "<=", endDate)
      .orderBy(admin.firestore.FieldPath.documentId(), "asc")
      .get();
    const rows = snapshot.docs.map((document) => normalizeSeoMetricDay(document.id, document.data(), PUBLIC_REGIONS));
    return res.status(200).set("Cache-Control", "private, no-store").json({
      success: true,
      summary: buildSeoMetricsSummary(rows, rangeDays, startDate, endDate),
      vitals: summarizeVitals(snapshot.docs.map(doc => doc.data())),
      sourceBuckets: SEO_SOURCE_NAMES,
      pageGroupBuckets: SEO_PAGE_GROUP_NAMES,
      generatedAt: new Date().toISOString(),
      measurementNote: "검색 리퍼러와 랜딩 위치는 허용된 채널·페이지 그룹 버킷만 저장합니다. 재방문 판별용 시각은 브라우저에만 남고 서버에는 원문 URL과 방문자 식별정보를 저장하지 않습니다.",
    });
  } catch (error) {
    logger.error("SEO 전환 지표 조회 실패", error);
    return res.status(500).json({success: false, error: "SEO_METRICS_READ_FAILED"});
  }
});

const rateLimit = (keyExtractor: (req: AuthedRequest) => string) => {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const key = keyExtractor(req);
    if (!key) {
      return res.status(400).json({success: false, error: "잘못된 요청입니다"});
    }

    const now = Date.now();
    const entry = rateLimitCache.get(key);
    if (!entry || entry.resetAt < now) {
      rateLimitCache.set(key, {count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS});
      return next();
    }

    if (entry.count >= RATE_LIMIT_MAX) {
      return res.status(429).json({success: false, error: "요청 한도를 초과했습니다"});
    }

    entry.count += 1;
    rateLimitCache.set(key, entry);
    next();
  };
};

const ensureRecaptcha = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const action = recaptchaActionForRoute(req.route?.path);
  const result = await verifyRecaptcha({
    token: req.get("x-recaptcha-token") || "",
    expectedAction: action,
    secret: process.env.RECAPTCHA_SECRET_KEY || "",
    minScore: process.env.RECAPTCHA_MIN_SCORE || "0.5",
    emulator: process.env.FUNCTIONS_EMULATOR === "true",
  });
  if (!result.ok) {
    logger.warn("reCAPTCHA request rejected", {code: result.code, action});
    return res.status(result.code === "RECAPTCHA_UNAVAILABLE" ? 503 : 403).json({
      success: false, code: result.code,
      error: result.code === "RECAPTCHA_UNAVAILABLE" ?
        "보안 인증 서비스에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요." :
        "보안 인증에 실패했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.",
    });
  }
  next();
};

registerReportRoutesV2(app, {
  db,
  authenticate,
  ensureRecaptcha,
  rateLimit: async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({success: false, error: "AUTH_REQUIRED"});
    try {
      const outcome = await consumeReportingRateLimit(db, uid);
      res.set("X-RateLimit-Remaining", String(outcome.remaining));
      if (!outcome.allowed) {
        res.set("Retry-After", String(outcome.retryAfterSeconds));
        return res.status(429).json({success: false, error: "REPORT_RATE_LIMITED"});
      }
      return next();
    } catch {
      return res.status(503).json({success: false, error: "RATE_LIMIT_UNAVAILABLE"});
    }
  },
});
registerAdminReportRoutes(app, {db, authenticate});
registerNotificationSubscriptionRoutes(app, {db, authenticate});
registerDashboardPreferenceRoutes(app, {db, authenticate});
registerBannerRoutes(app, {db, authenticate});
registerPublicDataAdminRoutes(app, {db, authenticate});
registerDisplayAdmin(app, db, authenticate);
registerCommunityNews(app, db, requireAdmin);

const buildAnonymousName = () => {
  const random = Math.floor(Math.random() * 900) + 100;
  return `${ANONYMOUS_PREFIX}${random}`;
};

const mapCommentDoc = (doc: FirebaseFirestore.DocumentSnapshot<FirebaseFirestore.DocumentData>): MissingPersonComment => {
  const data = doc.data() as MissingPersonComment;
  return {
    ...data,
    commentId: doc.id,
  };
};

const isEligiblePublicCommentCase = async (caseId: string): Promise<boolean> => {
  if (!isDocumentId(caseId)) return false;
  const snapshot = await db.collection(MISSING_PERSON_COLLECTION).doc(caseId).get();
  return snapshot.exists && isPublicOfficialMissingPerson(snapshot.data() || {});
};

const isVisibleComment = async (comment: MissingPersonComment, tx?: FirebaseFirestore.Transaction) => {
  if (!toPublicCommunityPost(comment)) return false;
  const read = (ref: FirebaseFirestore.DocumentReference) => tx ? tx.get(ref) : ref.get();
  if (comment.parentCommentId) {
    const snapshot = await read(db.collection(COMMENT_COLLECTION).doc(comment.parentCommentId));
    const parent = snapshot.exists ? toPublicCommunityPost(mapCommentDoc(snapshot)) : null;
    if (!parent || parent.parentId || parent.caseId !== comment.missingPersonId) return false;
  }
  if (comment.standalone === true) return true;
  const person = await read(db.collection(MISSING_PERSON_COLLECTION).doc(comment.missingPersonId));
  return person.exists && isPublicOfficialMissingPerson(person.data() || {});
};

const invalidTitle = "제목은 개인정보나 외부 링크 없이 1~80자로 입력해 주세요";

// The board displays a stored count. Change it once per visibility transition,
// including automatic moderation and repeated hide/delete requests.
const updateReplyVisibility = async (
  tx: FirebaseFirestore.Transaction, comment: MissingPersonComment, hidden: boolean,
) => {
  if (!isDocumentId(comment.parentCommentId) || comment.isDeleted || !!comment.isHidden === hidden) return;
  const ref = db.collection(COMMENT_COLLECTION).doc(comment.parentCommentId);
  const parent = await tx.get(ref);
  if (!parent.exists || parent.get("missingPersonId") !== comment.missingPersonId) return;
  const count = Number(parent.get("replyCount")) || 0;
  tx.update(ref, {replyCount: Math.max(0, count + (hidden ? -1 : 1))});
};

const resolveCommentNickname = async (userId: string, isAnonymous: boolean): Promise<string | null> => {
  if (isAnonymous) return buildAnonymousName();
  const userSnapshot = await db.collection("users").doc(userId).get();
  return normalizePublicNickname(userSnapshot.data()?.publicNickname);
};

const validatePublicCommentContent = (value: unknown): string | null => {
  if (typeof value !== "string") return "내용은 10자 이상이어야 합니다";
  const normalized = value.trim();
  if (normalized.length < 10 || normalized.length > 500) return "내용은 10자 이상 500자 이하여야 합니다";
  const unsafeReason = findUnsafePublicText(normalized);
  return unsafeReason ? publicTextErrorMessage(unsafeReason) : null;
};

const normalizeCommentImageUrls = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.length <= 2048)
    .slice(0, 3);
};

const notifyCommentReply = async (parent: MissingPersonComment, reply: MissingPersonComment) => {
  if (!parent.userId || parent.userId === reply.userId) return;

  const notificationRef = db.collection(NOTIFICATION_COLLECTION).doc();
  await notificationRef.set({
    notificationId: notificationRef.id,
    userId: parent.userId,
    commentId: parent.commentId,
    missingPersonId: reply.missingPersonId,
    replyCommentId: reply.commentId,
    type: "reply",
    isRead: false,
    createdAt: Timestamp.now(),
  });

  try {
    const tokenSnap = await db.collection("userTokens").doc(parent.userId).get();
    const tokenData = tokenSnap.data() || {};
    const tokens = Object.keys((tokenData.tokens || {}) as Record<string, unknown>);
    if (tokens.length === 0) return;

    await admin.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: "새 답글이 달렸습니다",
        body: `${reply.nickname}: ${reply.content.slice(0, 80)}`,
      },
      data: {
        intent: "community-reply",
        commentId: parent.commentId,
        replyCommentId: reply.commentId,
        missingPersonId: reply.missingPersonId,
        url: `/community?${reply.missingPersonId ? `personId=${encodeURIComponent(reply.missingPersonId)}&` : ""}itemId=${encodeURIComponent(reply.commentId)}`,
      },
    });
  } catch (error: any) {
    logger.warn("답글 푸시 알림 발송 실패 (인앱 알림은 유지)", error?.message || error);
  }
};

// 헬스 체크
app.get("/health", (req: Request, res: Response) => {
  res.json({
    status: "healthy",
    service: "missing-person-firebase-functions",
    timestamp: new Date().toISOString(),
  });
});

// 서버 상태
app.get("/api/status", (req: Request, res: Response) => {
  res.json({
    server: "running",
    service: "missing-person-reports",
    environment: "production",
    platform: "firebase-functions",
  });
});

const parseNewsDateQuery = (value: unknown, endOfDay = false): Date | undefined => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const suffix = endOfDay ? "T23:59:59.999+09:00" : "T00:00:00.000+09:00";
  const parsed = new Date(`${value}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const NAVER_CASE_SEARCH_DAILY_LIMIT = 5000;
const NAVER_CASE_SEARCH_PER_CASE_DAILY_LIMIT = 20;

const consumeCaseNewsSearchQuota = async (caseId: string, requestCost: number): Promise<"OK" | "CASE_LIMIT" | "DAILY_LIMIT"> => {
  const dayKey = formatDateKey(new Date(Date.now() + 9 * 60 * 60 * 1000));
  const caseKey = crypto.createHash("sha256").update(caseId).digest("hex").slice(0, 32);
  const quotaRef = db.collection("serviceQuotas").doc(`naver-case-search-${dayKey}`);

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(quotaRef);
    const data = snapshot.exists ? snapshot.data() as Record<string, any> : {};
    const total = Number.isFinite(data.total) ? Number(data.total) : 0;
    const cases = data.cases && typeof data.cases === "object" ? {...data.cases} : {};
    const caseCount = Number.isFinite(cases[caseKey]) ? Number(cases[caseKey]) : 0;

    if (total + requestCost > NAVER_CASE_SEARCH_DAILY_LIMIT) return "DAILY_LIMIT";
    if (caseCount >= NAVER_CASE_SEARCH_PER_CASE_DAILY_LIMIT) return "CASE_LIMIT";

    cases[caseKey] = caseCount + 1;
    transaction.set(quotaRef, {
      source: "NAVER_API_HUB",
      purpose: "CASE_CONTEXT_SEARCH_RATE_LIMIT",
      dayKey,
      total: total + requestCost,
      cases,
      updatedAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 8 * 24 * 60 * 60 * 1000),
    }, {merge: false});
    return "OK";
  });
};

const cleanupExpiredCaseNewsSearchQuotas = async (): Promise<number> => {
  const snapshot = await db.collection("serviceQuotas")
    .where("expiresAt", "<=", Timestamp.now())
    .limit(400)
    .get();
  if (snapshot.empty) return 0;
  const batch = db.batch();
  snapshot.docs.forEach((document) => batch.delete(document.ref));
  await batch.commit();
  return snapshot.size;
};

app.get("/api/news", async (req: Request, res: Response) => {
  try {
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    const from = parseNewsDateQuery(req.query.from);
    const to = parseNewsDateQuery(req.query.to, true);

    if (req.query.from && !from) {
      return res.status(400).json({success: false, error: "from은 YYYY-MM-DD 형식이어야 합니다"});
    }
    if (req.query.to && !to) {
      return res.status(400).json({success: false, error: "to는 YYYY-MM-DD 형식이어야 합니다"});
    }
    if (from && to && from.getTime() > to.getTime()) {
      return res.status(400).json({success: false, error: "from은 to보다 늦을 수 없습니다"});
    }

    const result = await listNaverNews(db, {limit, cursor, from, to});
    res.set("Cache-Control", "no-store");
    return res.json({
      success: true,
      source: "NAVER_API_HUB",
      sourceLabel: "NAVER 검색 결과",
      mode: "HISTORY_CACHE",
      query: process.env.NAVER_NEWS_QUERY?.trim() || DEFAULT_NAVER_NEWS_QUERY,
      retentionDays: NAVER_NEWS_CACHE_DAYS,
      ...result,
    });
  } catch (error: any) {
    if (error?.message === "INVALID_NEWS_CURSOR") {
      return res.status(400).json({success: false, error: "뉴스 cursor가 유효하지 않습니다"});
    }
    logger.error("뉴스 목록 조회 실패", error);
    return res.status(500).json({success: false, error: "뉴스 목록을 불러오지 못했습니다"});
  }
});

app.get("/api/missing-persons/:caseId/news-search", async (req: Request, res: Response) => {
  const {caseId} = req.params;
  try {
    if (!caseId || caseId.length > 128 || /[\/\u0000-\u001f\u007f]/.test(caseId)) {
      return res.status(400).json({success: false, error: "유효한 실종자 식별코드가 필요합니다"});
    }

    const requestedLimit = typeof req.query.limit === "string" ? Number(req.query.limit) : 20;
    const limit = Number.isFinite(requestedLimit) ? Math.min(20, Math.max(1, Math.floor(requestedLimit))) : 20;
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;

    const caseSnapshot = await db.collection("missingPersons").doc(caseId).get();
    if (!caseSnapshot.exists) {
      return res.status(404).json({success: false, error: "실종자 정보를 찾을 수 없습니다"});
    }

    const caseData = caseSnapshot.data() as Record<string, unknown>;
    if (!isPublicOfficialMissingPerson(caseData)) return res.status(410).json({success: false});
    const searchPlan = buildCaseNewsSearchPlan(caseData);
    if (!searchPlan) {
      return res.status(422).json({
        success: false,
        error: "이름이 비공개이거나 불명확해 개별 뉴스 검색을 제공할 수 없습니다",
      });
    }

    const quota = await consumeCaseNewsSearchQuota(caseId, searchPlan.queries.length);
    if (quota !== "OK") {
      return res.status(429).json({
        success: false,
        error: quota === "CASE_LIMIT"
          ? "이 실종자에 대한 오늘의 뉴스 검색 한도를 초과했습니다"
          : "오늘의 뉴스 검색 한도를 초과했습니다",
      });
    }

    const clientId = naverApiHubClientId.value();
    const clientSecret = naverApiHubClientSecret.value();
    if (!clientId || !clientSecret) {
      return res.status(503).json({success: false, error: "NAVER 뉴스 검색 설정이 완료되지 않았습니다"});
    }

    const result = await searchCaseNaverNews({clientId, clientSecret}, searchPlan.queries, limit, cursor);
    res.set("Cache-Control", "private, no-store");
    return res.json({
      success: true,
      source: "NAVER_API_HUB",
      sourceLabel: "NAVER 검색 결과",
      mode: "CASE_CONTEXT_SEARCH",
      query: searchPlan.queries[0],
      queries: searchPlan.queries,
      searchCriteria: searchPlan.criteria,
      retentionDays: 0,
      associationStored: false,
      caseContext: {
        id: caseSnapshot.id,
        name: searchPlan.criteria.name,
        verification: "UNVERIFIED_SEARCH_RESULTS",
      },
      ...result,
    });
  } catch (error: any) {
    const message = typeof error?.message === "string" ? error.message : "UNKNOWN";
    logger.error("실종자별 NAVER 뉴스 검색 실패", {caseId, code: message});
    if (message === "INVALID_CASE_NEWS_CURSOR") {
      return res.status(400).json({success: false, error: "뉴스 cursor가 유효하지 않습니다"});
    }
    if (message.startsWith("NAVER_NEWS_API_")) {
      return res.status(502).json({success: false, error: "NAVER 뉴스 검색에 일시적으로 실패했습니다"});
    }
    return res.status(500).json({success: false, error: "실종자별 뉴스 검색에 실패했습니다"});
  }
});

app.get("/api/admin/reports/summary", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const docSnap = await db.collection("stats").doc("summary").get();
    if (!docSnap.exists) {
      const summary = await aggregateMissingPersonSummary();
      return res.json({
        success: true,
        summary: serializeSummaryDocument(summary),
        regenerated: true,
      });
    }

    res.json({
      success: true,
      summary: serializeSummaryDocument(docSnap.data()),
      regenerated: false,
    });
  } catch (error: any) {
    logger.error("요약 리포트 조회 실패", error);
    res.status(500).json({
      success: false,
      error: "리포트 데이터를 불러오지 못했습니다",
    });
  }
});

app.post("/api/admin/reports/summary/recalculate", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const summary = await aggregateMissingPersonSummary();
    res.json({
      success: true,
      summary: serializeSummaryDocument(summary),
    });
  } catch (error: any) {
    logger.error("요약 리포트 재계산 실패", error);
    res.status(500).json({
      success: false,
      error: "리포트를 재계산하지 못했습니다",
    });
  }
});

app.get("/api/auth/data-deletion", (req: Request, res: Response) => {
  res.json({
    success: true,
    message: "Submit a POST request to this endpoint with a user identifier (uid) to remove user data.",
    requirements: {
      tokenHeader: DATA_DELETION_SECRET ? "x-deletion-token" : null,
      supportedBodyFields: ["uid", "user_id", "userId", "signed_request"],
      statusEndpoint: "/api/auth/data-deletion/status?code={confirmation_code}",
    },
  });
});

app.get("/api/auth/data-deletion/status", async (req: Request, res: Response) => {
  try {
    const {code} = req.query;
    if (typeof code !== "string" || code.trim().length === 0) {
      return res.status(400).json({success: false, error: "code 파라미터가 필요합니다"});
    }

    const docRef = db.collection(DATA_DELETION_COLLECTION).doc(code.trim());
    const snapshot = await docRef.get();

    if (!snapshot.exists) {
      return res.status(404).json({success: false, error: "삭제 요청을 찾을 수 없습니다"});
    }

    res.json({
      success: true,
      ...snapshot.data(),
    });
  } catch (error: any) {
    logger.error("데이터 삭제 상태 조회 실패", error);
    res.status(500).json({
      success: false,
      error: "데이터 삭제 상태 조회 중 오류가 발생했습니다",
    });
  }
});

app.post("/api/auth/data-deletion", async (req: Request, res: Response) => {
  try {
    const results: DeletionTaskResult[] = [];
    const tokenFromHeader = req.headers["x-deletion-token"] as string | undefined;
    const tokenFromQuery = typeof req.query.token === "string" ? req.query.token : undefined;
    const tokenFromBody = typeof req.body?.token === "string" ? req.body.token : undefined;
    const providedToken = tokenFromHeader || tokenFromQuery || tokenFromBody;

    if (DATA_DELETION_SECRET && DATA_DELETION_SECRET !== providedToken) {
      return res.status(403).json({success: false, error: "삭제 토큰이 유효하지 않습니다"});
    }

    let uidCandidate: unknown =
      req.body?.uid ??
      req.body?.user_id ??
      req.body?.userId ??
      req.query?.uid ??
      req.query?.user_id ??
      req.query?.userId;

    let signedRequestPayload: any = null;
    const signedRequest = typeof req.body?.signed_request === "string" ? req.body.signed_request : undefined;

    if (!uidCandidate && signedRequest) {
      if (!META_APP_SECRET) {
        return res.status(400).json({
          success: false,
          error: "signed_request를 처리하려면 META_APP_SECRET 환경 변수가 필요합니다",
        });
      }

      try {
        signedRequestPayload = decodeMetaSignedRequest(signedRequest, META_APP_SECRET);
        uidCandidate = signedRequestPayload?.user_id ?? signedRequestPayload?.userId ?? signedRequestPayload?.uid;
      } catch (error: any) {
        return res.status(400).json({
          success: false,
          error: "SIGNED_REQUEST_INVALID",
          details: error?.message || "Failed to verify signed_request",
        });
      }
    }

    if (typeof uidCandidate !== "string" || uidCandidate.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: "삭제할 사용자 uid가 필요합니다",
      });
    }

    const uid = uidCandidate.trim();

    await performDeletionTask(
      "auth.deleteUser",
      async () => {
        try {
          await admin.auth().deleteUser(uid);
          return {count: 1};
        } catch (error: any) {
          if (error?.code === "auth/user-not-found") {
            return {count: 0, skipped: true};
          }
          throw error;
        }
      },
      results
    );

    await performDeletionTask(
      "firestore.users",
      async () => {
        const deleted = await deleteDocIfExists(db.collection("users").doc(uid));
        return {count: deleted ? 1 : 0, skipped: !deleted};
      },
      results
    );

    await performDeletionTask(
      "firestore.userTokens",
      async () => {
        const deleted = await deleteDocIfExists(db.collection("userTokens").doc(uid));
        return {count: deleted ? 1 : 0, skipped: !deleted};
      },
      results
    );

    await performDeletionTask(
      "firestore.missing_persons",
      async () => {
        const count = await deleteDocsByQuery("missing_persons", "reportedBy.uid", uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.missingPersonComments",
      async () => {
        const count = await deleteDocsByQuery(COMMENT_COLLECTION, "userId", uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.commentNotifications",
      async () => {
        const count = await deleteDocsByQuery(NOTIFICATION_COLLECTION, "userId", uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.commentReports",
      async () => {
        const count = await deleteDocsByQuery(REPORT_COLLECTION, "reportedBy", uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.activeSessions",
      async () => {
        const count = await deleteDocsByQuery("activeSessions", "userId", uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.viewLogs",
      async () => {
        const count = await deleteDocsByQuery(VIEW_LOG_COLLECTION, "viewerId", uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.commentLikesArrayCleanup",
      async () => {
        const count = await removeUserFromCommentLikes(uid);
        return {count};
      },
      results
    );

    await performDeletionTask(
      "firestore.commentReportsArrayCleanup",
      async () => {
        const count = await removeUserFromCommentReports(uid);
        return {count};
      },
      results
    );

    const allSuccessful = results.every((task) => task.success);
    const timestamp = Timestamp.now();
    const deletionCode = `${uid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

    const protocolHeader = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
    const hostHeader = (req.headers["x-forwarded-host"] as string) || req.get("host") || "";
    const statusUrl = `${protocolHeader}://${hostHeader}/api/auth/data-deletion/status?code=${encodeURIComponent(deletionCode)}`;

    await db.collection(DATA_DELETION_COLLECTION).doc(deletionCode).set({
      code: deletionCode,
      uid,
      processedAt: timestamp,
      success: allSuccessful,
      tasks: results,
      signedRequest: !!signedRequest,
      requester: {
        ip: req.ip,
        userAgent: req.get("user-agent") || null,
        tokenProvided: !!providedToken,
      },
      metaPayload: signedRequestPayload || null,
    });

    res.json({
      url: statusUrl,
      confirmation_code: deletionCode,
      success: allSuccessful,
      tasks: results,
    });
  } catch (error: any) {
    logger.error("데이터 삭제 처리 실패", error);
    res.status(500).json({
      success: false,
      error: "데이터 삭제 처리 중 오류가 발생했습니다",
      details: error?.message || "unknown-error",
    });
  }
});

const incrementViewHandler = async (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  try {
    const id = req.params.id;
    if (!id || id.includes("/")) return res.sendStatus(400);
    const ref = db.collection(MISSING_PERSON_COLLECTION).doc(id);
    const result = await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const person = snapshot.data();
      if (!person || !isSearchIndexableMissingPerson(person)) return null;
      // No account, guest or per-view documents. Views must not change the
      // source modification timestamp used for public freshness and lastmod.
      const viewCount = (Number(person.viewCount) || 0) + 1;
      const viewStats = {total: viewCount, lastViewed: Date.now()};
      transaction.update(ref, {viewCount, viewStats});
      return {viewCount, viewStats};
    });
    if (!result) return res.sendStatus(404);
    return res.json({success: true, ...result});
  } catch {
    logger.error("조회수 증가 실패");
    return res.sendStatus(500);
  }
};

app.post("/api/views/:id/increment", incrementViewHandler);
app.post("/views/:id/increment", incrementViewHandler);

const getTopViewsHandler = async (req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 10, 50);

    const snapshot = await db.collection(MISSING_PERSON_COLLECTION)
      .where("status", "==", "active")
      .orderBy("viewCount", "desc")
      .limit(limit)
      .get();

    const persons = snapshot.docs.map(doc => projectPublicMissingPerson(doc.id, doc.data())).filter(Boolean);

    res.json({
      persons,
      count: persons.length,
    });
  } catch (error: any) {
    logger.error("상위 조회수 목록 조회 실패", error);
    res.status(500).json({
      error: "상위 조회수 목록 조회에 실패했습니다.",
      details: error?.message || "unknown-error",
    });
  }
};

app.get("/api/views/top", getTopViewsHandler);
app.get("/views/top", getTopViewsHandler);

const getViewHandler = async (req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const {id} = req.params;
    if (!id) {
      return res.status(400).json({error: "실종자 ID가 필요합니다."});
    }

    const personSnap = await db.collection(MISSING_PERSON_COLLECTION).doc(id).get();
    if (!personSnap.exists || !isPublicOfficialMissingPerson(personSnap.data())) {
      return res.status(404).json({error: "실종자 정보를 찾을 수 없습니다."});
    }

    const data = personSnap.data() || {};
    res.json({
      viewCount: data.viewCount || 0,
      viewStats: data.viewStats || {total: data.viewCount || 0},
    });
  } catch (error: any) {
    logger.error("조회수 조회 실패", error);
    res.status(500).json({
      error: "조회수 조회에 실패했습니다.",
      details: error?.message || "unknown-error",
    });
  }
};

app.get("/api/views/:id", getViewHandler);
app.get("/views/:id", getViewHandler);

app.get("/api/community/feed", async (req: Request, res: Response) => {
  try {
    const {type, order = "latest", missingPersonId, limit = "100"} = req.query;
    const size = Math.min(parseInt(limit as string, 10) || 100, 200);
    let queryRef = db.collection(COMMENT_COLLECTION) as FirebaseFirestore.Query<FirebaseFirestore.DocumentData>;

    if (order === "popular") {
      queryRef = queryRef.orderBy("likes", "desc");
    } else {
      queryRef = queryRef.orderBy("createdAt", "desc");
    }

    const snapshot = await queryRef.limit(size).get();
    const rawComments = snapshot.docs
      .map(mapCommentDoc)
      .filter((comment) => !type || comment.type === type)
      .filter((comment) => !missingPersonId || comment.missingPersonId === missingPersonId);
    const caseIds = Array.from(new Set(rawComments.map((comment) => comment.missingPersonId).filter(isDocumentId)));
    const caseSnapshots = caseIds.length > 0
      ? await db.getAll(...caseIds.map((caseId) => db.collection(MISSING_PERSON_COLLECTION).doc(caseId)))
      : [];
    const eligibleCaseIds = new Set(caseSnapshots
      .filter((document) => document.exists && isPublicOfficialMissingPerson(document.data() || {}))
      .map((document) => document.id));
    const comments = projectThreads(rawComments).filter((post) => !post.caseId || eligibleCaseIds.has(post.caseId));

    res.json({success: true, count: comments.length, comments});
  } catch (error: any) {
    logger.error("소통 피드 조회 실패", error);
    res.status(500).json({success: false, error: "소통 피드를 불러오지 못했습니다"});
  }
});

app.get("/api/comments/:missingPersonId", async (req: Request, res: Response) => {
  try {
    const {missingPersonId} = req.params;
    const {type, order = "latest", limit = "50"} = req.query;

    if (!missingPersonId) {
      return res.status(400).json({success: false, error: "missingPersonId가 필요합니다"});
    }
    if (!await isEligiblePublicCommentCase(missingPersonId)) {
      return res.status(404).json({success: false, error: "공개 대상 사건을 찾을 수 없습니다"});
    }

    let queryRef = db.collection(COMMENT_COLLECTION)
      .where("missingPersonId", "==", missingPersonId) as FirebaseFirestore.Query<FirebaseFirestore.DocumentData>;

    if (type && typeof type === "string") {
      queryRef = queryRef.where("type", "==", type);
    }

    if (order === "popular") {
      queryRef = queryRef.orderBy("likes", "desc").orderBy("createdAt", "desc");
    } else {
      queryRef = queryRef.orderBy("createdAt", "desc");
    }

    const size = Math.min(parseInt(limit as string, 10) || 50, 100);
    queryRef = queryRef.limit(size);

    const snapshot = await queryRef.get();
    const comments = projectThreads(snapshot.docs.map(mapCommentDoc));

    res.json({success: true, count: comments.length, comments});
  } catch (error: any) {
    logger.error("댓글 조회 실패", error);
    res.status(500).json({success: false, error: "댓글을 불러오지 못했습니다"});
  }
});

app.param("commentId", (_req, res, next, id) => {
  if (!isDocumentId(id)) return res.status(404).json({success: false, error: "게시글을 찾을 수 없습니다"});
  return next();
});

app.post(
  "/api/comments",
  authenticate,
  ensureRecaptcha,
  rateLimit((req) => req.user?.uid ?? "anonymous"),
  async (req: AuthedRequest, res: Response) => {
    try {
      const {content, type, isAnonymous = true, imageUrls, title: rawTitle} = req.body || {};
      const missingPersonId = req.body?.missingPersonId ?? "";
      if (missingPersonId !== "" && !isDocumentId(missingPersonId)) {
        return res.status(400).json({success: false, error: "연결할 사건을 확인해 주세요"});
      }
      const contentError = validatePublicCommentContent(content);
      if (contentError) return res.status(400).json({success: false, error: contentError});
      const commentType = type ?? (missingPersonId ? "support" : "free");
      if (!isCommunityKind(commentType)) {
        return res.status(400).json({success: false, error: "글 유형을 확인해 주세요. 목격 정보는 비공개 제보를 이용해 주세요"});
      }
      const title = normalizeCommunityTitle(rawTitle);
      // Older case-specific clients send only a question or support message.
      const legacy = missingPersonId && ["question", "support"].includes(commentType) && rawTitle === undefined;
      if (!title && !legacy) return res.status(400).json({success: false, error: invalidTitle});

      if (normalizeCommentImageUrls(imageUrls).length > 0) {
        return res.status(400).json({success: false, error: "공개 소통에는 사진을 첨부할 수 없습니다. 사진은 비공개 제보를 이용해 주세요"});
      }
      if (missingPersonId && !await isEligiblePublicCommentCase(missingPersonId)) {
        return res.status(404).json({success: false, error: "공개 대상 사건을 찾을 수 없습니다"});
      }

      const userId = req.user?.uid as string;
      const nickname = await resolveCommentNickname(userId, isAnonymous !== false);
      if (!nickname) {
        return res.status(400).json({success: false, error: "공개 별명을 먼저 2~20자로 설정하거나 익명으로 작성해 주세요"});
      }

      const now = Timestamp.now();
      const docRef = db.collection(COMMENT_COLLECTION).doc();

      const comment: MissingPersonComment = {
        commentId: docRef.id,
        missingPersonId,
        standalone: !missingPersonId,
        ...(title ? {title} : {}),
        userId,
        nickname,
        isAnonymous: isAnonymous !== false,
        content: content.trim(),
        type: commentType,
        parentCommentId: null,
        imageUrls: [],
        replyCount: 0,
        createdAt: now,
        updatedAt: now,
        likes: 0,
        likedBy: [],
        isEdited: false,
        isDeleted: false,
        reported: false,
        reportCount: 0,
        reportedBy: [],
        isHidden: false,
      };

      await docRef.set(comment);

      res.status(201).json({success: true, comment: toPublicCommunityPost(comment, {uid: userId})});
    } catch (error: any) {
      logger.error("댓글 작성 실패", error);
      res.status(500).json({success: false, error: "댓글 작성 중 오류가 발생했습니다"});
    }
  }
);

app.post(
  "/api/comments/:commentId/replies",
  authenticate,
  ensureRecaptcha,
  rateLimit((req) => req.user?.uid ?? "anonymous"),
  async (req: AuthedRequest, res: Response) => {
    try {
      const {commentId} = req.params;
      const {content, isAnonymous = true, imageUrls} = req.body || {};

      const contentError = validatePublicCommentContent(content);
      if (contentError) return res.status(400).json({success: false, error: contentError});
      if (normalizeCommentImageUrls(imageUrls).length > 0) return res.status(400).json({success: false, error: "공개 답글에는 사진을 첨부할 수 없습니다"});

      const parentRef = db.collection(COMMENT_COLLECTION).doc(commentId);
      const parentSnap = await parentRef.get();
      if (!parentSnap.exists) {
        return res.status(404).json({success: false, error: "원문을 찾을 수 없습니다"});
      }

      const parent = mapCommentDoc(parentSnap as any);
      if (parent.isDeleted || parent.isHidden) {
        return res.status(410).json({success: false, error: "숨겨진 글에는 답글을 작성할 수 없습니다"});
      }
      if (parent.parentCommentId) {
        return res.status(400).json({success: false, error: "답글에는 다시 답글을 달 수 없습니다"});
      }

      const userId = req.user?.uid as string;
      const nickname = await resolveCommentNickname(userId, isAnonymous !== false);
      if (!nickname) return res.status(400).json({success: false, error: "공개 별명을 먼저 설정하거나 익명으로 작성해 주세요"});
      const now = Timestamp.now();
      const replyRef = db.collection(COMMENT_COLLECTION).doc();
      const reply: MissingPersonComment = {
        commentId: replyRef.id,
        missingPersonId: parent.missingPersonId,
        standalone: parent.standalone === true,
        userId,
        nickname,
        isAnonymous: isAnonymous !== false,
        content: content.trim(),
        type: parent.type,
        parentCommentId: parent.commentId,
        imageUrls: [],
        replyCount: 0,
        createdAt: now,
        updatedAt: now,
        likes: 0,
        likedBy: [],
        isEdited: false,
        isDeleted: false,
        reported: false,
        reportCount: 0,
        reportedBy: [],
        isHidden: false,
      };

      await db.runTransaction(async (tx) => {
        const currentParentSnap = await tx.get(parentRef);
        if (!currentParentSnap.exists) throw new Error("PARENT_NOT_FOUND");
        const currentParent = currentParentSnap.data() as MissingPersonComment;
        if (currentParent.parentCommentId || currentParent.missingPersonId !== reply.missingPersonId ||
          !await isVisibleComment(currentParent, tx)) throw new Error("PARENT_NOT_FOUND");
        tx.set(replyRef, reply);
        tx.update(parentRef, {replyCount: (currentParent.replyCount || 0) + 1, updatedAt: now});
      });

      await notifyCommentReply(parent, reply).catch((error) => logger.warn("답글 알림 저장 실패", error));
      res.status(201).json({success: true, comment: toPublicCommunityPost(reply, {uid: userId})});
    } catch (error: any) {
      if (error?.message === "PARENT_NOT_FOUND") {
        return res.status(404).json({success: false, error: "원문을 찾을 수 없습니다"});
      }
      logger.error("답글 작성 실패", error);
      res.status(500).json({success: false, error: "답글 작성 중 오류가 발생했습니다"});
    }
  }
);

app.patch(
  "/api/comments/:commentId",
  authenticate,
  rateLimit((req) => req.user?.uid ?? "anonymous"),
  async (req: AuthedRequest, res: Response) => {
    try {
      const {commentId} = req.params;
      const {content, title: rawTitle} = req.body || {};
      const title = normalizeCommunityTitle(rawTitle);
      if (rawTitle !== undefined && !title) return res.status(400).json({success: false, error: invalidTitle});

      const contentError = validatePublicCommentContent(content);
      if (contentError) return res.status(400).json({success: false, error: contentError});

      const docRef = db.collection(COMMENT_COLLECTION).doc(commentId);
      const snapshot = await docRef.get();

      if (!snapshot.exists) {
        return res.status(404).json({success: false, error: "댓글을 찾을 수 없습니다"});
      }

      const comment = snapshot.data() as MissingPersonComment;
      const isOwner = comment.userId === req.user?.uid;

      if (!isOwner && !isAdminUser(req.user)) {
        return res.status(403).json({success: false, error: "수정 권한이 없습니다"});
      }

      if (title && comment.parentCommentId) return res.status(400).json({success: false, error: "답글에는 제목을 지정할 수 없습니다"});
      if (!await isVisibleComment(comment)) return res.status(404).json({success: false, error: "게시글을 찾을 수 없습니다"});
      await docRef.update({
        ...(title ? {title} : {}),
        content: content.trim(),
        updatedAt: Timestamp.now(),
        isEdited: true,
      });

      const updatedSnap = await docRef.get();
      res.json({success: true, comment: toPublicCommunityPost(mapCommentDoc(updatedSnap as any), {uid: req.user?.uid, isAdmin: isAdminUser(req.user)})});
    } catch (error: any) {
      logger.error("댓글 수정 실패", error);
      res.status(500).json({success: false, error: "댓글 수정 중 오류가 발생했습니다"});
    }
  }
);

app.delete(
  "/api/comments/:commentId",
  authenticate,
  rateLimit((req) => req.user?.uid ?? "anonymous"),
  async (req: AuthedRequest, res: Response) => {
    try {
      const {commentId} = req.params;
      const docRef = db.collection(COMMENT_COLLECTION).doc(commentId);
      const snapshot = await docRef.get();

      if (!snapshot.exists) {
        return res.status(404).json({success: false, error: "댓글을 찾을 수 없습니다"});
      }

      const comment = snapshot.data() as MissingPersonComment;
      const isOwner = comment.userId === req.user?.uid;

      if (!isOwner && !isAdminUser(req.user)) {
        return res.status(403).json({success: false, error: "삭제 권한이 없습니다"});
      }

      await db.runTransaction(async (tx) => {
        const current = await tx.get(docRef);
        if (!current.exists) return;
        await updateReplyVisibility(tx, mapCommentDoc(current), true);
        tx.update(docRef, {isDeleted: true, isHidden: true, updatedAt: Timestamp.now()});
      });

      res.json({success: true});
    } catch (error: any) {
      logger.error("댓글 삭제 실패", error);
      res.status(500).json({success: false, error: "댓글 삭제 중 오류가 발생했습니다"});
    }
  }
);

app.post(
  "/api/comments/:commentId/like",
  authenticate,
  rateLimit((req) => `like:${req.user?.uid ?? "anonymous"}`),
  async (req: AuthedRequest, res: Response) => {
    try {
      const {commentId} = req.params;
      const userId = req.user?.uid;
      if (!userId) {
        return res.status(401).json({success: false, error: "인증이 필요합니다"});
      }
      const docRef = db.collection(COMMENT_COLLECTION).doc(commentId);

      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists) {
          throw new Error("NOT_FOUND");
        }

        const comment = snap.data() as MissingPersonComment;
        if (!await isVisibleComment(comment, tx)) throw new Error("NOT_FOUND");
        const likedSet = new Set(comment.likedBy || []);
        let liked = false;

        if (likedSet.has(userId!)) {
          likedSet.delete(userId!);
          liked = false;
        } else {
          likedSet.add(userId!);
          liked = true;
        }

        const likes = likedSet.size;
        tx.update(docRef, {
          likedBy: Array.from(likedSet),
          likes,
        });

        return {liked, likes};
      });

      res.json({success: true, ...result});
    } catch (error: any) {
      if (error.message === "NOT_FOUND") {
        return res.status(404).json({success: false, error: "댓글을 찾을 수 없습니다"});
      }
      logger.error("댓글 공감 실패", error);
      res.status(500).json({success: false, error: "공감 처리 중 오류가 발생했습니다"});
    }
  }
);

app.post(
  "/api/comments/:commentId/report",
  authenticate,
  ensureRecaptcha,
  rateLimit((req) => `report:${req.user?.uid ?? "anonymous"}`),
  async (req: AuthedRequest, res: Response) => {
    try {
      const {commentId} = req.params;
      const {reason, description} = req.body || {};
      const userId = req.user?.uid;

      if (!userId) {
        return res.status(401).json({success: false, error: "인증이 필요합니다"});
      }

      if (!reason || !["spam", "inappropriate", "false", "other"].includes(reason)) {
        return res.status(400).json({success: false, error: "유효한 신고 사유가 필요합니다"});
      }
      if (typeof description === "string" && description.length > 500) {
        return res.status(400).json({success: false, error: "신고 설명은 500자 이하여야 합니다"});
      }

      const commentRef = db.collection(COMMENT_COLLECTION).doc(commentId);
      const reportRef = db.collection(REPORT_COLLECTION).doc();

      await db.runTransaction(async (tx) => {
        const commentSnap = await tx.get(commentRef);
        if (!commentSnap.exists) {
          throw new Error("NOT_FOUND");
        }

        const comment = commentSnap.data() as MissingPersonComment;
        if (!await isVisibleComment(comment, tx)) throw new Error("NOT_FOUND");
        const reportedBy = new Set(comment.reportedBy || []);
        if (reportedBy.has(userId)) {
          throw new Error("ALREADY_REPORTED");
        }

        reportedBy.add(userId);
        const reportCount = reportedBy.size;
        const isHidden = comment.isHidden || reportCount >= 3;

        const reportDoc: CommentReport = {
          reportId: reportRef.id,
          commentId,
          reportedBy: userId,
          reason: reason as CommentReportReason,
          ...(typeof description === "string" ? {description} : {}),
          createdAt: Timestamp.now(),
          status: "pending",
        };

        await updateReplyVisibility(tx, comment, isHidden);
        tx.set(reportRef, reportDoc);
        tx.update(commentRef, {
          reported: true,
          reportCount,
          reportedBy: Array.from(reportedBy),
          isHidden,
          updatedAt: Timestamp.now(),
        });
      });

      res.json({success: true});
    } catch (error: any) {
      if (error.message === "NOT_FOUND") {
        return res.status(404).json({success: false, error: "댓글을 찾을 수 없습니다"});
      }
      if (error.message === "ALREADY_REPORTED") {
        return res.status(409).json({success: false, error: "이미 신고한 댓글입니다"});
      }
      logger.error("댓글 신고 실패", error);
      res.status(500).json({success: false, error: "신고 처리 중 오류가 발생했습니다"});
    }
  }
);

app.get("/api/comment-reports", requireAdmin, async (req: AuthedRequest, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const {status = "pending", limit = "100"} = req.query;
    const validStatuses = ["pending", "resolved", "dismissed"];
    if (typeof status !== "string" || !validStatuses.includes(status)) {
      return res.status(400).json({success: false, error: "잘못된 상태 값입니다"});
    }

    let queryRef = db.collection(REPORT_COLLECTION)
      .where("status", "==", status)
      .orderBy("createdAt", "desc") as FirebaseFirestore.Query<FirebaseFirestore.DocumentData>;

    queryRef = queryRef.limit(Math.max(1, Math.min(parseInt(limit as string, 10) || 100, 200)));

    const snapshot = await queryRef.get();
    const ids = Array.from(new Set(snapshot.docs.map((doc) => doc.get("commentId")).filter(isDocumentId)));
    const comments = ids.length ? await db.getAll(...ids.map((id) => db.collection(COMMENT_COLLECTION).doc(id))) : [];
    const byId = new Map(comments.filter((doc) => doc.exists).map((doc) => {
      const data = mapCommentDoc(doc);
      return [doc.id, {
        title: typeof data.title === "string" ? data.title.slice(0, 80) : undefined,
        content: typeof data.content === "string" ? data.content.slice(0, 500) : "",
        nickname: data.isAnonymous === false ? normalizePublicNickname(data.nickname) || "익명" : "익명",
        type: data.type,
        reportCount: Number(data.reportCount) || 0,
        isHidden: data.isHidden === true || data.isDeleted === true,
      }];
    }));
    const reports = snapshot.docs.map((doc) => ({
      ...doc.data(), reportId: doc.id, comment: byId.get(doc.get("commentId")),
    }));

    res.json({success: true, count: reports.length, reports});
  } catch (error: any) {
    logger.error("신고 목록 조회 실패", error);
    res.status(500).json({success: false, error: "신고 목록을 불러오지 못했습니다"});
  }
});

app.post("/api/comment-reports/:reportId/resolve", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const {reportId} = req.params;
    const {status, hideComment = false} = req.body || {};
    const validStatuses: CommentReportStatus[] = ["resolved", "dismissed"];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({success: false, error: "유효한 상태가 필요합니다"});
    }

    const reportRef = db.collection(REPORT_COLLECTION).doc(reportId);
    const reportSnap = await reportRef.get();
    if (!reportSnap.exists) {
      return res.status(404).json({success: false, error: "신고를 찾을 수 없습니다"});
    }

    const report = reportSnap.data() as CommentReport;
    const commentRef = db.collection(COMMENT_COLLECTION).doc(report.commentId);

    const updates: any = {status};
    updates.resolvedAt = Timestamp.now();
    updates.resolvedBy = req.user?.uid || "admin";

    await db.runTransaction(async (tx) => {
      if (hideComment || status === "dismissed") {
        const current = await tx.get(commentRef);
        if (current.exists) {
          const comment = mapCommentDoc(current);
          const hidden = !!hideComment || comment.isDeleted === true;
          await updateReplyVisibility(tx, comment, hidden);
          tx.update(commentRef, {isHidden: hidden, updatedAt: Timestamp.now()});
        }
      }
      tx.update(reportRef, updates);
    });

    res.json({success: true});
  } catch (error: any) {
    logger.error("신고 처리 실패", error);
    res.status(500).json({success: false, error: "신고 처리 중 오류가 발생했습니다"});
  }
});

app.post("/api/comments/:commentId/moderation", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const {commentId} = req.params;
    const {isHidden = true} = req.body || {};

    const docRef = db.collection(COMMENT_COLLECTION).doc(commentId);
    const snapshot = await docRef.get();
    if (!snapshot.exists) {
      return res.status(404).json({success: false, error: "댓글을 찾을 수 없습니다"});
    }

    await db.runTransaction(async (tx) => {
      const current = await tx.get(docRef);
      if (!current.exists) return;
      const comment = mapCommentDoc(current);
      const hidden = !!isHidden || comment.isDeleted === true;
      await updateReplyVisibility(tx, comment, hidden);
      tx.update(docRef, {isHidden: hidden, updatedAt: Timestamp.now()});
    });

    res.json({success: true});
  } catch (error: any) {
    logger.error("댓글 숨김 처리 실패", error);
    res.status(500).json({success: false, error: "댓글 상태 변경 중 오류가 발생했습니다"});
  }
});

app.get("/api/safe182/missing-persons", async (_req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const {api, checkedAt, hit, health} = await loadPublicSnapshot();
    const persons = api.map(person => checkedAt ? {...person, sourceTrace: {
      ...(person.sourceTrace as Record<string, unknown>), lastCheckedAt: checkedAt.toISOString(),
    }} : person);
    res.set("X-MissingAlert-Data-Cache", hit ? "HIT" : "MISS");
    return res.json({result: "00", msg: "조회 성공", list: persons, totalCount: persons.length, capped: false, health});
  } catch {
    logger.error("공개 실종자 목록 조회 실패");
    return res.status(503).json({error: "데이터 조회 실패", list: []});
  }
});

registerCasePhotos(app, db);

// Admin endpoints
app.get("/api/admin/users", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    // Firebase Auth에서 모든 사용자 가져오기
    const listUsersResult = await admin.auth().listUsers();

    // Firestore에서 각 사용자의 제보 수 가져오기
    const usersWithStats = await Promise.all(
      listUsersResult.users.map(async (userRecord) => {
        const reportsSnapshot = await db
          .collection("missing_persons")
          .where("reportedBy.uid", "==", userRecord.uid)
          .get();

        return {
          uid: userRecord.uid,
          email: userRecord.email || null,
          phoneNumber: userRecord.phoneNumber || null,
          displayName: userRecord.displayName || null,
          createdAt: userRecord.metadata.creationTime,
          lastSignInTime: userRecord.metadata.lastSignInTime || null,
          disabled: userRecord.disabled || false,
          reportCount: reportsSnapshot.size,
          isAdmin: isAdminUser(req.user),
        };
      })
    );

    res.json({
      success: true,
      users: usersWithStats,
      total: usersWithStats.length,
    });
  } catch (error: any) {
    logger.error("유저 목록 조회 실패", error);
    res.status(500).json({
      success: false,
      error: "유저 목록 조회 중 오류가 발생했습니다",
    });
  }
});

app.post("/api/admin/users/:uid/toggle-status", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const {uid} = req.params;
    const {disable} = req.body;

    // Firebase Auth에서 사용자 상태 업데이트
    await admin.auth().updateUser(uid, {
      disabled: disable,
    });

    res.json({
      success: true,
      message: `사용자가 ${disable ? "비활성화" : "활성화"}되었습니다`,
    });
  } catch (error: any) {
    logger.error("사용자 상태 변경 실패", error);
    res.status(500).json({
      success: false,
      error: "사용자 상태 변경 중 오류가 발생했습니다",
    });
  }
});

app.get("/api/admin/statistics", requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const {range = "week"} = req.query;

    // 시간 범위 계산
    const now = new Date();
    let startDate: Date;

    switch (range) {
      case "day":
        startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        break;
      case "week":
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case "month":
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      default:
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }

    // 전체 제보 가져오기
    const reportsSnapshot = await db.collection(MISSING_PERSON_COLLECTION).get();
    const allReports = reportsSnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    const reportsWithTimestamp = allReports.map((report: any) => ({
      report,
      timestamp: getReportTimestamp(report),
    }));

    // 제보 통계
    const userReports = reportsWithTimestamp.filter(({report}) => report.source === "user_report");
    const apiReports = reportsWithTimestamp.filter(({report}) => report.source !== "user_report");
    const activeReports = reportsWithTimestamp.filter(({report}) => report.status === "active");
    const resolvedReports = reportsWithTimestamp.filter(({report}) => report.status === "resolved");

    // 오늘, 이번 주, 이번 달, 올해 제보
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const yearStart = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

    const todayStartMs = todayStart.getTime();
    const weekStartMs = weekStart.getTime();
    const monthStartMs = monthStart.getTime();
    const yearStartMs = yearStart.getTime();

    const todayReports = reportsWithTimestamp.filter(
      ({timestamp}) => timestamp !== null && timestamp >= todayStartMs
    );
    const weekReports = reportsWithTimestamp.filter(
      ({timestamp}) => timestamp !== null && timestamp >= weekStartMs
    );
    const monthReports = reportsWithTimestamp.filter(
      ({timestamp}) => timestamp !== null && timestamp >= monthStartMs
    );
    const yearReports = reportsWithTimestamp.filter(
      ({timestamp}) => timestamp !== null && timestamp >= yearStartMs
    );

    // 사용자 통계
    const listUsersResult = await admin.auth().listUsers();
    const allUsers = listUsersResult.users;
    const activeUsers = allUsers.filter((u) => !u.disabled);

    const usersWithReports = new Set(
      allReports.filter((r: any) => r.reportedBy?.uid).map((r: any) => r.reportedBy.uid)
    );

    const todayUsers = allUsers.filter((u) => new Date(u.metadata.creationTime) >= todayStart);
    const weekUsers = allUsers.filter((u) => new Date(u.metadata.creationTime) >= weekStart);

    // 지역별 제보 통계
    const locationCounts: {[key: string]: number} = {};
    allReports.forEach((report: any) => {
      const location = report.location;
      if (!location || typeof location !== "object") {
        return;
      }

      let regionName: string | null = null;
      if (typeof location.address === "string" && location.address.trim().length > 0) {
        regionName = pickRegionFromAddress(location.address);
      }

      if (!regionName && typeof location.region === "string") {
        const trimmed = location.region.trim();
        if (trimmed && !EXCLUDED_REGIONS.has(trimmed)) {
          regionName = trimmed;
        }
      }

      if (!regionName) {
        regionName = "기타";
      }

      locationCounts[regionName] = (locationCounts[regionName] || 0) + 1;
    });

    const locations = Object.entries(locationCounts)
      .map(([name, count]) => ({name, count}))
      .sort((a, b) => b.count - a.count);

    // 최근 활동
    const recentActivity: any[] = [];

    // 최근 제보 추가
    const recentReports = reportsWithTimestamp
      .filter(({timestamp}) => timestamp !== null)
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
      .slice(0, 5);

    recentReports.forEach(({report, timestamp}) => {
      recentActivity.push({
        type: "report",
        description: `${report.name || "실종자"}${typeof report.age === "number" ? ` (${report.age}세)` : ""} 실종자 제보`,
        timestamp: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString(),
      });
    });

    // 최근 가입 사용자 추가
    const recentUsers = allUsers
      .sort((a, b) => new Date(b.metadata.creationTime).getTime() - new Date(a.metadata.creationTime).getTime())
      .slice(0, 5);

    recentUsers.forEach((user) => {
      recentActivity.push({
        type: "user",
        description: `${user.displayName || user.email || "사용자"} 가입`,
        timestamp: user.metadata.creationTime,
      });
    });

    // 시간순 정렬
    recentActivity.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    // 실시간 세션 정보
    const activeSessionThresholdMinutes = 5;
    const activeSessionThresholdMs = activeSessionThresholdMinutes * 60 * 1000;

    const [activeSessionsSnapshot, visitorStatsDoc] = await Promise.all([
      db.collection("activeSessions").get(),
      db.collection("appMetrics").doc("visitorStats").get(),
    ]);

    const visitorStatsData: any = visitorStatsDoc.exists ? visitorStatsDoc.data() : {};
    const visitorUpdatedAt = typeof visitorStatsData?.updatedAt === "number"
      ? visitorStatsData.updatedAt
      : visitorStatsData?.updatedAt?.toMillis?.() ?? null;

    const totalSessionsValue = [
      visitorStatsData?.totalSessions,
      visitorStatsData?.totalVisitors,
    ].find((value) => typeof value === "number" && Number.isFinite(value));

    const todaySessionsValue = [
      visitorStatsData?.todaySessions,
      visitorStatsData?.todayVisitors,
    ].find((value) => typeof value === "number" && Number.isFinite(value));

    const activeSessionsRaw = activeSessionsSnapshot.docs.map((doc) => {
      const session = doc.data() || {};
      const lastActive = typeof session.lastActive === "number" ? session.lastActive : 0;
      const createdAt = typeof session.createdAt === "number"
        ? session.createdAt
        : session.createdAt?.toMillis?.() ?? null;
      const updatedAt = typeof session.updatedAt === "number"
        ? session.updatedAt
        : session.updatedAt?.toMillis?.() ?? null;

      const inferredActive = lastActive > 0 && now.getTime() - lastActive <= activeSessionThresholdMs;
      const explicitActive = typeof session.isActive === "boolean" ? session.isActive : null;
      const isActive = explicitActive ?? inferredActive;

      return {
        authenticated: session.authenticated === true || Boolean(session.userId),
        createdAt,
        updatedAt,
        lastActive,
        isActive,
        lastActiveAgoMs: lastActive > 0 ? now.getTime() - lastActive : null,
      };
    });

    const liveSessions = activeSessionsRaw
      .filter((session) => session.isActive && (!session.lastActive || now.getTime() - session.lastActive <= activeSessionThresholdMs))
      .sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));

    const activeSessionsCount = liveSessions.length;
    const authenticatedSessionsCount = liveSessions.filter((session) => session.authenticated).length;
    const guestSessionsCount = liveSessions.filter((session) => !session.authenticated).length;
    const liveSessionsLimited = liveSessions.slice(0, 25);

    res.json({
      success: true,
      statistics: {
        reports: {
          total: allReports.length,
          userReports: userReports.length,
          apiReports: apiReports.length,
          activeReports: activeReports.length,
          resolvedReports: resolvedReports.length,
          todayReports: todayReports.length,
          weekReports: weekReports.length,
          monthReports: monthReports.length,
          yearReports: yearReports.length,
        },
        users: {
          total: allUsers.length,
          active: activeUsers.length,
          withReports: usersWithReports.size,
          todayRegistered: todayUsers.length,
          weekRegistered: weekUsers.length,
        },
        sessions: {
          totalSessions: typeof totalSessionsValue === "number" ? totalSessionsValue : activeSessionsSnapshot.size,
          todaySessions: typeof todaySessionsValue === "number" ? todaySessionsValue : 0,
          activeSessions: activeSessionsCount,
          activeAuthenticated: authenticatedSessionsCount,
          activeGuests: guestSessionsCount,
          liveSessions: liveSessionsLimited,
          lastUpdated: visitorUpdatedAt ?? now.getTime(),
          activeThresholdMinutes: activeSessionThresholdMinutes,
        },
        locations,
        recentActivity: recentActivity.slice(0, 10),
      },
    });
  } catch (error: any) {
    logger.error("통계 조회 실패", error);
    res.status(500).json({
      success: false,
      error: "통계 조회 중 오류가 발생했습니다",
    });
  }
});

// Reports endpoints
// Legacy reporting stored exact locations and reporter profile fields in a public-shaped
// document. Keep the route signature only as a fail-closed compatibility tombstone while
// clients migrate to the reviewed V2 reporting domain.
app.all(
  ["/api/reports", "/api/reports/my", "/api/reports/all", "/api/reports/:reportId"],
  authenticate,
  (_req: AuthedRequest, res: Response) => {
    res.set("Cache-Control", "no-store");
    res.set("Link", "</api/v2/reports>; rel=successor-version");
    return res.status(410).json({
      success: false,
      error: "LEGACY_REPORTING_RETIRED",
      message: "기존 제보 경로가 종료되었습니다. 안전한 신규 제보 경로를 이용해주세요.",
      replacement: "/api/v2/reports",
    });
  },
);

// Firebase Functions로 export
export const api = onRequest({
  region: "asia-northeast3", // 서울 리전
  cors: true,
  memory: "512MiB",
  timeoutSeconds: 60,
  secrets: [naverApiHubClientId, naverApiHubClientSecret, recaptchaSecret],
}, app);

interface SubRegionAccumulator {
  id: string;
  name: string;
  parent: RegionMetadata;
  totalCases: number;
  activeCases: number;
  latestCaseAt?: number;
  daily: Record<string, {totalCases: number; activeCases: number;}>;
}

interface RegionAccumulator {
  region: RegionMetadata;
  totalCases: number;
  activeCases: number;
  latestCaseAt?: number;
  daily: Record<string, {totalCases: number; activeCases: number;}>;
  subRegions: Map<string, SubRegionAccumulator>;
}

const ensureRegionAccumulator = (map: Map<string, RegionAccumulator>, region: RegionMetadata): RegionAccumulator => {
  const existing = map.get(region.id);
  if (existing) {
    return existing;
  }
  const accumulator: RegionAccumulator = {
    region,
    totalCases: 0,
    activeCases: 0,
    latestCaseAt: undefined,
    daily: {},
    subRegions: new Map<string, SubRegionAccumulator>(),
  };
  map.set(region.id, accumulator);
  return accumulator;
};

const ensureSubRegionAccumulator = (regionAccumulator: RegionAccumulator, subRegionId: string, name: string): SubRegionAccumulator => {
  const existing = regionAccumulator.subRegions.get(subRegionId);
  if (existing) {
    return existing;
  }
  const accumulator: SubRegionAccumulator = {
    id: subRegionId,
    name,
    parent: regionAccumulator.region,
    totalCases: 0,
    activeCases: 0,
    latestCaseAt: undefined,
    daily: {},
  };
  regionAccumulator.subRegions.set(subRegionId, accumulator);
  return accumulator;
};

const collectRegionStats = async (): Promise<{
  regions: Map<string, RegionAccumulator>;
  totalCases: number;
  activeCases: number;
}> => {
  const snapshot = await db.collection("missingPersons").get();
  const regions = new Map<string, RegionAccumulator>();
  let totalCases = 0;
  let activeCases = 0;

  snapshot.forEach((docSnapshot) => {
    const data = docSnapshot.data() as Record<string, any>;
    totalCases += 1;
    const status = typeof data.status === "string" ? data.status : (typeof data.state === "string" ? data.state : "active");
    const isActive = status === "active" || status === "미발견" || status === "missing";
    if (isActive) {
      activeCases += 1;
    }

    const address = data.location?.address ?? data.address ?? data.occrrncAdres ?? data.occrrncAdresDetail ?? "";
    const resolvedRegion = resolveRegionFromAddress(address);
    const accumulator = ensureRegionAccumulator(regions, resolvedRegion);
    accumulator.totalCases += 1;
    if (isActive) {
      accumulator.activeCases += 1;
    }

    const {id: subRegionId, name: subRegionName} = resolveSubRegionFromAddress(address, resolvedRegion);
    const subAccumulator = ensureSubRegionAccumulator(accumulator, subRegionId, subRegionName);
    subAccumulator.totalCases += 1;
    if (isActive) {
      subAccumulator.activeCases += 1;
    }

    const candidateDates = [
      data.missingDate,
      data.missing_date,
      data.occrrncDe,
      data.occurDate,
      data.reportedAt,
      data.createdAt,
      data.updatedAt,
    ];

    let pickedDate: Date | null = null;
    for (const candidate of candidateDates) {
      const parsed = parseDateValue(candidate);
      if (parsed) {
        pickedDate = parsed;
        break;
      }
    }

    if (pickedDate) {
      const utcDate = new Date(Date.UTC(pickedDate.getUTCFullYear(), pickedDate.getUTCMonth(), pickedDate.getUTCDate()));
      const dateKey = formatDateKey(utcDate);
      const dailyEntry = accumulator.daily[dateKey] ?? {totalCases: 0, activeCases: 0};
      dailyEntry.totalCases += 1;
      if (isActive) {
        dailyEntry.activeCases += 1;
      }
      accumulator.daily[dateKey] = dailyEntry;
      const epoch = utcDate.getTime();
      if (!accumulator.latestCaseAt || epoch > accumulator.latestCaseAt) {
        accumulator.latestCaseAt = epoch;
      }

      const subDailyEntry = subAccumulator.daily[dateKey] ?? {totalCases: 0, activeCases: 0};
      subDailyEntry.totalCases += 1;
      if (isActive) {
        subDailyEntry.activeCases += 1;
      }
      subAccumulator.daily[dateKey] = subDailyEntry;
      if (!subAccumulator.latestCaseAt || epoch > subAccumulator.latestCaseAt) {
        subAccumulator.latestCaseAt = epoch;
      }
    }
  });

  return {regions, totalCases, activeCases};
};

const buildRegionDailyPayload = (map: Map<string, RegionAccumulator>) => {
  const regionEntries: Record<string, any> = {};
  map.forEach((entry, regionId) => {
    const dailyArray = Object.entries(entry.daily)
      .map(([date, stats]) => ({
        date,
        totalCases: stats.totalCases,
        activeCases: stats.activeCases,
      }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-REGION_STATS_HISTORY_DAYS);

    const subRegionArray = Array.from(entry.subRegions.values()).map((sub) => {
      const subDaily = Object.entries(sub.daily)
        .map(([date, stats]) => ({
          date,
          totalCases: stats.totalCases,
          activeCases: stats.activeCases,
        }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-REGION_STATS_HISTORY_DAYS);

      return {
        subRegionId: sub.id,
        parentRegionId: entry.region.id,
        name: sub.name,
        totalCases: sub.totalCases,
        activeCases: sub.activeCases,
        latestCaseDate: sub.latestCaseAt ? formatDateKey(new Date(sub.latestCaseAt)) : null,
        daily: subDaily,
      };
    }).sort((a, b) => b.totalCases - a.totalCases || a.name.localeCompare(b.name));

    regionEntries[regionId] = {
      regionId: entry.region.id,
      regionName: entry.region.name,
      code: entry.region.code,
      totalCases: entry.totalCases,
      activeCases: entry.activeCases,
      latestCaseDate: entry.latestCaseAt ? formatDateKey(new Date(entry.latestCaseAt)) : null,
      daily: dailyArray,
      subRegions: subRegionArray,
    };
  });
  return regionEntries;
};

const sendSlackNotification = async (message: string) => {
  const webhookUrl = process.env.REGION_STATS_SLACK_WEBHOOK;
  if (!webhookUrl) {
    return;
  }

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({text: message}),
    });
  } catch (error) {
    logger.error("Slack 알림 전송 실패", error);
  }
};

const shouldRefreshRegionStatistics = async (): Promise<boolean> => {
  const [summarySnapshot, regionSnapshot] = await Promise.all([
    db.collection("stats").doc("summary").get(),
    REGION_DAILY_DOC().get(),
  ]);
  if (!summarySnapshot.exists || !regionSnapshot.exists) return true;

  const summaryUpdatedAt = summarySnapshot.data()?.updatedAt;
  const regionGeneratedAt = regionSnapshot.data()?.generatedAt;
  const summaryMillis = typeof summaryUpdatedAt?.toMillis === "function" ? summaryUpdatedAt.toMillis() : 0;
  const regionMillis = typeof regionGeneratedAt?.toMillis === "function" ? regionGeneratedAt.toMillis() : 0;
  return summaryMillis === 0 || regionMillis === 0 || summaryMillis > regionMillis;
};

export const aggregateRegionStatistics = onSchedule({
  schedule: "0 * * * *", // 매시 정각
  timeZone: "Asia/Seoul",
  region: "asia-northeast3",
  memory: "256MiB",
  timeoutSeconds: 300,
}, async () => {
  try {
    if (!(await shouldRefreshRegionStatistics())) {
      logger.info("지역 통계 변경 없음: 전체 컬렉션 집계를 생략합니다");
      return;
    }
    logger.info("📊 지역별 실종자 통계 집계 시작");
    const {regions, totalCases, activeCases} = await collectRegionStats();
    const generatedAt = Timestamp.now();

    const payload = {
      updatedAt: FieldValue.serverTimestamp(),
      generatedAt,
      totals: {
        regions: regions.size,
        totalCases,
        activeCases,
      },
      historyDays: REGION_STATS_HISTORY_DAYS,
      regions: buildRegionDailyPayload(regions),
    };

    await REGION_DAILY_DOC().set(payload, {merge: false});
    await REGION_METADATA_DOC().set({
      lastUpdatedAt: FieldValue.serverTimestamp(),
      regions: REGION_METADATA.map((region) => ({
        id: region.id,
        name: region.name,
        code: region.code,
        parentId: region.parentId,
        center: region.center,
      })),
    }, {merge: true});

    logger.info("✅ 지역별 실종자 통계 집계 완료", {
      regions: regions.size,
      totalCases,
      activeCases,
    });

    await sendSlackNotification(`✅ 지역 통계 집계 완료: 총 ${totalCases}건 / 활성 ${activeCases}건 (${regions.size}개 권역)`);
  } catch (error: any) {
    logger.error("❌ 지역별 실종자 통계 집계 실패", error);
    await sendSlackNotification(`❌ 지역 통계 집계 실패: ${error?.message ?? error}`);
    throw error;
  }
});

export const collectCommunityNewsJob = onSchedule({
  schedule: "every 30 minutes", timeZone: "Asia/Seoul", region: "asia-northeast3",
  timeoutSeconds: 540, memory: "512MiB", maxInstances: 1,
}, async () => { await collectCommunityNews(db); });

export const syncNaverNewsJob = onSchedule({
  schedule: "*/30 * * * *",
  timeZone: "Asia/Seoul",
  region: "asia-northeast3",
  memory: "256MiB",
  timeoutSeconds: 120,
  secrets: [naverApiHubClientId, naverApiHubClientSecret],
}, async () => {
  const clientId = naverApiHubClientId.value();
  const clientSecret = naverApiHubClientSecret.value();
  if (!clientId || !clientSecret) {
    throw new Error("NAVER API HUB credentials are not configured");
  }

  const query = process.env.NAVER_NEWS_QUERY?.trim() || DEFAULT_NAVER_NEWS_QUERY;
  const result = await syncNaverNews(db, {clientId, clientSecret}, query);
  logger.info("NAVER 뉴스 동기화 완료", {...result, query});
});

export const cleanupExpiredNaverNewsJob = onSchedule({
  schedule: "15 3 * * *",
  timeZone: "Asia/Seoul",
  region: "asia-northeast3",
  memory: "256MiB",
  timeoutSeconds: 120,
}, async () => {
  const deleted = await cleanupExpiredNaverNews(db);
  const quotaDocumentsDeleted = await cleanupExpiredCaseNewsSearchQuotas();
  logger.info("NAVER 뉴스 보관 기간 만료 정리 완료", {deleted, quotaDocumentsDeleted});
});

export const syncNepalFloodStatisticsJob = onSchedule({
  schedule: "*/15 * * * *",
  timeZone: "Asia/Kathmandu",
  region: "asia-northeast3",
  memory: "256MiB",
  timeoutSeconds: 300,
  maxInstances: 1,
}, async () => {
  const [flags, bootstrapSnapshot] = await Promise.all([
    loadUiFeatureFlags(db),
    db.collection("runtimeConfig").doc("nepalFloodBootstrap").get(),
  ]);
  const bootstrapData = bootstrapSnapshot.data();
  const bootstrapRequestedAt = bootstrapData?.requestedAt?.toDate?.();
  const bootstrapPending = bootstrapData?.eventId === "nepal-rasuwa-flood-2026"
    && !bootstrapData?.consumedAt
    && bootstrapRequestedAt instanceof Date
    && Date.now() - bootstrapRequestedAt.getTime() < 60 * 60 * 1000;
  if (!flags.nepal_flood_statistics_enabled && !bootstrapPending) {
    logger.info("네팔 홍수 통계 동기화 건너뜀", {reason: "feature_flag_disabled"});
    return;
  }
  const [nepalOutcome, chinaXizangOutcome] = await Promise.allSettled([
    syncNepalFloodStatistics({db, bucket: admin.storage().bucket(), forceRefresh: bootstrapPending}),
    syncChinaXizangFloodStatistics({db, bucket: admin.storage().bucket(), forceRefresh: bootstrapPending}),
  ]);
  const result = nepalOutcome.status === "fulfilled" ? nepalOutcome.value : null;
  const chinaXizangResult = chinaXizangOutcome.status === "fulfilled" ? chinaXizangOutcome.value : null;
  if (nepalOutcome.status === "rejected") logger.error("네팔 측 홍수 통계 동기화 실패", {error: nepalOutcome.reason instanceof Error ? nepalOutcome.reason.message : "unknown"});
  if (chinaXizangOutcome.status === "rejected") logger.error("중국 티베트 측 홍수 통계 동기화 실패", {error: chinaXizangOutcome.reason instanceof Error ? chinaXizangOutcome.reason.message : "unknown"});
  if (bootstrapPending && (result || chinaXizangResult)) {
    await bootstrapSnapshot.ref.set({
      consumedAt: admin.firestore.FieldValue.serverTimestamp(),
      consumedRunId: result?.runId || chinaXizangResult?.runId,
    }, {merge: true});
  }
  logger.info("중·네팔 국경 홍수 통계 동기화 완료", {nepal: result, chinaXizang: chinaXizangResult});
  if (!result && !chinaXizangResult) throw new Error("ALL_NEPALESE_AND_CHINA_XIZANG_DISASTER_SYNCS_FAILED");
});

export const scheduleSearchConsole = onSchedule({
  schedule: "20 17 * * *", timeZone: "Asia/Seoul", region: "asia-northeast3",
}, async () => {
  const site = configuredSite();
  if (site) await enqueueSearchConsole(db, site);
});

// Hosting requests have a shorter timeout than a complete three-period import.
export const syncSearchConsole = onDocumentWritten({
  document: jobPath, region: "asia-northeast3", timeoutSeconds: 540,
  memory: "512MiB", maxInstances: 1, concurrency: 1,
}, async event => {
  const job = event.data?.after.data();
  if (job?.phase !== "queued") return;
  const site = configuredSite();
  if (!site || job.site !== site) return;
  const error = await runSearchConsole(db, site, job.id);
  if (error) logger.warn("Search Console sync incomplete", {code: error});
});

// Run independently of the importer, after each 9-minute import timeout.
export const monitorOfficialSync = onSchedule({
  schedule: "14,29,44,59 * * * *", timeZone: "Asia/Seoul", region: "asia-northeast3",
}, async () => monitorSync(db, true));

/**
 * 안전드림 API에서 실종자 데이터를 가져와서 Firestore에 저장
 * 30분마다 자동 실행
 */
export const pollMissingPersonsAPI = onSchedule({
  maxInstances: 1,
  concurrency: 1,
  schedule: "*/30 * * * *", // 30분마다 실행
  timeZone: "Asia/Seoul",
  region: "asia-northeast3",
  memory: "512MiB",
  timeoutSeconds: 540, // 9분
  secrets: [safe182EsntlId, safe182AuthKey],
}, async () => {
  const runId = `safe182_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const runRef = db.collection("sync_runs").doc(runId);
  const syncStateRef = db.doc(SYNC_PATH);
  let baseline: ReturnType<typeof completeBaseline> | undefined;
  let received: number | null = null;
  let reason = "request";
  try {
    const syncStateSnapshot = await syncStateRef.get();
    baseline = completeBaseline(syncStateSnapshot.data());
    logger.info("🔍 안전드림 182 API 정기 폴링 시작...");
    await runRef.set({
      type: "safe182_missing_persons",
      trigger: "scheduled",
      status: "running",
      startedAt: FieldValue.serverTimestamp(),
      completedAt: null,
      counts: null,
    });

    const esntlId = safe182EsntlId.value();
    const authKey = safe182AuthKey.value();

    if (!esntlId || !authKey) {
      throw new Error("SAFE182 credentials are not configured");
    }

    let allItems: any[] = [];
    let currentPage = 1;
    const rowSize = 100;
    const maxPages = 100;
    let hasMoreData = true;
    let sourceSnapshotComplete = false;
    let expectedCount: number | null = null;

    // 페이지네이션으로 모든 데이터 수집
    while (hasMoreData) {
      const params = new URLSearchParams({
        esntlId: esntlId,
        authKey: authKey,
        rowSize: rowSize.toString(),
        page: currentPage.toString(),
      });

      // 대상 구분 추가
      params.append("writngTrgetDscds", "010"); // 아동
      params.append("writngTrgetDscds", "020"); // 일반가출
      params.append("writngTrgetDscds", "040"); // 시설보호자
      params.append("writngTrgetDscds", "060"); // 지적장애
      params.append("writngTrgetDscds", "061"); // 18세미만 지적장애
      params.append("writngTrgetDscds", "062"); // 18세이상 지적장애
      params.append("writngTrgetDscds", "070"); // 치매
      params.append("writngTrgetDscds", "080"); // 신원불상

      const response = await axios.post(
        "https://www.safe182.go.kr/api/lcm/findChildList.do",
        params.toString(),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          },
          timeout: 15000,
        }
      );

      if (!response.data || (response.data.result !== "00" && response.data.result !== "true")) {
        logger.warn("안전드림 API 응답 오류", {page: currentPage});
        break;
      }

      const apiList = Array.isArray(response.data.list) ? response.data.list : [];
      if (!Array.isArray(response.data.list)) break;
      const parsedTotalCount = Number(response.data.totalCount);
      const totalCount = Number.isInteger(parsedTotalCount) && parsedTotalCount > 0 ? parsedTotalCount : null;
      if (totalCount !== null) expectedCount = Math.max(expectedCount || 0, totalCount);

      if (apiList.length === 0) {
        logger.info(currentPage === 1 ? "📭 실종자 정보 없음" : `마지막 페이지 도달`);
        if (currentPage > 1 && allItems.length > 0) {
          sourceSnapshotComplete = true;
        }
        hasMoreData = false;
        break;
      }

      logger.info(`✓ ${apiList.length}건 수신 (전체 ${totalCount ?? "미상"}건 중, 페이지 ${currentPage})`);
      allItems = allItems.concat(apiList);

      if ((totalCount !== null && allItems.length >= totalCount) || apiList.length < rowSize) {
        hasMoreData = false;
        sourceSnapshotComplete = true;
      } else if (currentPage >= maxPages) {
        logger.warn("안전드림 API 최대 페이지 제한에 도달했습니다", {maxPages});
        hasMoreData = false;
      } else {
        currentPage++;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    const validated = uniqueOfficialRows(allItems);
    if (!validated.complete) sourceSnapshotComplete = false;
    received = validated.rows.length;
    if (received === 0) {
      reason = "empty";
      throw new Error("No usable official records");
    }
    reason = "import";
    logger.info(`📊 총 ${allItems.length}건 수집 완료`);

    // 공식 API의 현재 목록을 일괄 반영한다. 검색 노출은 이 동기화에서
    // 실제로 확인된 공식 데이터에만 허용한다.
    const db = admin.firestore();
    const missingPersonsRef = db.collection("missingPersons");
    const currentIds = new Set<string>();
    const transformedItems = validated.rows.map((item) => {
      const transformed = transformAPIData(item);
      currentIds.add(transformed.id);
      return transformed;
    });

    if (currentIds.size !== transformedItems.length || (expectedCount !== null && currentIds.size !== expectedCount)) {
      sourceSnapshotComplete = false;
    }
    const outcome = {
      ...baseline,
      previousCompleteCount: baseline.lastCompleteCount,
      lastAttemptAt: FieldValue.serverTimestamp(),
      lastAttemptCount: currentIds.size,
      lastOutcome: sourceSnapshotComplete ? "complete" : "partial",
      lastReason: null,
      ...(sourceSnapshotComplete ? {lastCompleteAt: FieldValue.serverTimestamp(), lastCompleteCount: currentIds.size} : {}),
    };
    const snapshotFingerprint = crypto.createHash("sha256").update(JSON.stringify(
      transformedItems
        .map((item) => ({id: item.id, contentFingerprint: item.contentFingerprint}))
        .sort((left, right) => left.id.localeCompare(right.id))
    )).digest("hex");
    const previousSnapshotFingerprint = syncStateSnapshot?.data()?.snapshotFingerprint;

    if (sourceSnapshotComplete && syncStateSnapshot?.data()?.lastSnapshotComplete === true &&
      previousSnapshotFingerprint === snapshotFingerprint) {
      const unchangedBatch = db.batch();
      unchangedBatch.set(syncStateRef, {
        ...outcome,
        lastCheckedAt: FieldValue.serverTimestamp(),
        lastSnapshotComplete: true,
        lastCollectedCount: transformedItems.length,
        lastRunId: runId,
      }, {merge: true});
      unchangedBatch.set(runRef, {
        status: "unchanged",
        sourceHash: snapshotFingerprint,
        completedAt: FieldValue.serverTimestamp(),
        counts: {receivedRows: transformedItems.length, created: 0, updated: 0, unchanged: transformedItems.length, closed: 0, failed: 0},
      }, {merge: true});
      await unchangedBatch.commit();
      logger.info(`✅ 폴링 완료: 공식 데이터 변경 없음 (${transformedItems.length}건, 문서 동기화 생략)`);
      return;
    }

    let rawStoragePath: string | null = null;
    if (sourceSnapshotComplete) {
      const checkedAt = new Date();
      const yyyy = String(checkedAt.getUTCFullYear());
      const mm = String(checkedAt.getUTCMonth() + 1).padStart(2, "0");
      const timestamp = checkedAt.toISOString().replace(/[:.]/g, "-");
      rawStoragePath = `raw/safe182/cases/${yyyy}/${mm}/${timestamp}-${snapshotFingerprint.slice(0, 12)}.json`;
      await admin.storage().bucket().file(rawStoragePath).save(Buffer.from(JSON.stringify(allItems)), {
        metadata: {
          contentType: "application/json; charset=utf-8",
          metadata: {sourceId: "safe182_missing_persons", sourceHash: snapshotFingerprint, runId},
        },
      });
    }

    // A failed or partial multi-batch import must never renew a previous display lease.
    await syncStateRef.set({...baseline, lastSnapshotComplete: false}, {merge: true});
    let changedDocumentCount = 0;
    let createdDocumentCount = 0;
    for (let offset = 0; offset < transformedItems.length; offset += 400) {
      const items = transformedItems.slice(offset, offset + 400);
      const refs = items.map((item) => missingPersonsRef.doc(item.id));
      const existingSnapshots = refs.length ? await db.getAll(...refs) : [];
      const batch = db.batch();
      let batchOperationCount = 0;
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const previous = existingSnapshots[index]?.data();
        const change = officialUpdateKind(previous, item.contentFingerprint, sourceSnapshotComplete);
        if (change === "unchanged") continue;
        const restored = change === "restore";
        if (!existingSnapshots[index]?.exists) createdDocumentCount += 1;
        const previousSourceTrace = existingSnapshots[index]?.data()?.sourceTrace;
        batch.set(refs[index], {
          ...item,
          // Preserve explicit restrictions across upstream edits.
          visibility: {...item.visibility, ...previous?.visibility},
          ...(restored ? {foundReason: FieldValue.delete(), removedFromSourceAt: FieldValue.delete()} :
            previous ? {status: previous.status ?? item.status, seoVisible: previous.seoVisible ?? item.seoVisible} : {}),
          sourceTrace: {
            ...item.sourceTrace,
            firstIngestedAt: previousSourceTrace?.firstIngestedAt || FieldValue.serverTimestamp(),
            lastCheckedAt: FieldValue.serverTimestamp(),
            sourceUpdatedAt: FieldValue.serverTimestamp(),
          },
          sync: {...item.sync, lastRunId: runId},
          sourceLastSeenAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        }, {merge: true});
        batchOperationCount += 1;
      }
      if (batchOperationCount > 0) {
        batch.set(syncStateRef, {publicationChangedAt: FieldValue.serverTimestamp()}, {merge: true});
        await batch.commit();
        changedDocumentCount += batchOperationCount;
      }
    }

    const previouslyVisible = sourceSnapshotComplete ?
      await missingPersonsRef.where("seoVisible", "==", true).get() : null;
    const noLongerPublished = previouslyVisible ? previouslyVisible.docs.filter((doc) => {
      const data = doc.data();
      return data.source === "api" && !currentIds.has(doc.id);
    }) : [];

    if (!sourceSnapshotComplete) {
      logger.warn("안전드림 전체 페이지 수집이 확인되지 않아 기존 검색 노출 종료를 건너뜁니다", {
        collected: transformedItems.length,
      });
    }

    for (let offset = 0; offset < noLongerPublished.length; offset += 200) {
      const batch = db.batch();
      batch.set(syncStateRef, {publicationChangedAt: FieldValue.serverTimestamp()}, {merge: true});
      for (const doc of noLongerPublished.slice(offset, offset + 200)) {
        batch.update(doc.ref, {
          seoVisible: false,
          status: "found",
          foundReason: "official_source_removed",
          removedFromSourceAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        batch.set(doc.ref.collection("history").doc(runId), {
          type: "status_change",
          from: doc.data().status || "active",
          to: "found",
          reason: "official_source_removed",
          sourceId: "safe182_missing_persons",
          runId,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await syncStateRef.set({
      ...outcome,
      lastCheckedAt: FieldValue.serverTimestamp(),
      lastSnapshotComplete: sourceSnapshotComplete,
      lastCollectedCount: transformedItems.length,
      lastRunId: runId,
      ...(sourceSnapshotComplete ? {sourceHash: snapshotFingerprint, rawStoragePath} : {}),
      ...(sourceSnapshotComplete ? {snapshotFingerprint} : {}),
      ...((changedDocumentCount > 0 || noLongerPublished.length > 0) ? {
        lastChangedAt: FieldValue.serverTimestamp(),
      } : {}),
    }, {merge: true});
    await runRef.set({
      status: sourceSnapshotComplete ? "success" : "partial",
      sourceHash: snapshotFingerprint,
      storagePath: rawStoragePath,
      completedAt: FieldValue.serverTimestamp(),
      counts: {
        receivedRows: transformedItems.length,
        created: createdDocumentCount,
        updated: Math.max(0, changedDocumentCount - createdDocumentCount),
        unchanged: Math.max(0, transformedItems.length - changedDocumentCount),
        closed: noLongerPublished.length,
        failed: 0,
      },
      warnings: sourceSnapshotComplete ? [] : ["source_snapshot_incomplete"],
    }, {merge: true});
    logger.info(`✅ 폴링 완료: ${changedDocumentCount}건 변경 반영, ${noLongerPublished.length}건 검색 노출 종료 (${transformedItems.length}건 확인)`);
  } catch {
    // Axios errors include request credentials and response bodies. Keep only
    // bounded failure categories in Cloud Logging and the operator run ledger.
    logger.error("official_sync_failed", {reason, received});
    await Promise.allSettled([
      syncStateRef.set({
        ...baseline,
        lastSnapshotComplete: false,
        lastOutcome: "failed",
        lastReason: reason,
        lastAttemptAt: FieldValue.serverTimestamp(),
        lastAttemptCount: received,
        previousCompleteCount: baseline?.lastCompleteCount ?? null,
        lastRunId: runId,
      }, {merge: true}),
      runRef.set({
        status: "failed", completedAt: FieldValue.serverTimestamp(),
        error: {code: reason, message: "공식 자료 수집 실패"},
      }, {merge: true}),
    ]);
    throw new Error("Official sync failed: " + reason);
  } finally {
    // The independent watchdog retries if the incident store is temporarily down.
    await monitorSync(db).catch(() => logger.error("official_sync_monitor_failed"));
  }
});

/**
 * 안전드림 API 데이터를 Firestore 형식으로 변환
 */
function transformAPIData(apiData: any) {
  const id = String(apiData.msspsnIdntfccd);

  // 성별 변환
  const gender = apiData.sexdstnDscd === "남자" ? "M" :
    apiData.sexdstnDscd === "여자" ? "F" : "U";

  const positiveInteger = (value: unknown): number | null => {
    const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };

  // 안전Dream의 현재 연령과 실종 당시 연령을 가능한 범위에서 분리한다.
  const explicitCurrentAge = positiveInteger(apiData.ageNow);
  const sourceAge = positiveInteger(apiData.age);
  const currentAge = explicitCurrentAge ?? sourceAge;
  const ageAtMissing = explicitCurrentAge !== null ? sourceAge : null;

  // 타입 결정
  let type = "runaway";
  switch (apiData.writngTrgetDscd) {
    case "010":
      type = "missing_child";
      break;
    case "020":
      type = "runaway";
      break;
    case "040":
      type = "facility";
      break;
    case "060":
    case "061":
    case "062":
      type = "disabled";
      break;
    case "070":
      type = "dementia";
      break;
    case "080":
      type = "unknown";
      break;
    default:
      type = currentAge !== null && currentAge < 18 ? "missing_child" : "runaway";
  }

  // 실종일시 파싱
  let missingDate: string | null;
  try {
    if (apiData.occrde) {
      const dateStr = apiData.occrde.toString();
      const year = dateStr.substring(0, 4);
      const month = dateStr.substring(4, 6);
      const day = dateStr.substring(6, 8);
      missingDate = new Date(`${year}-${month}-${day}`).toISOString();
    } else {
      missingDate = null;
    }
  } catch (error) {
    missingDate = null;
  }

  // 주소에서 좌표 가져오기
  const location = getKoreanCityCoordinates(apiData.occrAdres || "주소 미상");

  // 사진 URL
  const photo = apiData.tknphotolength !== "0" && apiData.msspsnIdntfccd ?
    `https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=${apiData.msspsnIdntfccd}` :
    null;

  const stableData = {
    id,
    name: apiData.nm || "미상",
    age: currentAge,
    currentAge,
    ageAtMissing,
    gender,
    location,
    photo,
    description: apiData.alldressingDscd || "특이사항 없음",
    missingDate,
    type,
    status: "active",
    source: "api",
    seoVisible: true,
    height: positiveInteger(apiData.height),
    weight: positiveInteger(apiData.bdwgh),
    clothes: apiData.alldressingDscd || null,
    bodyType: apiData.frmDscd || null,
    faceShape: apiData.faceshpeDscd || null,
    hairShape: apiData.hairshpeDscd || null,
    hairColor: apiData.haircolrDscd || null,
    apiTargetCode: apiData.writngTrgetDscd || null,
  };
  const contentFingerprint = crypto.createHash("sha256").update(JSON.stringify(stableData)).digest("hex");
  return {
    ...stableData,
    schemaVersion: 2,
    sourceTrace: {
      agency: "경찰청",
      sourceId: "safe182_missing_persons",
      sourceRecordKey: crypto.createHash("sha256").update(id).digest("hex"),
      officialUrl: "https://www.safe182.go.kr/",
    },
    visibility: {
      public: true,
      searchable: true,
      shareable: true,
    },
    sync: {
      sourceHash: contentFingerprint,
      normalizerVersion: 1,
    },
    contentFingerprint,
  };
}

/**
 * 한국 주요 도시 좌표 반환
 */
function getKoreanCityCoordinates(address: string) {
  const cityCoordinates: {[key: string]: {lat: number; lng: number}} = {
    "서울특별시": {lat: 37.5665, lng: 126.9780},
    "서울": {lat: 37.5665, lng: 126.9780},
    "부산광역시": {lat: 35.1796, lng: 129.0756},
    "부산": {lat: 35.1796, lng: 129.0756},
    "대구광역시": {lat: 35.8714, lng: 128.6014},
    "대구": {lat: 35.8714, lng: 128.6014},
    "인천광역시": {lat: 37.4563, lng: 126.7052},
    "인천": {lat: 37.4563, lng: 126.7052},
    "광주광역시": {lat: 35.1595, lng: 126.8526},
    "광주": {lat: 35.1595, lng: 126.8526},
    "대전광역시": {lat: 36.3504, lng: 127.3845},
    "대전": {lat: 36.3504, lng: 127.3845},
    "울산광역시": {lat: 35.5384, lng: 129.3114},
    "울산": {lat: 35.5384, lng: 129.3114},
    "세종특별자치시": {lat: 36.4800, lng: 127.2890},
    "세종": {lat: 36.4800, lng: 127.2890},
    "경기도": {lat: 37.4138, lng: 127.5183},
    "경기": {lat: 37.4138, lng: 127.5183},
    "강원특별자치도": {lat: 37.8228, lng: 128.1555},
    "강원도": {lat: 37.8228, lng: 128.1555},
    "강원": {lat: 37.8228, lng: 128.1555},
    "충청북도": {lat: 36.8000, lng: 127.7000},
    "충북": {lat: 36.8000, lng: 127.7000},
    "충청남도": {lat: 36.5184, lng: 126.8000},
    "충남": {lat: 36.5184, lng: 126.8000},
    "전북특별자치도": {lat: 35.7175, lng: 127.1530},
    "전라북도": {lat: 35.7175, lng: 127.1530},
    "전북": {lat: 35.7175, lng: 127.1530},
    "전라남도": {lat: 34.8679, lng: 126.9910},
    "전남": {lat: 34.8679, lng: 126.9910},
    "경상북도": {lat: 36.4919, lng: 128.8889},
    "경북": {lat: 36.4919, lng: 128.8889},
    "경상남도": {lat: 35.4606, lng: 128.2132},
    "경남": {lat: 35.4606, lng: 128.2132},
    "제주특별자치도": {lat: 33.4890, lng: 126.4983},
    "제주": {lat: 33.4890, lng: 126.4983},
  };

  // 주소에서 시/도 찾기
  for (const [city, coords] of Object.entries(cityCoordinates)) {
    if (address.includes(city)) {
      return {...coords, address};
    }
  }

  // 매칭 없으면 서울 기본값
  return {lat: 37.5665, lng: 126.9780, address};
}
