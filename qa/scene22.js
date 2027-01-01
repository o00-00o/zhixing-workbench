(async()=>{
  const {ai,plan}=plugin,scene=[...ai.scenes][0],ok=(v,label)=>{if(!v)throw Error(label+' '+scene.line.textContent)};
  const day='2027-03-15',at=time=>Date.parse(day+'T'+time+':00+08:00'),realNow=Date.now;
  let now=at('09:00'),requests=0,opened,answer,visit;
  const cfg={...ai.config,accessMode:'custom',enabled:true,allowBusiness:true,scenePet:true,sceneVoice:true,sceneCounts:true,sceneKinds:['schedule'],reminderMinutes:20,briefEnabled:false,autoEvent:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'};
  const host=add(document.body,'div','zxob');let chat;
  const paint=()=>{scene.visible=true;scene.paint()};
  try{
    Date.now=()=>now;await ai.configure(cfg);zSceneReset(ai);
    plan.save({kind:'event',title:'不应外泄',start:day+'T09:10',end:day+'T09:45'});
    const row=plan.items().find(x=>x.title==='不应外泄');
    chat=ai.attach(host);ai.openChat=context=>{opened=context;chat.open(context)};
    ai.prepare=async(text,c)=>{answer={text,c};return {scope:'agent'}};ai.approveDirect=async()=>true;
    ai.send=async()=>{requests++;return {content:'已回复'}};
    plugin.manage=(...args)=>{visit=args};paint();
    const item=scene.message;
    ok(item.target?.id===row.id&&!scene.line.textContent.includes(row.title)&&scene.face.dataset.mood===item.mood,'target');
    scene.hit.click();ok(opened?.scene?.text===item.text&&!JSON.stringify(opened).includes(row.id)&&!requests,'local');
    const rev=plan.store.revision;chat.input.value='明天上午十点到十一点参加周会';chat.input.oninput();await chat.send();
    ok(requests===1&&answer.c.quoted&&answer.text.includes(item.text)&&!answer.text.includes(row.title)&&plan.store.revision===rev,'quote '+chat.status.textContent);
    paint();ok(!scene.message.id,'handled');
    zSceneReset(ai);paint();scene.hit.click();await chat.root.querySelector('[data-zai-action="scene-visit"]').onclick();ok(visit?.[3]===row.id,'local visit');
    zSceneReset(ai);paint();scene.hit.click();chat.input.value='接着说';chat.input.oninput();
    plan.save({...row,start:day+'T10:00',end:day+'T10:45'});await chat.send();ok(requests===1&&!chat.topic,'stale');
    paint();scene.hit.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    scene.hero.querySelector('.zh-scene-feedback [data-action="today"]').click();await Promise.resolve();paint();ok(!scene.message.id,'feedback');
    zSceneReset(ai);await ai.configure({...cfg,briefEnabled:true});
    ai.app.saveLocalStorage('zhixing-brief-v1',{day,ignored:true});paint();ok(!scene.message.id,'brief mute');
    await ai.configure({...cfg,allowBusiness:false});paint();ok(!scene.message.id,'revoked');
    await ai.configure({...cfg,sceneKinds:['daily']});zSceneReset(ai);
    for(const [clock,phase] of [['09:00','morning'],['12:00','afternoon'],['18:00','evening']]){
      now=at(clock);paint();ok(scene.message.id?.startsWith(phase+':'),'period '+phase);
      ok(scene.line.scrollWidth<=scene.line.clientWidth+2,'overflow');
    }
    now=at('22:00');paint();ok(!scene.message.id&&scene.invite.hidden&&scene.line.hidden,'night');
    now=at('14:00');await ai.configure({...cfg,sceneLevel:'silent'});paint();ok(scene.line.hidden,'silent');
    await ai.configure({...cfg,sceneVoice:false});paint();ok(scene.line.textContent&&!scene.message.id,'legacy');
    return {continuity:true,noImplicitWrite:true,visit:true,outdated:true,handled:true,feedback:true,brief:true,revocation:true,periods:true,silent:true,legacy:true};
  }finally{Date.now=realNow;if(chat)ai.detach(chat);host.remove()}
})()
