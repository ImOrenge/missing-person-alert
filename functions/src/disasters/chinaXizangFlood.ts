import * as admin from "firebase-admin";
import * as crypto from "node:crypto";
import {
  chooseNepalFloodMetric,
  classifyNepalFloodLifecycle,
  fetchBuffer,
  htmlToPlainText,
  NEPAL_FLOOD_EVENT_ID,
  parseNepaliNumber,
  type NepalFloodMetricCandidate,
  type NepalFloodMetricKey,
} from "./nepalFlood";

export const CHINA_XIZANG_JURISDICTION = "CN-XZ";
export const CHINA_XIZANG_SOURCE_ID = "nepal_flood_china_xizang_2026";

const SOURCES = [
  {
    id: "china_xizang_government_20260827",
    agency: "중국 티베트 자치구 인민정부",
    rank: 3,
    requiredForBootstrap: true,
    url: "https://www.xizang.gov.cn/xwzx_406/bmkx/202608/t20260827_555415.html",
    publishedAt: "2026-08-27T11:15:00+08:00",
  },
  {
    id: "china_xinhua_xizang_resettlement_20260827",
    agency: "중국 신화통신",
    rank: 2,
    requiredForBootstrap: true,
    url: "https://www.news.cn/local/20260827/e5e2379cf38f444eb0612bc42670a314/c.html",
    publishedAt: "2026-08-27T21:52:21+08:00",
  },
  {
    id: "china_xinhua_xizang_border_20260827",
    agency: "중국 신화통신",
    rank: 2,
    requiredForBootstrap: false,
    url: "https://www.news.cn/20260827/4b627f0c5c4940a79621f716a5abbe6a/c.html",
    publishedAt: "2026-08-27T17:03:05+08:00",
  },
  {
    id: "china_xinhua_xizang_initial_toll_20260827",
    agency: "중국 신화통신",
    rank: 2,
    requiredForBootstrap: false,
    url: "https://www.news.cn/politics/20260827/9d8d7b86aa4f49fc9379ca5410d4415d/c.html",
    publishedAt: "2026-08-27T09:24:29+08:00",
  },
  {
    id: "china_xizang_government_response_20260827",
    agency: "중국 티베트 자치구 인민정부",
    rank: 3,
    requiredForBootstrap: false,
    url: "https://www.xizang.gov.cn/xwzx_406/syttxw/202608/t20260827_555455.html",
    publishedAt: "2026-08-27T00:00:00+08:00",
  },
  {
    id: "china_mfa_xizang_foreign_nationals_20260827",
    agency: "중국 외교부",
    rank: 3,
    requiredForBootstrap: false,
    url: "https://www.mfa.gov.cn/eng/xw/fyrbt/202608/t20260827_12011637.html",
    publishedAt: "2026-08-27T18:19:00+08:00",
  },
  {
    id: "china_mem_xizang_response_20260826",
    agency: "중국 응급관리부",
    rank: 3,
    requiredForBootstrap: false,
    url: "https://www.mem.gov.cn/xw/yjglbgzdt/202608/t20260826_708718.shtml",
    publishedAt: "2026-08-26T00:00:00+08:00",
  },
  {
    id: "china_xizang_police_response_20260827",
    agency: "중국 티베트 자치구 공안청",
    rank: 3,
    requiredForBootstrap: false,
    url: "https://gat.xizang.gov.cn/xwzx_3233/jwyw_203/202608/t20260827_555475.html",
    publishedAt: "2026-08-27T00:00:00+08:00",
  },
] as const;

const LOCK_MS = 10 * 60 * 1000;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const EVENT_SCOPE = /(西藏|日喀则|吉隆|吉隆口岸).{0,48}(泥石流|洪水|洪灾|灾害)|(泥石流|洪水|洪灾|灾害).{0,48}(西藏|日喀则|吉隆|吉隆口岸)|(xizang|tibet|rikaze|gyirong).{0,48}(mudslide|flood|disaster)|(mudslide|flood|disaster).{0,48}(xizang|tibet|rikaze|gyirong)/i;
const OVERALL_SCOPE = /(截至|目前|迄今|共计|累计|总计|合计|已造成|此次.{0,12}灾害|初步核实|初步统计|全部|均已|应转尽转|受.{0,12}(?:灾害|影响).{0,12}(?:群众|人员)|\btotal\b|\boverall\b|\bas of\b|\bso far\b|\ball affected (?:people|residents)\b)/i;
const PARTIAL_SCOPE = /(游客|遊客|香客|外籍|外国|外國|尼泊尔籍|尼泊爾籍|中国公民|中國公民|员工|員工|工人|施工人员|施工人員|项目人员|項目人員|救援人员|救援人員|消防员|消防員|民警|官兵|家属|家屬|foreign national|tourist|pilgrim|worker|employee|project personnel|rescuer|firefighter|police officer|soldier)/i;
const CHINESE_NUMBER = "(?:[0-9０-９][0-9０-９,，]*|[零〇一二两兩三四五六七八九十百千万萬]+)";

interface ChinaMetricPattern {
  key: NepalFloodMetricKey;
  measure: NepalFloodMetricCandidate["measure"];
  patterns: RegExp[];
}

const METRIC_PATTERNS: ChinaMetricPattern[] = [
  {key: "death", measure: "dead", patterns: [
    new RegExp(`(${CHINESE_NUMBER})\\s*(?:人|名)(?:死亡|遇难|遇難|罹难|罹難)`, "giu"),
    new RegExp(`(?:死亡|遇难|遇難|罹难|罹難)(?:人数|人數)?[^0-9０-９零〇一二两兩三四五六七八九十百千万萬]{0,12}(${CHINESE_NUMBER})\\s*(?:人|名)?`, "giu"),
    /(\d[\d,]*)\s+(?:people\s+)?(?:were\s+)?(?:dead|killed)|(?:death toll|fatalities)[^\d]{0,16}(\d[\d,]*)/gi,
  ]},
  {key: "missing", measure: "missing", patterns: [
    new RegExp(`(${CHINESE_NUMBER})\\s*(?:人|名)(?:仍?失联|仍?失聯|失踪|失蹤|下落不明|失去联系|失去聯繫)`, "giu"),
    new RegExp(`(?:失联|失聯|失踪|失蹤|下落不明)(?:人数|人數)?[^0-9０-９零〇一二两兩三四五六七八九十百千万萬]{0,12}(${CHINESE_NUMBER})\\s*(?:人|名)?`, "giu"),
    /(\d[\d,]*)\s+(?:people|persons|foreign nationals)?\s*(?:remain\s+)?(?:missing|unaccounted for)/gi,
  ]},
  {key: "injured", measure: "injured", patterns: [
    new RegExp(`(${CHINESE_NUMBER})\\s*(?:人|名)(?:受伤|受傷|负伤|負傷)`, "giu"),
    new RegExp(`(?:受伤|受傷|负伤|負傷)(?:人数|人數)?[^0-9０-９零〇一二两兩三四五六七八九十百千万萬]{0,12}(${CHINESE_NUMBER})\\s*(?:人|名)?`, "giu"),
    /(\d[\d,]*)\s+(?:people\s+)?(?:were\s+)?injured/gi,
  ]},
  {key: "assisted", measure: "rescued", patterns: [
    new RegExp(`(?:成功)?(?:搜救|营救|營救|救出)\\s*(${CHINESE_NUMBER})\\s*(?:人|名)`, "giu"),
    new RegExp(`(${CHINESE_NUMBER})\\s*(?:人|名)(?:成功)?(?:获救|獲救|救出|获救生还|獲救生還)`, "giu"),
    /(\d[\d,]*)\s+(?:people\s+)?(?:were\s+|have been\s+)?rescued/gi,
  ]},
  {key: "assisted", measure: "evacuated", patterns: [
    new RegExp(`(${CHINESE_NUMBER})\\s*(?:人|名)(?:群众|群眾|人员|人員|村民)?(?:已)?(?:全部)?(?:得到)?(?:妥善)?(?:完成)?(?:安全)?(?:转移安置|轉移安置|转移|轉移|撤离|撤離|疏散|安置)`, "giu"),
    new RegExp(`(?:累计|累計|共计|共計|总计|總計|合计|合計)?(?:已经|已經|已|完成)?(?:安全)?(?:转移安置|轉移安置|转移|轉移|撤离|撤離|疏散|安置)[^0-9０-９零〇一二两兩三四五六七八九十百千万萬]{0,12}(${CHINESE_NUMBER})\\s*(?:人|名)`, "giu"),
    /(\d[\d,]*)\s+(?:people|residents)?\s*(?:were\s+|have been\s+)?(?:evacuated|relocated|resettled)/gi,
  ]},
];

interface DirectSourceResult {
  source: typeof SOURCES[number];
  status: number;
  finalUrl: string;
  lastModified: string | null;
  contentType: string;
  sourceHash: string | null;
  title: string | null;
  body: Buffer;
  metrics: NepalFloodMetricCandidate[];
  candidateIsNew: boolean;
}

export interface ChinaXizangSyncResult {
  runId: string;
  status: "success" | "unchanged" | "dry_run" | "locked";
  checkedSources: number;
  changedSources: number;
  acceptedMetrics: number;
  rejectedSources: number;
  criticalSourceFailures: number;
  corrections: number;
  publishedMetrics: Array<{key: NepalFloodMetricKey; value: number; measure: NepalFloodMetricCandidate["measure"]; agency: string; url: string}>;
  lastOfficialUpdateAt: string | null;
  warnings: string[];
}

interface SyncDependencies {
  db: admin.firestore.Firestore;
  bucket: any;
  now?: Date;
  dryRun?: boolean;
  forceRefresh?: boolean;
}

const sha256 = (value: string | Buffer): string => crypto.createHash("sha256").update(value).digest("hex");

const titleFromHtml = (html: string, fallback: string): string => {
  const title = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
    || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    || fallback;
  return htmlToPlainText(title).slice(0, 240);
};

const FULLWIDTH_DIGITS: Record<string, string> = {
  "０": "0", "１": "1", "２": "2", "３": "3", "４": "4",
  "５": "5", "６": "6", "７": "7", "８": "8", "９": "9",
};

export const parseChineseDisasterNumber = (input: string): number | null => {
  const normalized = input.replace(/[０-９]/g, (value) => FULLWIDTH_DIGITS[value] || value).replace(/[,，\s]/g, "");
  if (/^\d+$/.test(normalized)) return Number(normalized);
  if (!/^[零〇一二两兩三四五六七八九十百千万萬]+$/.test(normalized)) return null;
  const digits: Record<string, number> = {零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9};
  const smallUnits: Record<string, number> = {十: 10, 百: 100, 千: 1_000};
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const character of normalized) {
    if (Object.prototype.hasOwnProperty.call(digits, character)) {
      digit = digits[character];
    } else if (Object.prototype.hasOwnProperty.call(smallUnits, character)) {
      section += (digit || 1) * smallUnits[character];
      digit = 0;
    } else if (character === "万" || character === "萬") {
      total += (section + digit || 1) * 10_000;
      section = 0;
      digit = 0;
    }
  }
  return total + section + digit;
};

const chinaDate = (year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date | null => {
  const value = new Date(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}+08:00`);
  return Number.isNaN(value.getTime()) ? null : value;
};

export const extractChinaSourcePublishedAt = (html: string, fallback: Date | null = null): Date | null => {
  const candidates: Date[] = [];
  const patterns = [
    /(?:name=["'](?:pubdate|publishdate|pubtime|datePublished)["'][^>]*content=["']|content=["'])(20\d{2})[-年](\d{1,2})[-月](\d{1,2})(?:日)?(?:[ T]\s*(\d{1,2})(?::|时)(\d{1,2})(?::|分)?(\d{1,2})?)?/gi,
    /(20\d{2})[-年](\d{1,2})[-月](\d{1,2})(?:日)?[ T]\s*(\d{1,2})(?::|时)(\d{1,2})(?::|分)?(\d{1,2})?/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
      const value = chinaDate(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0));
      if (value && value.getTime() >= Date.parse("2026-08-26T00:00:00+08:00")) candidates.push(value);
    }
  }
  if (!candidates.length) return fallback;
  const fallbackDay = fallback?.toLocaleDateString("en-CA", {timeZone: "Asia/Shanghai"});
  const sameDayCandidates = fallbackDay ? candidates.filter((value) => value.toLocaleDateString("en-CA", {timeZone: "Asia/Shanghai"}) === fallbackDay) : candidates;
  const eligible = sameDayCandidates.length ? sameDayCandidates : candidates;
  return new Date(Math.max(...eligible.map((value) => value.getTime())));
};

const metricClauseContext = (text: string, index: number, length: number): {clause: string; scope: string} => {
  const before = text.slice(0, index);
  const after = text.slice(index + length);
  const boundaries = /[。！？；，,.!?;]/g;
  const priorMatches = Array.from(before.matchAll(boundaries));
  const currentStart = priorMatches.length ? (priorMatches.at(-1)?.index || 0) + 1 : 0;
  const previousStart = priorMatches.length > 1 ? (priorMatches.at(-2)?.index || 0) + 1 : Math.max(0, currentStart - 120);
  const nextBoundary = after.search(boundaries);
  const currentEnd = index + length + (nextBoundary >= 0 ? nextBoundary : Math.min(120, after.length));
  const clause = text.slice(currentStart, currentEnd).trim();
  return {clause, scope: text.slice(previousStart, currentEnd).trim()};
};

export const extractChinaXizangFloodMetrics = (input: {
  html: string;
  url: string;
  agency: string;
  sourceRank: number;
  fallbackTitle: string;
  publishedAt?: Date | null;
  verifiedAt: Date;
}): NepalFloodMetricCandidate[] => {
  const title = titleFromHtml(input.html, input.fallbackTitle);
  const text = htmlToPlainText(`${title} ${input.html}`);
  if (!EVENT_SCOPE.test(text)) return [];
  const sourceHash = sha256(input.html);
  const source = {agency: input.agency, title, url: input.url, sourceRank: input.sourceRank};
  const officialAsOf = extractChinaSourcePublishedAt(input.html, input.publishedAt || null);
  const metrics = new Map<string, NepalFloodMetricCandidate>();
  for (const definition of METRIC_PATTERNS) {
    const metricId = `${definition.key}:${definition.measure}`;
    for (const pattern of definition.patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const rawNumber = match.slice(1).find((value): value is string => typeof value === "string" && value.length > 0);
        if (!rawNumber) continue;
        const value = parseChineseDisasterNumber(rawNumber) ?? parseNepaliNumber(rawNumber);
        if (value === null || value < 0 || value > 10_000_000) continue;
        const context = metricClauseContext(text, match.index, match[0].length);
        if (!OVERALL_SCOPE.test(`${title} ${context.scope}`) || PARTIAL_SCOPE.test(context.clause)) continue;
        if (!metrics.has(metricId)) {
          metrics.set(metricId, {
            key: definition.key,
            value,
            measure: definition.measure,
            asOf: officialAsOf,
            verifiedAt: input.verifiedAt,
            source,
            sourceHash,
            asOfBasis: "official_source",
          });
        }
        break;
      }
      if (metrics.has(metricId)) break;
    }
  }
  return Array.from(metrics.values());
};

const toDate = (value: any): Date | null => value instanceof Date ? value : value?.toDate?.() || null;
const deserializeMetric = (value: any): NepalFloodMetricCandidate | null => {
  if (!value || typeof value.value !== "number") return null;
  return {...value, asOf: value.asOfBasis === "official_source" ? toDate(value.asOf) : null, verifiedAt: toDate(value.verifiedAt) || new Date(0)};
};
const serializeMetric = (metric: NepalFloodMetricCandidate): Record<string, unknown> => ({
  ...metric,
  asOf: metric.asOf ? admin.firestore.Timestamp.fromDate(metric.asOf) : null,
  verifiedAt: admin.firestore.Timestamp.fromDate(metric.verifiedAt),
});
const metricTime = (metric: NepalFloodMetricCandidate): number => (metric.asOf || metric.verifiedAt).getTime();

const acquireLease = async (db: admin.firestore.Firestore, runId: string): Promise<boolean> => {
  const ref = db.collection("sync_locks").doc(CHINA_XIZANG_SOURCE_ID);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.expiresAt?.toMillis?.() > Date.now()) return false;
    transaction.set(ref, {ownerRunId: runId, expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + LOCK_MS), updatedAt: admin.firestore.FieldValue.serverTimestamp()}, {merge: true});
    return true;
  });
};

const releaseLease = async (db: admin.firestore.Firestore, runId: string): Promise<void> => {
  const ref = db.collection("sync_locks").doc(CHINA_XIZANG_SOURCE_ID);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.ownerRunId === runId) transaction.delete(ref);
  });
};

export const syncChinaXizangFloodStatistics = async ({db, bucket, now = new Date(), dryRun = false, forceRefresh = false}: SyncDependencies): Promise<ChinaXizangSyncResult> => {
  const runId = `china_xizang_flood_${now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
  const eventRef = db.collection("disaster_events").doc(NEPAL_FLOOD_EVENT_ID);
  const runRef = db.collection("sync_runs").doc(runId);
  const sourceRefs = SOURCES.map((source) => db.collection("data_sources").doc(source.id));
  const [eventSnapshot, ...sourceSnapshots] = await Promise.all([eventRef.get(), ...sourceRefs.map((ref) => ref.get())]);
  const currentMetrics = new Map<NepalFloodMetricKey, NepalFloodMetricCandidate>();
  const assistanceMetrics = new Map<"rescued" | "evacuated", NepalFloodMetricCandidate>();
  const existingMetricData = eventSnapshot.data()?.jurisdictions?.[CHINA_XIZANG_JURISDICTION]?.metrics || {};
  const existingAssistanceData = eventSnapshot.data()?.jurisdictions?.[CHINA_XIZANG_JURISDICTION]?.assistanceMetrics || {};
  (Object.keys(existingMetricData) as NepalFloodMetricKey[]).forEach((key) => {
    const metric = deserializeMetric(existingMetricData[key]);
    if (metric) currentMetrics.set(key, metric);
  });
  (["rescued", "evacuated"] as const).forEach((measure) => {
    const metric = deserializeMetric(existingAssistanceData[measure]);
    if (metric) assistanceMetrics.set(measure, metric);
  });

  const warnings: string[] = [];
  const fetched: DirectSourceResult[] = [];
  const corrections: Array<{key: NepalFloodMetricKey; measure: NepalFloodMetricCandidate["measure"]; previousValue: number; correctedValue: number; sourceUrl: string; asOf: Date | null}> = [];
  let rejectedSources = 0;
  let criticalSourceFailures = 0;
  for (let index = 0; index < SOURCES.length; index += 1) {
    const source = SOURCES[index];
    const sourceData = sourceSnapshots[index].data() || {};
    try {
      let response;
      try {
        response = await fetchBuffer(source.url, {kind: "source", maxBytes: MAX_SOURCE_BYTES, lastModified: forceRefresh ? null : sourceData.lastModified});
      } catch (firstError) {
        const message = firstError instanceof Error ? firstError.message : "SOURCE_FETCH_FAILED";
        if (/NOT_ALLOWED|PRIVATE_ADDRESS|TOO_LARGE|TOO_MANY_REDIRECTS/.test(message)) throw firstError;
        response = await fetchBuffer(source.url, {kind: "source", maxBytes: MAX_SOURCE_BYTES, lastModified: forceRefresh ? null : sourceData.lastModified});
      }
      if (response.status === 304) {
        fetched.push({source, status: 304, finalUrl: source.url, lastModified: sourceData.lastModified || null, contentType: "", sourceHash: null, title: null, body: Buffer.alloc(0), metrics: [], candidateIsNew: false});
        continue;
      }
      const sourceHash = sha256(response.body);
      const html = response.body.toString("utf8");
      const title = titleFromHtml(html, source.agency);
      const publishedAt = extractChinaSourcePublishedAt(html, new Date(source.publishedAt));
      const metrics = extractChinaXizangFloodMetrics({html, url: response.finalUrl, agency: source.agency, sourceRank: source.rank, fallbackTitle: title, publishedAt, verifiedAt: now});
      const candidateId = sha256(`${source.url}\u0000${sourceHash}`);
      const candidateSnapshot = await eventRef.collection("candidates").doc(candidateId).get();
      const candidateIsNew = !candidateSnapshot.exists;
      if (!metrics.length && candidateIsNew) rejectedSources += 1;
      metrics.forEach((candidate) => {
        if (candidate.key === "assisted" && (candidate.measure === "rescued" || candidate.measure === "evacuated")) {
          const previous = assistanceMetrics.get(candidate.measure) || null;
          const selected = chooseNepalFloodMetric(previous, candidate);
          if (previous && selected === candidate && candidate.value < previous.value) corrections.push({key: candidate.key, measure: candidate.measure, previousValue: previous.value, correctedValue: candidate.value, sourceUrl: candidate.source.url, asOf: candidate.asOf});
          assistanceMetrics.set(candidate.measure, selected);
        } else {
          const previous = currentMetrics.get(candidate.key) || null;
          const selected = chooseNepalFloodMetric(previous, candidate);
          if (previous && selected === candidate && candidate.value < previous.value) corrections.push({key: candidate.key, measure: candidate.measure, previousValue: previous.value, correctedValue: candidate.value, sourceUrl: candidate.source.url, asOf: candidate.asOf});
          currentMetrics.set(candidate.key, selected);
        }
      });
      fetched.push({source, status: response.status, finalUrl: response.finalUrl, lastModified: response.lastModified, contentType: response.contentType, sourceHash, title, body: response.body, metrics, candidateIsNew});
    } catch (error) {
      rejectedSources += 1;
      if (source.requiredForBootstrap) criticalSourceFailures += 1;
      warnings.push(`${source.id}:${error instanceof Error ? error.message : "SOURCE_FETCH_FAILED"}`);
    }
  }

  const metricValues = [...Array.from(currentMetrics.values()), ...Array.from(assistanceMetrics.values())];
  const lastOfficialUpdateAt = metricValues.length ? new Date(Math.max(...metricValues.map(metricTime))) : toDate(eventSnapshot.data()?.jurisdictions?.[CHINA_XIZANG_JURISDICTION]?.lastOfficialUpdateAt);
  const status = classifyNepalFloodLifecycle(lastOfficialUpdateAt, now);
  const changedSources = fetched.filter((item) => item.status !== 304 && item.candidateIsNew).length;
  const result: ChinaXizangSyncResult = {
    runId,
    status: dryRun ? "dry_run" : changedSources > 0 ? "success" : "unchanged",
    checkedSources: SOURCES.length,
    changedSources,
    acceptedMetrics: fetched.reduce((total, item) => total + (item.candidateIsNew ? item.metrics.length : 0), 0),
    rejectedSources,
    criticalSourceFailures,
    corrections: corrections.length,
    publishedMetrics: metricValues.map((metric) => ({key: metric.key, value: metric.value, measure: metric.measure, agency: metric.source.agency, url: metric.source.url})),
    lastOfficialUpdateAt: lastOfficialUpdateAt?.toISOString() || null,
    warnings,
  };
  if (dryRun) return result;
  if (!await acquireLease(db, runId)) return {...result, status: "locked"};
  try {
    await runRef.set({type: CHINA_XIZANG_SOURCE_ID, trigger: "scheduled_or_bootstrap", status: "running", startedAt: admin.firestore.Timestamp.fromDate(now), completedAt: null});
    const timestamp = now.toISOString().replace(/[:.]/g, "-");
    for (const item of fetched.filter(({status: sourceStatus, candidateIsNew}) => sourceStatus !== 304 && candidateIsNew)) {
      const path = `raw/disasters/${NEPAL_FLOOD_EVENT_ID}/sources/china-xizang/${timestamp}-${item.sourceHash?.slice(0, 12)}.html`;
      await bucket.file(path).save(item.body, {metadata: {contentType: item.contentType || "text/html", metadata: {sourceId: item.source.id, sourceHash: item.sourceHash || "", jurisdiction: CHINA_XIZANG_JURISDICTION, runId}}});
    }
    const batch = db.batch();
    fetched.forEach((item) => {
      const sourceIndex = SOURCES.indexOf(item.source);
      batch.set(sourceRefs[sourceIndex], {
        title: item.title || item.source.agency,
        agency: item.source.agency,
        sourceType: item.source.rank === 3 ? "government" : "state_official_media",
        jurisdiction: CHINA_XIZANG_JURISDICTION,
        url: item.source.url,
        enabled: true,
        lastHash: item.sourceHash || sourceSnapshots[sourceIndex].data()?.lastHash || null,
        lastModified: item.lastModified,
        publishedAt: admin.firestore.Timestamp.fromDate(new Date(item.source.publishedAt)),
        lastCheckedAt: admin.firestore.Timestamp.fromDate(now),
        lastSuccessfulRunId: runId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, {merge: true});
      if (item.status !== 304 && item.candidateIsNew && item.sourceHash) {
        const candidateId = sha256(`${item.source.url}\u0000${item.sourceHash}`);
        batch.set(eventRef.collection("candidates").doc(candidateId), {
          jurisdiction: CHINA_XIZANG_JURISDICTION,
          title: item.title,
          originalUrl: item.source.url,
          finalUrl: item.finalUrl,
          agency: item.source.agency,
          sourceHash: item.sourceHash,
          contentType: item.contentType,
          verifiedAt: admin.firestore.Timestamp.fromDate(now),
          status: item.metrics.length ? "accepted" : "rejected_no_supported_total",
          metricKeys: item.metrics.map((metric) => metric.key),
          runId,
        }, {merge: false});
      }
    });
    const jurisdictionData = {
      code: CHINA_XIZANG_JURISDICTION,
      labelKo: "중국 티베트 자치구 측 별도 집계",
      coverage: "china_xizang_authorities",
      provisional: true,
      status,
      metrics: Object.fromEntries(Array.from(currentMetrics.values()).map((metric) => [metric.key, serializeMetric(metric)])),
      assistanceMetrics: Object.fromEntries(Array.from(assistanceMetrics.entries()).map(([measure, metric]) => [measure, serializeMetric(metric)])),
      lastOfficialUpdateAt: lastOfficialUpdateAt ? admin.firestore.Timestamp.fromDate(lastOfficialUpdateAt) : null,
      lastCheckedAt: admin.firestore.Timestamp.fromDate(now),
      lastSuccessfulRunId: runId,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    batch.set(eventRef, {jurisdictions: {[CHINA_XIZANG_JURISDICTION]: jurisdictionData}}, {merge: true});
    if (changedSources > 0) {
      const snapshotId = `${now.getTime()}_${sha256(JSON.stringify(metricValues.map((metric) => [metric.key, metric.value, metric.sourceHash]))).slice(0, 12)}`;
      batch.set(eventRef.collection("jurisdiction_snapshots").doc(snapshotId), {...jurisdictionData, runId, createdAt: admin.firestore.Timestamp.fromDate(now)}, {merge: false});
    }
    batch.set(runRef, {status: result.status, completedAt: admin.firestore.FieldValue.serverTimestamp(), counts: result, warnings}, {merge: true});
    if (rejectedSources > 0 || warnings.length > 0) {
      batch.set(db.collection("data_quality_issues").doc(), {sourceId: CHINA_XIZANG_SOURCE_ID, eventId: NEPAL_FLOOD_EVENT_ID, jurisdiction: CHINA_XIZANG_JURISDICTION, runId, issueType: "china_xizang_candidate_rejections", severity: warnings.length ? "warning" : "info", status: "observed", rejectedSources, warningCount: warnings.length, createdAt: admin.firestore.FieldValue.serverTimestamp()});
    }
    corrections.forEach((correction) => {
      batch.set(db.collection("data_quality_issues").doc(), {sourceId: CHINA_XIZANG_SOURCE_ID, eventId: NEPAL_FLOOD_EVENT_ID, jurisdiction: CHINA_XIZANG_JURISDICTION, runId, issueType: "official_metric_downward_correction", severity: "info", status: "applied", ...correction, asOf: correction.asOf ? admin.firestore.Timestamp.fromDate(correction.asOf) : null, createdAt: admin.firestore.FieldValue.serverTimestamp()});
    });
    await batch.commit();
    return result;
  } finally {
    await releaseLease(db, runId);
  }
};
