function zEventList(parent,rows,day,view,items){
  const list=add(parent,'div','zh-events'),{plan}=view.owner;
  for(const e of rows){
    const item=items.get(e.id),writable=item&&!item.readonly&&['local','clean','pending'].includes(item.state);
    const removable=plan.canRemove(item);
    const row=add(list,'div','zh-event'),body=writable||removable?button(row,'',null,'zh-event-body'):add(row,'div','zh-event-body');
    row.classList.toggle('is-important',!!item?.important);
    row.classList.toggle('is-urgent',!!item?.urgent);
    const time=add(body,'span','zh-event-time');
    if(e.full)add(time,'span','','全天');
    else{add(time,'span','',e.first<day?'00:00':e.from);add(time,'span','',e.last>day?'24:00':e.to)}
    const stripe=add(body,'i','zh-event-stripe');stripe.style.background=zCalendarColor(plan.config,item?.calendar??e.calendar);stripe.setAttribute('aria-hidden','true');
    const copy=add(body,'span','zh-event-copy'),title=add(copy,'span','zh-event-title');
    add(title,'span','',e.title);
    if(item?.important)zPriorityIcon(body);
    if(item?.repeat)add(title,'small','zh-repeat-label',({daily:'每天',weekly:'每周',monthly:'每月',yearly:'每年'})[item.repeat]);
    if(item?.notes?.trim())add(copy,'small','zh-event-description',item.notes.trim());
    if(!writable)row.title='只读日程';
    if(!writable&&!removable)continue;
    const action=zRowActions(row,'event','日程快捷操作',null,null,body);
    const run=fn=>()=>{try{plan.current(item);fn()}catch(error){new Notice(error.message)}};
    if(writable){
      action('edit',item.repeat?'编辑整组重复日程':'编辑日程','M14 5l5 5M4 20l5-1L21 7l-5-5L4 14Z',run(()=>{
        if(item.repeat)new Notice('编辑将应用到整组重复日程。');
        view.owner.manage(item.start.slice(0,10),'','',item.id);
      }));
      action('important',item.important?'取消重要':'标记重要',zImportantPath,run(()=>plan.mark({...item,important:!item.important})),item.important);
    }
    if(removable)action('delete',item.repeat?'删除整组重复日程':'删除日程',zTrashIcon,run(()=>{
      const warning=item.repeat?'这会删除整组重复日程，包括所有日期的安排。':'';
      new ZConfirmModal(view.app,item.repeat?'删除整组重复日程':'删除日程',`确认删除「${e.title}」？${warning}`,()=>plan.remove(item),view.owner).open();
    }));
  }
}
function zAgendaToday(){return chinaStamp(Date.now()).slice(0,10)}
class Schedule {
  constructor(view,root){
    this.view=view;this.panel=add(root,'section','zh-schedule');this.plan=view.owner.plan;
    const head=add(this.panel,'div','zh-head');
    zCreateButton(head,'event',()=>view.owner.manage(view.agenda?.createDate()||zAgendaToday(),'','event'),'zh-add-event');
    this.planInfo=add(this.panel,'small','zh-plan-status');this.planInfo.setAttribute('role','status');
    this.unsubscribe=this.plan.subscribe(()=>{
      this.redraw();view.scene?.paint();if(view.atHome)view.renderHome?.();
      if(view.projects&&!view.projects.panel.hidden)view.projects.load();
    });
    this.draw();
  }
  redraw(){
    // The schedule is the page that gets hidden; activation refreshes its data first.
    if(this.panel.hidden)this.current=zAgendaToday();
    else{this.draw();this.view.agenda?.redraw()}
    const board=this.view.board;
    if(board&&!board.panel.hidden&&!board.scanning)board.scan();
  }
  entries(day){return zAgendaEntries(this.local,day)}
  draw(){
    const records=this.plan.items();
    this.local=zAgenda(records);
    this.eventsById=new Map();
    for(const item of records)if(item.kind==='event'&&item.state!=='deleted')this.eventsById.set(item.id,item);
    this.planInfo.textContent=this.plan.unavailable?this.plan.status:'';
    this.current=zAgendaToday();
  }
}
function zDateHold(grid,create){
  let press,timer,blocked;
  const cancel=()=>{clearTimeout(timer);press=null};
  grid.onpointerdown=e=>{
    cancel();blocked=null;
    const day=e.target.closest('.zh-day');
    if(!day||!e.isPrimary||e.button!==0)return;
    press={id:e.pointerId,x:e.clientX,y:e.clientY,day};
    if(day.hasPointerCapture?.(e.pointerId)===false&&e.isTrusted)day.setPointerCapture(e.pointerId);
    timer=setTimeout(()=>{
      if(!day.isConnected||!press)return;
      blocked=day;cancel();create(day.dataset.date);
    },500);
  };
  grid.onpointermove=e=>{
    if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>9){blocked=press.day;cancel()}
  };
  grid.onpointerup=grid.onpointercancel=grid.onlostpointercapture=e=>{if(press?.id===e.pointerId)cancel()};
  grid.oncontextmenu=e=>{if(e.target.closest('.zh-day')&&(press||blocked))e.preventDefault()};
  grid.ondblclick=e=>{
    const day=e.target.closest('.zh-day');
    if(!day||e.button!==0||blocked===day)return;
    e.preventDefault();cancel();create(day.dataset.date);
  };
  grid.addEventListener('click',e=>{
    if(blocked&&blocked.contains(e.target)&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
    blocked=null;
  },true);
  return cancel;
}
class Agenda {
  constructor(view,root){
    this.view=view;this.panel=add(root,'section','zh-agenda');this.selected=zAgendaToday();this.mode='day';this.range='week';
    this.body=add(this.panel,'div','zh-agenda-body');
  }
  createDate(){return this.selected}
  activate(){this.draw(true)}
  pickMonth(trigger){
    const doc=trigger.ownerDocument,box=add(doc.body,'dialog','zh-month-picker zh-theme-'+zThemeKey(this.view.owner.options.theme));
    const [year,month]=this.selected.split('-').map(Number);
    let displayed=year;
    box.setAttribute('aria-label','选择月份');
    const header=add(box,'div','zh-picker-head');
    const prev=button(header,'‹',()=>show(displayed-1));prev.setAttribute('aria-label','上一年');
    const label=add(header,'strong');label.setAttribute('aria-live','polite');
    const next=button(header,'›',()=>show(displayed+1));next.setAttribute('aria-label','下一年');
    const months=add(box,'div','zh-picker-months');
    const show=y=>{
      displayed=y;label.textContent=y+' 年';prev.disabled=y<=1900;next.disabled=y>=9999;
      months.replaceChildren();
      for(let m=1;m<=12;m++){
        const b=button(months,m+' 月',()=>{box.close();this.choose(shiftMonth(this.selected,(y-year)*12+m-month),'.zh-month-choice')});
        b.setAttribute('aria-pressed',String(y===year&&m===month));
      }
    };
    box.addEventListener('close',()=>{box.remove();if(trigger.isConnected)trigger.focus({preventScroll:true})},{once:true});
    box.onclick=e=>{if(e.target===box){const r=box.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close()}};
    show(year);box.showModal();months.querySelector('[aria-pressed=true]')?.focus();
  }
  dates(start,count){
    return Array.from({length:count},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return dayKey(d)});
  }
  page(delta,focus){
    this.mode=this.range;
    if(this.range==='month')return this.choose(shiftMonth(this.visibleDate,delta),focus);
    const date=new Date(this.selected+'T12:00:00');date.setDate(date.getDate()+7*delta);this.choose(dayKey(date),focus);
  }
  draw(){
    const view=this.view,key=this.selected,today=zAgendaToday(),panel=this.body;
    this.cancelDateHold?.();
    this.visibleDate=key;
    panel.replaceChildren();
    const layout=add(panel,'div','zh-agenda-compact zh-agenda-layout');
    const month=add(layout,'section','zh-month');
    const anchor=new Date(key+'T12:00:00'),monthKey=key.slice(0,7),expanded=this.range==='month';
    const monday=new Date(anchor);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
    const week=this.dates(monday,7),cache=new Map();
    const events=d=>{if(!cache.has(d))cache.set(d,view.schedule.entries(d));return cache.get(d)};
    const bar=add(month,'div','zh-month-bar');
    const picker=button(bar,`${anchor.getFullYear()} 年 ${anchor.getMonth()+1} 月`,()=>this.pickMonth(picker),'zh-month-choice');picker.setAttribute('aria-haspopup','dialog');
    const nav=add(bar,'div','zh-calendar-controls');
    for(const delta of [-1,0,1]){
      const cls=delta<0?'.zh-prev':delta>0?'.zh-next':'.zh-today';
       const unit=expanded?'个月':'周';
       const label=delta===0?'今日':(delta<0?'上':'下')+unit;
       const b=button(nav,delta===0?label:'',()=>{
         if(delta)return this.page(delta,cls);
         this.mode='day';this.choose(zAgendaToday(),cls);
       },cls.slice(1));
       if(delta){b.setAttribute('aria-label',label);zActionIcon(b,delta<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7')}
     }
    const modes=add(nav,'div','zh-modes');modes.setAttribute('role','group');modes.setAttribute('aria-label','日历视图');
    for(const [mode,label] of [['week','周'],['month','月']]){
      const b=button(modes,label,()=>{this.range=this.mode=mode;this.draw();this.body.querySelector('.zh-modes [aria-pressed=true]')?.focus({preventScroll:true})});
      b.setAttribute('aria-pressed',String(this.range===mode));b.setAttribute('aria-label',label+'视图');b.dataset.mode=mode;
    }
    const grid=add(month,'div','zh-days zh-date-strip'+(expanded?' zh-month-grid':''));
    grid.id='zh-month-'+crypto.randomUUID();grid.setAttribute('aria-label',expanded?'当月月历':'本周日期');
    for(const label of '一二三四五六日')add(grid,'small','zh-weekday',label);
    let dates=week;
    if(expanded){
      const first=new Date(anchor);first.setDate(1);const offset=(first.getDay()+6)%7;
      const end=new Date(first);end.setMonth(end.getMonth()+1,0);first.setDate(1-offset);
      dates=this.dates(first,Math.ceil((offset+end.getDate())/7)*7);
    }
    // Keep the date buttons mounted between clicks so a double-click always targets the same date.
    let pressed;
    const selectDate=(date,target)=>{
      this.mode='day';this.selected=date;
      if(date.startsWith(monthKey))this.visibleDate=date;
      if(pressed===target)return;
      pressed?.setAttribute('aria-pressed','false');
      pressed=target;pressed.setAttribute('aria-pressed','true');
      this.drawList(list,[date],events,today);
    };
    for(const date of dates){
      const rows=events(date),b=button(grid,'',()=>selectDate(date,b),'zh-day');
      if(this.mode==='day'&&date===key)pressed=b;
      b.title='双击或长按新建日程';b.dataset.date=date;b.setAttribute('aria-pressed',String(this.mode==='day'&&date===key));
      b.dataset.period=date<today?'past':date===today?'today':'future';
      if(date===today)b.setAttribute('aria-current','date');
      b.setAttribute('aria-label',`${date}，${rows.length} 项日程`);
      b.classList.toggle('zh-outside',date.slice(0,7)!==monthKey);
      add(b,'span','zh-date-num',String(Number(date.slice(-2))));
      const marks=add(b,'span','zh-marks');marks.setAttribute('aria-hidden','true');
      for(const color of [...new Set(rows.map(e=>zCalendarColor(view.owner.plan.config,e.calendar)))].slice(0,3))add(marks,'i','zh-event-dot').style.backgroundColor=color;
    }
    this.cancelDateHold=zDateHold(grid,date=>view.owner.manage(date,'','event'));
    grid.onkeydown=e=>{
      const offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
      const current=e.target.closest('.zh-day');if(!current||!offset)return;
      e.preventDefault();const date=new Date(current.dataset.date+'T12:00:00');
      date.setDate(date.getDate()+offset);this.mode='day';this.choose(dayKey(date),'.zh-date-strip');
    };
    const list=add(layout,'section','zh-week-list');
    const days=this.mode==='day'?[key]:expanded?dates.filter(d=>d.startsWith(monthKey)):week;
    this.drawList(list,days,events,today);
  }
  drawList(list,days,events,today){
    const view=this.view,items=view.schedule.eventsById;
    list.replaceChildren();
    list.setAttribute('aria-label',this.mode==='day'?'单日日程':this.mode==='week'?'整周日程':'整月日程');
    for(const date of days){
      const rows=events(date);if(!rows.length)continue;
      const group=add(list,'section','zh-agenda-day');group.dataset.date=date;
      group.dataset.period=date===today?'today':'other';
      const title=`${Number(date.slice(5,7))}月${Number(date.slice(8))}日 · 周${'日一二三四五六'[new Date(date+'T12:00:00').getDay()]}${date===today?' · 今日':''}`;
      const line=add(group,'div','zh-date-heading');
      if(this.mode==='day')add(line,'h4','zh-agenda-date',title);
      else button(line,title,()=>{this.mode='day';this.choose(date,'.zh-date-strip')},'zh-agenda-date');
      group.setAttribute('aria-label',title);
      zEventList(group,rows,date,view,items);
    }
    if(!list.childElementCount)add(list,'div','zh-agenda-empty','暂无日程');
  }
  choose(date,focus){
    this.selected=date;this.draw(true);
    if(focus){const base=this.body.querySelector(focus);(base?.querySelector('[aria-pressed=true]')||base)?.focus({preventScroll:true})}
  }
  redraw(){if(!this.panel.hidden)this.draw()}
}
