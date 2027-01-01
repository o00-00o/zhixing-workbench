(async()=>{
  const {ai}=plugin;
  await ai.configure({enabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture',accessMode:'standard'});
  const sizes={};
  const check=(chat,key)=>{
    if(!chat.menu)chat.scopeButton.click();
    const {root,menu,log}=chat,rect=el=>el.getBoundingClientRect();
    const header=rect(root.querySelector('header')),area=rect(log),popup=rect(menu),footer=rect(root.querySelector('footer'));
    sizes[key]=[area.height,popup.height,popup.top-header.bottom,footer.top-popup.bottom].map(Math.round);
    if(popup.top<Math.max(header.bottom,area.top)-.5||popup.bottom>Math.min(footer.top,area.bottom)+.5||popup.height<40)throw Error(key+' '+JSON.stringify(sizes));
    menu.scrollTop=menu.scrollHeight;
    if(rect(menu.lastElementChild).bottom>popup.bottom+1||menu.scrollTop<1)throw Error('cannot reach last item: '+key);
    menu.scrollTop=0;
  };
  if(Platform.isMobile){
    await ai.openChat();const chat=ai.sheetChat;
    await Promise.all(ai.sheet.getAnimations().map(a=>a.finished));check(chat,'half');
    chat.expand();await Promise.all(ai.sheet.getAnimations().map(a=>a.finished));check(chat,'full');
  }else{
    const host=add(document.body,'div','zxob');host.style.cssText='position:fixed;inset:0 auto auto 0;width:320px;height:680px';
    const chat=ai.attach(host);check(chat,'sidebar');host.style.height='360px';check(chat,'resized');
    host.style.width='740px';host.style.height='450px';check(chat,'wide');
  }
  return sizes;
})()
