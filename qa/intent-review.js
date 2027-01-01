(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const cfg={...ai.config,accessMode:'custom',enabled:true,allowBusiness:true,history:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'};
  const host=add(document.body,'div','zxob'),requests=[];
  let ordinary=0,answer,preview,confirm=false;
  ai.prepare=async()=>{ordinary++;throw Error('ordinary chat')};
  ai.provider.chat=async(c,messages,options)=>{
    requests.push(messages);
    if(!options.beforeSend()||answer===null)throw Error('模拟服务不可用');
    return answer;
  };
  ai.review=async(title,hint,text)=>{preview=text;return confirm};
  await ai.configure(cfg);const chat=ai.attach(host);
  const send=async text=>{chat.input.value=text;await chat.send()};
  const last=()=>chat.log.querySelector('article:last-child');
  const count=()=>plan.items().filter(r=>r.state!=='deleted').length,base=count();
  const query='明天下午两点开一小时评审会，之后还要写总结',cmd='/帮我安排 '+query;
  await send('/帮我安排 不得外发的旧消息');ok(!requests.length&&!ordinary,'missing consent');
  await ai.configure({...cfg,allowBusiness:false});await send(cmd);
  ok(!requests.length&&!ordinary,'business disabled');await ai.configure(cfg);
  ai.app.saveLocalStorage(zAIReadKey,{policy:zReadPolicy(ai.config)});
  const date=chinaStamp(Date.now()+86400000).slice(0,10),todo={kind:'todo',title:'写总结',due:''},event={kind:'event',title:'评审会',start:date+'T14:00',end:date+'T15:00'};
  for(answer of [null,'not json',...['note','delete'].map(kind=>JSON.stringify({items:[todo,{...todo,kind}]})),JSON.stringify({items:[todo,{...event,id:'override'}]}),JSON.stringify({items:[todo,{...event,end:event.start}]}),JSON.stringify({items:[{...todo,due:'2099-02-30'}]})]){
    await send(cmd);ok(!last().querySelector('.zai-batch')&&last().textContent.includes('未写入')&&!ordinary&&count()===base,'invalid response');
  }
  answer=JSON.stringify({items:[todo,event]});await send(query);
  ok(requests.length===8&&requests.every(m=>m.length===2&&m[0].role==='system'&&m[1].role==='user'&&JSON.parse(m[1].content).描述===query&&Object.keys(JSON.parse(m[1].content)).length===2&&!JSON.stringify(m).includes('不得外发')),'request isolation');
  const card=last().querySelector('.zai-batch');ok(card&&last().textContent.includes(date)&&count()===base,'no auto-write: '+last().textContent);
  card.open=true;card.ontoggle();const submit=card.querySelector('.zb-submit');
  ok(submit.disabled&&!card.querySelector('.zb-pick:checked'),'default unchecked');
  card.querySelector('.zb-all').click();await submit.onclick();
  ok(preview.includes('写总结')&&preview.includes('14:00–15:00')&&count()===base,'cancel preview');
  const revision=plan.store.revision;confirm=true;await submit.onclick();
  ok(count()===base+2&&plan.store.revision===revision+1&&plan.items().some(r=>r.kind==='event'&&r.start===event.start&&r.title===event.title),'single commit: '+card.textContent);
  await chat.send(true);ok(requests.length===8&&!ordinary&&count()===base+2,'retry');
  ai.detach(chat);host.remove();return {authorization:true,isolated:true,strict:true,preview:true,cancel:true,atomic:true,retry:true};
})()
