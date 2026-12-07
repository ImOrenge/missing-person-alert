import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const {JSDOM} = require('../frontend/node_modules/jsdom');
const express = require('../functions/node_modules/express');
const {servePublicHome, renderHomeSnapshot} = require('../functions/lib/publicHome');
const {hosting} = require('../firebase.json');
const metadata = require('../frontend/src/app-routing/public-metadata.json');
const asset = name => readFileSync(new URL('../frontend/build/' + name, import.meta.url), 'utf8');
const origin = 'https://missingalert.kr';
const person = {id:'fixture', name:'<img onerror=bad> $&', address:'서울특별시 강서구', clothes:'회색', missingDate:'2026-12-06T00:00:00Z', updatedAt:new Date('2026-12-06T01:00:00Z')};
const now = new Date('2026-12-07T00:00:00Z');
const summary = renderHomeSnapshot([person,{...person, missingDate:'2026-11-20T00:00:00Z'}, {...person, missingDate:null}], now);
assert.match(summary,/최근 7일 1건 · 최근 30일 2건/);
assert.match(summary,/서울특별시 3건/);
assert.equal(summary.match(/href="\/missing\/region\//g).length,17);
assert.match(renderHomeSnapshot([]),/공개 수색 중 0건/);
assert.ok(hosting.ignore.includes('index.html'));
assert.equal(hosting.rewrites.find(r=>r.source==='/').function.functionId,'api');
assert.equal(hosting.rewrites.at(-1).destination,'/app-shell.html');
assert.match(asset('app-shell.html'), /noindex,follow,noarchive/);
const app = express();
let unavailable = false;
app.get('/',servePublicHome(async()=>{if(unavailable) throw Error('offline'); return {persons:[person],checkedAt:now};}));
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
try {
  const url = 'http://127.0.0.1:' + server.address().port + '/?utm_source=test';
  const home = await fetch(url);
  assert.equal(home.status,200);
  assert.match(home.headers.get('cache-control'),/no-store/);
  const initial = await home.text();
  const sitemap = asset('sitemap.xml');
  for (const [route,meta] of Object.entries(metadata)) {
    const html = route==='/' ? initial : asset(hosting.rewrites.find(r=>r.source===route).destination.slice(1));
    const dom = new JSDOM(html,{url:origin+route});
    const doc = dom.window.document;
    assert.equal(doc.title,meta.title);
    assert.equal(doc.querySelectorAll('h1').length,1);
    assert.equal(doc.querySelector('h1').textContent,meta.heading);
    assert.equal(doc.querySelector('link[rel=canonical]').href,origin+route);
    assert.equal(doc.querySelector('meta[name=description]').content,meta.description);
    assert.equal(doc.querySelector('meta[property="og:url"]').content,origin+route);
    assert.equal(doc.querySelector('meta[property="og:title"]').content,meta.ogTitle || meta.title);
    assert.ok(!doc.querySelector('meta[name=robots]').content.includes('noindex'));
    assert.ok(sitemap.includes('<loc>'+origin+route+'</loc>'));
    JSON.parse(doc.querySelector('#public-page-schema').textContent);
    if(route==='/about/transparency'){
      for(const href of ['/missing/long-term','/participate','/privacy','/about/data']) {
        assert.ok(doc.querySelector('main a[href="' + href + '"]'));
      }
      assert.ok(doc.querySelector('#correction a[href^="mailto:"]'));
      assert.ok(doc.querySelector('#withdrawal'));
      assert.equal(hosting.rewrites.find(r=>r.source===route+'/').destination, '/landing-about-transparency.html');
    }
    if(route==='/statistics') assert.ok(doc.querySelectorAll('tbody tr').length>=5);
    if(route==='/'){
      assert.equal(doc.querySelector('a[href="/missing/fixture"]').textContent,person.name);
      assert.equal(doc.querySelector('[onerror]'),null);
      assert.ok(doc.querySelector('script[src="/portal-vitals.js"][defer][referrerpolicy="no-referrer"]'));
      assert.match(asset('portal-vitals.js'), /portal-vitals-lib\.js/);
      assert.match(asset('portal-vitals-lib.js'), /onINP/);
      assert.ok(doc.querySelector('script[src="/portal-entry.js"]'));
      vm.runInNewContext(asset('portal-entry.js'),{document:doc});
      for(const entry of JSON.parse(asset('asset-manifest.json')).entrypoints){
        assert.ok(doc.querySelector('[src="/'+entry+'"],[href="/'+entry+'"]'));
        asset(entry);
      }
    }
    dom.window.close();
  }
  unavailable=true;
  const failure=await fetch(url);
  assert.equal(failure.status,503);
  assert.doesNotMatch(await failure.text(),/공개 수색 중 0건|\/missing\/fixture/);
  console.log('Home HTTP, escaping, outage, React assets and prerendered routes passed.');
} finally { server.close(); }
