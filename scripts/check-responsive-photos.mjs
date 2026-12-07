import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {chromium} from '@playwright/test';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const express = require('express');
const sharp = require('sharp');
const {registerCasePhotos} = require('./lib/casePublication');
const seo = require('./lib/missingPersonSeo');
const app = express();
let active = true;
const original = await sharp({create: {width: 900, height: 1200, channels: 3, background: '#35678a'}}).png().toBuffer();
const record = () => ({source: 'api', status: active ? 'active' : 'found', seoVisible: true,
  photo: 'https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=42'});
const db = {doc: path => path, getAll: async () => [{data: record}, {exists: false}]};
registerCasePhotos(app, db, async () => original);
const person = {id: '42', name: '예시', age: 40, gender: 'M', address: '서울특별시',
  missingDate: '2026-01-01', type: 'adult', description: '', updatedAt: new Date(),
  photo: '/api/public/case-photo/42'};
app.get('/list', (_, res) => res.send(seo.buildMissingPersonCollectionHtml({
  title: '목록', description: '검사', canonicalPath: '/missing', persons: [person],
})));
app.get('/detail', (_, res) => res.send(seo.buildMissingPersonHtml(person)));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch();
  for (const scale of [1, 2]) {
    const page = await browser.newPage({viewport: {width: 320, height: 640}, deviceScaleFactor: scale});
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const photos = [];
    page.on('response', response => {
      if (response.url().includes(person.photo)) photos.push(response);
    });
    await page.goto(origin + '/list');
    await page.locator('.person-card img').evaluate(img => img.decode());
    assert.equal(photos.length, 1);
    assert.equal(photos[0].url(), origin + person.photo + '?size=' + (scale === 1 ? 160 : 320));
    assert.equal(photos[0].headers()['content-type'], 'image/webp');
    await page.goto(origin + '/detail');
    await page.locator('.seo-photo').evaluate(img => img.decode());
    assert.deepEqual(photos.slice(1).map(r => r.url()), [origin + person.photo + '?size=320']);
    await page.locator('.seo-photo-link').click();
    await page.waitForURL(origin + person.photo);
    assert.equal((await sharp(await photos.at(-1).body()).metadata()).height, 960);
    await page.close();
  }
  const unavailable = await browser.newPage();
  await unavailable.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin + person.photo)) return route.fulfill({status:503,body:''});
    return url.startsWith(origin + '/') ? route.continue() : route.abort();
  });
  for (const path of ['/list','/detail']) {
    await unavailable.goto(origin + path);
    await unavailable.getByText('사진을 불러올 수 없습니다').waitFor({timeout:3000});
    assert.equal(await unavailable.locator('.seo-photo-link').count(), 0);
    if (path === '/list') assert.equal(await unavailable.locator('a.person-card').count(), 1);
  }
  await unavailable.close();
  active = false;
  for (const suffix of ['', '?size=160', '?size=320']) {
    assert.equal((await fetch(origin + person.photo + suffix)).status, 410);
  }
  console.log('Mobile 1x/2x selection, WebP, on-demand enlargement and withdrawal passed.');
} finally {
  await browser?.close();
  server.close();
}
