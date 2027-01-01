// Only an explicitly supplied path AND body are eligible for local execution.
async function zDirectNoteTurn(chat,text,signal){
  const command=/^(?:请)?(?:帮我)?(新建|创建|追加)笔记[：:]([^\r\n]+)\r?\n([\s\S]+)$/.exec(text);
  if(!command)return null;
  const {ai,context}=chat,{config,actions}=ai,vault=ai.app.vault;
  const append=command[1]==='追加',name=command[2].trim(),body=command[3].trim();
  const path=name.endsWith('.md')?name:name+'.md',parent=path.slice(0,Math.max(0,path.lastIndexOf('/')));
  const decision=zAccessDecision(chat,'note');
  if(decision==='deny'||!actions.noteEnabled()||!actions.writeEnabled())return {content:'当前权限不允许写入笔记。请切换到标准或完全权限。'};
  const lookup=p=>vault.getAbstractFileByPathInsensitive?.(p)||vault.getAbstractFileByPath(p);
  const sensitive=/隐私|财务|医疗|工资|银行|密码|账号|身份证|护照|手机号码|病历|诊断|机密|私密|秘密|保密|凭证|付款|转账|[0-9]{6}|secret|token|key\b/i.test(path+'\n'+body);
  let writing=false;
  function guard(){
    zAssert(!chat.closed&&!ai.closed&&!signal.aborted&&chat.root.isConnected&&chat.context===context&&ai.config===config&&ai.actions===actions&&zAccessDecision(chat,'note')===decision,'会话或权限已变化，请重新发送。');
    zAssert(actions.safeFolder(path.slice(0,-3))&&ai.index.allowed(path)&&ai.index.allowed(path.normalize('NFKC'))&&actions.safeWriteText(body)&&!/[\p{Cf}\p{Zl}\p{Zp}]|```|~~~|\[\[/u.test(body)&&!/[\p{Cf}#\[\]]/u.test(path),'路径受保护或正文含特殊格式，请手动核对。');
    if(parent){const dir=lookup(parent);zAssert(dir?.path===parent&&Array.isArray(dir.children)&&ai.index.allowed(parent),'请先创建并核对上级目录。')}
  }
  try{
    guard();const file=lookup(path);
    if(append)zAssert(file?.path===path&&file.extension==='md'&&!file.children&&typeof vault.process==='function','未找到可追加的同名 Markdown 笔记。');
    else zAssert(!file,'目标已存在，没有覆盖。');
    const stamp=file?.stat?.mtime,size=file?.stat?.size;
    const label=append?'追加':'新建';
    if(decision!=='auto'||sensitive||body.length>1000||/(^|\/)(?:任务|日程|项目资料|项目规划|速记)(?:\/|\.md$)/.test(path)){
      if(!await ai.review(label+'笔记？',path+' · 可能随库同步',body,'确认'+label,signal))return {content:'已取消，未写入笔记。'};
    }
    guard();zAssert(lookup(path)===file,'目标已变化，未写入。');writing=true;
    if(!append)await vault.create(path,zTaggedText(body,'小知/笔记'));
    else await vault.process(file,old=>{
      guard();zAssert(lookup(path)===file&&file.path===path&&file.stat?.mtime===stamp&&file.stat?.size===size&&!old.trimEnd().endsWith(body),'笔记已变化或末尾已有相同内容。');
      return old+(old.endsWith('\n')?'':'\n')+body+'\n';
    });
    zAssert(lookup(path)?.path===path,'未能核实目标。');zAccessRecord(ai,'note');
    return {content:'已'+label+'笔记：'+path};
  }catch(error){return {content:writing?'写入结果待核实，请先检查目标笔记，不要重复发送。':error.message}}
}
