// Watch only future events in the selected folder. Never retain note text or clues.
function zInsightWatch(ai,dir,changed){
  const {vault}=ai.app,config=ai.config;
  const notify=changed;
  changed=()=>{notify();if(ai.config.sceneVoice)zQueueScenePaint(ai)};
  if(typeof dir!=='string'||dir.split('/').some(s=>!s||s==='.'||s==='..'))throw Error('请选择非根目录。');
  const root=vault.getAbstractFileByPath(dir),refs=[],pending=new Map(),items=new Map();
  let active=false,busy=false;
  function allowed(){
    return ai.config===config&&zInsightEnabled(ai)&&!ai.index.closed&&!ai.index.paused&&
      root?.path===dir&&Array.isArray(root.children)&&ai.index.allowed(dir)&&vault.getAbstractFileByPath(dir)===root;
  }
  function cancel(path){
    clearTimeout(pending.get(path)?.timer);
    pending.delete(path);
  }
  function stop(){
    if(!active)return;
    active=false;
    for(const path of pending.keys())cancel(path);
    items.clear();
    for(const ref of refs.splice(0))vault.offref(ref);
    changed();
  }
  function live(){
    if(active&&!allowed())stop();
    return active;
  }
  function valid({path,file,stamp}){
    return path.startsWith(dir+'/')&&zInsightFile(ai,path)===file&&zInsightStamp(file)===stamp;
  }
  function list(){
    if(!live())return [];
    const size=items.size;
    for(const [path,row] of items)if(!valid(row))items.delete(path);
    if(items.size!==size)changed();
    return [...items.values()].reverse();
  }
  function dismiss(path){
    if(!live())return;
    cancel(path);
    if(items.delete(path))changed();
  }
  const under=(path,parent)=>path===parent||path.startsWith(parent+'/');
  function remove(path){
    if(!live())return;
    if(under(dir,path))return stop();
    for(const key of pending.keys())if(under(key,path))cancel(key);
    let dirty=false;
    for(const key of items.keys())if(under(key,path)){items.delete(key);dirty=true}
    if(dirty)changed();
  }
  async function inspect(job){
    const {path,file,stamp}=job;
    // A newer event supersedes an outstanding read even if the stamp is unchanged.
    const current=()=>live()&&pending.get(path)===job&&valid(job);
    if(!current())return;
    const text=await vault.read(file);
    if(!current())return;
    const clues=zNoteClues(text);
    if(!clues.length)return;
    const sources=zInsightRows(ai).flatMap(r=>r.support?[r,r.support]:[r]);
    const count=clues.filter(c=>!sources.some(r=>r.path===path&&r.line===c.line&&r.stamp===stamp)).length;
    if(count&&current())return {path,file,stamp,count};
  }
  async function drain(){
    if(busy)return;
    busy=true;
    try{
      while(live()&&pending.size){
        const job=pending.values().next().value;
        if(!job.ready)break;
        let row;
        try{row=await inspect(job)}catch(error){/* Skip unreadable notes or malformed local records. */}
        if(!live()||pending.get(job.path)!==job)continue;
        pending.delete(job.path);
        if(!row||!valid(row))continue;
        items.set(row.path,row);
        if(items.size>30)items.delete(items.keys().next().value);
        changed();
      }
    }finally{busy=false}
  }
  function enqueue(file){
    const path=file.path;
    if(!live()||!path.startsWith(dir+'/'))return;
    dismiss(path);
    if(!live()||zInsightFile(ai,path)!==file)return;
    if(pending.size>=60)cancel(pending.keys().next().value);
    const job={path,file,stamp:zInsightStamp(file),ready:false};
    job.timer=setTimeout(()=>{job.ready=true;void drain()},500);
    pending.set(path,job);
  }
  if(!allowed())throw Error('目录或授权已变化，请重新选择。');
  active=true;
  try{
    refs.push(vault.on('create',enqueue));
    refs.push(vault.on('modify',enqueue));
    refs.push(vault.on('rename',(file,old)=>{remove(old);enqueue(file)}));
    refs.push(vault.on('delete',file=>remove(file.path)));
  }catch(error){stop();throw error}
  return {dir,stop,get active(){return live()},list,dismiss};
}
