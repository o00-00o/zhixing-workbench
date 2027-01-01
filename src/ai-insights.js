// Separate from general memory: never send unmatched entries or source paths.
const zInsightKey='zhixing.note-preferences.v1';
const zInsightKinds=Object.freeze({preference:'偏好',interest:'兴趣',experience:'经历',goal:'目标'});
function zInsightKind(row){return row.kind===undefined?'preference':row.kind}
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
  if(!list.every(r=>Object.keys(zInsightKinds).includes(zInsightKind(r))))throw Error('笔记记忆类型异常');
  if(!list.every(({support:s,path})=>s===undefined||(s&&typeof s.path==='string'&&s.path!==path&&typeof s.stamp==='string'&&typeof s.digest==='string'&&Number.isInteger(s.line)&&s.line>0)))throw Error('关联来源格式异常');
  return list;
}
function zInsightSources(ai,r){
  const sources=(r.support?[r,r.support]:[r]).map(ref=>({ref,file:zInsightFile(ai,ref.path)}));
  const valid=()=>sources.every(({ref,file})=>file&&file===zInsightFile(ai,ref.path)&&zInsightStamp(file)===ref.stamp);
  async function verify(current,checked=new Map()){
    for(const {ref,file} of sources){
      if(!current()||!valid())throw Error('记忆或授权已变化，请重新提问。');
      if(!checked.has(file))checked.set(file,await zInsightDigest(await ai.app.vault.read(file)));
      if(checked.get(file)!==ref.digest||!current()||!valid())throw Error('笔记来源已变化，请在「记忆与偏好」核对。');
    }
  }
  return {sources,valid,verify};
}
function zInsightRecall(ai,query){
  const empty={text:'',valid:()=>true};
  if(!zInsightEnabled(ai))return empty;
  const config=ai.config,question=query.toLowerCase();let rows;
  try{rows=zInsightRows(ai)}catch{return empty}
  const matches=[];
  for(const r of rows){
    if(r.paused||!question.includes(r.key.toLowerCase()))continue;
    const proof=zInsightSources(ai,r);
    if(proof.valid())matches.push({r,proof});
    if(matches.length===4)break;
  }
  if(!matches.length)return empty;
  const valid=()=>{
    try{
      const current=zInsightRows(ai).map(r=>JSON.stringify(r));
      return config===ai.config&&matches.every(({r,proof})=>current.includes(JSON.stringify(r))&&proof.valid());
    }catch{return false}
  };
  async function verify(){
    const checked=new Map();
    for(const {proof} of matches)await proof.verify(valid,checked);
  }
  return {text:matches.map(({r})=>`【${zInsightKinds[zInsightKind(r)]}】${r.text}`).join('\n'),valid,verify};
}
// Keep the event listener independent of the dialog and its temporary excerpts.
function zStartNoteWatch(ai,dir){return zInsightWatch(ai,dir,()=>ai.refreshNoteWatch?.())}
function zInsightPanel(ai,box,close){
  const config=ai.config,{vault,workspace}=ai.app,section=add(box,'section','zai-insights');
  const live=()=>box.isConnected&&config===ai.config&&zInsightEnabled(ai);
  add(section,'strong','','个人认知中心');
  const center=add(section,'details','zi-center'),summary=add(center,'summary','zi-summary');
  const filters=add(center,'div','zi-controls');let filter='全部';
  const choices=['全部','可用','已暂停','待核对'].map(label=>button(filters,label,()=>{filter=label;paint()}));
  const kinds=add(center,'div','zi-controls zi-kinds');let category='';
  const tabs=Object.entries({'':'不限类型',...zInsightKinds}).map(([id,label])=>{
    const tab=button(kinds,label,()=>{category=id;paint()});tab.dataset.kind=id;return tab;
  });
  const centerHint=add(center,'small');centerHint.setAttribute('role','status');
  const enabled=zInsightEnabled(ai);
  add(section,'small','',enabled?'只在本机检查所选笔记，不改原文。确认后保存到本机；智能问答包含关键词时，可向模型发送确认的文字，不含来源路径。':'需开启笔记检索和记忆。已存条目仍可在此忘记。');
  const select=add(section,'select');select.setAttribute('aria-label','来源笔记');
  const scan=button(section,'本机查找',scanNote,'zi-scan');
  select.hidden=scan.hidden=!enabled;
  const status=add(section,'small'),candidates=add(section,'div','zi-list');status.setAttribute('role','status');
  const saved=add(center,'div','zi-list');let generation=0;
  function persist(rows){
    ai.app.saveLocalStorage(zInsightKey,rows);
    if(JSON.stringify(zInsightRows(ai))!==JSON.stringify(rows))throw Error('保存未确认');
    paint();ai.index.syncHome?.();
  }
  function paint(){
    saved.replaceChildren();let rows;
    try{rows=zInsightRows(ai)}catch{status.textContent='无法读取本机记忆。';return}
    const entries=rows.map(r=>{
      const proof=zInsightSources(ai,r),active=proof.valid();
      const file=proof.sources.every(s=>s.file)?proof.sources[0].file:null;
      return {r,file,proof,active,state:!active?'待核对':r.paused?'已暂停':'可用'};
    });
    const count=label=>entries.filter(e=>e.state===label).length;
    summary.textContent=`本机 ${rows.length} 条 · 可用 ${count('可用')} · 已暂停 ${count('已暂停')} · 待核对 ${count('待核对')}`;
    for(const el of choices)el.setAttribute('aria-pressed',String(el.textContent===filter));
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(category===tab.dataset.kind));
    centerHint.textContent='仅限你从笔记确认的记忆，发送前还会核对原文。';
    for(const {r,file,proof,active,state} of entries){
      if(filter!=='全部'&&filter!==state)continue;
      if(category&&(!file||zInsightKind(r)!==category))continue;
      const card=add(saved,'div','zi-card');
      add(card,'small','',file?`${zInsightKinds[zInsightKind(r)]} · ${state} · ${r.path} · 第 ${r.line} 行 · 关键词：${r.key}`:'待核对 · 笔记不可用或未授权，已隐藏内容');
      if(file&&r.support)add(card,'small','',`共同来源 · ${r.support.path} · 第 ${r.support.line} 行`);
      if(file&&!active)button(card,'重新检查这篇笔记',()=>{
        if(!live()||file!==zInsightFile(ai,r.path))return;
        center.open=false;search.value=r.path;fill();select.value=r.path;select.onchange();return scanNote();
      },'zi-recheck');
      if(active){
        add(card,'div','',r.text);
        if(zInsightKind(r)==='preference'&&!r.paused){
          const options=add(card,'details','zi-schedule');
          add(options,'summary','',`今日建议 · ${zFocusWindows[r.focusWindow]?.label||'不使用'}`);
          add(options,'small','','选择时段即允许首页在本机核对来源，并为标题含此关键词的待办找 30 分钟。不会修改日历或调用模型。');
          const buttons=add(options,'div','zi-controls');
          for(const [id,label] of [['','不使用'],...Object.entries(zFocusWindows).map(([id,w])=>[id,w.label])]){
            const choice=button(buttons,label,async()=>{
              if(!live()||!card.isConnected)return;
              try{
                if(id)await proof.verify(()=>live()&&card.isConnected);
                const list=zInsightRows(ai),index=list.findIndex(x=>JSON.stringify(x)===JSON.stringify(r));
                if(index<0||!live()||!card.isConnected)throw Error();
                const next={...r};if(id)next.focusWindow=id;else delete next.focusWindow;
                list[index]=next;persist(list);centerHint.textContent=id?'已允许今日建议使用该时段，需开启每日简报和业务资料。':'不再将这条偏好用于今日建议。';
              }catch{centerHint.textContent='无法核对偏好或来源，请重新打开。'}
            },'zi-window');
            choice.dataset.window=id;choice.setAttribute('aria-pressed',String((r.focusWindow||'')===id));
          }
        }
        const toggle=button(card,r.paused?'恢复使用':'暂停使用',async()=>{
          if(toggle.disabled||!live())return;toggle.disabled=true;
          try{
            if(r.paused)await proof.verify(()=>live()&&card.isConnected);
            const list=zInsightRows(ai),i=list.findIndex(x=>JSON.stringify(x)===JSON.stringify(r));
            if(i<0)throw Error();
            list[i]={...r,paused:!r.paused};persist(list);
            centerHint.textContent=r.paused?'已恢复，匹配关键词时可再次使用。':'已暂停，后续不再附带这条记忆。';
          }catch{centerHint.textContent='来源或记录有变化，无法确认操作，请重新核对。'}finally{toggle.disabled=false}
        },'zi-toggle');
        for(const {ref,file:target} of proof.sources)button(card,ref===r?'查看原句':'查看共同来源',async()=>{
          try{
            await proof.verify(()=>live()&&card.isConnected);
            close();ai.sheet?.close();await workspace.getLeaf('tab').openFile(target,{active:true,eState:{line:ref.line-1}});
          }catch{new Notice('来源不可用或已变化，请重新核对。')}
        });
      }
      let armed=false;
      const forget=button(card,'忘记',()=>{
        if(!box.isConnected)return;
        if(!armed){armed=true;forget.textContent='确认忘记这条记忆';return}
        try{persist(zInsightRows(ai).filter(x=>JSON.stringify(x)!==JSON.stringify(r)));status.textContent='已移除本机记忆，不删除原笔记或既往对话。'}
        catch{status.textContent='未能确认移除，请重新打开核对。'}
      },'zi-forget');
    }
    if(!saved.childElementCount)add(saved,'small','',rows.length?'此分类暂无记忆。':'还没有确认过记忆。可从下面选择笔记。');
  }
  paint();
  const checkLabel=add(section,'label','zi-opt'),check=add(checkLabel,'input','zi-checkpoints');check.type='checkbox';
  add(checkLabel,'span','','跨窗口跳过没有线索的笔记');
  const help=add(section,'small','','默认关闭。目录扫描仅留存无候选文件的路径和时间、大小组合摘要，不存正文。关闭即清除摘要。');
  let checkpoints;
  try{checkpoints=zInsightCheckpoints(ai.app);check.checked=checkpoints.enabled}
  catch{check.disabled=true;help.textContent='扫描记录不可用，本次不使用。'}
  checkLabel.hidden=help.hidden=!enabled&&!check.checked;
  check.onchange=()=>{
    try{
      if(check.checked&&!live())throw Error();
      checkpoints.setEnabled(check.checked);checkpoints=zInsightCheckpoints(ai.app);
      if(enabled)cache.clear();
      status.textContent=check.checked?'下次目录扫描起生效。':'已清除跨窗口扫描记录。';
    }catch{check.disabled=true;checkpoints=null;status.textContent='更改未确认，请重开核对。'}
  };
  if(!enabled)return;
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
  const folder=add(section,'select','zi-folder');folder.setAttribute('aria-label','选择检查或观察的目录');
  const run=button(section,'检查目录',scanFolder,'zi-run');
  const note=add(section,'small','','含子目录 · 每批最多 20 篇，每篇 ≤256 KB。只在此窗口暂存线索，关闭即清除未保存的结果。');
  const controls=add(section,'div','zi-controls');
  const previous=button(controls,'上一批',()=>turn(-1),'zi-prev'),next=button(controls,'下一批',()=>turn(1),'zi-next');
  const pause=button(controls,'暂停',()=>{paused=true;pause.disabled=true},'zi-pause');
  button(controls,'清除本次结果',()=>{folder.value='';folder.onchange()},'zi-clear');
  status.before(folder,run,note,controls,checkLabel,help);
  const directories=new Set();
  for(const dir of vault.getAllFolders?.()||[])if(dir.path&&dir.path!=='/'&&ai.index.allowed(dir.path))directories.add(dir.path);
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
    check.disabled=running||!checkpoints;
    controls.hidden=!folder.value;pause.hidden=!running;pause.disabled=false;
    previous.disabled=running||page===0;next.disabled=running||(page+1)*pageSize>=count;
    run.disabled=running||!folder.value;run.textContent=running?'检查中…':paused?'继续检查':cache.size?'检查变化':'检查目录';
  }
  let stopSynthesis=()=>{},reviewing=null;
  const watchPane=add(section,'div','zi-list zi-watch');note.before(watchPane);
  const watchHeader=add(watchPane,'small'),watchActions=add(watchPane,'div','zi-controls');
  const watchQueue=add(watchPane,'div','zi-list'),review=add(watchPane,'div','zi-list');
  let proposed=null;
  function closeReview(){reviewing=null;review.replaceChildren()}
  function updateWatch(){
    if(!box.isConnected)return;
    const watch=ai.noteWatch,entries=watch?.active?watch.list():[];
    const previousPath=watchQueue.querySelector('select')?.value;
    watchActions.replaceChildren();watchQueue.replaceChildren();
    if(reviewing&&!entries.includes(reviewing))closeReview();
    if(!watch?.active){
      watchPane.hidden=!folder.value;
      watchHeader.textContent=ai.index.paused?'索引已暂停，不能开启观察。':proposed?
        `观察「${folder.value}」及子目录？关闭此窗口后仍会在本机读取新增或修改的笔记。仅本次插件运行有效，不调用模型、不写记忆。`:
        '可单独开启本机观察，只检查之后新增或修改的笔记。';
      if(!folder.value||ai.index.paused)return;
      const start=button(watchActions,proposed?'确认开启观察':'观察此目录',()=>{
        if(!live()||!allowedRoot()||ai.index.paused||ai.noteWatch?.active){proposed=null;updateWatch();return}
        if(!proposed){proposed=root;updateWatch();return}
        if(root!==proposed)return;
        proposed=null;
        try{
          ai.noteWatch=zStartNoteWatch(ai,folder.value);
          updateWatch();
        }catch{updateWatch();watchHeader.textContent='无法开启观察，请核对目录和权限。'}
      },'zi-watch-start');
      start.disabled=!allowedRoot();
      if(proposed)button(watchActions,'取消',()=>{proposed=null;updateWatch()});
      return;
    }
    watchPane.hidden=false;
    watchHeader.textContent=`正在本机观察「${watch.dir}」及子目录 · ${entries.length} 篇待核对。只保留最近 30 篇提示，停止即清空。`;
    button(watchActions,'停止观察并清空提示',()=>{watch.stop();updateWatch()},'zi-watch-stop');
    if(!entries.length)return;
    const choose=add(watchQueue,'select','zi-watch-queue');choose.setAttribute('aria-label','待核对的笔记');
    for(const entry of entries)add(choose,'option','',`${entry.count} 条 · ${entry.path}`).value=entry.path;
    if(reviewing)choose.value=reviewing.path;
    else if(entries.some(e=>e.path===previousPath))choose.value=previousPath;
    choose.onchange=closeReview;
    const actions=add(watchQueue,'div','zi-controls');
    const selected=()=>entries.find(e=>e.path===choose.value);
    button(actions,'核对线索',async()=>{
      const entry=selected();if(!entry||!live()||!watch.list().includes(entry))return;
      closeReview();reviewing=entry;
      const active=()=>live()&&watch===ai.noteWatch&&watch.active&&reviewing===entry&&watch.list().includes(entry);
      const {file,path,stamp}=entry;
      try{
        if(!active()||zInsightFile(ai,path)!==file||zInsightStamp(file)!==stamp)throw Error();
        const body=await vault.read(file),digest=await zInsightDigest(body);
        if(!active()||zInsightFile(ai,path)!==file||zInsightStamp(file)!==stamp)throw Error();
        const known=zInsightRows(ai),clues=zNoteClues(body).filter(clue=>!known.some(r=>[r,r.support].some(s=>s&&s.path===path&&s.digest===digest&&s.line===clue.line)));
        if(!clues.length){watch.dismiss(path);return}
        review.replaceChildren();let remaining=clues.length;
        showClues(review,{file,path,stamp,digest},clues,active,()=>{if(!--remaining&&active())watch.dismiss(path)});
      }catch{if(reviewing===entry){closeReview();add(review,'small','','无法核对原文，请重新选择。')}}
    },'zi-watch-review');
    button(actions,'略过此篇',()=>{const item=selected();if(item&&watch.list().includes(item))watch.dismiss(item.path)},'zi-watch-dismiss');
  }
  ai.refreshNoteWatch=updateWatch;
  box.addEventListener('close',()=>{if(ai.refreshNoteWatch===updateWatch)ai.refreshNoteWatch=null},{once:true});
  function reset(){
    stopSynthesis();stopSynthesis=()=>{};
    generation++;paused=running=false;cache.clear();page=0;candidates.replaceChildren();status.textContent='';
    root=folder.value?vault.getAbstractFileByPath(folder.value):null;navigation(0);proposed=null;updateWatch();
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
    let read=0,reused=0,failed=0,count=0,skipped=0;
    const emptyFiles=[];
    try{
      for(const row of batch){
        if(!active()||paused)break;
        if(!valid(row)){failed++;continue}
        const cached=cache.get(row.path);
        if(cached&&valid(cached)){cache.delete(row.path);cache.set(row.path,cached);reused++;continue}
        status.textContent=`第 ${page+1} 批 · 正在检查 ${read+reused+failed+skipped+1}/${batch.length}`;
        try{
          if(checkpoints?.enabled){
            row.id=await zInsightDigest(JSON.stringify(['clues-v2',row.path,row.stamp]));
            if(!valid(row)){failed++;continue}
            if(checkpoints.has(row.id)){skipped++;continue}
          }
          const body=await vault.read(row.file);
          if(!valid(row)){failed++;continue}
          row.digest=await zInsightDigest(body);
          if(!valid(row)){failed++;continue}
          row.clues=zNoteClues(body);cache.set(row.path,row);read++;
          if(row.id&&!row.clues.length)emptyFiles.push(row);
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
      if(skipped)status.textContent+=` 上次无候选，跳过 ${skipped} 篇。`;
      if(emptyFiles.length&&checkpoints?.enabled){
        try{checkpoints.commit(emptyFiles.filter(valid).map(r=>r.id))}
        catch{status.textContent+=' 本机扫描记录保存未确认。'}
      }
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
    stopSynthesis();stopSynthesis=()=>{};
    const id=++generation,path=select.value,file=zInsightFile(ai,path);
    if(!live()||!file){status.textContent='笔记或授权已变化，请重新打开。';return}
    const stamp=zInsightStamp(file),fresh=()=>live()&&id===generation&&zInsightFile(ai,path)===file&&stamp===zInsightStamp(file);
    candidates.replaceChildren();scan.disabled=true;status.textContent='正在本机检查…';
    try{
      const text=await vault.read(file),digest=await zInsightDigest(text);
      if(!fresh())throw Error();
      const clues=zNoteClues(text);
      status.textContent=clues.length?'请核对是否为本人陈述，并确认分类。同类同关键词只保留一条。':'未找到明确的偏好、兴趣、经历或目标。';
      const source={path,file,digest,stamp,evidence:zInsightEvidence(text)};
      const linkBox=add(candidates,'div','zi-list');
      button(linkBox,'查看关联笔记',()=>{
        if(!fresh()){linkBox.replaceChildren();status.textContent='请重新检查当前笔记。';return}
        compareLinks(linkBox,source,clues,fresh);
      },'zi-links');
      showClues(candidates,source,clues,fresh,clue=>{clue.dismissed=true});
    }catch{if(id===generation)status.textContent='无法核对来源，请重新选取笔记。'}finally{if(id===generation)scan.disabled=false}
  }
  function compareLinks(host,source,original,fresh){
    host.replaceChildren();const links=zInsightLinks(ai,source.path);
    if(!links.length){add(host,'small','','暂无可用的直接关联。可在 Obsidian 索引完成后重新查找。');return}
    add(host,'small','','只列出直接关联，最多 12 篇。选择后点击「对照原句」才读取该篇。链接和重复文字不代表本人认同。');
    const pick=add(host,'select','zi-related');pick.setAttribute('aria-label','关联笔记');
    for(const entry of links)add(pick,'option','',`${entry.reason} · ${entry.path}`).value=entry.path;
    let revision=0;
    const compare=button(host,'对照原句',async()=>{
      const id=++revision,entry=links.find(e=>e.path===pick.value);
      const {file,path,reason}=entry,stamp=zInsightStamp(file);
      const current=()=>fresh()&&host.isConnected&&revision===id&&pick.value===path&&file===zInsightFile(ai,path)&&zInsightStamp(file)===stamp&&zInsightLinked(ai,source.path,path)===reason;
      stopSynthesis();output.replaceChildren();compare.disabled=true;
      try{
        if(!current())throw Error();
        const body=await vault.read(file),digest=await zInsightDigest(body);
        if(!current())throw Error();
        const clues=zNoteClues(body),right={path,file,stamp,digest};
        const pairs=new Map();
        for(const clue of clues){
          const other=original.find(c=>!c.dismissed&&c.text===clue.text&&zInsightKind(c)===zInsightKind(clue));
          if(other)pairs.set(clue,{path:source.path,digest:source.digest,stamp:source.stamp,line:other.line});
        }
        add(output,'small','',`${reason} · ${path} · ${clues.length} 条线索，${pairs.size} 条原句相同。`);
        stopSynthesis=zInsightSynthesis(ai,output,source,{...right,evidence:zInsightEvidence(body)},current,(parent,leftLine,rightLine,valid)=>{
          const clue={line:rightLine.line,text:rightLine.text,kind:'experience',edit:'',synthesis:true};
          const support={path:source.path,digest:source.digest,stamp:source.stamp,line:leftLine.line};
          showClues(parent,right,[clue],valid,()=>parent.replaceChildren(),new Map([[clue,support]]));
        });
        if(!clues.length)return;
        showClues(output,right,clues,current,()=>{},pairs);
      }catch{if(revision===id){output.replaceChildren();add(output,'small','','关联、来源或授权已变化，请重新查找。')}}
      finally{if(revision===id)compare.disabled=false}
    },'zi-compare');
    const output=add(host,'div','zi-list zi-comparison');
    pick.onchange=()=>{revision++;stopSynthesis();output.replaceChildren();compare.disabled=false};
    button(host,'收起对照',()=>{pick.onchange();pick.hidden=compare.hidden=true;host.replaceChildren();button(host,'查看关联笔记',()=>{if(fresh())compareLinks(host,source,original,fresh)},'zi-links')});
  }
  function showClues(parent,{path,file,digest,stamp},clues,fresh,remove,pairs=new Map()){
      for(const clue of clues){
        const card=add(parent,'div','zi-card');add(card,'small','',`${path} · 第 ${clue.line} 行：${clue.text}`);
        const support=pairs.get(clue);let joint;
        if(clue.synthesis){
          add(card,'small','',`同时绑定 ${support.path} 第 ${support.line} 行。只写你确认过的经历，不保存模型的猜测。`);
        }else if(support){
          const label=add(card,'label','zi-opt');joint=add(label,'input','zi-joint');joint.type='checkbox';
          add(label,'span','',`同时绑定相同原句：${support.path} 第 ${support.line} 行。任一来源变化后停用。`);
        }
        const type=add(add(card,'label','','记忆类型'),'select','zi-kind');
        for(const [id,label] of Object.entries(zInsightKinds))add(type,'option','',label).value=id;
        type.value=clue.selected??zInsightKind(clue);type.onchange=()=>{clue.selected=type.value};
        type.disabled=!!clue.synthesis;
        const input=add(add(card,'label','','我确认的内容'),'textarea','zi-text');input.maxLength=120;input.value=clue.edit??clue.text;
        const key=add(add(card,'label','','提问含此关键词时使用'),'input','zi-key');key.maxLength=24;key.placeholder='例如：方案';key.value=clue.term||'';
        input.oninput=()=>{clue.edit=input.value};key.oninput=()=>{clue.term=key.value};
        const hint=add(card,'small');let replace='';
        const save=button(card,'确认记住',async()=>{
          if(save.disabled)return;save.disabled=true;
          try{
            const value=input.value.trim(),term=key.value.trim().toLowerCase(),kind=type.value,bind=clue.synthesis||joint?.checked;
            if(!Object.keys(zInsightKinds).includes(kind)||!value||value.length>120||/[\x00-\x1f]/.test(value)||term.length<2||term.length>24){hint.textContent='请核对类型、内容及 2–24 字的关键词。';return}
            const next={kind,key:term,text:value,path,stamp,line:clue.line,digest,...(bind?{support}:{})};
            await zInsightSources(ai,next).verify(()=>card.isConnected&&fresh());
            if(!card.isConnected||!fresh()||value!==input.value.trim()||term!==key.value.trim().toLowerCase()||kind!==type.value||bind!==(clue.synthesis||joint?.checked))throw Error();
            const rows=zInsightRows(ai),old=rows.find(r=>r.key===term&&zInsightKind(r)===kind);
            const token=JSON.stringify([old,next]);
            if(old&&replace!==token){
              replace=token;
              const previous=zInsightSources(ai,old).valid()?`原记录：${old.text}${old.support?'（含两个来源）':''}`:'原记录来源不可用或已变化。';
              hint.textContent=`「${term}」已有${zInsightKinds[kind]}。${previous} 确认后将替换并启用新记录。`;save.textContent='确认替换';return;
            }
            if(!old&&rows.length>=50){hint.textContent='已达 50 条，请先整理。';return}
            persist([next,...rows.filter(r=>r!==old)]);card.remove();remove(clue);status.textContent=`已在本机记住这条${zInsightKinds[kind]}。原文变更或移动后停止使用。`;
          }catch{hint.textContent='来源、授权或存储状态变化，请重新查找并核对。'}finally{save.disabled=false}
        },'zi-save');
        button(card,'本次忽略',()=>{card.remove();remove(clue);status.textContent='本次已忽略，未保存。'});
      }
  }
}
