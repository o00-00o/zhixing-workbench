// Portable backups deliberately exclude credentials, CalDAV transports, raw ICS and note text.
const zBackupLimit=16*1024*1024;
function zDataRows(owner){return owner.plan.items().filter(r=>r.state!=='deleted'&&r.state!=='conflict')}
function zBackupText(owner){
  const rows=zDataRows(owner).map(r=>zBusiness(r));
  const text=JSON.stringify({format:'zhixing-business',version:1,created:new Date().toISOString(),rows},null,2)+'\n';
  zAssert(new TextEncoder().encode(text).length<=zBackupLimit,'备份大于 16 MiB，请先单独备份知识库。');
  return text;
}
async function zSaveBackup(owner,text){
  const vault=owner.app.vault,folder='备份';
  if(!vault.getAbstractFileByPath(folder))await vault.createFolder(folder);
  const stamp=chinaStamp(Date.now()).replace(/[-:]/g,'').replace('T','-');
  const path=`${folder}/知行-${stamp}-${crypto.randomUUID().slice(0,8)}.json`;
  zAssert(!vault.getAbstractFileByPath(path),'同名备份已存在，未覆盖，请重试。');
  const file=await vault.create(path,text);
  zAssert(await vault.read(file)===text,'文件已写入但未通过校验，请核对后重试。');
  return path;
}
function zBackupPreview(owner,text){
  zAssert(typeof text==='string'&&new TextEncoder().encode(text).length<=zBackupLimit,'请选择 16 MiB 以内的知行 JSON 备份。');
  let data;
  try{data=JSON.parse(text)}catch{throw Error('无法识别备份，请选择知行导出的 JSON 文件。')}
  zAssert(data?.format==='zhixing-business'&&data.version===1&&Array.isArray(data.rows),'备份格式或版本不受支持。');
  const ids=new Set(),uids=new Set(),rows=[];
  // Pending deletes and conflicts count as existing; restoring must never resurrect them.
  for(const item of owner.plan.items()){ids.add(item.id);uids.add(item.uid)}
  let duplicate=0,readonly=0;
  for(const raw of data.rows){
    zAssert(raw&&typeof raw.id==='string'&&raw.id.trim()&&typeof raw.uid==='string'&&raw.uid.trim()&&typeof raw.readonly==='boolean','备份中有不完整的记录，已停止。');
    const item=zBusiness(raw);
    if(item.readonly){readonly++;continue}
    if(ids.has(item.id)||uids.has(item.uid)){duplicate++;continue}
    ids.add(item.id);uids.add(item.uid);rows.push({...item,linked:false});
  }
  return {rows,duplicate,readonly};
}
function zDataCenter(root,owner){
  const panel=add(root,'section','zd-entry');
  add(panel,'strong','','数据中心');
  add(panel,'small','','查看记录、设置 Markdown 文件、备份与恢复。');
  button(panel,'打开数据中心',()=>zOpenDataCenter(owner),'zd-open');
}
function zOpenDataCenter(owner){
  if(owner.dataCenter?.open){owner.dataCenter.focus();return owner.dataCenter}
  const doc=owner.app.workspace.containerEl?.ownerDocument||document;
  const box=owner.dataCenter=add(doc.body,'dialog','zd-center zh-theme-'+zThemeKey(owner.options.theme));
  box.setAttribute('aria-label','知行数据中心');
  const records=owner.records,vault=owner.app.vault;
  const head=add(box,'header');add(head,'strong','','数据中心');
  let working=false;
  button(head,'×',()=>{if(!working)box.close()},'zd-close').setAttribute('aria-label','关闭数据中心');
  box.oncancel=e=>{if(working)e.preventDefault()};
  const main=add(box,'div','zd-main');
  const feedback=add(box,'div','zd-feedback');feedback.setAttribute('role','status');
  const info=(text,error=false)=>{feedback.textContent=text;feedback.classList.toggle('zd-warning',error)};
  const stats=add(main,'div','zd-stats'),message=add(main,'div','zd-message');
  const files=add(main,'section');add(files,'strong','','Markdown 文件');
  add(files,'small','','填写相对于当前库的完整 .md 路径。调整路径前请暂停，旧文件不会移动或删除。');
  const paths={};
  for(const [kind,name] of [['todo','任务'],['event','日程']]){
    const label=add(files,'label','zd-path');add(label,'span','',name);
    const input=paths[kind]=add(label,'input');input.type='text';input.name=kind;input.spellcheck=false;
    input.autocomplete='off';input.value=records.status().paths[kind];
  }
  const tools=add(files,'div','zd-tools');
  const copies=add(main,'section');add(copies,'strong','','备份与恢复');
  add(copies,'small','','仅备份独立任务与日程，含备注及已同步内容。不含原始笔记、账户、待删除及冲突项。JSON 为明文，可能随库同步。');
  const options=add(copies,'div','zd-tools');
  const chooser=add(copies,'input','zd-picker');chooser.type='file';chooser.accept='.json,application/json';chooser.hidden=true;
  const local=add(copies,'div','zd-picker-row');
  const select=add(local,'select');select.setAttribute('aria-label','库内备份');
  const prompt=add(main,'section','zd-prompt');prompt.hidden=true;
  function dismiss(){prompt.replaceChildren();prompt.hidden=true;files.inert=copies.inert=false}
  function confirm(title,description,label,action,sample=[]){
    dismiss();files.inert=copies.inert=true;prompt.hidden=false;
    add(prompt,'strong','',title);add(prompt,'small','',description);
    if(sample.length){
      const list=add(prompt,'ul');
      for(const row of sample.slice(0,8))add(list,'li','',`${row.kind==='todo'?'任务':'日程'} · ${(row.title||'未命名').slice(0,90)}`);
      if(sample.length>8)add(list,'li','',`另有 ${sample.length-8} 条`);
    }
    const actions=add(prompt,'div','zd-tools');
    const cancel=button(actions,'取消',dismiss,'zd-cancel');
    button(actions,label,()=>run(async()=>{dismiss();return action()}),'zd-confirm mod-cta');
    main.scrollTop=main.scrollHeight;
    if(!working)cancel.focus();
  }
  function draw(){
    const state=records.status(),items=zDataRows(owner),todos=items.filter(r=>r.kind==='todo');
    stats.replaceChildren();
    for(const [name,count] of [['未完成',todos.filter(t=>!t.done).length],['已完成',todos.filter(t=>t.done).length],['日程',items.length-todos.length]]){
      const card=add(stats,'div');add(card,'small','',name);add(card,'strong','',String(count));
    }
    message.replaceChildren();add(message,'small','',`独立记录 · ${state.enabled?'已启用 Markdown':'未启用 Markdown'} · ${state.message||'本机保存'}`);
    if(state.conflicts||state.details?.length){
      add(message,'small','zd-warning',`请保留副本，恢复原文或手动合并后重新核对。冲突：${state.conflicts||0}。`);
      const list=add(message,'ul');for(const issue of state.details||[])add(list,'li','',issue);
    }
    for(const [kind,input] of Object.entries(paths)){
      input.disabled=state.enabled||state.busy;
      if(state.enabled)input.value=state.paths[kind];
    }
    toggle.textContent=state.enabled?'暂停维护':'启用 Markdown';
    retry.hidden=index.hidden=!state.enabled;toggle.disabled=index.disabled=retry.disabled=!!state.busy;
    const selected=select.value;
    select.replaceChildren();
    const names=(vault.getFiles?.()||[]).map(f=>f.path).filter(p=>/^备份\/知行-[^/]+\.json$/.test(p)).sort().reverse();
    local.hidden=!names.length;
    for(const path of names){const opt=add(select,'option','',path.slice(3));opt.value=path}
    if(names.includes(selected))select.value=selected;
  }
  async function run(action){
    if(working||!box.open)return;
    working=true;main.inert=true;info('正在处理…');
    try{const text=await action();if(box.open)info(text||'')}
    catch(e){if(box.open)info(e.message||'操作未完成，请核对记录。',true)}
    finally{
      main.inert=false;working=false;
      if(box.open){draw();prompt.querySelector('.zd-cancel')?.focus()}
    }
  }
  const toggle=button(tools,'',()=>{
    if(records.status().enabled)return run(async()=>{await records.pause();return '已暂停，原文件保留。'});
    const pair={todo:paths.todo.value.trim(),event:paths.event.value.trim()};
    try{zRecordPaths(pair)}catch(e){return info(e.message,true)}
    confirm('确认启用 Markdown？',`任务：${pair.todo}\n日程：${pair.event}\n仅在可信知识库启用。记录和备注将以明文保存并可能随库同步。受管旧总表会先备份再升级，既有新版文件可能导入本机未绑定记录。启用后暂停旧总表维护。请勿同时在多台设备编辑。`,'确认启用',async()=>{await records.enable(pair);return '已启用，请核对两份文件。'});
  },'zd-toggle mod-cta');
  const retry=button(tools,'重新核对',()=>run(async()=>{await records.refresh();return '已重新核对，请查看数据状态。'}),'zd-refresh');
  const index=button(tools,'重建索引',()=>run(async()=>{await records.reindex();return '已重建索引。'}),'zd-reindex');
  button(options,'新建备份',()=>run(()=>{
    const text=zBackupText(owner);
    confirm(`备份 ${JSON.parse(text).rows.length} 条记录？`,'在知识库「备份」目录生成新的明文 JSON，不覆盖历史备份。请确保备份目录可信。','确认备份',async()=>{
      const path=await zSaveBackup(owner,text);draw();select.value=path;return `已校验：${path}`;
    });
  }),'zd-backup');
  function preview(text){
    const result=zBackupPreview(owner,text),{rows,readonly,duplicate}=result;
    const count=rows.filter(r=>r.kind==='todo').length;
    const summary=`可追加任务 ${count} 条、日程 ${rows.length-count} 条。跳过重复 ${duplicate} 条、只读 ${readonly} 条。`;
    if(!rows.length)return summary;
    confirm('恢复预览',summary+'\n只追加为本机记录，不绑定或上传到 CalDAV，不删除或覆盖现有记录。','确认追加',async()=>{
      zAssert(JSON.stringify(zBackupPreview(owner,text).rows)===JSON.stringify(rows),'记录已变化，请重新预览。');
      await records.restore(rows);return `已追加 ${rows.length} 条本机记录。`;
    },rows);
  }
  button(options,'选择 JSON 备份',()=>{chooser.value='';chooser.click()},'zd-upload');
  chooser.onchange=()=>run(async()=>{
    const file=chooser.files[0];if(!file)return;
    zAssert(file.size<=zBackupLimit,'请选择 16 MiB 以内的备份。');return preview(await file.text());
  });
  button(local,'预览',()=>run(async()=>{
    const file=vault.getAbstractFileByPath(select.value);
    zAssert(file&&!(file.stat.size>zBackupLimit),'文件不存在或大于 16 MiB。');return preview(await vault.read(file));
  }),'zd-preview');
  const unsubscribe=owner.plan.subscribe(()=>{if(!working&&box.open)draw()});
  let status=JSON.stringify(records.status());
  const watch=setInterval(()=>{
    if(working||!box.open)return;
    const now=JSON.stringify(records.status());if(now!==status){status=now;draw()}
  },1000);
  box.onclose=()=>{clearInterval(watch);unsubscribe();box.remove();if(owner.dataCenter===box)owner.dataCenter=null};
  draw();box.showModal();return box;
}
