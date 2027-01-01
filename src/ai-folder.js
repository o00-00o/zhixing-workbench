// Folder commands come only from direct smart-mode input, never a provider response.
function zFolderIntent(text){
  const s=text.trim().replace(/[。！!]$/,'').trim();
  const m=/^(?:请\s*)?(?:帮我|给我|麻烦你)?\s*(?:在\s*(.+?)\s*(?:下面|里面|下|里|中)?)?\s*(?:新建|创建|建立|建(?=一个|个|文件夹|目录))\s*(?:一个|个|一层)?\s*(.*)$/u.exec(s);
  if(!m||!/(?:文件夹|目录)/.test(m[2]))return null;
  const guide='请一次指定一个文件夹，例如「新建文件夹：AI学习」或「新建文件夹：学习/资料」。';
  const unquote=v=>v.trim().replace(/^(?:「([^」]+)」|“([^”]+)”|"([^"]+)"|『([^』]+)』)$/u,(_,a,b,c,d)=>a||b||c||d);
  const a=/^(?:空|普通|子)?(?:文件夹|目录)\s*(?:[，,]?\s*(?:名字叫|名称为|命名为|名为|叫做|叫))?\s*[:：]?\s*(.*)$/.exec(m[2]);
  const b=/^(?:名字叫|名称为|命名为|名为|叫做|叫)?\s*(.+?)\s*的?\s*(?:空|普通|子)?(?:文件夹|目录)$/.exec(m[2]);
  if(!a&&!b||/[？?]|不要|不用|不需要|是否|可以吗|怎么|如何|如果|例如|比如|然后|并且|同时|并在|并写|并把|再建|删除|移动到|重命名|覆盖|[吗呢吧]$/.test(s))return {error:guide};
  const parent=unquote((m[1]||'').replace(/^(?:我的)?(?:知识库|笔记库|当前库)(?:的)?(?=根目录|$)/,'').replace(/^根目录(?:\/|$)/,'').replace(/(?:文件夹|目录)$/,'').trim());
  const name=unquote((a||b)[1]);
  const literal=/^(?:文件夹|目录)\s*[:：]/.test(m[2])||/^(?:「[^」]+」|“[^”]+”|"[^"]+")$/.test((a||b)[1].trim());
  if(!literal&&/权限|无法|失败|不行|不成功|不支持|提示|报错|需要|方法|为什么|什么|哪些|哪里|能否|支持吗|教程|[\r\n]|[和及并或]|两个|三个|多个|分别|批量|不建|不创建|测试一下/.test(m[2])||/^(?:文件夹|目录)的/.test(m[2]))return {error:guide};
  if(m[1]&&!parent&&!/^(?:(?:我的)?(?:知识库|笔记库|当前库)的?)?(?:根目录)?$/.test(m[1]))return {error:guide};
  if(!name||/^(?:空|普通|子|叫|名为|这里|那里|这个|那个|当前|一个|几个|多个|一批|项目)$/.test(name)||/^(?:这里|那里|这个|那个|当前|当前目录|当前文件夹|本地|桌面|电脑|手机)$/.test(parent)||/文件夹|目录|[，,；;、。]|和.+(?:一起|两个)|^在|^到|^放到|^叫|^名为/.test(name))return {error:guide};
  return {path:parent?parent+'/'+name:name,parent,review:!literal&&!/叫|名为|名称为/.test(m[2])&&(!parent||!!a)};
}
async function zFolderTurn(chat,text,signal){
  const intent=zFolderIntent(text);if(!intent)return null;
  if(intent.error)return {content:intent.error};
  const {ai,context}=chat,{config,app}=ai,vault=app.vault;
  const decision=zAccessDecision(chat,'folder');
  if(decision==='deny')return {content:'当前为只读模式，无法创建文件夹。'};
  if(decision==='legacy'&&!config.autoFolder&&!(ai.actions.noteEnabled()&&ai.actions.writeEnabled()))return {content:'尚未授权新建文件夹。请在小知设置 → 内容授权开启「智能助理 · 直接新建普通文件夹」，保存后重新发送。无需授权读取笔记或业务资料。'};
  const {path,parent}=intent,parts=path.split('/'),paths=parts.map((_,i)=>parts.slice(0,i+1).join('/'));
  const lookup=p=>vault.getAbstractFileByPathInsensitive?.(p)||vault.getAbstractFileByPath(p);
  const existing=new Map(),created=[];
  function check(){
     const currentDecision=zAccessDecision(chat,'folder');
     zAssert(!signal.aborted&&!chat.closed&&!ai.closed&&ai.config===config&&currentDecision===decision&&(currentDecision!=='legacy'||config.autoFolder||ai.actions.noteEnabled()&&ai.actions.writeEnabled())&&chat.context===context&&chat.root.isConnected&&vault===ai.app.vault&&!ai.actions.closed,'会话或授权已变化，请重新发送。');
    zAssert(path.length<=240&&parts.length<=8&&parts.every(n=>n.length<=64&&n===n.trim()&&/^[\p{L}\p{N}＿_（(][\p{L}\p{N} _（）()＋+&·-]*$/u.test(n)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(n.normalize('NFKC'))),'文件夹名或路径不合规。请使用库内相对路径，以 / 分层，不含隐藏目录、扩展名或特殊符号。');
    zAssert(paths.every(p=>ai.index.allowed(p)&&ai.index.allowed(p+'/示例.md')&&ai.index.allowed(p.normalize('NFKC'))),'该路径属于排除范围或受保护目录，未继续创建。');
    for(const [p,folder] of existing)zAssert(lookup(p)===folder&&folder.path===p&&Array.isArray(folder.children),'上级文件夹已变化，请重新核对。');
  }
  let writing=false;
  try{
    check();
    for(const p of paths){
      const node=lookup(p);if(!node)break;
      zAssert(Array.isArray(node.children)&&node.path===p,'存在同名文件或大小写不同的路径，请检查：'+p);
      existing.set(p,node);
    }
    if(existing.has(path))return {content:'文件夹已存在，未重复创建：'+path};
    if(parent&&!existing.has(parent))return {content:`未找到指定的上级文件夹「${parent}」。如需一起创建，请发送「新建文件夹：${path}」。`};
    const missing=paths.slice(existing.size);
    if(decision==='ask'||decision==='legacy'&&!config.autoFolder||intent.review||missing.length>1||/隐私|财务|医疗|工资|银行|护照|病历|私密|机密|保密|账号|身份证|\d{6}/.test(path)){
      if(!await ai.review('新建普通文件夹？','相对于知识库根目录；仅创建以下目录，不创建项目或笔记。可能随库同步。',missing.join('\n'),'确认新建',signal))return {content:'已取消，未创建文件夹。'};
    }
    for(const p of missing){
      check();zAssert(!lookup(p),'路径已被占用，请重新核对：'+p);
      writing=true;await vault.createFolder(p);
      const folder=lookup(p);zAssert(folder?.path===p&&Array.isArray(folder.children),'未能核实创建结果。');
      existing.set(p,folder);created.push(p);writing=false;
      check();
    }
     zAccessRecord(ai,'folder');
     return {content:'已新建文件夹：'+path+(created.length>1?`（共 ${created.length} 层）`:'')};
  }catch(e){
    if(created.length)zAccessRecord(ai,'folder');
    return {content:(created.length?'已建：'+created.join('、')+'。':'')+(writing?'文件夹创建结果待核实，请先在文件列表中检查：'+path:e.message)}
  }
}
