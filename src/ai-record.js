// Receipts describe past writes; opening one never replays an action.
function zCleanActionRecord(raw){
  if(!raw||!Number.isSafeInteger(raw.at)||raw.at<=0||typeof raw.title!=='string'||!raw.title.trim())return null;
  const path=p=>typeof p==='string'&&p.length<=500&&p.normalize('NFKC').split('/').every(s=>s&&s===s.trim()&&!s.startsWith('.')&&!/[\\:\x00-\x1f\u202a-\u202e]/.test(s));
  const paths=(list,max)=>Array.isArray(list)?list.slice(0,max).filter(path):[];
  const files=paths(raw.files,5).filter(p=>/\.md$/i.test(p)),folders=paths(raw.folders,120);
  const items=[];
  for(const x of Array.isArray(raw.items)?raw.items.slice(0,60):[]){
    if(typeof x?.id!=='string'||!x.id||x.id.length>160||!['event','todo'].includes(x.kind)||typeof x.title!=='string')continue;
    const time=k=>typeof x[k]==='string'?x[k].slice(0,16):'';
    items.push({id:x.id,kind:x.kind,title:x.title.slice(0,180),start:time('start'),due:time('due'),end:time('end')});
  }
  const project=path(raw.project)?raw.project:'';
  if(!files.length&&!items.length&&!project&&!folders.length)return null;
  return {at:raw.at,title:raw.title.slice(0,180),files,folders,project,items,partial:raw.partial===true,error:raw.partial&&typeof raw.error==='string'?raw.error.slice(0,300):'',skipped:Number.isSafeInteger(raw.skipped)?Math.max(0,Math.min(60,raw.skipped)):0};
}
function zRecordCard(container,ai,record){
  const {files,items,folders,project,skipped,partial,title,at}=record,{owner,app}=ai;
  const events=items.filter(x=>x.kind==='event').length;
  const summary=[files.length&&`${files.length} 篇笔记`,events&&`${events} 项日程`,items.length-events&&`${items.length-events} 项待办`,skipped&&`跳过 ${skipped} 项`,chinaStamp(at).replace('T',' ')];
  const trigger=zActionCard(container,{title,status:partial?'部分完成':'已创建',summary,buttonText:'查看创建详情',onOpen:()=>{
    const sheet=zSheet(trigger,'创建详情',()=>sheet.destroy()),body=add(sheet.card,'div','zai-edit zai-record');
    add(body,'strong','',title);add(body,'small','',chinaStamp(at).replace('T',' ')+' · 创建时的记录');
    if(record.error)add(body,'small','zai-project-warning',record.error);
    const lookup=p=>app.vault.getAbstractFileByPath(p);
    function jump(label,resolve){
      const go=button(body,label,async()=>{
        const target=resolve();if(!target){go.disabled=true;go.textContent=label+' · 已移除或不可用';return}
        sheet.close();ai.sheet?.close();try{await target()}catch{new Notice('无法打开，请检查原内容是否仍然存在。')}
      });
      if(!resolve()){go.disabled=true;go.textContent=label+' · 已移除或不可用'}
    }
    if(project)jump('项目 · '+project,()=>{
      if(!ai.actions.enabled()||!owner.options.projects.includes(project)||!Array.isArray(lookup(project)?.children))return;
      return async()=>{
        const view=await owner.show(),p=view.projects;p.selected=p.projectDir=project;p.projectPage=p.tabOrder()[0];p.finding=false;view.showProjects();
      };
    });
    if(folders.length)add(body,'small','','新建目录：'+folders.join('、'));
    for(const path of files)jump(path,()=>{
      if(!ai.actions.noteEnabled()||ai.index.projectCreateReason(path))return;
      const file=lookup(path);if(file&&file.path===path&&file.extension==='md')return ()=>app.workspace.getLeaf(false).openFile(file);
    });
    if(items.length)add(body,'strong','','已安排 '+items.length+' 项');
    for(const x of items)jump(`${x.kind==='event'?'日程':'待办'} · ${x.title}　${(x.start||x.due).replace('T',' ')}`,()=>{
      if(!ai.actions.enabled())return;
      const row=owner.plan.items().find(r=>r.id===x.id&&r.kind===x.kind&&r.state!=='deleted');
      if(row)return ()=>owner.manage((row.start||row.due||zAgendaToday()).slice(0,10),'','',row.id);
    });
    if(skipped)add(body,'small','',`跳过 ${skipped} 项重复安排`);
    button(add(body,'div','zai-buttons'),'关闭',()=>sheet.close(),'mod-cta');
  }});
}
