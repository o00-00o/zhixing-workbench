(async()=>{
  const ai=plugin.ai,plan=plugin.plan,ok=(v,msg)=>{if(!v)throw Error(msg)};
  await ai.configure({...ai.config,enabled:true,accessMode:'custom',allowBusiness:true,autoEvent:true,autoTodo:true});
  const rows=()=>ai.app.loadLocalStorage(zAccessLogKey),find=id=>plan.store.rows.find(r=>r.id===id);
  let box;
  const open=()=>box=zOpenAccessLog(ai,document),undo=()=>box.querySelector('.zaccess-undo');
  const click=text=>{const b=[...box.querySelectorAll('button')].find(x=>x.textContent===text);ok(b,text+': '+box.textContent);b.click()};
  const save=input=>find(plan.save(input).id);
  try{
    const title='不可写入记录的标题',row=save({kind:'todo',title});
    zAccessRecord(ai,'todo',{row});
    for(const kind of ['note','folder','quick','project','batch'])zAccessRecord(ai,kind,{row});
    ok(rows().every(x=>Object.keys(x).sort().join(',')==='kind,result,time'&&x.result==='success')&&!JSON.stringify(rows()).includes(row.id),'anonymous projection');
    open();ok(!box.textContent.includes(title)&&box.querySelectorAll('.zaccess-undo').length===1,'file operations display only');
    click('核对并撤销');ok(box.textContent.includes(title),'confirm target');click('取消');ok(find(row.id).state==='local','cancel');
    click('核对并撤销');save({...row,title:'后续编辑'});click('确认撤销');
    ok(find(row.id).title==='后续编辑'&&find(row.id).state==='local'&&!undo(),'stale confirmation');
    const todo=save({kind:'todo',title:'测试回收站'});zAccessRecord(ai,'todo',{row:todo});open();
    click('核对并撤销');click('确认撤销');ok(find(todo.id).state==='deleted'&&rows()[0].kind==='undo','recycle only');
    const previous=save({kind:'todo',title:'恢复待办',status:'进行中'}),done=save({...previous,done:true,status:'已完成'});
    zAccessRecord(ai,'done',{row:done,previous});open();click('核对并撤销');click('确认撤销');
    ok(find(done.id).status==='进行中'&&!find(done.id).done,'restore status');
    const day=chinaStamp(Date.now()+86400000).slice(0,10),event=save({kind:'event',title:'原时段',start:day+'T10:00',end:day+'T11:00'});
    const adjusted=save({...event,start:day+'T14:00',end:day+'T15:00'});
    zAccessRecord(ai,'adjust',{row:adjusted,previous:event});open();click('核对并撤销');
    const conflict=save({kind:'event',title:'占用',start:event.start,end:event.end});click('确认撤销');
    ok(find(event.id).start===adjusted.start&&!undo(),'recheck overlap');plan.remove(conflict);open();click('核对并撤销');click('确认撤销');
    ok(find(event.id).start===event.start,'restore time');
    const last=save({kind:'todo',title:'权限测试'});zAccessRecord(ai,'todo',{row:last});open();click('核对并撤销');
    const config=ai.config;ai.config={...config,accessMode:'read'};click('确认撤销');ok(find(last.id).state==='local'&&!undo(),'read only');
    ai.config={...config};open();ok(!undo(),'config replaced');
    for(let i=0;i<83;i++)zAccessRecord(ai,'note',{row:last});
    ok(rows().length===80&&rows().every(x=>x.kind==='note'),'bounded');
    zAccessRecord({app:{loadLocalStorage(){throw Error('offline')}}},'todo',{row:last});
    open();click('清空记录');click('确认清空');ok(!rows().length&&!undo()&&find(last.id).state==='local','clear log only');
    return {anonymous:true,stale:true,undo:true,conflict:true,permissions:true,bounded:true,clear:true};
  }finally{ai.cancelDialog?.()}
})()
