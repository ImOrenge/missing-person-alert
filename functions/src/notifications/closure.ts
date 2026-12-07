import {createHash} from "node:crypto";
import {FieldValue, type Firestore} from "firebase-admin/firestore";
import {publicationState} from "../share/status";

type Data = Record<string, any>;
export const isClosure = (type: unknown) => type === "case_closed" || type === "case_found";
export function closedTransition(before?: Data, after?: Data) {
  return publicationState(before) === "active" && (!after || publicationState(after) === "closed");
}
export function stillClosed(data: Data | undefined) {
  return !data || publicationState(data) === "closed";
}

// Snapshot recipients atomically with subscription removal. Concurrent trigger retries see
// no remaining recipients. Each new closure has a distinct source event, including reopenings.
export async function snapshotClosure(db: Firestore, caseId: string, sourceEvent: string, enabled: boolean) {
  const subject = db.collection("missingPersons").doc(caseId);
  const subscribers = db
    .collection("notificationSubscriptions")
    .where("caseIds", "array-contains", caseId)
    .limit(250);
  while (true) {
    const more = await db.runTransaction(async (tx) => {
      if (!stillClosed((await tx.get(subject)).data())) return false;
      const rows = await tx.get(subscribers);
      if (rows.empty) return false;
      const targetUserIds = rows.docs.filter((s) => s.get("pushEnabled") === true).map((s) => s.id);
      const key = createHash("sha256")
        .update(JSON.stringify([sourceEvent, caseId, targetUserIds]))
        .digest("hex");
      const event = db.collection("notificationEvents").doc("case-closed-" + key);
      const create = enabled && targetUserIds.length > 0 && !(await tx.get(event)).exists;
      for (const row of rows.docs) {
        tx.update(row.ref, {caseIds: FieldValue.arrayRemove(caseId), updatedAt: FieldValue.serverTimestamp()});
      }
      if (create)
        tx.create(event, {
          eventId: event.id,
          type: "case_closed",
          caseId,
          targetUserIds,
          status: "pending",
          createdAt: FieldValue.serverTimestamp(),
        });
      return rows.size === 250;
    });
    if (!more) return;
  }
}
