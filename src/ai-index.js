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
  allowed(path){
    this.policy();
    if(typeof path!=='string'||/[\\:\x00-\x1f]/.test(path))return false;
    const p=path.normalize('NFC').toLowerCase();
    if(p.split('/').some(s=>!s||s!==s.trim()||s.startsWith('.')))return false;
    if(/(^|\/)知行\/ai助手(\/|$)/.test(p)||/模板|凭据|凭证|备份|密码|密钥|私钥|口令|令牌|数据总表|templates?|credentials?|backups?|passwords?|secrets?|api[ _-]?keys?|tokens?|private[ _-]?keys?/.test(p))return false;
    return !this.excluded.some(x=>!x||p===x||p.startsWith(x+'/'))&&!zIsLedgerPath(path,this.owner)&&
      !['任务/任务.md','日程/日程.md'].includes(p);
  }
  watch(){
    if(this.refs.length||!this.vault.on)return;
    const invalidate=(file,old)=>{
      for(const path of [old,file.path])if(path){
        if(file.children){for(const k of this.docs.keys())if(k.startsWith(path+'/'))this.drop(k)}
        else this.drop(path);
      }
      if(this.busy)this.epoch++;
    };
    for(const name of ['modify','delete','rename'])this.refs.push(this.vault.on(name,invalidate));
  }
  drop(path){
    const doc=this.docs.get(path);
    if(doc){this.chars-=doc.text.length;this.docs.delete(path)}
  }
  clear(){this.epoch++;this.docs.clear();this.chars=0;this.partial=false}
  pause(){this.paused=true;this.epoch++}
  resume(){this.paused=false}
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
    // Split script changes (e.g. CalDAV怎么设置) and prefer the actual keywords over prompt boilerplate.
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
  rank(doc,terms){
    const name=doc.path.split('/').pop().slice(0,-3).toLowerCase();
    const matches=terms.filter(t=>name.includes(t)||doc.fold.includes(t));
    if(!matches.length)return [];
    const title=matches.reduce((n,t)=>n+(name.includes(t)?6:0),0);
    const lines=doc.text.split(/\r?\n/);const best=[];
    for(let line=0;line<lines.length;line++){
      const raw=lines[line];if(!raw.trim())continue;
      const s=raw.toLowerCase();let score=title,pos=-1;
      for(const t of matches){
        const i=s.indexOf(t);if(i<0)continue;
        if(pos<0)pos=i;
        score+=Math.min(10,t.length)+2;
        if(s.includes('#'+t)||s.includes('[['+t))score+=4;
      }
      if(!score||(pos<0&&best.length)||best.length===3&&score<=best[2].score)continue;
      const start=Math.max(0,pos-120);
      let text=raw.slice(start,start+480).trim();
      for(let j=line+1;j<lines.length&&j<=line+3&&text.length<240&&lines[j].trim();j++)text+='\n'+lines[j].slice(0,479-text.length);
      best.push({score,path:doc.path,line,text});best.sort((a,b)=>b.score-a.score);best.length=Math.min(3,best.length);
    }
    return best;
  }
  async scan(query,{scope,path,signal,limit=8},build){
    const c=this.policy(),note=scope==='note';
    if(this.closed||this.paused||c.enabled!==true||(!note&&c.allowVault!==true))return [];
    if(!['vault','folder','project','note'].includes(scope))return [];
    if(scope!=='vault'&&!this.allowed(path))return [];
    const terms=this.terms(query);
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
    const files=single?[this.vault.getAbstractFileByPath(path)]:this.vault.getMarkdownFiles();
    const hits=[];let count=0,failedReads=0;
    this.busy++;
    try{
      for(const file of files){
        if(++count%(this.mobile?6:30)===0)await new Promise(resolve=>setTimeout(resolve,0));
        if(!current())return [];
        const p=file?.path;
        if(!p||file.children||!/\.md$/i.test(p)||(single?p!==path:scope!=='vault'&&!p.startsWith(path+'/')))continue;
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
          doc={path:p,stamp,text,fold:text.toLowerCase()};
          if(!note){
            this.drop(p);
            if(this.docs.size>=this.maxFiles||this.chars+text.length>this.maxChars){this.partial=true;continue}
            this.docs.set(p,doc);this.chars+=text.length;
          }
        }
        if(!build){
          hits.push(...this.rank(doc,terms));hits.sort((a,b)=>b.score-a.score);
          hits.length=Math.min(limit,hits.length);
        }
      }
      if(!current())return [];
      if(!build&&!hits.length&&failedReads&&['vault','folder'].includes(scope))throw Error('有笔记读取失败，未找到匹配内容。请重试或手动选择不检索。');
      return hits.filter(h=>this.allowed(h.path)).map(({path,line,text})=>({path,line,text}));
    }finally{this.busy--}
  }
}
