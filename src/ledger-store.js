// Old ledgers are read-only migration inputs, never destinations.
const zLedgerPaths={todo:'任务/任务.md',event:'日程/日程.md'};
const zLedgerKey='zhixing-ledger-device-v1';
function zFixedLedger(path){return /(?:^|\/)知行\/(?:日程\/日程|待办\/待办)\.md$/u.test(path)}
function zIsLedgerPath(path,owner){return zFixedLedger(path)||!!owner?.ledger?.managed.has(path)}
async function zLedgerDigest(text){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
class ZLedgerStore{
  constructor(owner){
    this.managed=new Set();
    try{
      this.state=owner.app.loadLocalStorage(zLedgerKey)||{enabled:false};
      for(const [kind,path] of Object.entries(zLedgerPaths))if(this.state[kind])this.managed.add(path);
      const legacy=owner.app.loadLocalStorage(zRecordKey);
      if(legacy?.id)for(const path of Object.values(zRecordPaths(legacy.paths)))this.managed.add(path);
    }catch{this.state={invalid:true}}
  }
}
