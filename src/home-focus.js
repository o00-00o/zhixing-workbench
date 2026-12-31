function zHomeFocus(host,view,s,now,refresh,todos){
  const {owner}=view,key='zhixing-focus-skip-v1';
  const allowed=()=>owner.ai.config.enabled===true&&owner.ai.config.allowBusiness===true&&owner.ai.config.briefEnabled===true&&!owner.plan.closed&&!owner.ai.index.closed&&!owner.plan.unavailable;
  if(!allowed())return false;
  const today=chinaStamp(now).slice(0,10),byId=todos??new Map(owner.plan.items().filter(x=>x?.kind==='todo'&&typeof x.id==='string').map(x=>[x.id,x]));
  let skipped=[];
  try{const saved=owner.app.loadLocalStorage(key);if(saved?.day===today&&Array.isArray(saved.ids))skipped=saved.ids.filter(x=>typeof x==='string')}catch{}
  const skip=new Set(skipped),visible=[];
  let hasCandidates=false;
  for(const row of s.rows){
    if(!row||typeof row.id!=='string')continue;
    const item=byId.get(row.id);
    if(!item||item.done||item.state==='deleted'||item.state==='conflict')continue;
    const overdue=row.rank===2||!!item.due&&item.due<today;
    const near=!overdue&&(row.rank===0||!!item.due&&item.due===today);
    if(!item.urgent&&!item.important&&!overdue&&!near)continue;
    hasCandidates=true;
    if(skip.has(item.id))continue;
    const entry={item,overdue,near,rank:overdue?0:item.urgent?1:near?2:3};
    const at=visible.findIndex(x=>entry.rank<x.rank||entry.rank===x.rank&&(entry.item.due||'').localeCompare(x.item.due||'')<0);
    if(at>=0)visible.splice(at,0,entry);else if(visible.length<3)visible.push(entry);
    if(visible.length>3)visible.pop();
  }
  if(!hasCandidates)return false;
  host.replaceChildren();
  for(const entry of visible){
    const {item,overdue,near}=entry;
    const reasons=[item.urgent&&'紧急',item.important&&'重要',overdue&&'逾期待办',near&&'临近或今日到期'].filter(Boolean);
    const line=add(host,'div','zhc-focus-line');
    const row=button(line,'',null,'zhc-row');
    add(row,'span','',entry.item.title||'未命名待办');add(row,'span','zhc-sub',reasons.join(' · '));
    const open=()=>{
      if(!allowed())return refresh?.();
      const snapshot=zBriefSnapshot(owner,now);
      if(!snapshot.rows.some(x=>x.id===entry.item.id))return refresh?.();
      const fresh=owner.plan.items().find(x=>x?.id===entry.item.id&&x.kind==='todo'&&!x.done&&!['deleted','conflict'].includes(x.state));
      if(!fresh)return refresh?.();
      owner.manage(fresh.due||today,'','',fresh.id);
    };
    row.onclick=open;
    button(line,'今日略过',()=>{const ids=[...new Set([...skipped,entry.item.id])];try{owner.app.saveLocalStorage(key,{day:today,ids})}catch{new Notice('今日略过状态保存失败，请检查本机存储。');return}refresh?.()},'zhc-action');
  }
  if(skipped.length){
    button(host,'恢复今日略过',()=>{try{owner.app.saveLocalStorage(key,{day:today,ids:[]})}catch{new Notice('恢复今日略过状态失败，请检查本机存储。');return}refresh?.()},'zhc-action');
  }
  return true;
}
