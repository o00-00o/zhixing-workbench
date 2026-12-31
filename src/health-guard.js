// The plan write path is synchronous. Keep bounded local pre-images, separate from portable vault backups.
const zHealthBaselineKey='zhixing-health-baseline-v1',zHealthShotsKey='zhixing-health-snapshots-v1';
function zHealthCount(rows){return rows.reduce((n,r)=>n+Number(r.state!=='deleted'),0)}
function zHealthRisk(owner){
  if(owner.plan?.healthBlocked)return '本机记录存在关联或待处理的同步状态，已暂停写入，请保留原始数据。';
  if(owner.plan?.unavailable)return '本机数据未能安全加载，请先核对原始文件。';
  if(!owner.healthArmed)return '';
  if(owner.healthFault)return owner.healthFault;
  try{
    const base=owner.app.loadLocalStorage(zHealthBaselineKey);
    if(base==null)return '';
    if(!Number.isSafeInteger(base.count)||!Number.isSafeInteger(base.revision)||base.count<0||base.revision<0)throw Error('baseline');
    const {revision,rows}=owner.plan.store;
    if(base.revision>revision)return '本机记录版本比上次核对更早，已暂停写入。请检查同步与备份。';
    const n=zHealthCount(rows);
    if(base.count>=5&&n<=base.count/2||base.count>0&&!n&&revision===base.revision)return `记录从 ${base.count} 条减少到 ${n} 条，已暂停写入，请到数据健康中心核对。`;
    return '';
  }catch{return '无法读取本机健康基线，已暂停写入。请检查存储空间。'}
}
function zHealthRemember(owner){
  try{
    const {rows,revision}=owner.plan.store,base={count:zHealthCount(rows),revision};
    owner.app.saveLocalStorage(zHealthBaselineKey,base);
    const saved=owner.app.loadLocalStorage(zHealthBaselineKey);
    if(saved?.count!==base.count||saved.revision!==revision)throw Error('readback');
    owner.healthFault='';
  }catch{owner.healthFault='无法保存健康基线，请检查本机空间并重新核对。'}
}
function zHealthArm(owner){
  owner.healthArmed=true;
  if(!zHealthRisk(owner))zHealthRemember(owner);
  owner.register(()=>{owner.healthRestoreDialog?.close();owner.healthShotsDialog?.close();owner.healthDialog?.close();owner.healthArmed=false});
}
// Local corruption check only. Portable v3 backups use a separate SHA-256 digest.
function zHealthChecksum(text){
  let h=2166136261;
  for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
  return h>>>0;
}
function zHealthShots(owner){
  const list=owner.app.loadLocalStorage(zHealthShotsKey)??[];
  zAssert(Array.isArray(list)&&list.every(x=>x&&typeof x.text==='string'&&typeof x.reason==='string'&&typeof x.time==='number'),'本机快照列表损坏，请先导出独立备份。');
  return list;
}
function zHealthSnapshot(owner,reason){
  const payload=zHealthPayload(owner),text=JSON.stringify(payload),list=zHealthShots(owner);
  if(list[0]?.revision===owner.plan.store.revision&&list[0].check===zHealthChecksum(list[0].text)){
    const previous=JSON.parse(list[0].text);
    if(JSON.stringify({...previous,created:payload.created})===text)return;
  }
  const entry={time:Date.now(),reason,revision:owner.plan.store.revision,text,check:zHealthChecksum(text)};
  const keep=[entry];let size=text.length;
  for(const old of list){size+=old.text.length;if(size>1400000||keep.length>=20)break;keep.push(old)}
  try{
    owner.app.saveLocalStorage(zHealthShotsKey,keep);
    zAssert(zHealthShots(owner)[0]?.text===text,'未保存');
  }catch{throw Error('无法验证本机操作快照，未继续写入。请检查可用空间。')}
}
function zHealthBeforeCommit(owner,next){
  const old=owner.plan.store,map=new Map(next.rows.map(r=>[r.id,r]));let modified=0,removed=0;
  for(const r of old.rows){
    const after=map.get(r.id);
    if(r.state!=='deleted'&&(!after||after.state==='deleted'))removed++;
    if(!after||after.rev!==r.rev||after.state!==r.state)modified++;
  }
  const layout=JSON.stringify(old.boards||{})!==JSON.stringify(next.boards||{});
  const category=JSON.stringify(old.config?.categories)!==JSON.stringify(next.config?.categories);
  zAssert(!old.rows.some(r=>r.state!=='deleted'&&!map.has(r.id)),'记录将直接丢失，已阻止写入。请先移入回收站。');
  if(owner.healthRestoring)return; // Explicit snapshot taken before the first pin write.
  if(removed||modified||next.rows.length-old.rows.length>1||layout||category){
    zHealthSnapshot(owner,removed?'删除事项':layout?'看板调整':category?'类别变更':modified>1?'批量修改':modified?'修改事项':'批量新增');
  }
}
function zHealthRepairs(owner,main,feedback){
  const {app,plan}=owner,vault=app.vault,box=add(main,'section');
  add(box,'strong','','本机修复');
  add(box,'small','','仅移除已失效的引用，不删除库内文件。请先等所有设备同步完毕。');
  const choices=add(box,'div','zd-tools'),area=add(box,'div');
  const run=action=>{try{feedback.textContent='';action()}catch(e){feedback.textContent=e.message||'未能完成核对。'}};
  button(choices,'检查失效置顶',()=>run(()=>{
    area.replaceChildren();let count=0;
    for(const project of owner.options.projects){
      if(!Array.isArray(vault.getAbstractFileByPath(project)?.children))continue;
      const key='zhixing-project-file-pins-v1:'+project,original=app.loadLocalStorage(key);
      if(!Array.isArray(original))continue;
      const stale=original.filter(path=>typeof path==='string'&&path.startsWith(project+'/')&&!vault.getAbstractFileByPath(path));
      if(!stale.length)continue;
      const part=add(area,'section');add(part,'strong','',`${project} · ${stale.length} 项`);
      for(const path of stale)add(part,'small','',path);
      const apply=button(part,'确认移除以上置顶',()=>run(()=>{
        plan.guard();
        zAssert(owner.options.projects.includes(project)&&Array.isArray(vault.getAbstractFileByPath(project)?.children)&&zSame(original,app.loadLocalStorage(key))&&stale.every(path=>!vault.getAbstractFileByPath(path)),'项目、文件或置顶已变化，请重新检查。');
        const drop=new Set(stale),next=original.filter(path=>!drop.has(path));
        zHealthSnapshot(owner,'移除失效置顶');app.saveLocalStorage(key,next);
        zAssert(zSame(next,app.loadLocalStorage(key)),'未能验证置顶状态，请检查存储空间。');
        apply.disabled=true;feedback.textContent='已移除失效置顶，没有删除文件。';
      }));count+=stale.length;
    }
    if(!count)add(area,'small','','可用的项目目录中未发现失效置顶。');
  }));
  button(choices,'检查小知缓存',()=>run(()=>{
    area.replaceChildren();const index=owner.ai?.index;
    zAssert(index?.docs&&!index.busy&&!index.closed,'小知索引忙碌或不可用。');
    const stale=()=>[...index.docs].filter(([p,doc])=>{const f=vault.getAbstractFileByPath(p);return !f||doc.stamp!==f.stat?.mtime+':'+f.stat?.size}).map(([p])=>p);
    const paths=stale();add(area,'small','',`过期索引 ${paths.length} 篇。仅清理内存缓存，下次授权检索时再建立。`);
    if(paths.length){const b=button(area,'确认清理过期缓存',()=>run(()=>{
      zAssert(!index.closed&&!index.busy&&zSame(paths,stale()),'索引已变化，请重新检查。');
      for(const path of paths)index.drop(path);b.disabled=true;feedback.textContent='已清理过期缓存，原笔记未修改。';
    }))}
  }));
}
function zHealthGuardPanel(owner){
  if(owner.healthShotsDialog?.open)return owner.healthShotsDialog;
  const doc=owner.app.workspace.containerEl?.ownerDocument||document;
  const d=owner.healthShotsDialog=add(doc.body,'dialog','zd-center zh-theme-'+zThemeKey(owner.options.theme));
  d.setAttribute('aria-label','本机快照与写入保护');d.onclose=()=>d.remove();
  const head=add(d,'header');add(head,'strong','','本机快照与写入保护');button(head,'×',()=>d.close(),'zd-close').setAttribute('aria-label','关闭');
  const main=add(d,'div','zd-main'),feedback=add(d,'div','zd-feedback');feedback.setAttribute('role','status');
  const risk=zHealthRisk(owner),rev=owner.plan.store.revision;
  if(risk){
    const warning=add(main,'section');add(warning,'strong','zd-warning',risk);
    add(warning,'small','','请先核对其他设备、原文件和备份。接受当前数量并不恢复数据；后续文件核对仍有独立冲突保护。');
    if(!owner.plan.unavailable&&!owner.plan.healthBlocked){
      const b=button(warning,'核对当前基线',()=>{
        b.disabled=true;add(warning,'small','',`当前 ${zHealthCount(owner.plan.store.rows)} 条记录。确认以此为准并恢复本机写入？`);
        button(warning,'已核对，接受当前数量',()=>{
          try{
            zAssert(owner.plan.store.revision===rev&&zHealthRisk(owner)===risk&&rev===(owner.app.loadLocalStorage(zKey)?.revision??0),'数据已改变，请关闭并重新加载。');
            zHealthSnapshot(owner,'重新核对基线');zHealthRemember(owner);const msg=zHealthRisk(owner);zAssert(!msg,msg);
            owner.records.schedule();d.close();new Notice('已更新本机基线，请重新检查。');
          }catch(e){feedback.textContent=e.message}
        });
      });
    }
  }
  if(!risk)zHealthRepairs(owner,main,feedback);
  add(main,'small','','操作前保存明文本机快照，最多 20 份，按容量滚动保留。快照不含笔记正文，不替代独立备份。已删除的待办与日程请先查看本地回收站。');
  try{
    const list=zHealthShots(owner);if(!list.length)add(main,'section','','暂无操作快照');
    for(const entry of list){
      const item=add(main,'section','zh-shot');add(item,'strong','',entry.reason);add(item,'small','',new Date(entry.time).toLocaleString());
      const preview=button(item,'查看差异',async()=>{
        preview.disabled=true;
        try{
          zAssert(zHealthChecksum(entry.text)===entry.check,'快照已损坏，不能使用。');
          const text=await zHealthEncode(JSON.parse(entry.text));
          if(d.open&&!owner.plan.closed)await zHealthRestore(owner,text);
        }catch(e){feedback.textContent=e.message}finally{preview.disabled=false}
      });
    }
  }catch(e){feedback.textContent=e.message}
  d.showModal();return d;
}
