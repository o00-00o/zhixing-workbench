const zTemplateSections=['目标','进展','资料','复盘'];
const zTemplateKinds={
  todo:['待办','只设置新待办的初始备注。标识和记录格式由系统管理。',''],
  event:['日程','只设置新日程的初始备注。标识和记录格式由系统管理。',''],
  project:['项目','编辑项目正文。创建时自动添加项目属性，并补齐缺少的目标、进展、资料和复盘小节。','# {{标题}}\n\n'+zTemplateSections.map(name=>'## '+name+'\n').join('\n')],
  quick:['速记','设置正文，自动附加分类标签。项目笔记还会关联已设置的项目主页。','']
};
function zTemplateBody(templates,kind){
  return typeof templates?.[kind]==='string'?templates[kind]:zTemplateKinds[kind][2];
}
function zFrontmatter(text){
  const found=/^(\uFEFF?---[ \t]*\r?\n)([\s\S]*?)(^---[ \t]*(?:\r?\n|$))/m.exec(text);
  return found?.index===0?{open:found[1],yaml:found[2],close:found[3],body:text.slice(found[0].length)}:null;
}
function zTaggedText(text,category,link=''){
  const tag='知行/'+category,front=zFrontmatter(text),eol=front?.open.includes('\r\n')?'\r\n':'\n';
  if(!front&&/^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(text))throw Error('笔记属性未闭合，请先修复模板');
  let yaml=front?.yaml||'',body=front?.body??text;
  const parse=require('obsidian').parseYaml;
  const parsed=front&&typeof parse==='function'?(parse(yaml)??{}):null;
  if(parsed&&(!parsed||typeof parsed!=='object'||Array.isArray(parsed)))throw Error('笔记属性不符合 YAML 映射格式');
  const properties=[...yaml.matchAll(/^(?:tags|"tags"|'tags')[ \t]*:[^\r\n]*(?:\r?\n|$)(?:(?:[ \t]+[^\r\n]+|-[ \t]+[^\r\n]+)(?:\r?\n|$))*/gm)];
  if(properties.length>1)throw Error('笔记属性有重复的 tags');
  if(properties.length){
    const prop=properties[0],source=prop[0],rest=source.slice(source.indexOf(':')+1).trim();
    const scalar=s=>{
      s=s.split(/\s+#/)[0].trim();
      return s.startsWith('"')?JSON.parse(s):s.startsWith("'")&&s.endsWith("'")?s.slice(1,-1).replace(/''/g,"'"):s;
    };
    let tags=parsed?parsed.tags:rest.startsWith('[')?rest.slice(1,rest.lastIndexOf(']')).split(',').map(scalar).filter(Boolean):/^-\s/.test(rest)?rest.split(/\r?\n/).map(s=>scalar(s.trim().replace(/^-\s+/,''))):scalar(rest);
    if(tags==null||tags===''||tags==='null'||tags==='~')tags=[];
    if(typeof tags==='string')tags=[tags];
    if(!Array.isArray(tags)||tags.some(t=>typeof t!=='string'))throw Error('tags 属性不是文本或标签列表，未覆盖原文');
    if(!tags.some(t=>t.replace(/^#+/,'')===tag)){
      const replacement=`tags:${eol}`+[...tags,tag].map(t=>`  - ${JSON.stringify(t)}${eol}`).join('');
      yaml=yaml.slice(0,prop.index)+replacement+yaml.slice(prop.index+source.length);
    }
  }else{
    if(parsed&&Object.hasOwn(parsed,'tags'))throw Error('请先将 tags 移到笔记属性顶层');
    yaml+=`tags:${eol}  - ${JSON.stringify(tag)}${eol}`;
  }
  if(parsed){
    const updated=parse(yaml);
    const rest=o=>Object.fromEntries(Object.entries(o).filter(([k])=>k!=='tags'));
    if(JSON.stringify(rest(parsed))!==JSON.stringify(rest(updated)))throw Error('添加标签会影响其他属性，未覆盖原文');
  }
  if(link&&!body.includes(link))body+=eol+eol+link+eol;
  return (front?.open||'---'+eol)+yaml+(front?.close.trimEnd()||'---')+eol+(front?'':eol)+body;
}
function zRenderTemplate(body,kind,{title='',project='',homeLink='',status='进行中'},now){
  const fields={日期:dayKey(now),时间:now.toTimeString().slice(0,5),标题:title,项目:project};
  let text=body.replace(/\{\{(日期|时间|标题|项目)\}\}/g,(_,name)=>fields[name]);
  if(kind==='quick')return zTaggedText(text,project?'项目/笔记':'速记',homeLink);
  if(kind!=='project')return text;
  const front=zFrontmatter(text);
  let props='';
  if(front){props=front.yaml;text=front.body}
  for(const [key,value] of [['类型','项目'],['状态',status],['创建时间',fields.日期+' '+fields.时间]]){
    if(!new RegExp(`^(?:${key}|"${key}"|'${key}')\\s*:`, 'm').test(props))props+=`${key}: ${value}\n`;
  }
  const headings=new Set(Array.from(text.matchAll(/^##[ \t]+(.+?)[ \t]*$/gm),m=>m[1]));
  for(const section of zTemplateSections){
    if(!headings.has(section))text=text.trimEnd()+'\n\n## '+section+'\n';
  }
  return zTaggedText(`---\n${props}---\n\n${text}`,'项目/主页');
}
function zTemplateText(owner,kind,context={}){
  if(!Object.hasOwn(zTemplateKinds,kind))return '';
  if(kind==='quick'&&context.project)context={...context,homeLink:zProjectHomeLink(owner,context.project)};
  return zRenderTemplate(zTemplateBody(owner.options.templates,kind),kind,context,new Date());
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
    const title={todo:'整理书单',event:'读书分享会',project,quick:'未命名'}[kind];
    preview.textContent=zRenderTemplate(editor.value,kind,{title,project:kind==='quick'?'':project},now)||'（空白）';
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
