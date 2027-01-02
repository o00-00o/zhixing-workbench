(async()=>{
 const {ai}=plugin,ok=(x,t)=>{if(!x)throw Error(t)};
 await ai.configure({enabled:true,history:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});ai.hasReadConsent=()=>true;
 const chat=ai.attach(add(document.body,'div','zxob')),grant=ai.historyGrant(),question={role:'user',content:'帮我规划新媒体项目和待办日程',scope:'agent',grant};
 const data={kind:'project',name:'拍摄计划',parent:'',info:'规划拍摄',plan:'整理选题',items:[]};
 const reply={role:'assistant',agent:true,scope:'agent',grant,content:'已生成预览。\n\n'+'每周复盘拍摄进度。\n\n'.repeat(100)+'```json\n'+JSON.stringify(data)+'\n```'};
  chat.root.parentElement.style.cssText='position:fixed;inset:0;height:100dvh;width:100vw;overflow:hidden;z-index:100';
  chat.messages=zAIHistoryMessages([question,reply]);chat.draw(false,-900);
  const p=chat.log.querySelector('.zai-preview'),log=chat.log.getBoundingClientRect(),bar=chat.root.querySelector('.zai-preview-strip');ok(p&&p.innerText.includes('打开创建预览'),'history preview');
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  await frame();ok(p.getBoundingClientRect().top>=log.bottom&&!bar.hidden&&bar.offsetHeight===42&&bar.getBoundingClientRect().bottom<=chat.input.getBoundingClientRect().top,'long reply shortcut '+JSON.stringify([bar.getBoundingClientRect(),chat.input.getBoundingClientRect(),log]));
  bar.click();ok(document.querySelector('.zai-project-write'),'open');document.querySelector('.zai-sheet-close').click();await frame();ok(!bar.hidden,'closed draft');
  chat.log.scrollTop=chat.log.scrollHeight;await frame();ok(bar.hidden,'card visible');chat.log.scrollTop=0;await frame();ok(!bar.hidden,'back to top');
  chat.history();ok(bar.hidden,'history');chat.draw();chat.busy(true);ok(bar.hidden,'generation');chat.busy(false);
  chat.messages.push(question,{role:'assistant',content:'晚安'});chat.draw();ok(bar.hidden&&chat.log.contains(chat.log.querySelector('.zai-preview')),'old preview only');
  chat.messages=[{...question,content:'规划待办'}, {...reply,skill:'智能规划',content:'讨论选题和本月安排。\n\n'.repeat(100),proposals:[{title:'写脚本',date:'',time:''}]}];chat.draw();ok(!bar.hidden,'batch shortcut');bar.click();await frame();ok(chat.log.querySelector('.zai-batch').open&&bar.hidden,'batch expanded');
  chat.messages=[question,{...reply,content:'已为你生成了预览，请点击查看。'}];chat.draw();ok(bar.hidden&&chat.log.querySelector('.zai-preview-missing')&&!chat.log.querySelector('.zai-preview'),'no ghost preview');
 chat.messages=[question,{...reply,content:'今天聊聊视频选题。'}];chat.draw();ok(!chat.log.querySelector('.zai-preview-missing'),'ordinary response');
  chat.messages=[question,{...reply,grant:'obsolete'}];chat.draw();chat.log.querySelector('.zai-preview')?.click();ok(!document.querySelector('.zai-project-write'),'no stale grant');return {history:true,strip:true,scroll:true,missing:true,ordinary:true,stale:true};
})()
