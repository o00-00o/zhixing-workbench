// Only mounted sheets are retained here. A closed draft belongs to its chat message.
const zActiveSheets=new Set();
function zDestroySheets(root){
  for(const sheet of zActiveSheets)if(sheet.owner===root||root.contains(sheet.trigger))sheet.destroy();
}

function zActionCard(container,{title,status='待确认',summary,buttonText='查看并确认',onOpen}){
  container.replaceChildren();
  const open=button(container,'',onOpen,'zai-preview zai-action-card');
  open.setAttribute('aria-haspopup','dialog');
  const head=add(open,'span','zai-card-head');zBrand(head,true);
  add(head,'strong','',title);
  if(status)add(head,'span','zai-card-state',status);
  const lines=(Array.isArray(summary)?summary:[summary]).filter(Boolean);
  if(lines.length){
    const body=add(open,'span','zai-card-summary');
    for(const line of lines)add(body,'span','',line);
  }
  const more=add(open,'span','zai-card-more',buttonText);zActionIcon(more,'M9 5l7 7-7 7');
  return open;
}

// Each preview is a sibling in the native top layer, including when chat is itself a dialog.
function zSheet(trigger,title,onClose){
  const doc=trigger.ownerDocument,win=doc.defaultView,viewport=win.visualViewport;
  const layer=doc.createElement('dialog');layer.className='zai-sheet-layer';
  layer.setAttribute('aria-label',title);layer.setAttribute('aria-modal','true');
  const panel=add(layer,'div','zai-sheet-panel zai-confirm'),head=add(panel,'div','zai-sheet-head');
  zBrand(head,true);add(head,'strong','',title);
  const dismiss=button(head,'',close,'zai-sheet-close');dismiss.setAttribute('aria-label','关闭');
  zActionIcon(dismiss,'M6 6l12 12M18 6L6 18');
  const card=add(panel,'div','zai-action zai-sheet-card');
  let active=null,locked=false,disposed=false,scroll=0;
  const api={card,show,close,busy,destroy};
  function busy(value){
    locked=!!value;dismiss.disabled=locked;card.inert=locked;
    panel.setAttribute('aria-busy',String(locked));
  }
  function detach(notify){
    if(!active)return;
    const current=active;active=null;zActiveSheets.delete(current);
    current.stop();zDestroySheets(layer);
    scroll=card.scrollTop;
    if(layer.open)layer.close();
    layer.remove();
    if(trigger.isConnected)trigger.focus({preventScroll:true});
    if(notify)onClose?.();
  }
  function close(){if(!locked)detach(true)}
  function destroy(){disposed=true;detach(false);card.replaceChildren()}
  function show(next=trigger){
    if(disposed||active||!next.isConnected||next.ownerDocument!==doc)return;
    trigger=next;
    const parent=trigger.closest('dialog'),owner=trigger.closest('.zai-chat')||parent||trigger;
    if(parent&&!parent.open)return;
    const source=trigger.closest('[class*="zh-theme-"]');
    layer.classList.remove(...zThemeClasses);
    layer.classList.add(zThemeClasses.find(c=>source?.classList.contains(c))||'zh-theme-forest');
    doc.body.append(layer);
    try{layer.showModal()}catch(error){layer.remove();throw error}
    const cleanup=[],watch=(el,type,fn)=>{
      if(!el)return;
      el.addEventListener(type,fn);cleanup.push(()=>el.removeEventListener(type,fn));
    };
    active={owner,trigger,destroy,stop(){for(const off of cleanup)off()}};
    zActiveSheets.add(active);
    watch(parent,'close',()=>{if(!parent.open)destroy()});
    watch(layer,'close',()=>{if(!layer.open)detach(true)});
    const observer=new win.MutationObserver(()=>{
      if(!owner.isConnected||!layer.isConnected||parent&&!parent.open)destroy();
      else if(!trigger.isConnected)close();
    });
    // Observe removal along the ancestor chain, not unrelated edits across the vault.
    for(let node=trigger.parentElement;node;node=node.parentElement)observer.observe(node,{childList:true});
    cleanup.push(()=>observer.disconnect());
    cleanup.push(zSheetViewport(layer,card,watch));
    dismiss.focus({preventScroll:true});card.scrollTop=scroll;
    return api;
  }
  layer.oncancel=e=>{e.preventDefault();close()};
  layer.onkeydown=e=>{
    if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();close()}
  };
  layer.onclick=e=>{if(e.target===layer)close()};
  show();return api;
}

function zSheetViewport(layer,card,watch){
  const doc=layer.ownerDocument,win=doc.defaultView,vv=win.visualViewport,vk=win.navigator.virtualKeyboard;
  let frame=0,keyboard=0,width=win.innerWidth,base=win.innerHeight;
  function fit(){
    const height=vv?.height||win.innerHeight;
    if(Math.abs(width-win.innerWidth)>60){width=win.innerWidth;base=win.innerHeight}
    else base=Math.max(base,win.innerHeight);
    const inset=Platform.isMobile?parseFloat(win.getComputedStyle(layer).getPropertyValue('--keyboard-height'))||0:0;
    const covered=Math.max(inset,keyboard,vk?.boundingRect?.height||0);
    const room=covered>0&&covered<base?Math.min(height,base-covered):height;
    layer.classList.toggle('is-small',Platform.isMobile||win.innerWidth<=640);
    layer.classList.toggle('is-short',room<480);
    layer.style.height=room+'px';layer.style.top=(vv?.offsetTop||0)+'px';
    win.cancelAnimationFrame(frame);frame=win.requestAnimationFrame(()=>{
      const field=doc.activeElement;
      if(!card.contains(field)||field.closest('.zai-buttons'))return;
      const bounds=card.getBoundingClientRect(),rect=field.getBoundingClientRect();
      const bottom=bounds.bottom-(card.querySelector('.zai-buttons')?.offsetHeight||0)-8;
      if(rect.top<bounds.top||rect.height>bottom-bounds.top)card.scrollTop+=rect.top-bounds.top-8;
      else if(rect.bottom>bottom)card.scrollTop+=rect.bottom-bottom;
    });
  }
  watch(win,'resize',fit);watch(vv,'resize',fit);watch(vv,'scroll',fit);watch(vk,'geometrychange',fit);watch(card,'focusin',fit);
  const native=Platform.isMobile&&win.Capacitor?.Plugins?.Keyboard,handles=[];
  if(Platform.isMobile){
    const show=e=>{keyboard=Number(e.keyboardHeight??e.detail?.keyboardHeight)||0;fit()};
    const hide=()=>{keyboard=0;fit()};
    for(const [name,fn] of Object.entries({keyboardWillShow:show,keyboardDidShow:show,keyboardWillHide:hide,keyboardDidHide:hide})){
      watch(win,name,fn);
      if(native?.addListener)try{handles.push(Promise.resolve(native.addListener(name,fn)).catch(()=>null))}catch{/* Window events remain available. */}
    }
  }
  fit();
  return ()=>{win.cancelAnimationFrame(frame);for(const h of handles)h.then(listener=>listener?.remove?.()).catch(()=>{})};
}
