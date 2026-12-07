import {onDocumentWritten} from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import {closedTransition, snapshotClosure} from "../notifications/closure";
import {publicCase} from "../publicEligibility";
import {FieldValue, Timestamp} from "firebase-admin/firestore";
import {loadReportingFeatureFlags} from "../runtimeConfig";

const CLOSED_STATUSES = new Set(["found", "closed", "private", "resolved"]);

export const enforceClosedCasePolicy = onDocumentWritten(
  {
    region: "asia-northeast3",
    document: "missingPersons/{caseId}",
    retry: true,
    timeoutSeconds: 300,
  },
  async (event) => {
    const beforeStatus = event.data?.before.data()?.status;
    const afterStatus = event.data?.after.data()?.status;
    const caseId = event.params.caseId;
    const archive = CLOSED_STATUSES.has(afterStatus) && beforeStatus !== afterStatus;
    const ended = closedTransition(event.data?.before.data(), event.data?.after.data());
    const db = admin.firestore();
    const before = event.data?.before.data(), after = event.data?.after.data();
    // The poller changes the revision in its write batch. Also cover manual
    // restrictions, withdrawals and restorations without invalidating on views.
    if (before && (publicCase(before) !== publicCase(after) ||
      before.visibility?.photo !== after?.visibility?.photo || before.photo !== after?.photo)) {
      await db.doc("syncMetadata/safe182MissingPersons").set({publicationChangedAt: FieldValue.serverTimestamp()}, {merge: true});
    }
    if (!archive && !ended && !(before && !after)) return;
    // A notification outage must not prevent removal of previously public reports.
    await Promise.all([
      ended
        ? loadReportingFeatureFlags(db).then((flags) =>
            snapshotClosure(db, caseId, event.id, flags.reports_notifications_enabled),
          )
        : undefined,
      archive || (before && !after) ? archiveReports(db, caseId) : undefined,
    ]);
  },
);

async function archiveReports(db: FirebaseFirestore.Firestore, caseId: string) {
  const subject = db.collection("missingPersons").doc(caseId);
  const closed = (snapshot: FirebaseFirestore.DocumentSnapshot) =>
    !snapshot.exists || CLOSED_STATUSES.has(snapshot.get("status"));
  // Retain a private tombstone until object removal succeeds. A retry can then
  // find the same job even after a partial Storage outage.
  while (true) {
    const refs = await db.runTransaction(async tx => {
      if (!closed(await tx.get(subject))) return [];
      const rows = await tx.get(db.collection("publicReports").where("caseId", "==", caseId).limit(20));
      for (const row of rows.docs) tx.set(row.ref, {caseId, visibility: "private", closureCleanup: true});
      return rows.docs.map(row => row.ref);
    });
    if (!refs.length) break;
    const bucket = admin.storage().bucket();
    await Promise.all(refs.map(async ref => {
      await bucket.deleteFiles({prefix: `report-public/${ref.id}/`, force: true});
      await db.runTransaction(async tx => {
        const row = await tx.get(ref);
        if (row.get("closureCleanup") === true && row.get("visibility") === "private") tx.delete(ref);
      });
    }));
  }
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    const previous = cursor;
    cursor = await db.runTransaction(async tx => {
      if (!closed(await tx.get(subject))) return undefined;
      let query = db.collection("sightingReports").where("caseId", "==", caseId).orderBy("__name__").limit(100);
      if (previous) query = query.startAfter(previous);
      const rows = await tx.get(query);
      for (const row of rows.docs) {
        const deadline = Timestamp.fromMillis(Date.now() + 90 * 86400000);
        tx.update(row.ref, {
          visibility: "private", updatedAt: Timestamp.now(),
          retentionReviewAt: row.get("retentionReviewAt") ?? deadline,
          purgeAfter: row.get("purgeAfter") ?? deadline,
        });
      }
      return rows.size === 100 ? rows.docs[99] : undefined;
    });
    if (!cursor) break;
  }
}
