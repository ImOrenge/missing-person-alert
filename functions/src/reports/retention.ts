import {onSchedule} from "firebase-functions/v2/scheduler";
import * as admin from "firebase-admin";
import {Timestamp} from "firebase-admin/firestore";
import {FieldValue} from "firebase-admin/firestore";
import * as crypto from "crypto";
import {isSupplementDraft, pendingUpload, supplementalPath} from "./supplements";

async function deleteSupplementFiles(uid:string,draft:string,id:string){
  const bucket=admin.storage().bucket();
  const paths=['report-private/'+uid+'/drafts/'+draft+'/'+id,supplementalPath(uid,draft,id),'report-quarantine/'+uid+'/'+draft+'/'+id];
  await Promise.all(paths.map(path=>bucket.file(path).delete({ignoreNotFound:true})));
}

// Submission removes the pending marker in its transaction. Claim the marker again
// before touching storage so a stale sweep cannot delete a committed attachment.
export async function purgePendingSupplements(db: FirebaseFirestore.Firestore, now=Timestamp.now()) {
  const expired = await db.collection("pendingSupplementUploads").where("expiresAt","<=",now).limit(100).get();
  for (const row of expired.docs) {
    const {ownerUid,draftId,mediaId} = row.data();
    if (!ownerUid || !isSupplementDraft(draftId) || !/^[a-f0-9]{32}$/.test(mediaId) ||
        pendingUpload(db,ownerUid,draftId,mediaId).id!==row.id) continue;
    const media = db.collection("reportMediaDrafts").doc(draftId).collection("media").doc(mediaId);
    const claimed = await db.runTransaction(async tx=>{
      const [pending,file] = await tx.getAll(row.ref,media);
      if (!pending.exists || !(pending.get("expiresAt")?.toMillis()<=now.toMillis()) ||
          (file.exists && file.get("ownerUid")!==ownerUid)) return false;
      const binding=await tx.get(media.parent.parent!);
      const reportId=binding.get("reportId");
      if(reportId){
        const entry=await tx.get(db.collection("sightingReports").doc(reportId).collection("additionalInformation").doc(draftId));
        if(entry.get("mediaIds")?.includes(mediaId)) return false;
      }
      tx.update(row.ref,{deleting:true});
      return true;
    });
    if (!claimed) continue;
    await deleteSupplementFiles(ownerUid,draftId,mediaId);
    await db.batch().delete(media).delete(row.ref).commit();
  }
}

const deleteQueryBatch = async (query: FirebaseFirestore.Query, limit = 200): Promise<number> => {
  const snapshot = await query.limit(limit).get();
  if (snapshot.empty) return 0;
  const batch = admin.firestore().batch();
  snapshot.docs.forEach((document) => batch.delete(document.ref));
  await batch.commit();
  return snapshot.size;
};

export const purgeExpiredReports = async (
  db: FirebaseFirestore.Firestore,
  now = Timestamp.now(),
): Promise<{purged: number; deferred: number}> => {
  let purged = 0;
  let deferred = 0;
  const expiredReports = await db.collection("sightingReports").where("purgeAfter", "<=", now).limit(100).get();
  for (const report of expiredReports.docs) {
    const data = report.data();
    if (data.legalHold === true) {
      await report.ref.set({retentionReviewAt: Timestamp.fromMillis(now.toMillis() + 30 * 24 * 60 * 60_000)}, {merge: true});
      deferred += 1;
      continue;
    }
    const ownerUid = typeof data.ownerUid === "string" ? data.ownerUid : "";
    const mediaDraftId = typeof data.mediaDraftId === "string" ? data.mediaDraftId : "";
    const publicReportRef = db.collection("publicReports").doc(report.id);
    const publicReportSnapshot = await publicReportRef.get();
    if (ownerUid && mediaDraftId) {
      const bucket = admin.storage().bucket();
      await Promise.all([
        bucket.deleteFiles({prefix: `report-private/${ownerUid}/drafts/${mediaDraftId}/`, force: true}),
        bucket.deleteFiles({prefix: `report-private/${ownerUid}/normalized/${mediaDraftId}/`, force: true}),
      ]);
      await db.recursiveDelete(db.collection("reportMediaDrafts").doc(mediaDraftId));
    }
    if (publicReportSnapshot.exists) await admin.storage().bucket().deleteFiles({prefix: `report-public/${report.id}/`, force: true});
    await publicReportRef.delete();
    await report.ref.collection("private").doc("contact").delete().catch(() => undefined);
    // Delete each private attachment before its pointer. A failed purge can resume safely.
    for (;;) {
      const entries = await report.ref.collection("additionalInformation").limit(100).get();
      if (entries.empty) break;
      for (const entry of entries.docs) {
        const draft = entry.get("mediaDraftId");
        if (ownerUid && typeof draft === "string" && isSupplementDraft(draft) && draft === entry.id) {
          const draftRef=db.collection("reportMediaDrafts").doc(draft);
          for(const id of entry.get("mediaIds")||[]){
            if(!/^[a-f0-9]{32}$/.test(id))throw Error("INVALID_SUPPLEMENT_MEDIA");
            await deleteSupplementFiles(ownerUid,draft,id);
            await draftRef.collection("media").doc(id).delete();
          }
          await draftRef.delete();
        }
        await entry.ref.delete();
      }
    }
    const [forwarding, actions] = await Promise.all([
      report.ref.collection("agencyForwarding").limit(100).get(),
      report.ref.collection("moderationActions").limit(200).get(),
    ]);
    const auditBatch = db.batch();
    forwarding.docs.forEach((document) => auditBatch.delete(document.ref));
    actions.docs.forEach((document) => {
      const action = document.data();
      const sensitiveReference = typeof action.externalReceiptNumber === "string"
        ? action.externalReceiptNumber
        : typeof action.confirmationReference === "string" ? action.confirmationReference : "";
      if (sensitiveReference) auditBatch.update(document.ref, {
        sensitiveReferenceHash: crypto.createHash("sha256").update(sensitiveReference).digest("hex").slice(0, 24),
        externalReceiptNumber: FieldValue.delete(), confirmationReference: FieldValue.delete(), redactedAt: now,
      });
    });
    if (!forwarding.empty || actions.docs.some((document) => document.data().externalReceiptNumber || document.data().confirmationReference)) await auditBatch.commit();
    await report.ref.set({
      ownerUidHash: ownerUid ? crypto.createHash("sha256").update(ownerUid).digest("hex").slice(0, 24) : null,
      ownerUid: FieldValue.delete(), exactLocation: FieldValue.delete(), rawText: FieldValue.delete(),
      person: FieldValue.delete(), supplementCount: FieldValue.delete(),
      mediaIds: FieldValue.delete(), mediaDraftId: FieldValue.delete(), legacySubject: FieldValue.delete(),
      migrationReviewReasons: FieldValue.delete(), ownerRequest: FieldValue.delete(), consent: FieldValue.delete(), purgeAfter: FieldValue.delete(),
      sensitiveDataAvailable: false, privacyPurgedAt: now, updatedAt: now,
    }, {merge: true});
    purged += 1;
  }
  return {purged, deferred};
};

export const enforceReportRetention = onSchedule({
  region: "asia-northeast3",
  schedule: "every day 03:35",
  timeZone: "Asia/Seoul",
  timeoutSeconds: 540,
  memory: "512MiB",
}, async () => {
  const db = admin.firestore();
  const now = Timestamp.now();
  await purgeExpiredReports(db, now);
  await purgePendingSupplements(db, now);

  await deleteQueryBatch(db.collection("reportSubmissionKeys").where("expiresAt", "<=", now));
  await deleteQueryBatch(db.collection("reportRateLimits").where("expiresAt", "<=", now));
  const auditCutoff = Timestamp.fromMillis(now.toMillis() - 365 * 24 * 60 * 60_000);
  await deleteQueryBatch(db.collection("privacyAuditLogs").where("createdAt", "<=", auditCutoff));
});
