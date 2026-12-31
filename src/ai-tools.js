// One read-only tool set per conversation turn. Tool arguments are model output, never grants.
class ZAgentTools {
  constructor(ai,c,signal,sources){
    this.ai=ai;this.c=c;this.signal=signal;this.sources=sources;
    this.index=ai.index;this.index.policy();this.epoch=this.index.epoch;
    this.vault=ai.app.vault;this.cache=ai.app.metadataCache;
    this.notes=c.allowVault===true;this.business=c.allowBusiness===true;
  }
  check(){
    this.ai.check(this.c,this.signal);this.index.policy();
    if(this.index.closed||this.index.epoch!==this.epoch||this.notes&&this.index.paused||
       this.notes!==(this.c.allowVault===true)||this.business!==(this.c.allowBusiness===true))throw Error('检索已暂停或授权已变化，请重新提问。');
  }
  specs(){
    const out=[],str=(description,maxLength=512)=>({type:'string',description,minLength:1,maxLength});
    const path=str('笔记的库内完整路径，含 .md'),folder=str('指定目录，省略表示全库'),offset={type:'integer',minimum:0,description:'从 0 开始，续页传 nextOffset'};
    const add=(name,description,properties,required=[])=>out.push({type:'function',function:{name,description,parameters:{type:'object',properties,required,additionalProperties:false}}});
    if(this.notes&&!this.index.paused&&!this.index.closed){
      add('list_folders','列出含可读笔记的直属子目录，省略 folder 表示根目录',{folder,offset});
      add('list_notes','递归列出笔记路径，可按标签过滤',{folder,tag:str('标签，可带 #',100),offset});
      add('recent_notes','按最后修改时间从新到旧列出笔记，时间为 UTC',{folder,offset});
      add('list_tags','汇总正文与属性标签及笔记数',{folder,offset});
      add('get_properties','查看笔记的标签及简短属性值',{path},['path']);
      add('search_notes','用一至四个关键词查标题、别名、标签和正文，含本地关联词和双链重排。关联词仅作线索，依据原文回答，引用 ref。精确短语用双引号。',{queries:{type:'array',minItems:1,maxItems:4,items:str('关键词',64)},folder},['queries']);
      add('read_note','分页读取笔记原文，offset 为字符偏移，引用编号 ref',{path,offset},['path']);
      add('get_links','查询可读的双向链接，out 为出链，in 为反向链接',{path,offset},['path']);
      add('note_outline','列出笔记标题层级、行号及字符位置；长笔记先查看目录，按 start 传给 read_note 的 offset',{path,offset},['path']);
      add('unlinked_notes','查找授权范围内与其他可读笔记没有已解析入链或出链的笔记；可限定结果目录。缓存未就绪的笔记不计',{folder,offset});
    }
    if(this.business&&!this.index.closed)add('query_business','查询知行任务、日程与项目进度。时间支持今天、明天、上周、本周、下周，默认未来30天及逾期',{query:str('中文时间范围或事项问题',240),project:str('可选：已登记项目目录')},['query']);
    return out;
  }
  valid(spec,args){
    if(!spec||!args||typeof args!=='object'||Array.isArray(args))return false;
    const {properties,required}=spec.function.parameters;
    const matches=(s,v)=>s.type==='integer'?Number.isSafeInteger(v)&&v>=0:s.type==='array'?
      Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>matches(s.items,x)):
      typeof v==='string'&&v.trim()&&v.length<=s.maxLength;
    return required.every(k=>Object.hasOwn(args,k))&&Object.keys(args).every(k=>Object.hasOwn(properties,k)&&matches(properties[k],args[k]));
  }
  allowed(f){
    return !!f&&!f.children&&/\.md$/i.test(f.path)&&f.path.length<=512&&this.index.allowed(f.path)&&f.stat?.size<=1048576;
  }
  file(path){
    if(!this.index.allowed(path))return null;
    const f=this.vault.getAbstractFileByPath(path);
    return f?.path===path&&this.allowed(f)?f:null;
  }
  tags(meta){
    const fm=meta?.frontmatter?.tags,raw=Array.isArray(fm)?fm:typeof fm==='string'?fm.split(/[,，\s]+/):[];
    const all=[...raw,...(meta?.tags||[]).map(t=>t.tag)];
    return [...new Set(all.filter(t=>typeof t==='string'&&t.length<=100).map(t=>t.replace(/^#/,'')).filter(Boolean))];
  }
  page(items,offset){
    const result=[];let size=0;
    for(const item of items.slice(offset,offset+40)){
      size+=JSON.stringify(item).length;if(size>4800)break;
      result.push(item);
    }
    const end=offset+result.length;
    return {items:result,total:items.length,nextOffset:end<items.length?end:null};
  }
  cite({path,line,text,reason}){
    let ref=this.sources.findIndex(s=>s.path===path&&s.line===line&&s.text===text)+1;
    if(!ref)ref=this.sources.push({path,line,text,...(reason?{reason}:{})});
    return {ref,path,line:line+1,text,...(reason?{reason}:{})};
  }
  async run(name,args){
    this.check();
    const spec=this.specs().find(s=>s.function.name===name);
    if(!this.valid(spec,args))return {error:'工具不可用或参数无效。'};
    const {path,folder,offset=0,project,query,queries,tag}={...args};
    const denied={error:'未找到可读资料或已超出限制。'};
    if(folder&&!this.index.allowed(folder)||project&&!this.index.allowed(project))return denied;
    if(name==='query_business'){
      const data=await this.ai.actions.context(query,{scope:project?'project':'business',path:project,signal:this.signal});
      this.check();return data?{data:data.slice(0,4000)}:denied;
    }
    const file=path&&this.file(path);
    if(path&&!file)return denied;
    if(name==='note_outline'){
      const meta=this.cache.getFileCache(file);if(!meta)return denied;
      const headings=(meta.headings||[]).filter(h=>Number.isSafeInteger(h.position?.start?.offset)).map(h=>({title:String(h.heading).slice(0,180),level:h.level,start:h.position.start.offset,line:h.position.start.line+1}));
      return {path,...this.page(headings,offset)};
    }
    if(name==='unlinked_notes'){
      const graph=this.cache.resolvedLinks;if(!graph)return denied;
      const available=new Set(this.vault.getMarkdownFiles().filter(f=>this.allowed(f)).map(f=>f.path));
      const linked=new Set(),items=[];let partial=false;
      for(const src of available){
        for(const dest of Object.keys(graph[src]||{}))if(dest!==src&&available.has(dest)){linked.add(src);linked.add(dest)}
      }
      for(const name of available){
        if(linked.has(name)||folder&&!name.startsWith(folder+'/'))continue;
        const current=this.file(name);
        if(!current||!this.cache.getFileCache(current)){partial=true;continue}
        items.push(name);
      }
      this.check();return {...this.page(items.sort(),offset),partial,scope:'仅按已解析的授权笔记双链判断，未统计附件、排除目录和未解析链接。'};
    }
    if(name==='read_note'){
      const {mtime,size}=file.stat;let raw;
      try{raw=await this.vault.cachedRead(file)}catch{this.check();return denied}
      this.check();
      if(this.file(path)!==file||file.stat.mtime!==mtime||file.stat.size!==size||raw.length>524288||/^<!-- zhixing-ledger:/.test(raw)||offset>=raw.length)return denied;
      let end=Math.min(offset+4000,raw.length);
      if(end<raw.length&&/[\ud800-\udbff]/.test(raw[end-1]))end--;
      const line=raw.slice(0,offset).split('\n').length-1;
      return {...this.cite({path,line,text:raw.slice(offset,end)}),nextOffset:end<raw.length?end:null};
    }
    if(name==='search_notes'){
      const groups=[];
      for(const term of new Set(queries)){
        const hits=await this.index.search(term,{scope:folder?'folder':'vault',path:folder,signal:this.signal,limit:8});
        this.check();groups.push(hits);
      }
      const unique=new Map();
      for(let i=0;i<8;i++)for(const group of groups){
        const h=group[i];if(!h||!this.file(h.path)||folder&&!h.path.startsWith(folder+'/'))continue;
        unique.set(h.path+'\n'+h.line,h);
      }
      return {items:[...unique.values()].slice(0,8).map(h=>this.cite(h)),partial:this.index.partial||unique.size>8||groups.some(g=>g.length===8)};
    }
    if(name==='get_properties'){
      const meta=this.cache.getFileCache(file);if(!meta)return denied;
      const properties=[];let size=0;
      for(const [key,value] of Object.entries(meta.frontmatter||{})){
        if(key==='position'||key.length>100||/密码|密钥|凭证|token|secret|password|api[ _-]?key/i.test(key))continue;
        const text=JSON.stringify(value)?.slice(0,300);if(!text)continue;
        size+=key.length+text.length;if(size>3000)break;
        properties.push({key,value:text});
      }
      return {path,tags:this.tags(meta).slice(0,16),properties};
    }
    const files=this.vault.getMarkdownFiles().filter(f=>this.allowed(f)&&(!folder||f.path.startsWith(folder+'/')));
    if(name==='list_folders'){
      const start=folder?folder.length+1:0,dirs=new Set();
      for(const f of files){const end=f.path.indexOf('/',start);if(end>start)dirs.add(f.path.slice(0,end))}
      return this.page([...dirs].sort(),offset);
    }
    if(name==='list_tags'){
      const counts=new Map();
      for(const f of files)for(const t of this.tags(this.cache.getFileCache(f)))counts.set(t,(counts.get(t)||0)+1);
      return this.page([...counts].map(([tag,count])=>({tag,count})).sort((a,b)=>b.count-a.count),offset);
    }
    if(name==='get_links'){
      const links=this.cache.resolvedLinks||{},items=[];
      for(const f of files){
        const incoming=!!links[f.path]?.[path],out=!!links[path]?.[f.path];
        if(incoming||out)items.push({path:f.path,in:incoming,out});
      }
      return this.page(items,offset);
    }
    if(name==='recent_notes')return this.page(files.sort((a,b)=>b.stat.mtime-a.stat.mtime).map(f=>({path:f.path,modified:new Date(f.stat.mtime).toISOString()})),offset);
    return this.page(files.filter(f=>!tag||this.tags(this.cache.getFileCache(f)).includes(tag.replace(/^#/,''))).map(f=>f.path).sort(),offset);
  }
}
