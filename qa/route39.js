(async()=>{
  const {ai}=plugin,ok=(x,label)=>{if(!x)throw Error(label)};
  const q='我计划做新媒体，希望小知帮我出一个近一个月的日程和项目相关的安排';
  await ai.configure({enabled:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  ai.hasReadConsent=()=>true;
  const host=add(document.body,'div','zxob'),chat=ai.attach(host);
  let calls=0;
  ai.provider.chat=async(c,messages)=>{
    calls++;
    const data=JSON.parse(messages[1].content);
    if(data.allowed)return JSON.stringify({steps:[{op:'slots'}]});
    const {slots,first,last}=data.material.schedule;
    ok(Date.parse(last)-Date.parse(first)===29*86400000,'wrong date range');
    return JSON.stringify({name:'新媒体运营',info:'完成选题、发布与复盘。',items:slots.flatMap(s=>[{action:'拍摄 '+s.id,slot:s.id},{action:'复盘 '+s.id,dueSlot:s.id}])});
  };
  ok(!zPlannerIntent(q,'none',false)&&!zPlannerIntent(q,'agent',true),'scope');
  chat.input.value=q;await chat.send();
  const reply=chat.messages.at(-1),preview=()=>chat.log.querySelector('.zai-preview');
  ok(reply?.skill==='智能规划'&&calls===2&&preview(),'missing entry '+chat.status.textContent+' '+reply?.content?.slice(0,120));
  ok(reply.proposals.length===60&&!chat.log.querySelector('.zai-batch'),'not a single combined project');
  chat.messages=zAIHistoryMessages(chat.messages);chat.draw();preview().click();
  const box=chat.log.querySelector('.zai-project-write');
  ok(box.querySelectorAll('textarea')[1].value.includes('拍摄 S30')&&box.querySelectorAll('input')[1].value==='新媒体运营','plan preview');
  const rows=box.querySelectorAll('.zai-project-item');
  ok(rows.length===60&&rows[1].querySelector('select').value==='todo'&&rows[1].querySelector('[type=date]').value===rows[0].querySelector('[type=date]').value,'linked dates');
  ai.hasReadConsent=()=>false;await box.querySelector('.mod-cta').onclick();ok(box.querySelector('[role=status]').textContent.includes('授权'),'revoked');
  const tree=new Map(),vault=ai.app.vault;
  vault.getAbstractFileByPath=vault.getAbstractFileByPathInsensitive=path=>tree.get(path);
  vault.createFolder=async path=>tree.set(path,{path,children:[]});
  vault.create=async(path,text)=>tree.set(path,{path,text});
  ai.hasReadConsent=()=>true;chat.draw();preview().click();
  const form=chat.log.querySelector('.zai-project-write');form.querySelector('input').value='创作/运营';
  await form.querySelector('.mod-cta').onclick();
  const root='创作/运营/新媒体运营';
  ok(tree.get(root+'/项目资料.md')?.text.includes('完成选题')&&tree.get(root+'/项目规划.md')?.text.includes('拍摄 S30')&&plugin.plan.items().filter(r=>r.project===root).length===60,'confirm '+form.querySelector('[role=status]').textContent);
  ai.hasReadConsent=()=>true;chat.messages[0].content='结合日程规划学习路线';chat.draw();ok(chat.log.querySelector('.zai-batch')&&!preview(),'ordinary planner');
  return {natural:true,days:30,rows:rows.length,restored:true,revoked:true,confirmed:true,ordinary:true};
})()
