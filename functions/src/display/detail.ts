/** No personal fields in HTML, metadata or history. Revalidate even on back/forward restore. */
export const detailHtml = (nonce: string) => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>공개 수색 정보 | MissingAlert</title>
<style>
body{margin:0;background:#f5f7fa;color:#173554;font:1.05rem/1.7 system-ui,sans-serif}
main{max-width:34rem;margin:4vh auto;padding:1.5rem;background:white}
img{display:block;max-width:100%;max-height:45vh;margin:auto}
a{color:#184576}#card a{display:block;background:#173554;color:white;padding:1rem;text-align:center}
small{color:#475569}
</style></head><body><main><a href="/">MissingAlert</a>
<p id="status" role="status">최신 공개 상태를 확인하고 있습니다.</p><section id="card"></section>
<small>경찰청 안전Dream 공개정보 기반 · 긴급한 경우 <a href="tel:112">112</a>로 신고해 주세요.</small>
</main><script nonce="${nonce}">
const card=document.getElementById('card'), message=document.getElementById('status');
let version=0, expiry, controller;
function clearCard(text){
  ++version; controller?.abort(); clearTimeout(expiry); card.replaceChildren(); message.textContent=text;
}
async function refresh(){
  if(document.hidden)return;
  controller?.abort(); controller=new AbortController();
  const token=++version, started=performance.now();
  const timeout=setTimeout(()=>{if(token===version)clearCard('정보를 다시 확인하고 있습니다.')},12000);
  try {
    const response=await fetch(location.pathname+'/data'+location.search,{cache:'no-store',signal:controller.signal});
    if(token!==version)return;
    if(response.status===410){clearCard('현재 공개되지 않는 정보입니다.');return}
    if(!response.ok)throw Error();
    const {item,checkedAt,expiresAt}=await response.json();
    if(token!==version)return;
    const ttl=Math.min(120000,Date.parse(expiresAt)-Date.parse(checkedAt))-(performance.now()-started);
    if(!(ttl>0))throw Error();
    clearTimeout(expiry);
    expiry=setTimeout(()=>clearCard('공개 상태를 다시 확인하고 있습니다.'),ttl);
    const title=document.createElement('h1'), info=document.createElement('p'), link=document.createElement('a');
    title.textContent=item.name+' 님';
    info.textContent=item.missingDate+' 실종 · '+item.region+(item.age?' · 실종 당시 '+item.age+'세':'');
    link.href='/reports/new?personId='+encodeURIComponent(item.id);link.textContent='이 사건에 목격 정보 제보하기';
    const nodes=[title,info];
    if(item.photoUrl){const img=new Image();img.alt='공개 사진';img.src=item.photoUrl;nodes.push(img)}
    card.replaceChildren(...nodes,link);message.textContent='공개 수색 정보';
  } catch {if(token===version)clearCard('정보를 확인할 수 없습니다. 잠시 후 다시 시도합니다.')}
  finally {clearTimeout(timeout)}
}
document.addEventListener('visibilitychange',()=>document.hidden?clearCard('공개 상태 확인 중'):refresh());
addEventListener('pagehide',()=>clearCard('공개 상태 확인 중'));
addEventListener('offline',()=>clearCard('연결이 끊겼습니다. 다시 연결되면 공개 상태를 확인합니다.'));
addEventListener('online',refresh);
addEventListener('pageshow',refresh);
setInterval(refresh,60000);
</script></body></html>`;
