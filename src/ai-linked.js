// Only resolvedLinks establishes edges. Reference metadata can veto embeds.
function zInsightEdge(cache,from,to){
  const count=cache.resolvedLinks[from.path]?.[to.path];
  if(!Number.isInteger(count)||count<=0)return false;
  const meta=cache.getFileCache?.(from);
  if(!meta?.embeds?.length)return true;
  const ordinary=[...(meta.links||[]),...(meta.frontmatterLinks||[])];
  if(!ordinary.length)return false;
  const matches=ref=>{
    const name=ref.link.split('#')[0];
    if(!name)return false;
    if(cache.getFirstLinkpathDest)return cache.getFirstLinkpathDest(name,from.path)?.path===to.path;
    return name===to.path||name===to.path.slice(0,-3);
  };
  return !meta.embeds.some(matches)||ordinary.some(matches);
}

function zInsightRelation(cache,source,other){
  const out=zInsightEdge(cache,source,other),back=zInsightEdge(cache,other,source);
  return out?(back?'互链':'出链'):(back?'反链':'');
}

// Recheck this pair independently of the twelve-item display limit.
function zInsightLinked(ai,path,otherPath){
  if(path===otherPath)return '';
  const source=zInsightFile(ai,path),other=source&&zInsightFile(ai,otherPath);
  const cache=ai.app.metadataCache;
  return other&&cache?.resolvedLinks?zInsightRelation(cache,source,other):'';
}

function zInsightLinks(ai,path){
  const source=zInsightFile(ai,path),cache=ai.app.metadataCache;
  const graph=cache?.resolvedLinks,rows=[];
  if(!source||!graph)return rows;
  const outgoing=graph[path]||{};
  function add(candidate){
    if(candidate===path)return;
    const file=zInsightFile(ai,candidate);
    if(!file)return;
    const reason=zInsightRelation(cache,source,file);
    if(reason)rows.push({path:candidate,file,reason});
  }
  for(const candidate of Object.keys(outgoing)){
    add(candidate);
    if(rows.length===12)return rows;
  }
  for(const candidate of Object.keys(graph)){
    if(!Object.hasOwn(outgoing,candidate)&&graph[candidate]?.[path]>0)add(candidate);
    if(rows.length===12)break;
  }
  return rows;
}
