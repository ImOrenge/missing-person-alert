// Local component smoke with production CSS, synthetic responses and no external requests.
// Run after npm --prefix frontend run build.
const {chromium} = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.join(__dirname,'..');
const styles = path.join(root,'build/static/css');
const files = fs.readdirSync(styles).filter(file => file.endsWith('.css'));
const css = files.map(file => fs.readFileSync(path.join(styles,file),'utf8')).join('\n');
assert.ok(css.includes('.gsc-panel'), 'Build the frontend first');

// Mount just the admin panel. Authentication and the backend are tested separately.
function moduleScript(file) {
  const source = fs.readFileSync(path.join(root,'src',file),'utf8');
  const js = ts.transpileModule(source,{fileName:file,compilerOptions:{
    jsx:ts.JsxEmit.React, module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020, esModuleInterop:true,
  }}).outputText;
  const name = path.basename(file,path.extname(file));
  return '(function(exports, require){' + js + '\n})(window.parts.' + name + '={}, id=>window.parts[id.split("/").pop()]);';
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1280]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<html lang="ko"><body><main id="app" style="padding:12px"></main></body></html>');
      await page.addStyleTag({content:css + 'html, body {height:auto !important; overflow:visible !important}'});
      for (const file of ['react/umd/react.production.min.js','react-dom/umd/react-dom.production.min.js']) {
        await page.addScriptTag({path:path.join(root,'node_modules',file)});
      }
      await page.evaluate(() => {
        const current = {clicks:240,impressions:12000,ctr:0.02,position:3.4};
        const previous = {clicks:80,impressions:8000,ctr:0.01,position:6.8};
        const pageRow = {current,previous,path:'/missing/region/seoul'};
        const report = {
          current:{start:'2026-11-24',end:'2026-11-30',totals:current},
          previous:{start:'2026-11-17',end:'2026-11-23',totals:previous},
          daily:[17,30,24,34,39,51,45].map((clicks,i) => ({...current,clicks,date:'2026-11-'+(24+i)})),
          pages:[pageRow], opportunities:[pageRow], queries:[{...current,query:'실종자 찾기'}],
          overlaps:[{query:'실종자 찾기',pages:[{...current,path:'/missing'},{...previous,path:'/missing/recent'}]}],
          regions:[{current,previous,slug:'seoul'}],
        };
        const dashboard = {configured:true,site:'sc-domain:example.org',lastSuccess:'2026-12-03T01:00:00Z',
          report,regionalActions:[{slug:'seoul',entries:33,subscriptions:2}]};
        window.parts = {react:window.React,apiClient:{
          get:async () => ({data:dashboard}),
          post:async path => ({data:path.endsWith('/inspect') ? {caseStatus:'withdrawn',verdict:'PASS',checkedAt:dashboard.lastSuccess} : {...dashboard,syncing:true}}),
        }};
      });
      for (const file of ['services/searchConsoleService.ts','features/display/regions.ts',
        ...['IndexInspection','SearchConsoleReport','SearchConsolePanel'].map(name=>'features/admin/seo/'+name+'.tsx')]) {
        await page.addScriptTag({content:moduleScript(file)});
      }
      await page.evaluate(() => window.ReactDOM.createRoot(document.querySelector('#app')).render(
        window.React.createElement(window.parts.SearchConsolePanel.default,{range:7,refresh:0})));
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
      await page.getByText('/missing/region/seoul',{exact:true}).waitFor();
      if (process.env.GSC_SCREEN_DIR) {
        fs.mkdirSync(process.env.GSC_SCREEN_DIR,{recursive:true});
        await page.screenshot({fullPage:true,path:path.join(process.env.GSC_SCREEN_DIR,'search-console-'+width+'.png')});
      }
      for (const name of ['페이지별 증감','클릭률 개선 후보','주요 검색어','검색어 중복','지역별 성과']) {
        await page.getByRole('button',{name,exact:true}).click();
        const active = page.getByRole('button',{name,exact:true,pressed:true});
        assert.notEqual(await active.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
        await fits();
      }
      await page.getByText(/지역 조회 33건/).waitFor();
      await page.getByLabel('사이트 경로').fill('/missing/42');
      await page.getByRole('button',{name:'색인 확인',exact:true}).click();
      await page.getByText(/색인에 남아 있을 수 있습니다/).waitFor();
      await fits();
      await page.getByRole('button',{name:'전체 기간 동기화'}).click();
      await page.getByText(/자동으로 갱신합니다/).waitFor();
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('Search Console panel passed at '+width+'px');
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode=1;});
