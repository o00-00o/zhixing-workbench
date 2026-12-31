// Only fixed feed URLs leave the device. Treat RSS as inert text, never as a document.
const zNewsFeeds={
  'scroll-news':'中新网·即时',world:'中新网·国际',china:'中新网·国内',
  sports:'中新网·体育',finance:'中新网·财经',tech:'IT之家'
};
function zNewsPlan(query){
  let topic=query.toLowerCase().replace(/今天|今日|昨天|昨日|最近|近期|最新|现在|当前|实时|刚刚|这几天|请问|请|帮我|给我|搜一下|搜索|查询|查一下|看看|看一下|告诉我|总结一下|有哪些|有什么|什么|哪些|新闻|资讯|热点|头条|要闻|消息|动态|报道|关于|相关|方面|一下|的|吗|呢|吧|[，。？！、,?!]/g,' ').trim();
  topic=topic.replace(/为我|列出|汇总|整理|梳理|总结|推荐|播报|看看|看一看|来点|来几条|来个|值得关注|发生了什么|发生了|发生|重要|重点|大事|快讯|时事|简报|简讯|热搜|[一二三四五六七八九十几两0-9]+条|有啥|一些|一下|热点|小知|都|了|呀|啊/g,' ').trim();
  const category=topic.match(/国际|全球|世界|国内|体育|财经|金融|科技/);
  const channel=category&&({'国际':'world','全球':'world','世界':'world','国内':'china','体育':'sports','财经':'finance','金融':'finance','科技':'tech'})[category[0]];
  if(channel)topic=topic.replace(category[0],' ');
  const ai=/人工智能|\bai\b/i;
  const terms=topic.replace(ai,' ').trim().split(/\s+/).filter(Boolean);
  const feeds=channel?[channel]:ai.test(topic)?['tech']:topic?['scroll-news','world','china','finance','sports','tech']:['scroll-news'];
  return {feeds,matches(text){
    const s=text.toLowerCase();
    return (!ai.test(topic)||/人工智能|\bai\b|大模型|生成式智能|chatgpt|openai|deepseek/i.test(s))&&terms.every(t=>s.includes(t));
  }};
}
function zNewsText(raw){
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&amp;/gi,'&')
    .replace(/&#(x[\da-f]{1,6}|\d{1,7});/gi,(_,n)=>{
      const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);
      return code<=0x10ffff?String.fromCodePoint(code):' ';
    }).replace(/&(lt|gt|quot|apos|nbsp);/gi,(_,key)=>({lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[key.toLowerCase()])
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^<>]*>/g,' ').replace(/[<>\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim();
}
function zNewsParse(xml,feed){
  if(typeof xml!=='string'||xml.length>1500000||/<!\s*(doctype|entity)/i.test(xml)||!/<rss\b/i.test(xml)||!/<\/channel>\s*<\/rss>/i.test(xml))throw Error('新闻订阅格式不可用。');
  const rows=[];
  for(const part of xml.split(/<item\s*>/i,151).slice(1)){
    const item=part.split(/<\/item>/i,1)[0];
    const field=key=>zNewsText((new RegExp(`<${key}>([\\s\\S]*?)</${key}>`,'i').exec(item)?.[1]||'').slice(0,32000));
    const title=field('title').slice(0,140),url=field('link'),date=field('pubDate');
    const host=feed==='tech'?'www.ithome.com':'www.chinanews.com.cn';
    if(!title||!url.startsWith('https://'+host+'/')||!/^https:\/\/[\w.]+\/[\w/-]+\.s?html?$/.test(url)||url.length>500)continue;
    if(!/(?:GMT|UTC|[+-]\d{4}|Z|[+-]\d\d:\d\d)$/i.test(date))continue;
    const time=Date.parse(date);if(!Number.isFinite(time))continue;
    const stamp=new Date(time+8*3600000).toISOString().slice(0,16).replace('T',' ');
    const summary=field('description').slice(0,340);
    rows.push({title,url,time,summary,snippet:`${zNewsFeeds[feed]} · 北京时间 ${stamp} · ${summary}`.trim()});
  }
  return rows;
}
async function zDomesticNews(ai,query,signal){
  const config=ai.config,q=String(query||'').trim();
  const check=()=>{if(signal?.aborted||ai.closed||ai.config!==config||config?.enabled!==true||config.allowWeb!==true)throw Error('新闻查询已取消或联网授权已变更。')};
  check();if(!q||q.length>300)throw Error('请输入不超过 300 字的新闻关键词。');
  const plan=zNewsPlan(q);
  async function load(feed){
    check();
    const url=feed==='tech'?'https://www.ithome.com/rss/':`https://www.chinanews.com.cn/rss/${feed}.xml`;
    let timer,stop;
    try{
      // requestUrl cannot stop an in-flight GET; ignore late responses after cancellation.
      const cancel=new Promise((_,reject)=>{
        stop=()=>reject(Error('已取消'));signal?.addEventListener('abort',stop,{once:true});
        timer=setTimeout(()=>reject(Error('新闻订阅超时。')),8000);
      });
      const reply=await Promise.race([requestUrl({url,method:'GET',throw:false}),cancel]);check();
      if(reply.status!==200)throw Error('新闻订阅不可用。');
      return zNewsParse(reply.text,feed);
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop)}
  }
  const settled=await Promise.allSettled(plan.feeds.map(load));check();
  const ok=settled.filter(r=>r.status==='fulfilled');
  if(!ok.length)throw Error('新闻订阅暂不可用，请检查网络或稍后再试。');
  const now=Date.now(),day=86400000,start=Math.floor((now+8*3600000)/day)*day-8*3600000;
  const yesterday=/昨天|昨日/.test(q),from=yesterday?start-day:/今天|今日/.test(q)?start:now-7*day;
  const results=[],titles=new Set(),urls=new Set();
  for(const {title,url,snippet,time,summary} of ok.flatMap(r=>r.value).sort((a,b)=>b.time-a.time)){
    if(time<from||time>now||(yesterday&&time>=start)||!plan.matches(title+' '+summary))continue;
    const key=title.toLowerCase().replace(/\s+/g,'');
    if(titles.has(key)||urls.has(url))continue;
    titles.add(key);urls.add(url);results.push({title,url,snippet});if(results.length===6)break;
  }
  return results;
}
