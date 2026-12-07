import type {Firestore} from "firebase-admin/firestore";
import type {Express, RequestHandler} from "express";
import {readShareStatus} from "./share/status";
import {renderShareCard} from "./share/shareCard";
import sharp from "sharp";
import axios from "axios";
import {officialPhoto, publicCase} from "./publicEligibility";

async function allowedPhoto(db: Firestore, id: string) {
  const [record, hold] = await db.getAll(db.doc("missingPersons/" + id), db.doc("displayHolds/" + id),
    {fieldMask: ["source", "status", "seoVisible", "visibility", "photo"]});
  const data = record.data();
  return !hold.exists && data && publicCase(data) ? officialPhoto(id, data) : null;
}

async function download(url: string) {
  const response = await axios.get(url, {responseType: "arraybuffer", timeout: 6000,
    signal: AbortSignal.timeout(8000), maxRedirects: 0, maxContentLength: 6 * 1024 * 1024});
  return response.data;
}

function photoSize(size: unknown) {
  if (size === undefined || size === "full" || size === "960") return 960;
  if (size === "160") return 160;
  // Older search clients appended the thumbnail query to an already sized URL.
  if (size === "320" || size === "thumb" || size === "thumb?size=thumb") return 320;
  return null;
}

export function registerCasePhotos(app: Express, db: Firestore, fetchBytes = download) {
  // Social cards and file attachments use the same fixed JPEG and stricter publication checks.
  const serve = (sharing: boolean): RequestHandler => async (req, res) => {
    res.set({"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, noarchive",
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"});
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) return res.status(404).end();
    const currentPhoto = async () => {
      if (!sharing) return allowedPhoto(db, id);
      const [current] = await readShareStatus(db, [id]);
      if (current.status.state === "unknown") throw new Error("Publication state unavailable");
      return current.status.sharePhotoAllowed && typeof current.preview?.photo === "string" ? current.preview.photo : null;
    };
    const size = sharing ? 960 : photoSize(req.query.size);
    if (!size) return res.status(400).end();
    // Prefer JPEG for wildcard-only clients. Browsers advertising WebP get
    // the smaller representation without a second request or a stored copy.
    res.vary("Accept");
    const format = req.accepts(sharing ? ["jpeg"] : ["jpeg", "webp"]);
    if (!format) return res.status(406).end();
    let stage = "eligibility";
    try {
      const url = await currentPhoto();
      if (!url) return res.status(410).end();
      stage = "download";
      const bytesFromSource = await fetchBytes(url);
      stage = "decode";
      const image = sharp(bytesFromSource, {limitInputPixels: 20_000_000});
      if (!["jpeg", "png", "webp"].includes((await image.metadata()).format || "")) return res.status(502).end();
      let bytes: Buffer;
      if (sharing) {
        bytes = await renderShareCard(image, id);
      } else {
        const resized = image.rotate().resize(size, size, {fit: "inside", withoutEnlargement: true});
        bytes = format === "webp"
          ? await resized.webp({quality: size === 960 ? 86 : 80}).toBuffer()
          : await resized.jpeg({quality: size === 960 ? 88 : 82}).toBuffer();
      }
      // Permission can change while the upstream image is downloading.
      stage = "recheck";
      if (await currentPhoto() !== url) return res.status(410).end();
      return res.type(format).send(bytes);
    } catch (error) {
      // Never log the request URL, case identifier, source bytes or raw error.
      const upstream = axios.isAxiosError(error) ? error : null;
      const code = upstream?.code;
      console.warn("Case photo unavailable", {stage,
        code: code && /^[A-Z_]{2,32}$/.test(code) ? code : undefined,
        status: upstream?.response?.status});
      return res.status(503).set("Retry-After", "60").end();
    }
  };
  app.get(["/api/public/case-photo/:id", "/api/safe182/photo/:id"], serve(false));
  app.get("/api/v2/shares/photo/:id", serve(true));
}
