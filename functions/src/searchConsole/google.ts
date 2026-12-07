import {GoogleAuth} from "google-auth-library";
import type {GoogleClient} from "./contracts";

const origin = "https://missingalert.kr";
const readonlyScope = "https://www.googleapis.com/auth/webmasters.readonly";
const cloudScope = "https://www.googleapis.com/auth/cloud-platform";
type FailureCode = "permission" | "quota" | "auth" | "invalid" | "unavailable";

// Never forward upstream messages, credentials, inspection URLs or query rows to logs.
export class GoogleFailure extends Error {
  constructor(public readonly code: FailureCode) {
    super(code);
  }
}

function property(value: string) {
  if (value === origin) return origin + "/";
  if (value === origin + "/" || value === "sc-domain:missingalert.kr") return value;
  throw new GoogleFailure("invalid");
}

function targetAccount() {
  const email = process.env.SEARCH_CONSOLE_SERVICE_ACCOUNT?.trim() || "";
  if (email && !/^[a-z0-9][a-z0-9-]*@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(email)) {
    throw new GoogleFailure("invalid");
  }
  return email;
}

export function configuredSite(): string | null {
  const site = process.env.SEARCH_CONSOLE_SITE_URL?.trim();
  if (!site) return null;
  targetAccount();
  return property(site);
}

type Headers = Record<string, string>;
type Dependencies = {request?: typeof fetch; credentials?: (scope: string) => Promise<Headers>};

async function boundedCredentials(read: () => Promise<Headers>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const headers = await Promise.race([
      read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new GoogleFailure("unavailable")), 10_000);
      }),
    ]);
    const auth = headers.Authorization || headers.authorization;
    if (!/^Bearer \S+$/i.test(auth)) throw new GoogleFailure("auth");
    const result: Headers = {Authorization: auth};
    if (headers["x-goog-user-project"]) result["x-goog-user-project"] = headers["x-goog-user-project"];
    return result;
  } catch (error) {
    throw error instanceof GoogleFailure ? error : new GoogleFailure("auth");
  } finally {
    clearTimeout(timer);
  }
}

function failure(status: number, payload: any): GoogleFailure {
  const info = payload?.error;
  const reasons = Array.isArray(info?.errors) ? info.errors.map((entry: any) => entry?.reason) : [];
  if (status === 429 || info?.status === "RESOURCE_EXHAUSTED" ||
      reasons.some((reason: unknown) => typeof reason === "string" && /quota|limitExceeded/i.test(reason))) {
    return new GoogleFailure("quota");
  }
  if (status === 401) return new GoogleFailure("auth");
  if (status === 403) return new GoogleFailure("permission");
  if (status === 400 || status === 404) return new GoogleFailure("invalid");
  return new GoogleFailure("unavailable");
}

export function createGoogleClient(site: string, dependencies: Dependencies = {}): GoogleClient {
  const siteUrl = property(site);
  const target = targetAccount();
  const scope = target ? cloudScope : readonlyScope;
  const auth = new GoogleAuth({scopes: [scope]});
  const adc = () => boundedCredentials(() => dependencies.credentials
    ? dependencies.credentials(scope) : auth.getRequestHeaders());
  const request = dependencies.request || fetch;
  async function post(url: string, headers: Headers, body: object) {
    try {
      const response = await request(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
        headers: {...headers, "Content-Type": "application/json"}, body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw failure(response.status, payload);
      if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.error) {
        throw new GoogleFailure("unavailable");
      }
      return payload;
    } catch (error) {
      throw error instanceof GoogleFailure ? error : new GoogleFailure("unavailable");
    }
  }

  // A sync issues several queries. Share a short-lived delegated token only
  // inside this client, including concurrent requests for the same report.
  let delegated: Promise<Headers> | undefined;
  let renewAt = 0;
  async function credentials() {
    if (!target) return adc();
    if (!delegated || Date.now() >= renewAt) {
      renewAt = Date.now() + 8 * 60_000;
      delegated = adc().then(async headers => {
        const url = "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + target + ":generateAccessToken";
        const token = await post(url, headers, {scope: [readonlyScope], lifetime: "600s"});
        if (typeof token.accessToken !== "string" || !/^\S+$/.test(token.accessToken)) throw new GoogleFailure("auth");
        return {...headers, Authorization: "Bearer " + token.accessToken};
      }).catch(error => {
        delegated = undefined;
        // An IAM denial is a runtime credential problem, before any property access.
        if (error instanceof GoogleFailure && error.code === "permission") throw new GoogleFailure("auth");
        throw error;
      });
    }
    return delegated;
  }

  return {
    async query(body) {
      const url = "https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(siteUrl) + "/searchAnalytics/query";
      const result = await post(url, await credentials(), body);
      if (result.rows !== undefined && (!Array.isArray(result.rows) || result.rows.some((row: any) =>
        ![row?.clicks, row?.impressions, row?.ctr, row?.position].every(Number.isFinite) ||
        (row.keys !== undefined && (!Array.isArray(row.keys) || row.keys.some((key: unknown) => typeof key !== "string")))))) {
        throw new GoogleFailure("unavailable");
      }
      return {rows: result.rows || []};
    },
    async inspect(absoluteUrl) {
      let url: URL;
      try { url = new URL(absoluteUrl); } catch { throw new GoogleFailure("invalid"); }
      if (url.origin !== origin || url.username || url.password || url.search || url.hash) {
        throw new GoogleFailure("invalid");
      }
      const result = await post("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
        await credentials(), {siteUrl, inspectionUrl: origin + url.pathname, languageCode: "ko-KR"});
      const status = result.inspectionResult?.indexStatusResult;
      if (!status || typeof status.verdict !== "string") throw new GoogleFailure("unavailable");
      const field = (value: unknown) =>
        typeof value === "string" && !/https?:\/\//i.test(value) ? value.slice(0, 180) : "";
      const crawled = Date.parse(field(status.lastCrawlTime));
      return {
        verdict: field(status.verdict), coverageState: field(status.coverageState),
        indexingState: field(status.indexingState), pageFetchState: field(status.pageFetchState),
        robotsTxtState: field(status.robotsTxtState),
        lastCrawlTime: Number.isFinite(crawled) ? new Date(crawled).toISOString() : null,
      };
    },
  };
}
