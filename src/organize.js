function zFolderPath(path){return typeof path==='string'&&path.split('/').every(s=>s&&!s.startsWith('.')&&!/[\\\x00-\x1f]/.test(s))}
function zProjectName(key){const parts=String(key).split('/').filter(Boolean);return parts[parts.length-1]||String(key)}
function zProjectFolderIcon(parent){
  const doc=parent.ownerDocument,ns='http://www.w3.org/2000/svg';
  const svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d','M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z');
  svg.append(path);parent.append(svg);
}
function zProjectCard(card,p){
  card.title=p.key;
  const icon=add(card,'span','zh-project-icon');zProjectFolderIcon(icon);
  const body=add(card,'span','zh-project-body');
  add(body,'strong','',zProjectName(p.key));
  const split=p.key.lastIndexOf('/');
  if(split>0)add(body,'small','zh-project-parent',p.key.slice(0,split));
  add(body,'small','zh-project-counts',`笔记 ${p.files.length} · 待完成 ${p.todo+p.plans} · 日程 ${p.events}`);
  if(p.status)add(body,'small','zh-project-status',p.status);
}
function zRefreshViews(owner,folders=false){
  for(const {view} of zWorkbenchLeaves(owner)){
    if(!view?.root)continue;
    if(view.atHome)view.renderHome();
    if(!view.projects.panel.hidden)view.projects.load();
    if(!view.board.panel.hidden){
      const key=view.board.scope?.key;
      if(key&&!owner.options.projects.includes(key))view.showProjects();
      else if(folders)view.board.scan();
      else if(!view.board.scanning)view.board.draw();
    }
  }
}
class ZFolders extends Modal{
  constructor(owner){super(owner.app);this.owner=owner}
  onOpen(){
    this.contentEl.classList.add('zh-theme-'+zThemeKey(this.owner.options.theme));
    const box=add(this.contentEl,'div','zo-form zh-folder-picker'),owner=this.owner,vault=owner.app.vault;
    add(box,'h3','','项目文件夹');add(box,'small','','仅勾选的文件夹会列为项目，包含子目录。取消只隐藏项目，不删除文件或标记。');
    const search=add(box,'input');search.type='search';search.placeholder='搜索已有文件夹';search.setAttribute('aria-label',search.placeholder);
    const list=add(box,'div','zo-dirs'),selected=new Set(owner.options.projects);
    const status=add(box,'small','zh-folder-count');status.setAttribute('role','status');
    const update=()=>{status.textContent=`已选择 ${selected.size} 个文件夹`};update();
    const dirs=new Set((vault.getAllFolders?.()||vault.getAllLoadedFiles().filter(f=>f.children)).map(f=>f.path).filter(zFolderPath));
    for(const path of new Set([...selected,...[...dirs].sort()])){
      const label=add(list,'label'),check=add(label,'input');check.type='checkbox';check.value=path;check.checked=selected.has(path);
      add(label,'span','',path+(dirs.has(path)?'':'（未找到）'));
      check.onchange=()=>{if(check.checked)selected.add(path);else selected.delete(path);update()};
    }
    if(!dirs.size)add(list,'small','','请先在库中创建项目文件夹。');
    search.oninput=()=>{for(const row of list.children)row.hidden=!row.textContent.toLowerCase().includes(search.value.trim().toLowerCase())};
    const save=button(box,'保存项目',async()=>{
      save.disabled=true;list.inert=true;
      try{await owner.updateOptions({projects:[...selected]})}catch{save.disabled=false;list.inert=false;return new Notice('项目未保存，请重试')}
      this.close();zRefreshViews(owner,true);
    },'mod-cta');
  }
  onClose(){this.contentEl.classList.remove(...zThemeClasses);this.contentEl.replaceChildren()}
}
