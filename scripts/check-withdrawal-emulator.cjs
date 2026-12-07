const assert = require('node:assert/strict');
const http = require('node:http');
const {once} = require('node:events');
const {createRequire} = require('node:module');
const dependencies = createRequire(require.resolve('../functions/package.json'));
const admin = dependencies('firebase-admin');
const host = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || process.env.GCLOUD_PROJECT !== 'demo-missingalert') {
  throw Error('Only the local demo-missingalert Firestore emulator is supported');
}
process.env.FUNCTIONS_EMULATOR = 'true';
process.env.FIREBASE_CONFIG = JSON.stringify({projectId:'demo-missingalert',storageBucket:'demo-missingalert.appspot.com'});
const {api,enforceClosedCasePolicy} = require('../functions/lib/index');
const {pruneMetrics} = require('../functions/lib/privateMetricsRetention');
const {liveSearchResults} = require('../functions/lib/liveSearchResults');
const db = admin.firestore();
const stamp = admin.firestore.Timestamp;
const server = http.createServer(api);
async function run(){
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const featured = db.doc('missingPersons/focus-withdrawal');
  await featured.set({source:'api',status:'active',seoVisible:true,name:'FOCUS_SENTINEL',
    currentAge:70,missingDate:'2001-01-01',location:{address:'서울특별시 강서구'}});
  const lists = ['/missing/long-term','/missing/elderly'];
  for (const path of lists) {
    const response = await fetch(origin + path + '?region=seoul');
    assert.equal(response.status,200);
    assert.match(response.headers.get('x-robots-tag'),/noindex/);
    assert.match(await response.text(), /FOCUS_SENTINEL/);
  }
  const sitemap = await (await fetch(origin + '/sitemaps/missing-collections.xml')).text();
  for (const path of lists) assert.ok(sitemap.includes(path + '</loc>'));
  await db.doc('displayHolds/focus-withdrawal').set({active:true});
  for (const path of lists) assert.doesNotMatch(await (await fetch(origin+path)).text(), /FOCUS_SENTINEL/);
  await featured.update({seoVisible:false,status:'found'});
  await db.doc('displayHolds/focus-withdrawal').delete();
  for (const path of lists) assert.doesNotMatch(await (await fetch(origin+path)).text(), /FOCUS_SENTINEL/);
  const id = 'withdrawal-fixture';
  const ref = db.doc('missingPersons/'+id);
  const state = db.doc('syncMetadata/safe182MissingPersons');
  await state.set({lastCheckedAt:stamp.now(),lastSnapshotComplete:true,lastChangedAt:stamp.now()});
  await ref.set({source:'api',status:'active',seoVisible:true,name:'WITHDRAWAL_SENTINEL',updatedAt:stamp.now(),missingDate:stamp.now()});
  const before = await ref.get();
  const paths=['/','/missing','/api/safe182/missing-persons','/rss.xml','/sitemaps/public-cases-1.xml'];
  for(const path of paths){
    const response=await fetch(origin+path);
    assert.equal(response.status,200,path);
    assert.match(response.headers.get('cache-control'),/no-store/,path);
    assert.ok((await response.text()).includes(id),path);
  }
  await ref.update({status:'found',seoVisible:false});
  const after = await ref.get();
  const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '';
  const mediaTest = /^(localhost|127\.0\.0\.1):\d+$/.test(storageHost);
  if (mediaTest) {
    await db.doc('publicReports/cleanup-fixture').set({caseId:id,visibility:'public',status:'approved'});
    await admin.storage().bucket().file('report-public/cleanup-fixture/photo.webp').save('fixture');
  }
  await db.doc('sightingReports/cleanup-fixture').set({caseId:id,visibility:'public'});
  await enforceClosedCasePolicy.run({id:'fixture-close',params:{caseId:id},data:{before,after}});
  if (mediaTest) {
    assert.equal((await db.doc('publicReports/cleanup-fixture').get()).exists,false);
    assert.equal((await admin.storage().bucket().file('report-public/cleanup-fixture/photo.webp').exists())[0],false);
  }
  const archived = await db.doc('sightingReports/cleanup-fixture').get();
  assert.equal(archived.get('visibility'),'private');
  assert.ok(archived.get('purgeAfter').toMillis()>Date.now());
  for(const path of paths){
    const response=await fetch(origin+path);
    assert.ok([200,404].includes(response.status),path);
    assert.doesNotMatch(await response.text(),/WITHDRAWAL_SENTINEL|withdrawal-fixture/,path);
  }
  for(const path of ['/missing/','/api/safe182/photo/','/api/public/case-photo/']){
    const response=await fetch(origin+path+id);
    assert.equal(response.status,410,path);
    assert.doesNotMatch(await response.text(),/WITHDRAWAL_SENTINEL/);
  }
  assert.equal((await fetch(origin+'/api/admin/withdrawal-audit',{method:'POST'})).status,401);
  await db.doc('publicReports/withdrawal-linked').set({visibility:'public',status:'approved',caseId:id,title:'old'});
  assert.deepEqual(await liveSearchResults(db,[{kind:'case',id},{kind:'report',id:'withdrawal-linked'}]),[]);
  // Exercise the admin handler behind a local test-only authorization stub.
  const express=dependencies('express'), audit=express();
  audit.use(express.json());
  delete process.env.LOCAL_AUDIT_ORIGIN;
  require('../functions/lib/withdrawalAudit').registerWithdrawalAudit(audit,db,[]);
  const local=audit.listen(0,'127.0.0.1');
  await once(local,'listening');
  try {
    const post=(suffix='',status)=>fetch('http://127.0.0.1:'+local.address().port+'/api/admin/withdrawal-audit'+suffix,
      {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({caseId:id,status})});
    assert.equal((await post('/search','requested')).status,204);
    assert.equal((await (await post()).json()).search.status,'requested');
    await ref.update({status:'active',seoVisible:true});
    assert.equal((await post('/search','absent')).status,409);
    await ref.update({status:'found',seoVisible:false});
    assert.equal((await (await post()).json()).search,null);
  } finally {local.close();}
  const now=Date.now(), old=now-100*86400000;
  const docs={
    'activeSessions/expired':{lastActive:old},'activeSessions/current':{lastActive:now},
    'viewLogs/expired':{lastViewed:old},'viewLogs/legacy':{lastViewed:stamp.fromMillis(old)},
    'seoMetrics/2001-01-01':{totals:{views:1}},'seoMetrics/2001-01-01/cases/old':{views:1},
    'seoMetrics/2099-01-01/cases/current':{views:1},
  };
  await db.doc('maintenance/privateMetrics').delete();
  await Promise.all(Object.entries(docs).map(([path,value])=>db.doc(path).set(value)));
  await pruneMetrics(db,now);
  for(const path of Object.keys(docs)){
    assert.equal((await db.doc(path).get()).exists,/current$|^seoMetrics\/2001-01-01$/.test(path),path);
  }
  console.log('Withdrawal, cached lists, search, access control and scoped retention passed');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{server.close();await admin.app().delete();});
