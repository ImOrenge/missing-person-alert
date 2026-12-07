import {FieldValue, type Firestore} from "firebase-admin/firestore";
import type {Express, RequestHandler} from "express";
import {publicCase} from "./publicEligibility";

export const auditPaths = (id: string) => ({
  detail: "/missing/" + id,
  share: "/share/" + id,
  photo: "/api/public/case-photo/" + id,
  legacyPhoto: "/api/safe182/photo/" + id,
});

export async function probeWithdrawal(origin: string, id: string, request = fetch) {
  return Promise.all(Object.entries(auditPaths(id)).map(async ([surface, path]) => {
    try {
      const response = await request(new URL(path, origin), {method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(8000)});
      const blocked = [404, 410].includes(response.status);
      const noindex = /noindex/i.test(response.headers.get("x-robots-tag") || "");
      return {surface, status: response.status, blocked, noindex};
    } catch {
      return {surface, status: null, blocked: false, noindex: false};
    }
  }));
}

export function registerWithdrawalAudit(app: Express, db: Firestore, admin: RequestHandler[]) {
  // This is an operator observation, never an automated claim about an external index.
  app.post("/api/admin/withdrawal-audit/search", admin, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const {caseId, status} = req.body || {};
    if (typeof caseId !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(caseId) ||
        !["unchecked", "visible", "requested", "absent"].includes(status)) return res.sendStatus(400);
    try {
      const ref = db.doc("missingPersons/" + caseId);
      const saved = await db.runTransaction(async tx => {
        const record = await tx.get(ref);
        if (!record.exists || publicCase(record.data())) return false;
        tx.set(ref.collection("operations").doc("searchRemoval"), {
          status, version: record.updateTime!, checkedAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
      return res.sendStatus(saved ? 204 : 409);
    } catch {
      return res.sendStatus(503);
    }
  });
  app.post("/api/admin/withdrawal-audit", admin, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const id = req.body?.caseId;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) return res.sendStatus(400);
    try {
      const [record, review, reports] = await Promise.all([
        db.doc("missingPersons/" + id).get(),
        db.doc("missingPersons/" + id + "/operations/searchRemoval").get(),
        db.collection("publicReports").where("caseId", "==", id).select("visibility").get(),
      ]);
      const visible = publicCase(record.data());
      // Only probe this installation. Never send emulator fixture IDs to production.
      const origin = process.env.FUNCTIONS_EMULATOR === "true" ? process.env.LOCAL_AUDIT_ORIGIN :
        process.env.PUBLIC_SITE_ORIGIN || "https://missingalert.kr";
      const checks = !visible && origin ? await probeWithdrawal(origin, id) : [];
      return res.json({
        state: visible ? "active" : record.exists ? "withdrawn" : "missing",
        publicReports: reports.docs.filter(doc => doc.get("visibility") === "public").length,
        pendingCleanup: reports.docs.filter(doc => doc.get("visibility") !== "public").length,
        search: !visible && review.exists && record.updateTime?.isEqual(review.get("version")) ?
          {status: review.get("status"), checkedAt: review.get("checkedAt").toDate().toISOString()} : null,
        checks,
      });
    } catch {
      return res.status(503).json({error: "AUDIT_UNAVAILABLE"});
    }
  });
}
