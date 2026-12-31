// Markdown is the portable business record. A private IndexedDB snapshot tracks local edits.
const zRecordKey='zhixing-records-v2';
const zFixedKey='zhixing-fixed-records-v3';
function zFixedPath(kind,project=''){
  const label=kind==='todo'?'待办':'日程';
  return (project?project+'/':'')+'知行/'+label+'/'+label+'.md';
}
function zFixedRender(owner,f){
  const body=zRecordsRender(f.kind,f.data),head=zRecHeader(f.kind);
  const label=f.kind==='todo'?'待办':'日程';
  const home=f.project?zProjectHomeLink(owner,f.project):'';
  return zTaggedText((f.props||'')+head+(home?home+'\n':'')+body.slice(head.length),`${label}/${f.project?'项目':'全局'}`);
}
function zFixedRead(f,text){
  const front=zFrontmatter(text);
  if(front)text=front.body.replace(/^\n/,'');
  const head=zRecHeader(f.kind),tag=`#知行/${f.kind==='todo'?'待办':'日程'}/${f.project?'项目':'全局'}`;
  zAssert(text.startsWith(head),`${f.path} 不是知行记录，不会覆盖`);
  if(text.startsWith(head+tag)||text.startsWith(head+'[[')||text.startsWith(head+'[项目主页](')){
    const end=text.indexOf('\n',head.length),line=text.slice(head.length,end);
    const link=line.startsWith(tag+' · ')?line.slice(tag.length+3):line;
    zAssert(end>0&&(line===tag||/^\[\[[^\[\]\n]+\]\]$/.test(link)||/^\[项目主页\]\([^\n()]+\)$/.test(link)),`${f.path} 的分类行已改变，未覆盖`);
    text=head+text.slice(end+1);
  }
  return zRecordsRead(f.kind,text);
}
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
    zAssert(!row.readonly&&!prev?.readonly&&row.title.trim(),'只读或空标题不能写入');
    const fields=ZIcal.parse(ZIcal.encode(row,prev?.ics||''));
    // Stamp only verified inbound edits, not historical imports. Return the same times to the file and index.
    if(prev){
      row.updatedAt=Math.max(row.updatedAt||0,Date.now());
      if(row.done&&!prev.done&&!row.completedAt)row.completedAt=row.updatedAt;
    }
    const updated={...prev,...fields,...plan.metadata(row),...(row.kind==='todo'?zPlanTodo(row,prev,0):{}),createdAt:row.createdAt??prev?.createdAt??0,
      updatedAt:row.updatedAt??0,
      completedAt:row.completedAt??0,calendar:row.calendar,id:row.id,linked:row.linked,
      syncChangedAt:undefined,state:'local',rev:(prev?.rev||0)+1};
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
    try{this.state=this.load();zAssert(this.state&&Array.isArray(this.state.projects),'索引格式错误')}catch{this.state={invalid:true,projects:[]};this.message='本机数据设置异常，已暂停写入'}
  }
  load(){return this.owner.app.loadLocalStorage(zFixedKey)??{projects:[]}}
  status(){return {error:!!this.error,indexError:!!this.error&&this.message.includes('索引'),busy:!!(this.running||this.plan.busy),message:this.message||'等待自动核对',conflicts:this.details.length,details:this.details.slice(0,20)}}
  guard(rev){
    zAssert(!this.stopped&&!this.plan.busy&&!this.state.invalid&&!this.owner.ledger.running,'正在同步、清单核对中或设置不可用，请稍后重试');
    this.plan.guard();zAssert(this.plan.store.revision===rev&&zSame(this.state,this.load()),'数据已改变，请重新核对');
  }
  saveState(state){
    zAssert(!this.stopped&&zSame(this.load(),this.state),'数据设置已变化，请重新加载');
    this.owner.app.saveLocalStorage(zFixedKey,state);zAssert(zSame(this.load(),state),'数据设置保存失败');this.state=state;
  }
  start(){
    const v=this.vault;
    if(this.stopped||!v.read||!v.process||!v.create)return;
    const changed=(file,old)=>{
      if(zFixedLedger(file.path)||zFixedLedger(old)||this.owner.ledger.managed.has(file.path)||this.owner.options.projects.includes(file.path))this.schedule();
    };
    for(const key of ['create','modify','rename','delete']){
      const ref=v.on(key,changed);this.owner.register(()=>v.offref(ref));
    }
    this.unsubscribe=this.plan.subscribe(()=>{if(!this.plan.busy)this.schedule()});
    this.schedule();
  }
  stop(){this.stopped=true;this.unsubscribe?.();clearTimeout(this.timer)}
  schedule(){
    if(this.stopped)return;
    clearTimeout(this.timer);this.timer=setTimeout(()=>{
      if(this.running){this.again=true;return}
      if(!this.plan.busy)this.refresh().catch(()=>{/* run already surfaces the error */});
    },450);
  }
  async run(fn){
    zAssert(!this.running,'正在核对数据，请稍后再试');
    this.running=true;
    try{const result=await fn();this.error=false;return result}
    catch(e){
      const message=e.message||'数据操作失败，请检查存储及权限';
      if((!this.error||this.message!==message)&&!this.stopped)new Notice('知行：'+message,10000);
      this.error=true;
      this.message=message;throw e;
    }finally{this.running=false;if(this.again){this.again=false;this.schedule()}}
  }
  async refresh(){return this.run(()=>this.merge(false))}
  async reindex(){return this.run(()=>this.merge(true))}
  async restore(rows,categories){return this.run(async()=>{
    const rev=this.plan.store.revision;this.guard(rev);
    zAssert(Array.isArray(rows)&&(rows.length||categories?.length),'没有可恢复的记录或类别');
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
    const next=zRecordApply(this.plan,restored)??this.plan.store.rows;
    this.guard(rev);if(this.owner.healthArmed)zHealthSnapshot(this.owner,'追加恢复');
    this.plan.commit(next,0,categories);this.plan.notify();
      this.message='已追加 '+restored.length+' 条本地记录';return restored.length;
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
  async migrate(local){
    const old=this.owner.app.loadLocalStorage(zRecordKey),ledger=this.owner.ledger.state;
    zAssert(!ledger.invalid,'旧版数据状态异常，未迁移');
    if(old?.id&&old.enabled){
      const files=await this.readFiles(zRecordPaths(old.paths),false,local);
      const base=await zRecordIndex(old.id);
      zAssert(base.revision===old.revision&&this.plan.store.revision>=old.planRev,'旧版索引版本不符，保留原文件，请核对备份');
      const merged=zReconcile(base.rows.map(zBusiness),local,files.flatMap(f=>f.rows));
      zAssert(!merged.conflicts.length,'旧版文件与本机有冲突，未迁移，请核对原文件');
      return merged.rows;
    }
    if(ledger.enabled)await this.readFiles(zLedgerPaths,true,local);
    return local;
  }
  async merge(rebuild){
    const initial=!this.state.id,id=this.state.id||crypto.randomUUID();
    const plan=this.plan,rev=plan.store.revision;this.guard(rev);
    zAssert(this.vault.read&&this.vault.process&&this.vault.create,'当前 Obsidian 不支持安全读写');
    this.details=[];
    const originals=plan.items().filter(r=>r.state!=='deleted').map(zBusiness);
    const local=initial?await this.migrate(originals):originals;
    const options=this.owner.options,projects=new Set(options.projects),files=[];
    const valid=key=>zFolderPath(key)&&!/[\x00-\x1f:*?"<>|]/.test(key)&&Array.isArray(this.vault.getAbstractFileByPath(key)?.children);
    const roots=['',...[...projects].filter(valid)];
    for(const project of roots)for(const kind of ['todo','event']){
      const path=zFixedPath(kind,project),file=this.vault.getAbstractFileByPath(path);
      const f={kind,project,path,file,rows:[]};
      if(file){
        zAssert(file.path===path&&file.extension==='md'&&file.stat.size<=16000000,`${path} 路径冲突或文件过大`);
        f.raw=await this.vault.read(file);f.text=f.raw.replace(/\r\n/g,'\n');
        const front=zFrontmatter(f.text);
        if(front)f.props=front.open+front.yaml+front.close;
        f.rows=zFixedRead(f,f.text);
      }
      files.push(f);
    }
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
    // Removing a project from the dashboard must not delete its files or block unrelated work.
    const inactive=r=>!!r.project&&!roots.includes(r.project);
    const frozen=validBase?orderedBase.filter(inactive):[];
    const activeLocal=local.filter(r=>!inactive(r)),activeBase=validBase?orderedBase.filter(r=>!inactive(r)).map(zBusiness):[];
    if(validBase&&this.owner.healthArmed){
      const ids=new Set(plan.store.rows.map(r=>r.id)),uids=new Set(plan.store.rows.map(r=>JSON.stringify([r.calendar,r.uid])));
      zAssert(!activeBase.some(r=>!ids.has(r.id)&&!uids.has(JSON.stringify([r.calendar,r.uid]))),'本机记录缺失且没有删除标记，已保留文件，需核对本机回收站及备份。');
    }
    const {rows,conflicts}=zReconcile(activeBase,activeLocal,disk);
    const names=new Map([...disk,...local].map(r=>[r.id,r.title]));
    this.details=conflicts.map(c=>`${(names.get(c.id)||'未命名记录').slice(0,60)}（${c.id}）：${c.reason}`);
    zAssert(!this.details.length,`发现 ${this.details.length} 处差异，已停止写入。请在「备份与恢复」核对`);
    zAssert(!rows.some(inactive),'记录指向未登记或不可用的项目，请先核对项目目录');
    const held=new Set([...local.filter(inactive),...frozen].map(r=>r.id));
    zAssert(!rows.some(r=>held.has(r.id))&&!activeBase.some(r=>held.has(r.id)),'关联项目暂不可用，已保留原记录，请恢复项目后重试');
    if(!initial&&!validBase){
      const lookup=new Map(local.map(r=>[r.id,r]));
      zAssert(rows.length===local.length&&disk.length===local.length&&rows.every(r=>zSame(lookup.get(r.id),r)),'索引丢失且两侧不同，禁止覆盖；请先核对或从备份恢复');
    }
    const removed=new Set(plan.store.rows.filter(r=>r.state==='deleted').map(r=>JSON.stringify([r.calendar,r.uid])));
    zAssert(!rows.some(r=>removed.has(JSON.stringify([r.calendar,r.uid]))),'有相同标识的待删除记录，请先处理删除请求');
    const next=zRecordApply(plan,rows);
    const sorted=[...rows,...frozen].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    for(const f of files){
      const ids=new Map(f.rows.map(r=>[JSON.stringify([r.calendar,r.uid]),r.id]));
      const data=sorted.filter(r=>r.kind===f.kind&&(r.project||'')===f.project).map(r=>{
        const diskId=ids.get(JSON.stringify([r.calendar,r.uid]));
        return diskId?{...r,id:diskId}:r;
      }).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
      f.data=data;
      f.target=zFixedRender(this.owner,f);
      zAssert(zSame(zFixedRead(f,f.target),data),'写入前核验失败，已保留原文件');
      if(f.file)zAssert(f.file.path===f.path&&await this.vault.read(f.file)===f.raw,'编辑中，请稍后重新核对');
    }
    this.guard(rev);
    const targets=files.filter(f=>f.file||f.data.length);
    if(this.owner.healthArmed){
      if(next)zHealthBeforeCommit(this.owner,{...plan.store,rows:next});
      if(rebuild)zHealthSnapshot(this.owner,'重建索引');
    }
    // Publish destinations before removing a row from its previous scope.
    targets.sort((a,b)=>(b.data.length-b.rows.length)-(a.data.length-a.rows.length));
    for(const f of targets){
      this.guard(rev);
      zAssert(options===this.owner.options&&(!f.project||valid(f.project)),'项目目录已变化，请重新核对');
      if(!f.file){
        const parent=f.path.slice(0,f.path.lastIndexOf('/'));
        for(const dir of [parent.slice(0,parent.lastIndexOf('/')),parent]){
          zAssert(!f.project||valid(f.project),'项目目录已移动，请先核对');
          if(!this.vault.getAbstractFileByPath(dir)){this.guard(rev);await this.vault.createFolder(dir)}
          zAssert(Array.isArray(this.vault.getAbstractFileByPath(dir)?.children),`${dir} 与文件同名，未覆盖`);
        }
        this.guard(rev);f.file=await this.vault.create(f.path,f.target);
      }else if(!zSame(f.rows,f.data)||!zFrontmatter(f.text)||zFrontmatter(f.target).yaml!==zFrontmatter(f.text).yaml||zFrontmatter(f.target).body.split('\n').slice(0,7).join('\n')!==zFrontmatter(f.text).body.replace(/^\n/,'').split('\n').slice(0,7).join('\n')){
        await this.vault.process(f.file,current=>{
          this.guard(rev);zAssert(f.file.path===f.path&&current===f.raw,'编辑冲突，未覆盖原文');
          return f.raw.includes('\r\n')?f.target.replace(/\n/g,'\r\n'):f.target;
        });
      }else f.target=f.text;
    }
    for(const f of targets){
      zAssert(f.file.path===f.path&&(await this.vault.read(f.file)).replace(/\r\n/g,'\n')===f.target,'保存后内容有变化，请保留文件并重新核对');
      this.owner.ledger.managed.add(f.path);
    }
    this.guard(rev);
    if(next)plan.commit(next);
    try{
      const revision=validBase&&!rebuild&&zSame(zRecordStableRows(base.rows),zRecordStableRows(sorted))?base.revision:await zRecordIndex(id,{rows:sorted,expected:base.revision});
      const state={id,projects:roots.slice(1),revision,planRev:rev+Number(!!next)};
      if(!zSame(this.state,state))this.saveState(state);
      const offline=local.filter(inactive).length;
      this.message=`已核对 ${rows.length} 条记录 · ${new Date().toLocaleTimeString()}`+(offline?` · ${offline} 条未登记或不可用项目记录只保留本机修改`:'');
      if(offline&&this.offline!==offline)new Notice('知行：部分项目不可用，相关修改暂存本机，请核对项目目录。');this.offline=offline;
    }finally{if(next)plan.notify()}
  }
}
