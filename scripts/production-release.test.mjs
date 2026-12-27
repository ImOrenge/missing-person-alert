import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {release, smoke, validateRuntime} from './production-release.mjs';

const require = createRequire(import.meta.url);
const metadata = require('../frontend/src/app-routing/public-metadata.json');
const marker = 'our-release';
const previous = {id:'before',message:'older'};
const current = {id:'after',message:marker};
function scenario({verifyError,fail,foreign=false}={}) {
  const steps = [];
  let version = previous;
  const run = () => release({
    marker,report:()=>{},live:async()=>version,
    firebase:async(command,...args)=>{
      const step = command === 'hosting:clone' ? 'restore' :
        args[1] === 'functions:targetNotificationEventTask,functions:deliverNotificationTask' ? 'workers' : args[1].split(':')[0];
      steps.push(step);
      if (step === 'firestore') assert.deepEqual(args,['--only','firestore:rules,storage']);
      if (step === 'hosting') {
        assert.deepEqual(args,['--only','hosting','--message',marker]);
        version = foreign ? {...current,message:'other'} : current;
      }
      if (step === 'restore') {
        assert.deepEqual(args,['missing-person-alram@before','missing-person-alram:live']);
        version = previous;
      }
      if (step === fail) throw Error('deploy failed');
    },
    verify:async()=>{steps.push('verify'); if(verifyError) throw Error('smoke failed');},
  });
  return {steps,run};
}
test('applies Functions and privacy rules before exposing Hosting',async()=>{
  const {steps,run}=scenario(); await run();
  assert.deepEqual(steps,['workers','functions','firestore','hosting','verify']);
});
test('failed notification worker rollout stops before new closure events',async()=>{
  const {steps,run}=scenario({fail:'workers'}); await assert.rejects(run,/deploy failed/);
  assert.deepEqual(steps,['workers']);
});
test('failed Functions batch stops before Hosting',async()=>{
  const {steps,run}=scenario({fail:'functions'}); await assert.rejects(run,/deploy failed/);
  assert.deepEqual(steps,['workers','functions']);
});
test('restores the recorded version after failing live verification',async()=>{
  const {steps,run}=scenario({verifyError:true}); await assert.rejects(run,/smoke failed/);
  assert.deepEqual(steps,['workers','functions','firestore','hosting','verify','restore']);
});
test('also restores if the CLI exits after publishing',async()=>{
  const {steps,run}=scenario({fail:'hosting'}); await assert.rejects(run,/deploy failed/);
  assert.deepEqual(steps,['workers','functions','firestore','hosting','restore']);
});
test('never overwrites another release',async()=>{
  const {steps,run}=scenario({foreign:true}); await assert.rejects(run,/Concurrent/);
  assert.deepEqual(steps,['workers','functions','firestore','hosting','verify']);
});
test('rules failure stops before Hosting',async()=>{
  const {steps,run}=scenario({fail:'firestore'}); await assert.rejects(run,/deploy failed/);
  assert.deepEqual(steps,['workers','functions','firestore']);
});
test('runtime dotenv files stay out of the deployed source archive',()=>{
  const ignore=require('../firebase.json').functions[0].ignore;
  assert.ok(ignore.includes('.env') && ignore.includes('.env.*'));
});
test('clean CI builds preserve KMS, delivery and the restricted Search Console connection',()=>{
  const key='CONTACT_KMS_KEY_NAME=projects/p/locations/l/keyRings/r/cryptoKeys/k';
  assert.throws(()=>validateRuntime(''),/CONTACT_KMS/);
  assert.throws(()=>validateRuntime(key),/NOTIFICATION/);
  const runtime=key+'\r\nNOTIFICATION_DELIVERY_ENABLED=false\r\n';
  const site='SEARCH_CONSOLE_SITE_URL="sc-domain:missingalert.kr"\r\n';
  const reader='SEARCH_CONSOLE_SERVICE_ACCOUNT=missingalert-search-reader@missing-person-alram.iam.gserviceaccount.com\r\n';
  assert.throws(()=>validateRuntime(runtime),/SEARCH_CONSOLE_SITE_URL/);
  assert.throws(()=>validateRuntime(runtime+site),/SEARCH_CONSOLE_SERVICE_ACCOUNT/);
  assert.throws(()=>validateRuntime(runtime+site+reader+'SEARCH_CONSOLE_SITE_URL=other'),/SEARCH_CONSOLE_SITE_URL/);
  assert.throws(()=>validateRuntime(runtime+site+reader.replace('reader','writer')),/SEARCH_CONSOLE_SERVICE_ACCOUNT/);
  validateRuntime(runtime+site+reader);
});

const entry='load("/static/js/main.hash.js")';
function mockFetch(path,options) {
  assert.equal(options.redirect,'manual');
  const route=new URL(path).pathname;
  if (metadata[route]) {
    const regions=Array.from({length:17},(_,i)=>'<a href="/missing/region/'+i+'"></a>').join('');
    return new Response('<title>'+metadata[route].title+'</title><link rel="canonical" href="'+path+'"><h1>'+metadata[route].heading+'</h1><script src="/portal-entry.js"></script>'+regions,{headers:{'cache-control':'no-store'}});
  }
  if(route==='/index.html') return new Response(null,{status:301,headers:{location:'/'}});
  if(route==='/portal-entry.js') return new Response(entry);
  if(route==='/static/js/main.hash.js') return new Response('ok',{headers:{'content-type':'application/javascript'}});
  if(route==='/sitemap.xml') return new Response('<loc>https://missingalert.kr/statistics</loc>');
  if(route==='/sitemap-missing-persons.xml') return new Response('/sitemaps/missing-collections.xml');
  if(route==='/api/public/sync-health') return Response.json({status:'partial'});
  if(route.startsWith('/missing/')) return new Response('gone',{status:404,headers:{'x-robots-tag':'noindex'}});
  throw Error('Unexpected URL');
}
test('checks public routes and warns independently about incomplete upstream data',async()=>{
  const warnings=[];
  assert.equal(await smoke({request:mockFetch,expectedEntry:entry,warn:m=>warnings.push(m)}),'partial');
  assert.equal(warnings.length,1);
});
test('stale assets and fallback responses fail smoke',async()=>{
  await assert.rejects(smoke({request:mockFetch,expectedEntry:'other'}),/different build/);
  await assert.rejects(smoke({request:(url,opts)=>url.endsWith('/statistics') ? new Response('private fixture') : mockFetch(url,opts)}),/title or heading/);
});

test('hourly checks detect a stalled watchdog even with fresh source data', async () => {
  const request=(url,options)=>url.endsWith('?monitor=1') ?
    Response.json({status:'healthy',operational:false}) : mockFetch(url,options);
  await assert.rejects(smoke({request,monitor:true}),/watchdog/);
});

test('hourly checks detect image outages even when sync is healthy and skip individual bad originals', async () => {
  let healthy = false, probes = 0;
  const request = (url, options) => {
    if (url.endsWith('?monitor=1')) return Response.json({status:'healthy', operational:true});
    if (url.endsWith('/missing')) return new Response(['a','a','b','c','d'].map(id =>
      '<img src="/api/public/case-photo/' + id + '?size=thumb">').join(''));
    if (url.includes('/api/public/case-photo/')) {
      probes++;
      if (url.includes('/a?')) throw Error(url);
      return new Response(healthy ? Uint8Array.from([255,216,1,255,217]) : '<html>error</html>',
        {headers:{'content-type':'image/jpeg','cache-control':'private, no-store'}});
    }
    return mockFetch(url,options);
  };
  await assert.rejects(smoke({request, monitor:true}), /^Error: Public photo check failed/);
  assert.equal(probes, 3);
  healthy = true;
  assert.equal(await smoke({request, monitor:true}), 'healthy');
  assert.equal(probes, 5);
});
