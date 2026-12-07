import * as crypto from "node:crypto";
import {FieldValue, Timestamp, type Firestore} from "firebase-admin/firestore";

export const canSupplement = (status: unknown) =>
  status === "submitted" || status === "triage" || status === "needs_information";

// A separate upload namespace keeps supplemental images out of public approval.
export const isSupplementDraft = (value: string) => /^supp_[a-f0-9]{32}$/.test(value);

export function pendingUpload(db: Firestore, uid: string, draft: string, media: string) {
  const key = crypto.createHash("sha256").update(JSON.stringify([uid,draft,media])).digest("hex");
  return db.collection("pendingSupplementUploads").doc(key);
}

export function parseSupplement(body: any) {
  if (
    !body ||
    typeof body.message !== "string" ||
    body.message.length > 1000 ||
    !Number.isSafeInteger(body.expectedVersion) ||
    body.expectedVersion < 0 ||
    Object.keys(body).some((k) => !["expectedVersion", "message", "clientRequestId", "mediaIds"].includes(k))
  )
    return null;
  const message = body.message
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    message.length < 10 ||
    /(?:^|\D)\d{6}-?[1-4]\d{6}(?:\D|$)/.test(message) ||
    (message.match(/https?:\/\/|www\./gi) || []).length > 2
  )
    return null;
  const mediaIds: string[] = body.mediaIds === undefined ? [] : body.mediaIds;
  if (
    !Array.isArray(mediaIds) ||
    mediaIds.length > 5 ||
    new Set(mediaIds).size !== mediaIds.length ||
    mediaIds.some((id) => typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id))
  )
    return null;
  // Older clients send only a version and message when answering a moderator.
  const requestId = body.clientRequestId;
  if (
    (requestId !== undefined || mediaIds.length) &&
    (typeof requestId !== "string" || !isSupplementDraft(requestId))
  )
    return null;
  return {
    message,
    mediaIds,
    expectedVersion: Number(body.expectedVersion),
    requestId: String(requestId || "version-" + body.expectedVersion),
  };
}

export async function appendSupplement(
  db: Firestore,
  reportId: string,
  ownerUid: string,
  input: NonNullable<ReturnType<typeof parseSupplement>>,
) {
  const {message, mediaIds, expectedVersion, requestId} = input;
  const ref = db.collection("sightingReports").doc(reportId);
  const entry = ref.collection("additionalInformation").doc(requestId);
  return db.runTransaction(async (tx) => {
    const report = (await tx.get(ref)).data();
    if (!report) throw Error("REPORT_NOT_FOUND");
    if (!ownerUid || report.ownerUid !== ownerUid) throw Error("REPORT_FORBIDDEN");
    const previous = (await tx.get(entry)).data();
    if (previous) {
      if (
        previous.message !== message ||
        previous.expectedVersion !== expectedVersion ||
        JSON.stringify(previous.mediaIds) !== JSON.stringify(mediaIds)
      )
        throw Error("REVIEW_CONFLICT");
      return {version: expectedVersion + 1, status: previous.resultStatus};
    }
    if (report.version !== expectedVersion) throw Error("REVIEW_CONFLICT");
    if (!canSupplement(report.status) || report.privacyPurgedAt || report.purgeAfter)
      throw Error("INVALID_STATUS_TRANSITION");
    const now = Timestamp.now();
    if (mediaIds.length) {
      const draft = db.collection("reportMediaDrafts").doc(requestId);
      const existing = await tx.get(draft);
      const legacy = await tx.get(
        db.collection("sightingReports").where("mediaDraftId", "==", requestId).limit(1),
      );
      if (existing.exists || !legacy.empty) throw Error("REVIEW_CONFLICT");
      const media = await tx.getAll(...mediaIds.map((id) => draft.collection("media").doc(id)));
      const pending = await tx.getAll(...mediaIds.map(id=>pendingUpload(db,ownerUid,requestId,id)));
      for (const upload of pending) {
        if (!upload.exists || upload.get("deleting") || !(upload.get("expiresAt")?.toMillis() > now.toMillis())) {
          throw Error("REPORT_MEDIA_NOT_READY");
        }
        tx.delete(upload.ref);
      }
      for (const snap of media) {
        const file = snap.data();
        if (
          !file ||
          file.ownerUid !== ownerUid ||
          file.draftId !== requestId ||
          file.scanStatus !== "normalized" ||
          file.exifStripped !== true ||
          file.normalizedPath !== supplementalPath(ownerUid, requestId, snap.id)
        )
          throw Error("REPORT_MEDIA_NOT_READY");
      }
      tx.create(draft, {ownerUid, reportId, privateSupplement: true, createdAt: now});
    }
    const requested = report.status === "needs_information";
    const status = requested ? "triage" : report.status;
    const hash = crypto.createHash("sha256").update(ownerUid).digest("hex").slice(0, 24);
    tx.update(ref, {
      status,
      version: expectedVersion + 1,
      updatedAt: now,
      supplementCount: FieldValue.increment(1),
      ...(requested ? {"ownerRequest.respondedAt": now, "ownerRequest.responsePendingReview": true} : {}),
    });
    tx.create(entry, {
      message,
      mediaIds,
      expectedVersion,
      resultStatus: status,
      requested,
      ownerUidHash: hash,
      createdAt: now,
      ...(mediaIds.length ? {mediaDraftId: requestId} : {}),
    });
    if (requested)
      tx.create(ref.collection("statusHistory").doc(), {
        from: report.status,
        to: status,
        actorType: "user",
        actorUidHash: hash,
        createdAt: now,
      });
    tx.create(ref.collection("moderationActions").doc(), {
      action: "additional_information_submitted",
      actorUidHash: hash,
      createdAt: now,
    });
    return {version: expectedVersion + 1, status};
  });
}

export const supplementalPath = (uid: string, draft: string, id: string) =>
  "report-private/" + uid + "/normalized/" + draft + "/" + id + ".webp";
