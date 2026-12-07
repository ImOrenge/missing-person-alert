// The server-rendered official detail page shares the browser storage format in services/shareHistory.ts.
export const shareHistoryScript = `function rememberSharedCase(id,action,photo){
  try{
    if(localStorage.getItem('ma.shares.disabled')==='1'||!/^[a-zA-Z0-9_-]{1,200}$/.test(id))return;
    const key='ma.shares.v1',at=Date.now(),rows=JSON.parse(localStorage.getItem(key)||'[]');
    const recent=Array.isArray(rows)?rows.filter(row=>row&&row.at>at-90*86400000):[];
    localStorage.setItem(key,JSON.stringify([{id,action,at,photo:!!photo},...recent].slice(0,50)));
  }catch{}
}`;
