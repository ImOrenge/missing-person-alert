/* Run after both builds with a local Firestore emulator. No production credentials or network required. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const fromFunctions = createRequire(path.resolve(__dirname, '../functions/package.json'));
const { chromium } = require('playwright');
const express = fromFunctions('express');
const admin = fromFunctions('firebase-admin');
const { registerDisplayAdmin } = fromFunctions('./lib/displayAdmin');
const sharp = fromFunctions('sharp');
const axios = fromFunctions('axios');
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
process.env.GCLOUD_PROJECT = 'demo-display';
process.env.FIREBASE_CONFIG = JSON.stringify({
  projectId: 'demo-display',
  storageBucket: 'demo-display.appspot.com',
});
const { api, renderSharePage } = fromFunctions('./lib/index');
const { SHARE_FALLBACK_IMAGE } = fromFunctions('./lib/share/sharePage');
const db = admin.firestore();
const build = path.resolve(__dirname, '../frontend', process.env.DISPLAY_BUILD || 'build');
const app = express();
const testAdmin = express();
testAdmin.use(express.json());
registerDisplayAdmin(testAdmin, db, (req, res, next) => {
  req.user = { uid: 'fixture', [req.get('role') || 'reportModerator']: true };
  next();
});
app.use('/test-only', testAdmin);
app.get('/share/:id', renderSharePage);
app.use((req, res, next) => (/^\/(api|embed)\//.test(req.path) ? api(req, res) : next()));
app.use(express.static(build));
app.get('*', (_req, res) => res.sendFile(path.join(build, 'index.html')));
async function run(origin) {
  const id = 'test123',
    name = '가상검증인물';
  const image = await sharp({ create: { width: 80, height: 100, channels: 3, background: '#407080' } })
    .png()
    .toBuffer();
  axios.get = async (url) => {
    assert.match(url, /imgView\.do\?msspsnIdntfccd=test123$/);
    return { data: image };
  };
  await db.doc('displayHolds/' + id).delete();
  await db.doc('displayControls/global').set({});
  await db
    .doc('syncMetadata/safe182MissingPersons')
    .set({ lastSnapshotComplete: true, lastCheckedAt: new Date(Date.now() - 1000) });
  await db
    .doc('missingPersons/' + id)
    .set({
      name,
      source: 'api',
      status: 'active',
      seoVisible: true,
      visibility: { public: true, shareable: true },
      ageAtMissing: 25,
      missingDate: '2001-01-02T00:00:00.000Z',
      location: { address: '서울특별시 종로구 비공개상세주소' },
      photo: 'https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=' + id,
    });
  const change = (target, value, role = 'systemAdmin', reason = 'fixture') =>
    fetch(origin + '/test-only/api/v2/admin/display', {
      method: 'POST',
      headers: { role, 'Content-Type': 'application/json' },
      body: JSON.stringify({ target, value, id, reason }),
    });
  const feed = async (channel) => {
    const res = await fetch(origin + '/api/v2/display/feed?channel=' + channel);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control'), /no-store/);
    const body = await res.json();
    assert.ok(!JSON.stringify(body).includes('비공개상세주소'));
    return body;
  };
  const flyerPhoto = async (enabled, inherited) => {
    const settings = await fetch(origin + '/test-only/api/v2/admin/display', { headers: { role: 'systemAdmin' } });
    assert.equal(settings.status, 200);
    const { controls, flyerPhotosInherited } = await settings.json();
    assert.equal(flyerPhotosInherited, inherited);
    assert.equal(controls.flyerPhotosEnabled, enabled);
    const data = await fetch(origin + '/api/v2/display/case/' + id + '/data?channel=flyer');
    assert.equal(data.status, 200);
    const { item } = await data.json();
    if (enabled) assert.match(item.photoUrl, /\/photo\?channel=flyer/);
    else assert.equal(item.photoUrl, null);
    const status = await fetch(origin + '/api/v2/shares/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [id] }),
    });
    assert.equal(status.status, 200);
    const [record] = (await status.json()).items;
    assert.equal(record.flyerAllowed, true);
    assert.equal(record.photoAllowed, enabled);
    return item.photoUrl;
  };
  assert.equal((await fetch(origin + '/api/v2/admin/display')).status, 401);
  assert.equal((await change('paused', true, 'reportModerator')).status, 403);
  assert.equal((await change('photosEnabled', true, 'privacyOfficer')).status, 403);
  assert.equal((await change('flyerPhotosEnabled', true, 'privacyOfficer')).status, 403);
  assert.equal((await change('flyerPhotosEnabled', true, 'reportModerator')).status, 403);
  assert.equal((await change('paused', true, 'systemAdmin', '')).status, 400);
  assert.equal((await feed('board')).state, 'photos-disabled');
  await flyerPhoto(false, true);
  assert.equal((await change('photosEnabled', true)).status, 200);
  await flyerPhoto(true, true);
  const [item] = (await feed('board')).items;
  assert.equal(item.name, name);
  assert.equal((await fetch(origin + item.photoUrl)).headers.get('content-type'), 'image/jpeg');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
    await context.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      if (u.pathname.startsWith('/api/') && !/^\/api\/v2\/(display\/|shares\/status|briefing)/.test(u.pathname))
        return route.fulfill({ json: { success: true, items: [], data: [] } });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', (err) => console.warn('Page error', err.message));
    const visible = async (selector) => page.locator(selector).first().waitFor();
    await page.goto(origin + '/spotlight');
    await visible('a[href*="/display/case/test123"]');
    await page.goto(origin + '/participate/widget');
    await visible('#widget-code');
    await page.frameLocator('iframe[title*="미리보기"]').locator('a[href*="/display/case/test123"]').waitFor();
    await page.goto(origin + '/display?play=1');
    await visible('img[src*="/test123/photo"]');
    await page.goto(origin + item.detailUrl);
    await visible('a[href*="personId=test123"]');
    assert.equal((await change('photosEnabled', false)).status, 200);
    assert.equal((await change('flyerPhotosEnabled', true)).status, 200);
    const flyerUrl = await flyerPhoto(true, false);
    const photo = await fetch(origin + flyerUrl);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get('content-type'), 'image/jpeg');
    assert.match(photo.headers.get('cache-control'), /no-store/);
    assert.equal((await feed('board')).state, 'photos-disabled');
    assert.equal((await fetch(origin + item.photoUrl)).status, 410);
    for (const channel of ['spotlight', 'widget']) assert.equal((await feed(channel)).items[0].photoUrl, null);
    const preview = await fetch(origin + '/share/' + id);
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get('cache-control'), /no-store/);
    const html = await preview.text();
    assert.ok(html.includes('property="og:image" content="' + SHARE_FALLBACK_IMAGE + '"'));
    assert.ok(html.includes('name="twitter:image" content="' + SHARE_FALLBACK_IMAGE + '"'));
    assert.doesNotMatch(html, /imgView\.do|channel=flyer/);
    await page.goto(origin + '/flyer?personId=test123');
    await visible('.ma-flyer-preview canvas');
    await page.getByRole('button', { name: 'SNS 이미지' }).click();
    const download = page.waitForEvent('download');
    await page.locator('.ma-flyer-export').click();
    assert.match((await download).suggestedFilename(), /\.png$/);
    await page.goto(origin + '/shares');
    await page.getByText(name, { exact: false }).first().waitFor();
    const history = await page.evaluate(() => localStorage.getItem('ma.shares.v1'));
    assert.equal(JSON.parse(history)[0].id, id);
    assert.equal(JSON.parse(history)[0].photo, true);
    assert.ok(!history.includes(name));
    await page.getByText(name + ' · 공개 중', { exact: true }).waitFor();
    assert.equal((await change('photosEnabled', true)).status, 200);
    assert.equal((await change('flyerPhotosEnabled', false, 'privacyOfficer')).status, 200);
    await flyerPhoto(false, false);
    assert.equal((await fetch(origin + flyerUrl)).status, 410);
    assert.equal((await fetch(origin + item.photoUrl)).status, 200);
    const publicPreview = await fetch(origin + '/share/' + id);
    assert.equal(publicPreview.status, 200);
    assert.match(await publicPreview.text(), /property="og:image" content="https:\/\/www\.safe182\.go\.kr\/api\/lcm\/imgView\.do/);
    await page.reload();
    await page.getByText('공유 중단 · 게시물을 정리해 주세요', { exact: true }).waitFor();
    await page.getByRole('button', { name: '게시물 정리 완료 표시', exact: true }).click();
    await page.getByText('정리 완료 · 되돌리기').waitFor();
    await page.goto(origin + '/accessibility');
    await visible('.ma-options input');
    for (const option of await page.locator('.ma-options input').all()) await option.check();
    await page.goto(origin + '/');
    await visible('html.ma-large.ma-contrast.ma-still .ma-simple-links');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(origin + '/accessibility');
    await page.getByText('기본 설정으로 복원').click();
    assert.equal(await page.locator('.ma-options input:checked').count(), 0);
    await page.goto(origin + '/');
    const region = page.getByLabel('브리핑 지역');
    await region.selectOption('seoul');
    await page.reload();
    await visible('[aria-labelledby="briefing-title"] dd');
    assert.equal(await region.inputValue(), 'seoul');
    assert.equal(await page.locator('[aria-labelledby="briefing-title"] dd').first().textContent(), '1건');
    await page.clock.install();
    await page.goto(origin + '/embed/region/seoul');
    await visible('#list a');
    assert.equal((await change('hold', true, 'privacyOfficer')).status, 200);
    await page.clock.fastForward(61000);
    await page.locator('#list a').waitFor({ state: 'detached' });
    for (const channel of ['spotlight', 'board', 'widget']) assert.equal((await feed(channel)).items.length, 0);
    for (const url of [item.detailUrl, item.photoUrl]) assert.equal((await fetch(origin + url)).status, 410);
    assert.equal((await change('hold', false)).status, 200);
    assert.equal((await change('widget', true)).status, 200);
    assert.equal((await feed('widget')).state, 'paused');
    assert.equal((await feed('spotlight')).items.length, 1);
    assert.equal((await change('paused', true)).status, 200);
    assert.equal((await feed('spotlight')).state, 'paused');
    assert.equal((await change('paused', false)).status, 200);
    assert.ok((await db.collection('admin_audit_logs').get()).size >= 6);
    await db.doc('syncMetadata/safe182MissingPersons').update({ lastSnapshotComplete: false });
    assert.equal((await fetch(origin + item.detailUrl)).status, 503);
    console.log('Display emulator and browser checks passed');
  } finally {
    await browser.close();
  }
}
const server = app.listen(0, '127.0.0.1', async () => {
  try {
    await run('http://127.0.0.1:' + server.address().port);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    server.close();
    server.closeAllConnections();
    await db.terminate();
  }
});
