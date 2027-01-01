// Execution is independent of permission to send content to a provider.
// Old configurations never acquire capabilities from a new preset implicitly.
function zNormalizeAccess(c,input){
  const mode=input.accessMode??(Object.keys(input).length?'custom':'standard');
  c.accessMode=['read','standard','full','custom'].includes(mode)?mode:'read';
  if(c.accessMode==='custom')return;
  if(!c.enabled&&c.accessMode==='full')c.accessMode='standard';
  c.allowVault=c.allowBusiness=c.enabled;
  c.allowWrites=c.enabled&&c.accessMode!=='read';
  c.autoTodo=c.autoEvent=c.autoQuick=c.autoFolder=c.enabled&&c.accessMode==='full';
}
function zAccessWritable(c){return c?.enabled===true&&c.accessMode!=='read'}
function zAccessMode(chat){return chat.ai.config.accessMode}
function zAccessDecision(chat,kind){
  const c=chat.ai.config;
  if(chat.closed||chat.ai.closed||!zAccessWritable(c))return 'deny';
  if(c.accessMode==='custom'||!c.accessMode)return 'legacy';
  if(!['event','todo','adjust','done','quick','folder','note'].includes(kind))return 'ask';
  if(['folder','quick','note'].includes(kind)){
    if(!c.allowVault||!c.allowWrites)return 'deny';
  }else if(!c.allowBusiness)return 'deny';
  return zAccessMode(chat)==='full'?'auto':'ask';
}
function zConfirmAccess(ai,doc=document){
  return ai.review('允许小知完全访问当前知识库？','本机当前库，持续有效直至手动更改',
    '可访问未排除的笔记和业务资料。明确的单条日程、待办、完成、改期、提醒、速记、普通文件夹和指定正文的笔记命令可直接执行，更改可能随库同步。\n\n多项安排、模型生成的笔记及项目提案仍需确认。不会同时授权联网、外部工具或模型读取；首次发送资料另行确认。',
    '确认授权',undefined,doc);
}
function zRefreshAccess(ai){
  if(ai.closed)return;
  for(const chat of ai.panels)chat.updateAccess?.();
}
async function zSwitchAccess(chat,mode){
  const {ai}=chat,c=ai.config;
  if(!['read','standard','full'].includes(mode))throw Error('请选择有效的权限模式。');
  const check=()=>{
    if(ai.closed||chat.closed||!ai.panels.has(chat)||!chat.root.isConnected||c!==ai.config||!c.enabled)throw Error('会话或设置已变化，请重新打开。');
    if([...ai.panels].some(p=>p.op)||ai.pending.size)throw Error('请等待当前回复结束后切换。');
  };
  check();
  if(mode==='full'){
    if(!await zConfirmAccess(ai,chat.root.ownerDocument))return false;
    check();
  }else if(!c.allowVault||!c.allowBusiness){
    if(!await ai.review('切换访问范围？','当前知识库 · 排除目录继续生效','切换后小知可检索未排除的笔记和业务资料。首次发送给模型需另行确认。','切换模式',undefined,chat.root.ownerDocument))return false;
    check();
  }
  await ai.configure({...c,accessMode:mode});
  return true;
}
