// Tables are views, not a second store. Render only a single page; keep the editor
// outside the scrolling grid so a refresh cannot replace an in-progress edit.
function zMountTables(view){
  const {board,schedule,owner}=view;
  let active;
  const open=tasks=>{
    if(active)return;
    active=new ZWorkbenchTable(view,tasks,()=>{active=null});
    active.open();
  };
  const triggers=[board,schedule].map(source=>{
    const head=source.panel.querySelector('.zh-head'),tasks=source===board;
    const trigger=button(head,'',()=>open(tasks),'zt-open zh-create');
    trigger.title='查看全部';
    trigger.setAttribute('aria-label',trigger.title);trigger.setAttribute('aria-haspopup','dialog');
    zActionIcon(trigger,'M3.5 5.5h.4M3.5 12h.4M3.5 18.5h.4M8 5.5h13M8 12h13M8 18.5h13');
    head.insertBefore(trigger,tasks?head.querySelector('.zh-add-task'):head.querySelector('.zh-add-event'));
    return trigger;
  });
  view.refreshTables=()=>active?.draw();
  const unsubscribe=owner.plan.subscribe(()=>active?.draw());
  return ()=>{unsubscribe();active?.close();view.refreshTables=null;for(const b of triggers)b.remove()};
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
class ZWorkbenchTable{
  constructor(view,tasks,finish){
    this.view=view;this.tasks=tasks;this.plan=view.owner.plan;this.finish=finish;
    this.page=0;this.size=20;this.order='createdAt';this.direction=-1;
    this.scope=tasks?view.board.scope?.key:'';
  }
  open(){
    const {view,tasks}=this,doc=view.root.ownerDocument;
    const theme=zThemeClasses.find(name=>view.root.classList.contains(name))||'zh-theme-'+zThemeKey(view.owner.options.theme);
    const box=this.box=add(doc.body,'dialog','zt-table '+theme);
    const win=doc.defaultView,vv=win.visualViewport,colors=win.getComputedStyle(view.root);
    const fit=()=>{
      const mobile=Platform.isMobile||win.innerWidth<=680||win.matchMedia('(pointer:coarse)').matches;
      const visible=mobile&&vv&&vv.scale===1;
      const height=visible?vv.height:win.innerHeight;
      box.classList.toggle('zt-mobile',mobile);
      this.heading.textContent=title;box.setAttribute('aria-label',this.heading.textContent);
      box.classList.toggle('zt-short',height<=530);
      box.classList.toggle('zt-tight',height<=350);
      box.style.setProperty('--zt-height',visible?height+'px':'100dvh');
      box.style.setProperty('--zt-top',visible?vv.offsetTop+'px':'0px');
    };
    win.addEventListener('resize',fit);vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);
    this.stopFit=()=>{win.removeEventListener('resize',fit);vv?.removeEventListener('resize',fit);vv?.removeEventListener('scroll',fit)};
    for(const name of ['--jade','--cal-ink','--cal-wash','--cal-paper','--cal-muted','--cal-edge'])box.style.setProperty(name,colors.getPropertyValue(name));
    const title=tasks?'全部任务':'全部日程';
    const header=add(box,'header');this.heading=add(header,'strong','',title);fit();
    this.total=add(header,'small');this.total.setAttribute('role','status');
    const close=button(header,'×',()=>this.close(),'zt-close');close.setAttribute('aria-label','关闭');
    const tools=add(box,'div','zt-filters');
    const change=()=>{this.page=0;this.draw(true)};
    const query=this.query=add(tools,'input','zt-search');query.type='search';query.placeholder=tasks?'搜索任务、项目、标签或路径':'搜索日程、地点、项目或日历';query.setAttribute('aria-label',query.placeholder);
    query.oninput=change;
    const select=(label,options)=>{
      const el=add(tools,'select');el.setAttribute('aria-label',label);
      for(const [value,text] of options)add(el,'option','',text).value=value;
      el.onchange=change;return el;
    };
    this.when=select('时间范围',tasks?[['all','全部日期'],...taskFilters(new Date(),view.owner.options).map(([label],i)=>[String(i),label])]:[['all','全部日期'],['today','今天'],['month','所选月'],['day','所选日']]);
    if(tasks)this.when.value='all';
    this.filter=select(tasks?'任务筛选':'日程筛选',tasks?[['all','全部任务'],['open','未完成'],['done','已完成'],['important','重要'],['urgent','紧急'],['note','笔记任务'],['plan','独立待办']]:[['all','全部日历'],...Object.keys(planNames).filter(k=>k!=='inbox').map(k=>[k,zCalendarName(this.plan.config,k)])]);
    if(this.scope){const scope=add(header,'small','zt-scope',this.scope);scope.title='项目：'+this.scope}
    this.message=add(box,'small','zt-message');this.message.setAttribute('role','alert');
    this.editor=add(box,'form','zt-editor');this.editor.hidden=true;
    const wrap=this.wrap=add(box,'div','zt-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',tasks?'任务记录':'日程记录');
    wrap.setAttribute('aria-description',tasks?'点标题编辑或定位笔记，点截止日期修改。':'点标题或地点修改，点详情调整起止时间。全天结束日不含当天。');
    const table=add(wrap,'table',tasks?'zt-tasks':'zt-events');table.setAttribute('aria-label',title);
    const head=add(add(table,'thead'),'tr');this.headers=[];
    const cols=tasks?[['title','任务名称'],['done','完成'],['due','截止日期'],['priority','优先级'],['project','项目'],['source','来源']]:[['title','日程名称'],['start','开始'],['end','结束'],['location','地点'],['calendar','日历'],['project','项目']];
    cols.splice(tasks?2:1,0,['createdAt','创建时间']);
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
    const bar=add(box,'footer');this.prev=button(bar,'上一页',()=>this.turn(-1));this.pages=add(bar,'small');this.next=button(bar,'下一页',()=>this.turn(1));
    box.oncancel=e=>{e.preventDefault();if(this.editor.hidden)this.close();else this.cancelEdit()};
    box.onclose=()=>this.close();box.showModal();view.tableUndoHost=box;close.focus();this.draw(true);
  }
  close(){
    if(!this.box)return;
    this.stopFit();
    if(this.view.board.undo?.parentElement===this.box)this.box.ownerDocument.body.append(this.view.board.undo);
    this.view.tableUndoHost=null;this.box.onclose=null;this.box.close();this.box.remove();this.box=null;this.finish();
  }
  turn(n){this.page+=n;this.draw(true)}
  error(e){this.message.textContent=e?.message||'记录未能更新，请核对后重试。'}
  rows(){
    const {view,plan,tasks,scope}=this,records=plan.items(),filter=this.filter.value;
    const q=this.query.value.trim().toLocaleLowerCase(),has=(...parts)=>!q||parts.join(' ').toLocaleLowerCase().includes(q);
    if(tasks){
      const rows=[],match=this.when.value==='all'?()=>true:taskFilters(new Date(),view.owner.options)[+this.when.value][1];
      const take=(task,done)=>{
        if(!match(task))return;
        const item=task.planItem,mark=item||task.mark||{},title=task.text;
        const tags=new Set(mark.tags||[]);
        if(!item)for(const m of task.raw.matchAll(/(?:^|\s)#([\p{L}\p{N}_\/-]+)/gu))tags.add(m[1]);
        const important=!!mark.important||tags.has('重要'),urgent=!!mark.urgent||tags.has('加急')||tags.has('紧急');
        const project=mark.project||(!item&&view.owner.options.projects?.find(key=>task.path.startsWith(key+'/')))||'';
        const source=!item?'笔记':item.linked?'CalDAV':'本地';
        if(!has(title,project,[...tags].join(' '),task.path,source))return;
        if(!({all:true,open:!done,done,important,urgent,note:!item,plan:!!item})[filter])return;
        rows.push({item,task,title,due:task.due||'',done,project,source,important,urgent,priority:Number(urgent)*2+Number(important),readonly:!!item?.readonly});
      };
      for(const t of view.board.rows)if(!t.planItem)take(t,false);
      for(const t of view.board.finished)if(!t.planItem)take(t,true);
      for(const item of records)if(item.kind==='todo'&&!['conflict','deleted'].includes(item.state)&&(!scope||item.project===scope)){
        take({source:'plan',planItem:item,text:item.title||'未命名任务',due:item.due||''},!!item.done);
      }
      return rows;
    }
    const selected=view.agenda.selected,when=this.when.value,day=when==='today'?zAgendaToday():selected;
    const items=new Map(records.map(i=>[i.id,i])),rows=[];
    for(const e of [...zAgenda(records),...(view.schedule.data?.rows||[])]){
      if(filter!=='all'&&e.calendar!==filter)continue;
      if(when==='month'?(e.first.slice(0,7)>day.slice(0,7)||e.last.slice(0,7)<day.slice(0,7)):when!=='all'&&(day<e.first||day>e.last))continue;
      const item=items.get(e.id),calendar=zCalendarName(plan.config,e.calendar),project=item?.project||'',location=item?.location||'';
      if(!has(e.title,location,project,calendar))continue;
      const start=item?.start||(e.full?e.first:e.first+'T'+e.from),end=item?.end||(!item?(e.full?ZIcal.shift(e.last,1440):e.last+'T'+e.to):'');
      rows.push({title:e.title,start,end,location,calendar,project,item,readonly:!item||item.readonly||item.state==='conflict'});
    }
    return rows;
  }
  draw(reset=false){
    if(!this.box)return;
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
    const pages=Math.max(1,Math.ceil(rows.length/this.size));this.page=Math.max(0,Math.min(this.page,pages-1));
    this.total.textContent=rows.length+' 条';this.pages.textContent=`${this.page+1} / ${pages}`;
    this.prev.disabled=!this.page;this.next.disabled=this.page+1>=pages;
    const pos=this.wrap.scrollTop;this.body.replaceChildren();
    if(!rows.length)add(add(this.body,'tr'),'td','zt-empty','没有符合条件的记录').colSpan=this.headers.length+1;
    for(const row of rows.slice(this.page*this.size,(this.page+1)*this.size))this.renderRow(row);
    this.wrap.scrollTop=reset?0:pos;
  }
  renderRow(row){
    const tr=add(this.body,'tr'),{title,item,task,done,readonly}=row;
    const cell=(text,cls)=>add(tr,'td',cls||'',text);
    const edit=(key,label)=>{
      const td=cell(null,'zt-'+key),text=row[key]||'未设';
      if(readonly){td.textContent=text;return}
      const b=button(td,text,()=>item?this.edit(item,key,label):this.details(row));
      b.title=text;b.setAttribute('aria-label',(item?'修改'+label:'定位笔记')+'：'+title);
    };
    edit('title','标题');
    if(task){
      const check=add(cell(null,'zt-check'),'input');check.type='checkbox';check.checked=done;check.disabled=readonly||!!item&&!!this.plan.busy;
      check.setAttribute('aria-label',(done?'取消完成':'完成')+'：'+title);
      check.onchange=async()=>{
        this.message.textContent='';
        const result=await this.view.board.complete(task,check,!done);
        if(result===false)this.error(Error('状态未更改，请核对原记录后重试。'));
        this.draw();
      };
      if(done)tr.classList.add('zt-finished');
    }
    const created=cell(row.createdAt?chinaStamp(row.createdAt).replace('T',' '):'—','zt-created');
    created.title=row.createdAt?'北京时间 '+new Date(row.createdAt+28800000).toISOString().slice(0,-1).replace('T',' '):'创建时间未知';
    if(task){
      if(item)edit('due','截止日期');else cell(row.due||'未设','zt-due');
      const flags=cell(null,'zt-flags');
      if(row.urgent)add(flags,'span','zt-urgent','紧急');if(row.important)add(flags,'span','zt-important','重要');
      if(!row.priority){flags.textContent='—';flags.classList.add('zt-absent')}
      cell(row.project||'—','zt-project');cell(row.source,'zt-source').title=task.path||row.source;
    }else{
      const start=cell(null,'zt-start');
      add(start,'time','zt-desktop-time',row.start.replace('T',' ')).dateTime=row.start;
      add(start,'div','zt-card-time',zEventCardTime(row.start,row.end));
      cell(row.end.replace('T',' ')||'—','zt-end');edit('location','地点');
      cell(row.calendar,'zt-calendar').title=row.calendar;cell(row.project||'—','zt-project');
    }
    for(const [key,label] of [['start','时间'],['end',row.end?.length===10?'结束（不含）':'结束'],['due','截止'],['project','项目'],['location','地点'],['created','创建']]){
      const el=tr.querySelector('.zt-'+key);if(!el)continue;
      el.dataset.label=label;
      if(el.textContent==='—'&&!el.querySelector('button'))el.classList.add('zt-absent');
    }
    const action=cell(null,'zt-action');
    if(readonly)action.textContent=item?.state==='conflict'?'冲突':'只读';
    else button(action,task&&!item?'原文':'详情',()=>this.details(row),'zt-detail');
  }
  details(row){
    if(!this.editor.hidden){this.error(Error('请先保存或取消当前编辑。'));return}
    try{
      if(row.item)this.plan.current(row.item);
      this.close();
      if(row.task)this.view.board.openTask(row.task);
      else this.view.owner.manage(row.start.slice(0,10),'','',row.item.id);
    }catch(e){if(this.box)this.error(e);else new Notice(e.message)}
  }
  cancelEdit(){this.editor.hidden=true;this.editor.replaceChildren();this.message.textContent='';this.wrap.focus()}
  edit(item,key,label){
    if(!this.editor.hidden){this.error(Error('请先保存或取消当前编辑。'));return}
    const form=this.editor;this.message.textContent='';form.hidden=false;
    add(form,'small','',label+' · '+item.title).title=item.title;
    const input=add(form,'input');input.type=key==='due'?'date':'text';input.value=item[key]||'';input.setAttribute('aria-label',label);input.required=key==='title';
    const save=add(form,'button','zt-save','保存');save.type='submit';
    button(form,'取消',()=>this.cancelEdit()).type='button';
    form.onsubmit=e=>{
      e.preventDefault();
      try{
        this.plan.current(item);
        if(input.value.trim()!==(item[key]||''))this.plan.save({...item,[key]:input.value.trim()});
        this.cancelEdit();this.draw();
      }catch(e){this.error(e)}
    };
    input.focus();
  }
}
