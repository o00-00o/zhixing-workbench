/** Build the new-chat welcome panel without reading vault content. */
function zChatWelcome(chat,box){
  const stamp=chinaStamp(Date.now()),hour=Number(stamp.slice(11,13));
  const greeting=hour<5?'夜深了':hour<11?'早上好':hour<13?'中午好':hour<18?'下午好':'晚上好';
  const ideas=add(box,'section','zai-ideas');
  ideas.setAttribute('aria-label','小知对话建议');
  const hero=add(ideas,'div','zai-welcome-hero');
  zBuddyFace(hero).classList.add('zai-welcome-mark');
  const words=add(hero,'div','zai-welcome-copy');
  add(words,'span','zai-welcome-time',stamp.slice(5,7).replace(/^0/,'')+' 月 '+Number(stamp.slice(8,10))+' 日  ·  星期'+'日一二三四五六'[new Date(stamp.slice(0,10)).getUTCDay()]);
  add(words,'h3','',greeting+'，想聊点什么？');
  const quick=add(box,'div','zai-quick-ask');
  add(quick,'strong','',chat.scope.value==='vault'?'从笔记里找找线索':'聊聊你的计划、问题或灵感');
  add(quick,'span','',chat.scopeHint.textContent);
  add(ideas,'div','zai-welcome-section-title','试着问小知');
  add(ideas,'div','zai-prompts');
  return ideas;
}
