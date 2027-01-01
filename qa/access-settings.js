(async()=>{
  const ai=plugin.ai,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const originalConfirm=zConfirmAccess,originalLog=zOpenAccessLog;
  const cfg=zAIConfig({enabled:true,accessMode:'custom',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  await ai.configure(cfg);
  const box=zAIOpenSettings(ai),action=(name)=>[...box.querySelectorAll('button')].find(el=>el.textContent===name);
  const check=(name)=>[...box.querySelectorAll('label')].find(el=>el.textContent===name)?.querySelector('input');
  let confirmCount=0,logOwner;
  zConfirmAccess=async(_ai,mode,doc)=>{confirmCount++;return mode==='always'&&doc===box.ownerDocument};
  zOpenAccessLog=(_ai,doc)=>{logOwner=doc};
  try{
    const standard=[...box.querySelectorAll('.zais-mode-card')].find(el=>el.textContent.includes('标准'));
    const full=[...box.querySelectorAll('.zais-mode-card')].find(el=>el.textContent.includes('完全权限'));
    ok(standard&&full&&box.querySelectorAll('.zais-mode-card').length===3&&!box.querySelector('.zais-access-advanced').open,'three cards and custom advanced fold');
    standard.click();
    ok(ai.config.accessMode==='custom'&&check('允许检索笔记并发送相关片段').checked,'standard draft keeps persisted state until save');
    await action('保存设置').onclick();
    ok(ai.config.accessMode==='standard'&&ai.config.allowVault&&ai.config.allowBusiness&&ai.config.allowWrites&&!ai.config.autoEvent,'standard permissions');
    const next=zAIOpenSettings(ai);[...next.querySelectorAll('.zais-mode-card')].find(el=>el.textContent.includes('完全权限')).click();
    const save=[...next.querySelectorAll('button')].find(el=>el.textContent==='保存设置');await save.onclick();
    ok(confirmCount===1&&ai.config.accessMode==='full'&&ai.config.autoFolder&&ai.config.autoQuick&&ai.config.autoTodo&&ai.config.autoEvent,'full confirmation and automatic permissions');
    const log=[...next.querySelectorAll('button')].find(el=>el.textContent==='操作记录');log.click();
    ok(logOwner===next.ownerDocument,'operation log uses dialog document');
    return {modes:true,standard:true,fullConfirmation:true,operationLog:true};
  }finally{zConfirmAccess=originalConfirm;zOpenAccessLog=originalLog;ai.settingsDialog?.close()}
})()
