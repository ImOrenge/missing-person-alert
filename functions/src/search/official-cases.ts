import {validDay} from "../caseDates";
export {missingDay} from "../caseDates";
import type {Express} from "express";
import type {Firestore} from "firebase-admin/firestore";
import {getPublicRegion} from "../missingPersonSeo";
import {getPublicSnapshot} from "../publicSnapshot";
import {normalizeKoreanSearchText} from "./normalize-korean";
import {accessoryKeys, colorKeys} from "./appearance";
import {prepareCaseQuery, provinceSlug, scorePreparedCase} from "./case-match";
import {finderFields, projectFinder, safeId, type Row} from "./finder-projection";
export {isOfficialCaseSearchable, projectFinder, type Row} from "./finder-projection";

type Data = Record<string, any>;

export function parseFinder(body: Data) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const {
    id = "",
    q = "",
    region = "all",
    dateFrom = "",
    dateTo = "",
    sort = "relevance",
    gender = "",
    ageGroup = "",
    topColor = "",
    bottomColor = "",
    accessories = [],
    page = 1,
    size = 12,
  } = body;
  if (
    typeof id !== "string" ||
    (id && !safeId.test(id)) ||
    typeof q !== "string" ||
    q.length > 80 ||
    typeof region !== "string" ||
    (region && region !== "all" && !provinceSlug(region)) ||
    (dateFrom !== "" && !validDay(dateFrom)) ||
    (dateTo !== "" && !validDay(dateTo)) ||
    (dateFrom && dateTo && dateFrom > dateTo) ||
    !["date", "relevance"].includes(sort) ||
    !["", "M", "F"].includes(gender) ||
    !["", "child", "teen", "adult", "senior"].includes(ageGroup) ||
    (topColor !== "" && !colorKeys.includes(topColor)) ||
    (bottomColor !== "" && !colorKeys.includes(bottomColor)) ||
    !Array.isArray(accessories) ||
    accessories.length > accessoryKeys.length ||
    accessories.some((key) => !accessoryKeys.includes(key)) ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 24
  )
    return null;
  const normalized = normalizeKoreanSearchText(q);
  if (q.trim() && !normalized) return null;
  return {
    id,
    query: prepareCaseQuery(normalized),
    region: provinceSlug(region) || "all",
    dateFrom,
    dateTo,
    sort,
    gender,
    ageGroup,
    topColor,
    bottomColor,
    accessories,
    page,
    size,
  };
}
type Options = NonNullable<ReturnType<typeof parseFinder>>;

export function scoreFinderQuery(row: Row, input: string | ReturnType<typeof prepareCaseQuery>) {
  const query = typeof input === "string" ? prepareCaseQuery(input) : input;
  // Reject contradictory known garment colours, e.g. black trousers paired
  // with a white shirt when the search explicitly asks for a black shirt.
  for (const side of ["upper", "lower"] as const) {
    if (row.hints[side].size && [...query.hints[side]].some(color => !row.hints[side].has(color))) return 0;
  }
  return scorePreparedCase(query, row.search);
}

function finderScore(row: Row, o: Options) {
  return (
    (!o.dateFrom || (row.item.missingDate && row.item.missingDate >= o.dateFrom)) &&
    (!o.dateTo || (row.item.missingDate && row.item.missingDate <= o.dateTo)) &&
    (!o.id || o.id === row.item.id) &&
    (!o.region || o.region === "all" || o.region === row.slug) &&
    (!o.gender || o.gender === row.item.gender) &&
    (!o.ageGroup || o.ageGroup === row.ageGroup) &&
    (!o.topColor || row.hints.upper.has(o.topColor)) &&
    (!o.bottomColor || row.hints.lower.has(o.bottomColor)) &&
    o.accessories.every((key: any) => row.hints.accessories.includes(key)) &&
    scoreFinderQuery(row, o.query)
  ) || 0;
}

export function matchesFinder(row: Row, options: Options) {
  return finderScore(row, options) > 0;
}

export async function getFinderIndex(db: Firestore): Promise<Map<string, Row>> {
  return (await getPublicSnapshot(db)).finder;
}

export function registerOfficialCaseFinder(app: Express, db: Firestore, sensitive: RegExp) {
  async function read(ids: string[]) {
    if (!ids.length) return [];
    const docs = await db.getAll(...ids.map((id) => db.collection("missingPersons").doc(id)), {fieldMask: finderFields});
    return docs.map((doc) => projectFinder(doc.id, doc.data()));
  }
  // Only a province and optional public district are needed. No coordinates,
  // device identity or saved preferences are written by this endpoint.
  app.post("/api/home/region", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const {region, district = ""} = req.body || {};
    const province = typeof region === "string" && getPublicRegion(region);
    if (!province || typeof district !== "string" ||
        (district && !/^[가-힣]{1,10}[시군구]( [가-힣]{1,10}구)?$/.test(district))) {
      return res.status(400).json({success: false, error: "관심 지역을 확인해 주세요."});
    }
    const districtOf = (row: Row) => row.item.region.slice(province.name.length).trim();
    const belongs = (row: Row) => row.slug === province.slug && (!district || districtOf(row) === district);
    const latest = (a: Row, b: Row) =>
      b.firstIngested - a.firstIngested || (b.item.missingDate || "").localeCompare(a.item.missingDate || "") || a.item.id.localeCompare(b.item.id);
    try {
      const index = await getFinderIndex(db);
      // Repair withdrawn or moved candidates before returning the first three.
      // Bound reads even if many records change during one request.
      const checked = new Set<string>();
      for (let attempt = 0; attempt <= 3; attempt++) {
        const local = [...index.values()].filter(row => row.slug === province.slug);
        const matches = local.filter(belongs).sort(latest);
        const preview = matches.slice(0, 3);
        const pending = preview.map(row => row.item.id).filter(id => !checked.has(id));
        if (!pending.length) {
          const districts = [...new Set(local.map(districtOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
          return res.json({success: true, districts, items: preview.map(row => row.item), total: matches.length,
            order: preview[0]?.firstIngested ? "firstIngested" : "missingDate"});
        }
        if (attempt === 3) break;
        (await read(pending)).forEach((row, i) => {
          const id = pending[i];
          checked.add(id);
          if (row) index.set(id, row);
          else index.delete(id);
        });
      }
    } catch {
      // Never return cached personal fields when the live check fails.
    }
    return res.status(503).json({success: false, error: "관심 지역의 공개 정보를 확인할 수 없습니다."});
  });

  app.post("/api/search/official-cases", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const options = parseFinder(req.body);
    if (!options || sensitive.test((req.body.q || "").normalize("NFKC")))
      return res
        .status(400)
        .json({success: false, error: "검색 조건을 확인해 주세요. 연락처 등 개인정보는 검색할 수 없습니다."});
    const {id, page, size} = options;
    const offset = (page - 1) * size;
    const send = (rows: Row[], total: number) =>
      res.json({
        success: true,
        items: rows.map((row) => row.item),
        total,
        hasMore: offset + size < total,
        page,
        size,
      });
    try {
      if (id) {
        const [row] = await read([id]);
        if (!row || !matchesFinder(row, options)) return send([], 0);
        return send(page === 1 ? [row] : [], 1);
      }
      const rows = await getFinderIndex(db);
      // The cache selects candidates only. Recheck live visibility and all filters before release.
      // Refill once if a candidate changed, keeping reads bounded even during bulk closures.
      for (let attempt = 0; attempt < 2; attempt++) {
        const matches = [...rows.values()]
          .map(row => ({row, score: finderScore(row, options)}))
          .filter(({score}) => score > 0)
          .sort((a, b) =>
            (options.sort === "relevance" ? b.score - a.score : 0) ||
            (b.row.item.missingDate || "").localeCompare(a.row.item.missingDate || "") ||
            b.score - a.score || a.row.item.id.localeCompare(b.row.item.id))
          .map(({row}) => row);
        const ids = matches.slice(offset, offset + size).map((row) => row.item.id);
        const live = await read(ids);
        const valid: Row[] = [];
        live.forEach((row, i) => {
          if (row) rows.set(row.item.id, row);
          else rows.delete(ids[i]);
          if (row && matchesFinder(row, options)) valid.push(row);
        });
        if (attempt || valid.length === ids.length) return send(valid, matches.length - ids.length + valid.length);
      }
    } catch {
      return res
        .status(503)
        .json({success: false, error: "공식 사건을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요."});
    }
  });
}
