(async()=>{
  const ai=plugin.ai,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const defaults=zAIConfig({scenePet:true});
  ok(!defaults.sceneVoice&&defaults.sceneStyle==='smart'&&defaults.sceneLevel==='normal'&&defaults.sceneKinds.length===8,'legacy defaults');
  const bad=zAIConfig({sceneVoice:true,sceneStyle:'constructor',sceneLevel:1,sceneKinds:['care','care','invalid'],sceneCounts:true});
  ok(!bad.sceneVoice&&!bad.sceneCounts&&bad.sceneStyle==='smart'&&bad.sceneLevel==='normal'&&bad.sceneKinds.join()==='care','invalid options');
  ok(!zAIConfig({sceneKinds:[]}).sceneKinds.length,'empty selection');
  await ai.configure({...defaults,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const action=(box,name)=>[...box.querySelectorAll('button')].find(el=>el.textContent===name);
  const check=(box,name)=>[...box.querySelectorAll('label')].find(el=>el.textContent===name).querySelector('input');
  zOpenPetSettings(ai,document);
  const box=ai.petDialog,options=box.querySelector('.zais-scene-options');
  ok(options.hidden,'expression opt-in');check(box,'开启小知主动表达').click();
  ok(!options.hidden&&check(box,'允许模型自动写寄语').disabled,'model permission');
  const [style,level]=options.querySelectorAll('select');style.value='warm';level.value='active';
  for(const input of options.querySelectorAll('input'))input.checked=false;
  check(options,'关怀').click();
  let paints=0;const scene={paint(){paints++}};ai.scenes.add(scene);
  try{action(box,'重置提醒反馈').click();ok(paints===1,'feedback repaint')}finally{ai.scenes.delete(scene)}
  await action(box,'保存陪伴设置').onclick();
  const saved=()=>ai.config.sceneVoice&&ai.config.sceneStyle==='warm'&&ai.config.sceneLevel==='active'&&ai.config.sceneKinds.join()==='care';
  ok(saved()&&!ai.config.allowBusiness&&!ai.config.allowVault&&!ai.config.sceneCounts,'local settings');
  const before=ai.config,general=zAIOpenSettings(ai);await action(general,'保存设置').onclick();
  ok(ai.config!==before&&saved(),'general settings round trip');
  zOpenPetSettings(ai,document);const next=ai.petDialog;
  check(next,'开启本地陪伴').click();await action(next,'保存陪伴设置').onclick();
  ok(!ai.config.scenePet&&!ai.config.sceneVoice&&!ai.config.sceneAI&&!ai.config.scenePace&&!ai.config.sceneCity,'local opt-out');
  return {defaults:true,selection:true,resetPaint:true,permissions:true,roundTrip:true,optOut:true};
})()
