// Only the original in-memory entry can authorize undo; stored entries are display-only.
const zAccessLogKey='zhixing-ai-access-log-v1',zAccessSessions=new WeakMap(),zAccessSnapshots=new WeakMap();
const zAccessLabels={event:'新增日程',todo:'新增待办',adjust:'调整日程',done:'完成待办',quick:'新增速记',note:'写入笔记',folder:'新建文件夹',project:'创建项目',batch:'批量操作',undo:'撤销操作'};
function zAccessEntries(ai){
  const raw=ai.app.loadLocalStorage(zAccessLogKey),entries=[];
  if(Array.isArray(raw))for(const item of raw.slice(0,80)){
    if(typeof item?.kind==='string'&&Object.hasOwn(zAccessLabels,item.kind)&&Number.isSafeInteger(item.time)&&item.time>0&&item.time<=8640000000000000&&item.result==='success')entries.push({kind:item.kind,time:item.time,result:'success'});
  }
  const session=zAccessSessions.get(ai);
  if(session?.app===ai.app&&JSON.stringify(session.entries)===JSON.stringify(entries))return session.entries;
  zAccessSessions.set(ai,{app:ai.app,entries});return entries;
}
function zAccessStore(ai,entries){
  const data=entries.map(({kind,time,result})=>({kind,time,result}));
  zAssert(ai.app.saveLocalStorage(zAccessLogKey,data)!==false&&JSON.stringify(ai.app.loadLocalStorage(zAccessLogKey))===JSON.stringify(data),'操作记录保存未确认。');
  zAccessSessions.set(ai,{app:ai.app,entries});
}
function zAccessRecord(ai,kind,details={}){
  try{
    if(typeof kind!=='string'||!Object.hasOwn(zAccessLabels,kind))return false;
    const entry={kind,time:Date.now(),result:'success'};
    zAccessStore(ai,[entry,...zAccessEntries(ai).slice(0,79)]);
    if(['event','todo','adjust','done'].includes(kind)&&details?.row){
      const {row,previous}=details,plan=ai.owner.plan,saved=plan.store.rows.find(r=>r.id===row.id);
      if(saved&&JSON.stringify(saved)===JSON.stringify(row))zAccessSnapshots.set(entry,{plan,config:ai.config,id:row.id,value:JSON.stringify(saved),previous:previous&&JSON.parse(JSON.stringify(previous))});
    }
    return true;
  }catch(error){return false} // A logging failure must never turn a completed write into a retry.
}
function zAccessTarget(ai,entry){
  const receipt=zAccessSnapshots.get(entry),kind=entry.kind;
  zAssert(receipt&&receipt.config===ai.config&&receipt.plan===ai.owner.plan&&zAccessWritable(ai.config)&&ai.actions.enabled(),'权限或计划已变化。');
  const {plan,id,value,previous}=receipt,row=plan.store.rows.find(r=>r.id===id);
  const event=kind==='event'||kind==='adjust';
  zAssert(row?.kind===(event?'event':'todo')&&row.state==='local'&&!row.linked&&!row.readonly&&!row.repeat&&JSON.stringify(row)===value&&zBatchProject(ai,row.project),'事项已变化或不在授权范围内。');
  if(kind==='event'||kind==='todo'){
    zAssert(!previous&&row.rev===1&&plan.canRemove(row),'只能撤销未修改的新增事项。');
  }else{
    zAssert(previous?.id===id&&previous.uid===row.uid&&previous.kind===row.kind&&previous.rev+1===row.rev&&previous.title===row.title&&previous.project===row.project&&previous.calendar===row.calendar&&previous.state==='local'&&!previous.readonly&&!previous.linked&&!previous.repeat,'原事项无法核对。');
    if(event){
      const now=chinaStamp(Date.now());
      zAssert(previous.start>now&&previous.end>previous.start&&previous.start.slice(0,10)===previous.end.slice(0,10)&&(previous.alarm==null||ZIcal.shift(previous.start,-previous.alarm)>now),'原时段或提醒时间已过。');
      zAssert(!plan.items().some(r=>r.id!==id&&r.state!=='deleted'&&zBatchConflict(previous,r)),'原时段已被占用。');
    }else{
      zAssert(row.done&&!previous.done&&['待处理','进行中'].includes(previous.status),'原状态无法核对。');
      const key=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase();
      zAssert(!plan.store.rows.some(r=>r.kind==='todo'&&r.id!==id&&r.state!=='deleted'&&!r.done&&key(r.title)===key(row.title)),'已有同名未完成待办。');
    }
  }
  return {row,previous,plan};
}
function zOpenAccessLog(ai,doc=document){
  ai.cancelDialog?.();if(ai.closed)return;
  const box=add(doc.body,'dialog','zai-confirm zchange zh-theme-'+zThemeKey(ai.owner.options.theme));
  box.setAttribute('aria-label','小知操作记录');
  const head=add(box,'header','zchange-head'),body=add(box,'div','zchange-body');
  add(head,'strong','','小知操作记录');
  const close=()=>{if(ai.cancelDialog===close)ai.cancelDialog=null;if(box.open)box.close();box.remove()};
  button(head,'关闭',close);ai.cancelDialog=close;box.onclose=close;box.oncancel=e=>{e.preventDefault();close()};box.showModal();
  const live=()=>box.open&&box.isConnected&&!ai.closed&&ai.cancelDialog===close;
  function list(message=''){
    if(!live())return;
    body.replaceChildren();body.scrollTop=0;
    const status=add(body,'small','zchange-status',message);status.setAttribute('role','status');
    add(body,'small','','本机当前库仅保留最近 80 次成功操作的类型、时间和结果。仅本次会话中仍可核对的单条计划可撤销；不会删除文件。');
    let entries;
    try{entries=zAccessEntries(ai)}catch(error){status.textContent='无法读取本机操作记录。';return}
    if(!entries.length){add(body,'p','','暂无操作记录。');return}
    const rows=add(body,'div','zchange-list');
    let ready=false;
    try{zAssistantPlanGuard(ai,ai.owner.plan,ai.config);ready=true}catch(error){/* Anonymous history remains readable without write access. */}
    for(const entry of entries){
      const line=add(rows,'div','zchange-row');
      add(line,'span','',`${new Date(entry.time).toLocaleString('zh-CN')} · ${zAccessLabels[entry.kind]} · 成功`);
      if(!ready||!zAccessSnapshots.has(entry))continue;
      try{zAccessTarget(ai,entry)}catch(error){continue}
      button(line,'核对并撤销',()=>review(entry),'zaccess-undo');
    }
    button(body,'清空记录',()=>{
      body.replaceChildren();add(body,'p','','清空本库在这台设备上的操作记录？将失去这里的撤销入口，不影响已保存的内容。');
      const bar=add(body,'div','zai-buttons');button(bar,'取消',()=>list());
      const confirm=button(bar,'确认清空',()=>{
        if(!live()||!confirm.isConnected)return;
        try{zAssert(entries===zAccessEntries(ai),'记录已变化。');zAccessStore(ai,[])}catch(error){list('记录已变化或清空失败，请重新核对。');return}
        list('已清空操作记录。');
      },'mod-cta');
    });
  }
  function check(entry){
    zAssert(live()&&zAccessEntries(ai).includes(entry),'本次记录已失效。');
    const receipt=zAccessSnapshots.get(entry);
    zAssistantPlanGuard(ai,receipt.plan,receipt.config);
    return zAccessTarget(ai,entry);
  }
  function review(entry){
    let target;
    try{target=check(entry)}catch(error){list('无法安全撤销，请检查权限、同步状态和事项是否已变化。');return}
    const {row,previous}=target;
    const describe=r=>r.kind==='todo'?[r.status,r.due,r.dueTime].filter(Boolean).join(' · '):`${r.start} 至 ${r.end}${r.alarm==null?' · 无提醒':` · 提前 ${r.alarm} 分钟提醒`}`;
    body.replaceChildren();add(body,'strong','','撤销「'+zAccessLabels[entry.kind]+'」？');
    add(body,'pre','',[row.title,row.project,'当前：'+describe(row),previous?'恢复为：'+describe(previous):'将此事项移入本机回收站。'].filter(Boolean).join('\n'));
    add(body,'small','','计划时间为北京时间。更改可能随库同步。');
    const bar=add(body,'div','zai-buttons');button(bar,'取消',()=>list());
    const confirm=button(bar,'确认撤销',()=>{
      if(!confirm.isConnected||confirm.disabled)return;confirm.disabled=true;
      let current;
      try{current=check(entry)}catch(error){list('无法安全撤销，请检查权限、事项变化或时段冲突。');return}
      const {plan,row,previous}=current;
      try{
        if(!previous)plan.remove(row);
        else if(entry.kind==='done')plan.save({...row,done:false,status:previous.status});
        else plan.save({...row,start:previous.start,end:previous.end,alarm:previous.alarm});
      }catch(error){ai.actions.uncertainBatch=true;list('撤销结果待核实，请检查本机计划并重新加载。');return}
      zAccessSnapshots.delete(entry);
      list(zAccessRecord(ai,'undo')?'已撤销。':'已撤销，但未能保存操作记录。');
    },'mod-cta');
  }
  list();return box;
}
