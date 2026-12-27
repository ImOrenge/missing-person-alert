import type {CollectionReference, DocumentReference, QueryDocumentSnapshot, Transaction} from "firebase-admin/firestore";

type Previous = {source?: string; status?: string; foundReason?: string; contentFingerprint?: string};

export function officialUpdateKind(previous: Previous | undefined, fingerprint: string, complete: boolean) {
  if (complete && previous?.source === "api" && previous.status === "found" &&
      previous.foundReason === "official_source_removed") return "restore";
  return !previous || previous.contentFingerprint !== fingerprint ? "update" : "unchanged";
}

// A complete import needs the visible set for delisting anyway. Use that scan to
// skip unchanged records, but never infer that an unlisted ID is a new case.
export async function planOfficialSync<T extends {id: string; contentFingerprint: string}>(
  collection: CollectionReference, items: T[], complete: boolean,
) {
  const noLongerPublished: QueryDocumentSnapshot[] = [];
  if (!complete) return {pending: items, noLongerPublished};

  const pending = new Map(items.map(item => [item.id, item]));
  const visible = await collection.where("seoVisible", "==", true)
    .select("source", "status", "foundReason", "contentFingerprint").get();
  for (const doc of visible.docs) {
    const item = pending.get(doc.id);
    const previous = doc.data();
    if (!item) {
      if (previous.source === "api") noLongerPublished.push(doc);
    } else if (officialUpdateKind(previous, item.contentFingerprint, true) === "unchanged") {
      pending.delete(doc.id);
    }
  }
  return {pending: Array.from(pending.values()), noLongerPublished};
}

// Read restrictions in the same transaction that will merge the source update.
// Hidden cases, especially, must retain their visibility and original timestamp.
export function readPendingOfficialCases(tx: Transaction, refs: DocumentReference[]) {
  return tx.getAll(...refs, {fieldMask: [
    "source", "status", "foundReason", "contentFingerprint", "seoVisible", "visibility", "sourceTrace.firstIngestedAt",
  ]});
}

// Never construct a public document key from the person's name or age.
// Missing, malformed or duplicate keys make the source insufficient for delisting.
export function uniqueOfficialRows(rows: any[]) {
  const valid = new Map<string, any>();
  for (const row of rows) {
    const raw = row?.msspsnIdntfccd;
    if (typeof raw !== "string" && !(Number.isSafeInteger(raw) && raw > 0)) continue;
    const id = String(raw).trim();
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id) || id === "0" || /^__.*__$/.test(id)) continue;
    if (!valid.has(id)) valid.set(id, {...row, msspsnIdntfccd: id});
  }
  return {rows: Array.from(valid.values()), complete: rows.length > 0 && valid.size === rows.length};
}
