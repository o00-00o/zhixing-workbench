// Markdown is the portable business record. ZPlan is the device working copy and DAV outbox.
// A private, per-device IndexedDB snapshot is the last acknowledged merge ancestor.
const zRecordKey='zhixing-records-v2';
const zSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const zRecordKeyOf=row=>JSON.stringify([row.calendar,row.uid]);
function zRecordStableRows(rows){return rows.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)}
function zRecordPaths(input){
  const paths={};
  for(const kind of ['todo','event']){
    const path=input?.[kind];
    zAssert(typeof path==='string'&&path===path.trim()&&path.length<=220&&/\.md$/.test(path)&&!/[\\:*?"<>|\x00-\x1f#\[\]^]/.test(path)&&
      path.split('/').every(part=>part&&part.trim()===part&&!part.startsWith('.')&&!part.endsWith('.')&&!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)), '请填写库内 Markdown 文件路径，不支持隐藏目录或特殊字符');
    paths[kind]=path;
  }
  const [a,b]=Object.values(paths).map(p=>p.normalize('NFC').toLowerCase());
  zAssert(a!==b&&!a.startsWith(b+'/')&&!b.startsWith(a+'/'),'任务与日程路径不能相同或嵌套');return paths;
}
function zRecordOpen(id){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('zhixing-data-'+id,1);
    open.onupgradeneeded=()=>{
      const db=open.result;
      db.createObjectStore('meta');
      const rows=db.createObjectStore('rows',{keyPath:'id'});
      for(const field of ['kind','project','due','start'])rows.createIndex(field,field);
    };
    open.onerror=()=>reject(Error('无法打开本机数据索引'));
    open.onsuccess=()=>{const db=open.result;db.onversionchange=()=>db.close();resolve(db)};
  });
}
async function zRecordIndex(id,write){
  const db=await zRecordOpen(id);
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(['meta','rows'],write?'readwrite':'readonly');
    const store=tx.objectStore('rows'),meta=tx.objectStore('meta');
    const ver=meta.get('revision');let all;
    tx.onabort=()=>reject(Error('本机索引保存失败或版本已改变，请关闭重复窗口后重试'));
    if(write){
      ver.onsuccess=()=>{
        if((ver.result??0)!==write.expected){tx.abort();return}
        store.clear();for(const row of write.rows)store.add(row);
        meta.put(write.expected+1,'revision');
      };
    }else all=store.getAll();
    tx.oncomplete=()=>resolve(write?write.expected+1:{rows:all.result,revision:ver.result??0});
  })}finally{db.close()}
}
function zRecordApply(plan,merged){
  const old=new Map(plan.store.rows.map(r=>[r.id,r]));
  const changes=new Map();
  for(const row of merged){
    const prev=old.get(row.id);
    const before=prev&&zBusiness(prev);
    if(before&&zSame(before,row))continue;
    if(before&&zSame({...before,createdAt:row.createdAt,updatedAt:row.updatedAt,completedAt:row.completedAt},row)){
      changes.set(row.id,{...prev,createdAt:row.createdAt,updatedAt:row.updatedAt,completedAt:row.completedAt,rev:prev.rev+1});continue;
    }
    zAssert(!prev||!['deleted','conflict'].includes(prev.state),'该记录有删除或冲突请求，请先核对');
    zAssert(!row.readonly&&!prev?.readonly&&(!row.linked||prev?.linked)&&row.title.trim(),'只读、未绑定的远端记录或空标题不能写入');
    const fields=ZIcal.parse(ZIcal.encode(row,prev?.ics||''));
    // Stamp only verified inbound edits, not historical imports. Return the same times to the file and index.
    if(prev){
      row.updatedAt=Math.max(row.updatedAt||0,Date.now());
      if(row.done&&!prev.done&&!row.completedAt)row.completedAt=row.updatedAt;
    }
    const updated={...prev,...fields,...plan.metadata(row),createdAt:row.createdAt??prev?.createdAt??0,
      updatedAt:row.updatedAt??0,
      completedAt:row.completedAt??0,calendar:row.calendar,id:row.id,linked:row.linked,
      state:row.linked?(prev&&zContent(prev)===zContent(fields)?prev.state:'pending'):'local',rev:(prev?.rev||0)+1};
    zAssert(zSame(zBusiness(updated),row),'记录内容无法无损保存，请检查日期、标记、换行和标签');
    changes.set(row.id,updated);
  }
  if(!changes.size)return null;
  const next=plan.store.rows.map(r=>changes.get(r.id)||r);
  for(const r of changes.values())if(!old.has(r.id))next.push(r);
  zAssert(JSON.stringify({...plan.store,rows:next}).length<=1799980,'超过本机工作副本容量，未导入；请先缩小数据范围');
  return next;
}
class ZRecordStore{
  constructor(owner){
    this.owner=owner;this.plan=owner.plan;this.vault=owner.app.vault;
    this.details=[];this.message='';this.stopped=false;this.running=false;
    try{this.state=this.load();zRecordPaths(this.state.paths)}catch{this.state={paths:{...zLedgerPaths},invalid:true};this.message='本机数据设置异常，已暂停写入'}
  }
  load(){return this.owner.app.loadLocalStorage(zRecordKey)??{enabled:false,paths:{...zLedgerPaths}}}
  status(){return {enabled:!!this.state.enabled,paths:{...this.state.paths},busy:!!(this.running||this.plan.busy),message:this.message|| (this.state.enabled?'已启用 · 等待核对':'未启用'),conflicts:this.details.length,details:this.details.slice(0,20)}}
  guard(rev){
    zAssert(!this.stopped&&!this.plan.busy&&!this.state.invalid&&!this.owner.ledger.running,'正在同步、清单核对中或设置不可用，请稍后重试');
    this.plan.guard();zAssert(this.plan.store.revision===rev&&zSame(this.state,this.load()),'数据已改变，请重新核对');
  }
  saveState(state){
    zAssert(!this.stopped&&zSame(this.load(),this.state),'数据设置已变化，请重新加载');
    this.owner.app.saveLocalStorage(zRecordKey,state);zAssert(zSame(this.load(),state),'数据设置保存失败');this.state=state;
  }
  start(){
    const v=this.vault;
    if(this.stopped||!v.read||!v.process||!v.create)return;
    const changed=(file,old)=>{
      if(Object.values(this.state.paths).some(path=>path===file.path||path===old))this.schedule();
    };
    for(const key of ['create','modify','rename','delete']){
      const ref=v.on(key,changed);this.owner.register(()=>v.offref(ref));
    }
    this.unsubscribe=this.plan.subscribe(()=>{if(!this.plan.busy)this.schedule()});
    if(this.state.id){for(const path of Object.values(this.state.paths))this.owner.ledger.managed.add(path);this.schedule()}
  }
  stop(){this.stopped=true;this.unsubscribe?.();clearTimeout(this.timer)}
  schedule(){
    if(this.stopped||!this.state.enabled)return;
    clearTimeout(this.timer);this.timer=setTimeout(()=>{
      if(this.running){this.again=true;return}
      if(!this.plan.busy)this.refresh().catch(()=>{/* run already surfaces the error */});
    },450);
  }
  async run(fn){
    zAssert(!this.running,'正在核对数据，请稍后再试');
    this.running=true;
    try{return await fn()}
    catch(e){
      const message=e.message||'数据操作失败，请检查存储及权限';
      if(this.state.enabled&&this.message!==message&&!this.stopped)new Notice('知行数据中心：'+message,10000);
      this.message=message;throw e;
    }finally{this.running=false;if(this.again){this.again=false;this.schedule()}}
  }
  async enable(input){return this.run(async()=>{
    zAssert(!this.state.enabled,'请先暂停再切换目录');
    const paths=zRecordPaths(input);
    const reuse=this.state.id&&zSame(paths,this.state.paths);
    if(!reuse&&this.state.id)zAssert(!Object.values(paths).some(path=>Object.values(this.state.paths).includes(path)&&!this.vault.getAbstractFileByPath(path)),'已管理的文件缺失，请先还原文件');
    await this.merge(paths,reuse?this.state.id:crypto.randomUUID(),!reuse,false);
  })}
  async pause(){
    zAssert(!this.running&&!this.plan.busy,'操作中，稍后再暂停');this.saveState({...this.state,enabled:false});
    clearTimeout(this.timer);this.message='已暂停，原文件保留。';this.details=[];
  }
  async refresh(){return this.run(async()=>{
    zAssert(this.state.enabled,'请先启用 Markdown 数据源');await this.merge(this.state.paths,this.state.id,false,false);
  })}
  async reindex(){return this.run(async()=>{
    zAssert(this.state.enabled,'请先启用 Markdown 数据源');await this.merge(this.state.paths,this.state.id,false,true);
  })}
  async restore(rows){return this.run(async()=>{
    const rev=this.plan.store.revision;this.guard(rev);
    zAssert(Array.isArray(rows)&&rows.length,'没有可恢复的记录');
    const ids=new Set(),uids=new Set();
    for(const r of this.plan.store.rows){ids.add(r.id);uids.add(r.uid)}
    const restored=rows.map(raw=>{
      const r=zBusiness(raw);
      zAssert(!r.readonly&&!ids.has(r.id)&&!uids.has(r.uid),'只读记录或重复标识，整批未恢复');
      ids.add(r.id);uids.add(r.uid);return {...r,linked:false};
    });
    for(const kind of ['todo','event']){
      const subset=restored.filter(r=>r.kind===kind).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));zAssert(zSame(zRecordsRead(kind,zRecordsRender(kind,subset)),subset),'备份格式异常');
    }
    const next=zRecordApply(this.plan,restored);this.guard(rev);this.plan.commit(next);this.plan.notify();
    this.message='已追加 '+restored.length+' 条本地记录，未绑定 CalDAV';return restored.length;
  })}
  async readFiles(paths,initial,local){
    const files=[];
    for(const [kind,path] of Object.entries(paths)){
      const file=this.vault.getAbstractFileByPath(path);
      if(!file){zAssert(initial,`${path} 已移动，请恢复原文件`);files.push({path,kind,rows:[]});continue}
      zAssert(file.path===path&&file.extension==='md'&&!(file.stat?.size>16000000),'路径大小写不符、格式异常或文件过大');
      const raw=await this.vault.read(file),text=raw.replace(/\r\n/g,'\n');
      const v1=text.startsWith(`<!-- zhixing-ledger:v1:${kind} -->`);
      let rows;
      if(v1){
        rows=local.filter(r=>r.kind===kind).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
        zAssert(initial&&path===zLedgerPaths[kind]&&this.owner.ledger.state[kind]===await zLedgerDigest(text)&&zLedgerRender(kind,rows)===text,'旧总表与本机不一致，请先回到维护设备核对');
      }else{
        zAssert(text.startsWith(`<!-- zhixing-ledger:v2:${kind} -->`),`${path} 不是知行数据文件，不会覆盖`);
        rows=zRecordsRead(kind,text);
      }
      files.push({path,kind,file,rows,raw,text,v1});
    }
    return files;
  }
  async merge(paths,id,initial,rebuild){
    const plan=this.plan,rev=plan.store.revision;this.guard(rev);
    zAssert(this.vault.read&&this.vault.process&&this.vault.create,'当前 Obsidian 不支持安全读写');
    zAssert(!plan.store.rows.some(r=>r.state==='conflict'),'请先在 CalDAV 管理中解决同步冲突');
    this.details=[];
    const local=plan.items().filter(r=>r.state!=='deleted').map(zBusiness);
    const files=await this.readFiles(paths,initial,local);
    const disk=files.flatMap(f=>f.rows);
    const base=await zRecordIndex(id);
    this.guard(rev);
    if(!initial){
      zAssert(rev>=this.state.planRev,'检测到本机数据回退，保留文件，请先核对备份');
      zAssert(base.revision===this.state.revision||rebuild,'本机索引缺失或版本不一致，请先备份后重建索引');
    }
    const validBase=!initial&&base.revision===this.state.revision;
    const diskOrder=new Map(disk.map((row,index)=>[zRecordKeyOf(row),index]));
    const orderedBase=base.rows.slice().sort((a,b)=>(diskOrder.get(zRecordKeyOf(a))??Number.MAX_SAFE_INTEGER)-(diskOrder.get(zRecordKeyOf(b))??Number.MAX_SAFE_INTEGER));
    const {rows,conflicts}=zReconcile(validBase?orderedBase:[],local,disk);
    const names=new Map([...disk,...local].map(r=>[r.id,r.title]));
    this.details=conflicts.map(c=>`${(names.get(c.id)||'未命名记录').slice(0,60)}（${c.id}）：${c.reason}`);
    zAssert(!this.details.length,`发现 ${this.details.length} 处差异，已停止写入。请在数据中心核对`);
    if(!initial&&!validBase){
      const lookup=new Map(local.map(r=>[r.id,r]));
      zAssert(rows.length===local.length&&disk.length===local.length&&rows.every(r=>zSame(lookup.get(r.id),r)),'索引丢失且两侧不同，禁止覆盖；请先核对或从备份恢复');
    }
    const removed=new Set(plan.store.rows.filter(r=>r.state==='deleted').map(r=>JSON.stringify([r.calendar,r.uid])));
    zAssert(!rows.some(r=>removed.has(JSON.stringify([r.calendar,r.uid]))),'有相同标识的待删除记录，请先处理删除请求');
    const next=zRecordApply(plan,rows);
    const sorted=rows.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    for(const f of files){
      // The persisted identity of a shared linked row is independent of this device's DAV cache id.
      const ids=new Map(f.rows.filter(r=>r.linked).map(r=>[JSON.stringify([r.calendar,r.uid]),r.id]));
      const data=sorted.filter(r=>r.kind===f.kind).map(r=>{
        const diskId=r.linked&&ids.get(JSON.stringify([r.calendar,r.uid]));
        return diskId?{...r,id:diskId}:r;
      }).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
      f.data=data;
      f.target=zRecordsRender(f.kind,data);
      zAssert(zSame(zRecordsRead(f.kind,f.target),data),'写入前核验失败，已保留原文件');
      if(f.file)zAssert(f.file.path===f.path&&await this.vault.read(f.file)===f.raw,'编辑中，请稍后重新核对');
    }
    this.guard(rev);
    for(const f of files){
      this.guard(rev);
      if(f.v1){
        const backup=await this.vault.create(f.path.slice(0,-3)+'.v1-'+crypto.randomUUID()+'.md',f.raw);
        zAssert(await this.vault.read(backup)===f.raw,'旧总表备份未通过校验，已停止升级');
      }
    }
    this.guard(rev);
    if(initial&&this.owner.ledger.state.enabled)this.owner.ledger.persist({...this.owner.ledger.state,enabled:false});
    for(const f of files){
      this.guard(rev);
      if(!f.file){
        const parts=f.path.split('/');parts.pop();let dir='';
        for(const part of parts){
          dir=dir?dir+'/'+part:part;
          if(!this.vault.getAbstractFileByPath(dir)){this.guard(rev);await this.vault.createFolder(dir)}
        }
        this.guard(rev);f.file=await this.vault.create(f.path,f.target);
      }else if(!zSame(f.rows,f.data)||f.v1){
        await this.vault.process(f.file,current=>{
          this.guard(rev);zAssert(f.file.path===f.path&&current===f.raw,'编辑冲突，未覆盖原文');
          return f.raw.includes('\r\n')?f.target.replace(/\n/g,'\r\n'):f.target;
        });
      }else f.target=f.text;
    }
    for(const f of files){
      zAssert(f.file.path===f.path&&(await this.vault.read(f.file)).replace(/\r\n/g,'\n')===f.target,'保存后内容有变化，请保留文件并重新核对');
      this.owner.ledger.managed.add(f.path);
    }
    this.guard(rev);
    if(next)plan.commit(next);
    try{
      const revision=validBase&&!rebuild&&zSame(zRecordStableRows(base.rows),zRecordStableRows(sorted))?base.revision:await zRecordIndex(id,{rows:sorted,expected:base.revision});
      const state={id,enabled:true,paths,revision,planRev:rev+Number(!!next)};
      if(!zSame(this.state,state))this.saveState(state);
      this.message=`已核对 ${rows.length} 条记录 · ${new Date().toLocaleTimeString()}`;
    }finally{if(next)plan.notify()}
  }
}
