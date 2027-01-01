function zComboTurn(chat,text,signal){
  const {ai,context}=chat,config=ai.config;
  const eventAccess=zAccessDecision(chat,'event'),todoAccess=zAccessDecision(chat,'todo');
  if(eventAccess==='deny'||todoAccess==='deny'||eventAccess==='legacy'&&!config.autoEvent||todoAccess==='legacy'&&!config.autoTodo||chat.manualScope||context.scope!=='agent'||context.path||context.refPage||context.localLookup||context.selection||context.currentFile||!chat.root.isConnected)return null;
  if(typeof text!=='string'||text.length>300||/[\r\n\u2028\u2029]/.test(text)||/不是|不需要|取消|也许|可能|大概|如果|假如|要不要|考虑一下/.test(text))return null;
  const source=text.trim(),day=chinaStamp(Date.now()).slice(0,10),parts=source.split(/[，,；;]/),first=parts.shift()?.trim();
  if(!first||parts.length===0)return null;
  const intent=zAutoEventIntent(first,day,true);
  if(!intent||!intent.title.includes('会')||/[?？]|不用|不要|别记|撤销|取消|不去|推迟|改到|能否|是否|每周/.test(text))return null;
  const eventDate=intent.start.slice(0,10),start=intent.start;
  const explicit=!!intent.end;
  const end=intent.end||ZIcal.shift(start,60);
  if(end<=start||end.slice(0,10)!==eventDate)return null;
  const meeting={kind:'event',title:intent.title,start,end};
  const todos=[];
  for(const segment of parts){
    let body=segment.trim().replace(/[。.]$/,''),due=eventDate,dueTime='';
    const before=/^(?:开会之前|开会前|会前|(?:会议|周会|例会)前)/.exec(body);
    if(!before&&!todos.length)return null;
    if(before){body=body.slice(before[0].length).trim();dueTime=start.slice(11)}
    else if(!/^(?:下午|上午|晚上|会后|待办[：:])/.test(body))return null;
    body=body.replace(/^待办[：:]\s*/,'').replace(/^(?:把|将)/,'').replace(/一下$/,'').trim();
    if(body.length<2||body.length>100||/^(?:再|然后|之前|开会)$/.test(body))return null;
    todos.push({kind:'todo',title:body,due,dueTime});
  }
  if(!todos.length)return null;
  const plan=ai.owner.plan,tag='组合安排-'+crypto.randomUUID().slice(0,8),ids=zEventCategories(plan.config).map(c=>c.id);
  const calendar=ids.includes(ai.owner.options.defaultCalendar)?ai.owner.options.defaultCalendar:ids[0];
  if(!calendar)return null;
  const receipt={ai,plan,config,meeting,todos,calendar,tag,committed:false,eventAccess,todoAccess,category:zCalendarName(plan.config,calendar)};
  return {content:`组合安排待确认：\n日程：${meeting.title} · ${start.replace('T',' ')}–${end.slice(11)}（${explicit?'明确时长':'默认 1 小时提案'}）\n${todos.map(t=>`待办：${t.title} · ${t.due}${t.dueTime?' '+t.dueTime+' 前':''}`).join('\n')}\n确认后一次性保存，并用共同标签「${tag}」关联。`,render:(renderChat,card,message)=>zComboRender(renderChat,card,message,receipt)};
}

function zComboRender(chat,card,message,receipt){
  const {ai,plan,config,meeting,todos,calendar}=receipt;
  if(receipt.committed)return;
  const actions=add(card,'div','zai-buttons'),status=add(card,'small','zai-line');
  status.setAttribute('role','status');status.textContent='北京时间 · '+receipt.category+' · 本机保存，可能随库同步';
  const confirm=chat.btn(actions,'确认并一起保存','combo-confirm',()=>{
    if(confirm.disabled||receipt.committed)return;confirm.disabled=true;
    try{
      zAssert(!chat.closed&&card.isConnected&&chat.messages.includes(message)&&receipt.category===zCalendarName(plan.config,calendar),'会话或分类已变化，请重新发送。');
      zAssistantPlanGuard(ai,plan,config);
      zAssert(zAccessDecision(chat,'event')===receipt.eventAccess&&zAccessDecision(chat,'todo')===receipt.todoAccess,'临时权限已变化或过期，请重新发送。');
      const inputs=[{draft:meeting,project:'',calendar},...todos.map(draft=>({draft,project:'',calendar:'inbox'}))];
       const reason=zBatchInspect(ai,inputs).find(Boolean);zAssert(!reason,reason||'事项重复或与现有安排冲突，请重新检查。');
      const revision=plan.store.revision,base=plan.store.rows;
      const rows=inputs.map(({draft,calendar:cal})=>{
        const {row}=plan.prepare({...draft,calendar:cal});
        zAssert(row.title===draft.title&&row.kind===draft.kind&&(draft.kind==='event'?row.start===draft.start&&row.end===draft.end:row.due===draft.due),'保存格式不一致，请重新检查。');return {...row,tags:[...new Set([...(row.tags||[]),receipt.tag])]};
      });
       zAssert(plan.store.revision===revision,'本机数据已变化，请重新检查。');
       zAssert(zAccessDecision(chat,'event')===receipt.eventAccess&&zAccessDecision(chat,'todo')===receipt.todoAccess&&plan.store.revision===revision,'授权或本机数据已变化，请重新检查。');
       try{plan.commit([...base,...rows])}catch(error){ai.actions.uncertainBatch=true;throw error}
       zAccessRecord(ai,'batch');
      receipt.committed=true;message.content=`已一起保存 ${rows.length} 项 · ${meeting.title} · 共同标签「${receipt.tag}」。`;
      try{plan.notify()}catch{message.content+='请重新打开核对。'}chat.draw();
    }catch(error){status.textContent=error.message||'保存失败，请检查本机计划。';confirm.disabled=false}
  });
  chat.btn(actions,'取消','combo-cancel',()=>{if(receipt.committed||!card.isConnected)return;receipt.committed=true;message.content='已取消，未写入本机计划。';chat.draw()});
}
