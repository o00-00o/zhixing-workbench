// Local, vault-scoped suggestions only. The owning action revalidates and creates on confirmation.
const zDestinationRecent=new WeakMap();
function zDestination(container,ai,{value='',onChange,mode='folder'}={}){
  const {app,owner}=ai,{vault,workspace}=app,project=mode==='project';
  const root='知识库根目录',title=project?'选择已有项目':'选择保存位置';
  const box=add(container,'div','zai-destination');
  zProjectFolderIcon(box);
  const input=add(box,'input','zai-destination-input');
  input.type='text';input.readOnly=true;input.placeholder=project?'请选择项目':root;
  input.setAttribute('aria-label',title);input.setAttribute('aria-haspopup','dialog');
  const registered=path=>owner.options.projects.includes(path);
  input.value=project&&!registered(value)?'':value;
  const trigger=button(box,'选择',open,'zai-destination-open');
  trigger.setAttribute('aria-label',title);trigger.setAttribute('aria-haspopup','dialog');
  input.onclick=open;
  input.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}};
  const parent=p=>p.slice(0,Math.max(0,p.lastIndexOf('/')));
  const fold=p=>p.normalize('NFKC').toLowerCase();
  const validPart=s=>s&&s===s.trim()&&!s.startsWith('.')&&!s.endsWith('.')&&!/[\\/:*?"<>|\x00-\x1f]/.test(s)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s);
  const allowed=p=>typeof p==='string'&&p.length<=240&&p.split('/').every(part=>validPart(fold(part)))&&
    !ai.index.projectCreateReason(p)&&!ai.index.projectCreateReason(fold(p));
  const lookup=p=>vault.getAbstractFileByPath(p)||vault.getAbstractFileByPathInsensitive?.(p);
  function open(){
    if(ai.closed||vault!==app.vault||!box.isConnected)return;
    const sheet=zSheet(trigger,title,()=>sheet.destroy());
    const body=add(sheet.card,'div','zai-edit zai-destination-picker');
    const search=add(body,'input','zai-destination-search');search.type='search';
    search.placeholder=project?'搜索已有项目':'搜索所有文件夹';search.setAttribute('aria-label',search.placeholder);
    const nav=add(body,'div','zai-destination-nav'),list=add(body,'div','zai-destination-list');
    const create=add(body,'div','zai-destination-create');create.hidden=true;
    const notice=add(body,'small','zai-destination-notice');notice.setAttribute('aria-live','polite');
    const actions=add(body,'div','zai-buttons');
    button(actions,'取消',()=>sheet.close());
    const directories=new Set();
    if(project){
      for(const path of owner.options.projects)if(allowed(path)){
        const folder=lookup(path);
        if(folder?.path===path&&Array.isArray(folder.children))directories.add(path);
      }
    }else{
      const folders=vault.getAllFolders?.()||vault.getAllLoadedFiles?.().filter(f=>Array.isArray(f.children));
      if(folders){for(const f of folders)if(allowed(f.path))directories.add(f.path)}
      else for(const file of vault.getFiles()){
        for(let p=parent(file.path);p&&!directories.has(p);p=parent(p))if(allowed(p))directories.add(p);
      }
    }
    const paths=[...directories].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    const recent=(zDestinationRecent.get(vault)||[]).filter(p=>directories.has(p));
    const active=workspace.getActiveFile?.()||workspace.activeEditor?.file||ai.referenceFile;
    const current=active?.path?parent(active.path):'';
    const view=owner.currentWorkbench,selected=view?.activeSection==='projects'?view.projects?.selected:'';
    const recommended=project?paths.filter(p=>current===p||current.startsWith(p+'/')):[current];
    const suggestions=[...new Set([selected,...recommended])].filter(p=>directories.has(p));
    let here=!project&&directories.has(input.value)?input.value:'';
    function choose(path,pending=false){
      if(ai.closed||vault!==app.vault||!box.isConnected)return sheet.close();
      const node=path&&lookup(path);
      if((path&&!allowed(path))||(project&&!registered(path))||(!pending&&path&&(!Array.isArray(node?.children)||node.path!==path))){
        notice.textContent='该位置已变化或不可用，请重新选择。';return;
      }
      if(pending&&(node||directories.has(path))){notice.textContent='已有同名文件或目录，请换个名称。';return}
      input.value=path;sheet.close();
      input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true}));onChange?.(path);
    }
    function browse(path){here=path;search.value='';render()}
    function row(path,full){
      const line=add(list,'div','zai-destination-line');
      const item=button(line,'',()=>project?choose(path):browse(path),'zai-destination-row');
      item.title=path;zProjectFolderIcon(item);add(item,'span','',full?path:zProjectName(path));
      if(!project){
        add(item,'span','zai-destination-next','›');
        const select=button(line,'选择',()=>choose(path),'zai-destination-select');
        select.setAttribute('aria-label','选择 '+path);
      }
    }
    function render(){
      const q=fold(search.value.trim());
      nav.replaceChildren();list.replaceChildren();list.scrollTop=0;notice.textContent='';
      create.hidden=true;create.replaceChildren();
      if(!project){
        use.disabled=!!q;newFolder.disabled=!!q;
        if(!q){
          if(here){button(nav,'‹ 上一级',()=>browse(parent(here)));button(nav,'根目录',()=>browse(''))}
          add(nav,'strong','',here||root);
        }
      }
      const group=(label,entries)=>{if(entries.length){add(list,'small','',label);for(const path of entries)row(path,true)}};
      if(!q&&!here){group('推荐位置',suggestions);group('最近使用',recent.filter(p=>!suggestions.includes(p)))}
      const filtered=paths.filter(path=>q?fold(path).includes(q):project||parent(path)===here);
      add(list,'small','',q?'搜索结果':project?'已登记项目':'文件夹');
      if(!filtered.length)add(list,'small','',q?'没有匹配结果':project?'暂无可用项目':'这里没有子文件夹');
      let index=0;
      function more(){
        for(const path of filtered.slice(index,index+60))row(path,project||!!q);
        index+=60;
        if(index<filtered.length){const next=button(list,'显示更多',()=>{next.remove();more()})}
      }
      more();
    }
    function begin(){
      create.replaceChildren();create.hidden=false;notice.textContent='';
      const name=add(create,'input','zai-destination-name');name.type='text';name.placeholder='新文件夹名称';name.maxLength=80;
      name.setAttribute('aria-label',name.placeholder);
      add(create,'small','','仅在最终确认保存时创建。');
      use.disabled=true;
      button(create,'取消新建',()=>{create.hidden=true;use.disabled=false;notice.textContent='';newFolder.focus()});
      const accept=button(create,'选择新目录',()=>{
        const leaf=name.value.trim(),path=here?here+'/'+leaf:leaf;
        if(!validPart(fold(leaf))||!allowed(path)){notice.textContent='名称或路径不可用，请使用普通文件夹名，不含斜线。';return}
        choose(path,true);
      });
      name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();accept.click()}};name.focus();
    }
    const newFolder=!project&&button(actions,'新建文件夹',begin,'zai-destination-new');
    const use=!project&&button(actions,'保存到当前目录',()=>choose(here),'zai-destination-use mod-cta');
    search.oninput=render;render();sheet.show();
  }
  function remember(){
    const path=input.value;
    if(!path||ai.closed||app.vault!==vault||!allowed(path)||(project&&!registered(path)))return;
    const prior=zDestinationRecent.get(vault)||[];
    zDestinationRecent.set(vault,[path,...prior.filter(p=>p!==path)].slice(0,4));
  }
  return {input,remember};
}
