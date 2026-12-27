function zPreferenceRanges(root,owner,done){
  const box=add(root,'div','zo-form zx-ranges');
  add(box,'h3','','任务时间范围');
  add(box,'small','','从今天算起，输入后自动保存。');
  const fields=add(box,'div','zx-pref-days');
  const [first,last]=['near','far'].map((key,i)=>{
    const label=add(fields,'label','',i?'较长范围（天）':'较短范围（天）');
    const input=add(label,'input');input.type='number';input.name=key;
    input.min='2';input.max='365';input.step='1';input.value=String(owner.options[key]);
    return input;
  });
  const status=add(box,'small','zx-range-status');status.setAttribute('role','status');
  let timer,revision=0,pending=0;
  function validate(){
    const ok=zValidRange(first.valueAsNumber,last.valueAsNumber);
    for(const field of [first,last])field.setAttribute('aria-invalid',String(!ok));
    status.classList.toggle('is-error',!ok);
    status.textContent=ok?'':'请输入 2–365 之间的整数，较长范围须大于较短范围。';
    return ok;
  }
  async function save(){
    clearTimeout(timer);timer=null;
    if(!validate())return;
    const near=first.valueAsNumber,far=last.valueAsNumber;
    if(!pending&&near===owner.options.near&&far===owner.options.far)return;
    const current=++revision;pending++;status.textContent='正在保存…';
    try{await owner.updateOptions({near,far})}
    catch{
      if(current===revision){status.classList.add('is-error');status.textContent='未能保存，请检查插件目录写入权限后重试。'}
      new Notice('未能保存任务时间范围，请重试。');return;
    }finally{pending--}
    if(current===revision){status.textContent='已保存';done?.()}
    zRefreshViews(owner);
  }
  for(const field of [first,last]){
    field.oninput=()=>{
      revision++;clearTimeout(timer);timer=null;
      if(validate())timer=setTimeout(save,500);
    };
    field.onblur=()=>{if(timer!=null||(!pending&&status.classList.contains('is-error')))return save()};
  }
  return ()=>{if(timer!=null)return save()};
}
class Preferences extends PluginSettingTab {
  constructor(app,plugin){super(app,plugin);this.owner=plugin}
  hide(){
    this.flushRanges?.();this.flushRanges=null;
    this.syncSettings?.unsubscribe();this.syncSettings=null;
    this.unsubscribe?.();this.unsubscribe=null;
    if(this.owner.ledger)this.owner.ledger.render=null;
  }
  display(){
    this.hide();this.containerEl.replaceChildren();
    const owner=this.owner,plan=owner.plan;
    const root=add(this.containerEl,'div','zx-prefs zh-theme-'+zThemeKey(owner.options.theme));
    const card=(name,key)=>{
      const section=add(root,'section','zx-pref-card zx-pref-'+key);
      add(section,'h3','zx-pref-heading',name);return section;
    };
    const general=card('常规','general'),layout=card('主题与布局','layout');
    const tasks=card('任务','tasks'),projects=card('项目','projects');
    const data=card('数据与模板','data');
    zAISettings(owner.ai,root);
    const sync=card('CalDAV 同步','sync');
    const overview=add(sync,'div','zx-pref-overview');
    const manage=add(sync,'details','zx-manage-connection');add(manage,'summary','','管理连接');
    const pause=zConnection(manage,plan);
    const advanced=add(sync,'details','zx-pref-advanced');add(advanced,'summary','','高级设置');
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
        if(key==='syncMinutes')renderSync();
        if(key==='donePreview'||key==='projectFilter')zRefreshViews(owner);
      };
      return select;
    };
    for(const [parent,key,label,desc] of [
      [tasks,'showTasks','首页显示任务概览','关闭后仍可用「任务」入口。'],
      [tasks,'autoTasks','进入首页时自动汇总任务','在本机读取笔记任务与 CalDAV 待办，不上传。'],
      [projects,'showProjects','首页显示项目','只展示手动选择的项目文件夹。'],
      [general,'showNotes','首页显示最近笔记','显示最近修改的五篇 Markdown 笔记。'],
      [advanced,'autoSchedule','自动读取本地日程快照',`仅在未连接 CalDAV 时生效。请将 ${SNAPSHOT} 排除同步，文件含明文日程。打开工作台时读取，每分钟检查更新。`],
      [tasks,'allowUndo','允许撤销任务完成','完成任务后显示撤销操作。'],
      [projects,'showProgress','显示项目进度','在项目列表中显示完成进度。'],
      [general,'mobileEntry','移动端快捷入口','在移动端显示工作台入口。'],
      [general,'startup','启动时打开知行工作台','保留其他标签页。建议只启用一个启动入口。']
    ])new Setting(parent).setName(label).setDesc(desc).addToggle(toggle=>{
      controls.push(toggle);
      toggle.setValue(owner.options[key]).onChange(async value=>{
        controls.forEach(c=>c.setDisabled(true));
        try{await owner.updateOptions({[key]:value})}
        catch{toggle.setValue(owner.options[key]);new Notice('设置未保存，请检查插件目录的写入权限。');return}
        finally{controls.forEach(c=>c.setDisabled(false))}
        if(key==='showProgress'||key==='allowUndo')return zRefreshViews(owner);
        if(key==='startup'||key==='mobileEntry')return;
        for(const {view} of owner.app.workspace.getLeavesOfType(TYPE)){
          if(key==='autoSchedule')view?.schedule?.configure(value&&!plan.config);
          else if(view?.atHome)view.showHome();
        }
        if(key==='autoSchedule')this.syncSettings?.render();
      });
    });
    add(general,'small','','快捷键：设置 → 快捷键 → 搜索「知行工作台」。');
    const gear=button(layout,'外观与偏好 · '+zThemes[zThemeKey(owner.options.theme)].name,()=>{
      owner.layoutEditor?.close();
      const editor=owner.layoutEditor=new ZLayoutEditor(owner,gear);editor.open();
      editor.box.addEventListener('close',()=>{if(editor.saved&&this.syncSettings&&root.parentElement===this.containerEl)this.display()},{once:true});
    },'zx-edit-layout');
    this.flushRanges=zPreferenceRanges(tasks,owner);
    choice(tasks,'donePreview','已完成任务每页条数',Array.from({length:10},(_,i)=>[i+1,`${i+1} 条`]),true);
    choice(projects,'projectFilter','默认项目状态',['进行中','已完成','已归档'].map(value=>[value,value]));
    button(projects,'管理项目文件夹',()=>new ZFolders(owner).open(),'zx-edit-folders');
    zDataCenter(data,owner);
    button(data,'管理模板',()=>zOpenTemplates(owner),'zx-open-templates');
    if(owner.ledger.state.enabled&&!owner.records.state.enabled)zLedgerSettings(data,owner.ledger);
    choice(advanced,'syncMinutes','自动同步频率',[5,15,30,60].map(n=>[n,`每 ${n} 分钟`]),true);
    const keys=['home','work','personal'];
    const calendar=choice(advanced,'defaultCalendar','新日程默认日历',[['','自动选择'],...keys.map(k=>[k,zCalendarName(plan.config,k)])]);
    add(advanced,'small','','首选日历不可用时，使用第一个可用日历。同步频率仅在管理连接中启用自动同步后生效。');
    this.syncSettings=zScheduleSettings(sync,owner);
    pause.classList.add('zx-pause-sync');sync.querySelector('.zh-settings-bar').append(pause);
    function renderSync(){
      const config=plan.config;
      overview.replaceChildren();
      add(overview,'strong','',!config?'未连接':config.auto?`自动同步 · 每 ${owner.options.syncMinutes} 分钟`:'已连接 · 手动同步');
      const connected=keys.filter(key=>config?.urls[key]);
      for(const [index,key] of keys.entries()){
        const option=calendar.options[index+1];option.textContent=zCalendarName(config,key);
        option.disabled=!!connected.length&&!connected.includes(key);
      }
      if(config){
        add(overview,'small','','日程 · '+(connected.map(key=>zCalendarName(config,key)).join('、')||'未接入'));
        add(overview,'small','','待办 · '+(config.urls.inbox?zCalendarName(config,'inbox'):'未接入'));
      }else add(overview,'small','','记录仅保存在本地。展开「管理连接」，测试通过后再保存账号和日历。');
      pause.hidden=!config?.auto;pause.disabled=!!plan.busy||!!plan.unavailable;
    }
    renderSync();this.unsubscribe=plan.subscribe(renderSync);
  }
}
