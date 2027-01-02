(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(value,label)=>{if(!value)throw Error(label)};
  await ai.configure({...ai.config,enabled:true,accessMode:'custom',allowVault:true,allowBusiness:true,allowWrites:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const config={...ai.config,accessMode:'read',allowVault:true,allowBusiness:true,allowWrites:true};
  const test=Object.create(ai);Object.defineProperty(test,'config',{value:config});
  test.actions=new ZAIActions(test);test.historyGrant=()=>'fixture';test.hasReadConsent=()=>true;
  const host=add(document.body,'div','zxob'),actions=test.actions,rev=()=>plan.store.revision,base=rev();
  const todo={kind:'todo',title:'权限测试新增待办',due:''},event={kind:'event',title:'权限测试日程',start:'2099-01-01T10:00',end:'2099-01-01T11:00'};
  const note={kind:'note',mode:'create',path:'权限测试.md',content:'示例'},project={kind:'project',parent:'',name:'权限测试',info:'资料',plan:'规划'};
  const render=item=>{host.replaceChildren();actions.render(host,'```json\n'+JSON.stringify(item)+'\n```',true);return host.querySelector('.zai-preview')};
  const m={scope:'business',grant:'fixture',proposals:[{title:'权限测试批处理',date:'',time:''}]};
  try{
    ok((await actions.context('今天',{scope:'business'})).includes('知行业务资料')&&actions.noteEnabled(),'read queries');
    const prompt=actions.instructions()+zAgentPrompt(config);ok(prompt.includes('只读')&&!prompt.includes('"kind"'),'read prompt');
    for(const item of [todo,event,note,project])ok(!render(item),'read proposal '+item.kind);
    zBatchCard(host,test,m);ok(!host.querySelector('.zai-batch'),'restored batch');
    ok(!zIntentProposals(test,JSON.stringify({items:[todo]})),'intent parser');
    let sent=false;test.provider={chat:async()=>{sent=true}};
    await zReviewIntentTurn({ai:test},'/帮我安排 明天看书');ok(!sent,'read intent request');
    for(const item of [todo,event,note,project]){
      config.accessMode='full';const preview=render(item);ok(preview,'full preview '+item.kind);preview.click();
      const form=item.kind==='project'?document.querySelector('.zai-sheet-layer'):host;
      const save=form.querySelector('.zai-buttons .mod-cta');ok(save&&rev()===base,'explicit confirmation');
      config.accessMode='read';await save.onclick();ok(form.querySelector('[role=status]').textContent.includes('授权')&&rev()===base,'revoked '+item.kind);
      form.querySelector('.zai-sheet-close')?.click();
    }
    config.accessMode='full';host.replaceChildren();zBatchCard(host,test,m);
    const card=host.querySelector('.zai-batch');card.open=true;card.ontoggle();card.querySelector('.zb-all').click();
    const submit=card.querySelector('.zb-submit');test.review=async()=>{config.accessMode='read';return true};
    await submit.onclick();ok(rev()===base&&config.accessMode==='read','revoked during batch review');
    config.accessMode='full';test.review=async()=>true;await submit.onclick();ok(rev()===base+1,'confirmed batch: '+card.textContent);
    const undo=card.querySelector('.zb-undo');test.review=async()=>{config.accessMode='read';return true};
    await undo.onclick();ok(rev()===base+1&&config.accessMode==='read','revoked during undo');
    config.accessMode='standard';test.review=async()=>true;await undo.onclick();ok(rev()===base+2,'confirmed undo: '+card.textContent);
    return {readQueries:true,readPrompt:true,blockedProposals:4,fullRequiresConfirmation:true,batch:true,undo:true};
  }finally{actions.dispose();host.remove()}
})()
