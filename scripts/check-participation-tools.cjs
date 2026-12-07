/* Local deterministic checks: node scripts/check-participation-tools.cjs http://127.0.0.1:4173
 * Read-only production checks: node scripts/check-participation-tools.cjs https://missingalert.kr
 * No export, print, share, copy or write actions. Production screenshots omit case content.
 */
const {chromium, expect} = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4173').origin;
const live = origin === 'https://missingalert.kr';
if (!live && !['localhost','127.0.0.1'].includes(new URL(origin).hostname)) throw Error('Use localhost or https://missingalert.kr');
const output = path.resolve('artifacts/fixes/tools', live ? 'live' : 'local');
const results = [];
const cases = Array.from({length:25}, (_,i) => ({
  id:'demo-'+i, name:'가상 사례 '+(i+1), age:'42', gender:'U', region:'서울특별시 중구',
  missingDate:'2010-05-01', photoUrl:null, isLong:true, features:[], href:'/missing',
  detailUrl:'/api/v2/display/case/demo-'+i+'?channel=spotlight',
}));
const lease = () => ({checkedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+90000).toISOString()});
async function routeRequest(route) {
  const request=route.request(), url=new URL(request.url()), key=url.pathname;
  const search=key==='/api/search/official-cases' && request.method()==='POST';
  if (request.method()!=='GET' && !search) return route.abort();
  if (live) {
    const official = search && ['missingalert.kr','api-oueta2xr6q-du.a.run.app'].includes(url.hostname) && url.protocol==='https:';
    const pageRead = url.origin===origin && (/^\/(participate|spotlight|display|flyer)$/.test(key)
      || /^\/(static|images|fonts)\//.test(key) || /\.(css|js|woff2|ico)$/.test(key)
      || key==='/api/config/ui' || key==='/api/v2/display/feed'
      || /^\/api\/v2\/display\/case\/[\w-]+\/(data|photo)$/.test(key));
    return official || pageRead ? route.continue() : route.abort();
  }
  if (search || key==='/api/v2/display/feed') {
    const params=search ? request.postDataJSON() : Object.fromEntries(url.searchParams);
    const page=Number(params.page), size=Number(params.size);
    return route.fulfill({json:{success:true,...lease(),state:'active',page,total:cases.length,
      items:cases.slice((page-1)*size,page*size),hasMore:page*size<cases.length}});
  }
  if (key.endsWith('/data') && key.startsWith('/api/v2/display/case/')) {
    const item=cases.find(c=>key.includes('/'+c.id+'/'));
    return route.fulfill({json:{...lease(),item:{...item,detailUrl:key.slice(0,-5)+'?channel=flyer'}}});
  }
  if (key.startsWith('/api/')) return route.fulfill({json:{success:true,schemaVersion:1,flags:{},items:[],list:[],totalCount:0,result:'00'}});
  return url.origin===origin ? route.continue() : route.abort();
}
async function run(browser,width,height) {
  const context=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,
    serviceWorkers:'block',acceptDownloads:false,locale:'ko-KR'});
  await context.route('**/*',routeRequest);
  const p=await context.newPage();
  p.setDefaultTimeout(9000);
  const visit=async route=>{
    await p.goto(origin+route,{waitUntil:'domcontentloaded'});
    if (!live) await p.addStyleTag({content:'.fixed.bottom-4.left-4.font-mono {display:none!important}'});
  };
  const snap=async (name,masks=[])=>p.screenshot({path:path.join(output,name+'-'+width+'.png'),
    mask:masks.map(selector=>p.locator(selector)),maskColor:'#36465b'});
  const check=async (name,task)=>{
    try { results.push({width,name,ok:true,...await task()}); }
    catch(error) {
      // Playwright diagnostics may contain personal data or case URLs.
      results.push({width,name,ok:false,error:live?'Check failed at '+error.stack?.split('\n').find(x=>x.includes('check-participation-tools.cjs:')):error.message.slice(0,450)});
    }
  };
  await check('participation',async()=>{
    await visit('/participate');
    const link=p.locator('nav[aria-label="시민 참여 도구"] a[href="/spotlight"]');
    await expect(link).toBeVisible();
    const box=await link.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y+box.height).toBeLessThan(height);
    expect(box.x+box.width).toBeLessThanOrEqual(width);
    await snap('tools',['img']);
    await link.click();
    await expect(p).toHaveURL(/\/spotlight$/);
    return {linkY:Math.round(box.y),linkHeight:box.height};
  });
  await check('spotlight',async()=>{
    await visit('/spotlight');
    const pages=p.locator('nav[aria-label="장기 실종자 목록 페이지"]');
    const top=p.locator('main p[role=status][tabindex="-1"]');
    const first=p.locator('main li a').first();
    let firstY;
    for(const [label,page] of [['다음',2],['이전',1]]) {
      await pages.getByRole('button',{name:label}).click();
      await expect(top).toContainText(page+'쪽');
      await expect(top).toBeFocused();
      await expect(first).toBeInViewport({ratio:1});
      const box=await first.boundingBox();
      expect(box.y).toBeGreaterThan(0);
      if(page===2){firstY=Math.round(box.y);await snap('spotlight',['main li','img']);}
    }
    return {firstY};
  });
  await check('flyer',async()=>{
    await visit('/flyer');
    const region=p.locator('main select').first();
    await region.selectOption('seoul');
    if(!live)await p.locator('main input[type=search]').fill('가상');
    await p.getByRole('button',{name:'공식 사건 찾기'}).click();
    if(!live)await p.locator('nav[aria-label="공식 사건 검색 결과 페이지"]').getByText('다음').click();
    const choices=p.locator('button[aria-label$="사건 선택"]');
    await expect(choices.first()).toBeVisible();
    const preview=p.locator('.ma-flyer-preview canvas');
    const rejectedPhotos=[];
    let completed=false, select;
    for(let i=0;i<Math.min(await choices.count(),live?5:1);i++){
      select=choices.nth(i);
      const label=await select.getAttribute('aria-label');
      let rejected=false;
      const observe=response=>{
        const url=new URL(response.url());
        if(url.pathname.endsWith('/photo')&&url.searchParams.get('channel')==='flyer'&&response.status()===410)rejected=true;
      };
      p.on('response',observe);
      await select.click();
      await expect.poll(async()=>rejected||await preview.isVisible(),{timeout:20000}).toBe(true);
      p.off('response',observe);
      if(rejected){
        // Only an explicit refusal can use another sample. Verify the blocked case too.
        await expect(p.locator('.ma-flyer-export')).toBeDisabled();
        await expect(preview).toHaveCount(0);
        rejectedPhotos.push(410);
      }else{
        await p.getByRole('button',{name:'SNS 이미지',exact:true}).click();
        await expect(p.locator('.ma-flyer-export')).toBeEnabled({timeout:20000});
        await expect(preview).toBeVisible();
        completed=true;
      }
      await p.getByRole('link',{name:'다른 사건 선택'}).click();
      await expect(region).toHaveValue('seoul');
      await expect(select).toBeFocused();
      await expect(select).toBeInViewport();
      expect(await select.getAttribute('aria-label')).toBe(label);
      if(completed)break;
    }
    expect(completed).toBe(true);
    if(!live) {
      await expect(p.locator('main input[type=search]')).toHaveValue('가상');
      await p.goForward();
      await expect(p.locator('.ma-flyer')).toBeVisible();
      await p.goBack();
      await expect(select).toBeFocused();
    }
    await region.scrollIntoViewIfNeeded();
    await snap('flyer-return',['main li:visible','img:visible','canvas:visible']);
    await p.getByRole('button',{name:'조건 초기화'}).click();
    await expect(region).toHaveValue('all');
    return {regionRestored:true,caseFocusRestored:true,rejectedPhotos};
  });
  await check('display',async()=>{
    await visit('/display?play=1');
    const board=p.locator('.ma-board');
    await expect(board.locator('article')).toBeVisible();
    await board.getByRole('button',{name:'일시 정지'}).click();
    const size=await board.evaluate(el=>({scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,
      scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,footerBottom:Math.round(el.querySelector('footer').getBoundingClientRect().bottom)}));
    await snap('display',['article','img']);
    expect(size.scrollHeight).toBeLessThanOrEqual(size.clientHeight+1);
    expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth);
    expect(size.footerBottom).toBeLessThanOrEqual(height);
    return size;
  });
  await context.close();
}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch();
  try {await Promise.all([[320,640],[390,844],[1280,800]].map(([w,h])=>run(browser,w,h)));}
  finally {await browser.close();}
  const summary=JSON.stringify({origin,checkedAt:new Date().toISOString(),results},null,2);
  await fs.writeFile(path.join(output,'results.json'),summary+'\n');
  console.log(summary);
  if(results.some(r=>!r.ok))process.exitCode=1;
})().catch(error=>{console.error(live?'Production check could not complete':error);process.exitCode=1;});
