(async()=>{
  const {ai}=plugin,original=ai.config,ok=(value,label)=>{if(!value)throw Error(label)};
  const host=add(document.body,'div','zxob zh-theme-forest');
  host.style.cssText='position:fixed;inset:0 auto 0 0;width:320px;z-index:9999';
  let chat;
  try{
    await ai.configure({...original,enabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture',accessMode:'standard',useMemory:false});
    chat=ai.attach(host);
    const {root,accessButton:shield,sendButton:send}=chat,tools=send.parentElement;
    const fits=(el,label)=>ok(el.clientWidth>0&&el.clientWidth<=320&&el.scrollWidth<=el.clientWidth+1,label);
    ok(shield.querySelector('svg path')&&!shield.textContent.trim()&&shield.dataset.mode==='standard','shield icon and mode');
    ok(shield.title.includes('标准')&&shield.getAttribute('aria-label')===shield.title,'accessible permission label');
    ok(!root.querySelector('footer [data-zai-action=attachment]'),'no footer attachment');
    shield.click();ok(document.querySelector('dialog.zai-access-picker[open]'),'shield opens permissions');chat.closeAccess();
    const prompt=root.querySelector('.zai-start [data-zai-action=prompt]');
    ok(prompt?.offsetWidth,'visible quick question');prompt.click();
    const draft=chat.input.value;ok(draft.trim(),'quick question fills draft');
    const probe=add(host,'span'),colors={};probe.style.backgroundColor='var(--zx-control)';
    send.style.setProperty('transition','none','important');
    for(const theme of Object.keys(zThemes)){
      host.className='zxob zh-theme-'+theme;
      root.classList.remove(...zThemeClasses);root.classList.add('zh-theme-'+theme);
      const expected=getComputedStyle(probe).backgroundColor,style=getComputedStyle(send);
      ok(expected!=='rgba(0, 0, 0, 0)'&&style.backgroundColor===expected&&style.backgroundImage==='none',theme+' send: '+style.background+' expected '+expected);
      colors[theme]=expected;fits(tools,theme+' toolbar at 320px');
    }
    ok(new Set([colors.forest,colors.autumn,colors.moon]).size===3,'send color changes with theme');
    const action=id=>chat.menu.querySelector(`button[data-zai-action="${id}"]`);
    chat.showScopes();fits(chat.menu,'320px menu');
    for(const id of ['attachment','ref-page','ref-current','ref-project','ref-folder','ref-note','ref-vault','ref-business'])ok(action(id)?.offsetWidth,'first level '+id);
    ok(!action('references'),'no nested references button');
    action('attachment').click();
    ok(!chat.menu&&document.querySelector('dialog.zfp[open] input[type=file]'),'attachment opens file panel');ai.cancelDialog();
    chat.scopeButton.click();action('ref-vault').click();
    ok(!chat.menu&&chat.context.scope==='vault'&&chat.scope.value==='vault'&&!chat.scopeBox.hidden,'vault selected');
    chat.scopeButton.click();action('lookup').click();
    ok(chat.context.localLookup&&chat.context.scope==='vault'&&send.textContent==='查找','local lookup keeps vault');
    chat.localRef.click();chat.removeRef.click();
    ok(!chat.context.localLookup&&chat.context.scope==='agent'&&chat.input.value===draft,'exit lookup and clear reference without losing draft');
    return {shield:true,quickQuestion:true,attachment:true,vault:true,lookup:true,narrow:true,colors};
  }finally{
    if(chat){chat.closeAccess?.();ai.cancelDialog?.();ai.detach(chat)}
    host.remove();await ai.configure(original);
  }
})()
