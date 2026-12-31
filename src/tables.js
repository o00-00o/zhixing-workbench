// Tables are views, not a second store. Keep an edit in its source cell.
function zMountTables(view){
  const {board,schedule,owner}=view;
  let active;
  const icon=(btn,list)=>{
    btn.replaceChildren();btn.title=list?'切换到卡片':'切换到列表';btn.setAttribute('aria-label',btn.title);
    zActionIcon(btn,list?'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z':'M3 5h1M3 12h1M3 19h1M8 5h13M8 12h13M8 19h13');
  };
  const open=tasks=>{
    if(active){active.close();return}
    const root=view.root,previous=root.scrollTop;
    active=new ZWorkbenchTable(view,tasks,()=>{active=null;root.scrollTop=previous});
    active.open();
  };
  view.closeTable=()=>active?.close();
  const dock=add(view.root,'div','zh-page-tools');view.root.querySelector('nav.zh-actions').after(dock);
  [board,schedule].forEach(source=>{
    const head=source.panel.querySelector('.zh-head'),tasks=source===board;
    const trigger=button(head,'',()=>open(tasks),'zt-open zh-create');
    zActionIcon(trigger,'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 9h18M3 14h18M10 9v11');
    trigger.title=tasks?'打开待办表格':'打开日程表格';trigger.setAttribute('aria-label',trigger.title);trigger.setAttribute('aria-haspopup','dialog');
    const rail=add(dock,'div',tasks?'zh-tools-tasks':'zh-tools-agenda');
    add(rail,'strong','',tasks?'待办':'日程');
    rail.append(trigger,head.querySelector(tasks?'.zh-add-task':'.zh-add-event'));head.hidden=true;
    return trigger;
  });
  const projects=view.projects,rail=add(dock,'div','zh-tools-projects');
  add(rail,'strong','','项目');
  const toggle=button(rail,'',()=>{projects.layout=projects.layout==='list'?'grid':'list';projects.draw()},'zh-create zh-project-toggle');
  zCreateButton(rail,'folder',()=>new ZFolders(owner).open(),'zh-folders');
  view.syncProjectTools=()=>{rail.hidden=!!projects.selected;toggle.hidden=!projects.groups?.size;icon(toggle,projects.layout==='list')};
  view.syncProjectTools();view.refreshTables=()=>active?.draw();
  const unsubscribe=owner.plan.subscribe(()=>active?.draw());
  return ()=>{unsubscribe();active?.close(true);view.refreshTables=null;dock.remove()};
}
// All-day end dates are exclusive in the store; show the days actually occupied.
function zEventCardTime(start,end){
  if(start.length===10){
    const last=end&&end.length===10&&end>start?new Date(Date.parse(end)-86400000).toISOString().slice(0,10):start;
    return (last===start?start:start+' 至 '+last)+' · 全天';
  }
  const first=start.replace('T',' ');
  if(!end)return first;
  if(end.length>10&&end.slice(0,10)===start.slice(0,10))return first+' – '+end.slice(11);
  return first+' 至 '+end.replace('T',' ');
}
// Return each occurrence once, even if it occupies several dates in the range.
function zEventRange(item,start,end){
  if(!item.repeat)return item.start.slice(0,10)<=end&&(item.start.slice(0,10)>=start||(item.end||'')>start+'T00:00')?[item]:[];
  const local=zAgenda([item]),out=[];
  for(let ms=Date.parse(start);ms<=Date.parse(end);ms+=86400000){
    const day=new Date(ms).toISOString().slice(0,10);
    for(const e of zAgendaEntries(local,day)){
      if(day!==start&&e.first!==day)continue;
      const last=e.full||e.to==='24:00'?ZIcal.shift(e.last,1440):e.last;
      out.push({...item,start:e.first+item.start.slice(10),end:item.end?last+item.end.slice(10):''});
    }
  }
  return out;
}
class ZWorkbenchTable{
  constructor(view,tasks,finish){
    this.view=view;this.tasks=tasks;this.plan=view.owner.plan;this.finish=finish;
    this.order=tasks?'createdAt':'start';this.direction=tasks?-1:1;
    this.scope=tasks?view.board.scope?.key:'';
  }
  open(){
    const {view,tasks}=this,doc=view.root.ownerDocument;
    const theme=zThemeClasses.find(name=>view.root.classList.contains(name))||'zh-theme-'+zThemeKey(view.owner.options.theme);
    const box=this.box=add(view.root,'dialog','zt-table '+theme);
    const win=doc.defaultView,vv=win.visualViewport,colors=win.getComputedStyle(view.root);
    const fit=()=>{
      const mobile=Platform.isMobile||win.innerWidth<=760||win.matchMedia('(pointer:coarse)').matches;
      const visible=mobile&&vv&&vv.scale===1;
      const height=visible?vv.height:win.innerHeight;
      box.classList.toggle('zt-mobile',mobile);this.fitSheet?.(mobile);
      this.heading.textContent=title;box.setAttribute('aria-label',this.heading.textContent);
      box.classList.toggle('zt-short',height<=530);
      box.classList.toggle('zt-tight',height<=350);
      box.style.setProperty('--zt-height',visible?height+'px':'100dvh');
      box.style.setProperty('--zt-top',visible?vv.offsetTop+'px':'0px');
    };
    win.addEventListener('resize',fit);vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);
    const observer=new win.ResizeObserver(fit);observer.observe(view.root);
    this.stopFit=()=>{observer.disconnect();win.removeEventListener('resize',fit);vv?.removeEventListener('resize',fit);vv?.removeEventListener('scroll',fit)};
    for(const name of ['--jade','--cal-ink','--cal-wash','--cal-paper','--cal-muted','--cal-edge'])box.style.setProperty(name,colors.getPropertyValue(name));
    const title=tasks?'全部待办':'全部日程';
    const header=add(box,'header');this.heading=add(header,'strong','',title);fit();
    this.total=add(header,'small');this.total.setAttribute('role','status');
    const close=button(header,'×',()=>this.requestClose(),'zt-close');close.setAttribute('aria-label','关闭');
    const tools=add(box,'div','zt-filters');
    const change=()=>this.draw(true);
    const query=this.query=add(tools,'input','zt-search');query.type='search';query.placeholder=tasks?'搜索待办、看板、项目或备注':'搜索日程、地点、项目或日历';query.setAttribute('aria-label',query.placeholder);
    query.oninput=change;
    const select=(label,options)=>{
      const el=add(tools,'select');el.setAttribute('aria-label',label);
      for(const [value,text] of options)add(el,'option','',text).value=value;
      el.onchange=change;return el;
    };
    this.when=select('时间范围',tasks?[['all','全部日期'],...zTodoGroups().slice(1).map(g=>[g.key,g.label])]:[['all','全部日期'],['today','今天'],['month','所选月'],['day','所选日']]);
    if(tasks)this.when.value='all';
    this.filter=select(tasks?'待办筛选':'日程筛选',tasks?[['all','全部待办'],['open','未完成'],['done','已完成'],['important','重要'],['urgent','紧急']]:[['all','全部类别'],...zEventCategories(this.plan.config).map(c=>[c.id,c.name])]);
    if(this.scope){const scope=add(header,'small','zt-scope',this.scope);scope.title='项目：'+this.scope}
    this.message=add(box,'small','zt-message');this.message.setAttribute('role','alert');
    const wrap=this.wrap=add(box,'div','zt-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',tasks?'待办记录':'日程记录');
    wrap.setAttribute('aria-description','点击单元格编辑，点击表头排序。'+(tasks?'':'全天结束日不含当天。'));
    const table=add(wrap,'table',tasks?'zt-tasks':'zt-events');table.setAttribute('aria-label',title);
    const head=add(add(table,'thead'),'tr');this.headers=[];
    const flags=[['important','重要'],['urgent','紧急']];
    const cols=tasks?[['title','待办名称'],['done','完成'],...flags,['status','状态'],['due','截止日期'],['project','项目'],['source','看板']]:[['title','日程名称'],['start','开始'],['end','结束'],...flags,['location','地点'],['calendar','分类'],['project','项目']];
    cols.push(['createdAt','创建时间']);
    const sort=this.sort=add(header,'select','zt-sort');header.insertBefore(sort,close);sort.setAttribute('aria-label','排序方式');
    sort.onchange=()=>{const [key,sign]=sort.value.split(':');this.order=key;this.direction=Number(sign);change()};
    for(const [key,label] of cols){
      for(const sign of [1,-1])add(sort,'option','',label+(sign===1?' ↑':' ↓')).value=key+':'+sign;
      const th=add(head,'th');th.scope='col';
      const b=button(th,label,()=>{this.direction=this.order===key?-this.direction:key==='createdAt'?-1:1;this.order=key;change()});
      if(key==='createdAt')b.title='北京时间 · 未知时间排在最后';
      b.dataset.sort=key;this.headers.push({key,label,th,b});
    }
    add(head,'th','','操作').scope='col';this.body=add(table,'tbody');
    // A commit redraws rows, so continue the same click by record rather than by row index.
    this.body.addEventListener('click',e=>{
      const editing=this.editingCell;if(!editing||editing.cell.contains(e.target))return;
      const td=e.target.closest('td'),tr=td?.closest('tr');if(!tr?.dataset.id)return;
      const control=td.querySelector('button,input');if(!control||control.disabled)return;
      const column=td.cellIndex,selector=`tr[data-id="${CSS.escape(tr.dataset.id)}"]`;
      const occurrence=[...this.body.querySelectorAll(selector)].indexOf(tr);
      e.preventDefault();e.stopImmediatePropagation();
      if(!this.finishCell())return;
      const next=this.body.querySelectorAll(selector)[occurrence]?.cells[column]?.querySelector('button,input');
      if(next&&!next.disabled)next.click();
    },true);
    this.sheetZoom(header,table);
    box.oncancel=e=>{e.preventDefault();if(!this.editingCell)this.close();else this.cancelEdit()};
    box.onclose=()=>this.close();box.showModal();view.tableUndoHost=box;fit();this.draw(true);
    box.onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented){e.preventDefault();if(!this.editingCell)this.close();else this.cancelEdit()}};
  }
  sheetZoom(header,table){
    const {wrap,box}=this,win=wrap.ownerDocument.defaultView;
    let scale=1,start=null,blockUntil=0;
    const tools=add(header,'div','zt-zoom');tools.setAttribute('role','group');tools.setAttribute('aria-label','表格缩放');
    const control=(text,label,run)=>{const b=button(tools,text,run);b.title=label;b.setAttribute('aria-label',label);return b};
    const less=control('−','缩小表格',()=>apply(scale-.1));
    const reset=control('100%','恢复原始大小和位置',()=>{start=null;apply(1);wrap.scrollLeft=wrap.scrollTop=0});
    const more=control('＋','放大表格',()=>apply(scale+.1));
    const paint=()=>{
      table.style.zoom=String(scale);
      wrap.classList.toggle('zt-unfreeze',scale*320>wrap.clientWidth);
      reset.textContent=Math.round(scale*100)+'%';less.disabled=scale<=.3;more.disabled=scale>=2.5;
    };
    // Keep the same sheet coordinate beneath the moving midpoint. Only zoom the
    // table: filters and the active cell editor retain their hit sizes.
    const origin=(x=wrap.clientWidth/2,y=wrap.clientHeight/2)=>({x,y,u:(x+wrap.scrollLeft)/scale,v:(y+wrap.scrollTop)/scale});
    const apply=(value,anchor=origin(),point=anchor)=>{
      scale=Math.max(.3,Math.min(2.5,Math.round(value*1000)/1000));paint();
      wrap.scrollLeft=anchor.u*scale-point.x;wrap.scrollTop=anchor.v*scale-point.y;
    };
    const pair=touches=>{
      const a=touches[0],b=touches[1],r=wrap.getBoundingClientRect();
      return {x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top,d:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
    };
    const gesture=e=>{
      if(!box.classList.contains('zt-mobile'))return;
      if(e.touches.length!==2||e.type==='touchcancel'||!wrap.contains(e.touches[0].target)||!wrap.contains(e.touches[1].target)){
        if(start)blockUntil=win.performance.now()+360;
        start=null;return;
      }
      if(e.cancelable)e.preventDefault();
      const p=pair(e.touches);
      if(!start)start={...origin(p.x,p.y),scale,d:p.d};
      else apply(start.scale*p.d/start.d,start,p);
    };
    for(const type of ['touchstart','touchmove','touchend','touchcancel'])wrap.addEventListener(type,gesture,{passive:false});
    wrap.addEventListener('click',e=>{if(e.detail&&(start||win.performance.now()<blockUntil)){e.preventDefault();e.stopImmediatePropagation()}},true);
    this.fitSheet=()=>{start=null;paint()};
    wrap.setAttribute('aria-description',wrap.getAttribute('aria-description')+' 双指缩放或平移，点击百分比还原。');
    this.fitSheet(box.classList.contains('zt-mobile'));
  }
  requestClose(){
    if(!this.finishCell())return;
    this.close();
  }
  close(force=false){
    if(!this.box)return;
    if(this.editingCell&&!force){this.requestClose();return}
    this.stopFit();
    if(this.view.board.undo?.parentElement===this.box)this.box.ownerDocument.body.append(this.view.board.undo);
    this.view.tableUndoHost=null;this.box.onclose=null;this.box.close();this.box.remove();this.box=null;this.finish();
  }
  error(e){this.message.textContent=e?.message||'记录未能更新，请核对后重试。'}
  rows(){
    const {view,plan,tasks,scope}=this,records=plan.items(),filter=this.filter.value;
    const q=this.query.value.trim().toLocaleLowerCase(),has=(...parts)=>!q||parts.join(' ').toLocaleLowerCase().includes(q);
    if(tasks){
      const rows=[],when=this.when.value;
      const group=when==='all'?null:zTodoGroups().slice(1).find(g=>g.key===when);
      if(when!=='all'&&!group)return rows;
      for(const item of records){
        if(item.kind!=='todo'||item.state==='deleted'||scope&&item.project!==scope)continue;
        const {title,project,done,important,urgent,due,board,notes,status}=item;
        if(group&&!group.matches(item))continue;
        if(!({all:true,open:!done,done,important,urgent})[filter])continue;
        if(q&&!has(title,project,board,notes,status,...(item.tags||[])))continue;
        rows.push({item,task:item,title,due:due?due+(item.dueTime?' '+item.dueTime:''):'',done,status,project,source:board||'—',important:!!important,urgent:!!urgent,readonly:item.readonly||item.state==='conflict'});
      }
      return rows;
    }
    const selected=view.agenda.createDate(),when=this.when.value,day=when==='today'?zAgendaToday():selected;
    const rows=[],from=when==='month'?day.slice(0,7)+'-01':day,to=when==='month'?ZIcal.shift(shiftMonth(from,1),-1440):day;
    for(const item of records){
      if(item.kind!=='event'||item.state==='deleted'||!item.start||filter!=='all'&&item.calendar!==filter)continue;
      const calendar=zCalendarName(plan.config,item.calendar),project=item.project||'',location=item.location||'',title=item.title||'未命名';
      if(!has(title,location,project,calendar))continue;
      for(const {start,end} of when==='all'?[item]:zEventRange(item,from,to))rows.push({title,start,end:end||'',location,calendar,project,item,important:!!item.important,urgent:!!item.urgent,readonly:item.readonly||item.state==='conflict'});
    }
    return rows;
  }
  draw(reset=false){
    if(!this.box)return;
    if(this.editingCell)return;
    let rows;
    try{rows=this.rows()}catch(e){this.error(e);this.body.replaceChildren();return}
    const {order,direction}=this;this.sort.value=order+':'+direction;
    for(const {key,label,th,b} of this.headers){
      th.setAttribute('aria-sort',key!==order?'none':direction===1?'ascending':'descending');
      b.textContent=label+(key===order?(direction===1?' ↑':' ↓'):'');
    }
    for(const row of rows){
      const ms=row.item?.createdAt;
      row.createdAt=Number.isSafeInteger(ms)&&ms>0&&ms<=8640000000000000-28800000?ms:0;
    }
    if(order==='createdAt'){
      // Keep the source order for historical records and ties, even when reversing the sort.
      rows.sort((a,b)=>Number(!a.createdAt)-Number(!b.createdAt)||direction*(a.createdAt-b.createdAt));
    }else{
      const collator=new Intl.Collator('zh-CN',{numeric:true});
      rows.sort((a,b)=>Number(a[order]==='')-Number(b[order]==='')||direction*collator.compare(String(a[order]),String(b[order]))||collator.compare(a.title,b.title));
    }
    this.total.textContent=rows.length+' 条';
    const pos=this.wrap.scrollTop,fragment=this.body.ownerDocument.createDocumentFragment();
    if(!rows.length)add(add(fragment,'tr'),'td','zt-empty','没有符合条件的记录').colSpan=this.headers.length+1;
    for(const row of rows)this.renderRow(row,fragment);
    this.body.replaceChildren(fragment);
    this.wrap.scrollTop=reset?0:pos;
  }
  renderRow(row,parent){
    const tr=add(parent,'tr'),{title,item,task,done,readonly}=row;
    if(item?.id)tr.dataset.id=item.id;
    const cell=(text,cls)=>add(tr,'td',cls||'',text);
    const edit=(key,label,text=row[key]||'未设')=>{
      const td=cell(null,'zt-'+key);
      if(readonly){td.textContent=text;return td}
       const b=button(td,text,()=>this.edit(item,key,label,td));
      b.title=label+'：'+text;b.setAttribute('aria-label','修改'+label+'：'+title+'，'+text);
      td.onclick=e=>{if(e.target===td)b.click()};
      return b;
    };
    const priority=()=>{
      for(const key of ['important','urgent']){
        const label=key==='urgent'?'紧急':'重要',td=cell(null,'zt-flag'),toggle=button(td,'',()=>{
          if(!this.finishCell()||!toggle.isConnected)return;
          try{
            const current=this.plan.current(item);
            zAssert(!current.readonly&&!['conflict','deleted'].includes(current.state)&&!this.plan.busy,'记录已变化或正在同步，请稍后重试。');
            this.plan.save({...current,[key]:!current[key]});this.message.textContent='';
            if(toggle.isConnected)this.draw();
            this.body.querySelector(`[data-id="${CSS.escape(item.id)}"] [data-flag=${key}]`)?.focus({preventScroll:true});
          }catch(e){this.error(e)}
        },'zt-switch');
        toggle.dataset.flag=key;toggle.setAttribute('role','switch');toggle.setAttribute('aria-checked',String(!!row[key]));
        toggle.title=label+'：'+title+(item.repeat?' · 整个重复系列':'');toggle.setAttribute('aria-label',toggle.title);
        toggle.disabled=!!(readonly||this.plan.busy);zActionIcon(toggle,key==='urgent'?zUrgentPath:zImportantPath);
      }
    };
    edit('title','标题');
    if(task){
      const check=add(cell(null,'zt-check'),'input');check.type='checkbox';check.checked=done;check.disabled=readonly||!!item&&!!this.plan.busy;
      check.setAttribute('aria-label',(done?'取消完成':'完成')+'：'+title);
      check.onchange=async()=>{
        if(!this.finishCell()||!check.isConnected){check.checked=done;return}
        this.message.textContent='';
        const result=await this.view.board.complete(task,check,!done);
        if(result===false)this.error(Error('状态未更改，请核对原记录后重试。'));
        this.draw();
      };
      if(done)tr.classList.add('zt-finished');
      priority();edit('status','状态');edit('due','截止日期与时间');edit('project','项目');edit('source','看板');
    }else{
      const allDay=row.start.length===10;
       const start=edit('start','开始',allDay?zEventCardTime(row.start,row.end):row.start.replace('T',' '));
      edit('end',allDay?'结束日（含）':'结束',allDay?(row.end&&row.end>row.start?ZIcal.shift(row.end,-1440):row.start)+' · 全天':row.end?row.end.replace('T',' '):'—');priority();edit('location','地点');
      const category=edit('calendar','分类').closest('td');
      category.style.setProperty('--category-color',zCalendarColor(this.plan.config,item.calendar));
      if(item.repeat)add(start,'small','',({daily:'每天',weekly:'每周',monthly:'每月',yearly:'每年'})[item.repeat]+'重复');
      edit('project','项目');
    }
    const created=cell(row.createdAt?chinaStamp(row.createdAt).replace('T',' '):'—','zt-created');
    created.title=row.createdAt?'北京时间 '+new Date(row.createdAt+28800000).toISOString().slice(0,-1).replace('T',' '):'创建时间未知';
    const action=cell(null,'zt-action');
    if(readonly)action.textContent=item?.state==='conflict'?'冲突':'只读';
    else button(action,task&&!item?'原文':'详情',()=>this.details(row),'zt-detail');
  }
  details(row){
    if(!this.finishCell())return;
    try{
      if(row.item)this.plan.current(row.item);
      this.close();
      if(row.task)this.view.board.openTask(row.task);
      else this.view.owner.manage(row.start.slice(0,10),'','',row.item.id);
    }catch(e){if(this.box)this.error(e);else new Notice(e.message)}
  }
  cancelEdit(){
    if(!this.editingCell)return;
    const {cell,scrollTop,scrollLeft}=this.editingCell;this.editingCell=null;cell.closest('tr')?.removeAttribute('data-editing');cell.removeAttribute('aria-live');this.message.textContent='';
    const index=cell.closest('tr').sectionRowIndex,column=cell.cellIndex;
    this.draw();this.wrap.scrollTop=scrollTop;this.wrap.scrollLeft=scrollLeft;
    this.body.rows[index]?.cells[column]?.querySelector('button')?.focus({preventScroll:true});
  }
  finishCell(){
    const edit=this.editingCell;if(!edit)return true;
    edit.cell.querySelector('form').requestSubmit();
    if(this.editingCell)edit.cell.querySelector('input,select')?.focus({preventScroll:true});
    return !this.editingCell;
  }
  edit(item,key,label,cell){
    if(this.editingCell||!cell.isConnected)return;
    const savedScroll={scrollTop:this.wrap.scrollTop,scrollLeft:this.wrap.scrollLeft};
    const form=add(cell,'form','zt-cell-editor'),allDay=item.start?.length===10;this.editingCell={cell,...savedScroll};this.message.textContent='';
    form.noValidate=true;
    form.setAttribute('aria-label','修改'+label);
    if(item.repeat)add(form,'small','','修改整个重复系列');
    const fields=add(form,'div','zt-fields'),inputs=[];
    const field=(name,text,type='text',options=[])=>{
      const holder=add(fields,'label');if(['start','end','due'].includes(key))add(holder,'span','',text);
      const el=add(holder,type==='select'?'select':'input');el.name=name;el.setAttribute('aria-label',text);
      if(type==='select')for(const [value,caption] of options)add(el,'option','',caption).value=value;
      else el.type=type;
      if((key==='start'||key==='end')&&allDay&&name==='end')el.value=item.end&&item.end>item.start?ZIcal.shift(item.end,-1440):item.start;else el.value=item[name]||'';
      el.required=['start','end','title','calendar','status'].includes(name);
      inputs.push(el);return el;
    };
    if(key==='start'||key==='end'){
      const type=allDay?'date':'datetime-local';
      field('start','开始',type);field('end',allDay?'结束日（含）':'结束',type);
    }else if(key==='due'){
      const day=field('due','截止日期','date'),time=field('dueTime','时间（可选）','time');
      day.oninput=()=>{if(!day.value)time.value=''};
      time.oninput=()=>{if(time.value&&!day.value)day.value=zAgendaToday()};
    }else if(key==='calendar')field(key,label,'select',zEventCategories(this.plan.config).map(c=>[c.id,c.name]));
    else if(key==='status')field(key,label,'select',zPlanStates.map(s=>[s,s]));
    else if(key==='project'){
      const paths=new Set([...this.view.owner.options.projects,item.project]);
      field(key,label,'select',[['','不关联项目'],...[...paths].filter(Boolean).map(p=>[p,p])]);
    }else if(key==='source'){
      const input=field('board',label),list=add(form,'datalist');list.id='zt-board-'+crypto.randomUUID();input.setAttribute('list',list.id);
      for(const name of this.plan.boardLayout(item.project).labels)if(name)add(list,'option').value=name;
    }else field(key,label);
    const cancel=button(form,'×',()=>this.cancelEdit(),'zt-cancel');cancel.setAttribute('aria-label','取消修改');
    cancel.onpointerdown=e=>e.preventDefault();
    form.onsubmit=e=>{
      e.preventDefault();if(this.editingCell?.cell!==cell)return;
      try{
        const current=this.plan.current(item);
        zAssert(!current.readonly&&current.state!=='conflict'&&current.state!=='deleted','该项不能编辑');
        if(this.plan.busy)throw Error('计划正在保存，请稍后重试。');
        const changes={};
        for(const el of inputs){
          const value=el.type==='text'?el.value.trim():el.value;
          zAssert(el.validity.valid&&(!el.required||value),el.getAttribute('aria-label')+'不能为空或格式无效');
          if(value!==(item[el.name]??''))changes[el.name]=value;
        }
        if(key==='start'||key==='end'){
          const start=inputs[0].value,end=inputs[1].value;
          zAssert(allDay?end>=start:end>start,allDay?'结束日不能早于开始日':'结束时间必须晚于开始时间');
          changes.start=start;changes.end=allDay?ZIcal.shift(end,1440):end;
        }
        if(Object.keys(changes).length)this.plan.save({...item,...changes});
        const {scrollTop,scrollLeft}=this.editingCell;this.editingCell=null;cell.closest('tr')?.removeAttribute('data-editing');cell.removeAttribute('aria-live');this.message.textContent='';this.draw();this.wrap.scrollTop=scrollTop;this.wrap.scrollLeft=scrollLeft;
        if(!leaving)this.body.querySelector(`[data-id="${CSS.escape(item.id)}"] .zt-${CSS.escape(key)} button`)?.focus({preventScroll:true});
      }catch(e){this.error(e)}
    };
    let leaving=false;
    form.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.cancelEdit()}
      else if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();form.requestSubmit()}
    };
    form.addEventListener('focusout',e=>{
      if(form.contains(e.relatedTarget))return;
      const toControl=e.relatedTarget?.closest('td')&&this.body.contains(e.relatedTarget)&&e.relatedTarget.matches('button,input');
      setTimeout(()=>{
        if(!this.box||this.editingCell?.cell!==cell||form.contains(form.ownerDocument.activeElement))return;
        leaving=true;this.finishCell();leaving=false;
      },toControl?250:0);
    });
    const tr=cell.closest('tr');tr.dataset.editing=item.id;cell.setAttribute('aria-live','polite');
    const input=inputs.find(el=>el.name===key)||inputs[0];input.focus();
    if(input.tagName==='SELECT')input.onchange=()=>form.requestSubmit();
    if(input.tagName==='SELECT'||input.list){try{input.showPicker?.()}catch{/* The focused native control remains operable on older WebViews. */}}
  }
}
