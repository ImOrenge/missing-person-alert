import axios from "axios";

export function recaptchaActionForRoute(route: string): string {
  const actions: Record<string, string> = {
    "/api/comments": "comment_create",
    "/api/comments/:commentId/replies": "comment_reply",
    "/api/comments/:commentId/report": "comment_report",
    "/api/v2/reports": "report_submit",
  };
  return actions[route] || "";
}

interface VerificationInput {
  token: string;
  expectedAction: string;
  secret: string;
  minScore: string;
  emulator: boolean;
}

export async function verifyRecaptcha(input: VerificationInput, post = axios.post): Promise<{ok: boolean; code?: string}> {
  if (input.emulator && !input.token) return {ok: true};
  const threshold = Number(input.minScore);
  if (!input.secret || !input.expectedAction || !input.minScore.trim() ||
      !Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    return {ok: false, code: "RECAPTCHA_UNAVAILABLE"};
  }
  if (!input.token) return {ok: false, code: "RECAPTCHA_TOKEN_MISSING"};
  try {
    const body = new URLSearchParams({secret: input.secret, response: input.token});
    const {data} = await post("https://www.google.com/recaptcha/api/siteverify", body.toString(), {
      headers: {"Content-Type": "application/x-www-form-urlencoded"}, timeout: 10000,
    });
    if (!data?.success) return {ok: false, code: "RECAPTCHA_TOKEN_INVALID"};
    if (data.action !== input.expectedAction) return {ok: false, code: "RECAPTCHA_ACTION_MISMATCH"};
    const allowedHosts = ["missingalert.kr", "www.missingalert.kr", "missing-person-alram.web.app", "missing-person-alram.firebaseapp.com"];
    if (!allowedHosts.includes(data.hostname)) return {ok: false, code: "RECAPTCHA_HOST_MISMATCH"};
    if (typeof data.score !== "number" || !Number.isFinite(data.score) || data.score < threshold) {
      return {ok: false, code: "RECAPTCHA_LOW_SCORE"};
    }
    return {ok: true};
  } catch {
    return {ok: false, code: "RECAPTCHA_UNAVAILABLE"};
  }
}
