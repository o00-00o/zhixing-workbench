(async()=>{
  const {ai}=plugin,ok=(value,label)=>{if(!value)throw Error(label)};
  const original=ai.config,review=ai.review;
  const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0 auto 0 0;width:320px;background:white;z-index:9999';
  const frame=add(document.body,'iframe');
  let chat,other;
  try{
    await ai.configure({...original,enabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture',accessMode:'custom'});
    chat=ai.attach(host);other=ai.attach(frame.contentDocument.body);
    const choose=(mode,term,view=chat)=>{
      view.accessButton.click();
      const d=view.root.ownerDocument.querySelector('dialog.zai-access-picker[open]');ok(d,'picker in owner document');
      d.querySelector(`[data-mode="${mode}"]`).click();
      const select=d.querySelector('select');ok(select.parentElement.hidden===(mode!=='full'),'duration visibility');
      if(term){select.value=term;select.onchange()}
      return d.querySelector('.mod-cta');
    };
    const apply=async(mode,term)=>{const b=choose(mode,term);ok(!b.disabled,'disabled '+mode);await b.onclick()};
    ai.review=async()=>true;
    ok(chat.accessButton.querySelector('svg')&&chat.accessButton.getAttribute('aria-label').includes('自定义'),'custom');
    const blocked=choose('full','chat');ok(blocked.disabled,'custom cannot silently expand access');chat.closeAccess();
    chat.input.value='保留草稿';other.chooseRef('vault','',false,true);other.input.value='仅本地';
    await apply('standard');ok(chat.accessButton.dataset.mode==='standard'&&other.context.localLookup&&other.input.value==='仅本地','standard and local draft');
    let cancel;
    ai.review=()=>new Promise(resolve=>cancel=resolve);
    const confirm=choose('full','chat'),pending=confirm.onclick();
    ok(chat.sendButton.disabled&&chat.accessButton.disabled&&chat.newButton.disabled,'locked');
    other.accessButton.click();ok(!other.closeAccess,'parallel switch');
    cancel(false);await pending;ok(!chat.switching&&chat.accessButton.dataset.mode==='standard','cancel');
    ai.review=async()=>true;
    await apply('full','chat');ok(chat.accessButton.dataset.term==='chat'&&other.accessButton.dataset.mode==='standard','per chat');
    const tools=chat.accessButton.parentElement;ok(tools.clientWidth>0&&tools.scrollWidth<=tools.clientWidth+1,'320px toolbar');
    await apply('full','day');ok(other.accessButton.dataset.term==='day','day across windows');
    await apply('read');ok(chat.accessButton.dataset.mode==='read'&&chat.accessButton.dataset.term==='always','read');
    await apply('full','always');ok(ai.config.accessMode==='full'&&chat.input.value==='保留草稿','persistent and draft');
    await apply('standard');await apply('full','chat');await chat.newChat();ok(chat.accessButton.dataset.mode==='standard','new chat');
    choose('full','chat',other);ai.detach(other);ok(!frame.contentDocument.querySelector('.zai-access-picker'),'dispose');
    return {modes:true,terms:true,lock:true,draft:true,narrow:true,multiWindow:true};
  }finally{
    ai.review=review;ai.detach(chat);ai.detach(other);frame.remove();host.remove();await ai.configure(original);
  }
})()
