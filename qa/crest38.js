(async()=>{
  const {ai}=plugin;
  await ai.configure({...ai.config,enabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'示例模型',accessMode:'standard'});
  if(!Platform.isMobile)return {desktop:true};
  await ai.openChat();
  const sheet=ai.sheet,chat=ai.sheetChat.root;
  if(!sheet?.matches('dialog.zai-mobile.is-compact[open]:not(.peek-inside)'))throw Error('missing compact sheet');
  const edge=getComputedStyle(sheet);
  if(edge.outlineStyle!=='none'||parseFloat(edge.borderTopWidth)||edge.boxShadow!=='none')throw Error('visible sheet edge under crest');
  const colors={};
  for(const mode of ['light','dark']){
    document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-'+mode);
    for(const theme of Object.keys(zThemes)){
      sheet.classList.remove(...zThemeClasses);sheet.classList.add('zh-theme-'+theme);
      const crest=getComputedStyle(sheet,'::after'),bg=getComputedStyle(chat).backgroundColor;
      if(!crest.maskImage.includes('svg')||crest.backgroundColor!==bg||getComputedStyle(sheet).backgroundColor!==bg||bg==='rgba(0, 0, 0, 0)')throw Error([mode,theme,bg,crest.backgroundColor,getComputedStyle(sheet).backgroundColor].join(' '));
      colors[mode]=bg;
    }
  }
  if(colors.light===colors.dark)throw Error('no dark palette');
  sheet.classList.remove(...zThemeClasses);sheet.classList.add('zh-theme-forest');
  await Promise.all(sheet.getAnimations().map(a=>a.finished));
  return {colors,themes:Object.keys(zThemes).length};
})()
