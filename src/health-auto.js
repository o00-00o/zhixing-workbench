// Optional local daily snapshots. This module never schedules OS jobs.
const zHealthAutoKey='zhixing-health-auto-v1';
const zHealthAutoDay=86400000;
const zHealthAutoPath=/^知行\/备份\/知行-自动-(\d{8})-(\d{6})-([a-z0-9-]{8,64})\.json$/;
function zHealthVaultKey(owner){return owner.app.vault.getName?.()||'vault'}
function zHealthAutoState(owner){return owner.app.loadLocalStorage(zHealthAutoKey)||{enabled:{},last:{},owned:{}}}

/** @param {object} owner @returns {boolean} */
function zHealthAutoEnabled(owner){
  try{return zHealthAutoState(owner).enabled[zHealthVaultKey(owner)]===true}catch{return false}
}
/** @param {object} owner @param {boolean} enabled @returns {void} */
function zHealthSetAuto(owner,enabled){
  if(typeof enabled!=='boolean')throw Error('自动备份开关无效');
  const state=zHealthAutoState(owner),key=zHealthVaultKey(owner);
  state.enabled={...state.enabled,[key]:enabled};owner.app.saveLocalStorage(zHealthAutoKey,state);
  if(enabled)zHealthStartAuto(owner);else owner.zHealthAutoStop?.();
}
/** @param {object} owner @returns {string} */
function zHealthAutoRisk(owner){
  try{const risk=zHealthRisk(owner);if(risk)return risk}catch{return '健康检查不可用，自动备份已暂停'}
  try{
    const status=owner.records?.status?.();
    if(!status)return '记录核对状态不可用';
    if(status.busy)return '记录正在核对，自动备份已暂停';
    if(status.error)return '记录核对异常，自动备份已暂停';
    if(status.conflicts)return '记录存在冲突，自动备份已暂停';
    if(owner.plan?.busy)return '记录仍在变更，自动备份已暂停';
    return '';
  }catch{return '无法确认记录状态，自动备份已暂停'}
}
function zHealthToday(now){return new Date(now+8*60*60*1000).toISOString().slice(0,10).replaceAll('-','')}
function zHealthStamp(now){return new Date(now+8*60*60*1000).toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','-')}
function zHealthSetLast(owner,day){
  const state=zHealthAutoState(owner),key=zHealthVaultKey(owner);
  state.last={...state.last,[key]:day};owner.app.saveLocalStorage(zHealthAutoKey,state);
}
/** Save a verified copy, or return an empty string when its payload is unchanged. @param {object} owner @param {boolean} [auto=false] @returns {Promise<string>} */
async function zHealthSave(owner,auto=false){
  if(owner.zHealthAutoSaving)throw Error('备份正在进行，请稍后重试');
  const generation=owner.zHealthAutoGeneration;
  const cancelled=()=>owner.plan?.closed||auto&&(!zHealthAutoEnabled(owner)||generation!==owner.zHealthAutoGeneration);
  if(owner.plan?.unavailable||owner.plan?.healthBlocked)throw Error('本机记录未能完整加载，未生成备份。');
  if(auto&&zHealthAutoRisk(owner))return '';
  owner.zHealthAutoSaving=true;
  try{
    const data=zHealthPayload(owner);
    const rows=JSON.stringify({categories:data.categories,rows:data.rows,boards:data.boards,pins:data.pins,projects:data.projects});
    if(auto){
      const state=zHealthAutoState(owner),owned=state.owned?.[zHealthVaultKey(owner)]||[];
      const previous=owned.at(-1);
      if(previous){
        try{
          const file=owner.app.vault.getAbstractFileByPath(previous.path);
          if(file&&file.stat?.mtime===previous.mtime&&file.stat?.size===previous.size&&file.stat?.ctime===previous.ctime){
            const text=await owner.app.vault.read(file);
            if(await zHealthHash(text)===previous.hash){
              const prior=await zHealthVerify(owner,text);
              if(JSON.stringify({categories:prior.categories,rows:prior.rows,boards:prior.boards,pins:prior.pins,projects:prior.projects})===rows)return '';
            }
          }
        }catch{/* Damaged or changed files cannot suppress a new snapshot. */}
      }
    }
    const text=await zHealthEncode(data);
    if(typeof text!=='string'||!text)throw Error('备份编码失败');
    const verified=await zHealthVerify(owner,text);
    if(!verified)throw Error('备份校验失败');
    if(cancelled())return '';
    if(auto&&zHealthAutoRisk(owner))return '';
    const vault=owner.app.vault,dir='知行/备份';
    for(const folder of ['知行',dir]){if(cancelled())return '';if(!vault.getAbstractFileByPath(folder))await vault.createFolder(folder)}
    const now=Date.now(),stamp=zHealthStamp(now),token=crypto.randomUUID();
    const path=`${dir}/知行-${auto?'自动-':''}${stamp}-${token}.json`;
    if(vault.getAbstractFileByPath(path))throw Error('备份文件名重复，未覆盖');
    if(cancelled())return '';
    const file=await vault.create(path,text);
    if(cancelled())return '';
    if(file.path!==path||vault.getAbstractFileByPath(path)!==file)throw Error('备份文件身份无法确认');
    const roundtrip=await vault.read(file);
    if(cancelled())return '';
    if(roundtrip!==text)throw Error('备份文件写入后未通过校验');
    const roundtripData=await zHealthVerify(owner,roundtrip);
    if(cancelled())return '';
    if(!roundtripData)throw Error('备份文件写入后未通过校验');
    if(auto){
      const hash=await zHealthHash(roundtrip);
      if(cancelled()||file.path!==path||vault.getAbstractFileByPath(path)!==file)return '';
      const state=zHealthAutoState(owner),key=zHealthVaultKey(owner),owned=state.owned?.[key]||[];
      state.owned={...state.owned,[key]:[...owned,{path,hash,mtime:file.stat?.mtime,size:file.stat?.size,ctime:file.stat?.ctime}].slice(-300)};
      owner.app.saveLocalStorage(zHealthAutoKey,state);
    }
    if(auto)await zHealthAutoPrune(owner);
    return path;
  }finally{owner.zHealthAutoSaving=false}
}
async function zHealthHash(text){
  const bytes=new TextEncoder().encode(text),digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
}
function zHealthDateMatch(path){
  const m=zHealthAutoPath.exec(path);if(!m)return null;
  const date=`${m[1].slice(0,4)}-${m[1].slice(4,6)}-${m[1].slice(6,8)}T${m[2].slice(0,2)}:${m[2].slice(2,4)}:${m[2].slice(4,6)}+08:00`;
  const time=Date.parse(date);return Number.isFinite(time)?{time,day:m[1]}:null;
}
async function zHealthAutoPrune(owner){
  const vault=owner.app.vault,state=zHealthAutoState(owner),key=zHealthVaultKey(owner),owned=state.owned?.[key]||[];
  const generation=owner.zHealthAutoGeneration;
  const safe=()=>!owner.plan?.closed&&zHealthAutoEnabled(owner)&&generation===owner.zHealthAutoGeneration&&!zHealthAutoRisk(owner);
  const files=owned.map(entry=>({entry,file:vault.getAbstractFileByPath(entry.path),match:zHealthDateMatch(entry.path)})).filter(item=>item.file&&item.match);
  files.sort((a,b)=>b.match.time-a.match.time);
  const keep=new Set(),eligible=new Set(),days=new Set(),weeks=new Set(),months=new Set(),now=Date.now();
  for(const {entry,file,match} of files){
    if(!safe()||!entry.path||file.path!==entry.path||vault.getAbstractFileByPath(entry.path)!==file||![entry.mtime,entry.size,entry.ctime].every(Number.isFinite)||file.stat?.mtime!==entry.mtime||file.stat?.size!==entry.size||file.stat?.ctime!==entry.ctime)continue;
    let text,data;try{text=await vault.read(file);if(await zHealthHash(text)!==entry.hash)continue;data=await zHealthVerify(owner,text)}catch{continue}
    if(!data||!safe()||file.path!==entry.path)continue;
    const age=Math.floor((now-match.time)/zHealthAutoDay);
    if(age<0)continue;
    const week=Math.floor(age/7),month=Math.floor(age/30);
    if(age<7&&!days.has(match.day)){keep.add(file.path);days.add(match.day)}
    else if(age<28&&!weeks.has(week)){keep.add(file.path);weeks.add(week)}
    else if(age<180&&!months.has(month)){keep.add(file.path);months.add(month)}
    else eligible.add(entry.path);
  }
  if(!keep.has(owned.at(-1)?.path))return;
  for(const {entry,file,match} of files){
    if(!eligible.has(entry.path)||keep.has(file.path)||!safe())continue;
    try{
      const current=vault.getAbstractFileByPath(file.path);
      if(!entry.path||file.path!==entry.path||current!==file||![entry.mtime,entry.size,entry.ctime].every(Number.isFinite)||file.stat?.mtime!==entry.mtime||file.stat?.size!==entry.size||file.stat?.ctime!==entry.ctime)continue;
      const text=await vault.read(file),hash=await zHealthHash(text),data=await zHealthVerify(owner,text);
      if(hash!==entry.hash||!data||!safe())continue;
      const fresh=vault.getAbstractFileByPath(entry.path);
      if(fresh===file&&file.path===entry.path&&file.stat?.mtime===entry.mtime&&file.stat?.size===entry.size&&file.stat?.ctime===entry.ctime&&typeof vault.trash==='function')await vault.trash(file,false);
    }catch{/* An unverified or changed file stays in place. */}
  }
}
/** Start local daily checks and immediately catch up a missed day. @param {object} owner @returns {void} */
function zHealthStartAuto(owner){
  owner.zHealthAutoStop?.();
  if(!zHealthAutoEnabled(owner))return;
  let stopped=false,running=false,timer,nextAttempt=0;
  owner.zHealthAutoGeneration=(owner.zHealthAutoGeneration||0)+1;
  const generation=owner.zHealthAutoGeneration;
  const stop=()=>{stopped=true;owner.zHealthAutoGeneration++;clearTimeout(timer);if(owner.zHealthAutoStop===stop)delete owner.zHealthAutoStop};
  owner.zHealthAutoStop=stop;
  owner.register?.(stop);
  const run=async()=>{
    if(stopped||running||!zHealthAutoEnabled(owner))return;
    running=true;
    try{
      const today=zHealthToday(Date.now()),saved=zHealthAutoState(owner),last=saved.last?.[zHealthVaultKey(owner)];
      if(last!==today&&Date.now()>=nextAttempt&&!zHealthAutoRisk(owner)){
        owner.zHealthAutoGeneration=generation;
        const path=await zHealthSave(owner,true);
        if(stopped||generation!==owner.zHealthAutoGeneration)return;
        if(path||!zHealthAutoRisk(owner))zHealthSetLast(owner,today);
      }
    }catch(error){nextAttempt=Date.now()+6*60*60*1000;if(!stopped&&generation===owner.zHealthAutoGeneration)new Notice('知行自动备份暂停：'+(error?.message||'备份失败'))}
    finally{running=false;if(!stopped)timer=setTimeout(run,60*1000)}
  };
  void run();
}
