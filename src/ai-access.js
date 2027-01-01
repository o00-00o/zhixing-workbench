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
const zChatAccess=new WeakMap(),zDayAccess=new WeakMap();
function zAccessWritable(c){return c?.enabled===true&&c.accessMode!=='read'}
function zEndChatAccess(chat){zChatAccess.delete(chat)}
function zAccessTerm(chat){
  const c=chat.ai.config;
  if(!chat.closed&&c.enabled&&c.accessMode==='standard'){
    if(zDayAccess.get(c)===chinaStamp(Date.now()).slice(0,10))return 'day';
    if(zChatAccess.get(chat)===c)return 'chat';
  }
  return 'always';
}
function zAccessMode(chat){return zAccessTerm(chat)==='always'?chat.ai.config.accessMode:'full'}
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
function zConfirmAccess(ai,term,doc=document){
  const duration={chat:'仅当前对话，切换或关闭即失效',day:'本机当前库，至北京时间今天结束。重载插件或修改配置将提前结束。',always:'本机当前库，持续有效直至手动更改'}[term];
  if(!duration)return false;
  return ai.review('允许小知完全访问当前知识库？',duration,
    '可访问未排除的笔记和业务资料。明确的单条日程、待办、完成、改期、提醒、速记、普通文件夹和指定正文的笔记命令可直接执行，更改可能随库同步。\n\n多项安排、模型生成的笔记及项目提案仍需确认。不会同时授权联网、外部工具或模型读取；首次发送资料另行确认。',
    '确认授权',undefined,doc);
}
function zRefreshAccess(ai){
  clearTimeout(ai.accessTimer);ai.accessTimer=null;
  if(ai.closed)return;
  for(const chat of ai.panels)chat.updateAccess?.();
  const day=zDayAccess.get(ai.config);
  if(day&&day===chinaStamp(Date.now()).slice(0,10)){
    const remaining=Date.parse(day+'T00:00:00+08:00')+86400000-Date.now();
    ai.accessTimer=setTimeout(()=>zRefreshAccess(ai),Math.max(100,remaining+50));
  }
}
async function zSwitchAccess(chat,mode,term='always'){
  const {ai}=chat,c=ai.config;
  if(!['read','standard','full'].includes(mode)||!['chat','day','always'].includes(term)||mode!=='full'&&term!=='always')throw Error('请选择有效的模式和授权期限。');
  const check=()=>{
    if(ai.closed||chat.closed||!ai.panels.has(chat)||!chat.root.isConnected||c!==ai.config||!c.enabled)throw Error('会话或设置已变化，请重新打开。');
    if([...ai.panels].some(p=>p.op)||ai.pending.size)throw Error('请等待当前回复结束后切换。');
  };
  check();
  if(mode==='full'){
    if(term!=='always'&&c.accessMode!=='standard')throw Error('临时授权需要先切换到标准模式。');
    if(!await zConfirmAccess(ai,term,chat.root.ownerDocument))return false;
    check();
  }else if(!c.allowVault||!c.allowBusiness){
    if(!await ai.review('切换访问范围？','当前知识库 · 排除目录继续生效','切换后小知可检索未排除的笔记和业务资料。首次发送给模型需另行确认。','切换模式',undefined,chat.root.ownerDocument))return false;
    check();
  }
  if(term!=='always'){
    if(term==='day'){
      for(const panel of ai.panels)zEndChatAccess(panel);
      zDayAccess.set(c,chinaStamp(Date.now()).slice(0,10));
    }else{
      zDayAccess.delete(c);zChatAccess.set(chat,c);
    }
    zRefreshAccess(ai);
  }else{
    await ai.configure({...c,accessMode:mode});
  }
  return true;
}
