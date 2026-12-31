// Keep embeddings and pending requests out of serialized assistant settings.
const zSemanticStates=new WeakMap();
function zEmbeddingBase(raw){
  if(typeof raw!=='string')return '';
  const match=/^http:\/\/(127\.0\.0\.1|localhost):([1-9]\d{0,4})\/v1\/?$/i.exec(raw.trim());
  return match&&Number(match[2])<=65535?`http://${match[1].toLowerCase()}:${match[2]}/v1`:'';
}
function zClearSemantic(ai){
  if(!ai)return;
  const state=zSemanticStates.get(ai);
  zSemanticStates.delete(ai);
  state?.cache.clear();state?.active?.abort();
  ai.semanticStatus='';
}
function zSemanticSettings(ai,broad){
  const c=ai.config;
  if(c?.enabled!==true||c.semanticEnabled!==true||(broad&&c.allowVault!==true))return null;
  const base=zEmbeddingBase(c.embeddingBase),model=c.embeddingModel;
  if(!base||typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model)||model.includes('://'))return null;
  return {base,model,key:JSON.stringify([base,model,c.allowVault,c.exclude])};
}
async function zSemanticBatch(url,model,input,signal){
  const response=await fetch(url,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
    referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({model,input})});
  if(!response.ok||response.redirected||(response.url&&new URL(response.url).href!==new URL(url).href))throw Error('endpoint');
  // Bound the decoded body even for compressed or chunked responses.
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let bytes=0,json='';
  while(!signal.aborted){
    const {value,done}=await reader.read();
    if(done)break;
    bytes+=value.byteLength;if(bytes>1048576)throw Error('size');
    json+=decoder.decode(value,{stream:true});
  }
  if(signal.aborted)throw Error('cancel');
  const {data}=JSON.parse(json+decoder.decode());
  if(!Array.isArray(data)||data.length!==input.length)throw Error('count');
  const vectors=[];
  for(const {index,embedding:v} of data){
    if(!Number.isInteger(index)||index<0||index>=input.length||vectors[index]||
       !Array.isArray(v)||!v.length||v.length>4096||!v.every(Number.isFinite))throw Error('vector');
    const norm=Math.hypot(...v);
    if(!norm||!Number.isFinite(norm))throw Error('norm');
    vectors[index]=Float32Array.from(v,x=>x/norm);
  }
  return vectors;
}
// valid() owns live scope, file versions and lifecycle checks. A manually selected
// note (broad=false) neither reads nor writes the vault cache.
async function zSemanticRank(ai,query,candidates,signal,valid,broad=true){
  const empty=new Map(),fallback='已使用普通检索';
  const settings=zSemanticSettings(ai,broad);
  if(!settings){
    zClearSemantic(ai);
    if(ai.config?.semanticEnabled===true)ai.semanticStatus='请检查本机向量服务配置与检索授权 · '+fallback;
    return empty;
  }
  let state=zSemanticStates.get(ai);
  if(state?.key!==settings.key){
    zClearSemantic(ai);state={key:settings.key,cache:new Map()};zSemanticStates.set(ai,state);
  }
  state.active?.abort();
  const controller=new AbortController(),stop=()=>controller.abort();
  state.active=controller;
  const owns=()=>zSemanticStates.get(ai)===state&&state.active===controller;
  const check=()=>{
    if(!owns()||controller.signal.aborted||signal?.aborted||valid()!==true||
       !owns()||zSemanticSettings(ai,broad)?.key!==settings.key)throw Error('invalid');
  };
  let timeout=false;
  const timer=setTimeout(()=>{timeout=true;stop()},2500);
  signal?.addEventListener('abort',stop,{once:true});
  try{
    check();
    const question=query.slice(0,512).trim(),items=candidates.slice(0,24);
    if(!question||!items.length){ai.semanticStatus='无可用语义候选 · '+fallback;return empty}
    ai.semanticStatus='正在使用本机向量服务';
    const texts=items.map(item=>item.text.slice(0,480));
    const cache=broad?state.cache:new Map(),missing=[...new Set(texts)].filter(t=>!cache.has(t));
    const inputs=[question,...missing],fresh=[];
    const cancelled=new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve([]),{once:true}));
    for(let i=0;i<inputs.length;i+=8){
      check();
      const batch=zSemanticBatch(settings.base+'/embeddings',settings.model,inputs.slice(i,i+8),controller.signal);
      fresh.push(...await Promise.race([batch,cancelled]));
      check();
    }
    const q=fresh.shift();
    missing.forEach((text,i)=>cache.set(text,fresh[i]));
    const scores=new Map();
    texts.forEach((text,i)=>{
      const v=cache.get(text);
      if(v.length!==q.length)throw Error('dimension');
      const score=q.reduce((sum,x,j)=>sum+x*v[j],0);
      scores.set(items[i],Math.max(-1,Math.min(1,score)));
    });
    while(cache.size>96)cache.delete(cache.keys().next().value);
    ai.semanticStatus=`本机语义检索 · ${scores.size} 个候选片段`;
    return scores;
  }catch(error){
    if(owns()){
      state.cache.clear();
      ai.semanticStatus=(timeout?'本机向量服务超时':signal?.aborted?'语义检索已取消':'本机向量服务不可用或授权已变化')+' · '+fallback;
    }
    return empty;
  }finally{
    clearTimeout(timer);signal?.removeEventListener('abort',stop);
    if(owns())state.active=null;
    stop();
  }
}
