// Separate from general memory: never send unmatched entries or source paths.
const zInsightKey='zhixing.note-preferences.v1';
function zInsightEnabled(ai){return !ai.closed&&ai.config.enabled&&ai.config.allowVault&&ai.config.useMemory}
function zInsightFile(ai,path){
  if(!zInsightEnabled(ai)||!ai.index.allowed(path)||!path.endsWith('.md'))return null;
  const f=ai.app.vault.getAbstractFileByPath(path);
  return f instanceof TFile&&f.path===path&&f.stat.size<=262144?f:null;
}
function zInsightStamp(file){return [file.stat.ctime,file.stat.mtime,file.stat.size].join(':')}
async function zInsightDigest(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
function zInsightRows(ai){
  const list=ai.app.loadLocalStorage(zInsightKey)??[];
  if(!Array.isArray(list)||list.length>50||!list.every(r=>r&&['key','path','stamp','digest','text'].every(k=>typeof r[k]==='string')&&r.key.length>=2&&r.key.length<=24&&r.text.length<=120&&Number.isInteger(r.line)))throw Error('本机笔记偏好格式异常');
  return list;
}
function zInsightRecall(ai,query){
  const empty={text:'',valid:()=>true};
  if(!zInsightEnabled(ai))return empty;
  const config=ai.config,question=query.toLowerCase();let rows;
  try{rows=zInsightRows(ai)}catch{return empty}
  const matches=[];
  for(const r of rows){
    if(!question.includes(r.key.toLowerCase()))continue;
    const file=zInsightFile(ai,r.path);
    if(file&&zInsightStamp(file)===r.stamp)matches.push({r,file});
    if(matches.length===3)break;
  }
  if(!matches.length)return empty;
  const valid=()=>{
    try{
      const current=zInsightRows(ai).map(r=>JSON.stringify(r));
      return config===ai.config&&matches.every(({r,file})=>current.includes(JSON.stringify(r))&&zInsightFile(ai,r.path)===file&&zInsightStamp(file)===r.stamp);
    }catch{return false}
  };
  async function verify(){
    for(const {r,file} of matches){
      if(!valid()||await zInsightDigest(await ai.app.vault.read(file))!==r.digest||!valid())throw Error('笔记来源已变化，请在「记忆与偏好」核对。');
    }
  }
  return {text:matches.map(({r})=>r.text).join('\n'),valid,verify};
}
function zInsightPanel(ai,box,close){
  const config=ai.config,{vault,workspace}=ai.app,section=add(box,'section','zai-insights');
  const live=()=>box.isConnected&&config===ai.config&&zInsightEnabled(ai);
  add(section,'strong','','从笔记发现偏好');
  const enabled=zInsightEnabled(ai);
  add(section,'small','',enabled?'只在本机检查所选笔记，不改原文。确认后保存到本机；智能问答包含关键词时，可向模型发送确认的文字，不含来源路径。':'需开启笔记检索和记忆。已存条目仍可在此忘记。');
  const select=add(section,'select');select.setAttribute('aria-label','来源笔记');
  const scan=button(section,'本机查找',scanNote,'zi-scan');
  select.hidden=scan.hidden=!enabled;
  const status=add(section,'small'),candidates=add(section,'div','zi-list');status.setAttribute('role','status');
  const saved=add(section,'div','zi-list');let generation=0;
  function persist(rows){
    ai.app.saveLocalStorage(zInsightKey,rows);
    if(JSON.stringify(zInsightRows(ai))!==JSON.stringify(rows))throw Error('保存未确认');
    paint();
  }
  function paint(){
    saved.replaceChildren();let rows;
    try{rows=zInsightRows(ai)}catch{status.textContent='无法读取本机偏好。';return}
    for(const r of rows){
      const card=add(saved,'div','zi-card'),file=zInsightFile(ai,r.path);
      const active=file&&zInsightStamp(file)===r.stamp;
      add(card,'small','',active?`${r.path} · 第 ${r.line} 行 · 关键词：${r.key}`:'已停用 · 来源或授权变化，请重新核对');
      if(active){
        add(card,'div','',r.text);
        button(card,'查看原句',async()=>{
          try{
            if(!live()||file!==zInsightFile(ai,r.path)||await zInsightDigest(await vault.read(file))!==r.digest||!live()||file!==zInsightFile(ai,r.path))throw Error();
            close();ai.sheet?.close();await workspace.getLeaf('tab').openFile(file,{active:true,eState:{line:r.line-1}});
          }catch{new Notice('来源不可用或已变化，请重新核对。')}
        });
      }
      let armed=false;
      const forget=button(card,'忘记',()=>{
        if(!box.isConnected)return;
        if(!armed){armed=true;forget.textContent='确认忘记这条偏好';return}
        try{persist(zInsightRows(ai).filter(x=>JSON.stringify(x)!==JSON.stringify(r)));status.textContent='已移除本机偏好，不删除原笔记或既往对话。'}
        catch{status.textContent='未能确认移除，请重新打开核对。'}
      },'zi-forget');
    }
  }
  paint();if(!enabled)return;
  const current=workspace.getActiveFile?.()||workspace.activeEditor?.file||ai.referenceFile;
  add(select,'option','','选择笔记（≤256 KB）').value='';
  const files=vault.getMarkdownFiles().filter(f=>zInsightFile(ai,f.path)===f).sort((a,b)=>b.stat.mtime-a.stat.mtime);
  const search=add(section,'input');search.placeholder='按路径筛选笔记';search.setAttribute('aria-label',search.placeholder);search.style.gridColumn='1/-1';select.before(search);
  function fill(){
    const term=search.value.trim().toLowerCase();select.length=1;
    const found=files.filter(f=>f.path.toLowerCase().includes(term)).slice(0,80);
    if(!term&&files.includes(current)&&!found.includes(current))found.unshift(current);
    for(const f of found)add(select,'option','',f.path).value=f.path;
    if(!term&&files.includes(current))select.value=current.path;
    select.onchange();if(files.length>80)status.textContent='优先列出最近 80 篇，可按路径筛选。';
  }
  const folder=add(section,'select','zi-folder');folder.setAttribute('aria-label','仅本次检查的目录');
  const run=button(section,'检查目录',scanFolder,'zi-run');
  const note=add(section,'small','','含子目录 · 每批最多 20 篇，每篇 ≤256 KB。只在此窗口暂存线索，关闭即清除未保存的结果。');
  const controls=add(section,'div','zi-controls');
  const previous=button(controls,'上一批',()=>turn(-1),'zi-prev'),next=button(controls,'下一批',()=>turn(1),'zi-next');
  const pause=button(controls,'暂停',()=>{paused=true;pause.disabled=true},'zi-pause');
  button(controls,'清除本次结果',()=>{folder.value='';folder.onchange()},'zi-clear');
  status.before(folder,run,note,controls);
  const directories=new Set();
  for(const f of files){
    let path=f.path;
    while(path.includes('/')){
      path=path.slice(0,path.lastIndexOf('/'));if(directories.has(path))break;
      if(ai.index.allowed(path)&&Array.isArray(vault.getAbstractFileByPath(path)?.children))directories.add(path);
    }
  }
  add(folder,'option','','或选择一个目录').value='';
  for(const path of [...directories].sort())add(folder,'option','',path).value=path;
  // No durable cache of unconfirmed text. Keep at most 20 pages in this dialog.
  const cache=new Map(),pageSize=20;let page=0,paused=false,running=false,root=null;
  function allowedRoot(){
    const p=folder.value;
    return live()&&p&&root&&root.path===p&&ai.index.allowed(p)&&vault.getAbstractFileByPath(p)===root&&Array.isArray(root.children);
  }
  function collect(){
    if(!allowedRoot())return [];
    const prefix=folder.value+'/';
    return vault.getMarkdownFiles().filter(f=>f.path.startsWith(prefix)&&zInsightFile(ai,f.path)===f).sort((a,b)=>a.path.localeCompare(b.path));
  }
  function navigation(count){
    controls.hidden=!folder.value;pause.hidden=!running;pause.disabled=false;
    previous.disabled=running||page===0;next.disabled=running||(page+1)*pageSize>=count;
    run.disabled=running||!folder.value;run.textContent=running?'检查中…':paused?'继续检查':cache.size?'检查变化':'检查目录';
  }
  function reset(){
    generation++;paused=running=false;cache.clear();page=0;candidates.replaceChildren();status.textContent='';
    root=folder.value?vault.getAbstractFileByPath(folder.value):null;navigation(0);
  }
  folder.onchange=()=>{
    reset();if(!folder.value)return;
    select.value='';scan.disabled=true;
    const count=collect().length;navigation(count);status.textContent=`${folder.value} · 可检查 ${count} 篇。点击后才读取正文。`;
  };
  select.onchange=()=>{folder.value='';reset();scan.disabled=!select.value};
  search.oninput=fill;fill();
  function turn(delta){page+=delta;return scanFolder()}
  async function scanFolder(){
    if(running)return;
    if(!allowedRoot()){reset();status.textContent='目录或授权已变化，请重新选择。';return}
    const id=++generation,paths=collect(),prefix=folder.value+'/';
    const active=()=>generation===id&&allowedRoot();
    const valid=r=>active()&&r.path.startsWith(prefix)&&zInsightFile(ai,r.path)===r.file&&zInsightStamp(r.file)===r.stamp;
    const present=new Set(paths);
    for(const [path,row] of cache)if(!present.has(row.file)||!valid(row))cache.delete(path);
    page=Math.min(page,Math.max(0,Math.ceil(paths.length/pageSize)-1));
    const batch=paths.slice(page*pageSize,(page+1)*pageSize).map(file=>({file,path:file.path,stamp:zInsightStamp(file)}));
    running=true;paused=false;navigation(paths.length);candidates.replaceChildren();
    let read=0,reused=0,failed=0,count=0;
    try{
      for(const row of batch){
        if(!active()||paused)break;
        if(!valid(row)){failed++;continue}
        const cached=cache.get(row.path);
        if(cached&&valid(cached)){cache.delete(row.path);cache.set(row.path,cached);reused++;continue}
        status.textContent=`第 ${page+1} 批 · 正在检查 ${read+reused+failed+1}/${batch.length}`;
        try{
          const body=await vault.read(row.file);
          if(!valid(row)){failed++;continue}
          row.digest=await zInsightDigest(body);
          if(!valid(row)){failed++;continue}
          row.clues=zNoteClues(body);cache.set(row.path,row);read++;
        }catch{failed++}
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(!active())return;
      while(cache.size>400)cache.delete(cache.keys().next().value);
      const savedRows=zInsightRows(ai);
      for(const {path} of batch){
        const r=cache.get(path);if(!r||!valid(r))continue;
        const clues=r.clues.filter(c=>!savedRows.some(x=>x.path===path&&x.digest===r.digest&&x.line===c.line));
        if(!clues.length)continue;
        const group=add(candidates,'details','zi-group');group.open=count===0;
        add(group,'summary','',`${path} · ${clues.length} 条`);count+=clues.length;
        showClues(group,r,clues,()=>valid(r),clue=>{
          r.clues=r.clues.filter(c=>c!==clue);
          if(!group.querySelector('.zi-card'))group.remove();
          else group.querySelector('summary').textContent=`${path} · ${group.querySelectorAll('.zi-card').length} 条`;
        });
      }
      status.textContent=`${paused?'已暂停 · ':''}第 ${page+1}/${Math.max(1,Math.ceil(paths.length/pageSize))} 批 · 新读 ${read} 篇，复用 ${reused} 篇，待核对 ${count} 条${failed?'，未读成功 '+failed+' 篇':''}。`;
      paint();
    }catch{if(active())status.textContent='本次检查未完成，请重新核对。'}
    finally{
      if(id===generation){
        if(!allowedRoot()){reset();status.textContent='目录或授权变化，已停止。'}
        else{running=false;navigation(paths.length)}
      }
    }
  }
  async function scanNote(){
    const id=++generation,path=select.value,file=zInsightFile(ai,path);
    if(!live()||!file){status.textContent='笔记或授权已变化，请重新打开。';return}
    const stamp=zInsightStamp(file),fresh=()=>live()&&id===generation&&zInsightFile(ai,path)===file&&stamp===zInsightStamp(file);
    candidates.replaceChildren();scan.disabled=true;status.textContent='正在本机检查…';
    try{
      const text=await vault.read(file),digest=await zInsightDigest(text);
      if(!fresh())throw Error();
      const clues=zNoteClues(text);
      status.textContent=clues.length?'请核对是否为自己的长期偏好。相同关键词只保留一条，修改后可重新确认。':'没找到独立的中文偏好句，例如“我喜欢上午写方案。”';
      showClues(candidates,{path,file,digest,stamp},clues,fresh,()=>{});
    }catch{if(id===generation)status.textContent='无法核对来源，请重新选取笔记。'}finally{if(id===generation)scan.disabled=false}
  }
  function showClues(parent,{path,file,digest,stamp},clues,fresh,remove){
      for(const clue of clues){
        const card=add(parent,'div','zi-card');add(card,'small','',`${path} · 第 ${clue.line} 行：${clue.text}`);
        const input=add(add(card,'label','','我的偏好'),'textarea','zi-text');input.maxLength=120;input.value=clue.edit??clue.text;
        const key=add(add(card,'label','','提问含此关键词时使用'),'input','zi-key');key.maxLength=24;key.placeholder='例如：方案';key.value=clue.term||'';
        input.oninput=()=>{clue.edit=input.value};key.oninput=()=>{clue.term=key.value};
        const hint=add(card,'small');let replace='';
        const save=button(card,'确认记住',async()=>{
          if(save.disabled)return;save.disabled=true;
          try{
            const value=input.value.trim(),term=key.value.trim().toLowerCase();
            if(!value||value.length>120||/[\x00-\x1f]/.test(value)||term.length<2||term.length>24){hint.textContent='请填写偏好及 2–24 字的关键词。';return}
            if(!card.isConnected||!fresh()||await zInsightDigest(await vault.read(file))!==digest||!fresh()||!card.isConnected)throw Error();
            if(value!==input.value.trim()||term!==key.value.trim().toLowerCase())throw Error();
            const rows=zInsightRows(ai),old=rows.find(r=>r.key===term),next={key:term,text:value,path,stamp,line:clue.line,digest};
            const token=JSON.stringify([old,next]);
            if(old&&replace!==token){replace=token;hint.textContent='这个关键词已有偏好，替换后旧条目将移除。';save.textContent='确认替换';return}
            if(!old&&rows.length>=50){hint.textContent='已达 50 条，请先整理。';return}
            persist([next,...rows.filter(r=>r.key!==term)]);card.remove();remove(clue);status.textContent='已在本机记住。原文变更或移动后停止使用。';
          }catch{hint.textContent='来源、授权或存储状态变化，请重新查找并核对。'}finally{save.disabled=false}
        },'zi-save');
        button(card,'这不是我的偏好',()=>{card.remove();remove(clue);status.textContent='本次已忽略，未保存。'});
      }
  }
}
