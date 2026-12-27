// Deliberately render only inert Markdown: no HTML, remote images, embeds or plugin processors.
function zMarkdownWriter(parent){
  let block=null,partial='',preview=null,count=0;
  function line(text,complete){
    if(/^```/.test(text)){
      if(complete)block=block?null:add(parent,'pre');
      return;
    }
    if(block){
      const node=parent.ownerDocument.createTextNode(text+(complete?'\n':''));
      block.append(node);return node;
    }
    const h=/^(#{1,6}) +/.exec(text),quote=/^> ?/.exec(text),bullet=/^\s*[-+*] +/.exec(text);
    const row=add(parent,h?'strong':'div','zai-line');
    if(h){row.classList.add('zai-md-heading');row.setAttribute('role','heading');row.setAttribute('aria-level',String(h[1].length))}
    if(quote)row.classList.add('zai-md-quote');
    if(bullet)row.classList.add('zai-md-bullet');
    for(const bit of text.slice((h||quote||bullet)?.[0].length||0).split(/(\*\*[^*]{1,512}\*\*|`[^`]{1,512}`)/g)){
      if(bit.startsWith('**')&&bit.endsWith('**')&&bit.length>4)add(row,'b','',bit.slice(2,-2));
      else if(bit.startsWith('`')&&bit.endsWith('`')&&bit.length>2)add(row,'code','',bit.slice(1,-1));
      else row.append(bit);
    }
    return row;
  }
  // Only the unterminated line can change when another chunk arrives.
  return delta=>{
    if(count>=1600)return;
    preview?.remove();preview=null;
    const lines=(partial+delta).split('\n',1601-count);partial=lines.pop();
    for(const text of lines){line(text.replace(/\r$/,''),true);count++}
    if(count<1600&&partial)preview=line(partial.replace(/\r$/,''),false);
  };
}
function zAIText(parent,text){zMarkdownWriter(parent)(text)}
function zStreamText(parent,log,signal){
  const win=parent.ownerDocument.defaultView,write=zMarkdownWriter(parent);
  let frame=0,buffer='',closed=false;
  const flush=()=>{
    frame=0;
    if(closed||signal.aborted||!parent.isConnected)return;
    const follow=log.scrollHeight-log.clientHeight-log.scrollTop<32;
    write(buffer);buffer='';
    if(follow)log.scrollTop=log.scrollHeight;
  };
  function stop(){closed=true;if(frame)win.cancelAnimationFrame(frame);buffer=''}
  signal.addEventListener('abort',stop,{once:true});
  return {
    onDelta(part){if(!closed){buffer+=part;if(!frame)frame=win.requestAnimationFrame(flush)}},
    dispose(){signal.removeEventListener('abort',stop);stop()}
  };
}
// Classification is local and ephemeral. A difficult question takes priority over cheerful reply text.
function zChatMood(question='',answer=''){
  if(/难过|伤心|压力|焦虑|烦恼|好累|崩溃|心情不好|失望|生气|害怕|抑郁|失眠|痛苦|生病|失败|糟糕|去世|离世|不开心|撑不住|担心|委屈|烦死|不想活|失恋/.test(question))return 'concerned';
  if(/出错|报错|故障|崩溃|没成功|不太好|无法|没找到|找不到|未找到|抱歉|资料不足|不能确认|未能|失败/.test(answer))return 'concerned';
  if(/没搞定|没完成|失败|有问题|报错|出错|错误|没通过|不顺利/.test(question))return 'concerned';
  if(/太好了|搞定了|做到了|成功了|完成啦|好开心|谢谢你|通过了/.test(question))return 'joy';
  if(/灵感|点子|头脑风暴|创意|想法|新思路|取名|起名|发散/.test(question))return 'idea';
  if(/计划|日程|任务|进度|安排|排期|清单|分析|检查/.test(question))return 'focus';
  return answer?'smile':'listen';
}
// Only inspect already-loaded, permitted metadata. Never search notes or contact a model for suggestions.
function zChatPrompts(ai,scope){
  const c=ai.config,owner=ai.owner,stamp=chinaStamp(Date.now()),day=stamp.slice(0,10),hour=Number(stamp.slice(11,13));
  const next=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  const out=[],push=(label,text,v='none')=>out.push([label,text,v]);
  if(scope==='note'||scope==='selection'||scope==='folder'){
    push('帮我总结重点','请按要点总结所选资料，标明依据。',scope);
    push('有哪些事要做？','从所选资料中提取行动项，不要猜测没有写明的日期。',scope);
  }
  const canSearch=c.allowVault&&!ai.index.paused;
  if(canSearch&&scope==='vault')push('帮我找相关笔记','帮我找相关笔记并标出出处，关键词是：','vault');
  let project=false;
  if(c.allowBusiness||canSearch)project=owner.options.projects.some(k=>ai.index.allowed(k+'/示例.md'));
  if(c.allowBusiness){
    const projects=new Set(owner.options.projects.filter(k=>ai.index.allowed(k+'/示例.md')));
    let late=0,due=0,upcoming=0,done=0,tomorrow=0;
    for(const item of owner.plan.items()){
      if(['deleted','conflict'].includes(item.state)||item.project&&!projects.has(item.project))continue;
      if(item.kind==='todo'){
        if(item.done){if(Number.isFinite(item.completedAt)&&item.completedAt>0&&item.completedAt<8640000000000000-28800000&&chinaStamp(item.completedAt).startsWith(day))done++}
        else if(item.due===day)due++;else if(item.due&&item.due<day)late++;else if(item.due===next)tomorrow++;
      }else if(item.kind==='event'){
        if(item.start?.startsWith(day)&&(item.end||item.start)>stamp)upcoming++;
        if(item.start?.startsWith(next))tomorrow++;
      }
    }
    const work=(label,text)=>push(label,text,'business');
    if(late)work('逾期任务先做哪个？','把逾期未完成的任务按优先级排序，建议我先处理哪一项。');
    if(upcoming)work('今天还有空吗','列出今天剩余的日程，找出可用的连续空档。');
    if(due)work('今天先做什么','帮我安排今天到期的未完成任务，避开已有日程。');
    if(done)work('我今天完成了什么？','整理今天有完成记录的事项，不把计划当成成果。');
    if(tomorrow)work('明天要准备什么？','帮我检查明天的日程和任务，提醒我需要提前准备的事。');
    if((due||late||done||upcoming)&&[0,5,6].includes(new Date(day).getUTCDay()))work('整理本周周报','按项目整理本周进展，区分已完成和计划。');
  }
  if(project)push('项目下一步做什么？','根据选定项目的进展，列出下一步可执行的行动。','project');
  if(canSearch&&scope!=='vault')push('帮我找相关笔记','帮我找相关笔记并标出出处，关键词是：','vault');
  if(hour<11)push('帮我安排上午','先问我今天最重要的事，再帮我规划上午。');
  else if(hour<18)push('我有点卡住了','请先问我卡在哪里，再给我一个十分钟能做完的小步骤。');
  else push('陪我回顾今天','用三个简短问题陪我回顾今天，每次只问一个。');
  push('帮我想几个点子','我想找些灵感，先问我主题和限制条件。');
  push('这个目标怎么开始？','请先问我目标，再帮我拆成三个具体步骤。');
  push('帮我理清思路','用提问帮我理清思路，每次只问一个问题。');
  push('帮我润色这段话','请保留原意，帮我把下面这段话写得简洁自然：');
  push('还有别的办法吗？','我有一个难题，请先了解情况，再提供三个不同角度。');
  return out.slice(0,6);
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
  syncFace(mood=this.mood||'listen'){
    this.mood=mood;
    const svg=this.root.closest('.zai-sheet')?.querySelector('.zai-peek svg')||this.root.querySelector('.zai-brand-title svg');
    if(svg)zBuddyMood(svg,this.ai.owner.options.sceneQuiet?'still':mood);
  }
  async newChat(){
    if(this.op)return;
    const warning=this.input.value.trim()?'当前草稿还没有发送。':this.messages.length&&(!this.ai.config.history||!this.id)?'当前对话没有保存到历史记录。':'';
    if(warning&&!await this.ai.review('新建对话',warning,'继续会清空当前窗口，已保存的历史不会被删除。','继续新建'))return;
    if(!this.closed&&!this.op)this.switchTo();
  }
  clearTopic(){
    this.topic?.card.remove();this.topic=null;
    this.input.placeholder=this.placeholder;
  }
  syncTopic(){
    const t=this.topic;if(!t)return;
    t.card.hidden=this.inHistory()||(!t.selected&&!!this.input.value.trim());
    t.card.classList.toggle('is-quoted',t.selected);
    t.pick.hidden=t.selected;t.badge.hidden=!t.selected;
    t.close.title=t.selected?'取消引用':'收起问候';t.close.setAttribute('aria-label',t.close.title);
    this.input.placeholder=t.selected?'说说你的想法…':this.placeholder;
  }
  offer(scene){
    if(this.op||this.input.value.trim())return;
    this.clearTopic();this.syncFace(scene.mood||'listen');
    if(!this.ai.config.enabled)return;
    const card=add(this.root,'section','zai-topic');this.log.after(card);
    const badge=add(card,'small','zai-quote-label','回复小知');
    const line=add(card,'span','zai-greeting',scene.text);line.title=scene.text;
    const pick=this.btn(card,'接着聊','scene',()=>{
      if(this.op||this.input.value.trim()||this.topic?.card!==card)return;
      if(scene.scope==='business'&&!this.ai.config.sceneCounts)return;
      this.topic.selected=true;this.syncTopic();this.input.focus({preventScroll:true});
    });
    const close=this.btn(card,'收起问候','dismiss',()=>{
      if(this.op)return;
      const reply=this.topic?.selected;this.clearTopic();if(reply)this.input.focus({preventScroll:true});
    });
    close.replaceChildren();zActionIcon(close,'M6 6l12 12M18 6L6 18');
    this.topic={card,pick,close,badge,selected:false,text:scene.text};this.syncTopic();
  }
  open(context={}){
    if(this.inHistory())this.draw();
    if(context.scene){this.offer(context.scene);return}
    this.clearTopic();
    if(context.scope==='selection'&&Platform.isMobile){this.status.textContent='选中文字仅在电脑端可用。';return}
    if(context.scope){this.stop();this.context={...context};this.scope.value=context.scope;this.updateScope()}
    if(!context.scope)this.refreshPrompts();
    if(this.ai.config.enabled&&!Platform.isMobile)this.input.focus({preventScroll:true});
  }
  stop(){this.op?.abort();this.op=null;this.busy(false)}
  busy(value){if(!value)this.root.classList.remove('zai-thinking');this.closeMenu();this.sendButton.parentElement.hidden=this.sendButton.hidden=value;this.historyButton.disabled=this.newButton.disabled=this.scopeButton.disabled=value;this.stopButton.hidden=!value;this.input.disabled=value&&!this.root.closest('.is-compact');this.scope.disabled=this.path.disabled=value}
  dispose(){this.stop();this.closed=true;this.root.remove();this.messages=[];this.context={}}
  refresh(){this.stop();this.context={scope:'none'};this.messages=[];this.id='';this.render()}
  render(){
    const {root,ai}=this,c=ai.config;root.replaceChildren();root.className='zai-chat zh-theme-'+zThemeKey(ai.owner.options.theme);
    const bar=add(root,'header'),brand=add(bar,'strong','zai-brand-title','小知');
    if(!Platform.isMobile)brand.prepend(zBuddyFace(brand));
    const icon=(label,key,fn,path)=>{const b=this.btn(bar,label,key,fn);b.replaceChildren();zActionIcon(b,path);return b};
    this.backButton=icon('返回对话','back',()=>this.draw(),'M15 5l-7 7 7 7');bar.prepend(this.backButton);
    this.historyTitle=add(bar,'strong','zai-history-title','历史对话');
    this.newButton=icon('新建对话','new-chat',()=>this.newChat(),'M14 4H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h1v3l5-3h5a3 3 0 0 0 3-3v-4 M19 2v8M15 6h8');
    this.historyButton=icon('历史记录','history',()=>this.history(),'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3.5 2');
    if(Platform.isMobile&&root.closest('.is-compact')){
      this.sizeButton=icon('展开全屏','resize',()=>this.expand(),'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7');
    }
    icon('关闭','close',()=>this.dismiss?this.dismiss():ai.close(),'M6 6L18 18M18 6L6 18');
    this.log=add(root,'div','zai-log');this.log.dataset.zaiRole='messages';
    const foot=add(root,'footer');this.status=add(foot,'small','zai-status');this.status.dataset.zaiRole='status';this.status.setAttribute('role','status');
    const scopeBox=add(foot,'div','zai-scopebox'),scopeHead=add(scopeBox,'div','zai-scope-head');
    const scope=this.scope=add(scopeHead,'select','zai-scope');scope.dataset.zaiRole='scope';scope.setAttribute('aria-label','资料范围');
    for(const [v,label] of Object.entries({none:'不检索',note:'指定笔记',folder:'文件夹',vault:'整个知识库',project:'指定项目',business:'任务与日程',selection:'选中文字'}))if(v!=='selection'||!Platform.isMobile)add(scope,'option','',label).value=v;
    const pathBox=add(scopeBox,'div','zai-pathbox'),path=this.path=add(pathBox,'select','zai-path');path.dataset.zaiRole='path';path.setAttribute('aria-label','指定资料');
    scope.onchange=()=>{this.context={scope:scope.value};this.updateScope()};path.onchange=()=>{this.context.path=path.value};
    scope.hidden=true;
    if(root.closest('.is-compact')&&c.enabled&&c.allowVault&&!ai.index.paused){scope.value='vault';this.context={scope:'vault'}}
    this.scopeButton=this.btn(scopeHead,'资料范围','scope-menu',()=>this.showMenu(this.scopeButton,[...scope.options].filter(o=>!root.closest('.is-compact')||o.selected||o.value==='none'||(o.value==='vault'&&c.allowVault&&!ai.index.paused)).map(o=>[o.textContent,'scope-'+o.value,()=>{scope.value=o.value;scope.onchange()},o.selected])));
    this.scopeHint=add(scopeBox,'small','zai-scope-hint');
    if(c.useMemory)add(scopeBox,'small','zai-memory-tag','含记忆');
    const input=this.input=add(foot,'textarea');input.dataset.zaiRole='input';input.rows=2;input.maxLength=6000;input.placeholder='向小知提问，输入 @ 选择笔记';input.setAttribute('aria-label','消息');
    this.placeholder=input.placeholder;this.topic=null;
    input.oninput=()=>{if(this.op)return;this.syncFace(input.value.trim()?zChatMood(input.value):'listen');if(input.value.endsWith('@')){input.value=input.value.slice(0,-1);scope.value='note';scope.onchange();path.focus()}this.syncTopic()};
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
    // Avoid transferring focus to a button that disappears during streaming.
    for(const control of [this.sendButton,this.stopButton]){
      const keepInput=e=>{if(root.closest('.is-compact')&&input.ownerDocument.activeElement===input&&e.button===0)e.preventDefault()};
      control.onpointerdown=control.onmousedown=keepInput;
    }
    this.busy(false);this.updateScope();this.draw();foot.hidden=!c.enabled;
  }
  updateScope(){
    const {ai,scope,path,context}=this,c=ai.config,v=scope.value;this.status.textContent='';path.replaceChildren();path.hidden=!['note','folder','project'].includes(v);
    this.root.dataset.scope=v;this.refreshPrompts();
    const hint=this.log.querySelector('.zai-quick-ask strong');if(hint)hint.textContent=v==='vault'?'想查点什么？':'直接输入你的问题';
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
  switchTo(row){this.clearTopic();this.stop();this.id=row?.id||'';this.messages=row?.messages||[];this.input.value='';this.context={scope:!row&&this.scope.value==='vault'&&this.ai.config.allowVault&&!this.ai.index.paused?'vault':'none'};this.scope.value=this.context.scope;this.updateScope();this.draw()}
  inHistory(){return this.log.dataset.zaiRole==='history'}
  setHistory(active){
    this.root.classList.toggle('is-history',active);
    this.historyTitle.hidden=this.backButton.hidden=!active;
    this.historyButton.hidden=this.root.querySelector('.zai-brand-title').hidden=active;
    this.root.querySelector('footer').hidden=active||!this.ai.config.enabled;
    this.log.dataset.zaiRole=active?'history':'messages';this.log.replaceChildren();this.log.scrollTop=0;this.syncTopic();
  }
  history(){
    if(this.op||this.root.closest('.is-compact'))return;
    const enabled=this.ai.config.history,rows=enabled?this.ai.store.list():[];
    this.closeMenu();this.setHistory(true);
    if(!rows.length){
      const box=add(this.log,'section','zai-empty-history');
      add(box,'strong','',enabled?'还没有历史对话':'本机历史未开启');
      add(box,'p','',enabled?'和小知聊几句，保存的对话就会出现在这里。':'开启后，新对话只保存在当前设备的这个库里。');
      if(!enabled)this.btn(box,'管理设置','history-settings',()=>this.ai.openSettings());
      return;
    }
    const today=zAgendaToday(),yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
    let previous='';
    for(const row of rows){
      const stamp=row.updatedAt?chinaStamp(row.updatedAt):'',day=stamp.slice(0,10);
      const label=!day?'过往对话':day===today?'今天':day===yesterday?'昨天':'更早';
      if(label!==previous)add(this.log,'h4','zai-day-label',label);previous=label;
      const bar=add(this.log,'div','zai-thread');
      const resume=this.btn(bar,row.title,'resume',async()=>{
        if(this.id===row.id){this.draw();return}
        if(this.input.value.trim()&&!await this.ai.review('切换对话','当前草稿还没有发送。','继续将清空草稿。','继续切换'))return;
        if(!this.closed&&this.inHistory())this.switchTo(row);
      });
      resume.replaceChildren();
      const top=add(resume,'span','zai-thread-head');
      if(this.id===row.id)add(top,'small','zai-current','当前');
      add(top,'strong','',row.title);
      if(day)add(top,'small','zai-time',label==='更早'?day:stamp.slice(11,16));
      const reply=row.messages.filter(m=>m.role==='assistant').at(-1);
      const snippet=reply?.content.replace(/[`*#>]+/g,'').replace(/\s+/g,' ').trim().slice(0,100);
      add(resume,'span','zai-excerpt',snippet||'点按继续对话');
      const del=this.btn(bar,'删除对话：'+row.title,'delete',async()=>{
        if(!await this.ai.review('删除本机对话','不会删除已保存的笔记。',row.title,'确认删除'))return;
        this.ai.store.remove(row.id);
        if(this.id===row.id){this.id='';this.messages=[]}
        this.history();
      });
      del.replaceChildren();zActionIcon(del,'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7');
    }
  }
  refreshPrompts(){
    const choices=this.log?.querySelector('.zai-prompts');
    if(!choices||!this.ai.config.enabled||this.root.closest('.is-compact'))return;
    choices.replaceChildren();
    for(const [label,text,v] of zChatPrompts(this.ai,this.scope.value))this.addPrompt(choices,label,text,v);
  }
  addPrompt(box,label,text,v){
    this.btn(box,label,'prompt',()=>{
      if(this.op)return;
      if(this.input.value.trim()){this.status.textContent='已保留草稿，清空后可选择快捷问题。';return}
      if(v&&this.scope.value!==v){this.scope.value=v;this.scope.onchange()}
      this.clearTopic();this.input.value=text;this.syncFace(zChatMood(text));
      if(!this.path.hidden&&!this.path.value)this.path.focus();else this.input.focus();
    });
  }
  draw(){
    const {log,ai}=this;this.setHistory(false);
    const lastReply=this.messages.at(-1);
    this.syncFace(lastReply?.noMatch?'listen':zChatMood(this.messages.at(-2)?.content,lastReply?.content));
    if(!this.messages.length){
      const box=add(log,'div','zai-start');
      if(!ai.config.enabled){
        add(box,'h3','','连接小知');add(box,'p','','小知默认关闭。连接自己的模型，选择允许使用的资料，可用发送按钮旁的箭头切换预览。');
        this.btn(box,'配置模型与授权','setup',()=>ai.openSettings());return;
      }
      const ideas=add(box,'section','zai-ideas');add(ideas,'h3','','你可以这样问');
      add(ideas,'p','','点一下填入输入框，修改后再发送。');
      const quick=add(box,'div','zai-quick-ask');
      add(quick,'strong','', this.scope.value==='vault'?'想查点什么？':'直接输入你的问题');add(quick,'span','', '在本机查找相关笔记。没找到时，用通用知识回答。');
      add(ideas,'div','zai-prompts');this.refreshPrompts();
      if(ai.config.useMemory)ai.commands().then(items=>{
        if(!box.isConnected||!items.length)return;
        const own=add(ideas,'div','zai-commands');add(own,'strong','','常用指令');
        for(const text of items)this.addPrompt(own,text,text);
      }).catch(()=>{if(box.isConnected)this.status.textContent='常用指令读取失败'});
    }
    for(const [i,m] of this.messages.entries()){
      const row=add(log,'article','zai-'+m.role);add(row,'small','',m.role==='user'?'我':'小知');
      if(m.role==='user')add(row,'div','zai-line',m.content);else{
        if(m.noMatch)add(row,'small','zai-no-match','未匹配到笔记 · 以下为通用回答');
        zAIText(row,m.content);
        if(m.sources?.length){
          const refs=add(row,'details','zai-refs');add(refs,'summary','','参考资料 · '+m.sources.length);
          for(const [k,source] of m.sources.entries())this.btn(refs,`[${k+1}] ${source.path} · ${source.line+1}`,'source',()=>ai.openSource(source));
        }
        if(!m.noMatch)ai.actions.render(row,m.content);
      }
      const mine=m.role==='user',ops=add(row,'div','zai-message-options '+(mine?'zai-question-actions':'zai-more-actions'));
      ops.setAttribute('role','group');ops.setAttribute('aria-label',mine?'提问操作':'回复操作');
      const action=(label,key,path,run)=>{
        const b=this.btn(ops,label,key,run);b.replaceChildren();zActionIcon(b,path);
      };
      if(!mine)action('复制','copy','M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5V4q0-1-2-1H5Q3 3 3 5v8q0 2 2 2h.2',async()=>{await navigator.clipboard.writeText(m.content);this.status.textContent='已复制'});
      action('记住','remember','M12 5a3 3 0 0 0-6 0 4 4 0 0 0-2.5 6.5A4 4 0 0 0 5 18a3.5 3.5 0 0 0 7 0V5a3 3 0 0 1 6 0 4 4 0 0 1 2.5 6.5A4 4 0 0 1 19 18a3.5 3.5 0 0 1-7 0M6 5q0 2 2 2m10-2q0 2-2 2M8 13q4 0 4-4m4 6q-4 0-4-4M5 18q0-2 2-2m12 2q0-2-2-2',()=>ai.remember(m.content));
      if(!mine){
        action('存笔记','save','M6 2.5h8l6 6v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM14 3v4a1.5 1.5 0 0 0 1.5 1.5H20M8 12h8M8 16h5',()=>ai.saveNote(m.content));
        if(i===this.messages.length-1&&this.messages[i-1]?.role==='user')action('重新生成','retry','M20 4v6h-6M4 20v-6h6M20 10a8.2 8.2 0 0 0-15-3M4 14a8.2 8.2 0 0 0 15 3',()=>this.send(true));
      }
    }
    const last=log.lastElementChild;
    if(last)log.scrollTop=Math.min(log.scrollHeight-log.clientHeight,last.getBoundingClientRect().top-log.getBoundingClientRect().top+log.scrollTop-8);
  }
  async send(retry=false){
    if(this.op||this.closed)return;
    const typed=(retry?this.messages.at(-2)?.content:this.input.value)?.trim();if(!typed){this.status.textContent='请输入问题。';return}
    const text=!retry&&this.topic?.selected?`小知刚才说：「${this.topic.text}」\n${typed}`:typed;
    if(text.length>this.input.maxLength){this.status.textContent='加上引用后消息过长，请缩短内容或取消引用。';return}
    const past=retry?this.messages.slice(0,-2):this.messages.slice(),op=this.op=new AbortController(),{signal}=op;
    const compact=!!this.root.closest('.is-compact'),input=this.input,original=input.value;
    const restore=()=>{if(compact&&!retry&&!input.value)input.value=original};
    if(compact&&!retry){input.value='';signal.addEventListener('abort',restore,{once:true})}
    let answered=false;
    this.busy(true);this.syncFace(zChatMood(text)==='concerned'?'concerned':'thinking');this.status.textContent='正在本机准备…';
    try{
      const draft=await this.ai.prepare(text,{...this.context},past,signal);
      if(signal.aborted)return;
      if(this.previewMode){if(!await this.ai.confirm(draft)||signal.aborted){if(!signal.aborted)this.status.textContent='已取消，未发送';return}}
      else if(!await this.ai.approveDirect(draft,signal))return;
      this.root.classList.add('zai-thinking');this.status.textContent=draft.noMatch?'未匹配到笔记，正在生成通用回答…':'正在生成…';this.log.replaceChildren();add(this.log,'article','zai-user',text);
      const live=add(this.log,'article','zai-assistant');
      add(live,'small','','小知');
      const stream=zStreamText(live,this.log,signal);
      let result;
      try{result=await this.ai.send(draft,{signal,onDelta:stream.onDelta})}
      finally{stream.dispose()}
      if(signal.aborted)return;
      this.messages=[...past,{role:'user',content:text},{role:'assistant',...result}].slice(-40);answered=true;this.clearTopic();if(!compact&&!retry)input.value='';this.status.textContent='';this.draw();
      if(this.ai.config.history)this.id=this.ai.store.save(this.id,this.messages);
    }catch(e){if(!signal.aborted){this.status.textContent=e.message||'请求失败，请检查配置。';this.draw();this.syncFace('concerned')}}
    finally{
      signal.removeEventListener('abort',restore);
      if(this.op===op){
        if(!answered)restore();
        this.op=null;this.busy(false);if(this.mood==='thinking')this.syncFace('listen');
      }
    }
  }
}
