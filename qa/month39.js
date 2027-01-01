(async()=>{
  const ok=(x,label)=>{if(!x)throw Error(label)};
  ok(location.hostname==='127.0.0.1'&&Array.isArray(files),'offline fixture only');
  const {ai,plan}=plugin,vault=plugin.app.vault,base={path:'',children:[]};
  const tree=new Map([['',base],...files.map(f=>[f.path,f])]),contents=new Map(),created=[];
  const parent='创作空间/运营实验',name='新媒体三十天实战',root=parent+'/'+name,home=root+'/项目资料.md';
  const directory=path=>path.split('/').slice(0,-1).join('/');
  vault.getRoot=()=>base;
  vault.getAbstractFileByPath=path=>tree.get(path);
  vault.getAbstractFileByPathInsensitive=path=>[...tree.values()].find(f=>f.path.toLowerCase()===path.toLowerCase());
  const insert=(path,node)=>{
    const up=tree.get(directory(path));
    ok(Array.isArray(up?.children),'missing parent: '+path);
    ok(!vault.getAbstractFileByPathInsensitive(path),'already exists: '+path);
    Object.assign(node,{path,parent:up});up.children.push(node);tree.set(path,node);created.push(path);return node;
  };
  vault.createFolder=async path=>insert(path,{children:[]});
  vault.create=async(path,text)=>{
    const file=insert(path,Object.assign(Object.create(TFile.prototype),{extension:'md',stat:{mtime:Date.now(),size:text.length}}));
    contents.set(path,text);files.push(file);return file;
  };
  vault.read=async file=>contents.get(file.path)||'';
  await ai.configure({enabled:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  const items=[],today=Date.parse(zAgendaToday());
  for(let i=1;i<=30;i++){
    const date=new Date(today+(i+30)*86400000).toISOString().slice(0,10);
    items.push({kind:'event',title:`第${i}天拍摄与剪辑`,date,time:'14:10–15:10'},
      {kind:'todo',title:`第${i}天发布与复盘`,date,time:''});
  }
  const proposal={kind:'project',parent,name,info:'目标：连续三十天发布原创内容。',plan:'第一阶段：选题与拍摄。\n第二阶段：复盘与改进。',items,
    notes:[{path:'内容/脚本/第一期.md',content:'开场介绍与拍摄提纲。'},{path:'复盘/数据记录.md',content:'逐日记录观看与互动。'}]};
  const snapshot=()=>JSON.stringify([plugin.options.projects,plugin.options.projectInfo,plan.store.revision,plan.items()]);
  const before=snapshot(),count=plan.items().length,host=add(document.body,'div','zai-chat');
  try{
    ok(!tree.has('创作空间')&&!tree.has(parent)&&!tree.has(root),'fixture needs two missing ancestors');
    ai.actions.render(host,'新媒体项目草案\n\n```json\n'+JSON.stringify(proposal)+'\n```',true);
    const card=host.querySelector('.zai-action');ok(card,'project action missing');
    const preview=()=>{
      card.querySelector('.zai-preview').click();
      const dialog=card.querySelector('.zai-project-write');
      ok(dialog?.querySelectorAll('.zai-project-item input[type=checkbox]:checked').length===60,'60 selected rows');
      ok(dialog.querySelectorAll('.zai-project-note').length===2,'two nested notes');
      ok(!created.length&&snapshot()===before,'preview modified state');return dialog;
    };
    preview().querySelector('.zai-buttons button:not(.mod-cta)').click();
    ok(!created.length&&snapshot()===before&&!tree.has('创作空间'),'cancel modified state');
    const dialog=preview();await dialog.querySelector('.zai-buttons .mod-cta').onclick();
    const status=dialog.querySelector('[role=status]')?.textContent||card.textContent;
    ok(created.slice(0,3).join('|')===['创作空间',parent,root].join('|'),'parent creation order: '+status);
    ok(plugin.options.projects.filter(p=>p===root).length===1&&plugin.options.projectInfo[root]?.home===home,'registered project: '+status);
    ok(contents.get(home)?.includes(proposal.info)&&contents.size===4,'home and four notes');
    for(const note of [{path:'项目规划.md',content:proposal.plan},...proposal.notes]){
      const path=root+'/'+note.path,body=contents.get(path);
      ok(body?.includes(note.content)&&body.includes(zProjectFileLink(home,'项目资料'))&&tree.get(path).parent.path===directory(path),'content and link: '+path);
    }
    const rows=plan.items().filter(r=>r.project===root);
    ok(rows.length===60&&plan.items().length===count+60&&new Set(rows.map(r=>r.id)).size===60,'60 linked records: '+status);
    for(const item of items){
      const row=rows.find(r=>r.kind===item.kind&&r.title===item.title);
      ok(row&&(row.kind==='event'?row.start===item.date+'T14:10'&&row.end===item.date+'T15:10':row.due===item.date),item.title);
    }
    return {cancel:true,missingParents:2,registered:true,linkedNotes:contents.size,days:30,events:30,todos:30};
  }finally{host.remove()}
})()
