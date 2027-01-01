(async()=>{
  // Browser fixture: keep the existing workbench, navigation and responsive styles.
  const view=plugin.currentWorkbench;
  if(!view?.assistantPanel?.isConnected)throw Error('请先打开模拟库工作台');
  const now=Date.now(),day=86400000,date=n=>chinaStamp(now-n*day).slice(0,10),today=date(0);
  const items=[
    {kind:'event',id:'walk',title:'街区漫步路线讨论',start:today+'T15:00',end:today+'T15:45'},
    {kind:'todo',id:'map',title:'校对老城手绘地图',due:today,urgent:true},
    {kind:'todo',id:'photo',title:'挑选展览封面照片',due:today,important:true},
    {kind:'todo',id:'place',title:'确认集合地点',due:date(1)},
    ...[0,1,1,2,4,4,4,5,6,8,9,11].map((days,i)=>({kind:'todo',id:'done-'+i,
      title:'整理街区访谈 '+(i+1),done:true,completedAt:now-days*day}))
  ];
  const notes=['漫步路线草稿','展览策划','街区访谈','老城建筑年表','巷口的老书店'].map((name,i)=>({
    path:name+'.md',stat:{mtime:now-[0,1,2,12,21][i]*day}
  }));
  const resolvedLinks={ [notes[0].path]:{[notes[3].path]:1},[notes[4].path]:{[notes[1].path]:1} };
  // Supply local inputs to this mount only. No settings, plan or vault writes.
  const storage=new Map(),app={vault:{getMarkdownFiles:()=>notes},metadataCache:{resolvedLinks},
    loadLocalStorage:key=>storage.get(key),saveLocalStorage:(key,value)=>storage.set(key,value)};
  const ai={app,actions:plugin.ai.actions,index:{allowed:()=>true},config:{...plugin.ai.config,
    enabled:true,allowBusiness:true,allowVault:true,briefEnabled:true,dayGuide:false,useMemory:false,sceneVoice:false}};
  const owner={app,ai,options:{projects:[]},plan:{items:()=>items,subscribe:()=>()=>{}}};
  const page=view.assistantPanel;
  view.brief.dispose();
  view.brief=zMountBrief(Object.assign(Object.create(view),{owner}));
  view.showAssistant();
  const card=id=>page.querySelector(`[data-card="${id}"]`);
  card('recall').querySelector('.zhc-action')?.click();
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  page.scrollTop=0;
  const measure=el=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    return {x:Math.round(x),y:Math.round(y),width:Math.round(width),height:Math.round(height),
      overflowX:el.scrollWidth-el.clientWidth,scrollHeight:el.scrollHeight};
  };
  const cards={};
  for(const id of ['brief','focus','week','recall']){
    const el=card(id);
    if(!el?.offsetHeight)throw Error('未显示卡片：'+id);
    cards[id]=measure(el);
  }
  for(const [id,text] of [['brief','街区漫步路线讨论'],['focus','校对老城手绘地图'],['recall','老城建筑年表']]){
    if(!card(id).textContent.includes(text))throw Error('未显示模拟内容：'+id);
  }
  return {mobile:Platform.isMobile,viewport:[innerWidth,innerHeight],root:measure(view.root),home:measure(page),cards,
    days:card('week').querySelectorAll('.zhw-day').length,links:card('recall').querySelectorAll('.zhc-row').length};
})()
