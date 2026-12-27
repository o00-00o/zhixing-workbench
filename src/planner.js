async function zCreateNote(vault,folder,name,body){
  let dir=vault.getAbstractFileByPath(folder);
  if(!dir){
    try{dir=await vault.createFolder(folder)}catch(error){
      dir=vault.getAbstractFileByPath(folder);if(!dir)throw error;
    }
  }
  if(!Array.isArray(dir.children))throw Error(`${folder} 不是可用的文件夹`);
  for(let n=1;n<=1000;n++){
    const path=`${folder}/${name}${n===1?'':'-'+n}.md`;
    if(vault.getAbstractFileByPath(path))continue;
    try{return await vault.create(path,body)}catch(error){
      if(!vault.getAbstractFileByPath(path))throw error;
    }
  }
  throw Error('同名笔记过多，请检查目录');
}
class ZPlanner extends Modal {
  constructor(owner,date='',project='',createKind='',openId='',marksOnly=false){
    super(owner.app);this.plan=owner.plan;this.date=date;this.project=project;
    this.projects=owner.options?.projects||[];
    this.owner=owner;this.createKind=createKind;this.openId=openId;this.marksOnly=marksOnly;
  }
  onOpen(){
    this.contentEl.classList.add('zh-theme-'+zThemeKey(this.owner.options.theme));
    this.panel=add(this.contentEl,'div','zx-planner');
    this.status=add(this.panel,'div','zp-info');this.status.setAttribute('role','status');
    this.body=add(this.panel,'div');
    this.unsubscribe=this.plan.subscribe(()=>{
      this.status.textContent=this.plan.status;
      if(!this.editing&&!this.busy)this.list();
    });
    if(this.createKind){this.edit({kind:this.createKind});return}
    this.list();
  }
  onClose(){this.unsubscribe?.();this.contentEl.classList.remove(...zThemeClasses);this.contentEl.replaceChildren();this.panel=null}
  finish(){
    if(this.openId||this.createKind)this.close();else this.list();
  }
  async run(action){
    if(this.busy)return;
    this.busy=true;this.body.inert=true;
    try{
      await action();
      if(this.panel)this.finish();
    }catch(error){
      new Notice(error.message||String(error));
      if(this.panel&&!this.editing)this.list();
    }
    finally{
      this.busy=false;this.body.inert=false;
      if(this.panel)this.status.textContent=this.plan.status;
    }
  }
  projectOptions(select,selected,empty,extra=[]){
    if(empty)add(select,'option','',empty).value='';
    for(const path of new Set([...this.projects,...extra,selected]))if(path)add(select,'option','',path).value=path;
    select.value=selected||'';
  }
  list(){
    this.modalEl?.classList.remove('zp-editor-modal');
    this.panel.prepend(this.status);
    this.body.classList.remove('zp-editor','zp-event-editor','zp-task-editor');
    this.editing=false;this.body.replaceChildren();this.status.textContent=this.plan.status;
    const all=this.plan.items();
    if(this.openId){
      const item=all.find(x=>x.id===this.openId);
      if(!item){new Notice('记录已不存在，请刷新后重试。');this.close();return}
      if(item.state==='deleted'||(!this.marksOnly&&(item.readonly||item.state==='conflict')))this.row(item);
      else this.edit(item,this.marksOnly);
      return;
    }
    const bar=add(this.body,'div','zp-bar');
    if(!this.project){
      add(bar,'h2','','同步冲突与待删除');
      const issue=i=>i.state==='conflict'||i.state==='deleted';
      const issues=all.filter(issue);
      if(!issues.length)add(this.body,'p','zp-info','暂无同步冲突或待删除记录。');
      for(const item of issues)this.row(item);
      const toggle=button(this.body,this.showCompleted?'收起已完成待办':'查看已完成待办',()=>{
        this.showCompleted=!this.showCompleted;this.list();
      },'zp-completed');
      toggle.setAttribute('aria-expanded',String(!!this.showCompleted));
      if(this.showCompleted){
        const completed=all.filter(i=>i.kind==='todo'&&i.done&&!issue(i));
        if(!completed.length)add(this.body,'p','zp-info','暂无已完成待办。');
        for(const item of completed)this.row(item);
      }
      return;
    }
    add(bar,'h2','','项目日程与待办');
    const filter=add(this.body,'div','zp-bar');
    const date=add(filter,'input');date.type='date';date.value=this.date;date.setAttribute('aria-label','按日期筛选');
    date.onchange=()=>{this.date=date.value;this.list()};
    button(filter,'今天',()=>{this.date=chinaStamp(Date.now()).slice(0,10);this.list()});
    button(filter,'全部日期',()=>{this.date='';this.list()});
    const project=add(filter,'select','zp-project-filter');
    project.setAttribute('aria-label','按项目文件夹筛选');
    this.projectOptions(project,this.project,null,all.map(i=>i.project));
    project.onchange=()=>{this.project=project.value;this.list()};
    const day=this.date,items=all.filter(i=>{
      if(i.project!==this.project)return false;
      if(!day)return true;
      if(i.kind==='todo')return i.due===day;
      return i.end?i.start.slice(0,10)<=day&&i.end>day+'T00:00':i.start.slice(0,10)===day;
    });
    const when=i=>i.start||i.due||'9999';
    items.sort((a,b)=>when(a).localeCompare(when(b)));
    add(filter,'span','zp-info',`${items.length} 项 · 北京时间`);
    if(!items.length)add(this.body,'p','zp-info',day?'当天没有安排。无截止日期的待办请查看「全部日期」。':'暂无日程或待办。');
    for(const item of items)this.row(item);
  }
  row(item){
    const row=add(this.body,'article','zp-row'),todo=item.kind==='todo';
    const state={local:'仅本地',clean:'已同步',pending:'待同步',conflict:'同步冲突',deleted:'待删除'};
    const heading=add(row,'strong','',item.title||'未命名');
    if(item.done)heading.className='zp-done';
    const marks=add(row,'div','zp-marks');
    if(item.important)add(marks,'span','zp-important','重要');
    if(item.urgent)add(marks,'span','zp-urgent','紧急');
    if(item.project)add(marks,'span','zp-project',item.project);
    for(const tag of item.tags||[])add(marks,'span','zp-tag','#'+tag);
    const time=todo?(item.due?item.due+' 截止':'无截止日期'):!item.end?item.start.replace('T',' '):
      `${item.start.replace('T',' ')} 至 ${item.end.replace('T',' ')}${item.start.length===10?'（全天，不含结束日）':''}`;
    add(row,'div','zp-info',[todo?'待办':'日程',zCalendarName(this.plan.config,item.calendar),time,item.done?'已完成':'',item.readonly?'只读':state[item.state]].filter(Boolean).join(' · '));
    if(item.location)add(row,'div','zp-info',item.location);
    if(item.notes)add(row,'div','zp-notes',item.notes);
    const bar=add(row,'div','zp-bar');
    if(item.state==='deleted'){
      button(bar,'撤销删除',()=>this.run(()=>this.plan.restore(item)));return;
    }
    button(bar,'本机标记',()=>this.edit(item,true));
    if(item.state==='conflict'){
      add(row,'div','zp-info',item.remote?`远端：${item.remote.title} ${item.remote.start||item.remote.due||''}。采用服务端将丢弃本地修改。`:'远端未返回此记录。采用服务端将移除本机记录；如需保留请选择本地副本。');
      button(bar,'采用服务端',()=>this.confirm(bar,'确认采用',()=>this.plan.resolve(item,'remote')));
      button(bar,'保留本地副本',()=>this.run(()=>this.plan.resolve(item,'copy')));return;
    }
    if(item.readonly)return;
    if(todo)button(bar,item.done?'取消完成':'完成',()=>this.run(()=>this.plan.save({...item,done:!item.done})));
    button(bar,'编辑',()=>this.edit(item));
    button(bar,'删除',()=>{
      this.confirm(bar,'确认删除',()=>this.plan.remove(item));
      add(bar,'small','',item.linked?'下次同步将从群晖删除，届时不可撤销。':'仅本机记录，删除后不可恢复。');
    });
  }
  confirm(bar,label,action){
    bar.replaceChildren();button(bar,'取消',()=>this.list());button(bar,label,()=>this.run(action),'mod-warning');
  }
  edit(item,marksOnly=false){
    this.editing=true;this.body.replaceChildren();
    const event=item.kind==='event',day=item.start?.slice(0,10)||chinaStamp(Date.now()).slice(0,10);
    this.body.classList.add('zp-editor');
    this.modalEl?.classList.add('zp-editor-modal');
    this.body.classList.toggle('zp-event-editor',event&&!marksOnly);
    this.body.classList.toggle('zp-task-editor',!event&&!marksOnly);
    const heading=add(this.body,'h2','',marksOnly?'本机标记 · '+(item.title||'未命名'):(item.id?'编辑':'新增')+(event?'日程':'任务'));
    if(!marksOnly){
      zActionIcon(heading,event?'M3 6h18v15H3ZM7 3v5m10-5v5M3 11h18M8 15h3':'M4 4h16v16H4ZM8 12l3 3 5-6');
      add(heading,'small','',event?'北京时间':zCalendarName(this.plan.config,item.calendar||'inbox'));
    }
    const form=add(this.body,'form','zp-form');
    let section=form;
    function field(name,label,type,value){
      const wrap=add(section,'label',type==='checkbox'?'zp-check':'');
      add(wrap,'span','',label);
      const el=add(wrap,['select','textarea'].includes(type)?type:'input');el.name=name;
      if(el.tagName==='INPUT')el.type=type;
      if(type==='checkbox')el.checked=!!value;else el.value=value??'';
      return el;
    }
    const markFields=()=>{
      add(section,'small','zp-info','项目、优先级和标签不写入 CalDAV；启用数据源后会写入 Markdown。');
      const project=field('project','项目文件夹','select');
      this.projectOptions(project,item.id?item.project:this.project,'不关联项目');
      const labels=section;section=add(labels,'div','zp-flags');
      const important=field('important','重要','checkbox',item.important);
      const urgent=field('urgent','紧急','checkbox',item.urgent);
      section=labels;
      const tags=field('tags','标签（空格或逗号分隔）','text',(item.tags||[]).join(' '));
      return ()=>({project:project.value,important:important.checked,urgent:urgent.checked,
        tags:[...new Set(tags.value.split(/[\s,，、]+/).map(t=>t.replace(/^#+/,'')).filter(Boolean))]});
    };
    const actions=()=>{
      const fields=[...form.children];
      add(form,'div','zp-fields').append(...fields,this.status);
      const bar=add(form,'div','zp-bar');
      button(bar,'取消',()=>this.finish());
      const save=add(bar,'button','mod-cta','保存');save.type='submit';
    };
    if(marksOnly){
      const metadata=markFields();actions();
      form.onsubmit=e=>{e.preventDefault();this.run(()=>this.plan.mark({...item,...metadata()}))};
      this.panel.scrollTop=0;return;
    }
    const title=field('title','标题','text',item.title);title.required=true;
    title.placeholder=event?'日程名称':'要完成什么？';
    let calendar,start,end,due,done,location,alarm;
    if(event){
      calendar=field('calendar','日历','select');
      const keys=['home','work','personal'];
      const connected=keys.filter(key=>this.plan.config?.urls?.[key]);
      const choices=!item.id&&connected.length?connected:keys;
      if(item.calendar&&!choices.includes(item.calendar))choices.push(item.calendar);
      for(const key of choices)add(calendar,'option','',zCalendarName(this.plan.config,key)).value=key;
      const preferred=this.owner.options.defaultCalendar;
      calendar.value=item.id?item.calendar:choices.includes(preferred)?preferred:choices[0];
      calendar.disabled=!!item.linked;
      section=add(form,'div','zp-times');
      const all=field('allDay','全天','checkbox',item.start?.length===10);
      const type=all.checked?'date':'datetime-local';
      const endLabel=()=>all.checked?'结束（不含当天）':'结束';
      start=field('start','开始',type,item.start||day+'T09:00');end=field('end',endLabel(),type,item.end||day+'T10:00');
      start.required=end.required=true;
      const durations=add(section,'div','zp-presets');
      const elapsed=()=>end.valueAsNumber-start.valueAsNumber;
      let duration=elapsed(),clocks=[start.value.slice(11)||'09:00',end.value.slice(11)||'10:00'];
      const refresh=()=>{
        durations.hidden=all.checked;
        for(const b of durations.children){
          b.disabled=!start.value;
          b.setAttribute('aria-pressed',String(elapsed()===Number(b.dataset.ms)));
        }
        if(elapsed()>0)duration=elapsed();
      };
      for(const minutes of [30,60,90]){
        const b=button(durations,minutes+' 分钟',()=>{end.valueAsNumber=start.valueAsNumber+minutes*60000;refresh()});
        b.dataset.ms=String(minutes*60000);
      }
      start.onchange=()=>{
        if(start.value&&duration>0)end.valueAsNumber=start.valueAsNumber+duration;
        refresh();
      };
      end.onchange=refresh;refresh();
      all.onchange=()=>{
        end.parentElement.querySelector('span').textContent=endLabel();
        const a=start.value.slice(0,10)||day,b=end.value.slice(0,10)||a;
        if(all.checked)clocks=[start.value.slice(11)||'09:00',end.value.slice(11)||'10:00'];
        start.type=end.type=all.checked?'date':'datetime-local';
        start.value=all.checked?a:a+'T'+clocks[0];
        end.value=all.checked?new Date(Date.parse(b)+86400000).toISOString().slice(0,10):new Date(Date.parse(b)-86400000).toISOString().slice(0,10)+'T'+clocks[1];
        refresh();
      };
    }else{
      section=add(form,'div','zp-task-state');
      due=field('due','截止日期（可选）','date',item.due??this.date);
      done=field('done','已完成','checkbox',item.done);
      const days=add(section,'div','zp-presets');
      const today=chinaStamp(Date.now()).slice(0,10);
      due.onchange=()=>{for(const b of days.children)b.setAttribute('aria-pressed',String(b.dataset.day===due.value))};
      for(const [label,value] of [['今天',today],['明天',new Date(Date.parse(today)+86400000).toISOString().slice(0,10)],['无截止','']]){
        button(days,label,()=>{due.value=value;due.onchange()}).dataset.day=value;
      }
      due.onchange();
    }
    const more=add(form,'details','zp-more');
    zActionIcon(add(more,'summary','',event?'地点、提醒、备注及项目标记':'备注、项目、优先级和标签'),'M6 9l6 6 6-6');
    section=add(more,'div','zp-extra');
    if(event){
      location=field('location','地点','text',item.location);
      alarm=field('alarm','提前提醒（分钟，由日历客户端通知）','number',item.alarm);alarm.min='0';
      alarm.oninvalid=()=>{more.open=true};
    }
    const initialNotes=item.id?item.notes:zTemplateText(this.owner,item.kind,{title:'',project:this.project})||'';
    const notes=field('notes','备注','textarea',initialNotes);
    if(!item.id&&initialNotes)more.open=true;
    const metadata=markFields();section=form;
    let lastTemplate=notes.value;
    const syncDraft=()=>{
      if(item.id||notes.value!==lastTemplate)return;
      notes.value=zTemplateText(this.owner,item.kind,{title:title.value.trim(),project:form.elements.project.value});
      lastTemplate=notes.value;
    };
    if(!item.id){title.addEventListener('input',syncDraft);form.elements.project.addEventListener('change',syncDraft)}
    const destination=()=>item.linked?item.calendar:calendar?.value??'inbox';
    const willSync=()=>item.id?!!item.linked:!!this.plan.config?.urls?.[destination()];
    const status=add(form,'small','zp-info zp-destination');
    status.textContent=[this.owner.records?.state.enabled?'Markdown 数据源':this.owner.ledger?.state.enabled?'旧版总表':'',willSync()?'CalDAV 双向同步':'仅本地'].filter(Boolean).join(' · ');
    actions();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!title.value.trim())return new Notice('请填写标题');
      if(event&&end.value<=start.value)return new Notice('结束时间必须晚于开始时间');
      syncDraft();
      const data={...item,...metadata(),title:title.value.trim(),calendar:destination(),notes:notes.value,linked:willSync()};
      if(event)Object.assign(data,{start:start.value,end:end.value,location:location.value,alarm:alarm.value===''?null:alarm.valueAsNumber});
      else Object.assign(data,{due:due.value,done:done.checked});
      this.run(()=>this.plan.save(data));
    };
    title.focus();this.panel.scrollTop=0;
  }
}
