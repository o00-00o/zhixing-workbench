(async()=>{
  const ok=(v,m)=>{if(!v)throw Error(m)},wait=()=>new Promise(resolve=>setTimeout(resolve,620));
  const root=add(document.body,'div','zxob zh-theme-forest'),hero=add(root,'header','zh-hero');
  let chats=0,item={id:'one',text:'<话题>',kind:'local'};
  const hit=button(hero,'',()=>chats++,'zh-scene-hit'),actions=[];
  const unbind=zBindSceneFeedback({hit},()=>item,(current,action)=>actions.push(current.id+':'+action));
  const dialog=()=>hero.querySelector('dialog[open]');
  const pointer=(type,x=10)=>hit.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerType:'touch',pointerId:4,clientX:x}));
  const context=()=>hit.dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true}));
  const choose=action=>{
    ok(dialog()?.textContent.includes(item.text),'missing topic');
    dialog().querySelector(`[data-action=${action}]`).click();
    ok(!hero.querySelector('dialog'),'dialog left behind');
  };
  const tap=()=>{pointer('pointerdown');pointer('pointerup');hit.click()};
  try{
    tap();ok(chats===1,'short tap lost');
    ok(!context(),'native context menu leaked');choose('later');hit.click();ok(chats===1,'ghost chat');
    tap();ok(chats===2,'new tap suppressed');
    hit.dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}));
    choose('today');
    pointer('pointerdown');pointer('pointermove',42);pointer('pointerup',42);hit.click();
    await wait();ok(!dialog()&&chats===2,'drag activated feedback or chat');
    pointer('pointerdown');await wait();pointer('pointerup');hit.click();choose('less');
    ok(chats===2&&actions.join(',')==='one:later,one:today,one:less','wrong actions or chat');
    context();choose('cancel');context();item={...item,id:'two'};choose('later');
    ok(actions.length===3,'stale or cancelled choice applied');
    item=null;ok(context()&&!dialog(),'empty scene intercepted');
    item={id:'three',text:'新话题',kind:'local'};context();unbind();unbind();
    ok(context()&&!dialog(),'unbind leaked dialog or listeners');hit.click();ok(chats===3,'unbind broke chat');
    return {actions,chats,drag:true,stale:true,cleanup:true};
  }finally{unbind();root.remove()}
})()
