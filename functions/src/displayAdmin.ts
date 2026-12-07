import type {Express, RequestHandler, Request} from "express";
import type {auth, firestore} from "firebase-admin";
import {FieldValue} from "firebase-admin/firestore";
import {flyerPhotosEnabled} from "./display/policy";

const flags = ["paused", "spotlight", "board", "widget", "flyer", "photosEnabled", "flyerPhotosEnabled"] as const;
type Flag = (typeof flags)[number];
type Change = {target: Flag | "hold"; value: boolean; reason: string; id: string};
type Actor = Request & {user?: auth.DecodedIdToken};

export function canEnableFlyerPhotos(claims?: Record<string, unknown>) {
  return claims?.systemAdmin === true ||
    (claims?.privacyOfficer === true && claims?.flyerPhotoPublisher === true);
}

function canEnablePhotos(claims?: Record<string, unknown>) {
  return claims?.systemAdmin === true ||
    (claims?.privacyOfficer === true && claims?.displayPhotoPublisher === true);
}

function flyerPhotos(settings: firestore.DocumentSnapshot) {
  const inherited = settings.get("flyerPhotosEnabled") === undefined;
  return {inherited, value: flyerPhotosEnabled(settings.data() ?? {})};
}

export function parseDisplayChange(body: any): Change | null {
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!reason || reason.length > 200 || typeof body.value !== "boolean") return null;
  const {target, value} = body;
  if (target === "hold") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id || id.length > 200 || /[\/\\\s?#]/.test(id) || /^\.{1,2}$|^__.*__$/.test(id)) return null;
    return {target, value, reason, id};
  }
  return flags.includes(target) ? {target, value, reason, id: "global"} : null;
}

export function registerDisplayAdmin(app: Express, db: firestore.Firestore, authenticate: RequestHandler) {
  const path = "/api/v2/admin/display";
  const global = db.doc("displayControls/global");
  const holds = db.collection("displayHolds");
  app.use(
    path,
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    authenticate,
    (req: Actor, res, next) => {
      if (req.user?.systemAdmin !== true && req.user?.privacyOfficer !== true) {
        res.status(403).json({error: "시스템 관리자 또는 개인정보 담당자 권한이 필요합니다."});
        return;
      }
      next();
    },
  );
  app.get(path, async (req: Actor, res) => {
    try {
      const [settings, held] = await Promise.all([global.get(), holds.get()]);
      const controls = Object.fromEntries(flags.map((key) => [key, settings.get(key) === true]));
      const flyer = flyerPhotos(settings);
      controls.flyerPhotosEnabled = flyer.value;
      res.json({
        controls,
        flyerPhotosInherited: flyer.inherited,
        canEnablePhotos: canEnablePhotos(req.user),
        canEnableFlyerPhotos: canEnableFlyerPhotos(req.user),
        holds: held.docs.map((doc) => ({id: doc.id, reason: doc.get("reason")})),
      });
    } catch {
      res.status(503).json({error: "게시 설정을 읽지 못했습니다."});
    }
  });
  app.post(path, async (req: Actor, res) => {
    const change = parseDisplayChange(req.body);
    if (!change) return res.status(400).json({error: "대상과 변경 사유를 확인하세요."});
    const {target, value, id, reason} = change;
    const actorUid = req.user!.uid;
    const actorRole = req.user!.systemAdmin === true ? "systemAdmin" : "privacyOfficer";
    if (target === "photosEnabled" && value && !canEnablePhotos(req.user)) {
      return res.status(403).json({error: "공통 사진 게시 권한이 필요합니다."});
    }
    if (target === "flyerPhotosEnabled" && value && !canEnableFlyerPhotos(req.user)) {
      return res.status(403).json({error: "전단지 사진 게시 권한이 필요합니다."});
    }
    try {
      const result = await db.runTransaction(async (tx) => {
        const ref = target === "hold" ? holds.doc(id) : global;
        const current = await tx.get(ref);
        if (target === "photosEnabled" && value && flyerPhotos(current).inherited && !canEnableFlyerPhotos(req.user)) {
          return "inherited";
        }
        const before = target === "flyerPhotosEnabled" ? flyerPhotos(current) :
          {value: target === "hold" ? current.exists : current.get(target) === true};
        if (target === "hold" && value && !(await tx.get(db.collection("missingPersons").doc(id))).exists)
          return false;
        const updatedAt = FieldValue.serverTimestamp();
        if (target === "hold") {
          if (value) tx.set(ref, {reason, actorUid, updatedAt});
          else tx.delete(ref);
          tx.set(global, {holdRevision: FieldValue.increment(1)}, {merge: true});
        } else tx.set(ref, {[target]: value, updatedAt}, {merge: true});
        tx.create(db.collection("admin_audit_logs").doc(), {
          actorUid,
          actorRole,
          action: "display." + target,
          target: ref.path,
          before,
          after: target === "flyerPhotosEnabled" ? {value, inherited: false} : {value},
          reason,
          createdAt: updatedAt,
        });
        return true;
      });
      if (result === "inherited") {
        return res.status(403).json({error: "전단지 사진을 별도로 설정한 뒤 공통 사진 게시를 허용해 주세요."});
      }
      if (!result) return res.status(404).json({error: "해당 사건을 찾을 수 없습니다."});
      return res.json({success: true});
    } catch {
      return res.status(503).json({error: "변경 결과를 확인할 수 없습니다. 새로고침해 주세요."});
    }
  });
}
