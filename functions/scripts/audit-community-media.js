#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const {getGcloudCredential} = require('./gcloud-credential.js');

const rawArgs = process.argv.slice(2);
const apply = rawArgs.includes('--apply');
const confirmation = rawArgs.find((value) => value.startsWith('--confirm='))?.slice('--confirm='.length);
if (apply && confirmation !== 'community-media-token-revoke') {
  throw new Error('Apply mode requires --confirm=community-media-token-revoke');
}

if (!admin.apps.length) {
  admin.initializeApp({
    projectId: process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT,
    ...(process.env.USE_GCLOUD_CREDENTIAL === 'true' ? {credential: getGcloudCredential()} : {}),
  });
}

const runId = `community-media-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const outputArg = rawArgs.find((value) => value.startsWith('--output='))?.slice('--output='.length);
const output = path.resolve(outputArg || path.join(process.cwd(), 'artifacts', 'community-media', `${runId}.json`));

(async () => {
  const bucket = admin.storage().bucket();
  const [files] = await bucket.getFiles({prefix: 'community/'});
  const results = [];

  for (const file of files) {
    const [metadata] = await file.getMetadata();
    const customMetadata = metadata.metadata || {};
    const tokenPresent = typeof customMetadata.firebaseStorageDownloadTokens === 'string'
      && customMetadata.firebaseStorageDownloadTokens.length > 0;
    let tokenRevoked = false;
    if (apply && tokenPresent) {
      await file.setMetadata({
        metadata: {
          ...customMetadata,
          firebaseStorageDownloadTokens: null,
        },
      });
      tokenRevoked = true;
    }
    results.push({
      path: file.name,
      size: Number(metadata.size) || 0,
      contentType: metadata.contentType || null,
      tokenPresent,
      tokenRevoked,
      preserved: true,
    });
  }

  const report = {
    runId,
    mode: apply ? 'apply-token-revocation' : 'dry-run',
    bucket: bucket.name,
    prefix: 'community/',
    objectCount: results.length,
    objectsWithDownloadTokens: results.filter((item) => item.tokenPresent).length,
    deletedObjects: 0,
    results,
  };
  fs.mkdirSync(path.dirname(output), {recursive: true});
  fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, {encoding: 'utf8', flag: 'wx'});
  process.stdout.write(`${JSON.stringify({runId, mode: report.mode, objectCount: report.objectCount, objectsWithDownloadTokens: report.objectsWithDownloadTokens})}\nReport: ${output}\n`);
})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
