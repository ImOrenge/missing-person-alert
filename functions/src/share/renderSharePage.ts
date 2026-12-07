import * as admin from "firebase-admin";
import * as logger from "firebase-functions/logger";
import {onRequest} from "firebase-functions/v2/https";
import {buildActiveShareHtml, buildUnavailableShareHtml} from "./sharePage";

import {readShareStatus, validShareId} from "./status";
const pendingHtml =
  '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>공개 상태 확인 중</title><main><h1>공개 상태를 확인할 수 없습니다</h1><p>잠시 후 다시 확인해 주세요.</p><a href="/">MissingAlert 홈</a></main></html>';

const caseIdFromPath = (path: string): string | null => {
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0 || segments[segments.length - 1] === "share") return null;
  const raw = segments[segments.lastIndexOf("share") + 1] || segments[segments.length - 1] || "";
  try {
    const decoded = decodeURIComponent(raw);
    return validShareId(decoded) ? decoded : null;
  } catch (_error) {
    return null;
  }
};

const htmlHeaders = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy":
    "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export const renderSharePage = onRequest(
  {
    region: "asia-northeast3",
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 5,
  },
  async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res
        .status(405)
        .set({...htmlHeaders, Allow: "GET, HEAD", "Cache-Control": "no-store"})
        .send(buildUnavailableShareHtml());
      return;
    }
    const caseId = caseIdFromPath(req.path);
    if (!caseId) {
      res
        .status(400)
        .set({...htmlHeaders, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive"})
        .send(buildUnavailableShareHtml());
      return;
    }
    try {
      const [{status, preview}] = await readShareStatus(admin.firestore(), [caseId]);
      if (!preview) {
        res
          .status(status.state === "closed" ? 410 : 503)
          .set({...htmlHeaders, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive"})
          .send(status.state === "closed" ? buildUnavailableShareHtml() : pendingHtml);
        return;
      }
      res
        .status(200)
        .set({
          ...htmlHeaders,
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, follow, noarchive",
        })
        .send(buildActiveShareHtml(preview));
    } catch (error) {
      logger.error("Share preview rendering failed", {
        caseIdLength: caseId.length,
        errorCode: error instanceof Error ? error.name : "unknown",
      });
      res
        .status(503)
        .set({
          ...htmlHeaders,
          "Cache-Control": "no-store",
          "Retry-After": "60",
          "X-Robots-Tag": "noindex, nofollow",
        })
        .send(pendingHtml);
    }
  },
);
