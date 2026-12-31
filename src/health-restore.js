// Compare verified portable business data only. Never import runtime flags or remote identifiers.
const zRestoreLabels={calendar:'分类',title:'标题',notes:'备注',tags:'标签',important:'重要',urgent:'紧急',project:'项目',location:'地点',alarm:'提前提醒（分）',start:'开始',end:'结束',repeat:'重复',repeatUntil:'重复截止',due:'截止日',dueTime:'截止时间',status:'状态',board:'看板',order:'排序',createdAt:'创建时间',completedAt:'完成时间',labels:'看板分组',aliases:'列别名',custom:'自定义模式',types:'看板类型',statusTitle:'状态看板名',customTitle:'自定义看板名',defaultTitle:'默认组名',hidden:'隐藏列',noStatus:'隐藏状态',noGroup:'隐藏未分组',active:'当前类型',pins:'文件置顶',category:'补回分类'};
Object.assign(zRestoreLabels,{tabs:'看板与独立卡片',archivedBoard:'隐藏的自定义看板'});
function zRestoreValue(key,value){
  if(value==null||value==='')return '—';
  if(key==='tabs'||key==='archivedBoard')return (Array.isArray(value)?value:[value]).map(t=>t.id==='status'?`${t.title}（关联待办）`:`${t.title}（独立卡片 ${t.cards.length} 张）`+t.labels.map(k=>`\n${k||t.defaultTitle}：`+t.cards.filter(c=>c.label===k).sort((a,b)=>a.order-b.order).map(c=>c.title).join('、')).join('')).join('\n')||'—';
  if(typeof value==='boolean')return value?'是':'否';
  if(key==='repeat')return zRecRepeats.get(value)||value;
  if(key==='createdAt'||key==='completedAt')return value?new Date(value).toLocaleString():'—';
  if(Array.isArray(value))return value.map(v=>typeof v==='string'?v||'未分组':JSON.stringify(v)).join('、')||'—';
  return typeof value==='object'?JSON.stringify(value):String(value);
}
function zRestoreFields(before,after){
  // RecordApply stamps the modification time. A timestamp alone must not offer an endless rollback.
  return [...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!['id','uid','kind','done','linked','readonly','updatedAt'].includes(k)&&!zSame(before[k],after[k]));
}
function zRestorePreview(owner,data){
  const {plan,app}=owner,local=plan.items(),projects=new Set(owner.options.projects||[]);
  const ids=new Map(),uids=new Map(),changes=[],skipped=[];
  let same=0;
  const index=(map,key,row)=>map.set(key,map.has(key)?null:row);
  for(const row of local){index(ids,row.id,row);index(uids,row.uid,row)}
  const blocked=r=>r&&(r.linked||r.readonly||r.state&&r.state!=='local');
  const categories=zEventCategories(plan.config),names=new Set(categories.map(c=>c.name)),known=new Set(categories.map(c=>c.id));
  const missing=new Map(),sourceIds=new Map(),sourceUids=new Map();
  // Older backups can contain duplicate identifiers. Never let row order choose a winner.
  for(const row of data.rows){index(sourceIds,row.id,row);index(sourceUids,row.uid,row)}
  for(const raw of data.rows){
    const title=(raw.kind==='todo'?'待办':'日程')+' · '+(raw.title||'未命名');
    if(!sourceIds.get(raw.id)||!sourceUids.get(raw.uid)){skipped.push(title+'：备份标识重复');continue}
    const old=ids.get(raw.id),uid=uids.get(raw.uid);
    if(blocked(raw)||blocked(old)||blocked(uid)){skipped.push(title+'：关联、只读、冲突或待删');continue}
    if(old===null||uid===null||old!==uid||old&&old.kind!==raw.kind){skipped.push(title+'：记录标识不一致');continue}
    if(!raw.title.trim()){skipped.push(title+'：标题为空');continue}
    const after=zBusiness(raw),before=old?zBusiness(old):{},fields=zRestoreFields(before,after);
    if(!fields.length){same++;continue}
    let category;
    if(after.kind==='event'&&!known.has(after.calendar)){
      if(!missing.has(after.calendar)){
        const saved=data.categories?.find(c=>c.id===after.calendar);
        const base=saved?.name||zCalendarName(plan.config,after.calendar);
        let name=base;
        for(let i=2;names.has(name);i++)name=base.slice(0,68)+' '+i;
        names.add(name);missing.set(after.calendar,{id:after.calendar,name,color:saved?.color||zCalendarColor(plan.config,after.calendar)});
      }
      category=missing.get(after.calendar);fields.push('category');
    }
    changes.push({type:old?'edit':'add',title,before,after,fields,category});
  }
  const validProject=key=>projects.has(key)&&Array.isArray(app.vault.getAbstractFileByPath(key)?.children);
  for(const [project,after] of Object.entries(data.boards||{})){
    const title=project+' · 看板布局与独立卡片';
    if(!validProject(project)){skipped.push(title+'：项目在本机不可用');continue}
    if(zSame(plan.store.boards?.[project],after))continue;
    const before=plan.boardLayout(project),fields=zRestoreFields(before,after);
    if(fields.length)changes.push({type:'board',title,project,before,after,fields});
  }
  for(const [project,paths] of Object.entries(data.pins||{})){
    const title=project+' · 文件置顶';
    if(!validProject(project)){skipped.push(title+'：项目在本机不可用');continue}
    const key='zhixing-project-file-pins-v1:'+project,saved=app.loadLocalStorage(key),pins=saved??[];
    zAssert(Array.isArray(pins)&&pins.every(p=>typeof p==='string'),'本机置顶数据异常，请先核对。');
    const next=new Set(pins),extra=[];
    for(const path of paths){
      if(next.has(path))continue;
      const file=app.vault.getAbstractFileByPath(path);
      if(!path.startsWith(project+'/')||file?.path!==path||Array.isArray(file.children)){skipped.push(path+'：本机文件不可用');continue}
      next.add(path);extra.push(path);
    }
    if(extra.length)changes.push({type:'pin',title,key,saved,before:{pins},after:{pins:[...pins,...extra]},fields:['pins'],extra});
  }
  return {revision:plan.store.revision,projects:[...projects],changes,skipped,same};
}
function zRestoreGuard(owner,rev){
  const {plan,records}=owner,state=records.status();
  zAssert(!state.busy&&!state.error&&!state.conflicts&&!state.details?.length,'数据核对中或存在异常、冲突，请先到健康中心处理。');
  plan.guard();records.guard(rev);
  // Plan normalization strips legacy link and conflict state, even from unselected rows.
  zAssert(!plan.store.rows.some(r=>r.linked||!['local','deleted'].includes(r.state)),'存在关联或冲突记录，已暂停写入。请先核对本机数据。');
}
function zRestoreCommit(owner,preview,selected){
  const {plan,app}=owner,items=preview.changes.filter((_,i)=>selected.has(i));
  zAssert(items.length&&items.length===selected.size,'选择已失效，请重新核对。');
  zRestoreGuard(owner,preview.revision);
  const rows=[],boards={...plan.store.boards},pins=[],categories=new Map(zEventCategories(plan.config).map(c=>[c.id,c]));
  for(const item of items){
    if(item.type==='pin')pins.push(item);
    else if(item.type==='board')boards[item.project]=item.after;
    else{
      rows.push({...item.after});
      if(item.category)categories.set(item.category.id,item.category);
    }
  }
  const next=zRecordApply(plan,rows)||plan.store.rows,checked=zCheckCategories([...categories.values()],next);
  zAssert(JSON.stringify({rows:next,config:zPlanConfig(plan.config,next,checked),boards,revision:preview.revision+1}).length<=1799980,'超过本机工作副本容量，请减少恢复内容。');
  zHealthSnapshot(owner,'差异恢复');
  const written=[];
  try{
    for(const item of pins){
      zAssert(zSame(app.loadLocalStorage(item.key),item.saved),'本机置顶已变化，请重新核对。');
      written.push(item);app.saveLocalStorage(item.key,item.after.pins);
      zAssert(zSame(app.loadLocalStorage(item.key),item.after.pins),'未能验证文件置顶，请检查存储空间。');
    }
    if(items.length!==pins.length){
      owner.healthRestoring=true;
      try{plan.commit(next,0,checked,boards)}finally{delete owner.healthRestoring}
    }
  }catch(error){
    let failed=false;
    for(const item of written.reverse()){
      try{
        const current=app.loadLocalStorage(item.key);
        if(zSame(current,item.saved))continue;
        if(!zSame(current,item.after.pins)){failed=true;continue}
        app.saveLocalStorage(item.key,item.saved??null);
        if(!zSame(app.loadLocalStorage(item.key)??null,item.saved??null))failed=true;
      }catch{failed=true}
    }
    throw Error((failed?'部分置顶状态未能还原。':'')+'请核对本机数据及操作前快照。'+error.message);
  }
  plan.notify();
}
function zRestoreDetails(parent,item){
  const details=add(parent,'details');
  const names=item.fields.map(k=>zRestoreLabels[k]||k);
  add(details,'summary','',item.type==='add'?'查看新增内容':'查看差异 · '+names.slice(0,4).join('、')+(names.length>4?' 等':''));
  const line=(key,left,right)=>{
    const row=add(details,'div','zr-diff');
    for(const text of [key,left,right])add(row,'span','',text);
  };
  details.ontoggle=()=>{
    if(!details.open)return;
    details.ontoggle=null;
    line('字段','当前本机','恢复后');
    for(const key of item.fields){
      const before=item.before[key],after=key==='category'?item.category.name:item.after[key];
      if(item.type==='add'&&(after===''||after==null||after===false||after===0&&key!=='alarm'||Array.isArray(after)&&!after.length))continue;
      line(zRestoreLabels[key]||key,zRestoreValue(key,before),zRestoreValue(key,after));
    }
  };
}
async function zHealthRestore(owner,text){
  if(owner.healthRestoreDialog?.open){owner.healthRestoreDialog.focus();return owner.healthRestoreDialog}
  const doc=owner.app.workspace?.containerEl?.ownerDocument||document;
  const box=owner.healthRestoreDialog=add(doc.body,'dialog','zd-center zh-health-restore zh-theme-'+zThemeKey(owner.options.theme));
  box.setAttribute('aria-label','选择性恢复');
  box.onclose=()=>{if(owner.healthRestoreDialog===box)delete owner.healthRestoreDialog;box.remove()};
  const head=add(box,'header'),heading=add(head,'strong','','选择性恢复');
  button(head,'×',()=>box.close(),'zd-close').setAttribute('aria-label','关闭恢复');
  const main=add(box,'div','zd-main'),foot=add(box,'div','zd-tools zr-foot');
  main.setAttribute('aria-live','polite');
  let data,preview;
  const selected=new Set(),labels={add:'新增',edit:'回退',board:'替换布局',pin:'补回置顶'};
  function reset(title){heading.textContent=title;main.replaceChildren();main.scrollTop=0;foot.replaceChildren()}
  function failure(error){
    reset('请重新核对');selected.clear();
    add(main,'section','zd-warning',error.message||'操作未通过验证，请检查备份与本机状态。');
    button(foot,'关闭',()=>box.close());button(foot,'重新核对',load,'mod-cta zr-retry');
  }
  async function load(){
    reset('正在校验备份…');selected.clear();
    try{
      data=await zHealthVerify(owner,text);
      if(!box.open)return;
      preview=zRestorePreview(owner,data);draw(false);
    }catch(error){failure(error)}
  }
  async function apply(){
    reset('正在重新核对…');
    try{
      const verified=await zHealthVerify(owner,text);
      if(!box.open||!box.isConnected)return;
      const fresh=zRestorePreview(owner,verified);
      zAssert(zSame(fresh,preview),'本机记录、项目或置顶已变化，未写入。请重新核对差异并选择。');
      zRestoreCommit(owner,fresh,selected);
      reset('已恢复到本机');
      add(main,'section','',`已处理 ${selected.size} 项。操作前快照可在健康中心查看。`);
      button(foot,'完成',()=>box.close(),'mod-cta zr-done').focus();
    }catch(error){failure(error)}
  }
  function draw(confirming){
    reset(confirming?'确认恢复到本机':'选择性恢复');
    const {changes,same,skipped}=preview;
    const record=item=>item.type==='add'||item.type==='edit';
    const indexes=changes.map((_,i)=>i).filter(i=>!confirming||selected.has(i));
    const info=add(main,'section');
    if(confirming){
      add(info,'strong','','仅写入下方勾选的内容，继续吗？');
      add(info,'small','','回退将覆盖对应字段并更新修改时间；勾选看板会替换该项目的全部看板布局和独立卡片，旧备份中没有的卡片也会被移除。先保存本机快照，不删除待办、移除置顶或改写原始笔记。');
    }else{
      add(info,'strong','',`备份 v${data.version}`+(data.created?' · '+new Date(data.created).toLocaleString():''));
      add(info,'small','',`${changes.filter(x=>x.type==='add').length} 条新增 · ${changes.filter(x=>x.type==='edit').length} 条差异 · ${same} 条一致 · ${skipped.length} 项受保护或跳过`);
      add(info,'small','','仅处理勾选项。不删除本机记录，不改写原始笔记。缺失分类随日程补回，已有分类保留本机设置。');
      if(skipped.length){
        const details=add(info,'details');add(details,'summary','','查看跳过原因');
        for(const message of skipped.slice(0,50))add(details,'small','',message);
        if(skipped.length>50)add(details,'small','',`另有 ${skipped.length-50} 项`);
      }
      if(changes.some(record)){
        const tools=add(info,'div','zd-tools');
        button(tools,'全选可恢复的本机记录',()=>{changes.forEach((x,i)=>{if(record(x))selected.add(i)});draw(false)},'zr-all');
        button(tools,'清空选择',()=>{selected.clear();draw(false)},'zr-clear');
      }
    }
    if(!indexes.length){add(main,'section','','没有可恢复的差异。');button(foot,'关闭',()=>box.close());return}
    const count=add(foot,'small','zr-count');
    button(foot,confirming?'返回修改':'取消',()=>confirming?draw(false):box.close());
    const submit=button(foot,confirming?'确认恢复':'核对所选',confirming?apply:()=>draw(true),'mod-cta '+(confirming?'zr-apply':'zr-review'));
    function update(){count.textContent=`已选 ${selected.size} 项`;submit.disabled=!selected.size}
    update();
    const list=add(main,'section');let offset=0;
    function more(){
      for(const i of indexes.slice(offset,offset+60)){
        const item=changes[i],row=add(list,'div','zr-row');row.dataset.type=item.type;
        const title=labels[item.type]+' · '+item.title;
        if(confirming)add(row,'strong','',title);
        else{
          const label=add(row,'label'),check=add(label,'input');check.type='checkbox';check.checked=selected.has(i);
          check.onchange=()=>{if(check.checked)selected.add(i);else selected.delete(i);update()};
          add(label,'span','',title);
        }
        if(item.category)add(row,'small','','同时补回分类：'+item.category.name);
        if(item.extra)add(row,'small','','补回：'+item.extra.join('、'));
        zRestoreDetails(row,item);
      }
      offset+=60;
      if(offset<indexes.length){const next=button(list,`显示更多（余 ${indexes.length-offset} 项）`,()=>{next.remove();more()})}
    }
    more();
  }
  box.showModal();await load();return box;
}
