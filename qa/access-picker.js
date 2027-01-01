(async()=>{
  const {ai}=plugin,ok=(value,label)=>{if(!value)throw Error(label)};
  const original=ai.config,review=ai.review;
  const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0 auto 0 0;width:320px;background:white;z-index:9999';
  const frame=add(document.body,'iframe');
  let chat,other;
  try{
    await ai.configure({...original,enabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture',accessMode:'custom'});
    chat=ai.attach(host);other=ai.attach(frame.contentDocument.body);
    const choose=(mode,view=chat)=>{
      view.accessButton.click();
      const d=view.root.ownerDocument.querySelector('dialog.zai-access-picker[open]');ok(d,'picker in owner document');
      d.querySelector(`[data-mode="${mode}"]`).click();
      ok(!d.querySelector('select')&&!/有效期|高级设置|操作记录/.test(d.textContent),'only modes and actions');
      return d.querySelector('.mod-cta');
    };
    const apply=async mode=>{const b=choose(mode);ok(!b.disabled,'disabled '+mode);await b.onclick();ok(ai.app.loadLocalStorage(zAIConfigKey).accessMode===mode,'saved '+mode)};
    ai.review=async()=>true;
    ok(chat.accessButton.querySelector('svg')&&chat.accessButton.getAttribute('aria-label').includes('自定义'),'custom');
    choose('full');chat.closeAccess();ok(ai.config.accessMode==='custom','selection alone cannot expand access');
    chat.input.value='保留草稿';other.chooseRef('vault','',false,true);other.input.value='仅本地';
    await apply('standard');ok(chat.accessButton.dataset.mode==='standard'&&other.context.localLookup&&other.input.value==='仅本地','standard and local draft');
    let cancel;
    ai.review=()=>new Promise(resolve=>cancel=resolve);
    const confirm=choose('full'),pending=confirm.onclick();
    ok(chat.sendButton.disabled&&chat.accessButton.disabled&&chat.newButton.disabled,'locked');
    other.accessButton.click();ok(!other.closeAccess,'parallel switch');
    cancel(false);await pending;ok(!chat.switching&&chat.accessButton.dataset.mode==='standard','cancel');
    ai.review=async()=>true;
    await apply('full');ok(chat.accessButton.dataset.mode==='full'&&other.accessButton.dataset.mode==='full','across windows');
    const tools=chat.accessButton.parentElement;ok(tools.clientWidth>0&&tools.scrollWidth<=tools.clientWidth+1,'320px toolbar');
    await apply('read');ok(chat.accessButton.dataset.mode==='read'&&other.accessButton.dataset.mode==='read','read');
    await apply('full');ok(ai.config.accessMode==='full'&&chat.input.value==='保留草稿','persistent and draft');
    chat.input.value='';await chat.newChat();ok(chat.accessButton.dataset.mode==='full','new chat');
    choose('read',other);ai.detach(other);ok(!frame.contentDocument.querySelector('.zai-access-picker'),'dispose');
    return {modes:true,persistent:true,lock:true,draft:true,narrow:true,multiWindow:true};
  }finally{
    ai.review=review;ai.detach(chat);ai.detach(other);frame.remove();host.remove();await ai.configure(original);
  }
})()
