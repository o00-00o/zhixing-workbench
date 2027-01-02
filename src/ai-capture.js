// Build all three drafts from this turn only. No model, vault search or history lookup.
function zCaptureDrafts(message,question){
  const ask=typeof question==='string'?question:question?.role==='user'?question.content:'';
  const reply=message.content,topic=ask?zChatTitle([{role:'user',content:ask}]):'';
  const heading=reply.match(/^\s*#{1,3}[ \t]+([^\r\n]+)/)?.[1];
  const title=Array.from((heading||topic||'小知笔记').normalize('NFKC').replace(/[\\/:*?"<>|#\[\]^`\x00-\x1f\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,48).join('').replace(/^\.+|(?:\.md)?[.\s]*$/gi,'').trim()||'小知笔记';
  const body=reply.trim().replace(/^---[ \t]*$/gm,'***');
  const sections=[];
  if(ask?.trim())sections.push('## 讨论主题\n\n'+topic);
  sections.push(/^#{1,3}\s/.test(body)?body:'## 讨论内容\n\n'+body);
  if(message.skill==='智能规划'&&message.proposals?.length){
    const rows=message.proposals.map(p=>[p.date,p.time,p.title].filter(Boolean).join(' '));
    sections.push('## 建议安排\n\n'+rows.map(s=>'- '+s).join('\n'));
  }
  return {title,summary:sections.join('\n\n'),answer:reply,turn:ask?.trim()?`## 我的提问\n\n${ask}\n\n## 小知的回答\n\n${reply}`:''};
}

function zCaptureAction(row,ai,message,question){
  if(message.zxNote||!message.content?.trim()||!ai.actions.canPropose('note',true))return;
  const trigger=button(row,'',()=>{
    if(message.zxNote||!ai.actions.canPropose('note',true))return;
    zOpenAction(trigger,ai,message,'note','保存为笔记',(card,cancel)=>zCaptureForm(card,cancel,ai,message,question));
  },'zai-capture-trigger');
  trigger.dataset.zaiAction=trigger.dataset.action='save';trigger.title='存笔记';trigger.setAttribute('aria-label','存笔记');trigger.setAttribute('aria-haspopup','dialog');
  zActionIcon(trigger,'M6 2.5h8l6 6v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM14 3v4a1.5 1.5 0 0 0 1.5 1.5H20M8 12h8M8 16h5');
  add(trigger,'span','','存笔记');
}

function zCaptureForm(card,cancel,ai,message,question){
  const {actions,owner,config}=ai,vault=owner.app.vault,drafts=zCaptureDrafts(message,question);
  const box=add(card,'div','zai-edit zai-capture');
  const title=add(add(box,'label','','笔记标题'),'input','zai-capture-title');title.maxLength=80;title.value=drafts.title;
  const tabs=(label,key,choices,select)=>{
    const bar=add(box,'div','zai-capture-tabs');bar.setAttribute('role','group');bar.setAttribute('aria-label',label);
    const activate=value=>{for(const b of bar.children)b.setAttribute('aria-pressed',String(b.dataset[key]===value))};
    for(const [value,text] of choices){const btn=button(bar,text,()=>{activate(value);select(value)});btn.dataset[key]=value}
    return activate;
  };
  const projects=actions.enabled(),project=projects&&message.scope==='project'&&owner.options.projects.includes(message.path)&&ai.index.allowed(message.path)?message.path:'';
  let target=project?'project':'folder',mode='summary',done=false;
  const targets={},showTarget=t=>{
    target=t;
    for(const [key,{host}] of Object.entries(targets))host.hidden=t!==key;
    refresh();
  };
  if(projects)tabs('保存位置','target',[['folder','库内目录'],['project','已有项目']],showTarget)(target);
  for(const key of projects?['folder','project']:['folder']){
    const host=add(box,'div','zai-capture-target');host.hidden=target!==key;
    const picker=zDestination(host,ai,{mode:key,value:key==='project'?project:'',onChange:()=>refresh()});
    targets[key]={picker,host};
    picker.input.addEventListener('input',()=>refresh());
  }
  const pathHint=add(box,'small','zai-capture-path');
  const choices=[['summary','智能整理'],['answer','仅回答']];if(drafts.turn)choices.push(['turn','完整问答']);
  tabs('笔记内容','mode',choices,next=>{
    drafts[mode]=content.value;mode=next;content.value=drafts[mode];refresh();
  })(mode);
  const content=add(box,'textarea','zai-capture-content');content.setAttribute('aria-label','笔记正文');content.rows=9;content.maxLength=50000;content.value=drafts.summary;
  const hint=add(box,'small'),status=add(box,'small');status.setAttribute('role','status');
  const buttons=add(box,'div','zai-buttons');button(buttons,'取消',cancel);
  const draft=()=>{
    const folder=targets[target].picker.input.value,name=title.value.trim().replace(/\.md$/i,'').normalize('NFC');
    return {folder,name,path:(folder?folder+'/':'')+name+'.md'};
  };
  function refresh(){
    const {folder,path}=draft();status.textContent='';
    pathHint.textContent=target==='project'&&!folder?'请选择一个已有项目。':'新建 · '+path;
    hint.textContent=(mode==='summary'?'本地整理，不调用模型。':'')+'可直接编辑正文，保存时添加「知行/小知/笔记」标签。';
  }
  title.oninput=refresh;content.oninput=()=>{status.textContent=''};
  const save=button(buttons,'确认保存',async()=>{
    if(done||message.zxNote||save.disabled||!card.isConnected)return;
    const {folder,name,path}=draft(),body=content.value,asProject=target==='project',picker=targets[target].picker;
    const lookup=p=>vault.getAbstractFileByPath(p)||vault.getAbstractFileByPathInsensitive?.(p);
    const dirs=folder?folder.split('/').map((_,i,parts)=>parts.slice(0,i+1).join('/')):[];
    const existing=new Map(),created=[];
    const guard=()=>{
      zAssert(card.isConnected&&!ai.closed&&ai.actions===actions&&owner.app.vault===vault&&ai.config===config&&actions.canPropose('note',true),'权限或知识库已变化，请关闭后重新预览。');
      zAssert(!asProject||folder&&actions.enabled()&&owner.options.projects.includes(folder),'请选择有效的已有项目。');
      for(const p of [...dirs,path]){
        const folded=p.normalize('NFKC').toLowerCase();
        zAssert(folded.split('/').length===p.split('/').length&&folded.split('/').every(s=>actions.safeFolder(s)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/.test(s)),'请检查目录或标题中的特殊字符。');
        zAssert(!ai.index.projectCreateReason(p)&&!ai.index.projectCreateReason(folded),'「'+p+'」属于受保护或已排除的路径，请更换位置或标题。');
      }
      for(const [p,node] of existing)zAssert(lookup(p)===node&&node.path===p&&Array.isArray(node.children),'目录已发生变化，请重新选择。');
      zAssert(!lookup(path),'已存在同名笔记或文件夹，请修改标题。原文件不会被覆盖。');
    };
    let locked=false,writing=false;
    try{
      zAssert(actions.safeProjectName(name)&&actions.safeProjectName(name.normalize('NFKC'))&&!/[#\[\]^\p{Cf}]/u.test(name.normalize('NFKC')),'请填写不含路径或链接符号的笔记标题。');
      zAssert((!folder||actions.safeFolder(folder))&&actions.notePath(path)===path,'请重新选择库内目录。');
      zAssert(body.trim()&&body.length<=50000,'正文不能为空，最多 50000 个字符。');
      zAssert(actions.safeWriteText(body)&&!/^\uFEFF?---[ \t]*$/m.test(body),'请移除模板、嵌入、HTML、属性分隔符或不安全链接。');
      guard();
      for(const dir of dirs){
        const node=lookup(dir);
        if(node){zAssert(node.path===dir&&Array.isArray(node.children),'保存目录被文件占用或大小写不一致。');existing.set(dir,node)}
        else zAssert(!asProject,'项目目录已不存在，请重新选择。');
      }
      const text=zTaggedText(body,'小知/笔记');
      zAssert(!actions.noteLocks.has(path)&&!actions.pending.has(message),'正在保存，请勿重复操作。');
      actions.noteLocks.add(path);actions.pending.add(message);locked=true;save.disabled=true;zActionBusy(card,true);
      status.textContent='';
      for(const dir of dirs)if(!existing.has(dir)){
        guard();zAssert(!lookup(dir),'目标目录发生变化，请重新确认。');
        await vault.createFolder(dir);created.push(dir);
        const node=lookup(dir);zAssert(node?.path===dir&&Array.isArray(node.children),'未能核实新建目录，请先检查知识库。');existing.set(dir,node);
      }
      guard();writing=true;await vault.create(path,text);done=true;
      zAccessRecord(ai,'note');
      try{picker.remember()}catch{/* A missing recent location must not cause a duplicate write. */}
      await zActionFinish(card,{title:name,files:[path],project:asProject?folder:'',items:[]});
    }catch(error){
      status.textContent=done?'已保存到「'+path+'」，未能显示回执，请勿重复创建。':writing?'未能核实保存结果，请先检查「'+path+'」。':(created.length?'已建目录「'+created.at(-1)+'」。':'')+(error.message||'未能保存，请检查位置和权限。');
    }finally{
      if(locked){actions.noteLocks.delete(path);actions.pending.delete(message);zActionBusy(card,false);save.disabled=done}
    }
  },'mod-cta');
  refresh();
}
