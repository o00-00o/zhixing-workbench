(async()=>{
  const ai=plugin.ai,app=ai.app,v=app.vault,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const day='2027-01-05',now=Date.parse(day+'T08:13:00+08:00'),realNow=Date.now;
  const task={kind:'todo',title:'整理春季方案',id:'focus-task',due:day,dueTime:'11:15',urgent:true};
  const event=(start,end,extra={})=>({kind:'event',id:start,title:'日程',start,end,...extra});
  const events=[event('2027-01-04T22:00',day+'T09:00'),event('2026-12-29T08:50','2026-12-29T09:35',{repeat:'weekly'}),event(day+'T09:30',day+'T10:01')];
  const gap=(list,t=task)=>zFocusGap(list,t,now,'morning');
  ok(gap(events)==='10:05–10:35','overlap/cross-day/weekly');
  ok(gap([event(day,'2027-01-06')])===null,'all day');ok(gap([event('2027-01-04',day)])==='08:20–08:50','exclusive end');
  ok(gap([event(day+'T08:00','')])===null,'unknown end');ok(gap(events,{...task,dueTime:'10:30'})===null,'deadline');
  ok(gap([event(day+'T08:50',day+'T09:45')])==='08:20–08:50','touching');
  const body='我喜欢上午写方案。',file=Object.assign(Object.create(TFile.prototype),{path:'记录/工作习惯.md',extension:'md',stat:{ctime:1,mtime:1,size:30}});
  let reads=0,content=body,release,remote=0;const refs=new Set();
  v.on=(event,fn)=>{const ref={event,fn};refs.add(ref);return ref};v.offref=ref=>refs.delete(ref);
  v.getMarkdownFiles=()=>[file];v.getAbstractFileByPath=p=>p===file.path?file:null;v.read=async()=>{reads++;return content};
  await ai.configure({...ai.config,enabled:true,useMemory:true,allowVault:true,allowBusiness:true,briefEnabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  ai.provider.chat=ai.provider.agent=()=>{remote++;throw Error('network')};
  const pref={kind:'preference',key:'方案',path:file.path,stamp:zInsightStamp(file),line:1,digest:await zInsightDigest(body),text:body};
  app.saveLocalStorage(zInsightKey,[pref]);app.saveLocalStorage(zHomeLayoutKey,{hidden:['week','recall']});
  app.saveLocalStorage(zFocusMuteKey,null);
  const root=add(document.body,'div','zxob zb-home');root.style.cssText='position:fixed;inset:0;overflow:auto;z-index:9999;background:white';
  const page=add(root,'div','zb-home'),plan={items:()=>[task,...events],subscribe:()=>()=>{}},owner={app,ai,options:{projects:[]},plan};
  const view={root,assistantPanel:page,owner},slot=()=>root.querySelector('.zhc-time-suggestion');
  const tick=()=>new Promise(res=>setTimeout(res,40));Date.now=()=>now;
  try{
    const brief=view.brief=zMountBrief(view);release=()=>brief.dispose();await tick();
    ok(root.querySelector('.zhc-focus-line')&&!slot()&&!reads,'opt in');
    await ai.editMemory();const pick=document.querySelector('.zi-window[data-window="morning"]');ok(pick,'window setting');await pick.onclick();ai.cancelDialog();
    brief.check();await tick();ok(slot()?.textContent.includes('10:05–10:35'),'slot missing '+root.textContent);
    ok(!slot().textContent.includes(body)&&!slot().textContent.includes(file.path)&&!remote,'privacy');ok(slot().scrollWidth<=slot().clientWidth+2,'overflow');
    for(const r of [...refs])if(r.event==='modify')r.fn(file);ok(!slot(),'source event');
    content='我喜欢下午写方案。';brief.check();await tick();ok(!slot(),'changed digest');content=body;
    const saved=zInsightRows(ai)[0];app.saveLocalStorage(zInsightKey,[saved,{...saved,key:'春季',focusWindow:'afternoon'}]);brief.check();await tick();ok(!slot(),'conflict');
    app.saveLocalStorage(zInsightKey,[{...saved,paused:true}]);brief.check();await tick();ok(!slot(),'paused');
    app.saveLocalStorage(zInsightKey,[saved]);brief.check();await tick();ok(slot(),'restore');slot().querySelector('button:last-child').click();brief.check();await tick();ok(!slot()&&root.querySelector('.zhc-focus-line'),'dismiss');
    return {optIn:true,weekly:true,crossDay:true,deadline:true,allDay:true,privacy:true,conflict:true,sourceChange:true,mute:true};
  }finally{Date.now=realNow;release?.();root.remove()}
})()
