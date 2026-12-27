// Obsidian's App local storage is scoped to this vault on this device, not plugin data.
const zAIHistoryKey='zhixing-ai-history-v1',zAIFolder='知行/AI助手';
const zAIFiles={prefs:'个人偏好',memory:'助手记忆',commands:'常用指令'};
function zAIHistoryMessages(input){
  if(!Array.isArray(input))return [];
  const out=[];let budget=96000;
  for(const item of input.slice(-40).reverse()){
    if(!['user','assistant'].includes(item?.role)||typeof item.content!=='string'||!item.content.trim())continue;
    const msg={role:item.role,content:item.content.slice(0,16000)};
    if(item.role==='assistant'&&item.noMatch===true)msg.noMatch=true;
    if(Array.isArray(item.sources)){
      msg.sources=item.sources.slice(0,12).filter(s=>typeof s?.path==='string'&&s.path.length<=512&&
        !/^(?:\/|[a-z]+:)|[\\\x00-\x1f]|(?:^|\/)\.\.?(?:\/|$)/i.test(s.path)&&s.path&&Number.isSafeInteger(s.line)&&s.line>=0)
        .map(({path,line})=>({path,line}));
    }
    budget-=JSON.stringify(msg).length;if(budget<0&&out.length)break;
    out.unshift(msg);
  }
  return out;
}
function zAIHistoryEntry(id,input){
  const messages=zAIHistoryMessages(input);
  const title=(messages.find(m=>m.role==='user')||messages[0])?.content.trim().replace(/\s+/g,' ').slice(0,40);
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
class ZAIStore{
  constructor(ai){this.ai=ai;this.owner=ai.owner;this.app=ai.owner.app;this.vault=this.app.vault;this.stopped=false}
  dispose(){this.stopped=true}
  active(){return !this.stopped&&this.ai.config.enabled===true}
  guard(){if(!this.active())throw Error('助手已停用')}
  list(){
    if(!this.active()||this.ai.config.history!==true)return [];
    let rows;
    try{rows=this.app.loadLocalStorage(zAIHistoryKey)}catch{throw Error('无法读取本机历史')}
    if(rows==null)return [];
    if(!Array.isArray(rows))throw Error('本机历史格式异常，请清空后重试');
    const seen=new Set(),out=[];
    for(const row of rows.slice(0,20)){
      if(typeof row?.id!=='string'||!/^[a-z0-9-]{1,64}$/i.test(row.id)||seen.has(row.id))continue;
      const entry=zAIHistoryEntry(row.id,row.messages);
      if(entry){
        if(Number.isSafeInteger(row.updatedAt)&&row.updatedAt>0&&row.updatedAt<=Date.now())entry.updatedAt=row.updatedAt;
        seen.add(row.id);out.push(entry);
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
  clear(){if(!this.stopped)this.persist([])}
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
  async read(kind){
    if(!this.authorized())return '';
    const path=this.path(kind),file=this.file(path);if(!file)return '';
    if(file.stat?.size>1024*1024)throw Error('助手文件超过 1 MB，请先整理');
    const text=await this.vault.read(file);
    return this.authorized()&&this.file(path)===file?text.trim():'';
  }
  async memory(){
    if(!this.authorized())return '';
    const prefs=await this.read('prefs'),memory=await this.read('memory');
    if(!this.authorized())return '';
    return [prefs&&'个人偏好：\n'+prefs.slice(0,1450),memory&&'助手记忆：\n'+memory.slice(-1450)].filter(Boolean).join('\n\n');
  }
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
    const file=this.file(path)||await this.vault.create(path,'');
    this.guard();if(this.file(path)!==file)throw Error('助手文件已变化');
    await this.app.workspace.getLeaf('tab').openFile(file,{active:true});return path;
  }
  async remember(text){
    const path=this.path('memory'),entry='## '+new Date().toISOString()+'\n\n'+zAIInertText(text);
    if(new TextEncoder().encode(entry).length>1024*1024)throw Error('助手记忆过长，请分段整理');
    await this.folders();this.guard();const file=this.file(path);
    if(!file)await this.vault.create(path,entry);
    else await this.vault.process(file,previous=>{
      this.guard();if(this.file(path)!==file)throw Error('助手记忆已移动');
      const next=previous+'\n\n'+entry;
      if(new TextEncoder().encode(next).length>1024*1024)throw Error('助手记忆过长，请先整理');
      return next;
    });
    return path;
  }
  async saveNote(text){
    const body='# 小知对话\n\n'+zAIInertText(text);
    await this.folders();this.guard();
    const path=`${zAIFolder}/对话-${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomUUID()}.md`;
    if(this.file(path))throw Error('对话笔记已存在，请重试');
    await this.vault.create(path,body);return path;
  }
}
