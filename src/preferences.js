function zCategorySettings(root,owner){
  const plan=owner.plan,box=add(root,'section','zx-categories');
  add(box,'h3','zx-pref-heading','日程类别');
  const label=add(box,'label','zx-category-default');add(label,'span','','新日程默认类别');
  const select=add(label,'select');select.name='defaultCalendar';
  add(box,'small','','默认类别自动保存。名称和颜色保存在本机，点击「保存类别」后生效，不受外层取消影响。');
  const list=add(box,'div','zx-category-list'),actions=add(box,'div','zx-category-actions');
  const status=add(box,'small','zx-category-status');status.setAttribute('role','status');
  const report=(text,error=false)=>{status.textContent=text;status.classList.toggle('is-error',error)};
  const categories=()=>zEventCategories(plan.config);
  const used=()=>new Set(plan.items().filter(r=>r.kind==='event').map(r=>r.calendar));
  const preferred=rows=>rows.some(r=>r.id===owner.options.defaultCalendar)?owner.options.defaultCalendar:'personal';
  let base,rows;
  const fresh=()=>{
    if(base===JSON.stringify(categories()))return true;
    report('类别已在别处修改，请点「重新载入」查看最新内容。',true);return false;
  };
  const locks=()=>{
    const inUse=used();
    for(const row of list.children){
      const id=row.dataset.id,remove=row.querySelector('button');
      const reason=id==='personal'?'基础类别不可删除':inUse.has(id)?'有日程使用此类别（含回收站）':id===select.value?'请先更换默认类别':'';
      remove.disabled=!!reason;remove.title=reason;remove.textContent=reason?(id==='personal'?'保留':inUse.has(id)?'使用中':'默认'):'删除';
      remove.setAttribute('aria-label',reason||'删除类别 '+row.querySelector('input[type=text]').value);
    }
  };
  const dirty=()=>{save.disabled=false;report('类别修改尚未保存。')};
  function append(item){
    const row=add(list,'div','zx-category-row');row.dataset.id=item.id;
    const swatch=add(row,'div','zx-category-swatch');
    const color=add(swatch,'input');color.type='color';color.setAttribute('aria-label',(item.name||'新类别')+'颜色');
    const hex=item.color.slice(1);color.value='#'+(hex.length<=4?hex.slice(0,3).replace(/./g,'$&$&'):hex.slice(0,6));
    const name=add(row,'input');name.type='text';name.placeholder='类别名称';name.maxLength=80;name.value=item.name;
    name.setAttribute('aria-label',(item.name||'新类别')+'名称');
    swatch.style.color=color.value;
    color.oninput=color.onchange=()=>{swatch.style.color=item.color=color.value;dirty()};
    name.oninput=()=>{item.name=name.value;dirty()};
    button(row,'删除',()=>{
      locks();if(row.querySelector('button').disabled)return;
      rows=rows.filter(r=>r!==item);row.remove();dirty();
      for(const option of select.options)if(option.value===item.id)option.disabled=true;
    },'zx-category-remove');
    return name;
  }
  function reload(){
    rows=categories();base=JSON.stringify(rows);select.replaceChildren();list.replaceChildren();
    for(const item of rows){add(select,'option','',item.name).value=item.id;append(item)}
    select.value=preferred(rows);locks();save.disabled=true;report('');
  }
  button(actions,'添加类别',()=>{
    const item={id:'cat_'+crypto.randomUUID().replace(/-/g,''),name:'',color:'#168778'};
    rows.push(item);const name=append(item);locks();dirty();name.focus();
  },'zx-category-add');
  const save=button(actions,'保存类别',()=>{
    if(!fresh())return;
    const names=new Set();
    for(const [index,item] of rows.entries()){
      const name=item.name.trim();
      if(!name||names.has(name)){
        report(name?'类别名称不能重复。':'请输入类别名称。',true);
        list.children[index].querySelector('input[type=text]').focus();return;
      }
      names.add(name);
    }
    const ids=new Set(rows.map(r=>r.id)),inUse=used(),saved=categories(),defaultId=preferred(saved);
    if(saved.some(r=>!ids.has(r.id)&&(inUse.has(r.id)||r.id===defaultId)))return report('待删除的类别已在使用，请重新载入。',true);
    try{plan.setCategories(rows.map(r=>({...r,name:r.name.trim()})))}
    catch(error){report(error.message||'类别保存失败，请重试。',true);return}
    reload();report('日程类别已保存。');
  },'mod-cta zx-category-save');
  button(actions,'重新载入',reload,'zx-category-reset');
  select.onchange=async()=>{
    const id=select.value;
    if(!fresh()||!rows.some(r=>r.id===id)){select.value=preferred(categories());return}
    box.inert=true;
    try{await owner.updateOptions({defaultCalendar:id});report('默认类别已保存。'+(save.disabled?'':'其余类别修改尚未保存。'))}
    catch{select.value=preferred(categories());report('默认类别未保存，请检查配置写入权限。',true)}
    finally{box.inert=false;locks()}
  };
  reload();return box;
}

class Preferences extends PluginSettingTab {
  constructor(app,plugin){super(app,plugin);this.owner=plugin}
  hide(){
    this.unsubscribe?.();this.unsubscribe=null;
  }
  display(){
    this.hide();this.containerEl.replaceChildren();
    const owner=this.owner;
    const root=add(this.containerEl,'div','zx-prefs zh-theme-'+zThemeKey(owner.options.theme));
    const card=(name,key)=>{
      const section=add(root,'section','zx-pref-card zx-pref-'+key);
      add(section,'h3','zx-pref-heading',name);return section;
    };
    const general=card('常规','general'),layout=card('主题与布局','layout');
    const tasks=card('待办','tasks'),projects=card('项目','projects');
    const data=card('数据与模板','data');
    zAISettings(owner.ai,root);
    const categories=zCategorySettings(root,owner);categories.classList.add('zx-pref-card','zx-pref-agenda');
    const controls=[];
    const choice=(parent,key,name,values,numeric=false)=>{
      const label=add(parent,'label','zx-pref-choice');add(label,'span','',name);
      const select=add(label,'select');select.name=key;
      for(const [value,text] of values)add(select,'option','',text).value=String(value);
      select.value=String(owner.options[key]??values[0][0]);
      select.onchange=async()=>{
        const value=numeric?Number(select.value):select.value;
        if(!values.some(([v])=>v===value)){select.value=String(owner.options[key]);return}
        select.disabled=true;
        try{await owner.updateOptions({[key]:value})}
        catch{select.value=String(owner.options[key]);new Notice('设置未保存，请检查插件目录的写入权限。');return}
        finally{select.disabled=false}
        if(key==='donePreview'||key==='projectFilter')zRefreshViews(owner);
      };
      return select;
    };
    for(const [parent,key,label,desc] of [
      [general,'showNotes','最近页显示最近编辑','显示最近编辑的十篇 Markdown 笔记。'],
      [tasks,'allowUndo','允许撤销待办完成','完成待办后显示撤销操作。'],
      [projects,'showProgress','显示项目进度','在项目列表中显示完成进度。'],
      [general,'mobileEntry','移动端快捷入口','在移动端显示工作台入口。'],
      [general,'startup',Platform.isMobile?'启动时打开知行工作台':'启动时在中间打开工作台','默认关闭。开启后自动进入工作台标签页，保留其他标签页。']
    ])new Setting(parent).setName(label).setDesc(desc).addToggle(toggle=>{
      controls.push(toggle);
      toggle.setValue(owner.options[key]).onChange(async value=>{
        controls.forEach(c=>c.setDisabled(true));
        try{await owner.updateOptions({[key]:value})}
        catch{toggle.setValue(owner.options[key]);new Notice('设置未保存，请检查插件目录的写入权限。');return}
        finally{controls.forEach(c=>c.setDisabled(false))}
        if(key==='showProgress'||key==='allowUndo')return zRefreshViews(owner);
        if(key==='startup'||key==='mobileEntry')return;
        for(const {view} of zWorkbenchLeaves(owner)){
          if(view?.activeSection==='recent'){view.renderHome();view.renderRecent()}
        }
      });
    });
    add(general,'small','','快捷键：设置 → 快捷键 → 搜索「知行工作台」。');
    const gear=button(layout,'外观与偏好 · '+zThemes[zThemeKey(owner.options.theme)].name,()=>{
      owner.layoutEditor?.close();
      const editor=owner.layoutEditor=new ZLayoutEditor(owner,gear);editor.open();
      editor.box.addEventListener('close',()=>{
        if(root.parentElement!==this.containerEl)return;
        if(editor.saved)this.display();
        else if(categories.querySelector('.zx-category-save').disabled)categories.querySelector('.zx-category-reset').click();
      },{once:true});
    },'zx-edit-layout');
    choice(projects,'projectFilter','默认项目状态',['进行中','已完成','已归档'].map(value=>[value,value]));
    button(projects,'管理项目文件夹',()=>new ZFolders(owner).open(),'zx-edit-folders');
    button(data,'数据健康中心',()=>zOpenHealth(owner),'zx-health');
    button(data,'备份与恢复',()=>zOpenBackup(owner),'zx-backup');
    button(data,'管理模板',()=>zOpenTemplates(owner),'zx-open-templates');
    button(data,'本地回收站',()=>owner.manage(),'zx-open-trash');
  }
}
