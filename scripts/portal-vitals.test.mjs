import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../frontend/public/portal-vitals.js', import.meta.url), 'utf8')
  .replace("import('/portal-vitals-lib.js')", 'Promise.resolve(library)');
async function browser({pathname = '/search', navigator = {}, disabled = false, width = 390} = {}) {
  const requests = [];
  const handlers = {};
  const listen = (name, callback) => { handlers[name] = callback; };
  const document = {visibilityState: 'visible', addEventListener: listen};
  const localStorage = {getItem: () => disabled ? '1' : null};
  vm.runInNewContext(script, {
    location: {pathname, search: '?q=private'}, navigator, localStorage, innerWidth: width,
    PerformanceObserver: class {}, window: {}, document, addEventListener: listen, setTimeout,
    library: {onLCP: fn => listen('LCP', fn), onINP: fn => listen('INP', fn), onCLS: fn => listen('CLS', fn)},
    fetch: async (url, options) => { requests.push({url, options}); },
  });
  await new Promise(resolve => setImmediate(resolve));
  return {requests, handlers, localStorage};
}

test('only viewport band and one grade per metric leave the device', async () => {
  const {requests, handlers} = await browser();
  const record = {name: 'LCP', rating: 'good', value: 1301, id: 'private', entries: [{url: 'private'}]};
  handlers.LCP(record);
  handlers.CLS({...record, name: 'CLS', rating: 'poor'});
  handlers.pagehide();
  handlers.LCP(record);
  handlers.pagehide();
  assert.equal(requests.length, 1);
  const [{url, options}] = requests;
  assert.equal(url, '/api/public/metrics/vitals');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.deepEqual(JSON.parse(options.body), {screen: 'small', grades: {LCP: 'good', CLS: 'poor'}});
});

test('privacy signals, private pages and revocation prevent sending', async () => {
  for (const options of [{navigator: {globalPrivacyControl: true}}, {navigator: {doNotTrack: '1'}},
    {disabled: true}, {pathname: '/admin'}, {pathname: '/profile'}]) {
    assert.deepEqual((await browser(options)).handlers, {});
  }
  const {requests, handlers, localStorage} = await browser({pathname: '/missing/example'});
  handlers.INP({name: 'INP', rating: 'good', id: 'private'});
  localStorage.getItem = () => '1';
  handlers.pagehide();
  assert.equal(requests.length, 0);
});
