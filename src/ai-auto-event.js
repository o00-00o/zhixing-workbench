// Only an actual send can issue a receipt. History and model output cannot restore it.
const zLocalEvents=new WeakMap();
function zAssistantPlanGuard(ai,plan,config){
  const {records,ledger}=ai.owner;
  zAssert(!ai.closed&&ai.actions.enabled()&&config===ai.config&&plan===ai.owner.plan,'权限或计划已变化，请重新检查。');
  zAssert(zAccessWritable(config),'当前为只读模式，无法修改本机计划。');
  zAssert(!plan.busy&&!records?.running&&!records?.error&&!records?.state?.invalid&&!records?.details?.length&&!ledger?.running,'资料正在同步或有冲突，请稍后核对。');
  zAssert(!ai.actions.uncertainBatch,'上次保存结果待核实，请先核对日程并重新加载。');
  plan.guard();
}
function zLocalEventGuard(ai,receipt){
  zAssert(zAccessDecision(receipt.chat,'event')===receipt.decision,'临时权限已变化或过期，请重新检查。');
  zAssert(zAccessDecision(receipt.chat,'event')==='legacy'?receipt.config.autoEvent===true:true,'请先开启智能助理的单次日程权限。');
  zAssistantPlanGuard(ai,receipt.plan,receipt.config);
}
// Only direct, unquoted sends in the smart conversation may select a write handler.
async function zAssistantTurn(chat,text,signal){
  const {ai,context}=chat,config=ai.config,explicit=text.startsWith('/帮我安排');
  const live=()=>!chat.closed&&chat.root.isConnected&&!signal.aborted&&ai.config===config&&chat.context===context;
  if(!config.enabled||!live()||chat.manualScope||context.scope!=='agent'||context.path||context.refPage||context.localLookup||context.selection||context.currentFile){
    if(explicit)throw Error('请切换到智能模式并取消引用，再使用「帮我安排」。');
    return false;
  }
  let result,modelTurn=explicit;
  if(explicit){
    result=await zReviewIntentTurn(chat,text,signal);
    if(!result)throw Error('请在 /帮我安排 后描述要安排的事项。');
  }else{
    if(await zTryLocalEvent(chat,text,signal))return true;
    const handlers=[zDirectNoteTurn,zFolderTurn,zAdjustTurn,zComboTurn,zLifeTurn];
    for(const run of handlers){
      if(!live())return true;
      result=await run(chat,text,signal);if(result)break;
    }
    if(!result&&live()&&zNaturalSchedule(text)&&!zPlannerIntent(text,'agent',false)){
      if(zAccessWritable(config)&&config.allowBusiness&&!ai.hasReadConsent()&&!await ai.confirmRead(config,signal,live))result={content:'已取消，未发送也未写入。'};
      else if(live()){modelTurn=true;result=await zReviewIntentTurn(chat,'/帮我安排 '+text,signal)}
    }
  }
  if(!live())return true;
  if(!result)return false;
  const q={role:'user',content:text},a={role:'assistant',content:result.content};
  result.modelTurn=modelTurn;
  zLocalEvents.set(q,result);zLocalEvents.set(a,result);
  chat.messages=[...chat.messages,q,a].slice(-40);return true;
}
async function zTryLocalEvent(chat,text,signal){
  const {ai,context}=chat,config=ai.config;
  const decision=zAccessDecision(chat,'event');
  if(chat.manualScope||context.scope!=='agent'||context.path||context.refPage||context.localLookup||context.selection||context.currentFile||!chat.root.isConnected)return false;
  const now=chinaStamp(Date.now()),last=zLocalEvents.get(chat.messages.at(-1));
  const follows=last?.draft?.prefix&&last.config===config&&last.plan===ai.owner.plan&&last.turn===chat.eventTurn&&Date.now()<last.expires&&
    /^(?:到|至) *(?:上午|下午|晚上|早上)? *(?:\d{1,2}[:：]\d{2}|[零一二两三四五六七八九十\d]{1,2}点(?:半|\d{1,2}分)?)[。.]?$/.test(text);
  const phrase=follows?last.draft.prefix+'到'+text.slice(1).replace(/[。.]$/,'')+last.draft.title:text;
  const intent=zAutoEventIntent(phrase,now.slice(0,10),!follows);
  if(decision==='legacy'&&!config.autoEvent)return false;
  if(decision==='deny'){
    if(!intent)return false;
    const question={role:'user',content:text},reply={role:'assistant',content:'当前为只读模式，无法创建本机日程。'};
    const blocked={invalid:true,draft:{}};zLocalEvents.set(question,blocked);zLocalEvents.set(reply,blocked);chat.messages=[...chat.messages,question,reply].slice(-40);return true;
  }
  if(follows&&!intent){
    last.expires=0;
    const q={role:'user',content:text},a={role:'assistant',content:'结束时间不明确或早于开始时间，未创建。请重新说明完整的日期和起止时间。'};
    const invalid={invalid:true,draft:{}};zLocalEvents.set(q,invalid);zLocalEvents.set(a,invalid);
    chat.messages=[...chat.messages,q,a].slice(-40);return true;
  }
  if(!intent||decision==='legacy'&&/体检|复诊|面试/.test(intent.title))return false;
  if(follows)last.expires=0;
  const draft={kind:'event',...intent},plan=ai.owner.plan,receipt={chat,plan,config,draft,decision};
  const question={role:'user',content:text},reply={role:'assistant',content:''};
  if(draft.prefix&&draft.start>now){
    receipt.turn=chat.eventTurn={};receipt.expires=Date.now()+5*60000;
    reply.content='几点结束？请在 5 分钟内直接回复「到11点」这样的结束时间。还没有创建日程。';
    zLocalEvents.set(question,receipt);zLocalEvents.set(reply,receipt);
    chat.messages=[...chat.messages,question,reply].slice(-40);return true;
  }
  receipt.expires=Date.now()+600000;receipt.turn=chat.eventTurn={};
  let writing=false;
  try{
    zLocalEventGuard(ai,receipt);
    const choices=zEventCategories(plan.config).map(c=>c.id),preferred=ai.owner.options.defaultCalendar;
    const calendar=choices.includes(preferred)?preferred:choices[0];
    zAssert(draft.start>now,'开始时间已过，请重新告诉我日期和起止时间。');
    const [reason]=zBatchInspect(ai,[{draft,calendar,project:''}]);
    receipt.conflict=reason==='此时段已占用，请调整时间';
    zAssert(!reason,reason+'。');
    const {row}=plan.prepare({...draft,calendar});
    zAssert(row.title===draft.title&&row.kind==='event'&&row.start===draft.start&&row.end===draft.end&&row.calendar===calendar&&!row.repeat,'日程格式不一致，请手动核对。');
    if(decision==='ask'||/体检|复诊|面试/.test(draft.title)){
       if(!await ai.review('确认创建日程？','仅新增这条本机日程；可能随库同步。',`${draft.title} · ${draft.start.replace('T',' ')}–${draft.end.slice(11)} 北京时间`,'确认创建',signal)){
        reply.content='已取消，未创建日程。';
        zLocalEvents.set(question,receipt);zLocalEvents.set(reply,receipt);
        chat.messages=[...chat.messages,question,reply].slice(-40);return true;
      }
      zAssert(!signal?.aborted&&!chat.closed&&chat.root.isConnected&&ai.config===config&&zAccessDecision(chat,'event')===decision,'会话或授权已变化，请重新发送。');
      zLocalEventGuard(ai,receipt);
      zAssert(draft.start>chinaStamp(Date.now())&&!zBatchInspect(ai,[{draft,calendar,project:''}])[0],'日程状态已变化，请重新核对。');
    }
    writing=true;
    plan.commit([...plan.store.rows,row]);
    const saved=plan.store.rows.find(r=>r.id===row.id);
    zAssert(saved&&saved.uid===row.uid,'未找到新增记录。');
    receipt.id=saved.id;receipt.value=JSON.stringify(saved);writing=false;
    zAccessRecord(ai,'event',{row:saved,previous:null});
    reply.content='已添加到本机日程 · '+zCalendarName(plan.config,calendar);
    try{plan.notify()}catch{reply.content+='。界面未能刷新，请重新打开核对。'}
  }catch(error){
    if(writing){ai.actions.uncertainBatch=true;reply.content='保存结果待核实，请检查本机日程，暂勿重复发送。'}
    else reply.content='未创建日程。'+(error.message||'请检查本机计划。');
  }
  zLocalEvents.set(question,receipt);zLocalEvents.set(reply,receipt);
  chat.messages=[...chat.messages,question,reply].slice(-40);return true;
}
function zLocalEventCard(chat,parent,message){
  const receipt=zLocalEvents.get(message),{plan,draft,id}=receipt,{ai}=chat;
  if(!receipt.invalid&&Object.hasOwn(receipt,'modelTurn')){
    const box=add(parent,'div','zai-action zai-turn');
    add(box,'small','',(receipt.modelTurn?'小知 · 安排助手':'小知 · 本机处理')+' · 不保存到对话历史');
    add(box,'div','zai-line',message.content);
    receipt.render?.(chat,box,message);return;
  }
  const card=add(parent,'div','zai-action zai-auto-event');
  add(card,'small','','小知 · 仅本机处理 · 此轮不保存到对话历史');
  if(receipt.invalid){add(card,'div','zai-line',message.content);return}
  add(card,'strong','',draft.title);
  add(card,'div','zai-line',draft.start.replace('T',' ')+(draft.end?'–'+draft.end.slice(11):' 开始')+' · 北京时间');
  const status=add(card,'small','',message.content);status.setAttribute('role','status');
  if(draft.prefix){
    if(receipt.turn!==chat.eventTurn||chat.messages.at(-1)!==message||receipt.expires<=Date.now())status.textContent='已结束追问，以后续安排结果为准。';
    return;
  }
  const actions=add(card,'div','zai-buttons');
  if(receipt.undone)return;
  const current=()=>{
    zAssert(card.isConnected&&!chat.closed&&chat.messages.includes(message),'会话已切换。');
    zLocalEventGuard(ai,receipt);
    const row=plan.store.rows.find(r=>r.id===id);
    zAssert(row&&row.state==='local'&&!row.linked&&!row.readonly&&JSON.stringify(row)===receipt.value,'日程已变化，不能撤销，请到日程页核对。');return row;
  };
  chat.btn(actions,id?'查看 / 修改':'查看当天日程','event-view',()=>{
    if(!card.isConnected||!ai.actions.enabled()||plan!==ai.owner.plan||receipt.undone)return;
    const row=id&&plan.store.rows.find(r=>r.id===id&&r.state!=='deleted');
    ai.owner.manage((row||draft).start.slice(0,10),'','',row?.id||'');
  });
  if(!id){if(receipt.conflict)zReslotCard(chat,card,message,receipt);return}
  if(JSON.stringify(plan.store.rows.find(r=>r.id===id))!==receipt.value){
    status.textContent='原日程已变化，以上是创建时的记录。请在日程页核对。';return;
  }
  const undo=chat.btn(actions,'撤销新增','event-undo',async()=>{
    if(undo.disabled)return;undo.disabled=true;
    try{
      current();
      if(!await ai.review('撤销这次日程？','将这条日程移入本机回收站，更改可能随库同步。',`${draft.title} · ${draft.start.replace('T',' ')}–${draft.end.slice(11)}`,'确认撤销'))return;
      const row=current();
       try{plan.remove(row)}catch{ai.actions.uncertainBatch=true;throw Error('撤销结果待核实，请检查本机日程。')}
       zAccessRecord(ai,'undo');
      receipt.undone=true;actions.remove();status.textContent=message.content='已撤销，日程已移入回收站。';
    }catch(error){status.textContent=error.message||'请核对日程。'}finally{undo.disabled=false}
  });
}
