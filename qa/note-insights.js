(async()=>{
  const ai=plugin.ai,vault=plugin.app.vault,ok=(value,message)=>{if(!value)throw Error(message)};
  const content='我喜欢上午写方案。',mtime=Date.now();
  const file=Object.assign(Object.create(TFile.prototype),{
    path:'学习/我的笔记.md',name:'我的笔记.md',basename:'我的笔记',extension:'md',
    stat:{ctime:mtime,mtime,size:new TextEncoder().encode(content).length}
  });
  vault.getMarkdownFiles=()=>[file];
  vault.getAbstractFileByPath=path=>path===file.path?file:null;
  vault.read=async source=>{ok(source===file,'unexpected note read');return content};
  await ai.configure({...ai.config,enabled:true,allowVault:true,useMemory:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  await ai.editMemory();
  const find=selector=>{
    const element=document.querySelector('.zai-insights')?.querySelector(selector);
    ok(element,'missing insight control: '+selector);return element;
  };
  const select=find('select');
  const note=[...select.options].find(option=>option.value===file.path||option.textContent.includes(file.basename));
  ok(note,'note missing from picker');select.value=note.value;await select.onchange();
  await find('.zi-scan').onclick();
  const recall=()=>zInsightRecall(ai,'帮我写方案');
  const text=find('.zi-text'),key=find('.zi-key');
  ok(text.value.includes('上午写方案'),'scan did not suggest the source preference');
  ok(!recall().text,'unconfirmed suggestion recalled');
  text.value='我喜欢下午写方案。';key.value='方案';
  for(const input of [text,key])input.dispatchEvent(new Event('input',{bubbles:true}));
  await find('.zi-save').onclick();
  const saved=recall();
  ok(saved.valid()===true&&saved.text.includes('下午写方案')&&!saved.text.includes('上午写方案'),'expected edited preference only');
  ok(!zInsightRecall(ai,'明天天气怎么样？').text,'unrelated question recalled preference');
  const box=document.querySelector('.zai-memory');ok(box.scrollWidth<=box.clientWidth+2,'memory dialog overflow');
  await saved.verify();
  const read=vault.read;vault.read=async()=>content.replace('上午','中午');
  let rejected=false;try{await saved.verify()}catch{rejected=true}finally{vault.read=read}
  ok(rejected,'same-size source replacement');
  const path=file.path;file.path='学习/改名.md';ok(!recall().text&&!saved.valid(),'renamed source');file.path=path;
  const lookup=vault.getAbstractFileByPath;vault.getAbstractFileByPath=()=>null;ok(!recall().text&&!saved.valid(),'deleted source');vault.getAbstractFileByPath=lookup;
  const allowed=ai.index.allowed;ai.index.allowed=()=>false;ok(!recall().text&&!saved.valid(),'excluded source');ai.index.allowed=allowed;
  ai.review=async()=>true;
  let payload='';ai.provider.agent=async(c,messages)=>{payload=JSON.stringify(messages);return {content:'已收到'}};
  const signal=new AbortController().signal;
  const draft=await ai.prepare('根据我的偏好帮我安排写方案的时间',{scope:'agent'},signal);
  ok(draft.scope==='agent'&&await ai.approveDirect(draft,signal),'agent approval '+draft.scope);
  await ai.send(draft,{signal});
  ok(payload.includes('下午写方案')&&!payload.includes('上午写方案')&&!payload.includes(file.path),'agent payload');
  file.stat.mtime+=2000;
  ok(saved.valid()===false,'source change did not invalidate prior recall');
  // Restore the source so stale-note filtering cannot mask a failed deletion.
  file.stat.mtime=mtime;
  const forget=find('.zi-forget'),label=forget.textContent;
  await forget.onclick();
  ok(find('.zi-forget').textContent!==label&&recall().text.includes('下午写方案'),'first click must ask for confirmation without deleting');
  await find('.zi-forget').onclick();
  ok(!recall().text,'confirmed deletion still recalled preference');
  return {scan:true,edited:true,relevantOnly:true,sourceInvalidated:true,confirmedForget:true,rename:true,deleted:true,excluded:true,contentMismatch:true,agentPayload:true};
})()
