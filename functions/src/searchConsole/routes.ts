import type {Express, RequestHandler} from "express";
import type {Firestore} from "firebase-admin/firestore";
import {publicCase} from "../publicEligibility";
import {getPublicRegion} from "../missingPersonSeo";
import {configuredSite, createGoogleClient} from "./google";
import {dashboard, enqueue, errorCode, message} from "./service";
import type {InspectionResult, RangeDays} from "./contracts";

const base = "/api/admin/search-console";
const origin = "https://missingalert.kr";

export function inspectionTarget(input: unknown): {url: string; id?: string} | null {
  if (typeof input !== "string" || input.length > 350) return null;
  let path: string;
  try { path = decodeURIComponent(input); } catch { return null; }
  if (/^\/(?:missing(?:\/(?:recent|statistics|long-term|elderly|type\/[a-z-]+))?|guide(?:\/[a-z-]+)?|about\/(?:data|transparency)|participate|map|search|alerts|statistics|spotlight)?$/.test(path))
    return {url: origin + path};
  const regional = /^\/missing\/region\/([a-z]+)(?:\/([가-힣]{1,10}[시군구](?:[ -][가-힣]{1,10}구)?))?$/.exec(path);
  if (regional && getPublicRegion(regional[1])) return {url: origin + encodeURI(path.replace(" ", "-"))};
  const detail = /^\/missing\/([a-zA-Z0-9_-]{1,200})$/.exec(path);
  return detail && !["region", "type"].includes(detail[1]) ? {url: origin + path, id: detail[1]} : null;
}

// Shared across instances. Keep only the current minute and a count, never the inspected path.
async function reserveInspection(db: Firestore) {
  const ref = db.doc("serviceQuotas/searchConsoleInspection");
  return db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data();
    const minute = Math.floor(Date.now() / 60000);
    const count = old?.minute === minute ? old.count : 0;
    if (count >= 20) return false;
    tx.set(ref, {minute, count: count + 1});
    return true;
  });
}

export function registerSearchConsole(app: Express, db: Firestore, admin: RequestHandler[],
  config = configuredSite, client = createGoogleClient) {
  app.use(base, (_req, res, next) => {res.set("Cache-Control", "private, no-store"); next();}, ...admin);
  const summary: RequestHandler = async (req, res) => {
    const range = Number(req.query.range ?? 28) as RangeDays;
    if (![7, 28, 90].includes(range)) return res.status(400).json({error: "조회 기간을 확인해 주세요."});
    try {
      const site = config();
      if (req.method === "POST") {
        if (!site) return res.status(409).json({error: "먼저 Search Console 속성을 설정해 주세요."});
        await enqueue(db, site);
      }
      return res.status(req.method === "POST" ? 202 : 200).json(await dashboard(db, site, range));
    } catch (e) {
      if (e instanceof Error && e.message === "cooldown")
        return res.status(429).json({error: "마지막 요청 후 1분이 지나면 다시 실행할 수 있습니다."});
      return res.status(503).json({error: message(errorCode(e))});
    }
  };
  app.get(base, summary);
  app.post(base + "/sync", summary);
  app.post(base + "/inspect", async (req, res) => {
    const target = inspectionTarget(req.body?.path);
    if (!target) return res.status(400).json({error: "공개 페이지 경로만 입력해 주세요. 검색 조건은 제외해 주세요."});
    try {
      const site = config();
      if (!site) return res.status(409).json({error: "먼저 Search Console 속성을 설정해 주세요."});
      if (!await reserveInspection(db)) return res.status(429).json({error: message("quota")});
      const inspection = await client(site).inspect(target.url);
      const record = target.id ? await db.doc("missingPersons/" + target.id).get() : null;
      const result: InspectionResult = {...inspection, checkedAt: new Date().toISOString(),
        caseStatus: !record ? null : !record.exists ? "missing" : publicCase(record.data()) ? "active" : "withdrawn"};
      return res.json(result);
    } catch (e) {
      const code = errorCode(e);
      return res.status(code === "quota" ? 429 : 503).json({error: message(code)});
    }
  });
}
