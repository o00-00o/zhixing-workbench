/** A distant ridge and two ripples frame the buddy without covering its eyes. */
function zWelcomeLandscape(parent){
  const node=(host,tag,attrs)=>{
    const el=parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    host.append(el);return el;
  };
  const svg=node(parent,'svg',{viewBox:'0 0 400 88','aria-hidden':'true',focusable:'false',class:'zai-welcome-hills',fill:'none',stroke:'currentColor','stroke-linecap':'round'});
  node(svg,'path',{d:'M4 61C50 63 73 22 100 37S139 60 164 61M235 60C270 58 284 18 311 29S354 60 396 57',opacity:'.23'});
  node(svg,'path',{d:'M22 64C52 64 77 45 99 51S137 71 182 68M218 68C276 69 293 46 321 47S356 61 382 62',opacity:'.42'});
  node(svg,'path',{d:'M78 72H130M160 78Q200 73 240 78M187 83H213M268 73H306M316 73H324',opacity:'.28'});
  node(svg,'circle',{cx:126,cy:26,r:7,fill:'currentColor',stroke:'none',opacity:'.18'});
  node(svg,'path',{d:'M248 22q5 -2 8 2q2 -5 8 -6M264 32q3 -2 6 1q1 -4 5 -4',opacity:'.45'});
  zBuddyFace(parent).classList.add('zai-welcome-mark');
}

/** Build the new-chat welcome panel without reading vault content. */
function zChatWelcome(chat,box){
  const hour=Number(chinaStamp(Date.now()).slice(11,13));
  const greeting=hour<5?'夜深了':hour<11?'早上好':hour<13?'中午好':hour<18?'下午好':'晚上好';
  const ideas=add(box,'section','zai-ideas');
  ideas.setAttribute('aria-label','小知对话建议');
  const hero=add(ideas,'div','zai-welcome-hero');
  zWelcomeLandscape(add(hero,'div','zai-welcome-scene'));
  add(hero,'h3','',greeting+'，想聊点什么？');
  const quick=add(box,'div','zai-quick-ask');
  add(quick,'strong','',chat.scope.value==='vault'?'从笔记里找找线索':'聊聊你的计划、问题或灵感');
  add(quick,'span','',chat.scopeHint.textContent);
  const title=add(ideas,'div','zai-welcome-section-title');
  add(title,'span','','试着问小知');
  const rotate=chat.btn(title,'换一组','rotate-prompts',()=>chat.refreshPrompts(true));
  zActionIcon(rotate,'M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6');
  add(ideas,'div','zai-prompts').setAttribute('aria-live','polite');
  return ideas;
}
