// Only the immediately preceding local receipt can identify the event.
function zAdjustRequest(text){
  const phrase=text.trim().replace(/^(?:请)?(?:帮我)?(?:把)?(?:刚才的日程|这个日程|它)?/,'').replace(/吧?[。！!]?$/,'').replace(/ +/g,'');
  const clock=/^(?:改到|改成|移到|挪到|调整到)((?:今天|明天|后天|大后天|\d{4}-\d\d-\d\d)?(?:上午|早上|下午|晚上)?(?:\d{1,2}[:：]\d\d|[一二两三四五六七八九十\d]{1,2}点(?:半|\d{1,2}分)?))$/.exec(phrase);
  if(clock)return {clock:clock[1]};
  const relative=/^(往后推|向后推|推迟|延后|后移|往前推|前移|提前)(半个?小时|(?:[一二两三四五六七八九十]|\d{1,4})(?:个?小时|分钟))(提醒我?)?$/.exec(phrase);
  if(!relative)return null;
  const [,direction,amount,alarm]=relative;
  if(alarm&&direction!=='提前')return null;
  const n=/^\d/.test(amount)?parseInt(amount,10):'零一二三四五六七八九十'.indexOf(amount[0].replace('两','二'));
  const minutes=amount.startsWith('半')?30:n*(amount.endsWith('小时')?60:1);
  return {minutes,alarm:!!alarm,earlier:['提前','前移','往前推'].includes(direction)};
}
function zAdjustProposal(row,request){
  let {start,end,alarm}=row;
  if(request.clock){
    const day=/^(?:今|明|后|大后)天|^\d{4}-/.test(request.clock)?'':start.slice(0,10);
    const target=zAutoEventIntent(day+request.clock+'开会',chinaStamp(Date.now()).slice(0,10),true);
    zAssert(target?.prefix,'时间不明确，请使用「改到下午三点」或「改到15:00」。');
    const delta=(Date.parse(target.start+'+08:00')-Date.parse(start+'+08:00'))/60000;
    start=target.start;end=ZIcal.shift(end,delta);
  }else{
    zAssert(request.minutes>0&&request.minutes<=1440,'请指定 1–1440 分钟。');
    if(request.alarm)alarm=request.minutes;
    else{
      const delta=request.minutes*(request.earlier?-1:1);
      start=ZIcal.shift(start,delta);end=ZIcal.shift(end,delta);
    }
  }
  return {start,end,alarm};
}
async function zAdjustTurn(chat,text,signal){
  const {ai}=chat;
  const decision=zAccessDecision(chat,'adjust');
  const request=zAdjustRequest(text);
  if(!request)return null;
  if(decision==='deny')return {content:'当前为只读模式，无法修改本机日程。'};
  if(decision==='legacy'&&!ai.config.autoEvent)return null;
  const message=chat.messages.at(-1),last=zLocalEvents.get(message),receipt=last?.eventReceipt||last;
  if(!receipt?.id||!receipt.value||receipt.draft?.kind!=='event')return {content:'没有可直接修改的上一条本机日程，请到日程页选择要修改的记录。'};
  const {plan,id}=receipt;
    const current=()=>{
    const c=chat.context;
    zAssert(!signal?.aborted&&!chat.closed&&chat.root.isConnected&&!chat.manualScope&&c.scope==='agent'&&!c.path&&!c.refPage&&!c.localLookup&&!c.selection&&!c.currentFile&&chat.messages.at(-1)===message&&receipt.turn&&receipt.turn===chat.eventTurn&&Date.now()<receipt.expires,'会话已变化或已超时，请到日程页核对。');
      zLocalEventGuard(ai,receipt);
      zAssert(zAccessDecision(chat,'adjust')===decision,'授权已变化，请重新发送。');
    const row=plan.store.rows.find(r=>r.id===id);
    zAssert(!receipt.undone&&row?.kind==='event'&&row.state==='local'&&!row.linked&&!row.readonly&&!row.repeat&&JSON.stringify(row)===receipt.value,'日程已变化，请到日程页核对。');
    return row;
  };
  let writing=false;
  try{
    const original=current(),change=zAdjustProposal(original,request);
    const {start,end,alarm}=change;
    const check=()=>{
      const row=current(),now=chinaStamp(Date.now());
      zAssert(start>now&&start.slice(0,10)===end.slice(0,10),'请选择未来的同日时段。');
      zAssert(alarm==null||ZIcal.shift(start,-alarm)>now,'提醒时间已过，请调整时间。');
      zAssert(!plan.items().some(r=>r.id!==id&&r.state!=='deleted'&&zBatchConflict(change,r)),'此时段已占用，请调整时间。');
      return row;
    };
    check();
    const describe=r=>r.start.replace('T',' ')+'–'+r.end.slice(11)+(r.alarm==null?'':` · 提前 ${r.alarm} 分钟提醒（${ZIcal.shift(r.start,-r.alarm).replace('T',' ')}）`);
    const hint=alarm==null?'':' 仅保存日程提醒；到点气泡需知行在前台、小知入口可见、开启场景计数并关闭简报和静默，不保证后台推送。';
    if(original.start===start&&original.alarm===alarm)return {content:'日程已是该设置，无需修改。'+hint,eventReceipt:receipt};
    const action=request.alarm?'设置提醒':'改期';
    if((decision!=='auto'||/体检|复诊|面试/.test(original.title))&&!await ai.review(`确认${action}？`,'北京时间 · 仅修改这条本机日程，更改可能随库同步。'+hint,`${original.title}\n原：${describe(original)}\n新：${describe(change)}`,'确认'+action,signal))return {content:'已取消，未修改日程。',eventReceipt:receipt};
     const old=check(),{row}=plan.prepare({...old,...change});
     zAssert(row.id===id&&row.uid===old.uid&&row.title===old.title&&row.calendar===old.calendar&&row.start===start&&row.end===end&&row.alarm===alarm,'保存格式与预览不一致，请手动核对。');
     check();
    writing=true;
    plan.commit(plan.store.rows.map(r=>r===old?row:r));
     const saved=plan.store.rows.find(r=>r.id===id);
     zAssert(saved?.uid===row.uid&&saved.start===start&&saved.end===end&&saved.alarm===alarm,'保存结果待核实。');
     writing=false;
     zAccessRecord(ai,'adjust',{row:saved,previous:old});
    const eventReceipt={...receipt,draft:{...receipt.draft,...change},value:JSON.stringify(saved),turn:chat.eventTurn={},expires:Date.now()+10*60000};
    let content=`已${action} · ${saved.title} · ${describe(saved)}（北京时间）。`+hint;
    try{plan.notify()}catch{content+='界面未刷新，请重新打开核对。'}
    return {content,eventReceipt};
  }catch(error){
    if(writing){ai.actions.uncertainBatch=true;return {content:'保存结果待核实，请检查本机日程，暂勿重复发送。'}}
    return {content:'未修改日程。'+(error.message||'请到日程页核对。'),eventReceipt:receipt};
  }
}
