(async()=>{
  const {ai}=plugin,ok=(x,t)=>{if(!x)throw Error(t)};
  await ai.configure({enabled:true,history:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  ai.hasReadConsent=()=>true;
  const chat=ai.attach(add(document.body,'div','zxob')),calls=[],revision=plugin.plan.store.revision;
  ai.provider.chat=async(c,m)=>{
    const data=JSON.parse(m[1].content);if(data.allowed)return '{"steps":[{"op":"slots"}]}';
    const slots=data.material.schedule.slots,id=slots[0].id;calls.push(id);
    if(id==='S1'&&calls.length===1)throw Error('回答已达模型长度限制，请缩短请求。');
    if(id==='S15'&&calls.length<=5)return '{"items":[{"action":"截断';
    return JSON.stringify({name:'月度运营',info:'测试',items:slots.flatMap(s=>[{action:'发布 '+s.id,slot:s.id},{action:'复盘 '+s.id,dueSlot:s.id}])});
  };
  chat.input.value='帮我规划一个月的新媒体项目，每天安排日程和待办';await chat.send();
  const button=()=>chat.log.querySelector('[data-zai-action=resume-plan]');
  ok(button()&&calls.join()==='S1,S1,S8,S15,S15'&&!chat.log.querySelector('.zai-preview,.zai-batch'),'incomplete '+calls+' '+chat.status.textContent);
  const saved=ai.store.list({id:chat.id})[0];ok(saved.messages[1].resumePlan.parts.length===2,'local checkpoint');chat.switchTo(saved);
  ai.hasReadConsent=()=>false;await button().onclick();ok(calls.length===5,'revoked');ai.hasReadConsent=()=>true;
  await button().onclick();ok(calls.join()==='S1,S1,S8,S15,S15,S15,S22,S29'&&!button()&&chat.messages.at(-1).proposals?.length===60,'resume '+calls+' '+chat.status.textContent);
  ok(chat.log.querySelectorAll('.zai-preview').length===1&&plugin.plan.store.revision===revision,'no automatic write');
  const project={kind:'project',name:'项目实验',parent:'',info:'资料',plan:'具体步骤'.repeat(5000)};
  let count=0;ai.provider.agent=async()=>({content:++count===1?'```json\n{"kind":"project","name":"缺失':'方案如下\n```json\n'+JSON.stringify(project)+'\n```'});
  chat.input.value='请创建项目实验，包含项目资料和规划';await chat.send();
  const last=ai.store.list({id:chat.id})[0].messages.at(-1);
  ok(count===2&&last.projectDraft?.plan===project.plan&&!last.content.includes('```')&&chat.log.lastElementChild.querySelector('.zai-preview'),'agent retry '+count+' '+chat.status.textContent);
  return {limitRetry:true,resume:true,revoke:true,singlePreview:true,history20000:true};
})()
