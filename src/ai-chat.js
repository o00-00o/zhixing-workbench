// Deliberately render only inert Markdown: no HTML, remote images, embeds or plugin processors.
function zAIText(parent,text){
  let fence=false,block;
  for(const line of text.split('\n').slice(0,1600)){
    if(/^```/.test(line)){fence=!fence;if(fence)block=add(parent,'pre');continue}
    if(fence){block.append(line+'\n');continue}
    const h=/^#{1,6} +/.exec(line),row=add(parent,h?'strong':'div','zai-line');
    for(const bit of line.slice(h?.[0].length||0).split(/(\*\*[^*]{1,512}\*\*|`[^`]{1,512}`)/g)){
      if(bit.startsWith('**')&&bit.endsWith('**')&&bit.length>4)add(row,'b','',bit.slice(2,-2));
      else if(bit.startsWith('`')&&bit.endsWith('`')&&bit.length>2)add(row,'code','',bit.slice(1,-1));
      else row.append(bit);
    }
  }
}
class ZAIChat{
  constructor(ai,container){
    this.ai=ai;this.messages=[];this.id='';this.context={scope:'none'};
    this.root=add(container,'section','zai-chat');this.root.setAttribute('aria-label','小知助手');
    this.render();
  }
  btn(parent,label,key,fn){
    const b=button(parent,label,async()=>{try{await fn()}catch(e){this.status.textContent=e.message||'操作失败，请重试。'}});
    b.dataset.zaiAction=key;b.title=label;b.setAttribute('aria-label',label);return b;
  }
  offer(scene){
    if(this.op)return;
    this.log.querySelector('.zai-topic')?.remove();
    const card=add(this.log,'section','zai-topic');add(card,'p','',scene.text);
    if(this.ai.config.enabled){
      for(const [label,text] of scene.choices)this.btn(card,label,'scene',()=>{
        if(this.op)return;
        if(this.input.value.trim()){this.status.textContent='已保留你的草稿，请先清空输入框再选择话题。';return}
        if(scene.scope==='business'&&!this.ai.config.sceneCounts)return;this.scope.value=scene.scope;this.scope.onchange();this.input.value=text;this.input.focus();card.remove();
      });
      this.btn(card,'先不聊这个','dismiss',()=>card.remove());
    }else this.btn(card,'配置小知','setup',()=>this.ai.openSettings());
    if(!this.messages.length){this.log.prepend(card);this.log.scrollTop=0}else this.log.scrollTop=this.log.scrollHeight;
  }
  open(context={}){
    if(context.scene){this.offer(context.scene);return}
    this.log.querySelector('.zai-topic')?.remove();
    if(context.scope){this.stop();this.context={...context};this.scope.value=context.scope;this.updateScope()}
    if(this.ai.config.enabled&&!Platform.isMobile)this.input.focus({preventScroll:true});
  }
  stop(){this.op?.abort();this.op=null;this.busy(false)}
  busy(value){if(!value)this.root.classList.remove('zai-thinking');this.closeMenu();this.sendButton.parentElement.hidden=this.sendButton.hidden=value;this.scopeButton.disabled=value;this.stopButton.hidden=!value;this.input.disabled=this.scope.disabled=this.path.disabled=value}
  dispose(){this.stop();this.closed=true;this.root.remove();this.messages=[];this.context={}}
  refresh(){this.stop();this.context={scope:'none'};this.messages=[];this.id='';this.render()}
  render(){
    const {root,ai}=this,c=ai.config;root.replaceChildren();root.className='zai-chat zh-theme-'+zThemeKey(ai.owner.options.theme);
    const bar=add(root,'header'),brand=add(bar,'strong','zai-brand-title','小知');
    if(!Platform.isMobile)brand.prepend(zBrand(brand,true));
    this.btn(bar,'历史','history',()=>this.history());
    if(Platform.isMobile&&root.closest('.zai-sheet')){
      this.sizeButton=this.btn(bar,'','resize',()=>this.toggleSize());this.sizeLabel();
    }
    const close=this.btn(bar,'关闭','close',()=>ai.close());
    if(this.sizeButton)close.textContent='×';
    this.log=add(root,'div','zai-log');this.log.dataset.zaiRole='messages';
    const foot=add(root,'footer');this.status=add(foot,'small','zai-status');this.status.dataset.zaiRole='status';this.status.setAttribute('role','status');
    const scopeBox=add(foot,'div','zai-scopebox'),scopeHead=add(scopeBox,'div','zai-scope-head');
    const scope=this.scope=add(scopeHead,'select','zai-scope');scope.dataset.zaiRole='scope';scope.setAttribute('aria-label','资料范围');
    for(const [v,label] of Object.entries({none:'不检索',note:'指定笔记',folder:'文件夹',vault:'整个知识库',project:'指定项目',business:'任务与日程',selection:'选中文字'}))add(scope,'option','',label).value=v;
    const pathBox=add(scopeBox,'div','zai-pathbox'),path=this.path=add(pathBox,'select','zai-path');path.dataset.zaiRole='path';path.setAttribute('aria-label','指定资料');
    scope.onchange=()=>{this.context={scope:scope.value};this.updateScope()};path.onchange=()=>{this.context.path=path.value};
    scope.hidden=true;
    if(root.closest('.is-compact')&&c.enabled&&c.allowVault&&!ai.index.paused){scope.value='vault';this.context={scope:'vault'}}
    this.scopeButton=this.btn(scopeHead,'资料范围','scope-menu',()=>this.showMenu(this.scopeButton,[...scope.options].filter(o=>!root.closest('.is-compact')||o.selected||o.value==='none'||(o.value==='vault'&&c.allowVault&&!ai.index.paused)).map(o=>[o.textContent,'scope-'+o.value,()=>{scope.value=o.value;scope.onchange()},o.selected])));
    this.scopeHint=add(scopeBox,'small','zai-scope-hint');
    if(c.useMemory)add(scopeBox,'small','zai-memory-tag','含记忆');
    const input=this.input=add(foot,'textarea');input.dataset.zaiRole='input';input.rows=2;input.maxLength=6000;input.placeholder='向小知提问，输入 @ 选择笔记';input.setAttribute('aria-label','消息');
    input.oninput=()=>{if(input.value.endsWith('@')){input.value=input.value.slice(0,-1);scope.value='note';scope.onchange();path.focus()}};
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(e.metaKey||e.ctrlKey)){e.preventDefault();this.send()}};
    const buttons=add(foot,'div','zai-tools');
    const permission=this.btn(buttons,'授权','settings',()=>ai.openSettings().showPermissions());
    zActionIcon(permission,'M12 3L20 6V11Q20 18 12 21Q4 18 4 11V6Z M8.5 11.5L11 14L16 9');
    permission.prepend(permission.lastChild);permission.title='管理内容授权';
    const model=this.btn(buttons,c.model||'选择模型','model',()=>ai.openSettings().showModel());model.dataset.zaiRole='model';model.title='选择或设置模型 · '+c.model;model.setAttribute('aria-label',model.title);
    const sendWrap=add(buttons,'div','zai-send-menu');this.sendButton=this.btn(sendWrap,'发送','send',()=>this.send());
    this.modeButton=this.btn(sendWrap,'▾','send-mode',()=>this.showMenu(this.modeButton,[['直接发送','mode-direct',()=>this.setMode(false),!this.previewMode],['预览发送','mode-preview',()=>this.setMode(true),this.previewMode]]));
    this.modeButton.setAttribute('aria-label','发送模式');this.modeButton.title='发送模式';
    root.onclick=e=>{if(!this.menu?.contains(e.target)&&!this.anchor?.contains(e.target))this.closeMenu()};
    root.onkeydown=e=>{if(e.key==='Escape'&&this.menu){e.preventDefault();this.anchor.focus();this.closeMenu()}};
    this.stopButton=this.btn(buttons,'停止生成','stop',()=>{this.stop();this.status.textContent='已停止';this.draw()});this.stopButton.hidden=true;
    this.busy(false);this.updateScope();this.draw();foot.hidden=!c.enabled;
  }
  sizeLabel(){
    const half=this.root.closest('.zai-sheet').classList.contains('is-compact'),b=this.sizeButton;
    b.title=half?'展开全屏':'收回半屏';b.setAttribute('aria-label',b.title);b.replaceChildren();
    zActionIcon(b,half?'M4 10V4H10M14 4H20V10M20 14V20H14M10 20H4V14':'M10 4V10H4M20 10H14V4M14 20V14H20M4 14H10V20');
  }
  updateScope(){
    const {ai,scope,path,context}=this,c=ai.config,v=scope.value;this.status.textContent='';path.replaceChildren();path.hidden=!['note','folder','project'].includes(v);
    this.root.dataset.scope=v;
    this.scopeButton.textContent=(scope.selectedOptions[0]?.textContent||'资料范围')+'  ▾';this.syncMode();
    this.scopeHint.textContent=({none:'不读取笔记或业务资料',note:'只使用你指定的单篇笔记',selection:'只使用从编辑器选取的文字',folder:c.allowVault?'仅在本机检索此文件夹':'需要开启笔记授权',vault:c.allowVault?'授权范围内的笔记段落':'需要开启笔记授权',project:'按业务和笔记授权读取此项目',business:c.allowBusiness?'按本机业务授权筛选相关信息':'需要开启业务资料授权'})[v]||'';
    this.scopeButton.title=this.scopeHint.textContent;this.scopeButton.setAttribute('aria-label',this.scopeButton.textContent+'，'+this.scopeHint.textContent);
    if(v==='selection'&&!context.selection)this.status.textContent='请在笔记中选中文字，再从编辑器菜单打开小知。';
    if(!c.enabled||path.hidden)return;
    const vault=ai.owner.app.vault;
    let paths=[];
    if(v==='project')paths=ai.owner.options.projects.filter(p=>ai.index.allowed(p));
    if(v==='folder'&&c.allowVault)paths=[...new Set(vault.getMarkdownFiles().filter(f=>ai.index.allowed(f.path)).flatMap(f=>{const a=f.path.split('/');a.pop();return a.map((_,i)=>a.slice(0,i+1).join('/'))}))];
    if(v==='note')paths=vault.getMarkdownFiles().map(f=>f.path).filter(p=>ai.index.allowed(p));
    add(path,'option','','请选择…').value='';for(const p of paths.sort())add(path,'option','',p).value=p;
    if(context.path&&paths.includes(context.path))path.value=context.path;
    if(!paths.length)this.status.textContent=v==='folder'&&!c.allowVault?'请先授权笔记检索。':'暂无可选资料。';
  }
  closeMenu(){this.menu?.remove();this.anchor?.setAttribute('aria-expanded','false');this.menu=this.anchor=null}
  showMenu(anchor,items){
    const same=this.anchor===anchor;this.closeMenu();if(same)return;
    this.anchor=anchor;anchor.setAttribute('aria-expanded','true');
    const menu=this.menu=add(this.root,'div','zai-picker');
    for(const [label,key,fn,active] of items){const b=this.btn(menu,label,key,()=>{this.closeMenu();anchor.focus();fn()});b.setAttribute('aria-pressed',String(active))}
    const r=this.root.getBoundingClientRect(),a=anchor.getBoundingClientRect();
    menu.style.bottom=Math.max(6,Math.min(r.height-106,r.bottom-a.top+4))+'px';
    menu.style.maxHeight=Math.max(90,a.top-r.top-12)+'px';menu.style[anchor===this.modeButton?'right':'left']='10px';
    menu.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  }
  syncMode(){
    const label=this.previewMode?'预览发送':'发送';this.sendButton.textContent=this.sendButton.title=label;this.sendButton.setAttribute('aria-label',label);
  }
  setMode(preview){
    this.previewMode=preview;this.syncMode();this.status.textContent='';
  }
  switchTo(row){this.stop();this.id=row?.id||'';this.messages=row?.messages||[];this.input.value='';this.context={scope:'none'};this.scope.value='none';this.updateScope();this.draw()}
  history(){
    this.stop();const rows=this.ai.config.history?this.ai.store.list():[];this.log.replaceChildren();this.log.dataset.zaiRole='history';
    this.btn(this.log,'新对话','new',()=>this.switchTo());this.btn(this.log,'返回对话','back',()=>this.draw());if(!rows.length)add(this.log,'p','',this.ai.config.history?'暂无本机历史。':'未开启本机历史记录。');
    for(const row of rows){const bar=add(this.log,'div','zai-tools');this.btn(bar,row.title,'resume',()=>this.switchTo(row));this.btn(bar,'删除','delete',async()=>{
      if(!await this.ai.review('删除本机对话','不会删除已保存的笔记。',row.title,'确认删除'))return;
      this.ai.store.remove(row.id);if(this.id===row.id)this.switchTo();this.history();
    })}
  }
  draw(){
    const {log,ai}=this;log.replaceChildren();log.dataset.zaiRole='messages';
    if(!this.messages.length){
      const box=add(log,'div','zai-start');add(box,'h3','','今天想从哪里开始？');
      if(!ai.config.enabled){
        add(box,'p','','小知默认关闭。连接自己的模型，选择允许使用的资料，可用发送按钮旁的箭头切换预览。');
        this.btn(box,'配置模型与授权','setup',()=>ai.openSettings());return;
      }
      add(box,'p','','直接提问，或从下面选一个话题。');
      const quick=add(box,'div','zai-quick-ask');
      add(quick,'strong','', '想查点什么？');add(quick,'span','', '发送时在本机查找相关笔记，只附上匹配片段。');
      const choices=add(box,'div','zai-prompts');
      const more=add(box,'details','zai-more-prompts');add(more,'summary','','更多问题');
      const extra=add(more,'div','zai-prompts');
      const prompt=(label,text,v)=>this.btn(choices.childElementCount<2?choices:extra,label,'prompt',()=>{
        if(this.op)return;if(this.input.value.trim()){this.status.textContent='已保留草稿，清空后可选择快捷问题。';return}if(v&&this.scope.value!==v){this.scope.value=v;this.scope.onchange()}
        this.input.value=text;this.input.focus();
      });
      for(const a of [['今日安排','请按今天的日程和未完成任务，给出今日安排与优先级。','business'],['计划明天','结合还没完成的任务、项目和明天日程，安排明天的工作。','business'],['生成日报','根据今天完成的事项生成日报，区分已完成与计划。','business'],['本周周报','按项目汇总本周周报与下周计划。','business'],['项目复盘','整理这个项目的进展、风险和下一步行动。','project'],['查找笔记','查找相关笔记并列出依据：','vault']])prompt(...a);
      if(ai.config.useMemory)ai.commands().then(items=>{if(choices.isConnected)for(const text of items)prompt(text,text)}).catch(()=>{if(box.isConnected)this.status.textContent='常用指令读取失败'});
    }
    for(const [i,m] of this.messages.entries()){
      const row=add(log,'article','zai-'+m.role);add(row,'small','',m.role==='user'?'我':'小知');
      if(m.role==='user')add(row,'div','zai-line',m.content);else{
        zAIText(row,m.content);
        if(m.sources?.length){
          const refs=add(row,'details','zai-refs');add(refs,'summary','','参考资料 · '+m.sources.length);
          for(const [k,source] of m.sources.entries())this.btn(refs,`[${k+1}] ${source.path} · ${source.line+1}`,'source',()=>ai.openSource(source));
        }
        ai.actions.render(row,m.content);
        const ops=add(row,'div','zai-tools');this.btn(ops,'复制','copy',async()=>{await navigator.clipboard.writeText(m.content);this.status.textContent='已复制'});
        const more=add(ops,'details','zai-more-actions');add(more,'summary','','更多');
        this.btn(more,'记住','remember',()=>ai.remember(m.content));
        this.btn(more,'存笔记','save',()=>ai.saveNote(m.content));
        if(i===this.messages.length-1&&this.messages[i-1]?.role==='user')this.btn(more,'重新生成','retry',()=>this.send(true));
      }
      if(m.role==='user')this.btn(row,'记住','remember',()=>ai.remember(m.content));
    }
    const last=log.lastElementChild;
    if(last)log.scrollTop=Math.min(log.scrollHeight-log.clientHeight,last.getBoundingClientRect().top-log.getBoundingClientRect().top+log.scrollTop-8);
  }
  async send(retry=false){
    if(this.op||this.closed)return;
    const text=(retry?this.messages.at(-2)?.content:this.input.value)?.trim();if(!text){this.status.textContent='请输入问题。';return}
    const past=retry?this.messages.slice(0,-2):this.messages.slice(),op=this.op=new AbortController(),{signal}=op;
    this.busy(true);this.status.textContent='正在本机准备…';
    try{
      const draft=await this.ai.prepare(text,{...this.context},past,signal);
      if(signal.aborted)return;
      if(this.previewMode){if(!await this.ai.confirm(draft)||signal.aborted){if(!signal.aborted)this.status.textContent='已取消，未发送';return}}
      else if(!await this.ai.approveDirect(draft,signal))return;
      this.root.classList.add('zai-thinking');this.status.textContent='正在生成…';this.log.replaceChildren();add(this.log,'article','zai-user',text);
      const live=add(this.log,'article','zai-assistant');
      const result=await this.ai.send(draft,{signal,onDelta:delta=>{if(!signal.aborted){const follow=this.log.scrollHeight-this.log.clientHeight-this.log.scrollTop<32;live.append(delta);if(follow)this.log.scrollTop=this.log.scrollHeight}}});
      if(signal.aborted)return;
      this.messages=[...past,{role:'user',content:text},{role:'assistant',...result}].slice(-40);this.input.value='';this.status.textContent='';this.draw();
      if(this.ai.config.history)this.id=this.ai.store.save(this.id,this.messages);
    }catch(e){if(!signal.aborted){this.status.textContent=e.message||'请求失败，请检查配置。';this.draw()}}
    finally{if(this.op===op){this.op=null;this.busy(false)}}
  }
}
