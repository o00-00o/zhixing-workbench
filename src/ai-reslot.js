// Expand recurring and overnight events once per card, not once per candidate.
function zReslotChoices(plan,draft){
  const day=draft.start.slice(0,10),minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const stamp=m=>day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const start=minutes(draft.start.slice(11)),length=minutes(draft.end.slice(11))-start;
  const busy=zAgendaEntries(zAgenda(plan.store.rows),day).map(e=>[
    e.full||e.first<day?0:minutes(e.from),e.full||e.last>day||!e.to?1440:minutes(e.to)
  ]);
  const choices=[];
  for(const [from,to] of [[480,720],[810,1080],[1140,1260]]){
    let at=Math.max(from,start+1);
    for(const [left,right] of [...busy,[to,to]]){
      at=Math.ceil(at/5)*5;
      while(at+length<=Math.min(left,to)){
        choices.push({...draft,start:stamp(at),end:stamp(at+length)});
        if(choices.length===2)return choices;
        at+=Math.ceil(length/5)*5;
      }
      at=Math.max(at,right);
      if(at>=to)break;
    }
  }
  return choices;
}
function zReslotCard(chat,card,message,receipt){
  const {ai}=chat,{plan,draft}=receipt;
  if(!receipt.conflict||receipt.id||receipt.expires<=Date.now()||receipt.config!==ai.config||plan!==ai.owner.plan)return;
  const options=zReslotChoices(plan,draft),status=add(card,'small','',options.length?'当天稍晚有空，选择后再确认：':'当天稍晚没有合适的空档，请另选时间。');
  status.setAttribute('role','status');
  if(!options.length)return;
  const ids=zEventCategories(plan.config).map(c=>c.id),preferred=ai.owner.options.defaultCalendar;
  const calendar=ids.includes(preferred)?preferred:ids[0],name=zCalendarName(plan.config,calendar);
  const actions=add(card,'div','zai-buttons');
  for(const next of options){
    const time=next.start.slice(11)+'–'+next.end.slice(11);
    const check=()=>{
      zAssert(!chat.closed&&card.isConnected&&chat.messages.includes(message)&&receipt.conflict&&!receipt.id&&Date.now()<receipt.expires,'建议已过期，请重新发送。');
      zLocalEventGuard(ai,receipt);
      const [reason]=zBatchInspect(ai,[{draft:next,calendar,project:''}]);
      zAssert(!reason&&name===zCalendarName(plan.config,calendar),reason||'分类已变化，请重新发送。');
    };
    chat.btn(actions,time,'event-reslot',async()=>{
      if(receipt.reviewing)return;
      receipt.reviewing=true;
      let writing=false;
      try{
        check();
        if(!await ai.review('改用这个空档？','只新增这条日程，不修改已有安排。',`${next.title} · ${next.start.slice(0,10)} ${time} · 北京时间 · ${name}`,'确认新增'))return;
        check();
        const {row}=plan.prepare({...next,calendar});
        zAssert(row.kind==='event'&&row.title===next.title&&row.start===next.start&&row.end===next.end&&row.calendar===calendar&&!row.repeat,'日程格式已变化，请重新检查。');
        writing=true;
        plan.commit([...plan.store.rows,row]);
        const saved=plan.store.rows.find(r=>r.id===row.id&&r.uid===row.uid);
        zAssert(saved,'未找到新增记录。');
        zAccessRecord(ai,'event',{row:saved,previous:null});
        Object.assign(receipt,{id:saved.id,value:JSON.stringify(saved),draft:next,conflict:false});
        writing=false;
        if(receipt.turn===chat.eventTurn)receipt.expires=Date.now()+600000;
        message.content='已添加到本机日程 · '+name;
        try{plan.notify()}catch{message.content+='。界面未能刷新，请重新打开核对。'}
        chat.draw();
      }catch(error){
        if(writing){ai.actions.uncertainBatch=true;receipt.conflict=false;actions.remove();status.textContent=message.content='保存结果待核实，请检查本机日程，暂勿重复发送。'}
        else status.textContent=error.message||'请重新核对日程。';
      }finally{receipt.reviewing=false}
    });
  }
}
