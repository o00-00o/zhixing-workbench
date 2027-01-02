// Drafts are local to the message object. Never serialize DOM, edited drafts or approvals.
const zActionDrafts=new WeakMap(),zActionForms=new WeakMap();
function zOpenAction(trigger,ai,message,kind,title,render){
  if(!trigger.isConnected||ai.closed||!ai.actions.canPropose(kind,true))return;
  const field=kind==='project'?'zxProject':'zxNote';
  if(message[field])return;
  let drafts=zActionDrafts.get(message);
  if(!drafts)zActionDrafts.set(message,drafts=new Map());
  const prior=drafts.get(field);
  if(prior){
    if(prior.working)return;
    if(prior.config===ai.config&&prior.sheet.show(trigger)){
      prior.trigger=trigger;prior.chat=[...ai.panels].find(c=>c.messages.includes(message)&&c.root.contains(trigger));prior.id=prior.chat?.id;return;
    }
    prior.sheet.destroy();drafts.delete(field);
  }
  const sheet=zSheet(trigger,title),chat=[...ai.panels].find(c=>c.messages.includes(message)&&c.root.contains(trigger));
  const state={sheet,trigger,ai,message,field,config:ai.config,chat,id:chat?.id};
  zActionForms.set(sheet.card,state);drafts.set(field,state);
  try{
    render(sheet.card,()=>sheet.close());
    if(chat&&!ai.config.history){
      const hint=add(sheet.card.ownerDocument.createDocumentFragment(),'small','','未开启本机历史，创建记录只保留在当前对话中。');
      sheet.card.querySelector('.zai-buttons')?.before(hint);
    }
  }catch(error){sheet.destroy();drafts.delete(field);new Notice('无法打开预览：'+error.message)}
}
function zActionBusy(card,value){
  const state=zActionForms.get(card);if(!state)return;
  state.working=value;state.sheet.busy(value);
}
function zActionFinish(card,raw){
  const state=zActionForms.get(card);if(!state)return;
  const {message,field,ai,chat,sheet,trigger,id}=state;
  const record=zCleanActionRecord({...raw,at:Date.now()});
  if(!record)throw Error('已写入，但创建记录不完整，请核对后再操作。');
  message[field]=record;
  zActionDrafts.get(message)?.delete(field);zActionForms.delete(card);
  sheet.destroy();
  if(chat&&ai.config.history&&!ai.closed){
    try{
      const local=chat.messages.includes(message)?chat.messages:ai.currentChat?.messages;
      if(!local?.includes(message))throw Error('对话已切换');
      const turns=local.filter(m=>!zLocalEvents.has(m));
      const current=id||chat.id;
      if(current){
        const entry=ai.store.list({id:current})[0];
        if(!entry)throw Error('历史已移除');
        const offset=turns.length-turns.indexOf(message),saved=entry.messages.at(-offset);
        if(!saved||saved.role!=='assistant'||saved.content!==message.content.slice(0,16000))throw Error('历史已变更');
        saved[field]=record;ai.store.save(current,entry.messages);
      }else if(!chat.closed){chat.id=ai.store.save('',turns);ai.selectChat(chat.id)}
      if(!ai.store.list({id:current||chat.id})[0]?.messages.some(m=>m[field]?.at===record.at))throw Error('超出历史容量');
    }catch(error){new Notice('内容已写入，但未能保存历史回执：'+error.message)}
  }
  if(chat&&!chat.closed&&chat.messages.includes(message)&&!chat.inHistory()){
    const y=chat.log.scrollTop;chat.draw();chat.log.scrollTop=y;
  }else if(trigger.isConnected){
    const box=trigger.closest('.zai-action');if(box)zRecordCard(box,ai,record);
  }
}
function zProjectAction(card,ai,item,key,message){
  const m=message||{};
  if(m.zxProject)return zRecordCard(card,ai,m.zxProject);
  if(ai.actions.saved.has(key)){card.textContent='该项目已处理。';return}
  const items=item.items||[],events=items.filter(x=>x.kind==='event').length;
  const trigger=zActionCard(card,{title:item.name,summary:['1 个项目',`${2+(item.notes?.length||0)} 篇笔记`,`${events} 项日程`,`${items.length-events} 项待办`],buttonText:'打开创建预览',onOpen:()=>{
    if(!ai.actions.canPropose('project',true)||(m.agent||m.skill==='智能规划')&&(!m.grant||m.grant!==ai.historyGrant()||!ai.hasReadConsent())){card.textContent='授权已变化，请重新规划。';return}
    zOpenAction(trigger,ai,m,'project','创建预览',(form,cancel)=>ai.actions.editProject(form,item,key,cancel,m));
  }});
  trigger.dataset.pendingPreview='project';
}

// Only the latest reply owns a shortcut. It points to the original action, never a second draft.
function zPreviewStrip(chat){
  const {log,root}=chat,win=root.ownerDocument.defaultView,foot=root.querySelector('footer');
  const bar=button(foot,'',open,'zai-preview-strip');foot.prepend(bar);bar.hidden=true;
  zBrand(bar,true);add(bar,'strong','','方案待确认');add(bar,'span','','查看预览 ›');
  let row=null,frame=0,source=null;
  const resize=new win.ResizeObserver(schedule),changes=new win.MutationObserver(schedule);
  function schedule(){if(!frame)frame=win.requestAnimationFrame(()=>{frame=0;update()})}
  function update(){
    if(!row||chat.op||chat.closed||chat.inHistory()||!row.isConnected||log.lastElementChild!==row){bar.hidden=true;return}
    const bounds=log.getBoundingClientRect();
    const targets=[...row.querySelectorAll(':scope > .zai-action > .zai-preview:not(.zai-action-card),:scope > .zai-action > [data-pending-preview],:scope > .zai-batch[data-pending-preview] > summary')];
    source=targets.find(t=>t.getBoundingClientRect().height>0);
    bar.hidden=!source||!bounds.height||targets.some(t=>{
      const rect=t.getBoundingClientRect();
      return Math.min(rect.bottom,bounds.bottom)-Math.max(rect.top,bounds.top)>=Math.min(32,rect.height)&&rect.height>0;
    });
  }
  function open(){
    update();if(bar.hidden||!source)return;
    if(source.dataset.pendingPreview==='project'){source.click();return}
    const batch=source.closest('.zai-batch'),card=source.closest('.zai-action');
    if(batch)batch.open=true;else source.click();
    const target=batch||card;
    if(target)log.scrollTop+=target.getBoundingClientRect().top-log.getBoundingClientRect().top-8;
    schedule();
  }
  function reset(next=null){
    changes.disconnect();resize.disconnect();bar.hidden=true;row=next;source=null;
    if(!row?.matches('.zai-assistant')||!row.querySelector('.zai-action')){row=null;return}
    resize.observe(log);resize.observe(row);changes.observe(row,{subtree:true,childList:true,attributes:true,attributeFilter:['data-pending-preview','open']});update();
  }
  log.addEventListener('scroll',schedule,{passive:true});
  return {reset,update,destroy(){reset();log.removeEventListener('scroll',schedule);win.cancelAnimationFrame(frame);bar.remove()}};
}
