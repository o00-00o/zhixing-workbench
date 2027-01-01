(async()=>{
  const {ai}=plugin,ok=(x,label)=>{if(!x)throw Error(label)},doc=document;
  const base={enabled:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture',exclude:['私人']};
  const before=zAIConfig({...base,autoFolder:true,allowVault:false,allowBusiness:false});
  ok(before.accessMode==='custom'&&before.autoFolder&&!before.allowBusiness&&!before.allowVault,'legacy');
  ok(zAIConfig().accessMode==='standard'&&!zAIConfig().enabled,'defaults');
  const hosts=[1,2].map(()=>add(doc.body,'div','zxob')),real=Date.now;
  await ai.configure({...base,accessMode:'standard'});
  const [a,b]=hosts.map(host=>ai.attach(host)),day='2027-01-02';let now=Date.parse(day+'T15:00:00+08:00'),reviews=0;
  const choose=(m,t)=>zSwitchAccess(a,m,t),mode=(c,m)=>ok(zAccessMode(c)===m,'expected '+m+' got '+zAccessMode(c));
  let net=0;ai.prepare=async()=>{net++;throw Error('ordinary')};
  const vault=ai.app.vault,tree=new Map();vault.getAbstractFileByPath=vault.getAbstractFileByPathInsensitive=p=>tree.get(p);
  vault.create=async(path,body)=>{const file={path,body,extension:'md',stat:{mtime:1,size:body.length}};tree.set(path,file);return file};
  vault.process=async(file,fn)=>{file.body=fn(file.body);file.stat.mtime++};
  const send=async t=>{a.input.value=t;await a.send();return a.messages.at(-1)?.content};
  try{
    Date.now=()=>now;
    a.showScopes();ok(!a.menu.querySelector('[data-zai-action=change],[data-zai-action=references],[data-zai-action=planner],[data-zai-action=intent-review]')&&a.menu.querySelector('[data-zai-action=attachment]')&&!a.menu.querySelector('svg'),'text only menu');a.closeMenu();
    const goal='结合我的 AI 学习笔记和未来两周的空闲时间，排个实践计划';
    ok(zPlannerIntent(goal,'agent',false)&&!zPlannerIntent(goal,'agent',true)&&!zNaturalSchedule(goal)&&!zNaturalSchedule('如果明天开会，之后还要加班吗？'),'planning route');
    await send('批量延期');ok(doc.querySelector('dialog.zchange[open]')&&!net,'change command');ai.cancelDialog();
    ai.review=async()=>false;ok(!await choose('full','always'),'cancel');mode(a,'standard');
    ai.review=async()=>{reviews++;return true};
    a.input.value='未发的草稿';await choose('full','chat');mode(a,'full');mode(b,'standard');
    ok(a.input.value==='未发的草稿'&&ai.app.loadLocalStorage(zAIConfigKey).accessMode==='standard','draft or persisted chat');
    await send('新建笔记：心得\n第一条');await send('追加笔记：心得\n第二条');
    ok(tree.get('心得.md')?.body.includes('第二条')&&reviews===1,'literal note '+a.log.textContent);
    await send('新建笔记：私人/心得\n不可见');await send('新建笔记：心得\n不覆盖');ok(tree.size===1&&!tree.get('心得.md').body.includes('不覆盖'),'excluded');
    a.switchTo();mode(a,'standard');await choose('full','day');mode(a,'full');mode(b,'full');
    const stored=ai.app.loadLocalStorage(zAIConfigKey);ok(stored.accessMode==='standard'&&!stored.accessDay&&!stored.autoEvent,'day persisted base');
    now+=9*3600000;mode(a,'standard');ok(!zAIConfig(stored).accessDay,'day ended');
    await choose('full','always');mode(b,'full');ok(ai.config.autoFolder&&ai.config.autoTodo&&!ai.config.allowWeb&&!ai.hasReadConsent(),'separate consent');
    await choose('read','always');mode(b,'read');ok(!ai.config.autoTodo&&!ai.config.allowWrites&&ai.config.exclude.includes('私人'),'downgrade');
    const n=reviews;await send('新建笔记：不应产生\n不应写入');ok(tree.size===1&&reviews===n&&!net,'read only');
    for(const fn of [()=>ai.store.saveNote('不保存'),()=>ai.store.remember('不保存'),()=>ai.store.edit('memory')]){
      let blocked=false;try{await fn()}catch(e){blocked=e.message.includes('只读')}ok(blocked,'memory guard');
    }
    return {migration:true,isolated:true,expiry:true,permanent:true,notes:true,scope:true,memory:true};
  }finally{Date.now=real;for(const chat of [a,b])ai.detach(chat);hosts.forEach(host=>host.remove())}
})()
