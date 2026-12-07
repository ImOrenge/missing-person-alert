import type {Firestore} from "firebase-admin/firestore";
import {publicCase} from "./publicEligibility";
import type {PublicSearchItem} from "./search/contracts";
import {projectOfficialCaseSearchItem, projectPublicReportSearchItem} from "./search/project-public-record";

const validId = (value: unknown): value is string =>
  typeof value === "string" && !!value && value.length <= 200 && !value.includes("/") && ![".", ".."].includes(value);

export async function activeLinkedCases(db: Firestore, values: unknown[]) {
  const ids = [...new Set(values.filter(validId))];
  const active = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const rows = await db.getAll(...ids.slice(i, i + 100).map(id => db.collection("missingPersons").doc(id)),
      {fieldMask: ["source", "status", "seoVisible", "visibility"]});
    for (const row of rows) if (publicCase(row.data())) active.add(row.id);
  }
  return active;
}

export type SearchCandidate = PublicSearchItem | {kind: "case"; id: string};

// Both Algolia and the local index can contain outdated titles or photos.
// Use them for ranking only, then project the current public fields.
export async function liveSearchResults(db: Firestore, items: SearchCandidate[],
  projectCase: (id: string, data: Record<string, unknown> | undefined) => PublicSearchItem | null =
    (id, data) => data ? projectOfficialCaseSearchItem(id, data) : null): Promise<PublicSearchItem[]> {
  const candidates = items.filter(item => item.kind !== "news" && validId(item.id));
  if (!candidates.length) return items.filter((item): item is PublicSearchItem => item.kind === "news");
  const refs = candidates.map(item => db.collection(item.kind === "case" ? "missingPersons" : "publicReports").doc(item.id));
  const rows = await db.getAll(...refs);
  const active = await activeLinkedCases(db, rows.map(row => row.data()?.caseId));
  const live = new Map<string, PublicSearchItem>();
  rows.forEach((row, i) => {
    const data = row.data();
    const kind = candidates[i].kind;
    const item = kind === "case" ? projectCase(row.id, data)
      : data && (!data.caseId || active.has(data.caseId)) ? projectPublicReportSearchItem(row.id, data) : null;
    if (item) live.set(kind + "/" + row.id, item);
  });
  return items.flatMap(item => item.kind === "news" ? [item] : live.get(item.kind + "/" + item.id) || []);
}
