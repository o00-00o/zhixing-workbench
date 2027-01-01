// The caller supplies only digests of notes scanned without candidates.
function zInsightCheckpoints(app){
  const key='zhixing.note-checkpoints.v1',limit=2000;
  const valid=id=>typeof id==='string'&&/^[0-9a-f]{64}$/i.test(id);
  function load(){
    const saved=app.loadLocalStorage(key);
    if(saved==null)return {enabled:false,ids:[]};
    if(typeof saved.enabled!=='boolean'||!Array.isArray(saved.ids)||saved.ids.length>limit||!saved.ids.every(valid))throw Error('本机检查点格式异常');
    return {enabled:saved.enabled,ids:saved.enabled?saved.ids.map(id=>id.toLowerCase()):[]};
  }
  function save(enabled,ids){
    const next={enabled,ids};
    if(app.saveLocalStorage(key,next)===false||JSON.stringify(app.loadLocalStorage(key))!==JSON.stringify(next))throw Error('本机检查点保存未确认');
    state=next;
    seen=new Set(ids);
  }
  let state=load(),seen=new Set(state.ids);
  return {
    get enabled(){return state.enabled},
    has(id){return valid(id)&&seen.has(id.toLowerCase())},
    commit(ids){
      if(!state.enabled)return;
      const latest=load();
      if(!latest.enabled){state=latest;seen.clear();return}
      const merged=new Set(latest.ids);
      for(const id of ids){
        if(!valid(id))throw Error('检查点摘要格式异常');
        const digest=id.toLowerCase();
        merged.delete(digest);merged.add(digest);
        if(merged.size>limit)merged.delete(merged.values().next().value);
      }
      save(true,[...merged]);
    },
    setEnabled(on){
      if(typeof on!=='boolean')throw Error('检查点开关格式异常');
      save(on,on?load().ids:[]);
    }
  };
}
