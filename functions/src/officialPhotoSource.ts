import axios from "axios";
import {onRequest} from "firebase-functions/v2/https";
import {GoogleAuth, type IdTokenClient} from "google-auth-library";
import sharp from "sharp";
import {officialPhotoPrefix} from "./publicEligibility";

const maxBytes = 6 * 1024 * 1024;
const validId = /^[A-Za-z0-9_-]{1,200}$/;
const project = "missing-person-alram";
const projectNumber = "558387804013";
const region = "asia-northeast3";
const relayUrl = `https://officialphotosource-${projectNumber}.${region}.run.app`;
const downloadOptions = (timeout: number) => ({
  responseType: "arraybuffer" as const, timeout, signal: AbortSignal.timeout(timeout + 500),
  maxRedirects: 0, maxContentLength: maxBytes,
});

async function direct(id: string) {
  const response = await axios.get<Buffer>(officialPhotoPrefix + id, downloadOptions(4000));
  return response.data;
}

// A single API instance can time out on every SAFE182 connection for hours.
// Keep the second attempt on an independent instance in the same region.
// Grant invocation to the project's runtime account. Never accept a URL.
export const officialPhotoSource = onRequest({
  region, invoker: `${projectNumber}-compute@developer.gserviceaccount.com`,
  timeoutSeconds: 10, concurrency: 6, memory: "512MiB",
}, async (req, res) => {
  res.set({"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"});
  const id = req.body?.id;
  if (process.env.GCLOUD_PROJECT !== project || process.env.FUNCTIONS_EMULATOR ||
      req.method !== "POST" || typeof id !== "string" || !validId.test(id)) {
    res.status(404).end();
    return;
  }
  try {
    res.type("application/octet-stream").send(await direct(id));
  } catch (error) {
    res.status(isTransient(error) ? 503 : 502).end();
  }
});

let client: IdTokenClient | undefined;
let authorizing: ReturnType<IdTokenClient["getRequestHeaders"]> | undefined;
async function relayHeaders() {
  client ??= await new GoogleAuth().getIdTokenClient(relayUrl);
  return client.getRequestHeaders();
}

async function relay(id: string) {
  const options = downloadOptions(8500);
  // A grid of photos can hit a cold instance at the same time.
  if (!authorizing) {
    let timer: NodeJS.Timeout;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Photo relay authentication timed out")), 2500);
    });
    authorizing = Promise.race([relayHeaders(), deadline]).finally(() => {
      clearTimeout(timer);
      authorizing = undefined;
    });
  }
  const response = await axios.post<Buffer>(relayUrl, {id}, {...options, headers: await authorizing});
  return response.data;
}

function isTransient(error: unknown) {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status ? [502, 503, 504].includes(status) :
    ["ECONNABORTED", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "ERR_CANCELED", "ENETUNREACH", "EHOSTUNREACH"]
      .includes(error.code ?? "");
}

export function createPhotoFetcher(primary: typeof direct, backup?: typeof direct) {
  let preferBackupUntil = 0;
  const inFlight = new Map<string, Promise<Buffer>>();
  async function load(id: string) {
    if (backup && Date.now() < preferBackupUntil) {
      try { return await backup(id); }
      catch {
        preferBackupUntil = 0;
        return primary(id);
      }
    }
    try { return await primary(id); }
    catch (error) {
      if (!isTransient(error)) throw error;
      if (!backup) return primary(id);
      const bytes = await backup(id);
      preferBackupUntil = Date.now() + 60_000;
      return bytes;
    }
  }
  return async (url: string) => {
    const id = url.slice(officialPhotoPrefix.length);
    if (!url.startsWith(officialPhotoPrefix) || !validId.test(id)) throw new Error("Invalid photo source");
    let request = inFlight.get(id);
    if (!request) {
      request = load(id).finally(() => inFlight.delete(id));
      inFlight.set(id, request);
    }
    return request;
  };
}

export const fetchOfficialPhoto = createPhotoFetcher(direct,
  process.env.GCLOUD_PROJECT === project && process.env.K_SERVICE && !process.env.FUNCTIONS_EMULATOR ? relay : undefined);

export async function openOfficialImage(bytes: Buffer) {
  // Extract just the first frame and always re-encode before public delivery.
  const image = sharp(bytes, {limitInputPixels: 20_000_000, pages: 1});
  return ["jpeg", "png", "webp", "gif"].includes((await image.metadata()).format || "") ? image : null;
}
