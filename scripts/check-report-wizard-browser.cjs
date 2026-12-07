/* Isolated Chromium check of the real wizard. Replace only external services and the address provider. */
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../frontend');
const dep = require('node:module').createRequire(path.join(root, 'package.json'));
const webpack = dep('webpack');
const tmp = path.join(root, 'node_modules/.cache/report-wizard-smoke');
async function bundle() {
  await fs.mkdir(tmp, { recursive: true });
  const mock = path.join(tmp, 'mock.js');
  await fs.writeFile(
    mock,
    `
    import React from 'react';
    export const getAuth=()=>({currentUser:{uid:'fixture'}});
    export const executeRecaptcha=async()=>'',loadRecaptchaScript=async()=>{};
    export const validateReportMedia=()=>{},waitForReportMediaDrafts=async()=>{},uploadReportMediaDrafts=async()=>[];
    export const createReportV2=async input=>{window.submission=input;return {receiptNumber:'TEST',displayStatus:'접수 완료',nextActions:[]}};
    export default function Location({onChange}){return React.createElement('button',{onClick:()=>onChange({lat:37,lng:127,address:'테스트 주소'})},'위치 선택')}
  `,
  );
  await fs.writeFile(
    path.join(tmp, 'entry.js'),
    `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import Wizard from 'wizard';
    createRoot(document.getElementById('root')).render(React.createElement(Wizard,{mediaEnabled:false,submissionEnabled:true,onComplete:()=>{}}));
  `,
  );
  const compiler = webpack({
    mode: 'development',
    devtool: false,
    context: root,
    entry: path.join(tmp, 'entry.js'),
    output: { path: tmp, filename: 'bundle.js' },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      alias: { wizard: path.join(root, 'src/features/reports/ReportWizard.tsx') },
    },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          use: {
            loader: dep.resolve('babel-loader'),
            options: {
              babelrc: false,
              configFile: false,
              presets: [dep.resolve('@babel/preset-typescript'), dep.resolve('@babel/preset-react')],
            },
          },
        },
      ],
    },
    plugins: [
      new webpack.DefinePlugin({ 'process.env.REACT_APP_API_URL': JSON.stringify('') }),
      new webpack.NormalModuleReplacementPlugin(
        /^(firebase\/auth|\.\.\/\.\.\/(utils\/recaptcha|services\/(reportingService|reportMediaService))|\.\/ReportLocationPicker)$/,
        mock,
      ),
    ],
  });
  try {
    await new Promise((resolve, reject) =>
      compiler.run((err, stats) =>
        err || stats.hasErrors() ? reject(err || Error(stats.toString('errors-only'))) : resolve(),
      ),
    );
  } finally {
    await new Promise((resolve) => compiler.close(resolve));
  }
  return fs.readFile(path.join(tmp, 'bundle.js'));
}
async function run() {
  const js = await bundle();
  const server = http.createServer((req, res) => {
    if (req.url === '/bundle.js') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(js);
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<main id="root"></main><script src="/bundle.js"></script>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(7000);
    page.on('dialog', (d) => d.accept());
    page.on('pageerror', (e) => console.error(e.message));
    const item = {
      id: 'case-test',
      name: '가상인물',
      region: '서울특별시',
      missingDate: '2020-01-01',
      age: 40,
      gender: 'M',
      features: ['파란 상의'],
      photoUrl: null,
      href: '/missing/case-test',
    };
    await page.route('**/api/search/official-cases', (route) =>
      route.fulfill({ json: { success: true, items: [item], total: 1, hasMore: false, page: 1 } }),
    );
    const click = (text) => page.getByRole('button', { name: text }).first().click();
    const saved = () => page.getByText('이 기기에 암호화해 저장했습니다.').waitFor();
    const open = () => page.locator('details').first().locator('summary').click();
    const password = () => page.locator('input[type=password]').fill('browser-fixture');
    await page.goto('http://127.0.0.1:' + server.address().port);
    await click(/가상인물.*사건 선택/);
    await page.getByText('선택한 사건을 확인해 주세요').waitFor();
    await click(/다음.*목격 정보/);
    await click('위치 선택');
    await click(/다음.*내용/);
    const description = '가상 테스트 목격 내용입니다. 파란 외투를 입고 있는 모습을 보았습니다.';
    await page.locator('textarea').fill(description);
    await page.locator('input[type=tel]').fill('01000000000');
    await open();
    await password();
    await click('암호화 및 자동 저장 시작');
    await saved();
    await page.locator('textarea').fill(description + ' 추가 기록');
    await saved();
    assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('가상 테스트'));
    await page.reload();
    await open();
    await password();
    await click('이어 쓰기');
    await page.getByText('선택한 사건을 확인해 주세요').waitFor();
    await click(/다음.*목격 정보/);
    await click(/다음.*내용/);
    assert.equal(await page.locator('textarea').inputValue(), description + ' 추가 기록');
    assert.equal(await page.locator('input[type=tel]').inputValue(), '');
    await click(/다음.*검토/);
    for (const box of await page.getByRole('checkbox').all()) {
      assert.equal(await box.isChecked(), false);
      await box.check();
    }
    await click('비공개로 제보 제출');
    await page.getByText('제보가 비공개로 접수되었습니다').waitFor();
    assert.equal(await page.evaluate(() => window.submission.caseId), item.id);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    console.log('Wizard selection, encrypted autosave, reload, restore, review, submission and cleanup passed');
  } finally {
    await browser?.close();
    server.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
