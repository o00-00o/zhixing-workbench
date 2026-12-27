const zTemplateSections=['目标','进展','资料','复盘'];
const zTemplateKinds={
  todo:['待办','只设置新待办的初始备注。标识和记录格式由系统管理。',''],
  event:['日程','只设置新日程的初始备注。标识和记录格式由系统管理。',''],
  project:['项目','编辑项目正文。创建时自动添加项目属性，并补齐缺少的目标、进展、资料和复盘小节。','# {{标题}}\n\n'+zTemplateSections.map(name=>'## '+name+'\n').join('\n')],
  quick:['速记','新速记的初始内容。留空即可从空白笔记开始。',''],
  daily:['每日笔记','每天首次打开时创建「每日笔记/{{日期}}.md」，已有笔记不会被覆盖。','# {{日期}}\n\n## 今日计划\n\n## 随手记\n\n## 今日回顾\n']
};
function zTemplateBody(templates,kind){
  return typeof templates?.[kind]==='string'?templates[kind]:zTemplateKinds[kind][2];
}
function zRenderTemplate(body,kind,{title='',project=''},now){
  const fields={日期:dayKey(now),时间:now.toTimeString().slice(0,5),标题:title,项目:project};
  let text=body.replace(/\{\{(日期|时间|标题|项目)\}\}/g,(_,name)=>fields[name]);
  if(kind!=='project')return text;
  const headings=new Set(Array.from(text.matchAll(/^##[ \t]+(.+?)[ \t]*$/gm),m=>m[1]));
  for(const section of zTemplateSections){
    if(!headings.has(section))text=text.trimEnd()+'\n\n## '+section+'\n';
  }
  return `---\n类型: 项目\n状态: 进行中\n创建时间: ${fields.日期} ${fields.时间}\n---\n\n${text}`;
}
function zTemplateText(owner,kind,context={}){
  if(!Object.hasOwn(zTemplateKinds,kind))return '';
  return zRenderTemplate(zTemplateBody(owner.options.templates,kind),kind,context,new Date());
}
async function zOpenDaily(owner){
  if(owner.openingDaily)return;
  owner.openingDaily=true;
  try{
    const {vault,workspace}=owner.app,now=new Date(),title=dayKey(now);
    const folder='每日笔记',path=`${folder}/${title}.md`;
    let file=vault.getAbstractFileByPath(path);
    if(!file){
      let dir=vault.getAbstractFileByPath(folder);
      if(!dir){
        try{dir=await vault.createFolder(folder)}catch(error){
          dir=vault.getAbstractFileByPath(folder);if(!dir)throw error;
        }
      }
      if(!Array.isArray(dir.children))throw Error('每日笔记不是可用的文件夹');
      const body=zRenderTemplate(zTemplateBody(owner.options.templates,'daily'),'daily',{title},now);
      try{file=await vault.create(path,body)}catch(error){
        file=vault.getAbstractFileByPath(path);if(!file)throw error;
      }
    }
    if(!(file instanceof TFile))throw Error('笔记路径被文件夹占用');
    await workspace.getLeaf('tab').openFile(file,{active:true});
  }catch(error){new Notice('无法打开每日笔记：'+(error.message||'请检查文件夹和库权限'))}
  finally{owner.openingDaily=false}
}
function zOpenTemplates(owner){
  if(owner.templateDialog?.open){owner.templateDialog.focus();return owner.templateDialog}
  const doc=owner.app.workspace.containerEl?.ownerDocument||document;
  const box=owner.templateDialog=add(doc.body,'dialog','ztemplate zh-theme-'+zThemeKey(owner.options.theme));
  box.setAttribute('aria-label','模板管理');
  const draft={...owner.options.templates};
  let kind='todo',saving=false;
  const head=add(box,'header');add(head,'strong','','模板管理');
  const close=button(head,'×',()=>box.close());close.setAttribute('aria-label','关闭模板管理');
  const main=add(box,'div','zt-main'),tabs=add(main,'div','zt-tabs');
  for(const [key,[name]] of Object.entries(zTemplateKinds)){
    button(tabs,name,()=>{kind=key;load()}).dataset.kind=key;
  }
  const hint=add(main,'small'),label=add(main,'label'),caption=add(label,'strong');
  const editor=add(label,'textarea');editor.spellcheck=false;
  const variables=add(main,'div','zt-variables');
  for(const name of ['日期','时间','标题','项目']){
    const token='{{'+name+'}}';
    button(variables,token,()=>{
      editor.setRangeText(token,editor.selectionStart,editor.selectionEnd,'end');editor.focus();edit();
    }).title='插入'+name;
  }
  add(main,'strong','','预览 · 示例内容');
  const preview=add(main,'pre');preview.tabIndex=0;
  const status=add(main,'small');status.setAttribute('role','status');
  const foot=add(box,'footer');
  button(foot,'还原默认',()=>{delete draft[kind];load();status.textContent='已还原当前模板，保存后生效。'});
  button(foot,'保存模板',async()=>{
    if(saving)return;
    saving=true;main.inert=foot.inert=close.disabled=true;
    try{await owner.updateOptions({templates:draft})}
    catch(error){
      saving=false;main.inert=foot.inert=close.disabled=false;
      status.textContent='保存失败，请重试。';status.scrollIntoView({block:'nearest'});return;
    }
    box.close();new Notice('模板已保存');
  },'mod-cta');
  function render(){
    const now=new Date(),project='阅读计划';
    const title={todo:'整理书单',event:'读书分享会',project,quick:'未命名',daily:dayKey(now)}[kind];
    preview.textContent=zRenderTemplate(editor.value,kind,{title,project:kind==='daily'||kind==='quick'?'':project},now)||'（空白）';
  }
  function edit(){draft[kind]=editor.value;status.textContent='';render()}
  function load(){
    for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.kind===kind));
    const [name,description]=zTemplateKinds[kind];
    hint.textContent=description;caption.textContent=name+(['todo','event'].includes(kind)?'备注':'正文');
    editor.value=zTemplateBody(draft,kind);editor.placeholder='输入内容，或点击下方变量插入';
    status.textContent='';render();preview.scrollTop=editor.scrollTop=0;
  }
  editor.oninput=edit;
  box.oncancel=e=>{if(saving)e.preventDefault()};
  box.onclose=()=>{if(owner.templateDialog===box)owner.templateDialog=null;box.remove()};
  load();box.showModal();return box;
}
