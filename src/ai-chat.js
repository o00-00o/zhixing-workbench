// Only explicit navigation. Never invoke HTML, embed or plugin processors.
function zChatWeb(parent,raw,label){
  let url;
  try{url=new URL(raw)}catch{return false}
  if(!/^https?:$/.test(url.protocol)||url.username||url.password||/[\\\x00-\x20\x7f\u202a-\u202e\u2066-\u2069]/.test(raw))return false;
  const a=add(parent,'a','zai-md-ref external-link',label||raw);
  a.href=url.href;a.title=url.href;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';
  if(label&&label!==raw)add(a,'span','zai-md-url',' ('+url.host+')');
  return true;
}
function zChatInline(parent,text,styled=false){
  const tokens=/\\[\\*_`~|[\]]|`[^`\n]{1,2048}`|\*\*[^*\n]{1,1024}\*\*|__[^_\n]{1,1024}__|~~[^~\n]{1,1024}~~|==[^=\n]{1,1024}==|\*[^*\n]{1,512}\*|(?<!\w)_[^_\n]{1,512}_(?!\w)|!?\[\[[^\]\n]{1,256}\]\]|!?\[[^\]\n]{0,256}\]\(https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\)){1,2048}(?:\s+"[^"\n]*")?\)|https?:\/\/[^\s<>"'`，。！？；：《》「」【】、（）“”‘’]+/gi;
  let at=0;
  for(const match of text.matchAll(tokens)){
    const bit=match[0];if(match.index>at)parent.append(text.slice(at,match.index));at=match.index+bit.length;
    if(bit[0]==='\\')parent.append(bit.slice(1));
    else if(/^https?:/i.test(bit)){
      let url=bit.replace(/[.,!?;:*~]+$/,'');
      const opens=(url.match(/\(/g)||[]).length,closes=(url.match(/\)/g)||[]).length;
      let end=url.length,extra=closes-opens;
      while(end&&(url[end-1]===']'||url[end-1]===')'&&extra-->0))end--;
      url=url.slice(0,end);
      if(zChatWeb(parent,url))parent.append(bit.slice(url.length));else parent.append(bit);
    }else if(bit[0]==='!')add(parent,'span','zai-md-ref',bit);
    else if(bit.startsWith('[[')){
      const [dest,label]=bit.slice(2,-2).split('|'),link=add(parent,'span','zai-md-ref zai-note-link',label||dest);
      link.title=dest;link.tabIndex=0;link.setAttribute('role','link');
      link.onclick=()=>link.closest('.zai-log')?.openChatNote?.(dest);
      link.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();link.click()}};
    }else if(bit[0]==='['){
      const i=bit.indexOf(']('),url=bit.slice(i+2,-1).replace(/\s+"[^"\n]*"$/,'');
      if(!zChatWeb(parent,url,bit.slice(1,i)))parent.append(bit);
    }else{
      const pair=bit[0]===bit[1],tag=bit[0]==='`'?'code':bit[0]==='~'?'del':bit[0]==='='?'mark':pair?'b':'em';
      const value=pair?bit.slice(2,-2):bit.slice(1,-1),node=add(parent,tag);
      if(tag==='code'||styled)node.textContent=value;else zChatInline(node,value,true);
    }
  }
  if(at<text.length)parent.append(text.slice(at));
}
function zChatCells(text){
  if(!text.includes('|'))return null;
  const cells=text.trim().replace(/^\||(?<!\\)\|$/g,'').split(/(?<!\\)\|/,65);
  return cells.length<=64?cells.map(s=>s.trim()):null;
}
function zMarkdownWriter(host){
  const parent=add(host,'div','zai-md');
  let block=null,partial='',preview=null,count=0,previous=null,table=null,overflow=null;
  function cells(target,parts,alignment,tag){
    const row=add(target,'tr');
    for(const [index,s] of parts.entries()){
      const cell=add(row,tag);cell.style.textAlign=alignment[index]||'left';zChatInline(cell,s);
    }
    return row;
  }
  function line(text,complete){
    const fence=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if(fence&&(!block||fence[1].startsWith(block.marker)&&!fence[2].trim())){
      if(complete){
        previous=table=null;
        block=block?null:{marker:fence[1],code:add(add(parent,'pre'),'code')};
      }
      return;
    }
    if(block){
      const node=parent.ownerDocument.createTextNode(text+(complete?'\n':''));
      block.code.append(node);return node;
    }
    const parts=zChatCells(text);
    if(table&&parts)return cells(table.body,parts,table.alignment,'td');
    if(complete)table=null;
    if(parts&&previous&&previous.parts.length===parts.length&&parts.every(s=>/^:?-+:?$/.test(s))){
      const alignment=parts.map(s=>s.endsWith(':')?s.startsWith(':')?'center':'right':'left');
      const wrap=add(parent,'div','zai-md-table'),grid=add(wrap,'table');
      cells(add(grid,'thead'),previous.parts,alignment,'th');
      if(complete){previous.node.remove();previous=null;table={body:add(grid,'tbody'),alignment}}
      else{const node=previous.node;node.hidden=true;return {remove(){node.hidden=false;wrap.remove()}}}
      return;
    }
    if(complete)previous=null;
    if(/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(text))return add(parent,'hr');
    const h=/^ {0,3}(#{1,6})[ \t]+/.exec(text),quote=/^ {0,3}> ?/.exec(text),bullet=/^(\s*)([-+*]|\d{1,8}[.)])\s+(?:\[([ xX])\]\s+)?/.exec(text);
    const row=add(parent,h?'strong':'div','zai-line');
    if(!text.trim()){row.classList.add('zai-md-gap');return row}
    if(/^(?:\*\*[^*\n]{1,100}\*\*|__[^_\n]{1,100}__)[：:]?\s*$/.test(text))row.classList.add('zai-md-label');
    if(h){row.classList.add('zai-md-heading');row.setAttribute('role','heading');row.setAttribute('aria-level',String(h[1].length))}
    if(quote)row.classList.add('zai-md-quote');
    if(bullet){
      row.classList.add('zai-md-item');row.style.marginInlineStart=Math.min(bullet[1].length/2,4)+'em';
      if(bullet[3]!==undefined)row.classList.add('zai-md-task');
      else if(bullet[2].length>1)row.classList.add('zai-md-ordered');
      const marker=bullet[3]!==undefined?(bullet[3]===' '?'☐':'☑'):bullet[2].length>1?bullet[2]:'•';
      add(row,'span','zai-md-marker',marker);zChatInline(add(row,'span'),text.slice(bullet[0].length));
    }else{
      zChatInline(row,text.slice((h||quote)?.[0].length||0));
      if(complete&&parts&&!quote&&!h)previous={node:row,parts};
    }
    return row;
  }
  // Only the unterminated line can change when another chunk arrives.
  return delta=>{
    if(overflow){overflow.append(delta);return}
    preview?.remove();preview=null;
    const lines=(partial+delta).split('\n');partial=lines.pop();
    for(const [i,text] of lines.entries()){
      line(text.replace(/\r$/,''),true);
      if(++count===1600){overflow=add(parent,'div','zai-line',[...lines.slice(i+1),partial].join('\n'));return}
    }
    if(count<1600&&partial)preview=line(partial.replace(/\r$/,''),false);
  };
}
function zAIText(parent,text){zMarkdownWriter(parent)(text)}
function zStreamText(parent,log,signal){
  const win=parent.ownerDocument.defaultView,write=zMarkdownWriter(parent);
  let frame=0,buffer='',closed=false,reading=false,placed=false,expected=log.scrollTop;
  // Keep short answers with the question. Once the first line reaches the top,
  // or the reader takes over, appending text must not move the viewport.
  const offset=()=>parent.getBoundingClientRect().top-log.getBoundingClientRect().top;
  const manual=()=>{if(Math.abs(log.scrollTop-expected)>1)reading=true};
  const align=()=>{
    if(reading||placed)return;
    const start=log.scrollTop+offset()-8;
    log.scrollTop=Math.max(0,Math.min(start,log.scrollHeight-log.clientHeight));
    expected=log.scrollTop;placed=expected>=start-1;
  };
  align();log.addEventListener('scroll',manual,{passive:true});
  const flush=()=>{
    frame=0;
    if(closed||signal.aborted||!parent.isConnected)return;
    manual();
    write(buffer);buffer='';
    align();
  };
  function stop(){closed=true;log.removeEventListener('scroll',manual);if(frame)win.cancelAnimationFrame(frame);buffer=''}
  signal.addEventListener('abort',stop,{once:true});
  return {
    onDelta(part){if(!closed){buffer+=part;if(!frame)frame=win.requestAnimationFrame(flush)}},
    position(){manual();return reading?offset():null},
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
  if(scope==='none')return [['帮我理清思路','请每次只问一个问题，帮我理清思路。','none'],['帮我润色这段话','请保留原意，帮我把下面这段话写得简洁自然：','none']];
  if(scope==='web')return [['今日要闻','今天有什么新闻？','web'],['查询公开信息','搜索公开资料：','web'],['阅读网页','总结网页：','web']];
  if(scope==='agent'&&c.allowWeb)push('今天有什么新闻？','今天有什么新闻？','agent');
  if(scope==='page'){
    const prompt={agenda:'今天有哪些日程？',tasks:'待处理的待办有哪些？',projects:'项目进展如何？',recent:'总结最近笔记及其关联内容'}[owner.currentWorkbench?.activeSection];
    if(prompt)push(prompt,prompt,'page');
    push('明天天气怎么样？','明天天气怎么样？','page');
    push('帮我理清思路','请帮我理清思路，每次只问一个问题。');
    return out;
  }
  if(scope==='note'||scope==='selection'||scope==='folder'){
    push('帮我总结重点','请按要点总结所选资料，标明依据。',scope);
    push('有哪些事要做？','从所选资料中提取行动项，不要猜测没有写明的日期。',scope);
  }
  if(scope==='agent'&&(c.allowVault||c.allowBusiness)){
    push('最近该关注什么？','查看近期授权资料，按紧急程度列出值得关注的事项，并注明依据。','agent');
    if(c.allowVault)push('帮我找一段记忆','请根据含义查找相关记录，核对原文并标出出处：','agent');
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
      }else if(item.kind==='event'&&item.start){
        for(const event of zEventRange(item,day,next)){
          if(event.start.startsWith(next))tomorrow++;
          else if((event.end||event.start)>stamp)upcoming++;
        }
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
    const current=ai.resumeChat();
    this.ai=ai;this.messages=current?.messages||[];this.id=current?.id||'';this.context={scope:'none'};
    this.root=add(container,'section','zai-chat');this.root.setAttribute('aria-label','小知助手');
    this.render();
    if(current){
      this.input.value=current.draft||'';
    }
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
    if(this.op||this.switching)return;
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
    t.card.hidden=this.inHistory();
    t.choices.hidden=t.selected||!!this.input.value.trim()||!t.choices.childElementCount;
    t.card.classList.toggle('is-quoted',t.selected);
    t.pick.hidden=t.selected;t.badge.hidden=!t.selected;
    t.close.title=t.selected?'取消引用':'收起问候';t.close.setAttribute('aria-label',t.close.title);
    this.input.placeholder=t.selected?'说说你的想法…':this.placeholder;
  }
  offer(scene){
    if(this.op)return;
    this.clearTopic();this.syncFace(scene.mood||'listen');
    const allowed=()=>this.ai.config.enabled&&(scene.scope!=='business'||this.ai.config.allowBusiness&&this.ai.config.sceneCounts)&&(!scene.valid||scene.valid());
    if(!allowed()||!scene.text)return;
    const card=add(this.root,'section','zai-topic');this.log.after(card);
    const badge=add(card,'small','zai-quote-label','回复小知');
    const line=add(card,'span','zai-greeting',scene.text);line.title=scene.text;
    const select=prompt=>{
      if(this.op||this.topic?.card!==card||!allowed()||prompt&&this.input.value.trim())return;
      if(this.scope.value==='web'){this.status.textContent='联网搜索不附带问候，请先切换到对话范围。';return}
      if(prompt)this.input.value=prompt;
      this.topic.selected=true;this.syncTopic();this.input.focus({preventScroll:true});
    };
    const pick=this.btn(card,'接着聊','scene',()=>select());
    const close=this.btn(card,'收起问候','dismiss',()=>{
      if(this.op)return;
      const reply=this.topic?.selected;this.clearTopic();if(reply)this.input.focus({preventScroll:true});
    });
    close.replaceChildren();zActionIcon(close,'M6 6l12 12M18 6L6 18');
    const choices=add(card,'div','zai-topic-choices');
    if(scene.visit)this.btn(choices,scene.action,'scene-visit',()=>{
      if(this.op||this.topic?.card!==card)return;
      if(!allowed()){this.status.textContent='话题已变化，请回到知境查看。';this.clearTopic();return}
      this.clearTopic();scene.visit();
    });
    for(const [label,prompt] of (scene.choices||[]).slice(0,scene.visit?1:2))this.btn(choices,label,'scene-choice',()=>select(prompt));
    this.topic={card,pick,close,badge,choices,selected:false,text:scene.text,allowed,voice:scene.valid&&!this.input.value.trim()&&!this.manualScope&&!this.context.localLookup,handled:scene.handled};this.syncTopic();
  }
  open(context={}){
    if(this.switching)return;
    this.updateAccess();
    if(context.freshDay&&this.ai.config.enabled&&!this.op&&!this.input.value.trim()&&(!this.messages.length||this.id&&this.ai.config.history)){
      this.manualScope=false;this.switchTo();
    }
    if(this.inHistory())this.draw();
    if(!context.scope&&!this.manualScope&&!this.context.localLookup&&this.ai.config.enabled&&!this.op){
      this.scope.value='agent';this.context={scope:'agent'};this.updateScope();
    }
    if(context.scene){this.offer(context.scene);return}
    this.clearTopic();
    if(context.scope==='selection'&&Platform.isMobile){this.status.textContent='选中文字仅在电脑端可用。';return}
    if(context.scope){this.stop();if(this.context.localLookup)this.input.value='';this.manualScope=context.scope!=='agent';this.context={...context};this.scope.value=context.scope;this.updateScope()}
    if(!context.scope)this.refreshPrompts();
    if(this.ai.config.enabled&&!Platform.isMobile)this.input.focus({preventScroll:true});
  }
  stop(){this.op?.abort();this.op=null;this.busy(false)}
  busy(value){
    if(!value)this.root.classList.remove('zai-thinking');
    if(value)this.previewStrip?.reset();else this.previewStrip?.reset(this.log.lastElementChild);
    this.closeMenu();this.sendButton.hidden=value;this.stopButton.hidden=!value;
    this.input.disabled=value&&!this.root.closest('.is-compact');
    this.accessButton.disabled=this.removeRef.disabled=this.localRef.disabled=value||!!this.switching;
    this.sendButton.disabled=this.historyButton.disabled=this.newButton.disabled=this.scopeButton.disabled=this.modelButton.disabled=this.scope.disabled=this.path.disabled=value||!!this.switching;
  }
  dispose(){this.previewStrip?.destroy();zDestroySheets(this.root);this.closeAccess?.();this.stop();this.closed=true;this.root.remove();this.messages=[];this.context={}}
  updateAccess(){zUpdateAccessButton(this)}
  refresh(){
    // A permissions change must not turn a local search draft into a model request.
    const keep=this.ai.config.enabled&&(this.manualScope||this.context.localLookup);
    const {context,manualScope}=this;
    this.stop();this.context={scope:'none'};this.messages=this.messages.filter(m=>!zLocalEvents.has(m));
    if(!this.ai.config.enabled){this.messages=[];this.id=''}
    this.render();
    if(keep){this.context=context;this.manualScope=manualScope;this.scope.value=context.scope;this.updateScope()}
  }
  render(){
    this.previewStrip?.destroy();
    this.closeAccess?.();
    const {root,ai}=this,c=ai.config;root.replaceChildren();root.className='zai-chat zh-theme-'+zThemeKey(ai.owner.options.theme);
    const bar=add(root,'header'),brand=add(bar,'strong','zai-brand-title','小知');
    if(!Platform.isMobile)brand.prepend(zBuddyFace(brand));
    const icon=(label,key,fn,path)=>{const b=this.btn(bar,label,key,fn);b.replaceChildren();zActionIcon(b,path);return b};
    this.backButton=icon('返回对话','back',()=>this.draw(),'M15 5l-7 7 7 7');bar.prepend(this.backButton);
    this.historyTitle=add(bar,'strong','zai-history-title','历史对话');
    this.newButton=icon('新建对话','new-chat',()=>this.newChat(),'M7 3.5h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-6.5L5 21.5v-3.54A4 4 0 0 1 3 14.5v-7a4 4 0 0 1 4-4ZM9 11h6M12 8v6');
    this.historyButton=icon('历史记录','history',()=>this.history(),'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3.5 2');
    if(root.closest('.is-compact')){
      this.sizeButton=icon('展开全屏','resize',()=>this.expand(),'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7');
    }
    icon('关闭','close',()=>this.dismiss?this.dismiss():ai.close(),'M6 6L18 18M18 6L6 18');
    this.log=add(root,'div','zai-log');this.log.dataset.zaiRole='messages';
    this.log.openChatNote=async dest=>{
      const [name,...parts]=dest.split('#'),app=ai.app;
      if(!name.trim())return new Notice('未指定笔记名称。');
      const file=app.metadataCache?.getFirstLinkpathDest?.(name.trim(),app.workspace.getActiveFile?.()?.path||'');
      if(!file||file.extension!=='md'||app.vault.getAbstractFileByPath(file.path)!==file)return new Notice('没有找到这篇笔记，未创建新文件。');
      const heading=parts.join('#'),cache=heading&&app.metadataCache.getFileCache?.(file);
      const pos=heading.startsWith('^')?cache?.blocks?.[heading.slice(1)]?.position:cache?.headings?.find(h=>h.heading===heading)?.position;
      await ai.openSource({path:file.path,line:pos?.start?.line||0});
    };
    const foot=add(root,'footer');this.status=add(foot,'small','zai-status');this.status.dataset.zaiRole='status';this.status.setAttribute('role','status');
    const scopeBox=this.scopeBox=add(foot,'div','zai-scopebox');
    const scope=this.scope=add(scopeBox,'select','zai-scope');scope.dataset.zaiRole='scope';scope.setAttribute('aria-label','资料范围');
    for(const [v,label] of Object.entries({agent:'智能自动',page:'当前页面',none:'仅聊天',web:'联网搜索',vault:'知识库笔记',note:'指定笔记',folder:'指定目录',project:'指定项目',business:'任务与日程',selection:'选中文字'}))if(v!=='selection'||!Platform.isMobile)add(scope,'option','',label).value=v;
    this.scopeLabel=add(scopeBox,'span','zai-scope-label');
    const pathBox=add(scopeBox,'div','zai-pathbox'),path=this.path=add(pathBox,'select','zai-path');path.dataset.zaiRole='path';path.setAttribute('aria-label','指定资料');
    scope.onchange=()=>{
      if(this.context.localLookup){scope.value=this.context.scope;this.status.textContent='请先点 × 退出本地查找。';return}
      if(scope.value==='web')this.clearTopic();this.manualScope=scope.value!=='agent';this.context={scope:scope.value};this.updateScope()
    };path.onchange=()=>{this.context.path=path.value;delete this.context.currentFile;this.updateScope()};
    scope.hidden=true;
    scope.value=c.enabled?'agent':'none';this.context={scope:scope.value};this.manualScope=false;
    this.scopeHint=add(scopeBox,'small','zai-scope-hint');
    this.removeRef=this.btn(scopeBox,'移除引用','clear-ref',()=>this.chooseRef('agent','',false,!!this.context.localLookup));
    this.localRef=this.btn(scopeBox,'退出本地查找','clear-local',()=>this.chooseRef(this.context.scope,this.context.path,this.context.currentFile,false));
    this.removeRef.textContent='×';this.removeRef.title='移除引用，恢复自动范围';this.removeRef.setAttribute('aria-label','移除引用');
    this.localRef.textContent='仅本地 · 不发模型 ×';this.localRef.setAttribute('aria-label','退出本地查找');
    const input=this.input=add(foot,'textarea');input.dataset.zaiRole='input';input.rows=2;input.maxLength=6000;input.placeholder='问问小知…  @ 引用 · / 工具';input.setAttribute('aria-label','消息');
    input.oncompositionend=e=>{if(/^[＠@／/]$/.test(e.data))input.oninput({data:e.data})};
    this.placeholder=input.placeholder;this.topic=null;
    input.oninput=e=>{
      if(this.op)return;
      if(this.topic?.voice&&!this.topic.selected&&input.value.trim()&&!/^[＠@／/]/.test(input.value.trim()))this.topic.selected=true;
      this.syncFace(input.value.trim()?zChatMood(input.value):'listen');this.syncTopic();
      if(e?.isComposing||e?.inputType&& !['insertText','insertCompositionText'].includes(e.inputType))return;
      const pos=input.selectionStart,head=input.value.slice(0,pos),char=head.slice(-1);
      if(!/[@＠/／]/.test(char)||pos!==input.selectionEnd||e?.data&&e.data!==char)return;
      const kind=/[@＠]/.test(char)?'@':'/';
      if(kind==='@'?/[\w.+-]@$/i.test(head):!/(?:^|[\s，。！？：；、])[/／]$/.test(head))return;
      input.setRangeText('',pos-1,pos,'end');this.showReferences(kind);
    };
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(e.metaKey||e.ctrlKey)){e.preventDefault();this.send()}};
    const buttons=add(foot,'div','zai-tools');
    this.scopeButton=this.btn(buttons,'引用与对话方式','scope-menu',()=>this.showScopes());this.scopeButton.textContent='＋';
    this.accessButton=this.btn(buttons,'小知权限','access',()=>zOpenAccessPicker(this));
    this.accessButton.setAttribute('aria-haspopup','dialog');this.updateAccess();
    this.modelButton=this.btn(buttons,'选择模型','model',()=>this.showModels());this.modelButton.dataset.zaiRole='model';this.updateModelLabel();
    for(const b of [this.scopeButton,this.modelButton])b.setAttribute('aria-expanded','false');
    this.sendButton=this.btn(buttons,'发送','send',()=>this.send());
    root.onclick=e=>{if(root.contains(e.target)&&!this.menu?.contains(e.target)&&!this.anchor?.contains(e.target))this.closeMenu()};
    root.onkeydown=e=>{if(e.key==='Escape'&&this.menu){e.preventDefault();this.anchor.focus();this.closeMenu()}};
    this.stopButton=this.btn(buttons,'停止生成','stop',()=>{this.stop();this.status.textContent='已停止';this.draw()});this.stopButton.hidden=true;
    // Avoid transferring focus to a button that disappears during streaming.
    for(const control of [this.sendButton,this.stopButton]){
      const keepInput=e=>{if(root.closest('.is-compact')&&input.ownerDocument.activeElement===input&&e.button===0)e.preventDefault()};
      control.onpointerdown=control.onmousedown=keepInput;
    }
    this.previewStrip=zPreviewStrip(this);
    this.busy(false);this.updateScope();this.draw();foot.hidden=!c.enabled;
  }
  updateScope(){
    const {ai,scope,path,context}=this,c=ai.config,v=scope.value;this.status.textContent='';path.replaceChildren();path.hidden=!['note','folder','project'].includes(v);
    this.root.dataset.scope=v;this.refreshPrompts();
    this.scopeBox.hidden=!this.manualScope&&!context.localLookup;
    this.localRef.hidden=!context.localLookup;this.removeRef.hidden=this.scopeLabel.hidden=!this.manualScope;
    this.sendButton.textContent=context.localLookup?'查找':'发送';this.sendButton.setAttribute('aria-label',context.localLookup?'本地查找，不发模型':'发送');
    const hint=this.log.querySelector('.zai-quick-ask strong');if(hint)hint.textContent=v==='vault'?'想找哪篇笔记？':'想聊点什么？';
    this.scopeLabel.title='';this.scopeLabel.textContent=scope.selectedOptions[0]?.textContent||'资料范围';
    this.scopeHint.textContent=({none:'只带本模式对话，不查资料、不用记忆、不联网',note:'只使用你指定的单篇笔记',selection:'只使用从编辑器选取的文字',folder:c.allowVault?'仅在本机检索此文件夹':'需要开启笔记授权',vault:c.allowVault?'授权范围内的笔记段落':'需要开启笔记授权',project:'按业务和笔记授权读取此项目',business:c.allowBusiness?'按本机业务授权筛选相关信息':'需要开启业务资料授权'})[v]||'';
    if(v==='agent')this.scopeHint.textContent='按需查阅已授权资料，联网前请你核对公开关键词';
    if(v==='web')this.scopeHint.textContent='输入公开关键词或一个 HTTPS 网址；联网前可核对';
    if(v==='page'){
      const section=ai.owner.currentWorkbench?.activeSection,label=zPageNames[section];
      this.scopeLabel.textContent=({agenda:'日程',tasks:'待办',projects:'项目',recent:'最近'}[section]||'当前页面');
      const granted=section==='recent'?c.allowVault:(section==='projects'&&c.allowVault)||c.allowBusiness;
      this.scopeHint.textContent=label&&granted?'按授权查阅'+label:'未授权当前页面资料，仅对话';
    }
    if(context.currentFile)this.scopeLabel.textContent='当前文件';
    else if(v==='vault')this.scopeLabel.textContent='整个知识库 /';
    if(context.localLookup)this.scopeHint.textContent='仅本机关键词检索，不发给模型';
    const detail=this.log.querySelector('.zai-quick-ask span');if(detail)detail.textContent=this.scopeHint.textContent;
    this.scopeButton.title='引用与对话方式 · '+this.scopeLabel.textContent+'：'+this.scopeHint.textContent+(c.useMemory&&!context.localLookup&&!['web','none'].includes(v)?' · 含记忆':'');this.scopeButton.setAttribute('aria-label',this.scopeButton.title);
    if(v==='selection'&&!context.selection)this.status.textContent='请在笔记中选中文字，再从编辑器菜单打开小知。';
    if(!c.enabled||path.hidden)return;
    if(context.path){
      add(path,'option','',context.path).value=context.path;path.hidden=true;
      this.scopeLabel.textContent+=' · '+context.path;this.scopeLabel.title=context.path;return;
    }
    const paths=this.referencePaths(v);
    add(path,'option','','请选择…').value='';for(const p of paths)add(path,'option','',p).value=p;
    if(!paths.length)this.status.textContent=v==='folder'&&!c.allowVault?'请先授权笔记检索。':'暂无可选资料。';
  }
  referencePaths(v){
    const {ai}=this,allowed=p=>ai.index.allowed(p);
    if(v==='project')return ai.owner.options.projects.filter(allowed).sort();
    if(v==='folder'&&!ai.config.allowVault)return [];
    const files=ai.owner.app.vault.getMarkdownFiles().map(f=>f.path).filter(allowed);
    if(v==='note')return files.sort();
    const folders=new Set();for(const path of files){let i=path.indexOf('/');while(i>0){folders.add(path.slice(0,i));i=path.indexOf('/',i+1)}}
    return [...folders].filter(allowed).sort();
  }
  chooseRef(scope,path='',currentFile=false,localLookup=false){
    if(this.op||this.switching)return;
    this.closeMenu();this.manualScope=scope!=='agent';this.scope.value=scope;
    this.context={scope,...(path?{path}:{}),...(currentFile?{currentFile:true}:{}),...(localLookup?{localLookup:true}:{})};
    if(scope==='page')this.context.refPage=this.refPageKey();
    if(localLookup||scope==='web')this.clearTopic();this.updateScope();this.input.focus({preventScroll:true});
  }
  refPageKey(){
    const work=this.ai.owner.currentWorkbench;
    return JSON.stringify([work?.activeSection,work?.activeSection==='projects'?work.projects?.selected:'']);
  }
  showReferences(kind,direct){
    const {ai}=this,ws=ai.app.workspace,work=ai.owner.currentWorkbench,local=!!this.context.localLookup;
    const focus=()=>this.input.focus({preventScroll:true}),fail=s=>{this.status.textContent=s;focus()};
    const file=ws.getActiveFile?.()||ws.activeEditor?.file||ai.referenceFile;
    const current=file?.extension==='md'&&ai.app.vault.getAbstractFileByPath(file.path)===file&&ai.index.allowed(file.path)?file:null;
    const section=zPageNames[work?.activeSection];
    const refs=[['page','工作台当前页面',section||'请先打开日程、待办、项目或最近'],['business','日程和待办'],['current','当前打开的文件',current?.path||'当前没有可引用的 Markdown 笔记'],['note','指定文件','搜索 Markdown 笔记'],['project','指定项目'],['folder','指定目录'],['vault','整个知识库','根目录 / · 仅检索授权范围'],['lookup','本地查找','不发模型，可限定笔记、项目或目录']];
    const tools=[['lookup','本地查找','不发模型'],['health','数据健康中心'],['skills','技能'],['mcp','外部工具 · MCP'],...(ai.config.linkEnabled?[['link','智能联动 · 技能 + MCP']]:[]),['manage-memory','记忆与偏好'],['scope-web','联网搜索'],['settings','小知设置']];
    const rows=kind==='/'?tools:refs;
    const select=id=>{
      if(id==='lookup')return this.startLookup();
      if(kind==='/'){
        if(local)return fail('当前仅本地查找。请点 × 退出，再切换工具。');
        this.showScopes();const btn=this.menu?.querySelector(`[data-zai-action="${id}"]`);
        if(!btn){this.closeMenu();return fail('此工具当前不可用。')}btn.click();return;
      }
      if(local&&!['current','vault','project','folder','note'].includes(id))return fail('本地查找仅支持笔记、目录、项目或全库。请先点 × 退出。');
      if(id==='current'){
        if(!current||ai.app.vault.getAbstractFileByPath(current.path)!==current||!ai.index.allowed(current.path))return fail('没有可用的当前笔记，请打开 Markdown 笔记或选择指定文件。');
        return this.chooseRef('note',current.path,true,local);
      }
      if(id==='page'&&!section)return fail('请先在工作台打开日程、待办、项目或最近页面。');
      if(['vault','folder'].includes(id)&&!ai.config.allowVault)return fail('请先在小知设置中授权笔记检索。');
      if(id==='business'&&!ai.config.allowBusiness)return fail('请先在小知设置中授权业务资料。');
      if(['note','folder','project'].includes(id)){
        const paths=this.referencePaths(id);if(!paths.length)return fail('没有可选资料，请检查授权、排除范围和项目设置。');
        return zChatPicker(this,id,paths.map(path=>({id:path,label:path.split('/').pop(),hint:path.includes('/')?path:''})),path=>this.chooseRef(id,path,false,local),focus);
      }
      this.chooseRef(id,'',false,local);
    };
    if(direct){this.closeMenu();return select(direct)}
    zChatPicker(this,kind,rows.map(([id,label,hint])=>({id,label,hint})),select,focus);
  }
  startLookup(){
    const {scope,path,currentFile}=this.context,keep=['note','folder','project','vault'].includes(scope)&&(path||scope==='vault');
    this.chooseRef(keep?scope:'agent',keep?path:'',keep&&currentFile,true);
    this.status.textContent='仅本机查找 · 输入关键词，精确短语可加双引号';
  }
  closeMenu(){
    this.menuRequest?.abort();this.menuRequest=null;
    this.menu?.remove();this.anchor?.setAttribute('aria-expanded','false');this.menu=this.anchor=null;
  }
  showMenu(anchor){
    if(this.op||this.switching||this.closed)return;
    const same=this.anchor===anchor;this.closeMenu();if(same)return;
    this.anchor=anchor;anchor.setAttribute('aria-expanded','true');
    const menu=this.menu=add(this.root,'div','zai-picker');
    const r=this.root.getBoundingClientRect(),a=anchor.getBoundingClientRect();
    menu.style.bottom=`min(${Math.max(6,r.bottom-a.top+4)}px,max(6px,100% - 106px))`;
    menu.style.maxHeight=`max(90px,100% - ${Math.max(12,r.bottom-a.top+12)}px)`;menu.style.left='10px';
    return menu;
  }
  openHealth(){
    this.closeMenu();return zOpenHealth(this.ai.owner);
  }
  showScopes(){
    if(this.context.localLookup)return this.showReferences('@');
    const menu=this.showMenu(this.scopeButton);if(!menu)return;
    const pick=v=>{
      const option=[...this.scope.options].find(o=>o.value===v);if(!option)return;
      const label=v==='agent'&&!option.selected?'恢复自动':option.textContent;
      const b=this.btn(menu,label,'scope-'+v,()=>{
        if(this.menu!==menu)return;
        this.closeMenu();
        if(!option.selected){this.scope.value=v;this.scope.onchange()}
        (this.path.hidden?this.input:this.path).focus();
      });
      b.setAttribute('aria-pressed',String(option.selected));
    };
    const draw=()=>{
      menu.replaceChildren();menu.classList.remove('zai-skills');menu.classList.add('zai-plus-groups');
      const {ai}=this;
      const group=title=>add(menu,'small','zai-group-title',title);
      group('引用资料');
      this.btn(menu,'上传附件','attachment',()=>{
        this.closeMenu();const doc=this.root.ownerDocument,panel=zFilePanel(ai,doc);
        if(doc.defaultView?.navigator.userActivation?.isActive)panel?.querySelector('input[type=file]')?.click();
      }).title='选择设备文件或库内附件';
      for(const [id,title] of [['current','当前笔记'],['note','选择笔记'],['folder','选择文件夹'],['project','选择项目'],['business','日程和待办'],['page','工作台当前页'],['vault','整个知识库']]){
        this.btn(menu,title,'ref-'+id,()=>this.showReferences('@',id));
      }
      group('对话方式');
      for(const v of ['agent','none','web'])pick(v);
      if(!Platform.isMobile)pick('selection');
      group('工具');
      this.btn(menu,'本地查找','lookup',()=>this.startLookup()).title='只在本机查找，不发给模型';
      this.btn(menu,'技能','skills',()=>{menu.classList.remove('zai-plus-groups');zSkillMenu(this,menu,draw)});
      this.btn(menu,'数据健康中心','health',()=>this.openHealth());
      this.btn(menu,'外部工具 MCP','mcp',()=>{this.closeMenu();zMcpPanel(ai)});
      if(ai.config.linkEnabled)this.btn(menu,'智能联动','link',()=>{this.closeMenu();zMcpPanel(ai,true)});
      group('设置与记忆');
      this.btn(menu,'小知设置','settings',()=>{this.closeMenu();ai.openSettings()});
      const pendingNotes=ai.noteWatch?.list().length||0;
      this.btn(menu,'记忆与偏好'+(pendingNotes?` · ${pendingNotes} 篇新线索`:''),'manage-memory',()=>{this.closeMenu();ai.editMemory(this.context.scope==='project'?this.context.path:'')});
      menu.scrollTop=0;menu.querySelector('button').focus({preventScroll:true});
    };
    draw();
  }
  updateModelLabel(){
    if(this.anchor===this.modelButton)this.closeMenu();
    const b=this.modelButton;b.textContent=this.ai.config.model||'选择模型';
    b.title='切换模型 · '+b.textContent;b.setAttribute('aria-label',b.title);
  }
  async showModels(){
    const menu=this.showMenu(this.modelButton);if(!menu)return;
    const ai=this.ai,expected=ai.config,request=this.menuRequest=new AbortController();
    menu.classList.add('zai-model-picker');
    const search=add(menu,'input');search.type='search';search.placeholder='搜索模型';search.setAttribute('aria-label',search.placeholder);
    const list=add(menu,'div','zai-model-list');list.textContent='正在获取模型…';
    this.btn(menu,'模型设置','model-settings',()=>{this.closeMenu();ai.openSettings()?.showModel?.()});
    if(!Platform.isMobile)search.focus({preventScroll:true});
    const current=()=>this.menu===menu&&menu.isConnected&&!request.signal.aborted&&!this.op&&!this.switching&&!this.closed&&ai.config===expected;
    const fail=()=>{
      list.textContent='未能获取模型列表。';
      this.btn(list,'重试','model-retry',()=>{if(this.menu===menu){this.closeMenu();return this.showModels()}});
    };
    const timer=setTimeout(()=>{if(current()){request.abort();fail()}},15000);
    request.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    let models;
    try{models=await ai.listModels(request.signal)}
    catch(error){if(current())fail();return}
    finally{clearTimeout(timer)}
    if(!current())return;
    if(!models.length){fail();return}
    const modelIndex=models.map(id=>({id,key:id.toLocaleLowerCase()}));
    search.oninput=()=>{
      const query=search.value.trim().toLocaleLowerCase();list.replaceChildren();list.scrollTop=0;
      const matches=query?modelIndex.filter(model=>model.key.includes(query)):modelIndex;
      const append=start=>{
      const fragment=list.ownerDocument.createDocumentFragment();
      for(const {id} of matches.slice(start,start+80)){
        const b=this.btn(fragment,id,'model-choice',async()=>{
          if(!current()||!list.contains(b))return;
          if(id===expected.model){this.closeMenu();this.modelButton.focus();return}
          this.switching=true;this.busy(false);this.status.textContent='正在切换模型…';
          try{
            await ai.switchModel(id,expected);
            if(!this.closed){this.updateModelLabel();this.status.textContent=''}
          }catch(error){if(!this.closed)this.status.textContent='切换失败，请重新选择模型或检查设置。'}
          finally{this.switching=false;if(!this.closed)this.busy(!!this.op)}
        });
        b.setAttribute('aria-pressed',String(id===expected.model));
      }
      if(matches.length>start+80){const more=this.btn(fragment,'显示更多模型','model-more',()=>{more.remove();append(start+80)})}
      if(!matches.length)list.textContent='没有匹配的模型';else list.append(fragment);
      };
      append(0);
    };
    search.oninput();
  }
  switchTo(row){
    if(this.closed||this.switching)return;
    zDestroySheets(this.root);
    this.closeAccess?.();
    this.clearTopic();this.stop();this.id=row?.id||'';this.ai.selectChat(this.id);this.messages=row?.messages||[];this.input.value='';
    if(row||!this.manualScope||['selection','web'].includes(this.scope.value)){this.manualScope=false;this.context={scope:'agent'}}
    this.scope.value=this.context.scope;this.updateScope();this.draw();
  }
  inHistory(){return this.log.dataset.zaiRole==='history'}
  setHistory(active){
    this.previewStrip?.reset();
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
        if(this.id===row.id){this.id='';this.messages=[];this.ai.selectChat('')}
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
  question(log,text){
    const row=add(log,'article','zai-user'),bubble=add(row,'div','zai-bubble');
    add(bubble,'small','','我');zAIText(bubble,text);return row;
  }
  copyButton(ops,text){
    const b=this.btn(ops,'复制','copy',async()=>{
      try{await ops.ownerDocument.defaultView.navigator.clipboard.writeText(text)}
      catch{this.status.textContent='未能复制，请检查剪贴板权限或长按文字复制。';return}
      b.classList.add('is-copied');b.title='已复制';b.setAttribute('aria-label',b.title);
      setTimeout(()=>{b.classList.remove('is-copied');b.title='复制';b.setAttribute('aria-label',b.title)},1500);
    });
    b.replaceChildren();zActionIcon(b,'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5V4q0-1-2-1H5Q3 3 3 5v8q0 2 2 2h.2');
    zActionIcon(b,'M5 12l4 4L19 6');
  }
  draw(older=false,readingOffset=null){
    const {log,ai}=this;
    const pageSize=6,previousCount=this.visibleCount||pageSize;
    const start=Math.max(0,this.messages.length-(older?previousCount+pageSize:pageSize));
    const anchor=older?log.querySelector('article'):null;
    const before=anchor?anchor.offsetTop-log.scrollTop:0;
    const anchorIndex=this.messages.length-previousCount;
    this.visibleCount=this.messages.length-start;this.setHistory(false);
    const lastReply=this.messages.at(-1);
    this.syncFace(lastReply?.noMatch?'listen':zChatMood(this.messages.at(-2)?.content,lastReply?.content));
    if(!this.messages.length){
      const box=add(log,'div','zai-start');
      if(!ai.config.enabled){
        add(box,'h3','','连接小知');add(box,'p','','小知默认关闭。连接自己的模型，选择允许使用的资料。授权资料可能发给模型服务。');
        this.btn(box,'配置模型与授权','setup',()=>ai.openSettings());return;
      }
      const ideas=zChatWelcome(this,box);this.refreshPrompts();
      if(ai.config.useMemory)ai.commands().then(items=>{
        if(!box.isConnected||!items.length)return;
        const own=add(ideas,'div','zai-commands');add(own,'strong','','常用指令');
        for(const text of items)this.addPrompt(own,text,text);
      }).catch(()=>{if(box.isConnected)this.status.textContent='常用指令读取失败'});
    }
    if(start)this.btn(log,'查看更早消息','older',()=>this.draw(true));
    for(let i=start;i<this.messages.length;i++){
      const m=this.messages[i];
      const row=m.role==='user'?this.question(log,m.content):add(log,'article','zai-assistant');
      if(zLocalEvents.has(m)){
        if(m.role==='assistant')zLocalEventCard(this,row,m);
        continue;
      }
      if(m.role!=='user'){
        const author=add(row,'small','',m.skill?'小知 · '+m.skill:'小知');
        if(m.noMatch)add(row,'small','zai-no-match','未匹配到笔记 · 以下为通用回答');
        zAIText(row,m.content);
        if(m.sources?.length){
          const refs=add(row,'details','zai-refs');add(refs,'summary','','参考资料 · '+m.sources.length);
          for(const [k,source] of m.sources.entries())this.btn(refs,`[${k+1}] ${source.path} · 第 ${source.line+1} 行${source.reason?' · '+source.reason:''}`,'source',()=>ai.openSource(source));
        }
        if(m.steps?.length&&m.skill==='智能规划'){
          const detail=add(row,'details','zai-refs');add(detail,'summary','','规划过程 · '+m.steps.length+' 步');
          m.steps.forEach((s,i)=>add(detail,'small','zai-agent-steps',`${i+1}. ${s}`));
        }else if(m.steps?.length)add(row,'small','zai-agent-steps',m.steps.join(' · '));
        if(m.memoryLabels?.length)add(row,'small','zai-agent-steps','本轮附带：'+m.memoryLabels.join(' · '));
        if(m.resumePlan&&i===this.messages.length-1&&this.messages[i-1]?.role==='user'&&!m.zxProject&&!m.zxNote){
          this.btn(row,'继续生成','resume-plan',()=>{if(this.messages.at(-1)===m)return this.send(true,m)}).classList.add('mod-cta');
        }
        if(m.zxProject)zRecordCard(add(row,'section','zai-action'),ai,m.zxProject);
        else if(m.projectDraft&&m.agent&&m.scope==='agent'&&!m.skill&&!m.web&&!m.localOnly&&ai.actions.canPropose('project',true)&&m.projectDraft.kind==='project'&&ai.actions.valid(m.projectDraft)){
          zProjectAction(add(row,'section','zai-action'),ai,m.projectDraft,ai.actions.projectKey(m.projectDraft),m);
        }
        else if(m.skill==='智能规划'&&m.proposals?.length&&ai.actions.enabled()&&!zPlannerProjectCard(row,ai,m,this.messages[i-1]))zBatchCard(row,ai,m);
        if(!m.projectDraft&&!m.skill&&!m.localOnly&&!m.noMatch&&!m.web&&!['web','memory','local'].includes(m.scope))ai.actions.render(row,m.content,m.agent===true,m);
        if(m.zxNote)zRecordCard(add(row,'section','zai-action'),ai,m.zxNote);
        if(!row.querySelector(':scope > .zai-action')&&!m.zxProject&&!m.zxNote&&!m.localOnly&&/已.{0,12}预览|预览.{0,8}(?:生成|就绪|确认|创建)|(?:点击|查看|打开|下方|提供).{0,12}预览|"kind"\s*:\s*"project"/.test(m.content)){
          const tip=add(row,'small','zai-preview-missing');tip.setAttribute('role','status');
          const denied=!zAccessWritable(ai.config),project=/项目|目录/.test(m.content);
          tip.textContent='本条回复没有可操作的预览。'+(denied?'当前为只读模式。':project&&!ai.actions.canPropose('project',true)?'请检查小知的笔记、业务资料和写入授权。':'文字说明不代表已创建。请在智能模式下重新生成带具体事项的方案。');
          author.after(tip);
        }
      }
      const mine=m.role==='user',ops=add(row,'div','zai-message-options '+(mine?'zai-question-actions':'zai-more-actions'));
      ops.setAttribute('role','group');ops.setAttribute('aria-label',mine?'提问操作':'回复操作');
      const action=(label,key,path,run)=>{
        if((key==='save'||key==='remember')&&!zAccessWritable(ai.config))return;
        const b=this.btn(ops,label,key,run);b.replaceChildren();zActionIcon(b,path);
      };
      this.copyButton(ops,m.content);
      if(m.resumePlan){
        if(i===this.messages.length-1)action('重新生成','retry','M20 4v6h-6M4 20v-6h6M20 10a8.2 8.2 0 0 0-15-3M4 14a8.2 8.2 0 0 0 15 3',()=>this.send(true));
        continue;
      }
      if(m.scope!=='memory')action(m.scope==='project'?'记入原项目':'记住','remember','M12 5a3 3 0 0 0-6 0 4 4 0 0 0-2.5 6.5A4 4 0 0 0 5 18a3.5 3.5 0 0 0 7 0V5a3 3 0 0 1 6 0 4 4 0 0 1 2.5 6.5A4 4 0 0 1 19 18a3.5 3.5 0 0 1-7 0M6 5q0 2 2 2m10-2q0 2-2 2M8 13q4 0 4-4m4 6q-4 0-4-4M5 18q0-2 2-2m12 2q0-2-2-2',()=>m.scope==='project'?ai.rememberProject(m):ai.remember(m.content));
      if(!mine){
        if(!m.zxNote&&ai.actions.canPropose('note',true))zCaptureAction(ops,ai,m,this.messages[i-1]);
        else if(!m.zxNote)action('存笔记','save','M6 2.5h8l6 6v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM14 3v4a1.5 1.5 0 0 0 1.5 1.5H20M8 12h8M8 16h5',()=>ai.saveNote(m.content));
        if(!m.zxNote&&!m.zxProject&&m.scope!=='memory'&&i===this.messages.length-1&&this.messages[i-1]?.role==='user')action('重新生成','retry','M20 4v6h-6M4 20v-6h6M20 10a8.2 8.2 0 0 0-15-3M4 14a8.2 8.2 0 0 0 15 3',()=>this.send(true));
      }
    }
    const last=log.lastElementChild;
    if(anchor){const target=log.querySelectorAll('article')[anchorIndex-start];if(target)log.scrollTop=target.offsetTop-before}
    else if(last){
      const offset=last.querySelector('.zai-preview-missing')?8:readingOffset??8;
      log.scrollTop=Math.min(log.scrollHeight-log.clientHeight,last.getBoundingClientRect().top-log.getBoundingClientRect().top+log.scrollTop-offset);
    }
    this.previewStrip.reset(last);
  }
  async send(retry=false,resume=null){
    if(this.op||this.closed||this.switching)return;
    if(retry&&(zLocalEvents.has(this.messages.at(-1))||this.messages.at(-1)?.zxNote||this.messages.at(-1)?.zxProject))return;
    if(this.context.localLookup&&retry){this.status.textContent='仅本地模式不重新生成，请直接输入关键词。';return}
    if(this.context.refPage&&this.context.refPage!==this.refPageKey()){this.status.textContent='工作台页面已切换，请重新 @ 引用当前页。';return}
    if(this.context.scope==='note'&&this.context.path){const file=this.ai.app.vault.getAbstractFileByPath(this.context.path);if(file?.extension!=='md'||!this.ai.index.allowed(file.path)){this.status.textContent='文件已变化或不可访问，请重新引用。';return}}
    if(retry&&this.messages.at(-1)?.scope==='project'&&(this.context.scope!=='project'||this.context.path!==this.messages.at(-1).path)){this.status.textContent='请先选回原项目，再重新生成。';return}
    const typed=(retry?this.messages.at(-2)?.content:this.input.value)?.trim();if(!typed){this.status.textContent='请输入问题。';return}
    const change=/^\/?(?:请)?(?:帮我)?(?:修改与延期|批量延期|修改事项|把.{1,55}(?:待办|日程|事项)(?:都|全部|统一|批量)?(?:推迟|延期|顺延))(?:[一二两三四五六七八九十\d]+天)?[。！]?$/.test(typed);
    if(change&&!retry&&!this.topic?.selected&&!this.manualScope&&!this.context.localLookup&&this.context.scope==='agent'){
      if(!zAccessWritable(this.ai.config)||!this.ai.actions.enabled()){this.status.textContent='修改事项需要可写模式和业务资料授权。';return}
      this.input.value='';this.status.textContent='';this.closeMenu();zChangePanel(this.ai,this.root.ownerDocument,typed);return;
    }
    if(typed.startsWith('/帮我安排')&&(retry||this.topic?.selected)){this.status.textContent='请直接输入安排，不附带引用或重新生成。';return}
    if(!retry&&this.topic?.selected&&/^\/智能规划/.test(typed)){this.status.textContent='请先取消引用，再开始智能规划。';return}
    if(!retry&&this.topic?.selected&&/^\/本地查找/.test(typed)){this.status.textContent='本地查找不附带引用，请先取消引用。';return}
    if(!retry&&this.topic?.selected&&!this.topic.allowed()){this.clearTopic();this.status.textContent='授权已变化，请核对草稿后再发送。';return}
    const text=!retry&&this.topic?.selected?`小知刚才说：「${this.topic.text}」\n${typed}`:typed;
    if(text.length>this.input.maxLength){this.status.textContent='加上引用后消息过长，请缩短内容或取消引用。';return}
    const past=retry?this.messages.slice(0,-2):this.messages.slice(),op=this.op=new AbortController(),{signal}=op;
    const compact=!!this.root.closest('.is-compact'),input=this.input,original=input.value;
    const restore=()=>{if(compact&&!retry&&!input.value)input.value=original};
    if(compact&&!retry){input.value='';signal.addEventListener('abort',restore,{once:true})}
    let answered=false;
    this.busy(true);this.syncFace(zChatMood(text)==='concerned'?'concerned':'thinking');this.status.textContent='正在本机准备…';
    try{
      const quoted=retry?text.startsWith('小知刚才说：「'):!!this.topic?.selected;
      const voice=!retry&&quoted&&this.topic?.handled?this.topic:null;
      if(!retry&&!quoted&&!signal.aborted&&await zAssistantTurn(this,text,signal)){
        if(signal.aborted||this.closed)return;
        answered=true;if(!compact)input.value='';this.status.textContent='';this.draw();return;
      }
      if(signal.aborted||this.closed)return;
      const history=past.filter(m=>!zLocalEvents.has(m)).slice(-12).map(({zxProject,zxNote,projectDraft,resumePlan,...turn})=>turn);
      if(resume&&(resume!==this.messages.at(-1)||resume.grant!==this.ai.historyGrant()||!this.ai.hasReadConsent()||this.context.scope!=='agent'))throw Error('请检查授权并切回智能自动模式，或重新规划。');
      const draft=await this.ai.prepare(text,{...this.context,history,manualScope:!!this.manualScope,quoted},signal);
      if(resume){
        const state=this.ai.drafts.get(draft);
        if(!state?.planner||state.planner.q!==resume.resumePlan.goal)throw Error('规划目标已变化，请重新生成。');
        state.resumePlan=resume.resumePlan;
      }
      const {skill,recall,lookup}=this.ai.drafts?.get(draft)||{};
      if(this.context.localLookup&&!lookup)throw Error('本地查找未就绪，未发送。');
      if(signal.aborted)return;
      if(!await this.ai.approveDirect(draft,signal)){if(!signal.aborted)this.status.textContent='已取消，未发送';return}
      if(signal.aborted)return;
      if(voice&&(voice!==this.topic||!voice.allowed()))throw Error('话题已变化，未发送。请核对后重试。');
      // Render outside messages: neither the question nor the report belongs in later context.
      if(lookup){
        const result=await this.ai.send(draft,{signal});if(signal.aborted)return;
        answered=true;if(!compact&&!retry)input.value='';this.status.textContent='';
        this.log.querySelector('.zai-start')?.remove();this.log.querySelector('.zai-local-results')?.remove();
        const row=add(this.log,'article','zai-assistant zai-local-results');
        add(row,'small','','本地查找 · 不发给模型，不保存对话');add(row,'div','zai-line',result.content);
        for(const s of result.sources||[])this.btn(row,`${s.path} · 第 ${s.line+1} 行`,'source',()=>this.ai.openSource(s));
        row.scrollIntoView({block:'nearest'});return;
      }
      if(draft.scope==='health'){
        const result=await this.ai.send(draft,{signal});
        if(signal.aborted)return;
        answered=true;this.clearTopic();if(!compact&&!retry)input.value='';this.status.textContent='';
        this.log.querySelector('.zai-start')?.remove();this.log.querySelector('.zai-health')?.remove();
        const row=add(this.log,'article','zai-assistant zai-health');
        add(row,'small','','小知 · 仅本机，不保存对话');
        zAIText(row,result.content);this.btn(row,'数据健康中心','open-health',()=>this.openHealth());
        this.log.scrollTop=this.log.scrollHeight;return;
      }
      this.log.querySelector('.zai-health')?.remove();
      this.root.classList.add('zai-thinking');this.status.textContent=draft.noMatch?'未匹配到笔记，正在生成通用回答…':'正在生成…';
      this.log.querySelector('.zai-start')?.remove();
      const older=this.log.querySelector('[data-zai-action=older]');if(older)older.disabled=true;
      if(retry)this.log.querySelector('article.zai-assistant:last-child')?.remove();
      else{
        this.log.querySelector('[data-zai-action=retry]')?.remove();
        const sent=this.question(this.log,text),ops=add(sent,'div','zai-message-options zai-question-actions');this.copyButton(ops,text);
      }
      const live=add(this.log,'article','zai-assistant zai-writing');
      const name=add(live,'small','','小知'),dots=add(name,'span','zai-writing-dots');
      dots.setAttribute('role','status');dots.setAttribute('aria-label','正在生成回答');
      for(let i=0;i<3;i++)add(dots,'i');
      const stream=zStreamText(live,this.log,signal);
      let result;
      const progress=add(live,'small','zai-agent-steps');
      try{result=await this.ai.send(draft,{signal,onDelta:stream.onDelta,onProgress:label=>{
        if(signal.aborted)return;
        this.status.textContent=label;progress.textContent=label;
      }})}
      finally{stream.dispose()}
      if(signal.aborted)return;
      const route={scope:draft.scope,localOnly:!!this.manualScope&&this.scope.value==='none',path:draft.path,grant:this.ai.historyGrant?.(),...(draft.scope==='web'?{web:true}:{})};
      if(skill){route.skill=skill.name;result.steps=[...skill.steps,...(result.steps||[])]}
      if(recall?.labels.length)result.memoryLabels=recall.labels;
      const readingOffset=stream.position();
      voice?.handled();
      this.messages=[...past,{role:'user',content:text,...route},{role:'assistant',...result,...route}].slice(-40);answered=true;this.clearTopic();if(!compact&&!retry)input.value='';this.status.textContent='';this.draw(false,readingOffset);
      if(this.ai.config.history){this.id=this.ai.store.save(this.id,this.messages.filter(m=>!zLocalEvents.has(m)));this.ai.selectChat(this.id)}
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
