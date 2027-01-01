const zFocusWindows=Object.freeze({
  morning:{label:'上午 08–12',start:480,end:720},
  afternoon:{label:'下午 13–18',start:780,end:1080},
  evening:{label:'晚上 19–21',start:1140,end:1260}
});
const zFocusMuted=new WeakMap();
const zFocusMuteKey='zhixing.focus-muted-day.v1';
function zFocusGap(events,todo,now,windowId){
  const window=Object.hasOwn(zFocusWindows,windowId)?zFocusWindows[windowId]:null;
  const stamp=chinaStamp(now),day=stamp.slice(0,10);
  if(!window||!todo.due||todo.due>day||todo.done)return null;
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const clock=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
  let start=Math.max(window.start,Math.ceil((minutes(stamp.slice(11))+5)/5)*5),end=window.end;
  if(todo.due===day&&todo.dueTime){
    if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(todo.dueTime))return null;
    const deadline=minutes(todo.dueTime);if(deadline>minutes(stamp.slice(11)))end=Math.min(end,deadline);
  }
  if(start+30>end)return null;
  for(const e of zAgendaEntries(zAgenda(events),day)){
    if(e.full)return null;
    const from=e.first<day?0:minutes(e.from),to=e.last>day||!e.to?1440:minutes(e.to);
    if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to)return null;
    if(to<=start)continue;
    if(from>=start+30)break;
    start=Math.ceil(to/5)*5;
    if(start+30>end)return null;
  }
  return `${clock(start)}–${clock(start+30)}`;
}
function zFocusSuggestion(view,visible,events,now,refresh,register){
  const {owner}=view,{ai}=owner,c=ai.config,day=chinaStamp(now).slice(0,10);
  const enabled=()=>!ai.closed&&ai.config===c&&zInsightEnabled(ai)&&c.allowBusiness&&c.briefEnabled&&!ai.index.paused&&!ai.index.closed&&!owner.plan.closed&&!owner.plan.unavailable&&zFocusMuted.get(ai)!==day;
  if(!enabled()||ai.app.loadLocalStorage(zFocusMuteKey)===day)return;
  const preferences=zInsightRows(ai).filter(r=>zInsightKind(r)==='preference'&&!r.paused&&Object.hasOwn(zFocusWindows,r.focusWindow));
  if(!preferences.length)return;
  if(events.some(e=>!ai.actions.validDate(e.start,true)||e.end&&(!ai.actions.validDate(e.end,true)||e.end.length!==e.start.length||e.end<=e.start)))return;
  for(const {item,line} of visible){
    const matches=preferences.filter(r=>item.title?.toLowerCase().includes(r.key.toLowerCase())&&zInsightSources(ai,r).valid());
    if(!matches.length||new Set(matches.map(r=>r.focusWindow)).size!==1)continue;
    const r=matches[0],slot=zFocusGap(events,item,now,r.focusWindow);
    if(!slot)continue;
    const proof=zInsightSources(ai,r),vault=ai.app.vault,refs=[];
    let stopped=false,timer,card;
    const stop=()=>{
      stopped=true;clearTimeout(timer);card?.remove();
      for(const ref of refs.splice(0))vault.offref(ref);
    };
    register(stop);
    const changed=(file,old)=>{
      if(proof.sources.some(({ref})=>[file.path,old].some(p=>p&&(p===ref.path||ref.path.startsWith(p+'/')))))stop();
    };
    if(vault.on&&vault.offref)for(const event of ['modify','rename','delete'])refs.push(vault.on(event,changed));
    const valid=()=>!stopped&&line.isConnected&&enabled()&&proof.valid()&&zInsightRows(ai).some(x=>JSON.stringify(x)===JSON.stringify(r));
    async function render(){
      await proof.verify(valid);
      if(!valid()||chinaStamp(Date.now())!==chinaStamp(now))return stop();
      card=add(line,'div','zhc-time-suggestion');
      add(card,'strong','',`建议专注 ${slot}`);
      add(card,'small','zhc-sub',`按你选的${zFocusWindows[r.focusWindow].label.slice(0,2)}时段，避开知行已有日程 · 北京时间 · 未排程`);
      const actions=add(card,'div','zhc-slot-actions');
      button(actions,'管理偏好',()=>{if(valid())ai.editMemory();else refresh()},'zhc-action');
      button(actions,'今天不再建议',()=>{
        zFocusMuted.set(ai,day);stop();
        try{ai.app.saveLocalStorage(zFocusMuteKey,day)}catch{/* Retain the dismissal in this plugin session. */}
        ai.index.syncHome?.();
      },'zhc-action');
      const start=Date.parse(day+'T'+slot.slice(0,5)+':00+08:00');
      timer=setTimeout(()=>{if(!stopped){stop();refresh()}},Math.max(1,start-Date.now()));
    }
    render().catch(stop);return;
  }
}
function zHomeFocus(host,view,s,now,refresh,todos,events,register){
  const {owner}=view;
  const allowed=()=>owner.ai.config.enabled===true&&owner.ai.config.allowBusiness===true&&owner.ai.config.briefEnabled===true&&!owner.plan.closed&&!owner.ai.index.closed&&!owner.plan.unavailable;
  if(!allowed())return false;
  const today=chinaStamp(now).slice(0,10),byId=todos??new Map(owner.plan.items().filter(x=>x?.kind==='todo'&&typeof x.id==='string').map(x=>[x.id,x]));
  const visible=[];
  for(const row of s.rows){
    if(!row||typeof row.id!=='string')continue;
    const item=byId.get(row.id);
    if(!item||item.done||item.state==='deleted'||item.state==='conflict')continue;
    const overdue=row.rank===2||!!item.due&&item.due<today;
    const near=!overdue&&(row.rank===0||!!item.due&&item.due===today);
    if(!item.urgent&&!item.important&&!overdue&&!near)continue;
    const entry={item,overdue,near,rank:overdue?0:item.urgent?1:near?2:3};
    const at=visible.findIndex(x=>entry.rank<x.rank||entry.rank===x.rank&&(entry.item.due||'').localeCompare(x.item.due||'')<0);
    if(at>=0)visible.splice(at,0,entry);else if(visible.length<3)visible.push(entry);
    if(visible.length>3)visible.pop();
  }
  if(!visible.length)return false;
  host.replaceChildren();
  for(const entry of visible){
    const {item,overdue,near}=entry;
    const reasons=[item.urgent&&'紧急',item.important&&'重要',overdue&&'逾期待办',near&&'临近或今日到期'].filter(Boolean);
    const line=add(host,'div','zhc-focus-line');
    entry.line=line;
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
  }
  if(events&&register)try{zFocusSuggestion(view,visible,events,now,refresh,register)}catch{/* Ordinary task rows remain available even if memory or dates are unreadable. */}
  return true;
}
