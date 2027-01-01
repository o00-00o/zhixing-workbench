(async()=>{
  const {ai,plan}=plugin,ok=(x,m)=>{if(!x)throw Error(m)},calls=[],host=add(document.body,'div','zxob');
  await ai.configure({enabled:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const chat=ai.attach(host),revision=plan.store.revision,send=async text=>{chat.input.value=text;await chat.send()};
  const q='明早九点开一小时会，周五前交总结',goal='结合未来两周的空闲时间，帮我规划学习计划';
  ai.provider.chat=async(c,m)=>{
    const data=JSON.parse(m[1].content);calls.push(data);
    if(data.描述)return JSON.stringify({items:[{kind:'todo',title:'交总结',due:''}]});
    if(data.allowed)return JSON.stringify({steps:[{op:'slots'}]});
    return JSON.stringify({items:[{action:'复习第一章',refs:[],slot:'S1'}]});
  };
  try{
    ai.review=async()=>false;await send(q);ok(!calls.length&&!ai.hasReadConsent(),'denied consent');
    ai.review=async()=>true;await send(q);ok(calls.length===1&&calls[0].描述===q&&chat.log.querySelector('.zai-batch'),'extract');
    await send(goal);ok(calls.length===3&&calls[1].allowed.includes('slots')&&calls[2].material.schedule.slots.length>0&&chat.log.textContent.includes('复习第一章'),'automatic planning '+JSON.stringify(calls)+' '+chat.status.textContent);
    await send('把今天的待办都延期两天');ok(document.querySelector('dialog.zchange[open] input[type=number]')?.value==='2'&&calls.length===3,'local shift');ai.cancelDialog();
    ok(revision===plan.store.revision,'unexpected mutation');
    await ai.configure({...ai.config,accessMode:'read'});await send(goal);
    ok(calls.length===5&&chat.messages.at(-1)?.skill==='智能规划'&&!chat.messages.at(-1).proposals&&!chat.log.querySelector('.zai-batch'),'readonly draft');
    return {naturalSchedule:true,permissionCancel:true,automaticPlan:true,batchDelay:true,readDraft:true};
  }finally{ai.detach(chat);host.remove()}
})()
