(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(v,msg)=>{if(!v)throw Error(msg)};
  const host=add(document.body,'div','zxob');
  let requests=0,history,preview='',reviews=0;
  ai.prepare=async(t,c)=>{requests++;history=c.history;throw Error('ordinary chat')};
  await ai.configure({...ai.config,accessMode:'custom',enabled:true,allowBusiness:true,history:true,autoEvent:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const chat=ai.attach(host),day=chinaStamp(Date.now()+86400000).slice(0,10);
  const send=async t=>{chat.input.value=t;await chat.send();return chat.messages.at(-1)?.content||''};
  const approve=async(title,info,body)=>{reviews++;preview=body;return true};
  ai.review=approve;
  try{
    await send('明天上午十点到十一点参加周会');
    const first=plan.items().find(r=>r.start===day+'T10:00'&&r.title==='参加周会');
    ok(first,'create: '+chat.log.textContent);
    const row=()=>plan.items().find(r=>r.id===first.id);
    ai.review=async()=>false;
    ok((await send('往后推半小时吧')).includes('取消')&&row().rev===first.rev,'cancel');
    ai.review=approve;
    const moved=await send('往后推半小时吧');
    ok(row().start===day+'T10:30'&&row().end===day+'T11:30'&&preview.includes('10:00')&&preview.includes('10:30'),'shift: '+moved);
    const alarm=await send('提前半个小时提醒我');
    ok(row().alarm===30&&row().start===day+'T10:30'&&alarm.includes('前台')&&preview.includes('10:00'),'alarm: '+alarm);
    await send('改到下午三点');
    ok(row().start===day+'T15:00'&&row().end===day+'T16:00'&&row().alarm===30&&row().uid===first.uid&&reviews===3,'clock');
    ai.review=async()=>{plan.save({kind:'event',title:'占用时段',start:day+'T16:00',end:day+'T17:00'});return true};
    ok((await send('往后推半小时吧')).includes('已占用')&&row().start===day+'T15:00','conflict during review');
    ai.review=approve;
    ok((await send('改到下午四点')).includes('已占用')&&reviews===3,'existing conflict');
    ai.review=async()=>{plan.save({...row(),title:'手动修改'});return true};
    ok((await send('提前15分钟提醒我')).includes('已变化')&&row().alarm===30&&row().title==='手动修改','snapshot');
    ok(requests===0,'local only');
    await send('如果改到下午三点呢？');ok(requests===1&&!history.length,'history');
    await send('后天下午三点到四点参加项目周会');
    chat.eventTurn={};ai.review=approve;
    ok((await send('往后推半小时吧')).includes('超时')&&reviews===3,'expired');
    return {cancel:true,shift:true,alarm:true,clock:true,conflict:true,snapshot:true,isolated:true,expiry:true};
  }finally{ai.detach(chat);host.remove()}
})()
