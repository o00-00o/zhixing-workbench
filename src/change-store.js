// Controlled edits to selected local one-off planner records.
const zChangeReceipts=new WeakMap();
const zChangeDrafts=new WeakMap();

/** Return editable, unfinished local one-off tasks and events. */
function zChangeItems(ai){
  zChangeGuard(ai);
  return ai.owner.plan.items().filter(r=>r.state==='local'&&!r.readonly&&!r.linked&&!r.done&&r.kind&&zChangeProject(ai,r.project)&&
    (r.kind==='todo'||r.kind==='event'&&!r.repeat)).map(record=>({id:record.id,rev:record.rev,kind:record.kind,title:record.title,record:{...record}}));
}

function zChangeProject(ai,path){
  if(!path)return true;
  const options=ai.owner.options||{};
  return options.projects?.includes(path)===true&&ai.index?.allowed(path)===true&&ai.index.allowed(path+'/项目资料.md')===true&&!['已归档','已完成'].includes(options.projectInfo?.[path]?.status);
}
function zChangeGuard(ai,config=ai?.config){
  zAssert(zAccessWritable(config),'当前只读，无法修改或延期。');
  zAssert(!ai.closed&&ai.actions?.enabled?.()&&config===ai.config,'业务数据修改许可或范围已变化。');
  const plan=ai.owner.plan,records=ai.owner.records;
  zAssert(plan&&!plan.busy&&!plan.unavailable&&!records?.running&&!records?.error&&!records?.state?.invalid&&!records?.details?.length&&!ai.owner.ledger?.running&&!ai.actions.uncertainBatch,'本机计划或文件同步状态不允许修改。');
  plan.guard();
  return plan;
}

function zChangeDate(value){
  return typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
function zChangeClock(value){return typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)}
function zChangeSafePatch(record,patch){
  zAssert(patch&&typeof patch==='object'&&!Array.isArray(patch),'修改内容无效。');
  const allowed=record.kind==='todo'?['title','due','dueTime']:['title','start','end'];
  zAssert(Object.keys(patch).length&&Object.keys(patch).every(k=>allowed.includes(k)),'修改字段不受支持。');
  zAssert(Object.entries(patch).every(([key,value])=>typeof value==='string'&&(key!=='title'||value.trim())),'修改字段类型无效。');
  const next={...record};
  for(const key of Object.keys(patch))next[key]=patch[key];
  zAssert(typeof next.title==='string'&&next.title.trim()&&next.title.length<=180&&!/[\x00-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(next.title),'标题无效。');
  if(record.kind==='todo'){
    zAssert(next.due===''||zChangeDate(next.due),'截止日期无效。');
    zAssert(next.dueTime===''||zChangeClock(next.dueTime),'截止时间无效。');
    zAssert(!next.dueTime||!!next.due,'没有截止日期时不能设置截止时间。');
  }else{
    zAssert(typeof next.start==='string'&&typeof next.end==='string'&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(next.start)&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(next.end)&&zChangeDate(next.start.slice(0,10))&&zChangeDate(next.end.slice(0,10))&&next.start.slice(0,10)===next.end.slice(0,10)&&next.start<next.end,'日程必须是有效的同日时段。');
  }
  return next;
}

/** Build a version-bound preview for explicitly selected records. */
function zChangeDraft(ai,selected,patches){
  const config=ai.config,plan=zChangeGuard(ai,config);zAssert(Array.isArray(selected)&&selected.length>0&&selected.length<=30&&Array.isArray(patches),'请明确选择待修改事项。');
  const ids=selected.map(x=>typeof x==='string'?x:x?.id);
  zAssert(ids.every(Boolean)&&new Set(ids).size===ids.length,'选择中有重复或无效事项。');
  const patchMap=new Map();
  for(const item of patches){zAssert(item&&typeof item.id==='string'&&!patchMap.has(item.id),'修改列表有重复或无效事项。');patchMap.set(item.id,item.patch)}
  zAssert(patchMap.size===ids.length&&ids.every(id=>patchMap.has(id)),'修改清单必须与手选事项完全一致。');
  const rows=ids.map(id=>{
    const record=plan.store.rows.find(r=>r.id===id);
    zAssert(record&&record.state==='local'&&!record.readonly&&!record.linked&&!record.done&&zChangeProject(ai,record.project)&&(record.kind==='todo'||record.kind==='event'&&!record.repeat),'选中的事项不可修改。');
    const requested=selected.find(x=>(typeof x==='string'?x:x?.id)===id);
    if(typeof requested==='object')zAssert(requested.rev===record.rev,'事项版本已变化，请重新选择。');
    const after=zChangeSafePatch(record,patchMap.get(id));
    return {id,rev:record.rev,before:{...record},after};
  });
  const draft={items:rows,revision:plan.store.revision};zChangeDrafts.set(draft,{ai,plan,config,snapshot:JSON.stringify(draft)});return draft;
}

/** Revalidate and commit every previewed edit in one planner revision. */
function zChangeCommit(ai,draft){
  const owner=zChangeDrafts.get(draft);zAssert(owner?.ai===ai,'预览无效，请重新生成。');
  const plan=zChangeGuard(ai,owner.config);
  zAssert(owner?.ai===ai&&owner.plan===plan&&owner.snapshot===JSON.stringify(draft)&&draft.revision===plan.store.revision&&draft.items.length,'预览已失效，请重新生成。');
  const base=plan.store.rows, replacements=new Map();
  for(const item of draft.items){
    const old=base.find(r=>r.id===item.id);
    zAssert(old&&old.rev===item.rev&&JSON.stringify(old)===JSON.stringify(item.before),'事项或版本已变化，整批停止。');
    zAssert(old.state==='local'&&!old.readonly&&!old.linked&&!old.done&&zChangeProject(ai,old.project)&&(old.kind==='todo'||old.kind==='event'&&!old.repeat),'事项已不符合修改条件。');
    const {row}=plan.prepare({...old,...item.after});
    zAssert(row.id===old.id&&row.kind===old.kind&&row.title===item.after.title&&(old.kind==='todo'?row.due===item.after.due&&row.dueTime===(item.after.dueTime||''):row.start===item.after.start&&row.end===item.after.end),'保存值与预览不一致，整批停止。');
    replacements.set(old,row);
  }
  zAssert(plan.store.revision===draft.revision,'数据版本已变化，整批停止。');
  const expected=base.map(r=>replacements.get(r)||r);
  let saved;
  try{
    plan.commit(expected);saved=plan.store.rows;
    for(const row of replacements.values()){
      const actual=saved.find(r=>r.id===row.id);
      zAssert(actual&&JSON.stringify(actual)===JSON.stringify(row),'已保存记录与预览不一致，请核对本机计划。');
    }
  }catch(error){ai.actions.uncertainBatch=true;throw error}
  const receipt={revision:plan.store.revision,items:[...replacements].map(([before])=>({id:before.id,before:{...before},after:{...saved.find(r=>r.id===before.id)}}))};
  zChangeReceipts.set(receipt,{ai,plan,config:owner.config,snapshot:JSON.stringify(receipt)});zAccessRecord(ai,'batch');plan.notify();return receipt;
}

/** Restore the original records only while every edited version is untouched. */
function zChangeUndo(ai,receipt){
  const owner=zChangeReceipts.get(receipt);zAssert(owner?.ai===ai,'撤销凭据无效或已使用。');
  const plan=zChangeGuard(ai,owner.config);
  zAssert(owner?.ai===ai&&owner.plan===plan&&owner.snapshot===JSON.stringify(receipt)&&receipt.items.length,'撤销凭据无效或已使用。');
  const base=plan.store.rows,replacements=new Map();
  for(const item of receipt.items){
    const current=base.find(r=>r.id===item.id);
    zAssert(current&&current.rev===item.after.rev&&JSON.stringify(current)===JSON.stringify(item.after)&&zChangeProject(ai,current.project),'部分事项已变化或失去权限，整批撤销停止。');
    replacements.set(current,{...item.before,rev:current.rev+1,updatedAt:Date.now()});
  }
  try{plan.commit(base.map(r=>replacements.get(r)||r))}catch(error){ai.actions.uncertainBatch=true;throw error}
  zChangeReceipts.delete(receipt);zAccessRecord(ai,'undo');plan.notify();return true;
}
