import {missingDay} from "../caseDates";
import {photoPath, publicCase} from "../publicEligibility";
import {getPublicRegion, getPublicSubRegionName} from "../missingPersonSeo";
import {appearance} from "./appearance";
import {prepareCaseFields, provinceSlug} from "./case-match";

export const safeId = /^[A-Za-z0-9_-]{1,200}$/;
export const finderFields = [
  "source",
  "status",
  "seoVisible",
  "visibility",
  "name",
  "age",
  "currentAge",
  "gender",
  "photo",
  "missingDate",
  "sourceTrace.firstIngestedAt",
  "location.address",
  "address",
  "clothes",
  "description",
  "bodyType",
  "hairShape",
  "hairColor",
  "faceShape",
];
export const isOfficialCaseSearchable = publicCase;

const text = (input: unknown, limit = 2000) => (typeof input === "string" ? input.trim().slice(0, limit) : "");
export function projectFinder(id: string, data: Record<string, any> | undefined) {
  if (!safeId.test(id) || !data || !isOfficialCaseSearchable(data)) return null;
  const [prefix, ...district] = (text(data.location?.address) || text(data.address))
    .replace(/^대한민국\s*/, "").split(/\s+/);
  const province = getPublicRegion(provinceSlug(prefix) || "");
  const sub = province && getPublicSubRegionName([province.name, ...district].join(" "), province);
  const region = province
    ? province.name + (sub && /^[가-힣]{1,10}[시군구]( [가-힣]{1,10}구)?$/.test(sub) ? " " + sub : "")
    : "지역 미상";
  const suppliedAge = data.currentAge ?? data.age;
  const rawAge = /^\d{1,3}$/.test(text(suppliedAge)) ? Number(suppliedAge) : suppliedAge;
  const age =
    typeof rawAge === "number" && Number.isInteger(rawAge) && rawAge >= 0 && rawAge <= 125 ? rawAge : null;
  const ageGroup = age === null ? "" : age < 13 ? "child" : age < 20 ? "teen" : age < 65 ? "adult" : "senior";
  const gender = ["M", "F"].includes(data.gender) ? data.gender : "U";
  const missingDate = missingDay(data.missingDate);
  const name = text(data.name, 48) || "이름 미상";
  const description = [text(data.clothes), text(data.description)].join("\n");
  const hints = appearance(description);
  const photoUrl = photoPath(id, data);
  const item = {
    id,
    name,
    region,
    age,
    gender,
    missingDate,
    photoUrl,
    href: "/missing/" + id,
    features: hints.features,
  };
  // No full street address, coordinates, contact or raw narrative in responses or address matching.
  const search = prepareCaseFields({
    name, region, regionSlug: province?.slug,
    appearance: [description, ...hints.features, text(data.bodyType), text(data.hairShape), text(data.hairColor), text(data.faceShape)].join(" "),
  });
  const first = data.sourceTrace?.firstIngestedAt;
  const timestamp = first?.toMillis?.() ?? (first instanceof Date ? first.getTime() : 0);
  const firstIngested = Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0;
  return {item, ageGroup, slug: province?.slug, search, hints, firstIngested};
}
export type Row = NonNullable<ReturnType<typeof projectFinder>>;
