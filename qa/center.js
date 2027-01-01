(async()=>{
  const ai=plugin.ai,v=ai.app.vault,assert=(ok,msg)=>{if(!ok)throw Error(msg)};
  const folder={path:'学习',children:[]},reads=[];
  const files=['我偏好午后阅读。','读书摘要。'].map((body,i)=>Object.assign(Object.create(TFile.prototype),{path:`学习/${i}.md`,extension:'md',body,stat:{size:24,ctime:1,mtime:1}}));
  v.getMarkdownFiles=()=>files;v.getAbstractFileByPath=p=>p===folder.path?folder:files.find(f=>f.path===p);
  v.read=async f=>{reads.push(f.path);return f.body};
  await ai.configure({...ai.config,enabled:true,allowVault:true,useMemory:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const q=s=>document.querySelector('.zai-insights '+s);
  async function open(){await ai.editMemory();const f=q('.zi-folder');f.value='学习';f.onchange()}
  const run=()=>q('.zi-run').onclick(),recall=()=>zInsightRecall(ai,'安排阅读');
  await open();assert(!q('.zi-checkpoints').checked,'unexpected opt in');q('.zi-checkpoints').click();await run();
  assert(reads.length===2&&q('.zi-text'),'first page');
  q('.zi-key').value='阅读';await q('.zi-save').onclick();const old=recall();assert(old.text,'not saved');
  q('.zi-center').open=true;const box=document.querySelector('.zai-memory');assert(box.scrollWidth<=box.clientWidth+2,'overflow');
  await q('.zi-toggle').onclick();assert(!old.valid()&&!recall().text&&q('.zi-summary').textContent.includes('已暂停 1'),'pause');
  await open();reads.length=0;await run();assert(reads.length===1&&reads[0]===files[0].path&&!recall().text,'checkpoint or persistence');
  files[0].body='我偏好早上阅读。';await q('.zi-toggle').onclick();assert(!recall().text,'source mismatch');
  files[0].body='我偏好午后阅读。';await q('.zi-toggle').onclick();assert(recall().text,'restore');
  files[1].stat.mtime++;reads.length=0;await run();assert(reads.length===1&&reads[0]===files[1].path,'modified file');
  files[0].stat.mtime++;await open();assert(q('.zi-summary').textContent.includes('待核对 1')&&!recall().text,'stale');
  await q('.zi-recheck').onclick();assert(q('.zi-text'),'source recheck');
  q('.zi-checkpoints').click();await open();reads.length=0;await run();assert(reads.length===2&&!q('.zi-checkpoints').checked,'clear');
  return {pause:true,restore:true,recheck:true,digestMismatch:true,reopen:true,clear:true};
})()
