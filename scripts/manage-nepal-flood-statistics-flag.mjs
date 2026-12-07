import {execFileSync} from 'node:child_process';

const projectId = 'missing-person-alram';
const eventId = 'nepal-rasuwa-flood-2026';
const flagName = 'nepal_flood_statistics_enabled';
const enable = process.argv.includes('--enable');
const disable = process.argv.includes('--disable');
if (enable === disable) throw new Error('Choose exactly one of --enable or --disable');
const confirmed = process.argv.includes(`--confirm=${eventId}`);
const desired = enable;
const documentUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/runtimeConfig/reporting`;

const token = (process.platform === 'win32'
  ? execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'gcloud.cmd auth print-access-token --quiet'], {encoding: 'utf8'})
  : execFileSync('gcloud', ['auth', 'print-access-token', '--quiet'], {encoding: 'utf8'})).trim();
const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
  'x-goog-user-project': projectId,
};
const requestJson = async (url, options = {}) => {
  const response = await fetch(url, {...options, headers});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`REQUEST_${response.status}:${String(body?.error?.message || 'UNKNOWN').slice(0, 240)}`);
  return body;
};
const readFlag = (document) => document?.fields?.flags?.mapValue?.fields?.[flagName]?.booleanValue === true;

const beforeDocument = await requestJson(documentUrl);
const before = readFlag(beforeDocument);
if (!confirmed) {
  console.log(JSON.stringify({dryRun: true, projectId, flagName, before, desired}, null, 2));
  process.exit(0);
}

const now = new Date().toISOString();
const query = new URLSearchParams([
  ['updateMask.fieldPaths', `flags.${flagName}`],
  ['updateMask.fieldPaths', 'updatedAt'],
]).toString();
await requestJson(`${documentUrl}?${query}`, {
  method: 'PATCH',
  body: JSON.stringify({fields: {
    flags: {mapValue: {fields: {[flagName]: {booleanValue: desired}}}},
    updatedAt: {timestampValue: now},
  }}),
});
const after = readFlag(await requestJson(documentUrl));
if (after !== desired) throw new Error('FLAG_VERIFICATION_FAILED');
console.log(JSON.stringify({projectId, flagName, before, after, changedAt: now}));
