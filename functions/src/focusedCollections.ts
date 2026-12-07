import type {Express} from "express";
import type {Firestore} from "firebase-admin/firestore";
import {
  buildMissingPersonCollectionHtml, getPublicRegion, getPublicRegionForAddress, getPublicSubRegionName,
  isSearchIndexableMissingPerson, paginateCollection, PublicMissingPerson, toPublicMissingPerson,
} from "./missingPersonSeo";
import {koreanDay} from "./display/policy";
import {missingDay, yearsSince} from "./caseDates";

export const focuses = ["long-term", "elderly"] as const;
type Kind = typeof focuses[number];
export type Focus = {kind: Kind; region: string; years: string; today: string};

export function parseFocus(kind: Kind, query: Record<string, unknown>, today: string): Focus | null {
  const {region = "all", years = "all"} = query;
  if (typeof region !== "string" || (region !== "all" && !getPublicRegion(region)) ||
      typeof years !== "string" || !["all", "1", "5", "10"].includes(years) ||
      (kind === "elderly" && years !== "all")) return null;
  return {kind, region, years, today};
}

export function elapsed(person: PublicMissingPerson, today: string) {
  const day = missingDay(person.missingDate);
  return day && day <= today ? yearsSince(day, today) : null;
}

export function matchesFocus(person: PublicMissingPerson, focus: Focus) {
  if (focus.region !== "all" && getPublicRegionForAddress(person.address)?.slug !== focus.region) return false;
  if (focus.kind === "elderly") return person.age !== null && Number.isInteger(person.age) && person.age >= 65 && person.age <= 125;
  const years = elapsed(person, focus.today);
  return years !== null && years >= 1 &&
    (focus.years === "all" || focus.years === (years >= 10 ? "10" : years >= 5 ? "5" : "1"));
}

export function focusPaths(persons: PublicMissingPerson[], today: string) {
  return focuses.filter(kind => persons.some(p => matchesFocus(p, {kind, region: "all", years: "all", today})))
    .map(kind => "/missing/" + kind);
}

// Keep only the province and district on these lists. Detail pages remain the
// single destination for the current public description.
function coarse(person: PublicMissingPerson): PublicMissingPerson {
  const region = getPublicRegionForAddress(person.address);
  const address = region ? [region.name, getPublicSubRegionName(person.address, region)].filter(Boolean).join(" ") : "";
  return {...person, address};
}

// Keep verified corrections scoped to this publication revision. Otherwise a
// removed card can shift the next page back onto a card already displayed.
const revisions = new WeakMap<PublicMissingPerson[], Map<string, PublicMissingPerson>>();
function currentRows(persons: PublicMissingPerson[]) {
  let rows = revisions.get(persons);
  if (!rows) {
    rows = new Map(persons.map(p => [p.id, p]));
    revisions.set(persons, rows);
  }
  return rows;
}

export async function publishedFocusPaths(db: Firestore, persons: PublicMissingPerson[], today: string) {
  const held = await heldIds(db);
  return focusPaths([...currentRows(persons).values()].filter(p => !held.has(p.id)), today);
}

async function heldIds(db: Firestore) {
  return new Set((await db.collection("displayHolds").select().get()).docs.map(doc => doc.id));
}

async function verifiedPage(db: Firestore, persons: PublicMissingPerson[], focus: Focus, page: unknown, size: number) {
  const held = await heldIds(db);
  const rows = currentRows(persons);
  const checked = new Set<string>();
  // Check the actual cards before rendering either HTML or JSON-LD. Refill
  // gaps after a closure, but never fall back to stale names on a failed read.
  for (let attempt = 0; attempt <= 3; attempt++) {
    const sorted = [...rows.values()].filter(p => !held.has(p.id) && matchesFocus(p, focus)).sort((a,b) =>
      (b.missingDate || "").localeCompare(a.missingDate || "") || a.id.localeCompare(b.id));
    const result = paginateCollection(sorted, page, size);
    if (!result) return null;
    const ids = result.persons.map(p => p.id).filter(id => !checked.has(id));
    if (!ids.length) return {...result, persons: result.persons.map(coarse)};
    if (attempt === 3) break;
    const docs = await db.getAll(...ids.flatMap(id => [db.doc("missingPersons/" + id), db.doc("displayHolds/" + id)]),
      {fieldMask: ["source", "status", "seoVisible", "visibility", "name", "currentAge", "age", "ageAtMissing",
        "location.address", "address", "missingDate", "type", "photo", "updatedAt"]});
    ids.forEach((id, i) => {
      checked.add(id);
      rows.delete(id);
      const data = docs[i * 2].data();
      if (!data || !isSearchIndexableMissingPerson(data)) return;
      if (docs[i * 2 + 1].exists) held.add(id);
      const person = toPublicMissingPerson(id, data);
      rows.set(id, person);
    });
  }
  throw new Error("Publication changed during list read");
}

export function focusOptions(focus: Focus) {
  const long = focus.kind === "long-term";
  const name = getPublicRegion(focus.region)?.name;
  const title = (name ? name + " " : "") + (long ? "장기 실종자 명단" : "고령 실종자 명단");
  const basis = long
    ? "실종일로부터 1년 이상 지난 공개 사건을 한국 날짜 기준으로 모았습니다."
    : "공개 자료의 나이가 65세 이상인 사건입니다. 현재 추정 나이가 포함되며 실종 당시 나이와 다를 수 있습니다.";
  return {
    focus, duration: (person: PublicMissingPerson) => elapsed(person, focus.today), title, canonicalPath: "/missing/" + focus.kind,
    eyebrow: long ? "실종 기간별 공개 수색" : "연령별 공개 수색",
    description: title + "에서 사진과 실종일, 지역을 확인하세요. " + basis,
    countDefinition: basis,
    supportingCopy: long
      ? "오래전 사진은 지금 모습과 다를 수 있습니다. 실종 당시 나이와 현재 추정 나이를 구분해 확인하고 목격 시간과 장소를 경찰에 알려 주세요."
      : "나이만으로 치매 여부를 판단할 수 없습니다. 실종일과 옷차림을 함께 확인하고, 위험한 상황이면 112에 신고해 주세요.",
    relatedLinks: [
      {href: "/missing", label: "전국 공개 명단"},
      {href: long ? "/missing/elderly" : "/missing/long-term", label: long ? "고령 실종자 명단" : "장기 실종자 명단"},
      {href: long ? "/guide/missing-adult" : "/guide/missing-elderly", label: long ? "성인 실종 신고" : "고령자 실종 대응"},
      {href: "/guide/missing-prevention", label: "실종 예방 방법"},
      {href: "/guide/fingerprint-registration", label: "지문 사전등록 안내"},
      {href: "/about/transparency", label: "공개와 종료 기준"},
    ],
  };
}

export function registerFocusedCollections(app: Express, db: Firestore,
  load: () => Promise<PublicMissingPerson[]>, size: number) {
  for (const kind of focuses) app.get("/missing/" + kind, async (req, res) => {
    res.set({"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, follow"});
    const focus = parseFocus(kind, req.query, koreanDay(Date.now()));
    if (!focus) return res.status(400).send("지역과 실종 기간을 확인해 주세요.");
    try {
      const page = await verifiedPage(db, await load(), focus, req.query.page, size);
      if (!page) return res.status(404).send('<a href="/missing/' + kind + '">첫 페이지로 돌아가기</a>');
      const html = buildMissingPersonCollectionHtml({...focusOptions(focus), ...page});
      if (page.totalCount && focus.region === "all" && focus.years === "all")
        res.set("X-Robots-Tag", "index, follow, max-image-preview:large");
      return res.type("html").send(html);
    } catch {
      return res.status(503).set("Retry-After", "300").send("공개 상태를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    }
  });
}
