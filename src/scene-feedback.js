// A separate pointer gesture must never fall through to the scene's chat click.
function zBindSceneFeedback(scene,getItem,react){
  const hit=scene.hit,doc=hit.ownerDocument,win=doc.defaultView;
  const life=new win.AbortController(),options={signal:life.signal,capture:true};
  let panel=null,press=null,blockedUntil=0;
  const block=()=>{blockedUntil=win.performance.now()+750};
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation()};
  function clearPress(){
    if(!press)return;
    win.clearTimeout(press.timer);press.events.abort();press=null;
  }
  function close(){
    if(!panel)return;
    const dialog=panel;panel=null;block();
    if(dialog.open)dialog.close();
    dialog.remove();
  }
  function open(id){
    clearPress();
    if(panel||!hit.isConnected||hit.hidden||!id)return false;
    const item=getItem();if(item?.id!==id)return false;
    block();
    const dialog=panel=add(hit.parentElement,'dialog','zh-scene-feedback');
    dialog.setAttribute('aria-label','话题反馈');
    add(dialog,'div','zh-feedback-topic',item.text);
    for(const [action,label] of [['later','稍后30分钟'],['today','今天不再提醒'],['less','减少这类内容'],['cancel','取消']]){
      const choice=button(dialog,label,e=>{
        stop(e);if(panel!==dialog||!dialog.open)return;
        close();
        if(action==='cancel'||!hit.isConnected||hit.hidden)return;
        const current=getItem();if(current?.id===id)react(current,action);
      },'zh-feedback-choice');
      choice.dataset.action=action;
      if(action==='cancel')choice.autofocus=true;
    }
    dialog.oncancel=e=>{stop(e);close()};
    dialog.onclose=()=>{if(panel===dialog)close()};
    dialog.onclick=e=>{
      e.stopPropagation();if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
    };
    dialog.showModal();return true;
  }
  hit.addEventListener('pointerdown',e=>{
    if(panel||e.button!==0||!e.isPrimary)return;
    clearPress();blockedUntil=0;
    const id=getItem()?.id;if(!id)return;
    const events=new win.AbortController(),opts={capture:true,signal:events.signal};
    const cancel=()=>{clearPress();block()};
    const same=p=>p.pointerId===e.pointerId;
    const moved=p=>Math.hypot(p.clientX-e.clientX,p.clientY-e.clientY)>10;
    press={id,events,timer:win.setTimeout(()=>{block();open(id)},550)};
    win.addEventListener('pointermove',p=>{if(same(p)&&moved(p))cancel()},opts);
    win.addEventListener('pointerup',p=>{if(same(p))moved(p)?cancel():clearPress()},opts);
    for(const type of ['pointercancel','pointerdown','scroll','blur'])win.addEventListener(type,cancel,opts);
    hit.addEventListener('pointerleave',p=>{if(same(p))cancel()},opts);
  },options);
  hit.addEventListener('contextmenu',e=>{
    if(panel||e.pointerType==='touch'&&win.performance.now()<blockedUntil){stop(e);return}
    const id=press?.id||getItem()?.id;
    if(id){stop(e);open(id)}
  },options);
  hit.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' ')blockedUntil=0;
    if(e.shiftKey&&e.key==='F10'&&open(getItem()?.id))stop(e);
  },options);
  hit.addEventListener('click',e=>{
    if(panel||win.performance.now()<blockedUntil)stop(e);
  },options);
  return ()=>{life.abort();clearPress();close()};
}
