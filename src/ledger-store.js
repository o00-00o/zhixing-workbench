// A single designated device publishes readable ledgers. Other devices only read them.
const zLedgerPaths={todo:'任务/任务.md',event:'日程/日程.md'};
const zLedgerKey='zhixing-ledger-device-v1';
function zIsLedgerPath(path,owner){return !!owner?.ledger?.managed.has(path)}
async function zLedgerDigest(text){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
class ZLedgerStore{
  constructor(owner){
    this.owner=owner;this.plan=owner.plan;this.vault=owner.app.vault;
    this.managed=new Set();this.state=this.load();this.error='';this.stopped=false;
  }
  load(){
    try{return this.owner.app.loadLocalStorage(zLedgerKey)||{enabled:false}}
    catch{return {enabled:false,invalid:true}}
  }
  persist(next){
    zAssert(!this.stopped&&JSON.stringify(this.load())===JSON.stringify(this.state),'本机设置已变化，请重新加载插件');
    this.owner.app.saveLocalStorage(zLedgerKey,next);
    zAssert(JSON.stringify(this.load())===JSON.stringify(next),'清单设置未保存');this.state=next;
  }
  start(){
    const v=this.vault;
    if(this.owner.records?.state.id||this.stopped||!v.read||!v.process||!v.create)return;
    const change=(file,old)=>{
      if(Object.values(zLedgerPaths).some(p=>p===file.path||p===old))this.schedule();
    };
    for(const key of ['create','modify','rename','delete']){
      const ref=v.on(key,change);this.owner.register(()=>v.offref(ref));
    }
    this.unsubscribe=this.plan.subscribe(()=>{if(this.state.enabled&&!this.plan.busy)this.schedule()});
    this.refresh();
  }
  stop(){this.stopped=true;clearTimeout(this.timer);this.unsubscribe?.()}
  schedule(){
    if(this.stopped)return;
    clearTimeout(this.timer);this.timer=setTimeout(()=>this.refresh(),320);
  }
  async refresh(){
    if(this.stopped)return;
    if(this.running){this.again=true;return}
    this.running=true;
    try{
      const files=[];
      for(const [kind,path] of Object.entries(zLedgerPaths)){
        const file=this.vault.getAbstractFileByPath(path);
        const raw=file?.extension==='md'?await this.vault.read(file):null;
        const text=raw?.replace(/\r\n/g,'\n');
        if(text?.startsWith(`<!-- zhixing-ledger:v1:${kind} -->`)||text?.startsWith(`<!-- zhixing-ledger:v2:${kind} -->`)||this.state[kind])this.managed.add(path);
        else this.managed.delete(path);
        files.push({kind,path,file,raw,text});
      }
      if(this.owner.records?.state.enabled||this.stopped||!this.state.enabled||this.plan.busy)return;
      await this.publish(files);this.error='';
    }catch(e){
      const msg='知行总表暂停更新：'+(e.message||'请检查文件权限和内容');
      if(!this.stopped&&this.state.enabled&&msg!==this.error)new Notice(msg,10000);
      this.error=msg;
    }finally{
      this.running=false;this.render?.();
      if(this.again){this.again=false;this.schedule()}
    }
  }
  check(revision){
    zAssert(!this.stopped&&this.state.enabled&&!this.plan.busy&&this.plan.store.revision===revision,'记录变化中，请稍后重试');
    this.plan.guard();
    zAssert(JSON.stringify(this.load())===JSON.stringify(this.state),'本机设置已变化，请重载插件');
  }
  async publish(files){
    const plan=this.plan,revision=plan.store.revision,rows=plan.items();
    this.check(revision);
    zAssert(revision>=(this.state.revision||0),'本机记录版本回退，请先核对数据');
    const changes=new Map();
    for(const item of files){
      const {kind,path,file,text}=item,base=this.state[kind];
      if(!base)zAssert(!file,`${path} 已存在，不能接管同名文件`);
      else zAssert(text!=null,`${path} 已移走或不可读，请恢复原文件`);
      const selected=rows.filter(r=>r.kind===kind&&!['deleted','conflict'].includes(r.state)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
      const target=zLedgerRender(kind,selected);item.target=target;item.hash=await zLedgerDigest(target);
      if(!base||text===target||await zLedgerDigest(text)===base)continue;
      zAssert(kind==='todo'&&item.hash===base&&zLedgerChecks(kind,text)===zLedgerChecks(kind,target),`${path} 有外部改动，请保留副本并恢复原文`);
      for(const [index,entry] of zLedgerRead(kind,text).entries()){
        const row=selected[index];zAssert(row?.id===entry.id,'任务标识不符');
        if(entry.done===!!row.done)continue;
        zAssert(!row.readonly,'请还原只读待办的勾选');
        const fields=ZIcal.parse(ZIcal.encode({...row,done:entry.done},row.ics||''));
        changes.set(row.id,{...row,...fields,updatedAt:Date.now(),completedAt:entry.done?Date.now():0,state:row.linked?'pending':'local',rev:row.rev+1});
      }
    }
    // Validate the entire batch before committing even one checkbox. Never infer a deletion.
    if(changes.size){
      const task=files.find(f=>f.kind==='todo');
      zAssert(await this.vault.read(task.file)===task.raw,'清单编辑中，稍后重试');
      this.check(revision);
      plan.commit(plan.store.rows.map(r=>changes.get(r.id)||r));plan.notify();this.schedule();return;
    }
    for(const {kind,path,file,raw,text,target,hash} of files){
      this.check(revision);
      if(!file){
        const folder=path.split('/')[0];
        if(!this.vault.getAbstractFileByPath(folder))await this.vault.createFolder(folder);
        this.check(revision);await this.vault.create(path,target);
      }else if(text!==target){
        await this.vault.process(file,current=>{
          this.check(revision);zAssert(file.path===path&&current===raw,'检测到并发编辑，未覆盖');
          return raw.includes('\r\n')?target.replace(/\n/g,'\r\n'):target;
        });
      }
      this.managed.add(path);
      if(this.state[kind]!==hash)this.persist({...this.state,[kind]:hash,revision});
    }
  }
}
function zLedgerSettings(root,store){
  if(!store)return;
  const box=add(root,'section','zx-connect');add(box,'h3','','Markdown 总表 · 本机维护');
  add(box,'small','','仅在一台设备启用。将本机独立任务和日程（含已同步项及备注）明文写入「任务/任务.md」「日程/日程.md」，可随库同步。勾选或取消勾选会更新本机待办，绑定项将在下次 CalDAV 同步时提交。其余内容请在工作台编辑。');
  const status=add(box,'p');status.setAttribute('role','status');
  const toggle=button(box,'',async()=>{
    try{
      if(store.running||store.plan.busy)return new Notice('正在更新，请稍后重试');
      const enabled=!store.state.enabled;
      if(enabled){
        zAssert(!store.owner.records?.state.id,'已启用新版数据中心，不可再启动旧总表');
        for(const [kind,path] of Object.entries(zLedgerPaths))if(!store.state[kind]&&store.vault.getAbstractFileByPath(path))throw Error(`${path} 已存在，不会接管或覆盖。`);
      }
      store.persist({...store.state,enabled});render();if(enabled)await store.refresh();
    }catch(e){new Notice(e.message||'设置未保存')}
  });
  const retry=button(box,'重新核对',()=>store.refresh());
  function render(){
    const on=!!store.state.enabled;toggle.textContent=on?'暂停维护（保留文件）':'在本机启用并生成总表';
    toggle.disabled=store.state.invalid||!store.vault.process||!store.vault.read||store.running;
    retry.hidden=!on;retry.disabled=store.running;
    status.textContent=!on?'未启用 · 不写入总表':store.error||(store.running?'正在核对…':'已启用 · 只允许在文件中更改任务勾选');
  }
  store.render=render;render();
}
