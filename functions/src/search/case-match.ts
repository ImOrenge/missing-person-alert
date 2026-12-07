import {PUBLIC_REGIONS} from "../missingPersonSeo";
import {appearance, appearanceText} from "./appearance";
import {normalizeKoreanSearchText, toKoreanInitials} from "./normalize-korean";

type Fields = {name: string; region?: string; regionSlug?: string; appearance?: string; extra?: string};
const compact = (text: string) => normalizeKoreanSearchText(text).replace(/ /g, "");
const provinces = PUBLIC_REGIONS.map(p => {
  const short = p.aliases[p.aliases.length - 1];
  const city = /(?:특별|광역|특별자치)시$/.test(p.name) ? [short + "시"] : [];
  return {slug: p.slug, aliases: [...new Set([...p.aliases, ...city])].sort((a,b) => b.length - a.length)};
});

export function provinceSlug(value: string) {
  const label = compact(value);
  return provinces.find(p => p.slug === label || p.aliases.includes(label))?.slug;
}

// Only combine aliases with the supplied coarse district label. The original
// street address must never become a searchable term.
function regionForms(label: string, slug?: string) {
  const clean = normalizeKoreanSearchText(label).replace(/^대한민국\s*/, "");
  const province = provinces.find(p => p.slug === slug) ??
    provinces.find(p => p.aliases.some(alias => clean === alias || clean.startsWith(alias + " ")));
  if (!province) return [compact(clean)];
  const prefix = province.aliases.find(alias => clean.startsWith(alias));
  const district = prefix ? clean.slice(prefix.length).trim() : clean;
  const short = district.split(" ").map(part => part.replace(/[시군구]$/, "")).join("");
  return [...province.aliases, province.slug].flatMap(alias => [alias + compact(district), alias + short]);
}

export function regionMatches(query: string, regionLabel: string, slug?: string) {
  const needle = compact(query);
  return !needle || needle === "all" || regionForms(regionLabel, slug).some(label => label.includes(needle));
}

// Normalize long descriptions without the 100-character limit used on query strings.
const searchable = (text: string) => appearanceText(text).toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, "");
export function prepareCaseFields(fields: Fields, personalName = true) {
  const name = compact(fields.name);
  return {
    name, personalName,
    initials: toKoreanInitials(name),
    regions: regionForms(fields.region ?? "", fields.regionSlug),
    appearance: searchable(fields.appearance ?? ""),
    extra: searchable((personalName ? "" : fields.name + " ") + (fields.extra ?? "")),
  };
}

export function prepareCaseQuery(query: string) {
  const normalized = normalizeKoreanSearchText(query);
  // Consecutive single syllables are commonly a spaced name or initials.
  const parts = normalized.replace(/(?:^| )([가-힣ㄱ-ㅎ](?: [가-힣ㄱ-ㅎ]){1,})(?= |$)/g,
    (_, group: string) => " " + group.replace(/ /g, "")).trim().split(" ").filter(Boolean);
  return {
    parts: parts.map(raw => {
      const slug = provinceSlug(raw);
      return {raw, hint: searchable(raw), aliases: provinces.find(p => p.slug === slug)?.aliases ?? []};
    }),
    hints: appearance(normalized),
  };
}

export function scorePreparedCase(query: ReturnType<typeof prepareCaseQuery>, row: ReturnType<typeof prepareCaseFields>) {
  if (!query.parts.length) return 1;
  let score = 0;
  let previousName = false;
  for (let i = 0; i < query.parts.length; i++) {
    const {raw, hint, aliases} = query.parts[i];
    // Join adjacent pieces only if they really occur together in this name.
    let namePart = raw;
    while (i + 1 < query.parts.length) {
      const joined = namePart + query.parts[i + 1].raw;
      if (!row.name.includes(joined) && !row.initials.includes(joined)) break;
      namePart = joined;
      i++;
    }
    const inName = row.name.includes(namePart) || row.initials.includes(namePart);
    // Two adjacent fragments that failed to join must not match a different
    // person's non-contiguous or reversed name. Article titles allow free order.
    if (row.personalName && previousName && inName) return 0;
    previousName = inName;
    if (row.name === namePart) score += 1000;
    else if (row.initials === namePart) score += 800;
    else if (row.name.startsWith(namePart)) score += 500;
    else if (row.name.includes(namePart)) score += 400;
    else if (row.initials.includes(namePart)) score += 300;
    else if (row.regions.some(region => region.includes(raw))) score += 100;
    else if (hint && row.appearance.includes(hint)) score += 40;
    else if (hint && (row.extra.includes(hint) || (!row.personalName && aliases.some(alias => row.extra.includes(alias))))) score += 20;
    else return 0;
  }
  return score;
}

export function caseMatchScore(query: string, fields: Fields): number {
  return scorePreparedCase(prepareCaseQuery(query), prepareCaseFields(fields, false));
}
