(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const cfg={...ai.config,accessMode:'custom',enabled:true,allowBusiness:true,history:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'};
  const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0;z-index:9999;background:white';
  let requests=0;
  ai.prepare=async()=>{requests++;throw Error('ordinary chat')};
  await ai.configure({...cfg,autoEvent:true,autoTodo:true});
  const chat=ai.attach(host);chat.context={scope:'agent'};
  const before=plan.items().length;
  const sentence='明天上午10点参加项目周会，开会之前把上周的数据整理一下，下午再跟张总沟通一下预算。';
  chat.input.value=sentence;await chat.send();
  const card=chat.log.querySelector('article:last-child .zai-turn');
  ok(card&&card.textContent.includes('组合安排待确认'),'combined preview');
  ok(requests===0&&plan.items().length===before,'no write before confirm');
  const confirm=card.querySelector('[data-zai-action="combo-confirm"]');ok(confirm,'confirm action');await confirm.onclick();
  const rows=plan.items().slice(before),event=rows.find(r=>r.kind==='event'),todos=rows.filter(r=>r.kind==='todo');
  ok(event?.title==='参加项目周会'&&event.end.slice(11)==='11:00','event and proposed duration');
  ok(todos.length===2&&todos[0].title.includes('上周的数据整理')&&todos[1].title.includes('张总沟通'),'both todos');
  ok(event.tags.length&&todos.every(t=>t.tags.includes(event.tags[0])),'shared persistent association');
  ok(requests===0,'ordinary model not called');
  ai.detach(chat);host.remove();
  return {preview:true,atomicConfirmation:true,meeting:true,preMeetingTodo:true,afternoonTodo:true,sharedTag:true,isolated:true};
})()
