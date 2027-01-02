(async()=>{
 const {ai}=plugin,ok=(x,t)=>{if(!x)throw Error(t)};
 await ai.configure({enabled:true,history:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});ai.hasReadConsent=()=>true;
 const chat=ai.attach(add(document.body,'div','zxob')),grant=ai.historyGrant(),question={role:'user',content:'帮我规划新媒体项目和待办日程',scope:'agent',grant};
 const data={kind:'project',name:'拍摄计划',parent:'',info:'规划拍摄',plan:'整理选题',items:[]};
 const reply={role:'assistant',agent:true,scope:'agent',grant,content:'已生成预览。\n\n'+'每周复盘拍摄进度。\n\n'.repeat(100)+'```json\n'+JSON.stringify(data)+'\n```'};
 chat.messages=zAIHistoryMessages([question,reply]);chat.draw(false,-900);
 const p=chat.log.querySelector('.zai-preview'),log=chat.log.getBoundingClientRect();ok(p&&p.innerText.includes('打开创建预览'),'history preview');const rect=p.getBoundingClientRect();ok(rect.top>=log.top-1&&rect.top<log.bottom&&rect.width>0,'visible '+JSON.stringify([log,rect]));p.click();ok(document.querySelector('.zai-project-write'),'open');document.querySelector('.zai-sheet-close').click();
 chat.messages=[question,{...reply,content:'已为你生成了预览，请点击查看。'}];chat.draw();ok(chat.log.querySelector('.zai-preview-missing')&&!chat.log.querySelector('.zai-preview'),'no ghost preview');
 chat.messages=[question,{...reply,content:'今天聊聊视频选题。'}];chat.draw();ok(!chat.log.querySelector('.zai-preview-missing'),'ordinary response');
 chat.messages=[question,{...reply,grant:'obsolete'}];chat.draw();chat.log.querySelector('.zai-preview')?.click();ok(!document.querySelector('.zai-project-write'),'no stale grant');return {history:true,top:true,missing:true,ordinary:true,stale:true};
})()
