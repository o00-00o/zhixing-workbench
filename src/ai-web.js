// The confirmation names every possible recipient. No model key, chat or file goes to a search provider.
const zWebSecret='zhixing-brave-search';
const zWebNames={brave:'Brave Search',wiki:'维基百科',domestic:'国内新闻订阅（中国新闻网、IT之家）',tavily:'Tavily',exa:'Exa',article:'国内报道原文'};
const zWebReady=ai=>!ai.closed&&ai.config.enabled===true&&ai.config.allowWeb===true&&['auto','domestic','tavily','exa','brave','wiki'].includes(ai.config.webProvider);
function zArticleHost(s){
  return /^https:\/\/www\.chinanews\.com\.cn\/[a-z]{2,8}\/\d{4}\/\d\d-\d\d\/\d{5,14}\.shtml$/.test(s)||/^https:\/\/www\.ithome\.com\/\d{1,3}\/\d{3}\/\d{3}\.htm$/.test(s);
}
function zWebRoute(ai,q,read=false){
  const mode=ai.config.webProvider;
  if(read&&['auto','domestic'].includes(mode)&&zArticleHost(q))return ['article'];
  if(read&&!['auto','tavily','exa'].includes(mode))throw Error('当前模式不支持此网址。请在联网搜索中选择「自动」，或粘贴正文。');
  const digest=!read&&/新闻|热点|要闻|头条|快讯|时事|热搜|资讯|发生了什么|大事|(?:今天|今日|昨天|昨日|最近|最新).{0,12}(?:财经|体育|国际|国内|科技|报道|动态|消息)/.test(q);
  if(mode==='domestic')return ['domestic'];
  if(mode!=='auto')return [mode];
  if(digest&&!/历史|去年|\d{4}年|上月|上周/.test(q))return ['domestic'];
  return ['tavily','exa'];
}
function zWebService(ai,q='',read=false){return zWebRoute(ai,q,read).map(k=>zWebNames[k]).join('，不可用时改用 ')}
function zWebNotice(ai,q,read=false){
  const service=zWebService(ai,q,read),route=zWebRoute(ai,q,read)[0];
  const send=route==='domestic'?`读取${service}，在本机筛选，不向新闻站发送问题。`:route==='article'?'直接从下方新闻网站读取这篇报道。':`将下方${read?'网址':'关键词'}发送至 ${service}。`;
  return send+`问题及结果交由 ${ai.config.baseUrl} · ${ai.config.model} 整理。请核对公开内容。`;
}
async function zPublicRequest(ai,options,signal){
  const config=ai.config;
  const check=()=>{if(signal?.aborted||config!==ai.config||!zWebReady(ai))throw Error('联网已取消或授权已变更。')};
  check();let timer,stop;
  try{
    const pending=new Promise((_,reject)=>{stop=()=>reject(Error('已取消'));signal?.addEventListener('abort',stop,{once:true});timer=setTimeout(()=>reject(Error('连接超时')),11000)});
    const reply=await Promise.race([requestUrl({...options,throw:false}),pending]);check();
    if(reply.status===429)throw Error('免密钥额度暂已用完');
    if(reply.status!==200)throw Error('服务不可用（HTTP '+Number(reply.status)+'）');
    return reply;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop)}
}
async function zTavilyPublic(ai,q,signal,news,read){
  const body=read?{urls:[q],format:'text'}:{query:q,max_results:5,...(news?{topic:'news',...(!/去年|历史|上月|上周|\d{4}年/.test(q)?{time_range:/今天|今日|实时/.test(q)?'day':'week'}:{})}:{})};
  const r=await zPublicRequest(ai,{url:'https://api.tavily.com/'+(read?'extract':'search'),method:'POST',headers:{'Content-Type':'application/json','X-Tavily-Access-Mode':'keyless'},body:JSON.stringify(body)},signal);
  const rows=r.json?.results;if(!Array.isArray(rows))throw Error('服务没有返回有效结果');
  return rows.slice(0,read?1:5).flatMap(row=>{
    const text=read?row?.raw_content:row?.content;if(typeof text!=='string'||!text.trim())return [];
    const date=typeof row.published_date==='string'?row.published_date.slice(0,50)+' · ':'';
    return [{title:row.title||(read?'网页正文':'网页结果'),url:read?q:row.url,snippet:date+text.slice(0,read?6000:750)}];
  });
}
// Only stable news article paths are fetched directly. Parse text, never mount or evaluate the document.
async function zReadNewsArticle(ai,url,signal){
  if(!zArticleHost(url))throw Error('不支持此报道地址');
  const r=await zPublicRequest(ai,{url,method:'GET'},signal);
  const html=r.text.slice(0,1500000).replace(/<(script|style|noscript|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  const start=/<div\b[^>]*class=["'](?:left_zw|post_content)\s*["'][^>]*>/i.exec(html);
  if(!start)throw Error('无法识别报道正文');
  const region=html.slice(start.index+start[0].length),tags=region.matchAll(/<\/?div\b[^>]*>/gi);let depth=1,end=region.length;
  for(const m of tags){depth+=m[0][1]==='/'?-1:1;if(!depth){end=m.index;break}}
  const text=s=>s.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
  const snippet=text(region.slice(0,end)).slice(0,6000);if(snippet.length<50)throw Error('报道正文不足');
  return [{title:text(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]||'新闻报道'),url,snippet}];
}
async function zWebSearch(ai,query,signal,news=false,read=false){
  const config=ai.config;if(!zWebReady(ai)||signal?.aborted)throw Error('联网未开启或已取消。');
  const route=zWebRoute(ai,query,read),errors=[];
  for(const name of route){
    if(ai.config!==config||signal?.aborted||!zWebReady(ai))throw Error('联网授权已变化。');
    try{
      const rows=await (name==='article'?zReadNewsArticle(ai,query,signal):name==='domestic'?zDomesticNews(ai,query,signal):name==='tavily'?zTavilyPublic(ai,query,signal,news,read):name==='exa'?zExaPublic(ai,query,signal,read):zClassicWeb(ai,query,signal,news));
      if(ai.config!==config||signal?.aborted||!zWebReady(ai))throw Error('联网已取消');
      const safe=rows.filter(r=>{try{const u=new URL(r.url);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=1000}catch{return false}});
      if(safe.length||route.length===1)return safe.map(r=>({...r,service:zWebNames[name]}));
      errors.push(zWebNames[name]+' 未匹配');
    }catch(e){
      if(ai.config!==config||signal?.aborted||!zWebReady(ai))throw Error('联网已取消或授权已变更。');
      const hint=String(e.message||'');errors.push(zWebNames[name]+(/429|限流|额度/.test(hint)?' 已限流':/403|拒绝/.test(hint)?' 当前网络受限':/密钥/.test(hint)?' 请检查独立密钥':' 暂不可用'));
    }
  }
  throw Error(errors.join('；')+'。'+(read?'可粘贴公开正文继续。':'请稍后再试，或查询国内新闻。'));
}
async function zClassicWeb(ai,query,signal,news=false){
  const config=ai.config,brave=config.webProvider==='brave',q=String(query||'').trim();
  if(!q||q.length>300)throw Error('请输入不超过 300 字的搜索关键词。');
  const check=()=>{if(signal?.aborted||config!==ai.config||!zWebReady(ai))throw Error('联网搜索已取消或授权已变更。')};
  check();
  const headers={Accept:'application/json'};
  if(brave){
    const key=await ai.owner.app.secretStorage?.getSecret(zWebSecret);
    if(!key)throw Error('请在「内容授权」配置 Brave Search 独立密钥。');
    headers['X-Subscription-Token']=key;
  }
  check();
  const fresh=news&&!/去年|历史|上月|上周|过去|\d{4}年/.test(q)?'&freshness='+(/今日|今天|实时|刚刚|today/i.test(q)?'pd':'pw'):'';
  const url=brave?'https://api.search.brave.com/res/v1/web/search?count=5&safesearch=moderate&text_decorations=false'+fresh+'&q='+encodeURIComponent(q):'https://zh.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=5&srsearch='+encodeURIComponent(q);
  let timer,stop;
  try{
    const cancel=new Promise((_,reject)=>{
      stop=()=>reject(Error('已取消'));signal?.addEventListener('abort',stop,{once:true});
      timer=setTimeout(()=>reject(Error('超时')),12000);
    });
    const reply=await Promise.race([requestUrl({url,method:'GET',headers,throw:false}),cancel]);check();
    if(reply.status!==200)throw Error('非成功响应');
    const rows=brave?reply.json?.web?.results:reply.json?.query?.search;
    if(!Array.isArray(rows))throw Error('搜索结果不可用');
    const clean=(s,n)=>String(s||'').slice(0,3000).replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,n);
    const results=[];
    for(const row of rows.slice(0,5)){
      const title=clean(row?.title,120);if(!title)continue;
      let link;try{link=new URL(brave?row.url:'https://zh.wikipedia.org/wiki/'+encodeURIComponent(row.title))}catch{continue}
      if(link.protocol!=='https:'||link.username||link.password||link.href.length>1500)continue;
      const age=brave&&news?clean(row.age,50):'';
      results.push({title,url:link.href,snippet:(age?'搜索服务时间标记：'+age+' · ':'')+clean(brave?row.description:row.snippet,400)});
    }
    return results;
  }catch{check();throw Error('搜索服务暂不可用。请检查网络、服务配额或搜索密钥。')}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',stop)}
}
