import {execFileSync, spawnSync} from 'node:child_process';
import {appendFileSync, readFileSync, unlinkSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
import {setTimeout as sleep} from 'node:timers/promises';

const require = createRequire(import.meta.url);
const project = 'missing-person-alram';
const origin = 'https://missingalert.kr';
const deliveryWorkers = ['targetNotificationEventTask', 'deliverNotificationTask'];
const functions = [
  'officialPhotoSource', 'missingPersonSummaryUpdater',
  'api', 'syncSearchConsole', 'scheduleSearchConsole', 'renderSharePage', 'pollMissingPersonsAPI', 'monitorOfficialSync',
  'enforceClosedCasePolicy', 'syncAlgoliaOfficialCase', 'syncAlgoliaPublicReport', 'prunePrivateMetrics',
];
const metadata = require('../frontend/src/app-routing/public-metadata.json');
const ensure = (ok, message) => { if (!ok) throw new Error(message); };

function checkTargets() {
  process.env.FIREBASE_CONFIG = JSON.stringify({projectId:'demo-missingalert', storageBucket:'demo-missingalert.appspot.com'});
  const exports = require('../functions/lib/index.js');
  const targets = [...deliveryWorkers, ...functions];
  for (const name of targets) ensure(exports[name]?.__endpoint, 'Missing deployable function ' + name);
  console.log('Verified Functions targets', targets.join(', '));
}

export function validateRuntime(text) {
  const config = parseEnv(text);
  ensure(/^projects\/[^/\s]+\/locations\/[^/\s]+\/keyRings\/[^/\s]+\/cryptoKeys\/[^/\s]+$/.test(config.CONTACT_KMS_KEY_NAME),
    'FUNCTIONS_RUNTIME_ENV must include the complete CONTACT_KMS_KEY_NAME');
  ensure(['true','false'].includes(config.NOTIFICATION_DELIVERY_ENABLED),
    'FUNCTIONS_RUNTIME_ENV must explicitly preserve NOTIFICATION_DELIVERY_ENABLED');
  ensure(config.SEARCH_CONSOLE_SITE_URL === 'sc-domain:missingalert.kr',
    'FUNCTIONS_RUNTIME_ENV must preserve the production SEARCH_CONSOLE_SITE_URL');
  ensure(config.SEARCH_CONSOLE_SERVICE_ACCOUNT === 'missingalert-search-reader@missing-person-alram.iam.gserviceaccount.com',
    'FUNCTIONS_RUNTIME_ENV must preserve the production SEARCH_CONSOLE_SERVICE_ACCOUNT');
  return config;
}

// Never print response bodies, case IDs, redirect targets or secrets to public CI logs.
export async function smoke({request = fetch, expectedEntry, monitor = false, warn = console.warn} = {}) {
  const {JSDOM,VirtualConsole} = require('../frontend/node_modules/jsdom');
  const get = async (path, status = 200) => {
    const response = await request(origin + path, {redirect:'manual', signal:AbortSignal.timeout(15000)});
    ensure(response.status === status, path + ' returned HTTP ' + response.status);
    return response;
  };
  for (const [route, page] of Object.entries(metadata)) {
    const response = await get(route);
    const dom = new JSDOM(await response.text(), {virtualConsole:new VirtualConsole()});
    const doc = dom.window.document;
    try {
      ensure(doc.title === page.title && doc.querySelector('h1')?.textContent === page.heading, route + ' title or heading mismatch');
      ensure(doc.querySelector('link[rel=canonical]')?.href === origin + route, route + ' canonical mismatch');
      ensure(!/noindex/i.test([response.headers.get('x-robots-tag'),doc.querySelector('meta[name=robots]')?.content].join(' ')), route + ' unexpectedly noindex');
      if (route === '/') {
        ensure(doc.querySelector('script[src="/portal-entry.js"]') && doc.querySelectorAll('a[href^="/missing/region/"]').length >= 17, 'Home SSR missing');
        ensure(/no-store/i.test(response.headers.get('cache-control')), 'Home must not be cached');
      }
    } finally { dom.window.close(); }
  }
  const redirect = await get('/index.html', 301);
  ensure(new URL(redirect.headers.get('location'),origin).href === origin + '/', 'Wrong index redirect');
  const entry = await (await get('/portal-entry.js')).text();
  if (expectedEntry !== undefined) ensure(entry === expectedEntry, 'Hosting is serving a different build');
  const assets = [...entry.matchAll(/"(\/static\/(?:js|css)\/[\w.-]+\.(?:js|css))"/g)].map(m => m[1]);
  ensure(assets.some(file=>file.endsWith('.js')), 'Missing React entry');
  for (const asset of assets) {
    const response = await get(asset);
    ensure((asset.endsWith('.js') ? /javascript/ : /text\/css/).test(response.headers.get('content-type')), 'Invalid React asset');
    await response.body?.cancel();
  }
  ensure((await (await get('/sitemap.xml')).text()).includes('<loc>' + origin + '/statistics</loc>'), 'Static sitemap missing');
  ensure((await (await get('/sitemap-missing-persons.xml')).text()).includes('/sitemaps/missing-collections.xml'), 'Dynamic sitemap missing');
  const missing = await get('/missing/release-probe-nonexistent-00000000', 404);
  ensure(/noindex/i.test(missing.headers.get('x-robots-tag')), 'Unknown case is indexable');
  const health = await (await get('/api/public/sync-health' + (monitor ? '?monitor=1' : ''))).json();
  ensure(['healthy','delayed','partial','failed','unknown'].includes(health.status), 'Invalid sync health response');
  if (monitor) {
    ensure(health.operational === true, 'Sync, volume or watchdog requires attention. Check the operations panel.');
    // Source sync can stay healthy while every image download on the API times out.
    // Allow individual originals to be absent. Keep case IDs out of CI output.
    const html = await (await get('/missing')).text();
    const paths = [...new Set(html.match(/\/api\/public\/case-photo\/[\w-]+/g))].slice(0, 3);
    let available = false;
    for (const path of paths) {
      try {
        const photo = await request(origin + path + '?size=160', {
          redirect:'manual', headers:{Accept:'image/jpeg'}, signal:AbortSignal.timeout(18000),
        });
        if (photo.status === 200 && photo.headers.get('content-type') === 'image/jpeg' &&
            /no-store/i.test(photo.headers.get('cache-control') || '')) {
          const bytes = new Uint8Array(await photo.arrayBuffer());
          if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9) {
            available = true;
            break;
          }
        } else await photo.body?.cancel();
      } catch { /* Never include the requested URL in the error. */ }
    }
    ensure(available, 'Public photo check failed. Check API download and relay logs.');
  }
  if (health.status !== 'healthy') warn('Official sync status is ' + health.status + '. Check the operations panel.');
  return health.status;
}

async function retry(operation) {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt === 3) throw error;
      await sleep(10000 * (attempt + 1));
    }
  }
}

export async function release({live, firebase, verify, marker, report}) {
  const previous = await live();
  report('Previous Hosting version ' + previous.id);
  report('Starting Functions deployment. A failed batch can leave individual functions updated.');
  // Old queue consumers must not process newly produced closure events.
  for (const batch of [deliveryWorkers, functions]) {
    await firebase('deploy','--only',batch.map(f => 'functions:' + f).join(','));
  }
  report('Functions deployed. Applying Firestore and Storage restrictions before publishing Hosting.');
  await firebase('deploy','--only','firestore:rules,storage');
  report('Rules deployed. Keep these protections if Hosting is restored.');
  ensure((await live()).id === previous.id, 'Hosting changed during backend deployment. Review before retrying.');
  try {
    await firebase('deploy','--only','hosting','--message',marker);
    await verify();
    ensure((await live()).message === marker, 'Concurrent Hosting release detected');
  } catch (error) {
    const current = await live();
    if (current.id !== previous.id && current.message === marker) {
      report('Verification failed. Restoring Hosting version ' + previous.id);
      await firebase('hosting:clone',project + '@' + previous.id,project + ':live');
      ensure((await live()).id === previous.id, 'Hosting restoration could not be confirmed');
      report('Hosting restored. Review the deployed Functions separately.');
    } else {
      report('No automatic rollback. The live release is unchanged or belongs to another deployment.');
    }
    throw error;
  }
  report('Release completed. Functions, Hosting and security rules deployed.');
}

async function live() {
  const token = execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim();
  const url = 'https://firebasehosting.googleapis.com/v1beta1/projects/' + project + '/sites/' + project + '/channels/live';
  const response = await fetch(url,{headers:{Authorization:'Bearer ' + token},signal:AbortSignal.timeout(15000)});
  ensure(response.ok,'Cannot read current Hosting release, HTTP ' + response.status);
  const {release} = await response.json();
  const id = release?.version?.name?.match(/\/versions\/([\w-]+)$/)?.[1];
  ensure(id,'No restorable Hosting release found');
  return {id,message:release.message};
}

function firebase(...args) {
  const cli = resolve('node_modules/firebase-tools/lib/bin/firebase.js');
  const result = spawnSync(process.execPath,[cli,...args,'--project',project,'--non-interactive'],{stdio:'inherit'});
  ensure(result.status === 0, 'Firebase ' + args[0] + ' failed');
}

async function deploy() {
  const env = process.env;
  ensure(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REF === 'refs/heads/main' && /^[a-f0-9]{40}$/.test(env.GITHUB_SHA || ''), 'Production deploy requires main release workflow');
  const marker = ['MissingAlert',env.GITHUB_SHA,env.GITHUB_RUN_ID,env.GITHUB_RUN_ATTEMPT].join('-');
  const report = line => {
    console.log(line);
    appendFileSync(env.GITHUB_STEP_SUMMARY, '- ' + line + '\n');
  };
  const expectedEntry = readFileSync('frontend/build/portal-entry.js','utf8');
  const runtime = env.FUNCTIONS_RUNTIME_ENV || '';
  delete env.FUNCTIONS_RUNTIME_ENV;
  // GitHub masks the multiline secret as a whole. Also mask individual values
  // before invoking the CLI, which can include environment values in errors.
  for (const value of Object.values(validateRuntime(runtime))) {
    if (value && !['true','false'].includes(value)) {
      console.log('::add-mask::' + value.replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A'));
    }
  }
  writeFileSync('functions/.env',runtime,{flag:'wx',mode:0o600});
  try {
    await release({live,firebase,marker,report,verify:()=>retry(()=>smoke({
      expectedEntry,warn:message=>{console.warn('::warning::' + message);report(message);},
    }))});
  } finally { unlinkSync('functions/.env'); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  switch (process.argv[2]) {
    case 'check-targets': checkTargets(); break;
    case 'deploy': await deploy(); break;
    case 'monitor': {
      const status = await retry(()=>smoke({monitor:true}));
      ensure(status === 'healthy', 'Official sync requires attention. Check the operations panel.');
      console.log('Public routes and official sync are healthy.');
      break;
    }
    case 'smoke': console.log('Public release checks passed. Sync status',await retry(()=>smoke())); break;
    default: throw new Error('Expected check-targets, smoke, monitor or deploy');
  }
}
