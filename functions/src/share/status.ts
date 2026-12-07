import type {Express} from "express";
import type {Firestore} from "firebase-admin/firestore";
import {candidate, flyerPhotosEnabled, koreanDay, officialPhoto, sourceDeadline} from "../display/policy";
import {getPublicRegionForAddress} from "../missingPersonSeo";
import {shareMessage} from "./shareCard";
import type {SharePageCase} from "./sharePage";

type Data = Record<string, any>;
type State = "active" | "closed" | "unknown";
type Status = {
  id: string;
  state: State;
  name?: string;
  flyerAllowed: boolean;
  flyerState: State;
  photoAllowed?: boolean;
  sharePhotoAllowed?: boolean;
};
export const validShareId = (id: unknown): id is string =>
  typeof id === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(id);

// Only an explicit withdrawal justifies a closure notice. Failed reads, incomplete
// source snapshots, missing fields and temporary service pauses are inconclusive.
export function publicationState(data?: Data): State {
  if (!data || data.source !== "api") return "unknown";
  if (
    ["found", "closed", "private", "resolved"].includes(data.status) ||
    data.seoVisible === false ||
    data.visibility?.public === false ||
    data.visibility?.searchable === false ||
    data.visibility?.shareable === false ||
    data.visibility?.display === false
  )
    return "closed";
  return data.status === "active" && data.seoVisible === true ? "active" : "unknown";
}

export function projectShare(
  id: string,
  data: Data | undefined,
  held: boolean,
  controls: Data,
  sync: Data | undefined,
  now: number,
): {status: Status; preview?: SharePageCase} {
  let state: State = held ? "closed" : publicationState(data);
  if (state === "active" && ((controls.paused ?? false) !== false || sourceDeadline(sync, now) <= now)) {
    state = "unknown";
  }
  if (!data || state !== "active") {
    return {status: {id, state, flyerAllowed: false, flyerState: state}};
  }
  const row = candidate(id, data);
  const eligible = !!row && row.date <= koreanDay(now) && data.visibility?.flyer !== false;
  const flyerState = !eligible ? "closed" : (controls.flyer ?? false) === false ? "active" : "unknown";
  const name = typeof data.name === "string" ? data.name.trim().slice(0, 48) || undefined : undefined;
  const region =
    typeof data.location?.address === "string" ? getPublicRegionForAddress(data.location.address) : undefined;
  const official = officialPhoto(id, data);
  const photo = controls.photosEnabled === true ? official : null;
  // Share history uses this permission to request removal of printed and downloaded flyers.
  const photoAllowed = eligible && flyerPhotosEnabled(controls) && !!official;
  return {
    status: {id, state, name, flyerAllowed: flyerState === "active", flyerState, photoAllowed, sharePhotoAllowed: !!photo},
    preview: {id, name, type: data.type, location: {address: region?.name || ""}, photo, sharePhotoAllowed: !!photo},
  };
}

export async function readShareStatus(db: Firestore, ids: string[]) {
  const [control, sync, ...records] = await db.getAll(
    db.doc("displayControls/global"),
    db.doc("syncMetadata/safe182MissingPersons"),
    ...ids.flatMap((id) => [db.doc("missingPersons/" + id), db.doc("displayHolds/" + id)]),
    {
      fieldMask: [
        "paused",
        "flyer",
        "photosEnabled",
        "flyerPhotosEnabled",
        "lastSnapshotComplete",
        "lastCheckedAt",
        "source",
        "status",
        "seoVisible",
        "visibility",
        "name",
        "type",
        "location.address",
        "photo",
        "missingDate",
      ],
    },
  );
  const now = Date.now();
  return ids.map((id, i) =>
    projectShare(id, records[2 * i].data(), records[2 * i + 1].exists, control.data() || {}, sync.data(), now),
  );
}

export function registerShareStatus(app: Express, db: Firestore) {
  app.post("/api/v2/shares/status", async (req, res) => {
    res.set({"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, noarchive"});
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length > 50 || !ids.every(validShareId)) {
      return res.status(400).json({error: "확인할 사건은 최대 50건까지 선택할 수 있습니다."});
    }
    try {
      const results = ids.length ? await readShareStatus(db, [...new Set<string>(ids)]) : [];
      return res.json({shareMessage, items: results.map((row) => row.status)});
    } catch {
      return res.status(503).json({error: "현재 공유 상태를 확인할 수 없습니다."});
    }
  });
}
