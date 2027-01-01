(async()=>{
  const ai=plugin.ai,vault=plugin.app.vault,ok=(value,message)=>{if(!value)throw Error(message)};
  const mtime=Date.now(),reads=[],contents=new Map();
  const folders=new Map(['学习','学习/子','学习/排除','学习2'].map(path=>[path,{path,name:path.split('/').pop(),children:[]}]));
  const root=folders.get('学习'),sub=folders.get('学习/子'),other=folders.get('学习2');
  root.children.push(sub,folders.get('学习/排除'));
  function note(dir,name,text){
    const file=Object.assign(Object.create(TFile.prototype),{
      path:dir+'/'+name,name,basename:name.slice(0,-3),extension:'md',parent:folders.get(dir),
      stat:{ctime:mtime,mtime,size:new TextEncoder().encode(text).length}
    });
    file.parent.children.push(file);contents.set(file,text);return file;
  }
  const a=note('学习','a.md','我喜欢上午写方案。'),b=note('学习/子','b.md','我喜欢晚上读小说。');
  note('学习/排除','c.md','我喜欢周末去爬山。');
  note('学习2','d.md','我喜欢午后喝咖啡。');
  vault.getMarkdownFiles=()=>[...contents.keys()];
  vault.getAbstractFileByPath=path=>folders.get(path)||vault.getMarkdownFiles().find(f=>f.path===path)||null;
  vault.read=async file=>{reads.push(file.path);return contents.get(file)};
  await ai.configure({...ai.config,enabled:true,allowVault:true,useMemory:true,exclude:['学习/排除'],provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  await ai.editMemory();
  const panel=document.querySelector('.zai-insights');ok(panel,'missing insights panel');
  const folder=panel.querySelector('select.zi-folder');ok(folder,'missing folder picker');
  folder.value='学习';ok(folder.value==='学习','missing 学习 option');await folder.onchange();
  const before=JSON.stringify(zInsightRows(ai));
  async function scan(stage,expectedReads,expectedFiles,selector='.zi-run'){
    const run=panel.querySelector(selector);ok(run&&!run.disabled,stage+': scan unavailable');
    await run.onclick();
    check(stage,expectedReads,expectedFiles);
  }
  function check(stage,expectedReads,expectedFiles){
    ok(reads.length===expectedReads,stage+': unexpected reads '+JSON.stringify(reads));
    const texts=[...panel.querySelectorAll('.zi-text')].map(input=>input.value);
    ok(texts.length===expectedFiles.length&&expectedFiles.every(f=>texts.includes(contents.get(f))),stage+': unexpected candidates '+JSON.stringify(texts));
    ok(JSON.stringify(zInsightRows(ai))===before&&!zInsightRecall(ai,'上午写方案、下午写方案、晚上读小说').text,stage+': automatically remembered candidates');
  }
  await scan('initial',2,[a,b]);
  ok(reads.includes(a.path)&&reads.includes(b.path),'wrong folder scope '+JSON.stringify(reads));
  await scan('unchanged',2,[a,b]);
  a.stat.mtime+=2000;contents.set(a,'我喜欢下午写方案。');
  await scan('modified',3,[a,b]);ok(reads[2]===a.path,'wrong note reread');
  sub.children.splice(sub.children.indexOf(b),1);b.path='学习2/b.md';b.parent=other;other.children.push(b);
  await scan('moved',3,[a]);
  const extra=Array.from({length:21},(_,i)=>note('学习',`p${i+10}.md`,`我喜欢阅读第${i+10}卷。`));
  const read=vault.read,pause=panel.querySelector('.zi-pause');
  vault.read=async file=>{
    vault.read=read;
    if(!pause.hidden&&!pause.disabled)pause.click();
    return read(file);
  };
  await scan('paused',4,[a,extra[0]]);
  await scan('resumed',22,[a,...extra.slice(0,19)]);
  await scan('next page',24,extra.slice(19),'.zi-next');
  ok(panel.querySelector('.zi-next').disabled,'next enabled beyond last page');
  extra[19].stat.mtime+=2000;
  let release;
  vault.read=file=>new Promise(resolve=>{
    const result=read(file);release=()=>resolve(result);
  });
  const pending=panel.querySelector('.zi-run').onclick();
  ok(release,'expected pending read on second page');
  vault.read=read;
  folder.value='学习2';ok(folder.value==='学习2','missing 学习2 option');await folder.onchange();
  const d=vault.getAbstractFileByPath('学习2/d.md');
  await scan('switched folder',27,[b,d]);
  release();await pending;
  check('discarded stale read',27,[b,d]);
  await panel.querySelector('.zi-clear').onclick();
  check('cleared',27,[]);
  ok(!folder.value&&panel.querySelector('.zi-run').disabled,'clear did not reset folder');
  return {reads,folderScope:true,manualConfirmation:true,unchangedSkipped:true,modifiedOnly:true,movedRemoved:true,pauseResume:true,pagination:true,staleDiscarded:true,cleared:true};
})()
