(async()=>{
  const ai=plugin.ai,app=ai.app,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const day='2027-01-05',at=time=>Date.parse(day+'T'+time+':00+08:00'),realNow=Date.now;
  let now=at('11:59'),reads=0,remote=0,brief;
  await ai.configure({...ai.config,enabled:true,useMemory:false,allowVault:false,allowBusiness:true,briefEnabled:true,dayGuide:true});
  ai.provider.chat=ai.provider.agent=()=>{remote++;throw Error('network')};
  app.saveLocalStorage(zHomeLayoutKey,{hidden:['week','recall','brief']});
  const todo={kind:'todo',id:'open',title:'检查方案',due:day},done={...todo,id:'done',done:true,completedAt:at('00:00')};
  const event={kind:'event',id:'meeting',title:'午后例会',start:day+'T13:00',end:day+'T14:00'};
  const excluded={project:'排除项目',title:'不可见'};
  const items=[todo,done,event,{...done,id:'old',completedAt:at('00:00')-1},{...done,id:'future',completedAt:at('19:00')},
    {...event,...excluded,id:'secret',start:day+'T12:15'},{...done,...excluded,id:'private'},{...todo,...excluded,id:'open'}];
  const original=JSON.stringify(items),plan={items:()=>{reads++;return items},subscribe:()=>()=>{}};
  const root=add(document.body,'div','zxob zb-home');root.style.cssText='position:fixed;inset:0;width:300px;overflow:auto;z-index:9999;background:white';
  const page=add(root,'div','zb-home'),owner={app,ai,options:{projects:['排除项目']},plan};
  const guide=()=>root.querySelector('.zhc-guide'),phase=()=>guide()?.dataset.phase;
  const allowed=ai.index.allowed;ai.index.allowed=p=>!p.startsWith('排除项目');Date.now=()=>now;
  try{
    brief=zMountBrief({root,assistantPanel:page,owner});
    ok(reads===1&&phase()==='morning'&&guide().textContent.includes('午后例会'),'morning '+root.textContent);
    ok(!root.textContent.includes('不可见')&&root.querySelector('.zhc-focus-line'),'excluded project or focus');
    ok(guide().scrollWidth<=guide().clientWidth+2,'overflow');
    guide().querySelector('button:last-child').click();brief.check();
    ok(phase()==='evening'&&guide().textContent.includes('完成了 1 项'),'manual / filtered completion');
    now=at('12:00');brief.check();ok(phase()==='day','noon');
    now=at('18:00');brief.check();ok(phase()==='evening','evening');
    now=at('00:00')+86400000;brief.check();ok(phase()==='morning'&&!guide().textContent.includes('午后例会'),'rollover');
    for(const key of ['dayGuide','briefEnabled','allowBusiness','enabled']){
      ai.config={...ai.config,[key]:false};brief.check();ok(!guide(),'disabled '+key);
      if(key==='dayGuide')ok(root.querySelector('.zhc-focus-line'),'legacy focus');
      ai.config={...ai.config,[key]:true};brief.check();ok(guide(),'restore '+key);
    }
    ok(!remote&&JSON.stringify(items)===original,'local read only');
    return {periods:true,manual:true,privacy:true,local:true,focus:true,permissions:true};
  }finally{Date.now=realNow;ai.index.allowed=allowed;brief?.dispose();root.remove()}
})()
