(async()=>{
  const ai=plugin.ai,v=ai.app.vault,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const root={path:'学习',children:[]};
  const files=['我喜欢上午摄影。','我对摄影感兴趣。\n我曾经完成过摄影课程。','我的目标是拍摄一部短片。','我的目标是拍摄城市夜景。'].map((body,i)=>Object.assign(Object.create(TFile.prototype),{path:`学习/练习${i}.md`,extension:'md',body,stat:{ctime:1,mtime:1,size:60}}));
  v.getMarkdownFiles=()=>files;v.getAbstractFileByPath=p=>p===root.path?root:files.find(x=>x.path===p);
  const reads=[];v.read=async f=>{reads.push(f.path);return f.body};
  await ai.configure({...ai.config,enabled:true,allowVault:true,useMemory:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const legacy={path:files[0].path,key:'摄影',text:files[0].body,line:1,stamp:zInsightStamp(files[0]),digest:await zInsightDigest(files[0].body)};
  ai.app.saveLocalStorage(zInsightKey,[legacy]);
  const cp=zInsightCheckpoints(ai.app);cp.setEnabled(true);cp.commit([await zInsightDigest(JSON.stringify(['clues-v1',files[1].path,zInsightStamp(files[1])]))]);
  await ai.editMemory();const panel=document.querySelector('.zai-insights'),q=s=>panel.querySelector(s);
  const folder=q('.zi-folder');folder.value='学习';folder.onchange();await q('.zi-run').onclick();
  const types=[...panel.querySelectorAll('.zi-kind')];ok(types.map(x=>x.value).join(',')==='interest,experience,goal,goal','category scan / old checkpoint');
  for(const type of types){const card=type.closest('.zi-card');card.querySelector('.zi-key').value='摄影';await card.querySelector('.zi-save').onclick()}
  const rows=()=>zInsightRows(ai),recall=()=>zInsightRecall(ai,'摄影');
  ok(rows().length===4&&rows().some(x=>JSON.stringify(x)===JSON.stringify(legacy)),'legacy or same keyword overwritten');
  const first=recall();ok(first.text.includes('一部短片')&&!first.text.includes('城市夜景')&&!zInsightRecall(ai,'旅行').text,'conflict or unrelated');
  await q('.zi-save').onclick();ok(rows().length===4&&!first.valid()&&recall().text.includes('城市夜景'),'replacement');
  q('.zi-center').open=true;q('[data-kind="goal"]').click();ok(panel.querySelectorAll('.zi-center .zi-card').length===1,'category filter');
  const box=document.querySelector('.zai-memory');ok(box.scrollWidth<=box.clientWidth+2,'overflow');
  await q('.zi-toggle').onclick();ok(!recall().text.includes('城市夜景')&&recall().text.includes('上午摄影'),'pause affects wrong kind');await q('.zi-toggle').onclick();
  ai.review=async()=>true;let payload='';ai.provider.agent=async(c,m)=>{payload=JSON.stringify(m);return {content:'已收到'}};
  const signal=new AbortController().signal,draft=await ai.prepare('根据我的摄影背景给点建议',{scope:'agent'},signal);
  ok(await ai.approveDirect(draft,signal),'approval');reads.length=0;await ai.send(draft,{signal});
  ok(['【兴趣】','【偏好】','【目标】','【经历】','目标不代表已经完成'].every(x=>payload.includes(x))&&!payload.includes('学习/练习')&&!payload.includes('一部短片'),'typed payload');
  ok(reads.filter(p=>p===files[1].path).length===1,'duplicate source read');
  return {legacy:true,categories:true,oldCheckpoint:true,replacement:true,filter:true,typedPayload:true};
})()
