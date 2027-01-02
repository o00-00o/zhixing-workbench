// Obsidian's App local storage is scoped to this vault on this device, not plugin data.
const zAIHistoryKey='zhixing-ai-history-v1',zAIFolder='知行/AI助手';
const zAIFiles={prefs:'个人偏好',memory:'助手记忆',commands:'常用指令'};
const zAIFileCategory=kind=>'小知/'+zAIFiles[kind];
function zAIHistoryMessages(input){
  if(!Array.isArray(input))return [];
  const out=[];let budget=96000;
  for(const item of input.slice(-40).reverse()){
    if(!['user','assistant'].includes(item?.role)||typeof item.content!=='string'||!item.content.trim())continue;
    const msg={role:item.role,content:item.content.slice(0,16000)};
    if(msg.role==='assistant')for(const key of ['zxNote','zxProject']){
      const value=item[key]&&zCleanActionRecord(item[key]);if(value)msg[key]=value;
    }
    if(['agent','none','page','vault','note','folder','project','selection','business','weather','stats','web','memory','local'].includes(item.scope))msg.scope=item.scope;
    if(item.web===true||msg.scope==='web')msg.web=true;
    if(msg.web&&msg.role==='assistant'&&Array.isArray(item.webLinks))msg.webLinks=item.webLinks.slice(0,6).map(url=>typeof url==='string'&&url.length<=1000&&url.startsWith('https://')&&msg.content.includes(url)?url:'');
    if(item.localOnly===true)msg.localOnly=true;
    // Preserve the verified project route, not permission to write. Never infer it from prose.
    if(msg.role==='assistant'&&msg.scope==='agent'&&item.agent===true&&!msg.web&&!msg.localOnly&&item.content.length<=16000&&/"kind"\s*:\s*"project"/.test(item.content))msg.agent=true;
    if(item.role==='assistant'&&Array.isArray(item.memoryLabels))msg.memoryLabels=item.memoryLabels.filter(k=>['个人偏好','项目记忆','助手记忆'].includes(k)).slice(0,3);
    if(typeof item.skill==='string'&&/^[\p{L}\p{N}_-]{1,32}$/u.test(item.skill))msg.skill=item.skill;
    if(msg.role==='assistant'&&msg.scope==='agent'&&!msg.web&&!msg.localOnly){
      if(msg.skill==='智能规划'&&item.resumePlan)msg.resumePlan=zPlanCheckpoint(item.resumePlan);
      if(!msg.skill&&item.agent===true&&!msg.zxProject&&item.projectDraft?.kind==='project'&&JSON.stringify(item.projectDraft).length<=64000){
        msg.agent=true;msg.projectDraft=item.projectDraft;
      }
    }
    if(msg.skill==='智能规划'&&msg.role==='assistant'&&Array.isArray(item.steps))msg.steps=item.steps.filter(s=>typeof s==='string'&&s.length<=64&&!/[\x00-\x1f]/.test(s)).slice(0,12);
    if(msg.skill==='智能规划'&&msg.role==='assistant'&&Array.isArray(item.proposals)&&typeof zBatchProposals==='function')msg.proposals=zBatchProposals(item.proposals);
    if(typeof item.grant==='string'&&/^[a-z0-9-]{16,64}$/i.test(item.grant))msg.grant=item.grant;
    if(typeof item.path==='string'&&item.path.length<=1024)msg.path=item.path;
    if(item.role==='assistant'&&item.noMatch===true)msg.noMatch=true;
    if(Array.isArray(item.sources)){
      msg.sources=item.sources.slice(0,96).filter(s=>typeof s?.path==='string'&&s.path.length<=512&&
        !/^(?:\/|[a-z]+:)|[\\\x00-\x1f]|(?:^|\/)\.\.?(?:\/|$)/i.test(s.path)&&s.path&&Number.isSafeInteger(s.line)&&s.line>=0)
        .map(({path,line,reason})=>({path,line,...(typeof reason==='string'&&/^(关联词 · )?(标题|别名|标签|小标题|正文|双链)( · 双链关联)?$/.test(reason)?{reason}:{})}));
    }
    budget-=JSON.stringify(msg).length;if(budget<0&&out.length)break;
    out.unshift(msg);
  }
  return out;
}
// Derive a local topic from the user's questions, never from retrieved material or a remote title request.
function zChatTitle(messages){
  const topics=[];
  for(const m of messages){
    if(m.role!=='user')continue;
    const question=m.content.replace(/^小知刚才说：「[\s\S]*?」\s*\n/,'').trim();
    const text=question.replace(/https?:\/\/\S+/gi,'链接').replace(/[`*#>]+/g,'').replace(/\s+/g,' ')
      .replace(/^(?:(?:小知|你好|您好|麻烦你?|请问|请你?|能不能|能否|可以|帮我|给我|我想知道|我想了解)[，,。！!\s]*)+/,'')
      .replace(/(帮忙|整理|总结|梳理|分析|检查|查找|安排|查询|规划|推荐|看)一下/g,'$1').replace(/(?:吗|呢|好吗|可以吗)?[？?！!。\s]+$/,'');
    if(!text||/^(?:继续|然后呢|谢谢|好的?|再试一次|再来一次|在吗|再查一次|嗯|收到|可以|详细一点|展开说说)$/.test(text))continue;
    const brief=text.split(/[。！？!?；;]/,1)[0].replace(/^(?:根据|基于)(.{1,20})[，,]\s*/,'$1 · ');
    const topic=Array.from(brief).length>20?brief.split(/[，,：:]/).find(part=>part.length>=5)||brief:brief;
    if(!topics.includes(topic))topics.push(topic);
  }
  const main=topics[0]||'日常交流',last=topics.at(-1);
  const title=last&&last!==main&&main.length+last.length<=18?main+' · '+last:main;
  const chars=Array.from(title);return chars.length>20?chars.slice(0,19).join('')+'…':title;
}
function zAIHistoryEntry(id,input){
  const messages=zAIHistoryMessages(input);
  const title=messages.length?zChatTitle(messages):'';
  return title?{id,title,messages}:null;
}
// A plain text fence alone does not stop template plugins or line-based task scanners.
function zAIInertText(text){
  if(typeof text!=='string'||!text.trim())throw Error('内容为空');
  if(text.length>512000)throw Error('内容过长，请分段保存');
  const safe=text.replace(/\r\n?|[\u2028\u2029]/g,'\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'')
    .replace(/[<>\[\]{}~`]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0));
  return '```text\n'+safe.trim()+'\n```\n';
}
// Keep the most recent context plus non-overlapping matches, without indexing or uploading the whole file.
function zRelevantMemory(text,query){
  if(text.length<=1450)return text;
  const terms=new Set();
  for(const token of String(query||'').slice(0,6000).toLowerCase().match(/[a-z0-9_-]{2,64}|[\u3400-\u9fff]{2,}/g)||[]){
    if(terms.size>=48)break;
    if(token.length<=26)terms.add(token);
    if(/[\u3400-\u9fff]/.test(token))for(let i=0;i<token.length-1&&terms.size<48;i++)terms.add(token.slice(i,i+2));
  }
  if(!terms.size)return text.slice(-1450);
  const matches=[];
  for(let start=0;start<text.length-360;start+=300){
    const chunk=text.slice(start,Math.min(start+360,text.length-360)).toLowerCase();let score=0;
    for(const term of terms)if(chunk.includes(term))score+=Math.min(10,term.length);
    if(score)matches.push({start,score});
  }
  matches.sort((a,b)=>b.score-a.score||b.start-a.start);
  const chosen=[];
  for(const {start} of matches){
    if(chosen.every(p=>Math.abs(p-start)>=360))chosen.push(start);
    if(chosen.length===3)break;
  }
  if(!chosen.length)return text.slice(-1450);
  const recent=text.length-(1450-363*chosen.length);
  const chunks=chosen.sort((a,b)=>a-b).filter(start=>start<recent).map(start=>text.slice(start,Math.min(start+360,recent)));
  return [...chunks,text.slice(recent)].join('\n…\n');
}
class ZAIStore{
  constructor(ai){this.ai=ai;this.owner=ai.owner;this.app=ai.owner.app;this.vault=this.app.vault;this.stopped=false}
  dispose(){this.stopped=true}
  active(){return !this.stopped&&this.ai.config.enabled===true}
  guard(){if(!this.active())throw Error('助手已停用');if(!zAccessWritable(this.ai.config))throw Error('只读模式不能写入知识库。')}
  list({id,limit=20}={}){
    if(!this.active()||this.ai.config.history!==true)return [];
    let rows;
    try{rows=this.app.loadLocalStorage(zAIHistoryKey)}catch{throw Error('无法读取本机历史')}
    if(rows==null)return [];
    if(!Array.isArray(rows))throw Error('本机历史格式异常，请清空后重试');
    const seen=new Set(),out=[];
    for(const row of rows.slice(0,20)){
      if(id!=null&&row?.id!==id)continue;
      if(typeof row?.id!=='string'||!/^[a-z0-9-]{1,64}$/i.test(row.id)||seen.has(row.id))continue;
      const entry=zAIHistoryEntry(row.id,row.messages);
      if(entry){
        if(Number.isSafeInteger(row.updatedAt)&&row.updatedAt>0&&row.updatedAt<=Date.now())entry.updatedAt=row.updatedAt;
        seen.add(row.id);out.push(entry);if(out.length>=limit)break;
      }
    }
    return out;
  }
  persist(rows){
    try{this.app.saveLocalStorage(zAIHistoryKey,rows)}catch{throw Error('本机历史写入失败，请检查可用空间')}
  }
  save(id,messages){
    if(!this.active()||this.ai.config.history!==true)return '';
    const rows=this.list();
    if(!rows.some(row=>row.id===id))id=crypto.randomUUID();
    const entry=zAIHistoryEntry(id,messages);if(!entry)return '';
    entry.updatedAt=Date.now();
    const next=[entry,...rows.filter(row=>row.id!==id)].slice(0,20);
    while(next.length>1&&JSON.stringify(next).length>524288)next.pop();
    this.persist(next);return id;
  }
  remove(id){
    if(!this.active()||this.ai.config.history!==true)return;
    this.persist(this.list().filter(row=>row.id!==id));
  }
  clear(){
    if(this.stopped)return;
    this.persist([]);this.ai.selectChat('');
    for(const chat of this.ai.panels){
      chat.stop();chat.id='';chat.messages=[];chat.clearTopic();chat.draw();
    }
  }
  path(kind){
    if(typeof kind!=='string'||!Object.hasOwn(zAIFiles,kind))throw Error('未知助手文件');
    return `${zAIFolder}/${zAIFiles[kind]}.md`;
  }
  file(path){
    const file=this.vault.getAbstractFileByPath(path);
    if(file&&(!(file instanceof TFile)||file.path!==path))throw Error('助手文件路径被占用');
    return file;
  }
  authorized(){return this.active()&&this.ai.config.useMemory===true}
  memoryPath(kind,project=''){
    if(kind!=='project')return this.path(kind);
    const c=this.ai.config;
    if(!this.authorized()||!(c.allowBusiness||c.allowVault)||!project||!this.owner.options.projects.includes(project)||!this.ai.index.allowed(project)||!this.ai.index.allowed(project+'/项目资料.md'))throw Error('请先在「＋ → 指定项目」选择已登记且未排除的项目，并开启记忆和项目资料权限。');
    return `${zAIFolder}/项目记忆/${project}.md`;
  }
  blocked(path){
    const p=path.normalize('NFC').toLowerCase();
    return (this.ai.config.exclude||[]).some(x=>{const r=x.trim().replace(/\\/g,'/').replace(/^\/+|\/+$/g,'').normalize('NFC').toLowerCase();return r&&(p===r||p.startsWith(r+'/'))});
  }
  async read(kind,project='',checks=[]){
    if(!this.authorized())return '';
    const path=this.memoryPath(kind,project);if(this.blocked(path))return '';
    const file=this.file(path);if(!file)return '';
    const c=this.ai.config,stamp=file.stat.mtime,size=file.stat.size;
    const valid=()=>this.authorized()&&this.ai.config===c&&!this.blocked(path)&&this.memoryPath(kind,project)===path&&this.file(path)===file&&file.stat.mtime===stamp&&file.stat.size===size;
    if(file.stat?.size>1024*1024)throw Error('助手文件超过 1 MB，请先整理');
    const text=await this.vault.read(file);
    if(!valid())throw Error('记忆或权限已变化，请重新提问。');checks.push(valid);
    return (zFrontmatter(text)?.body??text).replace(/^#知行\/小知\/(?:个人偏好|助手记忆|常用指令)(?:\r?\n|$)/,'').trim();
  }
  async recall(query,{project='',skill=false}={}){
    const checks=[],labels=[],parts=[];
    const add=(label,value)=>{if(value){labels.push(label);parts.push(label+'：\n'+value)}};
    const prefs=await this.read('prefs','',checks);
    add('个人偏好',zRelevantMemory(prefs,/周报|周总结|每周工作总结/.test(query)?query+' 周报 每周 工作总结':query));
    if(project)add('项目记忆',zRelevantMemory(await this.read('project',project,checks),query));
    else if(!skill)add('助手记忆',zRelevantMemory(await this.read('memory','',checks),query));
    return {text:parts.join('\n\n'),labels,valid:()=>checks.every(check=>check())};
  }
  async memory(query=''){return (await this.recall(query)).text}
  async commands(){
    const text=await this.read('commands');
    if(!this.authorized())return [];
    const lines=[];
    for(const line of text.split(/\r\n?|\n/)){
      if(line.trim())lines.push(line.trim().slice(0,200));
      if(lines.length===20)break;
    }
    return lines;
  }
  async folders(){
    for(const path of ['知行',zAIFolder]){
      this.guard();let dir=this.vault.getAbstractFileByPath(path);
      if(!dir){
        try{dir=await this.vault.createFolder(path)}catch(error){
          dir=this.vault.getAbstractFileByPath(path);if(!dir)throw error;
        }
      }
      if(dir?.path!==path||!Array.isArray(dir.children))throw Error('助手目录被占用');
    }
    this.guard();
  }
  async edit(kind){
    const path=this.path(kind);await this.folders();this.guard();
    const file=this.file(path)||await this.vault.create(path,zTaggedText('',zAIFileCategory(kind)));
    this.guard();if(this.file(path)!==file)throw Error('助手文件已变化');
    await this.app.workspace.getLeaf('tab').openFile(file,{active:true});return path;
  }
  async remember(text,kind='memory',project='',signal){
    if(!['prefs','memory','project'].includes(kind))throw Error('未知记忆类型');
    const c=this.ai.config,path=this.memoryPath(kind,project),entry='## '+new Date().toISOString()+'\n\n'+zAIInertText(text);
    const check=()=>{this.guard();if(signal?.aborted||c!==this.ai.config||this.blocked(path)||this.memoryPath(kind,project)!==path||kind!=='memory'&&!this.authorized())throw Error('记忆位置被排除或授权已变化。')};
    check();const initial=zTaggedText(entry,kind==='project'?'小知/项目记忆':zAIFileCategory(kind));
    if(new TextEncoder().encode(initial).length>1024*1024)throw Error('助手记忆过长，请分段整理');
    await this.folders();check();
    if(kind==='project'){
      let dir=zAIFolder;
      for(const segment of ['项目记忆',...project.split('/').slice(0,-1)]){
        dir+='/'+segment;const folder=this.vault.getAbstractFileByPath(dir)||await this.vault.createFolder(dir);check();
        if(folder?.path!==dir||!Array.isArray(folder.children))throw Error('项目记忆目录被占用。');
      }
    }
    const file=this.file(path);
    if(!file)await this.vault.create(path,initial);
    else await this.vault.process(file,previous=>{
      check();if(this.file(path)!==file)throw Error('助手记忆已移动');
       const next=append(previous);
      if(new TextEncoder().encode(next).length>1024*1024)throw Error('助手记忆过长，请先整理');
      return next;
    });
    function append(previous){
      const legacy='#知行/'+zAIFileCategory(kind);
      if(previous.startsWith(legacy+'\n')||previous.startsWith(legacy+'\r\n')){
        return zTaggedText(previous.slice(legacy.length).replace(/^\r?\n(?:\r?\n)?/,''),zAIFileCategory(kind))+'\n\n'+entry;
      }
      return previous+'\n\n'+entry;
    }
    zAccessRecord(this.ai,'note');return path;
  }
  async saveNote(text){
    const body=zTaggedText('# 小知对话\n\n'+zAIInertText(text),'小知/对话');
    await this.folders();this.guard();
    const path=`${zAIFolder}/对话-${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomUUID()}.md`;
    if(this.file(path))throw Error('对话笔记已存在，请重试');
    await this.vault.create(path,body);zAccessRecord(this.ai,'note');return path;
  }
}
