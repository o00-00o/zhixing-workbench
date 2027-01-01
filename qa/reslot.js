(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const day=n=>chinaStamp(Date.now()+n*86400000).slice(0,10),date=day(1);
  const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0;z-index:9999;background:white';
  let requests=0,review='';
  ai.prepare=async()=>{requests++;throw Error('unexpected network')};
  await ai.configure({...ai.config,accessMode:'custom',enabled:true,allowBusiness:true,autoEvent:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const chat=ai.attach(host),send=async t=>{chat.input.value=t;await chat.send()};
  const card=()=>chat.log.querySelector('article:last-child .zai-auto-event');
  const buttons=()=>Array.from(card().querySelectorAll('[data-zai-action="event-reslot"]'));
  const rows=()=>plan.items().filter(i=>i.kind==='event'&&i.state!=='deleted'&&i.title==='参加例会');
  const busy=(start,end,repeat='')=>plan.save({kind:'event',title:'不可泄露',start,end,repeat});
  busy(day(0)+'T23:00',date+'T10:30');busy(day(0)+'T10:30',day(0)+'T11:00','daily');
  const text='明天上午10点到10点半参加例会';await send(text);
  ok(buttons().map(b=>b.textContent).join(',')==='11:00–11:30,11:30–12:00'&&!card().textContent.includes('不可泄露'),'choices: '+card().textContent);
  ai.review=async(...args)=>{review=args.join(' ');return false};await buttons()[0].onclick();
  ok(!rows().length&&review.includes('11:00–11:30')&&!review.includes('不可泄露'),'cancel or privacy');
  ai.review=async()=>{busy(date+'T11:00',date+'T11:30');return true};await buttons()[0].onclick();
  ok(!rows().length,'occupied during review');
  await send(text);ok(buttons()[1].textContent==='13:30–14:00','lunch');
  ai.review=async()=>true;const old=buttons()[0];await Promise.all([old.onclick(),buttons()[1].onclick()]);await old.onclick();
  ok(rows().length===1&&rows()[0].start===date+'T11:30'&&rows()[0].end===date+'T12:00'&&!buttons().length&&card().textContent.includes('已添加'),'save once');
  await card().querySelector('[data-zai-action="event-undo"]').onclick();ok(!rows().length&&card().textContent.includes('已撤销'),'undo');
  busy(day(2),day(3));await send('后天上午10点到10点半参加例会');ok(!buttons().length&&!rows().length,'all day');
  await send(text);ai.review=async()=>{await ai.configure({...ai.config,autoEvent:false});return true};await buttons()[0].onclick();
  ok(!requests&&!rows().length,'permission or network');
  ai.detach(chat);host.remove();return {overnight:true,repeat:true,allDay:true,cancel:true,recheck:true,undo:true,permission:true,local:true};
})()
