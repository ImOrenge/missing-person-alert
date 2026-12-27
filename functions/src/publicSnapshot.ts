import type {Firestore, QueryDocumentSnapshot} from "firebase-admin/firestore";
import {toPublicMissingPerson, type PublicMissingPerson} from "./missingPersonSeo";
import {projectPublicMissingPerson, publicScalarFields} from "./publicMissingPersons";
import {revisionCache} from "./revisionCache";
import {finderFields, projectFinder, type Row} from "./search/finder-projection";
import {publicSyncHealth, SYNC_PATH} from "./syncHealth";

const fields = [...new Set([
  ...publicScalarFields, ...finderFields, "location.lat", "location.lng", "sourceLastSeenAt",
  "sourceTrace.agency", "sourceTrace.sourceId", "sourceTrace.officialUrl", "sourceTrace.sourcePublishedAt",
  "sourceTrace.sourceUpdatedAt", "sourceTrace.lastCheckedAt",
])];

// One paged scan for the public pages, map and search. Only projections leave this loader.
async function loadPublication(db: Firestore) {
  const persons: PublicMissingPerson[] = [];
  const api: Record<string, unknown>[] = [];
  const finder = new Map<string, Row>();
  const query = db.collection("missingPersons").where("seoVisible", "==", true)
    .select(...fields).orderBy("__name__").limit(400);
  let last: QueryDocumentSnapshot | undefined;
  while (true) {
    const page = await (last ? query.startAfter(last) : query).get();
    for (const doc of page.docs) {
      const data = doc.data();
      const person = projectPublicMissingPerson(doc.id, data);
      if (!person) continue;
      api.push(person);
      persons.push(toPublicMissingPerson(doc.id, data));
      const row = projectFinder(doc.id, data);
      if (row) finder.set(doc.id, row);
    }
    if (page.size < 400) break;
    last = page.docs[page.size - 1];
  }
  persons.sort((a, b) => (b.missingDate || "").localeCompare(a.missingDate || ""));
  const updated = (person: Record<string, any>) => person.updatedAt?.toMillis?.() || 0;
  api.sort((a, b) => updated(b) - updated(a));
  return {persons, api, finder};
}

function createReader(db: Firestore) {
  const cached = revisionCache(() => loadPublication(db));
  return async () => {
    let state: FirebaseFirestore.DocumentData | undefined;
    const {value, hit} = await cached(async () => {
      state = (await db.doc(SYNC_PATH).get()).data();
      return [state?.lastChangedAt, state?.publicationChangedAt].map(t => t?.toMillis?.() ?? 0).join("/");
    });
    const health = publicSyncHealth(state);
    const checkedAt = health.completeAt ? new Date(health.completeAt) : null;
    return {...value, hit, checkedAt, health};
  };
}

const readers = new WeakMap<Firestore, ReturnType<typeof createReader>>();
export function getPublicSnapshot(db: Firestore) {
  let read = readers.get(db);
  if (!read) {
    read = createReader(db);
    readers.set(db, read);
  }
  return read();
}
