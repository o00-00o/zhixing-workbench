// History can restore suggestions, never approval or authority to remove a record.
const zBatchReceipts=new WeakMap();
function zBatchProposals(items){
  return items.slice(0,60).filter(x=>typeof x?.title==='string'&&x.title.trim()&&x.title.length<=260&&!/[\x00-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(x.title))
    .map(x=>({title:x.title.trim(),date:typeof x.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.date)?x.date:'',time:typeof x.time==='string'&&/^\d\d:\d\d–\d\d:\d\d$/.test(x.time)?x.time:''}));
}
function zBatchProject(ai,path){
  return !path||ai.owner.options.projects.includes(path)&&ai.index.allowed(path)&&ai.index.allowed(path+'/项目资料.md');
}
function zBatchGuard(ai,m,plan,config){
  const records=ai.owner.records;
  zAssert(zAccessWritable(ai.config),'小知当前不可写入或撤销。');
  zAssert(!ai.closed&&ai.actions.enabled()&&config===ai.config&&ai.owner.plan===plan&&m.grant&&m.grant===ai.historyGrant()&&ai.hasReadConsent(),'授权或资料范围已变化，请重新生成计划。');
  zAssert(m.scope!=='project'||m.path&&zBatchProject(ai,m.path),'原项目已移除或被排除。');
  zAssert(!plan.busy&&!records?.running&&!records?.error&&!records?.state?.invalid&&!records?.details?.length&&!ai.owner.ledger?.running,'资料正在同步或有冲突，请核对后再试。');
  zAssert(!ai.actions.uncertainBatch,'上次保存结果待核实，请核对本机计划并重新加载插件。');
  plan.guard();
}
function zBatchConflict(event,other){
  const day=event.start.slice(0,10);
  if(other.kind!=='event'||!other.start)return false;
  return zEventRange(other,day,day).some(r=>{
    const start=r.start.length===10?r.start+'T00:00':r.start;
    const end=r.end&&r.end>r.start?(r.end.length===10?r.end+'T00:00':r.end):r.start.slice(0,10)+'T24:00';
    return start<event.end&&event.start<end;
  });
}
// Only reviewed project creation treats scheduling conflicts as advisory.
function zProjectReview(ai,inputs){
  const prior=ai.owner.plan.items().filter(r=>r.state!=='deleted'),now=chinaStamp(Date.now());
  const accepted=[],notes=[],overlap=new Set();let duplicates=0,past=0;
  for(const input of inputs){
    const {draft:d,project}=input,event=d.kind==='event',note=[];
    notes.push(note);
    if(!ai.actions.valid(d)){note.push(event&&d.start>=d.end?'结束时间须晚于开始时间':'请检查标题和日期');accepted.push(input);continue}
    const same=r=>r.kind===d.kind&&r.title===d.title&&(event?r.start===d.start&&r.end===d.end:(r.due||'')===d.due&&!r.dueTime);
    if(accepted.some(x=>same(x.draft))||prior.some(r=>r.project===project&&same(r))){duplicates++;note.push('重复，默认跳过');continue}
    if(event?d.start<now:d.due&&d.due<now.slice(0,10)){past++;note.push(event?'开始时间已过':'截止日期已过')}
    if(event){
      if(prior.some(r=>zBatchConflict(d,r)))overlap.add(input);
      for(const x of accepted)if(x.draft.kind==='event'&&x.draft.start<x.draft.end&&x.draft.start<d.end&&x.draft.end>d.start){overlap.add(input);overlap.add(x)}
    }
    accepted.push(input);
  }
  inputs.forEach((x,i)=>{if(overlap.has(x))notes[i].push('时间重叠')});
  const hints=[overlap.size&&`${overlap.size} 项日程时间重叠`,past&&`${past} 项时间已过`].filter(Boolean);
  return {accepted,duplicates,notes,warning:(hints.length?hints.join('，')+'，可先创建，稍后调整。':'')+(duplicates?`已跳过 ${duplicates} 项重复安排。`:'')};
}
function zBatchInspect(ai,inputs,newProject=''){
  const items=ai.owner.plan.items().filter(r=>r.state!=='deleted'),errors=[];
  const norm=t=>String(t||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const now=chinaStamp(Date.now());
  for(const {draft,project,calendar} of inputs){
    let reason='';const event=draft.kind==='event';
    if(!zBatchProject(ai,project)&&!(newProject&&project===newProject&&!ai.index.projectCreateReason(project)&&!ai.index.projectCreateReason(project+'/项目资料.md')))reason='项目不可用';
    else if(!ai.actions.valid(draft))reason='请检查标题（1–180 字）、日期及起止时间';
    else if(event&&(!zEventCategories(ai.owner.plan.config).some(c=>c.id===calendar)||draft.start.slice(0,10)!==draft.end.slice(0,10)))reason='请选择有效分类和同日时段';
    else if(newProject&&project===newProject){/* zProjectReview handles dates, overlap and duplicates. */}
    else if(event&&draft.start<=now)reason='请选择有效分类和未来的同日时段';
    else if(!event&&draft.due&&draft.due<now.slice(0,10))reason='截止日期已过，请调整或清空';
    else if(items.some(r=>r.kind===draft.kind&&(r.project||'')===project&&norm(r.title)===norm(draft.title)&&(event?r.start===draft.start&&r.end===draft.end:(r.due||'')===draft.due)))reason='已有相同事项或与前一项重复';
    else if(event&&items.some(r=>zBatchConflict(draft,r)))reason='此时段已占用，请调整时间';
    errors.push(reason);if(!reason)items.push({...draft,project});
  }
  return errors;
}
// Commit a single local revision. Existing listeners handle Markdown reconciliation later.
function zBatchCommit(ai,m,plan,config,inputs){
  zBatchGuard(ai,m,plan,config);
  zAssert(inputs.length&&inputs.length<=60&&!zBatchInspect(ai,inputs).some(Boolean),'事项或时间已变化，请重新检查。');
  const revision=plan.store.revision,base=plan.store.rows;
  const created=inputs.map(({draft,calendar,project},i)=>{
    const {row}=plan.prepare({...draft,calendar,project,order:base.length+i});
    zAssert(row.title===draft.title&&row.kind===draft.kind&&row.project===project&&row.calendar===calendar&&(row.kind==='event'?row.start===draft.start&&row.end===draft.end:(row.due||'')===draft.due),'保存格式与预览不一致，请检查标题和日期。');
    return row;
  });
  zAssert(plan.store.revision===revision,'本机数据已改变。');
  try{plan.commit([...base,...created])}catch(error){ai.actions.uncertainBatch=true;throw error}
  zAccessRecord(ai,'batch');
  const ids=new Set(created.map(r=>r.id));
  const snapshot=plan.store.rows.filter(r=>ids.has(r.id)).map(r=>({id:r.id,value:JSON.stringify(r)}));
  zBatchReceipts.set(m,{snapshot,plan});plan.notify();
}
function zBatchUndoRows(ai,m,plan,config,receipt){
  zBatchGuard(ai,m,plan,config);
  zAssert(receipt&&receipt===zBatchReceipts.get(m)&&receipt.plan===plan&&receipt.snapshot.length,'本次撤销凭据已过期。');
  const rows=receipt.snapshot.map(({id,value})=>{
    const row=plan.store.rows.find(r=>r.id===id);
    zAssert(row&&row.state==='local'&&!row.readonly&&!row.linked&&zBatchProject(ai,row.project)&&JSON.stringify(row)===value,'部分事项已修改、同步或删除，整批撤销已停止，请逐项核对。');return row;
  });
  return rows;
}
function zBatchCard(parent,ai,m){
  if(!zAccessWritable(ai.config)||!ai.actions.enabled())return;
  const proposals=zBatchProposals(m.proposals);if(!proposals.length)return;
  const plan=ai.owner.plan,config=ai.config,card=add(parent,'details','zai-action zai-batch');
  const summary=add(card,'summary','','安排到待办或日程 · '+proposals.length+' 项');
  const body=add(card,'div','zb-fields');let busy=false,built=false;
  const live=()=>{zAssert(card.isConnected,'会话已关闭。');zBatchGuard(ai,m,plan,config)};
  const field=(root,label,type,value,cls)=>{
    const wrap=add(root,'label','',label),el=add(wrap,['textarea','select'].includes(type)?type:'input',cls);
    if(el.tagName==='INPUT')el.type=type;el.value=value;return el;
  };
  const status=add(card,'small','zb-status');status.setAttribute('aria-live','polite');
  const showReceipt=()=>{
    const receipt=zBatchReceipts.get(m);body.replaceChildren();summary.textContent='已加入本机计划 · '+receipt.snapshot.length+' 项';
    status.textContent='本机已保存。文件同步状态请在数据中心核对。仅当前会话可整批撤销。';
    for(const entry of receipt.snapshot){const r=JSON.parse(entry.value);add(body,'small','',`✓ ${r.kind==='event'?r.start.replace('T',' '):r.due||'无截止'} · ${r.title}`)}
    const undo=button(body,'撤销本批新增',async()=>{
      if(busy)return;busy=undo.disabled=true;
      try{
        live();const rows=zBatchUndoRows(ai,m,plan,config,receipt);
        if(!await ai.review('撤销这批新增？','仅将下列未改动事项移入本机回收站。更改可能随库同步。',rows.map(r=>`${r.project||'全局'} · ${r.start||r.due||'无截止'} · ${r.title}`).join('\n'),'确认撤销'))return;
        live();const targets=new Set(zBatchUndoRows(ai,m,plan,config,receipt));
        const now=Date.now();
        try{plan.commit(plan.store.rows.map(r=>targets.has(r)?{...r,state:'deleted',updatedAt:now,rev:r.rev+1}:r))}
        catch{ai.actions.uncertainBatch=true;throw Error('撤销结果待核实，请核对本机计划并重新加载插件。')}
        zAccessRecord(ai,'undo');
        zBatchReceipts.delete(m);summary.textContent='已撤销本批新增';body.replaceChildren();status.textContent=`已移入回收站 ${targets.size} 项。`;plan.notify();
      }catch(e){status.textContent=e.message||'未确认撤销结果，请核对本机计划。'}finally{busy=undo.disabled=false}
    },'zb-undo');
  };
  const build=()=>{
    const options=ai.owner.options,categories=zEventCategories(plan.config);
    const project=field(body,'统一归属','select','','zb-project');
    if(m.scope!=='project')add(project,'option','','不关联项目').value='';
    for(const path of options.projects)if(zBatchProject(ai,path)&&(m.scope!=='project'||path===m.path))add(project,'option','',path).value=path;
    if(m.scope==='project'){project.value=m.path;project.disabled=true}
    const calendar=field(body,'日程分类','select','','zb-calendar');
    for(const c of categories)add(calendar,'option','',zCalendarName(plan.config,c.id)).value=c.id;
    if(categories.some(c=>c.id===options.defaultCalendar))calendar.value=options.defaultCalendar;
    add(body,'small','','北京时间 · 默认不勾选。标题过长请先精简；有冲突时整批不会写入。');
    const all=button(body,'全选',()=>{const select=parts.some(x=>!x.pick.checked);for(const x of parts)x.pick.checked=select;update()},'zb-all');
    const parts=proposals.map(({title,date,time},i)=>{
      const row=add(body,'div','zb-row'),label=add(row,'label','zb-check'),pick=add(label,'input','zb-pick');pick.type='checkbox';
      add(label,'span','',`${i+1}. ${title}`);const form=add(row,'div','zb-fields');
      const kind=field(form,'类型','select','','zb-kind');add(kind,'option','','待办').value='todo';add(kind,'option','','日程').value='event';kind.value=date&&time?'event':'todo';
      const name=field(form,'标题','textarea',title,'zb-title');name.rows=2;
      const due=field(form,'日期（待办可留空）','date',date,'zb-date');
      const start=field(form,'开始','time',time.slice(0,5),'zb-start'),end=field(form,'结束','time',time.slice(6),'zb-end');
      const note=add(row,'small','zb-error');
      const updateRow=()=>{form.hidden=!pick.checked;start.parentElement.hidden=end.parentElement.hidden=kind.value!=='event';note.textContent=''};
      const value=()=>{
        const title=name.value.trim(),event=kind.value==='event';
        const draft=event?{kind:'event',title,start:due.value+'T'+start.value,end:due.value+'T'+end.value}:{kind:'todo',title,due:due.validity.badInput?'invalid':due.value};
        return {draft,project:project.value,calendar:event?calendar.value:'inbox'};
      };
      return {pick,note,value,updateRow,kind};
    });
    const submit=button(body,'预览所选事项',async()=>{
      if(busy||submit.disabled)return;busy=true;body.inert=true;submit.disabled=true;
      let committing=false;
      try{
        live();const selected=parts.filter(x=>x.pick.checked),inputs=selected.map(x=>x.value());
        const inspect=()=>{
          const errors=zBatchInspect(ai,inputs);selected.forEach((x,i)=>x.note.textContent=errors[i]);
          zAssert(!errors.some(Boolean),'请修改或取消勾选标红事项，整批尚未写入。');
        };
        inspect();const preview=()=>inputs.map(({draft:r,calendar:k,project:path},i)=>`${i+1}. ${r.title}\n${path||'不关联项目'} · ${r.kind==='event'?'日程 / '+zCalendarName(plan.config,k)+' · '+r.start.replace('T',' ')+'–'+r.end.slice(11):'待办 · '+(r.due||'无截止日期')}`).join('\n\n');
        const text=preview();if(!await ai.review(`确认新增 ${inputs.length} 项？`,'北京时间 · 写入本机计划，之后由知行按现有设置核对文件。',text,'确认新增')){status.textContent='已取消，未写入。';return}
        live();zAssert(text===preview()&&JSON.stringify(inputs)===JSON.stringify(parts.filter(x=>x.pick.checked).map(x=>x.value())),'预览内容已变化，请重新确认。');inspect();
        committing=true;zBatchCommit(ai,m,plan,config,inputs);delete card.dataset.pendingPreview;showReceipt();
      }catch(e){status.textContent=committing?'未能确认保存结果，请核对本机计划，勿直接重复提交。':e.message||'请核对所选事项。'}
      finally{busy=false;body.inert=false;submit.disabled=!!ai.actions.uncertainBatch}
    },'mod-cta zb-submit');
    function update(){
      if(busy)return;for(const x of parts)x.updateRow();const picked=parts.filter(x=>x.pick.checked);
      all.textContent=picked.length===parts.length?'取消全选':'全选';calendar.parentElement.hidden=!picked.some(x=>x.kind.value==='event');
      submit.disabled=!picked.length;submit.textContent=`预览所选 ${picked.length} 项`;status.textContent='';
    }
    body.onchange=update;update();
  };
  card.ontoggle=()=>{if(!card.open||built)return;try{live();built=true;if(zBatchReceipts.has(m))showReceipt();else build()}catch(e){status.textContent=e.message}};
  if(zBatchReceipts.has(m))summary.textContent='本批已保存 · 查看详情';
  else card.dataset.pendingPreview='batch';
}
