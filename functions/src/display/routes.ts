import type {Express, Request, Response} from "express";
import {randomBytes} from "node:crypto";
import type {Firestore, QueryDocumentSnapshot} from "firebase-admin/firestore";
import axios from "axios";
import sharp from "sharp";
import {
  base,
  candidate,
  Candidate,
  channel,
  Channel,
  eligible,
  flyerPhotosEnabled,
  koreanDay,
  leaseMs,
  officialPhoto,
  Options,
  order,
  parseOptions,
  project,
  sourceDeadline,
  validId,
  yearsSince,
} from "./policy";
import {detailHtml} from "./detail";

const unavailable = "현재 공개되지 않는 정보입니다.";
const retry = "최신 공개 상태를 확인할 수 없습니다.";
const metadataFields = ["source", "status", "seoVisible", "visibility", "missingDate", "location.address", "photo"];

async function fetchOfficialPhoto(url: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await axios.get(url, {
        responseType: "arraybuffer",
        timeout: 6000,
        signal: AbortSignal.timeout(6500),
        maxRedirects: 0,
        maxContentLength: 6 * 1024 * 1024,
      });
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      const code = axios.isAxiosError(error) ? error.code : undefined;
      // Never log the upstream URL, case identifier or response body.
      console.warn("Display photo fetch failed", {attempt, status, code});
      const transient = status ? [502, 503, 504].includes(status) :
        ["ECONNABORTED", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "ERR_CANCELED"].includes(code ?? "");
      if (attempt >= 2 || !transient) throw error;
    }
  }
}

// Only ordering metadata is cached. Every release rereads the selected records,
// their holds, the channel switch and the complete-source timestamp together.
async function loadIndex(db: Firestore) {
  const rows = new Map<string, Candidate>();
  const holds = await db.collection("displayHolds").select().get();
  const excluded = new Set(holds.docs.map((doc) => doc.id));
  const query = db
    .collection("missingPersons")
    .where("seoVisible", "==", true)
    .select(...metadataFields)
    .orderBy("__name__")
    .limit(400);
  let last: QueryDocumentSnapshot | undefined;
  while (true) {
    const page = await (last ? query.startAfter(last) : query).get();
    for (const doc of page.docs) {
      const row = candidate(doc.id, doc.data());
      if (row && !excluded.has(doc.id)) rows.set(doc.id, row);
    }
    if (page.size < 400) break;
    last = page.docs[page.size - 1];
  }
  return rows;
}

function indexReader(db: Firestore) {
  let cache: {until: number; revision: string; rows: ReturnType<typeof loadIndex>} | undefined;
  return (revision: string) => {
    if (!cache || cache.revision !== revision || cache.until <= Date.now()) {
      const rows = loadIndex(db);
      cache = {until: Date.now() + 3_600_000, revision, rows};
      rows.catch(() => {
        if (cache?.rows === rows) cache = undefined;
      });
    }
    return cache.rows;
  };
}

async function readLive(db: Firestore, ch: Channel, ids: string[]) {
  const now = Date.now(),
    today = koreanDay(now);
  const [control, sync, ...records] = await db.getAll(
    db.doc("displayControls/global"),
    db.doc("syncMetadata/safe182MissingPersons"),
    ...ids.flatMap((id) => [db.doc("missingPersons/" + id), db.doc("displayHolds/" + id)]),
    {
      fieldMask: [
        ...metadataFields,
        "name",
        "ageAtMissing",
        "paused",
        ch,
        "photosEnabled",
        "flyerPhotosEnabled",
        "lastCheckedAt",
        "lastSnapshotComplete",
        "holdRevision",
        "snapshotFingerprint",
      ],
    }
  );
  const settings = control.data() || {};
  const photos = ch === "flyer" ? flyerPhotosEnabled(settings) : settings.photosEnabled === true;
  const paused = (settings.paused ?? false) !== false || (settings[ch] ?? false) !== false;
  const state = paused ? "paused" : ch === "board" && !photos ? "photos-disabled" : "ready";
  const deadline = state === "ready" ? sourceDeadline(sync.data(), Date.now()) : now + leaseMs;
  const expires = Math.min(now + leaseMs, deadline);
  if (expires <= Date.now()) throw new Error("Display snapshot expired");
  const allowed = ids.flatMap((id, i) => {
    if (state !== "ready" || records[i * 2 + 1].exists) return [];
    const data = records[i * 2].data();
    const row = candidate(id, data);
    if (!row || !data || row.date > today || (ch === "flyer" && data.visibility?.flyer === false)) return [];
    return [{row, data}];
  });
  return {
    revision: JSON.stringify([settings.holdRevision, sync.data()?.snapshotFingerprint]),
    today,
    photos,
    allowed,
    state,
    checkedAt: new Date(now).toISOString(),
    expiresAt: new Date(expires).toISOString(),
  };
}

export function registerDisplayRoutes(app: Express, db: Firestore) {
  const index = indexReader(db);
  app.use(base, (_req, res, next) => {
    const nonce = randomBytes(18).toString("base64");
    res.locals.displayNonce = nonce;
    res.set({
      "Cache-Control": "private, no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; img-src 'self'; connect-src 'self'; script-src 'nonce-" +
        nonce +
        "'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    next();
  });

  app.get(base + "/feed", async (req, res) => {
    const options = parseOptions(req.query);
    if (!options) return res.status(400).json({error: "표시 조건을 확인해 주세요."});
    try {
      return await feed(options, res);
    } catch {
      return res.status(503).json({error: retry});
    }
  });

  async function feed(options: Options, res: Response) {
    const ch = options.channel;
    const first = await readLive(db, ch, []);
    const empty = ({state, checkedAt, expiresAt}: typeof first) =>
      res.json({state, checkedAt, expiresAt, total: 0, items: []});
    if (first.state !== "ready") return empty(first);
    const candidates = await index(first.revision);
    const start = (options.page - 1) * options.size;
    // Drop newly held rows from this instance's ordering. Refill the page once
    // to avoid blank slide slots without unbounded reads during a mass withdrawal.
    let today = first.today;
    for (let attempt = 0; attempt < 2; attempt++) {
      const rows = order([...candidates.values()], options, today, first.photos);
      const selected = rows.slice(start, start + options.size);
      const current = await readLive(
        db,
        ch,
        selected.map((r) => r.id)
      );
      if (current.state !== "ready") return empty(current);
      const live = new Map(current.allowed.map((entry) => [entry.row.id, entry.row]));
      let changed = today !== current.today;
      today = current.today;
      for (const prior of selected) {
        const next = live.get(prior.id);
        if (!next) {
          candidates.delete(prior.id);
          changed = true;
        } else if (next.date !== prior.date || next.slug !== prior.slug || next.photo !== prior.photo) {
          candidates.set(next.id, next);
          changed = true;
        }
      }
      if (changed && attempt === 0) continue;
      const items = current.allowed
        .filter(({row}) => eligible(row, options, today, current.photos))
        .map(({row, data}) => project(row, data, ch, today, current.photos));
      const {state, checkedAt, expiresAt} = current;
      return res.json({state, checkedAt, expiresAt, items, total: rows.length - selected.length + items.length});
    }
  }

  async function detail(req: Request, res: Response, mode: "html" | "data" | "photo") {
    const id = req.params.id,
      ch = req.query.channel;
    const gone = () => res.status(410).type("text").send(unavailable);
    if (!validId(id) || !channel(ch)) return gone();
    try {
      const current = await readLive(db, ch, [id]);
      const entry = current.allowed[0];
      if (
        !entry ||
        (ch === "board" && !entry.row.photo) ||
        (ch === "spotlight" && yearsSince(entry.row.date, current.today) < 1)
      )
        return gone();
      if (mode === "html") return res.type("html").send(detailHtml(res.locals.displayNonce));
      if (mode === "data") {
        const item = project(entry.row, entry.data, ch, current.today, current.photos);
        return res.json({item, checkedAt: current.checkedAt, expiresAt: current.expiresAt});
      }
      const url = officialPhoto(id, entry.data);
      if (!url || !current.photos) return gone();
      const response = await fetchOfficialPhoto(url);
      const image = sharp(response.data, {limitInputPixels: 20_000_000});
      if (!["jpeg", "png", "webp"].includes((await image.metadata()).format || "")) return gone();
      const jpeg = await image.rotate().resize(960, 960, {fit: "inside", withoutEnlargement: true}).jpeg().toBuffer();
      const latest = await readLive(db, ch, [id]);
      if (
        !latest.photos ||
        !latest.allowed[0] ||
        officialPhoto(id, latest.allowed[0].data) !== url ||
        (ch === "spotlight" && yearsSince(latest.allowed[0].row.date, latest.today) < 1)
      )
        return gone();
      return res.type("jpeg").send(jpeg);
    } catch (error) {
      if (mode === "photo" && !axios.isAxiosError(error)) {
        console.warn("Display photo processing failed", {type: error instanceof Error ? error.name : "unknown"});
      }
      return res.status(503).type("text").send(retry);
    }
  }
  app.get(base + "/case/:id", (req, res) => detail(req, res, "html"));
  app.get(base + "/case/:id/data", (req, res) => detail(req, res, "data"));
  app.get(base + "/case/:id/photo", (req, res) => detail(req, res, "photo"));
}
