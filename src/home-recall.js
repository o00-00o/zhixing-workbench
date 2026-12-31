// Mount synchronously. Only refresh and result clicks touch vault metadata.
function zHomeRecall(host,view){
  const {owner}=view,ai=owner.ai,index=ai?.index;
  const hint=add(host,'div','zhc-sub','从最近修改的 3 篇笔记，找出与之互有链接、至少 7 天未修改的笔记。仅用本机链接和修改时间，不读正文，不联网。');
  const refresh=button(host,'刷新',scan,'zhc-action');
  const results=add(host,'div');
  let disposed=false;
  function gate(){
    if(owner.ai!==ai||ai?.closed||ai?.config?.enabled!==true||ai.config.allowVault!==true||!index||index.closed||ai.index!==index)return '请先启用小知并授权笔记检索。';
    return index.paused?'检索已暂停，恢复后可刷新。':'';
  }
  function clear(message){
    results.replaceChildren();
    if(message)add(results,'div','zhc-sub',message);
  }
  function valid(file){
    return /\.md$/i.test(file?.path)&&index.allowed(file.path)&&Number.isFinite(file.stat?.mtime);
  }
  function link(graph,a,b){
    return graph?.[a]?.[b]>0?'链接到本文':graph?.[b]?.[a]>0?'被本文引用':'';
  }
  function scan(){
    if(disposed)return;
    try{
      const denied=gate();clear(denied);if(denied)return;
      const graph=owner.app.metadataCache?.resolvedLinks;
      if(!graph)return clear('本机链接缓存暂不可用，请稍后刷新。');
      const notes=owner.app.vault.getMarkdownFiles().filter(valid)
        .map(f=>({path:f.path,time:f.stat.mtime})).sort((a,b)=>b.time-a.time);
      const recent=notes.slice(0,3),shown=new Set(),epoch=index.epoch;
      const cutoff=Date.now()-7*86400000;
      for(const source of recent){
        for(const target of notes){
          if(target.time>cutoff||target.time>=source.time||shown.has(target.path))continue;
          const reason=link(graph,source.path,target.path);if(!reason)continue;
          shown.add(target.path);
          const row=button(results,target.path.slice(0,-3),()=>open(row,source,target,reason,epoch),'zhc-row');
          add(row,'span','zhc-sub',`最近修改的「${source.path.slice(0,-3)}」${reason} · 本文上次修改于 ${dayKey(new Date(target.time))}`);
          if(shown.size===3)return;
        }
      }
      if(!shown.size)clear('暂无关联的旧笔记。');
    }catch(error){clear('无法获取本机链接，请稍后刷新。')}
  }
  async function open(row,source,target,reason,epoch){
    if(disposed||!results.contains(row))return;
    try{
      const denied=gate();if(denied)return clear(denied);
      const {vault,workspace,metadataCache}=owner.app;
      const stale='授权、笔记或链接已变化，请重新刷新。';
      if(epoch!==index.epoch||!index.allowed(source.path)||!index.allowed(target.path))return clear(stale);
      const lookup=({path,time})=>{
        const file=vault.getAbstractFileByPath(path);
        return valid(file)&&file.path===path&&file.stat.mtime===time?file:null;
      };
      const file=lookup(target);
      if(!file||!lookup(source)||link(metadataCache?.resolvedLinks,source.path,target.path)!==reason)return clear(stale);
      await workspace.getLeaf('tab').openFile(file,{active:true});
    }catch(error){if(!disposed&&results.contains(row))clear('无法打开这篇笔记，请重新刷新。')}
  }
  return ()=>{disposed=true;refresh.onclick=null;clear();hint.remove();refresh.remove();results.remove()};
}
