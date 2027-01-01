(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const cfg={...ai.config,enabled:true,allowBusiness:true,allowVault:true,allowWrites:true,history:false,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'};
  const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0;z-index:9999;background:white';
  let requests=0,reviews=0;
  ai.prepare=async()=>{requests++;throw Error('unexpected provider')};
  ai.review=async()=>{reviews++;return true};
  const chat=ai.attach(host),send=async text=>{chat.input.value=text;await chat.send()};
  const todos=()=>plan.items().filter(row=>row.kind==='todo'&&row.state!=='deleted');
  try{
    await ai.configure({...cfg,accessMode:'standard',autoTodo:true});
    const before=todos().length;
    await send('待办：访问分级检查');
    ok(todos().length===before+1&&reviews===1,'standard mode must confirm even with old autoTodo true');

    await ai.configure({...cfg,accessMode:'full'});
    reviews=0;
    await send('待办：完全授权直接写入');
    ok(todos().some(row=>row.title==='完全授权直接写入')&&reviews===0,'full mode should allow low-risk todo without confirmation');

    await ai.configure({...cfg,accessMode:'custom',autoTodo:true});
    reviews=0;
    await send('待办：兼容自定义设置');
    ok(todos().some(row=>row.title==='兼容自定义设置')&&reviews===0,'custom mode must preserve legacy autoTodo behavior');

    await ai.configure({...cfg,accessMode:'read',autoTodo:true,autoEvent:true});
    const eventCount=plan.items().filter(row=>row.kind==='event'&&row.state!=='deleted').length;
    await send('明天上午10点到11点参加项目周会');
    ok(plan.items().filter(row=>row.kind==='event'&&row.state!=='deleted').length===eventCount&&chat.log.textContent.includes('只读'),'read mode must block direct local event commands');
    ok(requests===0,'local commands must not fall through to provider');
    return {standardConfirmed:true,fullTodoAutomatic:true,customLegacy:true,readonlyBlocked:true,noProvider:true};
  }finally{ai.detach(chat);host.remove()}
})()
