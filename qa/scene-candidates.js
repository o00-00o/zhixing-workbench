(async()=>{
  const ok=(v,msg)=>{if(!v)throw Error(msg)},day='2027-03-05',now=Date.parse(day+'T09:00+08:00');
  const kinds=['schedule','task','project','knowledge','growth','daily'];
  const config={enabled:true,allowBusiness:true,sceneCounts:true,allowVault:true,useMemory:true,sceneKinds:kinds,reminderMinutes:20,staleDays:7,briefHour:8};
  const rows=[
    {kind:'event',id:'SECRET-a',start:day+'T09:05',end:day+'T10:00'},
    {kind:'event',id:'SECRET-b',start:day+'T09:30',end:day+'T10:30'},
    {kind:'todo',id:'SECRET-c',due:day,dueTime:'09:10'},
    {kind:'todo',id:'SECRET-d',project:'PRIVATE',due:'2027-03-04',createdAt:now-10*86400000},
    {kind:'todo',id:'SECRET-e',done:true,completedAt:now-1000},
    {kind:'todo',id:'SECRET-f',done:true,completedAt:now-86400000}
  ].map(r=>({...r,title:'HIDDEN'}));
  let reads=0,lists=0;
  const ai={config,actions:plugin.ai.actions,index:{allowed:p=>!p.startsWith('BLOCK')},noteWatch:{active:true,list(){lists++;return [{get path(){throw Error('metadata read')},get text(){throw Error('body read')}}]}}};
  const owner={ai,options:{projects:['PRIVATE','BLOCK']},plan:{items(){reads++;return rows}}};
  const run=(patch={},time=now)=>{ai.config={...config,...patch};return zSceneCandidates(owner,time)};
  const all=run();ok(kinds.every(k=>all.some(r=>r.kind===k)),'missing kind');
  ok(all[0].id.startsWith('conflict:')&&all[0].target.name==='event'&&all[0].target.id==='SECRET-b','collision');
  ok(all.some(r=>r.target?.name==='todo'&&r.target.id==='SECRET-c'&&r.priority===0)&&all.some(r=>r.target?.id==='SECRET-d'&&r.priority===1),'deadline');
  ok(all.find(r=>r.kind==='growth').text.includes('1 项'),'today only');
  for(const {target,...r} of all){
    ok(!/SECRET|PRIVATE|BLOCK|HIDDEN/.test(JSON.stringify(r)),'leak');
    ok(r.choices.length===2&&r.choices.every(pair=>pair.length===2&&pair.every(Boolean)),'choices');
  }
  const before=reads;
  for(const key of ['enabled','sceneCounts','allowBusiness'])ok(!run({[key]:false}).some(r=>r.scope==='business')&&reads===before,'business gate '+key);
  const seen=lists;
  for(const key of ['enabled','allowVault','useMemory'])ok(!run({[key]:false,sceneKinds:['knowledge']}).length&&lists===seen,'watch gate '+key);
  ai.noteWatch.active=false;ok(!run({sceneKinds:['knowledge']}).length&&lists===seen,'inactive watch');
  ok(!run({sceneKinds:[]}).length&&reads===before,'categories');
  const daily=sceneStyle=>run({sceneKinds:['daily'],sceneStyle})[0];
  const styles=['smart','pro','warm','play','quiet'].map(daily);
  ok(new Set(styles.map(r=>r.text)).size===5&&new Set(styles.map(r=>r.id)).size===1,'style and stable key');
  ok(new Set([0,5,10].map(h=>run({sceneKinds:['daily']},now+h*3600000)[0].id)).size===3,'day parts');
  rows.forEach(r=>r.project='BLOCK');ok(run().every(r=>r.kind==='daily'),'excluded project');
  return {kinds,collision:true,deadline:true,privacy:true,styles:true,dayParts:true};
})()
