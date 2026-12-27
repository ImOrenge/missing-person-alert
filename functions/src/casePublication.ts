import type {Firestore} from "firebase-admin/firestore";
import type {Express, RequestHandler} from "express";
import {readShareStatus} from "./share/status";
import {renderShareCard} from "./share/shareCard";
import {fetchOfficialPhoto, openOfficialImage} from "./officialPhotoSource";
import axios from "axios";
import {officialPhoto, publicCase} from "./publicEligibility";

async function allowedPhoto(db: Firestore, id: string) {
  const [record, hold] = await db.getAll(db.doc("missingPersons/" + id), db.doc("displayHolds/" + id),
    {fieldMask: ["source", "status", "seoVisible", "visibility", "photo"]});
  const data = record.data();
  return !hold.exists && data && publicCase(data) ? officialPhoto(id, data) : null;
}

function photoSize(size: unknown) {
  if (size === undefined || size === "full" || size === "960") return 960;
  if (size === "160") return 160;
  // Older search clients appended the thumbnail query to an already sized URL.
  if (size === "320" || size === "thumb" || size === "thumb?size=thumb") return 320;
  return null;
}

export function registerCasePhotos(app: Express, db: Firestore, fetchBytes = fetchOfficialPhoto) {
  type Result = {status: 200; bytes: Buffer} | {status: 410 | 502 | 503};
  const pending = new Map<string, Promise<Result>>();

  async function prepare(id: string, sharing: boolean, size: number, format: string, key: string): Promise<Result> {
    const currentPhoto = async () => {
      if (!sharing) return allowedPhoto(db, id);
      const [current] = await readShareStatus(db, [id]);
      if (current.status.state === "unknown") throw new Error("Publication state unavailable");
      return current.status.sharePhotoAllowed && typeof current.preview?.photo === "string" ? current.preview.photo : null;
    };
    let stage = "eligibility";
    try {
      const url = await currentPhoto();
      if (!url) return {status: 410};
      stage = "download";
      const bytesFromSource = await fetchBytes(url);
      stage = "decode";
      const image = await openOfficialImage(bytesFromSource);
      if (!image) return {status: 502};
      let bytes: Buffer;
      if (sharing) {
        bytes = await renderShareCard(image, id);
      } else {
        const resized = image.rotate().resize(size, size, {fit: "inside", withoutEnlargement: true});
        bytes = format === "webp"
          ? await resized.webp({quality: size === 960 ? 86 : 80}).toBuffer()
          : await resized.jpeg({quality: size === 960 ? 88 : 82}).toBuffer();
      }
      // Stop admitting callers before the final live check. A request arriving
      // during or after it must never inherit an earlier permission decision.
      pending.delete(key);
      stage = "recheck";
      if (await currentPhoto() !== url) return {status: 410};
      return {status: 200, bytes};
    } catch (error) {
      // Never log the request URL, case identifier, source bytes or raw error.
      const upstream = axios.isAxiosError(error) ? error : null;
      const code = upstream?.code;
      console.warn("Case photo unavailable", {stage,
        code: code && /^[A-Z_]{2,32}$/.test(code) ? code : undefined,
        status: upstream?.response?.status});
      return {status: 503};
    }
  }

  // Shared cards use a fixed JPEG and separate, stricter publication checks.
  const serve = (sharing: boolean): RequestHandler => async (req, res) => {
    res.set({"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, noarchive",
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"});
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) return res.status(404).end();
    const size = sharing ? 960 : photoSize(req.query.size);
    if (!size) return res.status(400).end();
    res.vary("Accept");
    const format = req.accepts(sharing ? ["jpeg"] : ["jpeg", "webp"]);
    if (!format) return res.status(406).end();
    const key = [id, sharing, size, format].join("/");
    let request = pending.get(key);
    if (!request) {
      request = prepare(id, sharing, size, format, key).finally(() => {
        if (pending.get(key) === request) pending.delete(key);
      });
      pending.set(key, request);
    }
    const result = await request;
    if (result.status === 200) return res.type(format).send(result.bytes);
    if (result.status === 503) res.set("Retry-After", "60");
    return res.status(result.status).end();
  };
  app.get(["/api/public/case-photo/:id", "/api/safe182/photo/:id"], serve(false));
  app.get("/api/v2/shares/photo/:id", serve(true));
}
