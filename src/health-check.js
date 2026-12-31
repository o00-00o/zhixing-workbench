// Read the in-memory plan directly: items() normalizes fields and can hide invalid values.
async function zHealthCheck(owner,{deep=false}={}){
  const {app,plan,records}=owner,vault=app.vault,store=plan?.store;
  const groups=['待办','日程','重复与标识','项目关联','看板与置顶','同步与清单','小知索引','备份与基线'];
  const [todo,event,duplicate,project,board,sync,index,backup]=groups;
  const found=new Map(),limited=new Set();
  function report(group,level,title,detail,sample=''){
    const key=group+':'+title;
    if(!found.has(key))found.set(key,{group,level,title,detail,n:0,samples:[]});
    const item=found.get(key);item.n++;
    if(item.samples.length<3&&typeof sample==='string'&&sample)item.samples.push(sample.slice(0,72).replace(/\s+/g,' '));
  }
  const projects=Array.isArray(owner.options?.projects)?owner.options.projects:[];
  const counts={todos:0,events:0,projects:projects.length};
  const rows=Array.isArray(store?.rows)?store.rows:[];
  if(plan?.unavailable||!Array.isArray(store?.rows))report(sync,'error','本机清单不可用','请先检查本机存储并重新载入，不要覆盖原文件。');
  const ids=new Set(),uids=new Set(),similar=new Set(),links=new Set(),labels=new Map();
  const categories=store?.config?.categories,calendars=Array.isArray(categories)?new Set(categories.map(c=>c?.id)):null;
  // Keep exact counts even if detailed validation has reached its budget.
  let rowsLeft=20000,keyChars=4*1024*1024;
  for(const row of rows){
    if(row?.state==='deleted')continue;
    if(!['todo','event'].includes(row?.kind)){report(sync,'error','记录类型无法识别','请核对本机清单与备份。');continue}
    const task=row.kind==='todo',group=task?todo:event;
    if(task)counts.todos++;else counts.events++;
    if(rowsLeft--<=0){limited.add(group);limited.add(duplicate);limited.add(project);limited.add(board);continue}
    const name=typeof row.title==='string'?row.title.trim():'';
    if(row.state==='conflict')report(sync,'error','存在冲突记录','请在数据中心核对两个版本。',name);
    if(typeof row.project==='string'&&row.project){
      links.add(row.project);
      if(task&&row.board){
        if(!labels.has(row.project))labels.set(row.project,new Set());
        labels.get(row.project).add(row.board);
      }
    }
    const uid=typeof row.uid==='string'&&typeof row.calendar==='string'?JSON.stringify([row.calendar,row.uid]):'';
    if(ids.has(row.id)||uid&&uids.has(uid))report(duplicate,'error','记录标识重复','本地 ID 或同一日历内的 UID 重复，请核对原记录。',name);
    if(row.id)ids.add(row.id);if(uid)uids.add(uid);
    if(!name&&!row.readonly)report(group,'warn','标题为空','请补充便于辨认的标题。');
    if(task&&row.status&&typeof row.done==='boolean'&&row.done!==(row.status==='已完成'))report(todo,'warn','完成状态不一致','请核对待办状态与完成标记。',name);
    if(!task&&calendars&&!calendars.has(row.calendar))report(event,'warn','日程分类不存在','请检查日历分类。',name);
    // Reuse the portable-record validator, including the exceptions for read-only imports.
    let r;
    try{r=zBusiness(row)}catch(error){
      const field=/^知行总表：(.{1,16})无效，请核对后重试$/.exec(error.message)?.[1];
      report(group,'error',(field||'记录字段')+'无效','请核对清单中的原记录。',name);continue;
    }
    if(!name||r.done||!r.start&&!r.due)continue;
    if(keyChars<=0||r.notes.length>keyChars){limited.add(duplicate);continue}
    const key=JSON.stringify([r.kind,r.calendar,r.project,name,r.start,r.end,r.due,r.dueTime,r.board,r.location,r.repeat,r.repeatUntil,r.notes,r.tags]);
    keyChars-=key.length;
    if(similar.has(key))report(duplicate,'warn','疑似重复记录','标题、日期和主要内容相同，请确认是否需要保留。',name);
    similar.add(key);
  }
  const active=new Set(projects);
  for(const path of links)if(!active.has(path)&&!Array.isArray(vault.getAbstractFileByPath(path)?.children))report(project,'warn','关联的项目目录不存在','检查项目是否移动或更名。',path);
  let pinsLeft=5000,projectsLeft=1000;
  for(const path of active){
    if(projectsLeft--<=0){limited.add(project);limited.add(board);break}
    if(!Array.isArray(vault.getAbstractFileByPath(path)?.children)){
      report(project,'warn','项目目录不存在','检查项目路径或等待目录同步完成。',path);continue;
    }
    const layout=store?.boards?.[path];
    if(layout&&rowsLeft>=0&&zHealthBoardInvalid(layout,labels.get(path)))report(board,'warn','看板配置异常','检查重复列、状态列及类型引用。',path);
    try{
      const pins=app.loadLocalStorage?.('zhixing-project-file-pins-v1:'+path);
      if(pins==null)continue;
      if(!Array.isArray(pins)){report(board,'warn','置顶列表格式异常','请检查本机项目置顶设置。',path);continue}
      for(const pin of pins){
        if(pinsLeft--<=0){limited.add(board);break}
        // Linked attachments may live outside the project folder.
        const target=typeof pin==='string'&&vault.getAbstractFileByPath(pin);
        if(!target||target.children)report(board,'warn','置顶路径已失效','检查文件是否已移动或删除。',pin);
      }
    }catch(error){report(board,'info','置顶列表无法读取','请检查本机存储权限。')}
  }
  try{
    const status=records.status();
    if(status.conflicts>0)report(sync,'error','清单存在同步冲突',`${status.conflicts} 处冲突，请在数据中心逐项核对。`);
    if(status.indexError)report(sync,'error','本机清单索引异常','请先备份，再到数据中心检查索引。');
    else if(status.error&&!status.conflicts)report(sync,'error','清单核对失败','请在数据中心查看错误详情。');
    else if(status.busy)report(sync,'info','正在核对清单','完成后可重新检查。');
  }catch(error){report(sync,'warn','无法获取清单状态','请在数据中心确认核对结果。')}
  const ai=owner.ai?.index;
  if(ai?.docs&&!ai.busy&&!ai.paused){
    let left=3000;
    for(const [path,doc] of ai.docs){
      if(left--<=0){limited.add(index);break}
      const f=vault.getAbstractFileByPath(path);
      if(!f||f.stat&&doc?.stamp!==f.stat.mtime+':'+f.stat.size)report(index,'warn','小知索引已失效','存在已移除或修改的文件，请刷新本机索引。');
    }
  }
  const risk=zHealthRisk(owner);
  if(risk)report(backup,'error','本机数据基线异常',risk);
  if(deep){
    const files='文件与链接';groups.push(files);
    zHealthFiles(app,(...args)=>report(files,...args),()=>limited.add(files));
  }
  await zHealthLatest(owner,(...args)=>report(backup,...args));
  for(const group of limited)report(group,'info','仅检查部分数据','已达到本次检查上限。');
  const costs={error:20,warn:5,info:0};
  const issues=[...found.values()].map(({n,samples,detail,...issue})=>({...issue,detail:(n>1?`共 ${n} 项。`:'')+detail+(samples.length?' 例如：'+samples.join('、'):'')}));
  issues.sort((a,b)=>costs[b.level]-costs[a.level]);
  const score=Math.max(0,100-issues.reduce((sum,i)=>sum+costs[i.level],0));
  return {score,critical:issues.some(i=>i.level==='error'),issues,counts,checkedAt:Date.now(),groups};
}

function zHealthBoardInvalid(layout,live){
  const strings=a=>Array.isArray(a)&&a.every(k=>typeof k==='string')&&new Set(a).size===a.length;
  const {labels=[],order=[],hidden=[],types=[]}=layout;
  if(typeof layout!=='object'||Array.isArray(layout)||!strings(labels)||!strings(order)||!strings(hidden)||!Array.isArray(types))return true;
  if([...order,...hidden].some(k=>!['待处理','进行中','已完成'].includes(k)))return true;
  const known=new Set(labels),names=types.map(t=>t?.name);
  return !strings(names)||types.some(t=>!t.name.trim()||!strings(t.labels)||t.labels.some(k=>!known.has(k)&&!live?.has(k)));
}

async function zHealthLatest(owner,report){
  const vault=owner.app.vault;
  let latest=null,left=2000;
  for(const folder of ['知行/备份','备份']){
    for(const file of vault.getAbstractFileByPath(folder)?.children||[]){
      if(left--<=0){report('info','备份目录过大','未能确认最新文件，请手动核对。');return}
      if(!file.stat||!file.path.startsWith(folder+'/')||!/^知行-[^/]+\.json$/.test(file.path.slice(folder.length+1)))continue;
      if(!latest||file.stat.mtime>latest.stat.mtime)latest=file;
    }
  }
  if(!latest){report('warn','未找到本地备份','建议先创建一份知行备份。');return}
  if(latest.stat.size>16*1024*1024){report('warn','最新备份超过 16 MiB','已跳过读取，请手动检查文件。');return}
  let text;
  try{text=await vault.read(latest)}catch(error){report('warn','无法读取最新备份','请检查文件权限及本机同步状态。');return}
  try{await zHealthVerify(owner,text)}catch(error){report('error','最新备份未通过校验','请保留旧备份，核对当前数据后再备份。');return}
  if(Date.now()-latest.stat.mtime>7*86400000)report('warn','最近 7 天没有新备份','建议更新本地备份。');
}

function zHealthFiles(app,report,limit){
  const files=app.vault.getFiles?.(),links=app.metadataCache?.unresolvedLinks;
  if(!files||!links)report('info','部分文件元数据不可用','请等待本机索引完成再检查。');
  let left=10000,targets=10000;
  for(const file of files||[]){
    if(left--<=0){limit();break}
    const {path,stat,extension}=file;
    if(extension!=='md'){
      if(stat?.size>50*1024*1024)report('info','大附件','附件超过 50 MiB，可能影响同步速度。',path);
      continue;
    }
    if(stat?.size===0)report('info','空笔记','文件为 0 字节，可能是留白笔记。',path);
    const entries=links?.[path];
    if(targets<=0){if(entries)limit();continue}
    for(const target in entries){
      if(--targets<0){limit();break}
      if(Object.hasOwn(entries,target)&&entries[target]>0&&target.trim()&&!/^(?:#|[a-z][\w+.-]*:|\/\/)/i.test(target)){
        report('info','笔记有未解析链接','可能是预留链接，请检查目标是否存在。',path);break;
      }
    }
  }
}
