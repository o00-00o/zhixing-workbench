(async()=>{
  const ai=plugin.ai,v=ai.app.vault,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const dir={path:'随笔',children:[]},files=[],refs=new Set(),reads=[];
  v.on=(name,fn)=>{const ref={name,fn};refs.add(ref);return ref};v.offref=ref=>refs.delete(ref);
  const fire=(name,...args)=>{for(const r of [...refs])if(r.name===name)r.fn(...args)};
  v.getMarkdownFiles=()=>files;v.getAllFolders=()=>[dir];v.getAbstractFileByPath=p=>p===dir.path?dir:files.find(f=>f.path===p);
  v.read=async f=>{reads.push(f.path);return f.body};
  await ai.configure({...ai.config,enabled:true,allowVault:true,useMemory:true,exclude:['随笔/跳过'],provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  ai.provider.chat=ai.provider.agent=()=>{throw Error('unexpected network')};
  const q=s=>document.querySelector('.zai-insights '+s),wait=()=>new Promise(resolve=>setTimeout(resolve,750));
  async function start(){
    const folder=q('.zi-folder');folder.value=dir.path;folder.onchange();q('.zi-watch-start').click();
    ok(!ai.noteWatch?.active&&!refs.size,'implicit watch');q('.zi-watch-start').click();ok(ai.noteWatch.active&&refs.size===4,'watch missing');
  }
  await ai.editMemory();await start();ok(!reads.length,'old notes read');ai.cancelDialog();
  function make(path){const file=Object.assign(Object.create(TFile.prototype),{path,extension:'md',stat:{ctime:1,mtime:1,size:60},body:'我喜欢上午写作。'});files.push(file);fire('create',file);return file}
  const file=make('随笔/日记.md');make('随笔2/隔壁.md');make('随笔/跳过/私密.md');
  file.body='我喜欢下午写作。';fire('modify',file);fire('modify',file);await wait();
  ok(reads.length===1&&reads[0]===file.path&&ai.noteWatch.list().length===1&&!zInsightRows(ai).length,'scope or debounce');
  ok(!JSON.stringify(Object.keys(ai.noteWatch.list()[0])).includes('text'),'excerpt cached');
  await ai.editMemory();ok(q('.zi-watch-queue').value===file.path,'not visible after reopen');
  await q('.zi-watch-review').onclick();ok(q('.zi-watch .zi-text').value===file.body,'stale review');
  const dialog=q('.zi-watch').closest('dialog');ok(dialog.scrollWidth<=dialog.clientWidth+2,'dialog overflow');
  q('.zi-watch .zi-key').value='写作';await q('.zi-watch .zi-save').onclick();
  ok(zInsightRecall(ai,'写作').text.includes('下午')&&!ai.noteWatch.list().length,'save or queue cleanup');
  file.stat.mtime++;file.body='我对音乐感兴趣。';fire('modify',file);await wait();ok(q('.zi-watch-queue'),'no live refresh');
  const old=file.path;file.path='随笔2/日记.md';fire('rename',file,old);ok(!q('.zi-watch-queue')&&!ai.noteWatch.list().length,'moved note');
  make('随笔/新笔记.md');const n=reads.length;q('.zi-watch-stop').click();await wait();ok(!refs.size&&reads.length===n,'not stopped');
  await start();ai.index.pause();ok(!refs.size&&!ai.noteWatch.active,'pause leak');ai.index.resume();await ai.editMemory();await start();ai.revokeReadConsent();ok(!refs.size&&!ai.noteWatch,'revocation leak');
  return {emptyFolder:true,explicitStart:true,debounced:true,reopen:true,manualMemory:true,move:true,stop:true,pause:true,revoke:true};
})()
