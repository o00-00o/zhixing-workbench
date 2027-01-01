// Explicit lexical associations, not embeddings. Expand only a complete concept.
const zSearchTopics=[
  ['工作效率','提升效率','提高效率','效率提升','时间管理','番茄工作法','番茄钟','pomodoro','gtd','专注力','注意力管理','注意力切换','工作流优化','深度工作','时间分块'],
  ['项目风险','延期风险','交付风险','进度偏差','风险清单','阻塞项','项目延期','风险管理'],
  ['任务管理','待办管理','待办事项','任务清单','看板管理','kanban','todo list'],
  ['会议纪要','会议记录','会议总结','议事记录','会后行动项','meeting notes'],
  ['知识管理','知识整理','个人知识库','第二大脑','卡片盒笔记','zettelkasten','双链笔记'],
  ['读书笔记','读书摘录','读后感','阅读笔记','书摘'],
  ['间隔重复','记忆曲线','遗忘曲线','艾宾浩斯','复习计划','spaced repetition'],
  ['成本控制','控制成本','降低成本','节约成本','降本增效','节省开支','费用优化'],
  ['人工智能','生成式ai','大语言模型','大模型','llm','生成式人工智能'],
  ['数据备份','灾难恢复','容灾方案','异地备份','备份策略','数据恢复'],
  ['日历同步','日程同步','caldav','日历订阅'],
  ['情绪管理','压力管理','缓解压力','压力调节','正念冥想']
];
const zSearchFold=s=>s.normalize('NFKC').toLowerCase();
const zSearchNoise=/^(我之前|之前|以前|曾经|有没有|有没|没有|研究过|研究|帮我|查找|找找|搜索|一下|哪些|相关|笔记|资料|记录过|关于|总结|整理|知识库|请问|请帮我|如何|怎么|什么|我的|何时|可以|提高|提升|工作|告诉我)$/;
function zSearchPlan(index,query){
  const q=zSearchFold(query.trim()).slice(0,6000),phrase=q.match(/^(?:"([^"]+)"|“([^”]+)”)$/);
  if(phrase)return [{key:phrase[1]||phrase[2],weight:16,exact:true}];
  const tokens=index.terms(q),map=new Map();
  const put=(key,weight,related=false)=>{if(key&&(!map.has(key)||map.get(key).weight<weight))map.set(key,{key,weight,related})};
  const short=q.length>320?q.slice(0,160)+' '+q.slice(-160):q;
  // Split common question frames before generating character pairs. No external ICU dictionary required.
  const parts=short.split(/(?:帮我找相关笔记并标出出处，关键词是|有没有|能不能|研究过|记录过|写过|之前|以前|曾经|如何|怎么|提高|提升|帮我|找找|查找|搜索|一下|请问|有关|关于|相关|哪些|笔记|知识库|里面|何时|什么时候|[我的了过吗呢和与在是]|[^\p{L}\p{N}_-])+/u);
  for(const segment of parts)if(segment.length>=2&&!zSearchNoise.test(segment))put(segment,segment.length>=4?12:6);
  const expanded=[];
  for(const group of zSearchTopics){
    const direct=group.filter(t=>short.includes(t));if(!direct.length)continue;
    for(const t of direct)put(t,15);
    expanded.push(...group);if(expanded.length>=24)break;
  }
  for(const key of tokens){
    if(key===short){put(key,16);continue}
    if(zSearchNoise.test(key))continue;
    if(key.length===2&&/[\u3400-\u9fff]/.test(key)&&!parts.some(part=>part.includes(key)))continue;
    if(key.length===2&&expanded.length&&!map.has(key))continue;
    put(key,key.length>2?9:2);
  }
  for(const t of expanded)put(t,4,true);
  return [...map.values()].sort((a,b)=>b.weight-a.weight).slice(0,48);
}
function zSearchRerank(hits,links,project,limit){
  const byDoc=new Map();
  for(const h of hits)if(!byDoc.has(h.path))byDoc.set(h.path,h);
  const seeds=[...byDoc.values()].sort((a,b)=>b.score-a.score).slice(0,4);
  for(const h of hits){
    if(project&&h.path.startsWith(project+'/'))h.score+=3;
    if(seeds.some(s=>s.path!==h.path&&(links?.[s.path]?.[h.path]||links?.[h.path]?.[s.path]))){h.score+=4;h.reason+=' · 双链关联'}
  }
  const comparePath=new Intl.Collator('zh-CN').compare;
  hits.sort((a,b)=>b.score-a.score||comparePath(a.path,b.path)||a.line-b.line);
  const out=[],extra=[],seen=new Set(),docs=new Set();
  for(const h of hits){
    const key=zSearchFold(h.text).replace(/\s+/g,'');
    if(key.length>=16&&seen.has(key))continue;
    seen.add(key);if(docs.has(h.path)){extra.push(h);continue}
    docs.add(h.path);out.push(h);if(out.length>=limit)break;
  }
  return out.concat(extra).slice(0,limit);
}
// Flat offsets keep many short paragraphs cheap: start, exclusive end, zero-based line, code.
function zMarkdownChunks(text){
  const spans=[],lines=text.split('\n');
  let yaml=lines[0].trim()==='---',fence='',offset=0,start=-1,end,line,code,headingOnly=false;
  const flush=()=>{if(start>=0)spans.push(start,end,line,Number(code));start=-1};
  for(let i=0;i<lines.length;i++){
    const raw=lines[i],at=offset;offset+=raw.length+1;
    if(yaml){if(i&&/^(---|\.\.\.)\s*$/.test(raw))yaml=false;continue}
    const marker=raw.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    const closing=fence&&marker?.startsWith(fence)&&raw.trim()===marker;
    if(!fence){
      if(!raw.trim()){if(!headingOnly)flush();continue}
      headingOnly=/^ {0,3}#{1,6}(?:\s|$)/.test(raw);
      if(marker||headingOnly)flush();
      if(marker)fence=marker;
    }
    if(start>=0&&at+raw.length-start>480)flush();
    if(start<0&&!raw.trim())continue;
    // Overlap only inside a single oversized line, never across block boundaries.
    let pos=at;
    while(at+raw.length-pos>480){
      spans.push(pos,pos+480,i,Number(!!fence));pos+=400;
    }
    if(start<0){start=pos;line=i;code=!!fence}
    end=at+raw.length;
    if(closing){flush();fence=''}
  }
  flush();return Uint32Array.from(spans);
}
function zChunkAt(doc,id){
  const i=id*4,s=doc.spans;
  return {path:doc.path,line:s[i+2],text:doc.text.slice(s[i],s[i+1])};
}
// Reserve half the batch for discovery even when lexical matches are abundant.
function zSearchBatch(docs,hits){
  const candidates=new Map(),seen=new Set();
  const add=(doc,id)=>{
    const key=doc.path+'\n'+id;if(seen.has(key))return;
    seen.add(key);const part=zChunkAt(doc,id);if(part.text.trim())candidates.set(part,id);
  };
  for(const h of [...hits].sort((a,b)=>b.score-a.score).slice(0,12))add(docs.get(h.path).doc,h.id);
  const rows=[...docs.values()];
  // Evenly sample files first, then spread the remaining slots within those files.
  const free=24-candidates.size,n=Math.min(rows.length,free),sample=[];
  for(let i=0;i<n;i++)sample.push(rows[Math.round(i*(rows.length-1)/Math.max(1,n-1))].doc);
  for(let round=0;round<24&&candidates.size<24;round++){
    for(const doc of sample){
      const count=doc.spans.length/4;if(round>=count)continue;
      const slots=Math.min(count,Math.ceil(free/n));
      add(doc,round<slots?Math.round(round*(count-1)/Math.max(1,slots-1)):round);
      if(candidates.size===24)break;
    }
  }
  for(const {doc} of rows){if(candidates.size===24)break;add(doc,0)}
  return candidates;
}
function zMixSearch(hits,candidates,scores){
  for(const [part,id] of candidates){
    const value=scores.get(part);if(!Number.isFinite(value)||value<0.4)continue;
    const score=Math.round(28*(Math.min(value,1)-0.4));
    const hit=hits.find(h=>h.path===part.path&&h.id===id);
    if(hit){hit.score+=score;hit.reason+=' · 语义关联'}
    else if(value>=0.55)hits.push({...part,score,reason:'语义关联'});
  }
}
// Broad grants populate the cache; a manually chosen note alone never does.
class ZAIIndex{
  constructor(owner){
    this.owner=owner;this.vault=owner.app.vault;
    this.mobile=Platform.isMobile;this.maxFiles=this.mobile?1200:5000;
    this.maxChars=this.mobile?2000000:10000000;
    this.docs=new Map();this.refs=[];this.epoch=0;this.busy=0;this.clear();
  }
  policy(){
    const c=this.owner.ai?.config||{};
    const key=JSON.stringify([c.enabled,c.allowVault,c.exclude]);
    if(this.key!==key){
      this.clear();this.key=key;
      this.excluded=(Array.isArray(c.exclude)?c.exclude:[]).filter(s=>typeof s==='string'&&s.trim())
        .map(s=>s.trim().replace(/\\/g,'/').replace(/^\/+|\/+$/g,'').normalize('NFC').toLowerCase());
    }
    return c;
  }
  allowed(path){return !this.blockReason(path)}
  // Creating reviewed, new project files does not authorize reading existing ones.
  projectCreateReason(path){
    this.policy();
    if(typeof path!=='string'||/[\\:\x00-\x1f]/.test(path))return '路径格式不正确';
    const p=path.normalize('NFC').toLowerCase();
    if(p.split('/').some(s=>!s||s!==s.trim()||s.startsWith('.')))return '包含隐藏目录、空目录名或首尾空格';
    if(/(^|\/)知行\/ai助手(\/|$)/.test(p))return '属于小知内部目录';
    if(this.excluded.some(x=>!x||p===x||p.startsWith(x+'/')))return '位于小知设置的排除范围内';
    if(zIsLedgerPath(path,this.owner)||['任务/任务.md','日程/日程.md'].includes(p))return '属于工作台管理的日程或任务文件';
    return '';
  }
  blockReason(path){
    const reason=this.projectCreateReason(path);if(reason)return reason;
    const word=path.normalize('NFC').toLowerCase().match(/模板|凭据|凭证|备份|密码|密钥|私钥|口令|令牌|数据总表|templates?|credentials?|backups?|passwords?|secrets?|api[ _-]?keys?|tokens?|private[ _-]?keys?/);
    return word?`名称含受保护的关键词「${word[0]}」`:'';
  }
  watch(){
    if(this.refs.length||!this.vault.on)return;
    const invalidate=(file,old)=>{
      this.clearSemantic();
      for(const path of [old,file.path])if(path){
        if(file.children){for(const k of this.docs.keys())if(k.startsWith(path+'/'))this.drop(k)}
        else this.drop(path);
      }
      if(this.busy)this.epoch++;
    };
    for(const name of ['create','modify','delete','rename'])this.refs.push(this.vault.on(name,invalidate));
  }
  drop(path){
    const doc=this.docs.get(path);
    if(doc){this.chars-=doc.text.length;this.docs.delete(path)}
  }
  clearSemantic(){if(this.owner.ai&&typeof zClearSemantic==='function')zClearSemantic(this.owner.ai)}
  clear(){this.epoch++;this.clearSemantic();this.docs.clear();this.chars=0;this.partial=false}
  syncHome(){for(const scene of this.owner.ai?.scenes||[])scene.view?.brief?.check()}
  pause(){this.paused=true;this.owner.ai?.noteWatch?.stop();this.epoch++;this.clearSemantic();this.syncHome()}
  resume(){this.paused=false;this.syncHome()}
  dispose(){
    this.closed=true;this.clear();
    for(const ref of this.refs)this.vault.offref?.(ref);
    this.refs=[];
  }
  status(){
    const c=this.policy();
    if(this.closed||c.enabled!==true)return '索引未启用';
    if(c.allowVault!==true)return '未授权库检索 · 不建立索引';
    return `${this.paused?'已暂停':this.busy?'索引中':'本机内存索引'} · ${this.docs.size} 篇${this.partial?' · 部分文件因容量或读取限制跳过':''}`;
  }
  async rebuild(){this.clear();await this.scan('',{scope:'vault'},true)}
  async search(query,options={}){return this.scan(query,options,false)}
  terms(query){
    // Split script changes and prefer actual keywords over prompt boilerplate.
    const whole=new Set(),pairs=new Set();
    const cleaned=query.toLowerCase().trim().replace(/^帮我找相关笔记并标出出处，关键词是[：:]/,'');
    const chunks=cleaned.length>320?cleaned.slice(0,160)+' '+cleaned.slice(-160):cleaned;
    for(const word of chunks.match(/[\u3400-\u9fff]+|[a-z0-9_-]+|[\p{L}\p{N}]+/gu)||[]){
      if(!/[\p{L}\p{N}]/u.test(word))continue;
      whole.add(word);
      if(/^[\u3400-\u9fff]/.test(word))for(let i=1;i<word.length;i++){
        const t=word.slice(i-1,i+1);
        if(!/^(帮我|一下|请问|怎么|如何|我的|查找|整理|相关|哪些|什么|有没|没有|可以|帮忙|笔记|关于|告诉|诉我|总结|一下)$/.test(t))pairs.add(t);
      }
    }
    return [...new Set([...whole,...pairs])].slice(0,32);
  }
  rank(doc,terms,file,fm=this.owner.app.metadataCache?.getFileCache?.(file)?.frontmatter){
    const name=zSearchFold(doc.path.split('/').pop().slice(0,-3));
    const field=value=>[value].flat().filter(t=>typeof t==='string').slice(0,32).map(zSearchFold);
    const tags=field(fm?.tags),aliases=field(fm?.aliases??fm?.alias);
    const matches=terms.filter(({key})=>name.includes(key)||doc.fold.includes(key)||tags.some(t=>t.includes(key))||aliases.some(t=>t.includes(key)));
    if(!matches.length)return [];
    const best=[];
    let base=0,why='';
    for(const {key,weight,related} of matches){
      const kind=name.includes(key)?'标题':aliases.some(t=>t.includes(key))?'别名':tags.some(t=>t.includes(key))?'标签':'';
      if(!kind)continue;const value=weight+(kind==='标题'?10:8)+(name===key?5:0);
      if(value>base){base=value;why=related?'关联词 · '+kind:kind}
    }
    for(let id=0;id<doc.spans.length/4;id++){
      const part=zChunkAt(doc,id),code=doc.spans[id*4+3];
      const s=zSearchFold(part.text);let peak=0,pos=-1,count=0,reason=why;
      for(const {key,weight,related} of matches){
        const i=s.indexOf(key);if(i<0)continue;count++;
        const kind=code?'代码块':/^\s*#{1,6}\s/.test(s)&&!s.slice(0,i).includes('\n')?'小标题':s.includes('#'+key)?'标签':s.includes('[['+key)?'双链':'正文';
        const value=weight+(code||kind==='正文'?0:kind==='小标题'?9:7);
        if(pos<0||i<pos)pos=i;
        if(value>peak){peak=value;if(value>base)reason=related?'关联词 · '+kind:kind}
      }
      if(!peak&&(!base||best.length))continue;
      const score=Math.max(peak,base)+Math.min(7,Math.min(peak,base))+Math.min(5,Math.max(0,count-1)*2);
      if(best.length===3&&score<=best[2].score)continue;
      const skip=code||pos<0?0:s.slice(0,pos).split('\n').length-1;
      const text=skip?part.text.split('\n').slice(skip).join('\n'):part.text;
      best.push({score,id,path:doc.path,line:part.line+skip,text,reason});best.sort((a,b)=>b.score-a.score);best.length=Math.min(3,best.length);
    }
    return best.filter((h,i)=>!best.slice(0,i).some(b=>h.line===b.line));
  }
  async scan(query,{scope,path,paths,signal,limit=8,lexicalOnly=false},build){
    const c=this.policy(),note=scope==='note';
    if(this.closed||this.paused||c.enabled!==true||(!note&&c.allowVault!==true))return [];
    if(!['vault','folder','project','note','page'].includes(scope))return [];
    if(scope==='page'?!paths?.size:scope!=='vault'&&!this.allowed(path))return [];
    const terms=build?[]:zSearchPlan(this,query),planKey=JSON.stringify(terms);
    if(!build&&(!terms.length||!(limit>0)))return [];
    limit=Math.min(32,Math.floor(limit));
    this.watch();const epoch=this.epoch;
    const current=()=>{
      this.policy();
      if(signal?.aborted)throw Object.assign(Error('检索已取消'),{name:'AbortError'});
      return this.epoch===epoch;
    };
    if(!current())return [];
    const single=note||scope==='project'&&/\.md$/i.test(path);
    const nested=scope==='project'&&!single?(this.owner.options?.projects||[]).filter(k=>k.startsWith(path+'/')):[];
    const files=single?[this.vault.getAbstractFileByPath(path)]:this.vault.getMarkdownFiles();
    const semantic=!build&&!lexicalOnly&&c.semanticEnabled===true&&!terms[0]?.exact&&typeof zSemanticRank==='function';
    const pool=semantic?new Map():null,ai=this.owner.ai;
    const hits=[];let count=0,failedReads=0,sliceStart=Date.now();
    this.busy++;
    try{
      for(const file of files){
        // Fast cache hits should not each pay a timer turn. Keep a hard cap for cancellation.
        if(++count>=(this.mobile?60:300)||Date.now()-sliceStart>=(this.mobile?4:8)){
          await new Promise(resolve=>setTimeout(resolve,0));count=0;sliceStart=Date.now();
        }
        if(!current())return [];
        const p=file?.path;
        if(!p||file.children||!/\.md$/i.test(p)||(single?p!==path:scope==='page'?!paths.has(p):scope!=='vault'&&!p.startsWith(path+'/')))continue;
        if(nested.some(k=>p===k||p.startsWith(k+'/')))continue;
        if(!this.allowed(p)){this.drop(p);continue}
        const stamp=file.stat?.mtime+':'+file.stat?.size;
        let doc=this.docs.get(p);
        if(!doc||stamp!==doc.stamp){
          this.drop(p);
          if(file.stat?.size>1048576||!note&&(this.docs.size>=this.maxFiles||this.chars>=this.maxChars)){this.partial=true;continue}
          let text;
          try{text=await this.vault.cachedRead(file)}catch{this.partial=true;failedReads++;continue}
          if(!current())return [];
          if(file.path!==p||!this.allowed(p)||stamp!==file.stat?.mtime+':'+file.stat?.size)continue;
          if(text.length>524288){this.partial=true;continue}
          text=text.replace(/\r\n?/g,'\n');
          doc={path:p,stamp,text,fold:zSearchFold(text),spans:zMarkdownChunks(text)};
          if(!note){
            this.drop(p);
            if(this.docs.size>=this.maxFiles||this.chars+text.length>this.maxChars){this.partial=true;continue}
            this.docs.set(p,doc);this.chars+=text.length;
          }
        }
        if(!build){
          if(doc.spans.length)pool?.set(p,{doc,file});
          const fm=this.owner.app.metadataCache?.getFileCache?.(file)?.frontmatter;
          const metaKey=JSON.stringify([fm?.tags,fm?.aliases,fm?.alias]);
          if(doc.query!==planKey||doc.meta!==metaKey){
            doc.matches=this.rank(doc,terms,file,fm??null);doc.query=planKey;doc.meta=metaKey;
          }
          for(const match of doc.matches)hits.push({...match});
        }
      }
      if(!current())return [];
      if(pool?.size){
        const candidates=zSearchBatch(pool,hits),batch=[...candidates.keys()];
        let active=true;
        const valid=()=>active&&!signal?.aborted&&!this.closed&&!this.paused&&!ai.closed&&this.owner.ai===ai&&this.policy()===c&&
          c.semanticEnabled===true&&this.epoch===epoch&&batch.every(({path:p})=>{
            const {file,doc}=pool.get(p);
            if(scope==='page'&&!paths.has(p))return false;
            if(scope==='project'&&!single&&this.owner.options?.projects?.some(k=>k.startsWith(path+'/')&&(p===k||p.startsWith(k+'/'))))return false;
            return this.allowed(p)&&file.path===p&&doc.stamp===file.stat?.mtime+':'+file.stat?.size&&
              (!this.vault.getAbstractFileByPath||this.vault.getAbstractFileByPath(p)===file);
          });
        if(!valid())return [];
        if(batch.length)try{
          const scores=await zSemanticRank(ai,query,batch,signal,valid,!note);
          if(!current()||!valid())return [];
          zMixSearch(hits,candidates,scores);
        }finally{active=false}
      }
      if(!build&&!hits.length&&failedReads&&['vault','folder'].includes(scope))throw Error('有笔记读取失败，未找到匹配内容。请重试或手动选择不检索。');
      const view=this.owner.currentWorkbench,selected=view?.activeSection==='projects'?view.projects?.selected:'';
      const project=scope==='vault'&&selected&&this.owner.options?.projects?.includes(selected)&&this.allowed(selected)?selected:'';
      return zSearchRerank(hits,this.owner.app.metadataCache?.resolvedLinks,project,limit)
        .filter(h=>this.allowed(h.path)&&(scope!=='page'||paths.has(h.path)))
        .map(({path,line,text,reason})=>note?{path,line,text}:{path,line,text,reason});
    }finally{this.busy--}
  }
}
