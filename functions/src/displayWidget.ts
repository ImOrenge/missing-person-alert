export function renderWidget(
  region: {slug: string; name: string},
  origin: string,
  options: {nonce: string; feed?: unknown; theme?: unknown},
) {
  const feed =
    options.feed === "mixed" || options.feed === "long" || options.feed === "recent" ? options.feed : "latest";
  const dark = options.theme === "dark";
  const href = origin + (region.slug === "all" ? "/missing" : "/missing/region/" + region.slug);
  const query = new URLSearchParams({channel: "widget", region: region.slug, feed, size: "3"});
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,follow,noarchive"><title>${region.name} 공개 수색</title>
<style>
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui;color:${dark ? "#edf5ff" : "#182d46"};background:${dark ? "#122237" : "#fff"}}
main{border:1px solid #8192a566;padding:14px}h1{font-size:19px;margin:4px 0 10px}
a{color:inherit;display:block;padding:9px 0;border-top:1px solid #8192a555;text-underline-offset:3px}
a:focus-visible{outline:3px solid #4387dc}small{display:block}a span{float:right;font-size:13px}
.more{text-align:center;font-weight:bold}strong{color:${dark ? "#84ddca" : "#07665b"}}
</style></head><body><main><strong>MissingAlert · ${feed === "long" ? "장기 실종자" : "공개 정보"}</strong>
<h1>${region.name} 현재 공개 수색 <small id="count"></small></h1>
<div id="list">최신 정보를 확인하고 있습니다.</div><noscript>아래 링크에서 확인해 주세요.</noscript>
<a class="more" target="_blank" rel="noopener noreferrer" href="${href}">${region.name} 전체 정보 확인</a>
<small>경찰청 안전Dream 공개정보 기반 · 공식 기관 제휴·보증 표시는 아닙니다.</small></main>
<script nonce="${options.nonce}">
const list=document.getElementById('list'), count=document.getElementById('count');
let timer, expiry, request;
function clearRows(message='최신 정보를 다시 확인하고 있습니다.'){
  list.textContent=message;count.textContent='';
}
function stop(){
  clearTimeout(timer);clearTimeout(expiry);if(request)request.abort();request=undefined;clearRows();
}
async function refresh(){
  if(document.hidden)return;
  const current=new AbortController();request=current;
  const started=performance.now();
  const timeout=setTimeout(()=>current.abort(),15000);
  try{
    const response=await fetch('/api/v2/display/feed?${query}',{cache:'no-store',credentials:'omit',signal:current.signal});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(current!==request||current.signal.aborted||document.hidden)return;
    const ttl=Math.min(120000,Date.parse(data.expiresAt)-Date.parse(data.checkedAt))-(performance.now()-started);
    if(!(ttl>0))throw Error();
    clearRows(data.state==='paused'?'현재 게시가 중단되었습니다.':'표시할 공개 정보가 없습니다.');
    if(data.items.length){
      const links=data.items.map(item=>{
        const url=new URL(item.detailUrl,location.origin);
        if(url.origin!==location.origin||!url.pathname.startsWith('/api/v2/display/'))throw Error();
        const a=document.createElement('a'),date=document.createElement('span');
        a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
        date.textContent=item.missingDate;a.append(date,item.name+' 님 · '+item.region);return a;
      });
      list.replaceChildren(...links);count.textContent=data.total+'건';
    }
    clearTimeout(expiry);expiry=setTimeout(clearRows,ttl);
  }catch{if(current===request)clearRows();}
  finally{clearTimeout(timeout);if(current===request&&!document.hidden)timer=setTimeout(refresh,60000);}
}
function restart(){stop();if(!document.hidden)refresh();}
document.addEventListener('visibilitychange',restart);
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',restart);
window.addEventListener('offline',()=>{stop();clearRows();});
window.addEventListener('online',restart);
</script></body></html>`;
}
