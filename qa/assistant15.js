(async()=>{
  const {ai,plan}=plugin,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const base={...ai.config,enabled:true,allowVault:true,allowWrites:true,allowBusiness:true,briefEnabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'};
  ai.provider.keyState=async()=> 'session';await ai.configure(base);
  const dialog=zAIOpenSettings(ai),names=['autoEvent','autoTodo','autoQuick','dayGuide'];
  const get=name=>dialog.querySelector(`[name="${name}"]`);
  for(const name of names){const el=get(name);ok(el&&!el.checked&&!el.disabled,'default '+name);el.click()}
  await [...dialog.querySelectorAll('button')].find(b=>b.textContent==='保存设置').onclick();
  ok(names.every(name=>ai.config[name]===true),'saved options '+dialog.textContent.slice(0,200));
  const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0;z-index:9999;background:white';
  const chat=ai.attach(host),send=async text=>{chat.input.value=text;await chat.send()};
  let network=0;ai.prepare=async()=>{network++;throw Error('ordinary')};ai.review=async()=>true;
  const before=plan.store.revision;
  for(const s of ['明天前往北京参会','速记功能很好','明天下午三点前不用交报告','明天上午十点参加周会','到九点'])await send(s);
  ok(plan.store.revision===before&&network===2,'ambiguous or negative');
  await send('明天上午十点到十一点参加周会');await send('往后推半小时吧');await send('提前半个小时提醒我');
  ok(plan.items().some(r=>r.title==='参加周会'&&r.start.endsWith('10:30')&&r.alarm===30),'integrated receipt');
  await send('添加待办：明天准备资料');await send('改到下午三点');
  ok(plan.store.revision===before+4,'stale target');
  const phrase='后天上午10点到11点参加项目周会，会前整理数据，下午再跟张总沟通预算';
  await send(phrase);const button=chat.log.querySelector('[data-zai-action="combo-confirm"]');ok(button,'combo route');
  ok(chat.log.textContent.includes('下午再跟张总'),'lost period');chat.draw();await button.onclick();ok(plan.store.revision===before+4,'detached');
  const live=chat.log.querySelector('[data-zai-action="combo-confirm"]');await live.onclick();await live.onclick();chat.draw();ok(plan.store.revision===before+5&&!chat.log.querySelector('[data-zai-action="combo-confirm"]'),'single write');
  ok(plan.items().some(r=>r.title==='整理数据'&&r.dueTime==='10:00'),'precondition time');
  ok(chat.log.scrollWidth<=chat.log.clientWidth+2,'overflow');
  await ai.configure({...ai.config,allowBusiness:false,allowVault:false});ok(names.every(name=>!ai.config[name])&&!chat.messages.length,'permission reset');
  ai.detach(chat);host.remove();return {settings:true,negative:true,continuity:true,crossIntent:true,detached:true,singleWrite:true,revocation:true};
})()
