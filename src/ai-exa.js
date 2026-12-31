// The caller validates public HTTPS destinations and confirms the exact query or URL.
async function zExaPublic(ai,query,signal,read=false){
  const config=ai.config;
  function check(){
    if(signal?.aborted||ai.closed||config!==ai.config||config?.enabled!==true||config.allowWeb!==true)
      throw Error('Exa 请求已取消或联网授权已变更。');
  }
  check();
  if(typeof query!=='string'||!query.trim()||(!read&&query.length>300))throw Error('Exa 请求内容无效。');
  function https(value){
    if(typeof value!=='string'||!/^https:\/\//i.test(value)||/\s/.test(value))return null;
    try{const url=new URL(value);return url.username||url.password?null:url}catch{return null}
  }
  if(read&&!https(query))throw Error('Exa 阅读需要单个公开 HTTPS 网址。');
  const headers={Accept:'application/json, text/event-stream','Content-Type':'application/json'};
  const parse=text=>{try{return JSON.parse(text)}catch{return null}};
  let timer,stop;
  const cancel=new Promise((_,reject)=>{
    stop=()=>reject(Error('Exa 请求已取消。'));
    signal?.addEventListener('abort',stop,{once:true});
    timer=setTimeout(()=>reject(Error('Exa 请求超时，请稍后重试。')),20000);
  });
  async function post(method,params,id){
    check();
    const body=JSON.stringify({jsonrpc:'2.0',id,method,params});
    // Obsidian requestUrl cannot abort an in-flight transfer. Never continue a cancelled exchange.
    const send=async()=>{
      try{return await requestUrl({url:'https://mcp.exa.ai/mcp',method:'POST',headers:{...headers},body,throw:false})}
      catch{check();throw Error('无法连接 Exa，请检查网络。')}
    };
    const response=await Promise.race([send(),cancel]);
    check();
    const status=response.status;
    if(status===403)throw Error('Exa 拒绝免密钥访问（HTTP 403），当前网络可能不受支持。');
    if(status===429)throw Error('Exa 免费访问已限流（HTTP 429），请稍后重试。');
    if(status!==200&&!(id===undefined&&status===202))throw Error(`Exa 请求失败（HTTP ${status}）。`);
    if(id===undefined)return;
    const text=response.text?.trim();
    if(!text||text.length>2000000)throw Error('Exa 响应为空或过大。');
    let rpc=parse(text);
    if(!rpc){
      for(const event of text.split(/\r?\n\r?\n/)){
        const data=event.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5)).join('\n');
        const item=parse(data);
        if(item?.id===id){rpc=item;break}
      }
    }
    if(rpc?.jsonrpc!=='2.0'||rpc.id!==id||rpc.error||!rpc.result||rpc.result.isError)
      throw Error('Exa 未返回有效结果，请检查服务状态或免费额度。');
    if(method==='initialize'){
      const session=Object.entries(response.headers||{}).find(([key])=>key.toLowerCase()==='mcp-session-id')?.[1];
      if(session){
        if(!/^[!-~]{1,1024}$/.test(session))throw Error('Exa 会话标识无效。');
        headers['Mcp-Session-Id']=session;
      }
    }
    return rpc.result;
  }
  try{
    const init=await post('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'zhixing',version:'1.0'}},1);
    if(!['2025-11-25','2025-06-18','2025-03-26'].includes(init.protocolVersion))throw Error('Exa MCP 协议版本不受支持。');
    headers['MCP-Protocol-Version']=init.protocolVersion;
    await post('notifications/initialized',{});
    const tool=read?{name:'web_fetch_exa',arguments:{urls:[query]}}:{name:'web_search_exa',arguments:{query,numResults:5}};
    const result=await post('tools/call',tool,2);
    check();
    const rows=[],seen=new Set();
    const clean=(s,n)=>typeof s==='string'?s.replace(/<[^<>]{1,300}>/g,'').replace(/\s+/g,' ').trim().slice(0,n):'';
    function add(row){
      if(rows.length>=(read?1:5))return;
      const url=https(read?query:row?.url);
      if(!url||seen.has(url.href)||(!read&&url.href.length>1500))return;
      const snippet=clean(row?.text||row?.snippet||row?.summary||(Array.isArray(row?.highlights)?row.highlights.join(' '):''),read?6000:500);
      if(!snippet)return;
      seen.add(url.href);
      rows.push({title:clean(row.title,120)||url.hostname,url:read?query:url.href,snippet});
    }
    function structured(data){
      const list=Array.isArray(data)?data:data?.results;
      if(!Array.isArray(list))return false;
      for(const row of list){add(row);if(rows.length>=(read?1:5))break}
      return true;
    }
    if(!structured(result.structuredContent)&&Array.isArray(result.content)){
      for(const part of result.content){
        if(part?.type!=='text'||typeof part.text!=='string')continue;
        const text=part.text.trim().replace(/\r\n/g,'\n');
        if(structured(parse(text)))continue;
        for(const block of read?[text]:text.split(/\n(?=Title:)/i)){
          const title=block.match(/^Title:[ \t]*(.*)$/im)?.[1];
          const url=block.match(/^URL:[ \t]*(\S+)/im)?.[1];
          const body=block.match(/^(?:Text|Content|Highlights|Markdown Content):\s*([\s\S]*)/im)?.[1];
          add({title,url,text:body??(read&&!title&&!url?block:'')});
          if(rows.length>=(read?1:5))break;
        }
        if(rows.length>=(read?1:5))break;
      }
    }
    if(!rows.length)throw Error(read?'Exa 未返回可读正文。':'Exa 未返回可用搜索结果。');
    return rows;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop)}
}
