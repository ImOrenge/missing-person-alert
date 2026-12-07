import axios from "axios";
import * as admin from "firebase-admin";
import * as crypto from "node:crypto";
import {lookup} from "node:dns/promises";
import {isIP} from "node:net";
import * as logger from "firebase-functions/logger";
import {XMLParser} from "fast-xml-parser";

export const NEPAL_FLOOD_EVENT_ID = "nepal-rasuwa-flood-2026";
export const NEPAL_FLOOD_SOURCE_ID = "nepal_flood_rss_2026";
export const NEPAL_FLOOD_RSS_URL = "https://nepaldisasterupdatelive.nxtimaginelabs.com/feed.xml";
export const NEPAL_FLOOD_STALE_MS = 72 * 60 * 60 * 1000;
export const NEPAL_FLOOD_ARCHIVE_MS = 30 * 24 * 60 * 60 * 1000;

const FEED_HOST = "nepaldisasterupdatelive.nxtimaginelabs.com";
const ALLOWED_SOURCE_HOSTS = new Set([
  "nepalpolice.gov.np",
  "ndrrma.gov.np",
  "bipadportal.gov.np",
  "drrportal.gov.np",
  "reliefweb.int",
  "nepal.un.org",
  "xizang.gov.cn",
  "gat.xizang.gov.cn",
  "news.cn",
  "mem.gov.cn",
  "mfa.gov.cn",
  "scio.gov.cn",
]);
const MAX_FEED_BYTES = 512 * 1024;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_SOURCE_FETCHES = 12;
const LOCK_MS = 10 * 60 * 1000;

export type NepalFloodMetricKey = "death" | "missing" | "injured" | "assisted";
export type NepalFloodAssistanceMeasure = "rescued" | "evacuated";
export type NepalFloodStatus = "active" | "stale" | "archived";

export interface NepalFloodSource {
  agency: string;
  title: string;
  url: string;
  sourceRank: number;
}

export interface NepalFloodMetricCandidate {
  key: NepalFloodMetricKey;
  value: number;
  measure: "dead" | "missing" | "injured" | NepalFloodAssistanceMeasure;
  asOf: Date | null;
  verifiedAt: Date;
  source: NepalFloodSource;
  sourceHash: string;
  asOfBasis?: "official_source";
}

export interface NepalFloodFeedItem {
  id: string;
  title: string;
  link: string;
  description: string;
  sourceLabel: string | null;
  publishedAt: Date | null;
}

export interface NepalFloodSyncResult {
  runId: string;
  status: "success" | "unchanged" | "dry_run" | "locked";
  feedItems: number;
  officialCandidates: number;
  fetchedSources: number;
  acceptedMetrics: number;
  rejectedCandidates: number;
  publishedMetricKeys: NepalFloodMetricKey[];
  publishedMetrics?: Array<{key: NepalFloodMetricKey; value: number; measure: NepalFloodMetricCandidate["measure"]; agency: string; url: string}>;
  lastOfficialUpdateAt?: string | null;
  warnings: string[];
}

interface HttpBufferResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  lastModified: string | null;
  body: Buffer;
}

interface SyncDependencies {
  db: admin.firestore.Firestore;
  bucket: ReturnType<typeof admin.storage>["bucket"] extends (...args: any[]) => infer T ? T : any;
  now?: Date;
  dryRun?: boolean;
  forceRefresh?: boolean;
}

export const buildNepalFloodFetchHeaders = (kind: "feed" | "source", lastModified?: string | null): Record<string, string> => ({
  Accept: kind === "feed" ? "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8" : "text/html, application/xhtml+xml;q=0.9, application/pdf;q=0.5",
  "User-Agent": "MissingAlert-DisasterStatistics/1.0 (+https://missingalert.kr)",
  ...(lastModified ? {"If-Modified-Since": lastModified} : {}),
});

const stripWww = (hostname: string): string => hostname.toLowerCase().replace(/^www\./, "");

export const isPrivateIpAddress = (address: string): boolean => {
  if (isIP(address) === 4) {
    const octets = address.split(".").map(Number);
    return octets[0] === 10
      || octets[0] === 127
      || (octets[0] === 169 && octets[1] === 254)
      || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
      || (octets[0] === 192 && octets[1] === 168)
      || octets[0] === 0;
  }
  if (isIP(address) === 6) {
    const normalized = address.toLowerCase();
    return normalized === "::1"
      || normalized === "::"
      || normalized.startsWith("fc")
      || normalized.startsWith("fd")
      || /^fe[89ab]/.test(normalized)
      || normalized.startsWith("::ffff:127.")
      || normalized.startsWith("::ffff:10.")
      || normalized.startsWith("::ffff:192.168.");
  }
  return true;
};

const assertPublicDnsResolution = async (urlValue: string): Promise<void> => {
  const hostname = new URL(urlValue).hostname;
  if (isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) throw new Error("NEPAL_FLOOD_PRIVATE_ADDRESS_BLOCKED");
    return;
  }
  const addresses = await lookup(hostname, {all: true, verbatim: true});
  if (!addresses.length || addresses.some(({address}) => isPrivateIpAddress(address))) {
    throw new Error("NEPAL_FLOOD_PRIVATE_ADDRESS_BLOCKED");
  }
};

export const isAllowedNepalFloodUrl = (value: string, kind: "feed" | "source" = "source"): boolean => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
    const hostname = stripWww(url.hostname);
    return kind === "feed" ? hostname === FEED_HOST : ALLOWED_SOURCE_HOSTS.has(hostname);
  } catch {
    return false;
  }
};

export const fetchBuffer = async (
  initialUrl: string,
  options: {kind: "feed" | "source"; maxBytes: number; lastModified?: string | null},
): Promise<HttpBufferResponse> => {
  let currentUrl = initialUrl;
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    if (!isAllowedNepalFloodUrl(currentUrl, options.kind)) throw new Error("NEPAL_FLOOD_SOURCE_URL_NOT_ALLOWED");
    await assertPublicDnsResolution(currentUrl);
    const response = await axios.get<ArrayBuffer>(currentUrl, {
      timeout: 15_000,
      responseType: "arraybuffer",
      maxRedirects: 0,
      maxContentLength: options.maxBytes,
      maxBodyLength: options.maxBytes,
      validateStatus: (status) => status === 304 || (status >= 200 && status < 400),
      headers: buildNepalFloodFetchHeaders(options.kind, options.lastModified),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location) throw new Error("NEPAL_FLOOD_REDIRECT_WITHOUT_LOCATION");
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    const body = response.status === 304 ? Buffer.alloc(0) : Buffer.from(response.data);
    if (body.length > options.maxBytes) throw new Error("NEPAL_FLOOD_RESPONSE_TOO_LARGE");
    return {
      status: response.status,
      finalUrl: currentUrl,
      contentType: String(response.headers["content-type"] || "").toLowerCase(),
      lastModified: typeof response.headers["last-modified"] === "string" ? response.headers["last-modified"] : null,
      body,
    };
  }
  throw new Error("NEPAL_FLOOD_TOO_MANY_REDIRECTS");
};

const scalar = (value: unknown): string => {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return scalar(object["#text"] ?? object["__cdata"] ?? "");
  }
  return "";
};

const parseDate = (value: string): Date | null => {
  const millis = Date.parse(value);
  const minimum = Date.parse("2026-08-26T00:00:00+05:45");
  return Number.isFinite(millis) && millis >= minimum ? new Date(millis) : null;
};

const sha256 = (value: string | Buffer): string => crypto.createHash("sha256").update(value).digest("hex");

export const parseNepalFloodRss = (xml: string): NepalFloodFeedItem[] => {
  const parsed = new XMLParser({ignoreAttributes: false, attributeNamePrefix: "@", textNodeName: "#text"}).parse(xml);
  const rawItems = parsed?.rss?.channel?.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  const seen = new Set<string>();
  return items.slice(0, 100).flatMap((raw: Record<string, unknown>) => {
    const title = scalar(raw.title).trim();
    const link = scalar(raw.link).trim();
    const description = scalar(raw.description).trim();
    const guid = scalar(raw.guid).trim();
    const publishedAt = parseDate(scalar(raw.pubDate));
    const sourceLabel = scalar(raw.source).trim() || null;
    if (!title || !link) return [];
    const id = sha256(guid || link);
    if (seen.has(id)) return [];
    seen.add(id);
    return [{id, title, link, description, sourceLabel, publishedAt}];
  });
};

const EVENT_PATTERN = /(rasuwa|bhote\s*koshi|bhotekoshi|trishuli|nepal.{0,24}flood|flood.{0,24}nepal|रसुवा|भोटेकोशी|बाढी)/i;

export const isNepalFloodFeedItem = (item: NepalFloodFeedItem): boolean =>
  EVENT_PATTERN.test(`${item.title} ${item.description}`);

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
  "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
};

export const normalizeDevanagariDigits = (value: string): string =>
  value.replace(/[०-९]/g, (digit) => DEVANAGARI_DIGITS[digit] || digit);

export const parseNepaliNumber = (value: string): number | null => {
  const normalized = normalizeDevanagariDigits(value).replace(/,/g, "").replace(/\s+/g, " ").trim();
  if (/^\d+$/.test(normalized)) return Number(normalized);
  const unitPattern = /^(?:(\d+)\s*लाख)?\s*(?:(\d+)\s*हजार)?\s*(?:(\d+)\s*सय)?\s*(\d+)?$/;
  const match = normalized.match(unitPattern);
  if (!match || !match.slice(1).some(Boolean)) return null;
  return Number(match[1] || 0) * 100_000 + Number(match[2] || 0) * 1_000 + Number(match[3] || 0) * 100 + Number(match[4] || 0);
};

const decodeHtmlEntities = (value: string): string => value
  .replace(/&nbsp;|&#160;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/&quot;/gi, "\"")
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<")
  .replace(/&gt;/gi, ">")
  .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_match, decimal) => String.fromCodePoint(Number(decimal)));

export const htmlToPlainText = (html: string): string => normalizeDevanagariDigits(decodeHtmlEntities(html
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " "))).replace(/\s+/g, " ").trim();

const sourceTitleFromHtml = (html: string, fallback: string): string => {
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1];
  const title = ogTitle || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || fallback;
  return decodeHtmlEntities(title).replace(/\s+/g, " ").trim().slice(0, 240);
};

const NUMBER_EXPRESSION = "(?:[0-9][0-9,]*(?:\\s*(?:लाख|हजार|सय)\\s*[0-9,]*){0,3})";
const OVERALL_SCOPE = /(हालसम्म|जम्मा|कुल|गरी|\btotal\b|\boverall\b|\bconfirmed\b|\btoll\b|\bas of\b|\bso far\b|\bat least\b|\bacross\b|\buntil\b|सम्म)/i;
const SUBSET_SCOPE = /(australian|indian|chinese|korean|foreign national|tourist|staff|worker|employee|hydropower|project personnel|out of contact|सम्पर्कविहीन|पर्यटक|कर्मचारी)/i;
const REGIONAL_SUBTOTAL = /(?:\bin|\bfrom)\s+[a-z][a-z\s-]{1,40}\s+(?:district|municipality|province|village)[^0-9]{0,24}[0-9]|(?:रसुवा|नुवाकोट|धादिङ|चितवन|गोरखा|तनहुँ|नवलपरासी)(?:मा|बाट)[^0-9]{0,36}[0-9]/i;

interface MetricPattern {
  key: NepalFloodMetricKey;
  measure: NepalFloodMetricCandidate["measure"];
  patterns: RegExp[];
}

const METRIC_PATTERNS: MetricPattern[] = [
  {
    key: "death", measure: "dead", patterns: [
      new RegExp(`(${NUMBER_EXPRESSION})\\s*(?:जना(?:को)?\\s*)?(?:मानिस(?:को)?\\s*)?(?:मृत्यु|मृतक|शव फेला)`, "giu"),
      /(\d[\d,]*)\s+(?:people\s+)?(?:dead|deaths|fatalities|killed)\b/gi,
      /(?:death toll|confirmed toll)[^\d]{0,32}(\d[\d,]*)/gi,
    ],
  },
  {
    key: "missing", measure: "missing", patterns: [
      new RegExp(`(${NUMBER_EXPRESSION})\\s*(?:जना\\s*)?(?:बेपत्ता|हराइरहेका)`, "giu"),
      /(\d[\d,]*)\s+(?:people\s+)?(?:still\s+)?missing\b/gi,
    ],
  },
  {
    key: "injured", measure: "injured", patterns: [
      new RegExp(`(${NUMBER_EXPRESSION})\\s*(?:जना\\s*)?(?:घाइते)`, "giu"),
      /(\d[\d,]*)\s+(?:people\s+)?(?:were\s+)?injured\b/gi,
    ],
  },
  {
    key: "assisted", measure: "rescued", patterns: [
      new RegExp(`(${NUMBER_EXPRESSION})\\s*(?:जना\\s*)?(?:को\\s*)?(?:उद्धार|उद्दार)`, "giu"),
      /(\d[\d,]*)\s+(?:people\s+)?(?:were\s+|have been\s+)?rescued\b/gi,
    ],
  },
  {
    key: "assisted", measure: "evacuated", patterns: [
      /(\d[\d,]*)\s+(?:people\s+)?(?:were\s+|have been\s+)?(?:evacuated|displaced)\b/gi,
    ],
  },
];

const metricContext = (text: string, matchIndex: number, matchLength: number, title: string): string => {
  const left = text.slice(Math.max(0, matchIndex - 180), matchIndex);
  const right = text.slice(matchIndex + matchLength, Math.min(text.length, matchIndex + matchLength + 180));
  const leftBoundary = Math.max(left.lastIndexOf("."), left.lastIndexOf("!"), left.lastIndexOf("?"), left.lastIndexOf("।"));
  const rightBoundaryCandidates = [right.indexOf("."), right.indexOf("!"), right.indexOf("?"), right.indexOf("।")].filter((index) => index >= 0);
  const rightBoundary = rightBoundaryCandidates.length ? Math.min(...rightBoundaryCandidates) : right.length;
  return `${title} ${left.slice(leftBoundary + 1)} ${text.slice(matchIndex, matchIndex + matchLength)} ${right.slice(0, rightBoundary)}`;
};

const sourceForUrl = (urlValue: string, title: string): NepalFloodSource => {
  const hostname = stripWww(new URL(urlValue).hostname);
  if (["nepalpolice.gov.np", "ndrrma.gov.np", "bipadportal.gov.np", "drrportal.gov.np"].includes(hostname)) {
    const agency = hostname === "nepalpolice.gov.np" ? "네팔 경찰" : hostname === "ndrrma.gov.np" ? "네팔 국가재난위험경감관리청" : "네팔 BIPAD 재난 포털";
    return {agency, title, url: urlValue, sourceRank: 2};
  }
  return {agency: hostname === "reliefweb.int" ? "UN OCHA ReliefWeb" : "유엔 네팔", title, url: urlValue, sourceRank: 1};
};

export const extractNepalFloodMetrics = (input: {
  html: string;
  url: string;
  fallbackTitle: string;
  publishedAt: Date | null;
  verifiedAt: Date;
}): NepalFloodMetricCandidate[] => {
  if (!isAllowedNepalFloodUrl(input.url, "source")) return [];
  const title = sourceTitleFromHtml(input.html, input.fallbackTitle);
  const text = htmlToPlainText(`${title} ${input.html}`);
  const sourceHash = sha256(input.html);
  const source = sourceForUrl(input.url, title);
  const metrics = new Map<NepalFloodMetricKey, NepalFloodMetricCandidate>();
  for (const definition of METRIC_PATTERNS) {
    for (const pattern of definition.patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const value = parseNepaliNumber(match[1]);
        if (value === null || value < 0 || value > 10_000_000) continue;
        const context = metricContext(text, match.index, match[0].length, title);
        if (!OVERALL_SCOPE.test(context) || SUBSET_SCOPE.test(context) || REGIONAL_SUBTOTAL.test(context)) continue;
        if (!metrics.has(definition.key)) {
          metrics.set(definition.key, {
            key: definition.key,
            value,
            measure: definition.measure,
            // RSS timestamps are discovery metadata, never an official reference time.
            // Until an official-source timestamp can be normalized, verifiedAt is the
            // effective time and the public asOf field remains null.
            asOf: null,
            verifiedAt: input.verifiedAt,
            source,
            sourceHash,
            asOfBasis: "official_source",
          });
        }
        break;
      }
      if (metrics.has(definition.key)) break;
    }
  }
  return Array.from(metrics.values());
};

const metricEffectiveTime = (metric: NepalFloodMetricCandidate): number =>
  (metric.asOf || metric.verifiedAt).getTime();

export const chooseNepalFloodMetric = (
  current: NepalFloodMetricCandidate | null,
  candidate: NepalFloodMetricCandidate,
): NepalFloodMetricCandidate => {
  if (!current) return candidate;
  if (current.sourceHash === candidate.sourceHash && current.source.url === candidate.source.url) return current;
  // An explicit timestamp carried by an official page is stronger than the
  // crawler's observation time. This also upgrades older stored candidates
  // that predate official publication-time parsing.
  if (Boolean(current.asOf) !== Boolean(candidate.asOf)) return candidate.asOf ? candidate : current;
  const currentTime = metricEffectiveTime(current);
  const candidateTime = metricEffectiveTime(candidate);
  if (candidateTime !== currentTime) return candidateTime > currentTime ? candidate : current;
  return candidate.source.sourceRank > current.source.sourceRank ? candidate : current;
};

export const classifyNepalFloodLifecycle = (lastOfficialUpdateAt: Date | null, now = new Date()): NepalFloodStatus => {
  if (!lastOfficialUpdateAt) return "active";
  const age = Math.max(0, now.getTime() - lastOfficialUpdateAt.getTime());
  if (age >= NEPAL_FLOOD_ARCHIVE_MS) return "archived";
  if (age >= NEPAL_FLOOD_STALE_MS) return "stale";
  return "active";
};

const timestampToDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (value && typeof (value as any).toDate === "function") return (value as any).toDate();
  if (typeof value === "string") return parseDate(value);
  return null;
};

const deserializeMetric = (value: any): NepalFloodMetricCandidate | null => {
  if (!value || typeof value.value !== "number" || typeof value.key !== "string") return null;
  return {
    ...value,
    asOf: value.asOfBasis === "official_source" ? timestampToDate(value.asOf) : null,
    verifiedAt: timestampToDate(value.verifiedAt) || new Date(0),
  } as NepalFloodMetricCandidate;
};

const serializeMetric = (metric: NepalFloodMetricCandidate): Record<string, unknown> => ({
  ...metric,
  asOf: metric.asOf ? admin.firestore.Timestamp.fromDate(metric.asOf) : null,
  verifiedAt: admin.firestore.Timestamp.fromDate(metric.verifiedAt),
});

const acquireLease = async (db: admin.firestore.Firestore, runId: string): Promise<boolean> => {
  const ref = db.collection("sync_locks").doc(NEPAL_FLOOD_SOURCE_ID);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.expiresAt?.toMillis?.() > Date.now()) return false;
    transaction.set(ref, {
      ownerRunId: runId,
      expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + LOCK_MS),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, {merge: true});
    return true;
  });
};

const releaseLease = async (db: admin.firestore.Firestore, runId: string): Promise<void> => {
  const ref = db.collection("sync_locks").doc(NEPAL_FLOOD_SOURCE_ID);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.ownerRunId === runId) transaction.delete(ref);
  });
};

export const syncNepalFloodStatistics = async ({db, bucket, now = new Date(), dryRun = false, forceRefresh = false}: SyncDependencies): Promise<NepalFloodSyncResult> => {
  const runId = `nepal_flood_${now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
  const warnings: string[] = [];
  const eventRef = db.collection("disaster_events").doc(NEPAL_FLOOD_EVENT_ID);
  const sourceRef = db.collection("data_sources").doc(NEPAL_FLOOD_SOURCE_ID);
  const runRef = db.collection("sync_runs").doc(runId);
  const candidateCollection = eventRef.collection("candidates");
  const [eventSnapshot, sourceSnapshot] = await Promise.all([eventRef.get(), sourceRef.get()]);
  const sourceData = sourceSnapshot.data() || {};
  const feedResponse = await fetchBuffer(NEPAL_FLOOD_RSS_URL, {
    kind: "feed",
    maxBytes: MAX_FEED_BYTES,
    lastModified: !forceRefresh && typeof sourceData.lastModified === "string" ? sourceData.lastModified : null,
  });
  if (feedResponse.status === 304) {
    if (!dryRun) {
      const batch = db.batch();
      const status = classifyNepalFloodLifecycle(timestampToDate(eventSnapshot.data()?.lastOfficialUpdateAt), now);
      batch.set(sourceRef, {lastCheckedAt: admin.firestore.FieldValue.serverTimestamp()}, {merge: true});
      batch.set(eventRef, {
        lastCheckedAt: admin.firestore.Timestamp.fromDate(now),
        status,
        ...(status === "archived" ? {archivedAt: admin.firestore.Timestamp.fromDate(now)} : {}),
      }, {merge: true});
      batch.set(runRef, {
        type: NEPAL_FLOOD_SOURCE_ID,
        trigger: "scheduled",
        status: "unchanged",
        startedAt: admin.firestore.Timestamp.fromDate(now),
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
        counts: {feedItems: 0, fetchedSources: 0, acceptedMetrics: 0},
      }, {merge: false});
      await batch.commit();
    }
    return {runId, status: dryRun ? "dry_run" : "unchanged", feedItems: 0, officialCandidates: 0, fetchedSources: 0, acceptedMetrics: 0, rejectedCandidates: 0, publishedMetricKeys: Object.keys(eventSnapshot.data()?.metrics || {}) as NepalFloodMetricKey[], warnings};
  }
  if (!/xml|rss/.test(feedResponse.contentType)) throw new Error("NEPAL_FLOOD_FEED_CONTENT_TYPE_INVALID");
  const feedHash = sha256(feedResponse.body);
  if (!forceRefresh && feedHash === sourceData.lastHash) {
    if (!dryRun) {
      const batch = db.batch();
      const status = classifyNepalFloodLifecycle(timestampToDate(eventSnapshot.data()?.lastOfficialUpdateAt), now);
      batch.set(sourceRef, {lastCheckedAt: admin.firestore.FieldValue.serverTimestamp()}, {merge: true});
      batch.set(eventRef, {
        lastCheckedAt: admin.firestore.Timestamp.fromDate(now),
        status,
        ...(status === "archived" ? {archivedAt: admin.firestore.Timestamp.fromDate(now)} : {}),
      }, {merge: true});
      batch.set(runRef, {
        type: NEPAL_FLOOD_SOURCE_ID,
        trigger: "scheduled",
        status: "unchanged",
        startedAt: admin.firestore.Timestamp.fromDate(now),
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
        counts: {feedItems: 0, fetchedSources: 0, acceptedMetrics: 0},
      }, {merge: false});
      await batch.commit();
    }
    return {runId, status: dryRun ? "dry_run" : "unchanged", feedItems: 0, officialCandidates: 0, fetchedSources: 0, acceptedMetrics: 0, rejectedCandidates: 0, publishedMetricKeys: Object.keys(eventSnapshot.data()?.metrics || {}) as NepalFloodMetricKey[], warnings};
  }
  const feedItems = parseNepalFloodRss(feedResponse.body.toString("utf8"));
  const officialItems = feedItems
    .filter(isNepalFloodFeedItem)
    .filter((item) => isAllowedNepalFloodUrl(item.link, "source"))
    .sort((left, right) => (right.publishedAt?.getTime() || 0) - (left.publishedAt?.getTime() || 0))
    .slice(0, MAX_SOURCE_FETCHES);
  const candidateRefs = officialItems.map((item) => candidateCollection.doc(item.id));
  const existingCandidates = candidateRefs.length ? await db.getAll(...candidateRefs) : [];
  const existingCandidateIds = new Set(existingCandidates.filter((snapshot) => snapshot.exists).map((snapshot) => snapshot.id));
  const unprocessedItems = officialItems.filter((item) => !existingCandidateIds.has(item.id) || dryRun || forceRefresh);
  const currentMetrics = new Map<NepalFloodMetricKey, NepalFloodMetricCandidate>();
  const rawCurrentMetrics = eventSnapshot.data()?.metrics || {};
  (Object.keys(rawCurrentMetrics) as NepalFloodMetricKey[]).forEach((key) => {
    const metric = deserializeMetric(rawCurrentMetrics[key]);
    if (metric) currentMetrics.set(key, metric);
  });

  const processed: Array<{item: NepalFloodFeedItem; finalUrl: string; contentType: string; sourceHash: string; metrics: NepalFloodMetricCandidate[]; body: Buffer; candidateIsNew: boolean}> = [];
  const corrections: Array<{key: NepalFloodMetricKey; previousValue: number; nextValue: number; sourceUrl: string}> = [];
  let rejectedCandidates = 0;
  for (const item of unprocessedItems) {
    try {
      const sourceResponse = await fetchBuffer(item.link, {kind: "source", maxBytes: MAX_SOURCE_BYTES});
      const sourceHash = sha256(sourceResponse.body);
      const isHtml = /html|xhtml/.test(sourceResponse.contentType);
      const metrics = isHtml ? extractNepalFloodMetrics({
        html: sourceResponse.body.toString("utf8"),
        url: sourceResponse.finalUrl,
        fallbackTitle: item.title,
        publishedAt: item.publishedAt,
        verifiedAt: now,
      }) : [];
      if (!metrics.length) rejectedCandidates += 1;
      metrics.forEach((candidate) => {
        const previous = currentMetrics.get(candidate.key) || null;
        const selected = chooseNepalFloodMetric(previous, candidate);
        if (previous && selected === candidate && candidate.value < previous.value) {
          corrections.push({key: candidate.key, previousValue: previous.value, nextValue: candidate.value, sourceUrl: candidate.source.url});
        }
        currentMetrics.set(candidate.key, selected);
      });
      processed.push({item, finalUrl: sourceResponse.finalUrl, contentType: sourceResponse.contentType, sourceHash, metrics, body: sourceResponse.body, candidateIsNew: !existingCandidateIds.has(item.id)});
    } catch (error) {
      rejectedCandidates += 1;
      warnings.push(`${item.id.slice(0, 12)}:${error instanceof Error ? error.message : "SOURCE_FETCH_FAILED"}`);
    }
  }

  const metricValues = Array.from(currentMetrics.values());
  const lastOfficialUpdateAt = metricValues.length
    ? new Date(Math.max(...metricValues.map(metricEffectiveTime)))
    : timestampToDate(eventSnapshot.data()?.lastOfficialUpdateAt);
  const lifecycle = classifyNepalFloodLifecycle(lastOfficialUpdateAt, now);
  const result: NepalFloodSyncResult = {
    runId,
    status: dryRun ? "dry_run" : "success",
    feedItems: feedItems.length,
    officialCandidates: officialItems.length,
    fetchedSources: processed.length,
    acceptedMetrics: processed.reduce((sum, item) => sum + item.metrics.length, 0),
    rejectedCandidates,
    publishedMetricKeys: Array.from(currentMetrics.keys()),
    publishedMetrics: metricValues.map((metric) => ({key: metric.key, value: metric.value, measure: metric.measure, agency: metric.source.agency, url: metric.source.url})),
    lastOfficialUpdateAt: lastOfficialUpdateAt?.toISOString() || null,
    warnings,
  };
  if (dryRun) return result;

  const leaseAcquired = await acquireLease(db, runId);
  if (!leaseAcquired) return {...result, status: "locked"};
  try {
    await runRef.set({
      type: NEPAL_FLOOD_SOURCE_ID,
      trigger: "scheduled_or_bootstrap",
      status: "running",
      startedAt: admin.firestore.FieldValue.serverTimestamp(),
      completedAt: null,
    });
    const timestamp = now.toISOString().replace(/[:.]/g, "-");
    const feedStoragePath = `raw/disasters/${NEPAL_FLOOD_EVENT_ID}/rss/${timestamp}-${feedHash.slice(0, 12)}.xml`;
    await bucket.file(feedStoragePath).save(feedResponse.body, {metadata: {contentType: "application/rss+xml", metadata: {sourceId: NEPAL_FLOOD_SOURCE_ID, sourceHash: feedHash, runId}}});
    for (const item of processed) {
      const extension = /pdf/.test(item.contentType) ? "pdf" : "html";
      const path = `raw/disasters/${NEPAL_FLOOD_EVENT_ID}/sources/${timestamp}-${item.sourceHash.slice(0, 12)}.${extension}`;
      await bucket.file(path).save(item.body, {metadata: {contentType: item.contentType || "application/octet-stream", metadata: {sourceId: NEPAL_FLOOD_SOURCE_ID, sourceHash: item.sourceHash, runId}}});
    }

    const batch = db.batch();
    processed.filter(({candidateIsNew}) => candidateIsNew).forEach(({item, finalUrl, contentType, sourceHash, metrics}) => {
      batch.set(candidateCollection.doc(item.id), {
        title: item.title,
        originalUrl: item.link,
        finalUrl,
        sourceLabel: item.sourceLabel,
        sourceHash,
        contentType,
        publishedAt: item.publishedAt ? admin.firestore.Timestamp.fromDate(item.publishedAt) : null,
        verifiedAt: admin.firestore.Timestamp.fromDate(now),
        status: metrics.length ? "accepted" : "rejected_no_supported_total",
        metricKeys: metrics.map((metric) => metric.key),
        runId,
      }, {merge: false});
    });
    const serializedMetrics = Object.fromEntries(metricValues.map((metric) => [metric.key, serializeMetric(metric)]));
    const eventData = {
      schemaVersion: 1,
      eventId: NEPAL_FLOOD_EVENT_ID,
      titleKo: "네팔 라수와·보테코시 홍수",
      countryCode: "NP",
      hazard: "flood",
      provisional: true,
      published: metricValues.length > 0,
      status: lifecycle,
      metrics: serializedMetrics,
      startedAt: admin.firestore.Timestamp.fromDate(new Date("2026-08-26T09:00:00+05:45")),
      lastOfficialUpdateAt: lastOfficialUpdateAt ? admin.firestore.Timestamp.fromDate(lastOfficialUpdateAt) : null,
      lastCheckedAt: admin.firestore.Timestamp.fromDate(now),
      lastSuccessfulRunId: runId,
      sourceFeed: {title: "Nepal Disaster Update Live", url: NEPAL_FLOOD_RSS_URL, role: "discovery_only"},
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(lifecycle === "archived" ? {archivedAt: admin.firestore.Timestamp.fromDate(now)} : {}),
    };
    batch.set(eventRef, eventData, {merge: true});
    const snapshotId = `${now.getTime()}_${sha256(JSON.stringify(metricValues.map((metric) => [metric.key, metric.value, metric.sourceHash]))).slice(0, 12)}`;
    batch.set(eventRef.collection("snapshots").doc(snapshotId), {...eventData, runId, createdAt: admin.firestore.Timestamp.fromDate(now)}, {merge: false});
    batch.set(sourceRef, {
      title: "Nepal Disaster Update Live RSS",
      agency: "독립 집계 서비스",
      sourceType: "rss_discovery",
      officialOnlyPublishing: true,
      url: NEPAL_FLOOD_RSS_URL,
      enabled: true,
      lastHash: feedHash,
      lastModified: feedResponse.lastModified,
      lastCheckedAt: admin.firestore.Timestamp.fromDate(now),
      lastSuccessfulRunId: runId,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, {merge: true});
    batch.set(runRef, {
      status: "success",
      completedAt: admin.firestore.FieldValue.serverTimestamp(),
      counts: result,
      warnings,
      feedHash,
    }, {merge: true});
    batch.set(db.collection("admin_audit_logs").doc(), {
      actorUid: null,
      actorRole: "system",
      action: "disaster_statistics.sync",
      target: `disaster_events/${NEPAL_FLOOD_EVENT_ID}`,
      before: {metricKeys: Object.keys(rawCurrentMetrics)},
      after: {metricKeys: result.publishedMetricKeys, status: lifecycle},
      reason: "공식 원문으로 확인된 네팔 홍수 잠정 통계 동기화",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    corrections.forEach((correction) => {
      batch.set(db.collection("data_quality_issues").doc(), {
        sourceId: NEPAL_FLOOD_SOURCE_ID,
        eventId: NEPAL_FLOOD_EVENT_ID,
        runId,
        issueType: "official_metric_correction",
        severity: "info",
        status: "recorded",
        ...correction,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });
    if (rejectedCandidates > 0 || warnings.length > 0) {
      batch.set(db.collection("data_quality_issues").doc(), {
        sourceId: NEPAL_FLOOD_SOURCE_ID,
        eventId: NEPAL_FLOOD_EVENT_ID,
        runId,
        issueType: "official_candidate_rejections",
        severity: warnings.length ? "warning" : "info",
        status: "observed",
        rejectedCandidates,
        warningCount: warnings.length,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    return result;
  } catch (error) {
    logger.error("네팔 홍수 통계 동기화 실패", {runId, error: error instanceof Error ? error.message : "unknown"});
    await runRef.set({
      status: "failed",
      completedAt: admin.firestore.FieldValue.serverTimestamp(),
      error: {code: error instanceof Error ? error.name : "unknown", message: error instanceof Error ? error.message.slice(0, 500) : "Unknown error"},
    }, {merge: true}).catch(() => undefined);
    throw error;
  } finally {
    await releaseLease(db, runId);
  }
};
