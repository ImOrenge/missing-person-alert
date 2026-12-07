const assert = require('node:assert/strict');
const {once} = require('node:events');
const deps = require('node:module').createRequire(require.resolve('../functions/package.json'));
const admin = deps('firebase-admin');
const express = deps('express');
if (!/^(localhost|127[.]0[.]0[.]1):[0-9]+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '') ||
    process.env.GCLOUD_PROJECT !== 'demo-missingalert') throw Error('Requires the local demo Firestore emulator');
admin.initializeApp({projectId: 'demo-missingalert'});
const db = admin.firestore();
const {registerSearchConsole, inspectionTarget} = require('../functions/lib/searchConsole/routes');
const {runJob, jobPath, enqueue, dashboard} = require('../functions/lib/searchConsole/service');
const {GoogleFailure} = require('../functions/lib/searchConsole/google');
const {saveSubscription} = require('../functions/lib/notifications/routes');
const site = 'https://missingalert.kr/';
const job = db.doc(jobPath);
const fixed = new Date('2026-09-11T15:30:00Z');
const app = express();
app.use(express.json());
let configured = null;
let inspections = 0;
registerSearchConsole(app, db, [(req,res,next) => req.get('X-Test-Admin') ? next() : res.sendStatus(403)],
  () => configured, () => ({inspect: async url => {
    assert.equal(url, site + 'missing/test-closed');
    inspections++;
    return {verdict:'PASS', coverageState:'Indexed', indexingState:'INDEXING_ALLOWED',
      pageFetchState:'SUCCESSFUL', robotsTxtState:'ALLOWED', lastCrawlTime:null};
  }}));
const server = app.listen(0, '127.0.0.1');
async function run() {
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/admin/search-console';
  const call = async (suffix='', body, status=200, authorized=true) => {
    const res = await fetch(base + suffix, {method:body ? 'POST':'GET',
      headers:{'Content-Type':'application/json', ...(authorized && {'X-Test-Admin':'1'})},
      body:JSON.stringify(body)});
    assert.equal(res.status,status);
    assert.match(res.headers.get('cache-control'), /no-store/);
    return status < 300 ? res.json() : null;
  };
  assert.equal(inspectionTarget('/missing/region/gyeonggi/수원시 영통구').url,
    site + 'missing/region/gyeonggi/' + encodeURIComponent('수원시-영통구'));
  await call('', undefined, 403, false);
  await call('/sync', {}, 403, false);
  await call('/inspect', {path:'/'}, 403, false);
  assert.equal((await call()).configured,false);
  await call('/sync',{},409);
  configured = site;
  await call('?range=3',undefined,400);
  for (const path of ['https://example.org/', '//example.org', '/missing/%2e%2e', '/search?q=test', '/missing/region/fake/x']) {
    await call('/inspect',{path},400);
  }
  assert.equal(inspections,0);
  await db.doc('missingPersons/test-closed').set({source:'api',status:'found',seoVisible:false});
  const checked = await call('/inspect',{path:'/missing/test-closed'});
  assert.equal(checked.verdict,'PASS');
  assert.equal(checked.caseStatus,'withdrawn');
  assert.equal(inspections,1);
  const day = db.doc('seoMetrics/2026-09-12');
  await day.set({regionViews:{seoul:9}});
  const save = enabled => saveSubscription(db,'test-region',{pushEnabled:enabled,regionCodes:['seoul','unknown']},fixed);
  await Promise.all([save(true),save(true)]);
  await save(false);
  await save(true);
  assert.deepEqual((await day.get()).get('regionSubscriptions'),{seoul:2});
  await job.delete();
  assert.equal((await call('/sync',{},202)).syncing,true);
  const id = (await job.get()).get('id');
  await call('/sync',{},202);
  let runs = 0;
  const collect = async () => {
    runs++;
    const {buildReports} = require('../functions/lib/searchConsole/analytics');
    return buildReports(async body => ({rows: body.dimensions[0] === 'date'
      ? [{keys:['2026-09-12'],clicks:3,impressions:50,ctr:0.06,position:4}] : []}),new Date('2026-09-15T12:00:00Z'));
  };
  await Promise.all([runJob(db,site,id,collect),runJob(db,site,id,collect)]);
  assert.equal(runs,1);
  for (const range of [7,28,90]) {
    const result = await call('?range='+range);
    assert.equal(result.report.daily.length,range);
    assert.equal(result.report.current.totals.clicks,3);
    assert.equal(result.syncing,false);
    assert.deepEqual(result.regionalActions.find(r=>r.slug==='seoul'),{slug:'seoul',entries:9,subscriptions:2});
  }
  await call('/sync',{},429);
  await job.update({lastAttempt:'2020-01-01T00:00:00Z'});
  await enqueue(db,site);
  const failedId = (await job.get()).get('id');
  await runJob(db,site,failedId,async () => {throw new GoogleFailure('permission');});
  const stale = await call();
  assert.ok(stale.error && stale.lastSuccess && stale.report);
  assert.equal((await dashboard(db,'sc-domain:missingalert.kr',28)).report,null);
  await job.update({phase:'running',lastAttempt:'2020-01-01T00:00:00Z'});
  assert.equal((await call()).syncing,false);
  await enqueue(db,site);
  assert.equal((await call()).syncing,true);
  console.log('Search Console admin guards, inspection, regional subscriptions, deduplication, snapshots and failure recovery passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  server.close();
  await admin.app().delete();
});
