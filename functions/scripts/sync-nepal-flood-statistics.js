#!/usr/bin/env node
const {execFileSync} = require("node:child_process");
const {NEPAL_FLOOD_EVENT_ID, syncNepalFloodStatistics} = require("../lib/disasters/nepalFlood.js");
const {syncChinaXizangFloodStatistics} = require("../lib/disasters/chinaXizangFlood.js");

const projectId = "missing-person-alram";
const location = "asia-northeast3";
const args = new Map(process.argv.slice(2).map((argument) => {
  const separator = argument.indexOf("=");
  return separator > 0 ? [argument.slice(0, separator), argument.slice(separator + 1)] : [argument, true];
}));
const apply = args.has("--apply");
if (apply && args.get("--confirm") !== NEPAL_FLOOD_EVENT_ID) throw new Error(`Apply requires --confirm=${NEPAL_FLOOD_EVENT_ID}`);

const emptySnapshot = {exists: false, data: () => undefined};
const fakeDoc = () => ({get: async () => emptySnapshot, collection: () => fakeCollection()});
const fakeCollection = () => ({doc: () => fakeDoc()});
const fakeDb = {collection: () => fakeCollection(), getAll: async (...references) => references.map(() => emptySnapshot)};

const gcloud = (parameters) => execFileSync(process.platform === "win32" ? "gcloud.cmd" : "gcloud", parameters, {
  encoding: "utf8", shell: process.platform === "win32", windowsHide: true,
}).trim();
const requestJson = async (url, token, options = {}) => {
  const response = await fetch(url, {...options, headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json", "x-goog-user-project": projectId}});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`REQUEST_${response.status}:${String(body?.error?.message || "UNKNOWN").slice(0, 240)}`);
  return body;
};
const documentUrl = (path) => `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`;
const fieldString = (document, name) => document?.fields?.[name]?.stringValue || null;

(async () => {
  if (!apply) {
    const [nepal, chinaXizang] = await Promise.all([
      syncNepalFloodStatistics({db: fakeDb, bucket: {}, dryRun: true}),
      syncChinaXizangFloodStatistics({db: fakeDb, bucket: {}, dryRun: true}),
    ]);
    process.stdout.write(`${JSON.stringify({mode: "dry_run", eventId: NEPAL_FLOOD_EVENT_ID, nepal, chinaXizang}, null, 2)}\n`);
    if (nepal.officialCandidates < 1 || nepal.acceptedMetrics < 1 || chinaXizang.acceptedMetrics < 1 || chinaXizang.criticalSourceFailures > 0) throw new Error("DRY_RUN_PUBLICATION_GATE_FAILED");
    return;
  }

  const token = gcloud(["auth", "print-access-token", "--quiet"]);
  const before = await requestJson(documentUrl(`disaster_events/${NEPAL_FLOOD_EVENT_ID}`), token).catch(() => null);
  const beforeRunId = fieldString(before, "lastSuccessfulRunId");
  const requestedAt = new Date().toISOString();
  const bootstrapUrl = `${documentUrl("runtimeConfig/nepalFloodBootstrap")}?${new URLSearchParams([
    ["updateMask.fieldPaths", "eventId"], ["updateMask.fieldPaths", "requestedAt"], ["updateMask.fieldPaths", "consumedAt"],
  ])}`;
  await requestJson(bootstrapUrl, token, {method: "PATCH", body: JSON.stringify({fields: {
    eventId: {stringValue: NEPAL_FLOOD_EVENT_ID}, requestedAt: {timestampValue: requestedAt}, consumedAt: {nullValue: null},
  }})});

  const jobName = gcloud(["scheduler", "jobs", "list", "--project", projectId, "--location", location, "--filter", "name~syncNepalFloodStatisticsJob", "--format=value(name)"])
    .split(/\r?\n/).filter(Boolean)[0];
  if (!jobName) throw new Error("NEPAL_FLOOD_SCHEDULER_JOB_NOT_FOUND");
  gcloud(["scheduler", "jobs", "run", jobName, "--project", projectId, "--location", location, "--quiet"]);

  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const event = await requestJson(documentUrl(`disaster_events/${NEPAL_FLOOD_EVENT_ID}`), token).catch(() => null);
    const runId = fieldString(event, "lastSuccessfulRunId");
    if (runId && runId !== beforeRunId && event?.fields?.published?.booleanValue === true) {
      process.stdout.write(`${JSON.stringify({mode: "apply", eventId: NEPAL_FLOOD_EVENT_ID, requestedAt, schedulerJob: jobName, runId, published: true}, null, 2)}\n`);
      return;
    }
  }
  throw new Error("NEPAL_FLOOD_BOOTSTRAP_TIMEOUT");
})().catch((error) => {
  process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
  process.exitCode = 1;
});
