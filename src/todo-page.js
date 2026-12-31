// Calendar dates are local days, not elapsed 24-hour intervals across a DST change.
function zTodoGroups(now=new Date()){
  const date=n=>dayKey(new Date(now.getFullYear(),now.getMonth(),now.getDate()+n,12));
  return [
    ['urgent','紧急',null,null],['late','逾期',-1,-1],['today','今天',0,0],
    ['near','近3天',1,2],['week','近7天',3,6],['month','近30天',7,29],
    ['later','30天后',30,null],['none','无截止',null,null]
  ].map(([key,label,first,last])=>{
    const due=first===null?'':date(first),end=last===null?'':date(last),today=date(0);
    const matches=item=>key==='urgent'?!!item.urgent:key==='none'?!item.due:!!item.due&&(
      key==='late'?item.due<today:key==='later'?item.due>=due:item.due>=today&&item.due<=end);
    return {key,label,due,end,items:[],matches};
  });
}
function zTodoDateLabel(item,now=new Date()){
  const date=item.due;if(!date)return {text:'',tone:''};
  const diff=(Date.parse(date)-Date.parse(dayKey(now)))/86400000;
  const short=(date.slice(0,4)===String(now.getFullYear())?'':date.slice(0,4)+'年')+Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日';
  const clock=item.dueTime?' '+item.dueTime:'';
  if(diff<0)return {text:`已逾期 ${-diff} 天`,tone:diff<-7?'late-high':diff<-3?'late-mid':'late'};
  if(!diff&&item.dueTime){
    const minutes=Math.floor((now.getTime()-Date.parse(date+'T'+item.dueTime))/60000);
    if(minutes>0)return {text:`已超时 ${minutes>=60?Math.floor(minutes/60)+' 小时':minutes+' 分钟'}`,tone:'late'};
  }
  const relative=['今天','明天','后天'][diff],weekday=new Date(date).getUTCDay();
  const label=relative||(diff<=6-(now.getDay()+6)%7?'周'+'日一二三四五六'[weekday]:short);
  return {text:label+clock,tone:diff===0?'today':''};
}
class TaskBoard {
  constructor(view,root){
    this.view=view;this.rows=[];this.finished=[];this.groups=[];this.openRows=new Set();this.limit=10;
    this.metricKeys=['urgent','late','today','near'];
    this.folded=new Set(['done']);
    try{
      const valid=zTodoGroups().map(g=>g.key),saved=view.app.loadLocalStorage?.('zhixing-todo-metrics-v1');
      const keys=Array.isArray(saved)?[...new Set(saved.filter(k=>valid.includes(k)))].slice(0,5):[];
      if(keys.length)this.metricKeys=keys;
      else{
        const pinned=view.app.loadLocalStorage?.('zhixing-todo-range-v1');
        if(valid.slice(3).includes(pinned))this.metricKeys[3]=pinned;
      }
      const folded=view.app.loadLocalStorage?.('zhixing-todo-fold-v1');
      if(Array.isArray(folded))for(const key of folded)if(valid.includes(key))this.folded.add(key);
      if(view.app.loadLocalStorage?.('zhixing-todo-history-open')===true)this.folded.delete('done');
    }catch{/* Local preferences are optional. */}
    this.panel=add(root,'section','zh-board zh-todos');this.panel.hidden=true;
    const top=add(this.panel,'div','zh-head');add(top,'strong','','待办');
    zCreateButton(top,'task',()=>this.addTask(),'zh-add-task mod-cta');
    this.returnProject=button(this.panel,'',()=>view.showProjects(),'zh-return');this.returnProject.hidden=true;
    this.info=add(this.panel,'small','zh-info');this.info.setAttribute('role','status');
    this.summary=add(this.panel,'nav','zt-summary');this.summary.setAttribute('aria-label','待办概览');
    this.list=add(this.panel,'div','zh-list');
    this.list.addEventListener('click',e=>{
      if(e.detail&&Date.now()<this.suppressUntil){e.preventDefault();e.stopImmediatePropagation()}
    },true);
  }
  get plan(){return this.view.owner.plan}
  addTask(){this.view.owner.manage('',this.scope?.key||'','todo')}
  openTask(item){this.view.owner.manage('',this.scope?.key||'','',item.id)}
  clearUndo(){clearTimeout(this.undoTimer);this.undo?.remove();this.undo=null}
  pause(){this.stopSort?.();this.activeMetric=null;this.stopMetricPress?.();this.metricDraft=null;this.clearUndo();this.loader?.disconnect();this.picker?.close();this.stopPress?.()}
  close(){
    this.stopHold();this.pause();this.openRows.clear();this.scope=null;this.panel.hidden=true;
    this.rows=[];this.groups=[];this.finished=[];this.list.replaceChildren();
  }
  scan(){
    this.stopHold();this.panel.hidden=false;this.returnProject.hidden=!this.scope;
    if(this.scope)this.returnProject.textContent='‹ 返回项目 · '+zProjectName(this.scope.key);
    if(this.lastScope!==this.scope?.key){this.limit=10;this.lastScope=this.scope?.key}
    this.now=new Date();this.groups=zTodoGroups(this.now);this.finished=[];
    const dated=this.groups.slice(1);
    for(const item of this.plan.items()){
      if(item.kind!=='todo'||item.state==='deleted'||item.state==='conflict'||(this.scope&&item.project!==this.scope.key))continue;
      if(item.done){this.finished.push(item);continue}
      const target=item.urgent?this.groups[0]:!item.due?this.groups.at(-1):dated.find(g=>!g.end||item.due<=g.end);
      target.items.push(item);
    }
    for(const group of this.groups)group.items.sort((a,b)=>(a.order??0)-(b.order??0)||(a.due||'').localeCompare(b.due||'')||(a.dueTime||'').localeCompare(b.dueTime||''));
    this.rows=this.groups.flatMap(g=>g.items);
    this.finished.sort((a,b)=>(b.completedAt||0)-(a.completedAt||0));
    this.openRows.clear();this.draw();
  }
  refreshClock(now){
    if(this.hold||!this.now)return;
    if(dayKey(now)!==dayKey(this.now))return this.scan();
    this.now=now;
    for(const el of this.list.querySelectorAll('.zt-due[data-due-time]:not([data-due-time=""])')){
      if(el.dataset.due===this.groups[2].due)this.paintDate(el,el.dataset);
    }
  }
  paintDate(el,item,now=this.now){
    const {text,tone}=zTodoDateLabel(item,now);
    if(el.textContent!==text)el.textContent=text;
    if(el.dataset.tone!==tone)el.dataset.tone=tone;
  }
  fold(section,closed){
    const key=section.dataset.bucket;
    section.classList.toggle('zt-folded',closed);section.querySelector('.zt-title').setAttribute('aria-expanded',String(!closed));
    if(closed)this.folded.add(key);else this.folded.delete(key);
    try{if(key==='done')this.view.app.saveLocalStorage('zhixing-todo-history-open',!closed);this.view.app.saveLocalStorage('zhixing-todo-fold-v1',[...this.folded])}catch{/* Keep the current view usable without persistence. */}
  }
  heading(section,group){
    const {key,label,items}=group;section.dataset.bucket=key;
    const h=add(section,'h4','zt-heading');
    let suppress=false;
    const header=button(h,'',e=>{if(suppress&&e.detail)return;this.fold(section,!this.folded.has(key))},'zt-title');
    zActionIcon(header,'M6 9l6 6 6-6');add(header,'span','',label);add(header,'small','',String(items.length));
    section.classList.toggle('zt-folded',this.folded.has(key));header.setAttribute('aria-expanded',String(!this.folded.has(key)));
    if(key==='done')return;
    if(key!=='urgent')add(header,'small','zt-target-date',group.due?'移至 '+group.due:'清除截止时间');
    if(['urgent','late'].includes(key))return;
    header.title='点击折叠，长按在此分组新建待办';
    header.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      this.stopPress?.();suppress=false;
      const timer=setTimeout(()=>{suppress=true;this.view.owner.manage(group.due,this.scope?.key||'','todo')},500);
      this.stopPress=()=>clearTimeout(timer);
      header.onpointermove=ev=>{if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)>8)clearTimeout(timer)};
      header.onpointerleave=header.onpointerup=header.onpointercancel=this.stopPress;
    };
    header.oncontextmenu=e=>e.preventDefault();
  }
  overview(){
    this.stopSort?.();this.stopMetricPress?.();this.summary.replaceChildren();
    const grid=add(this.summary,'div','zt-summary-grid'),keys=this.metricDraft||this.metricKeys;
    grid.dataset.count=String(keys.length);grid.style.setProperty('--metrics',keys.length);
    const edit=()=>{this.metricDraft=[...this.metricKeys];this.overview();this.summary.querySelector('.zt-metrics h4').focus({preventScroll:true})};
    for(const key of keys){
      const {label,matches}=this.groups.find(g=>g.key===key),count=this.rows.filter(matches).length;
      const btn=button(grid,'',()=>{
        if(this.metricDraft)return;
        this.activeMetric=this.activeMetric===key?null:key;this.draw();
        this.summary.querySelector(`[data-jump="${key}"]`).focus({preventScroll:true});
      },'zt-jump');
      btn.setAttribute('aria-pressed',String(this.activeMetric===key));
      btn.dataset.jump=key;btn.setAttribute('aria-label',`${label} ${count} 项`);btn.title=`${label} ${count} 项 · 长按自定义指标`;
      btn.classList.toggle('zt-zero',!count);btn.disabled=!!this.metricDraft;
      add(btn,'span','',label);add(btn,'strong','',count>999?'999+':String(count));
      btn.onpointerdown=e=>{
        if(e.button!==0||!e.isPrimary)return;
        this.stopMetricPress?.();const timer=setTimeout(edit,480);
        const stop=this.stopMetricPress=()=>clearTimeout(timer);
        btn.onpointermove=ev=>{if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)>8)stop()};
        btn.onpointerleave=btn.onpointerup=btn.onpointercancel=stop;
      };
      btn.oncontextmenu=e=>e.preventDefault();
    }
    const exit=()=>{this.metricDraft=null;if(!this.metricKeys.includes(this.activeMetric))this.activeMetric=null;this.draw();this.summary.querySelector('.zt-customize').focus({preventScroll:true})};
    const trigger=button(grid,'',()=>this.metricDraft?exit():edit(),'zt-customize');
    trigger.title=this.metricDraft?'取消编辑':'自定义指标';trigger.setAttribute('aria-label',trigger.title);trigger.setAttribute('aria-expanded',String(!!this.metricDraft));
    zActionIcon(trigger,this.metricDraft?'M6 6l12 12M6 18L18 6':'M5 12h.1M12 12h.1M19 12h.1');
    this.summary.onkeydown=e=>{if(this.metricDraft&&e.key==='Escape'){e.preventDefault();e.stopPropagation();exit()}};
    if(!this.metricDraft)return;
    const box=add(this.summary,'div','zt-metrics'),head=add(box,'h4','','自定义指标');head.tabIndex=-1;
    add(head,'small','',`${keys.length} / 5`).setAttribute('role','status');
    const refresh=selector=>{this.overview();(this.summary.querySelector(selector)||this.summary.querySelector('.zt-metrics h4')).focus({preventScroll:true})};
    add(box,'small','zt-sort-help','拖动已选指标排序 · 点击勾选标记移除');
    const tiles=add(box,'div','zt-tiles');
    const content=(btn,group)=>{
      const count=this.rows.filter(group.matches).length;
      add(btn,'strong','',count>999?'999+':String(count));add(btn,'span','',group.label);
      return `${group.label} ${count} 项`;
    };
    keys.forEach((key,i)=>{
      const row=add(tiles,'div','zt-tile zt-selected'),group=this.groups.find(g=>g.key===key);row.dataset.metric=key;
      const grip=button(row,'',null,'zt-grip');grip.title=content(grip,group)+' · 拖动排序或按左右方向键';grip.setAttribute('aria-label',grip.title);
      zActionIcon(grip,'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1');
      const move=to=>{
        if(to<0||to>=keys.length||to===i)return;
        keys.splice(i,1);keys.splice(to,0,key);refresh(`[data-metric="${key}"] .zt-grip`);
      };
      grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(i+(e.key==='ArrowLeft'?-1:1))}};
      grip.oncontextmenu=e=>e.preventDefault();
      grip.onpointerdown=e=>{
        if(e.button!==0||!e.isPrimary)return;
        this.stopSort?.();const doc=grip.ownerDocument,win=doc.defaultView,id=e.pointerId;
        if(e.isTrusted)grip.setPointerCapture(id);
        const cells=[...tiles.querySelectorAll('.zt-selected')],bounds=cells.map(cell=>cell.getBoundingClientRect());let to=i;
        const preview=zSortSlots(cells,i,bounds);
        const drag=ev=>{
          if(ev.pointerId!==id)return;
          row.classList.add('is-sorting');row.style.transform=`translate(${ev.clientX-e.clientX}px,${ev.clientY-e.clientY}px)`;
          to=bounds.findIndex(b=>ev.clientX>=b.left-3&&ev.clientX<=b.right+3&&ev.clientY>=b.top-3&&ev.clientY<=b.bottom+3);
          preview(to);
        };
        const stop=this.stopSort=()=>{
          grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null;
          if(grip.hasPointerCapture?.(id))grip.releasePointerCapture(id);
          preview(null);row.style.transform='';row.classList.remove('is-sorting');win.removeEventListener('blur',stop);this.stopSort=null;
        };
        win.addEventListener('blur',stop);grip.onpointermove=drag;grip.onpointercancel=grip.onlostpointercapture=stop;
        grip.onpointerup=ev=>{if(ev.pointerId!==id)return;drag(ev);stop();move(to)};
      };
      const remove=button(row,'',()=>{keys.splice(i,1);refresh(`[data-add="${key}"]`)},'zt-remove');
      remove.dataset.step='0';remove.disabled=keys.length===1;remove.title=remove.disabled?'至少保留一项':'移除'+group.label;
      remove.setAttribute('aria-label',remove.title);zActionIcon(remove,'M5 12l5 5L19 7');
    });
    for(const g of this.groups)if(!keys.includes(g.key)){
      const btn=button(tiles,'',()=>{keys.push(g.key);refresh(`[data-metric="${g.key}"] [data-step="0"]`)},'zt-tile zt-option');
      btn.setAttribute('aria-label','添加'+content(btn,g));zActionIcon(btn,'M5 12h14M12 5v14');
      btn.dataset.add=g.key;btn.disabled=keys.length>=5;
    }
    add(box,'small','zt-hint',keys.length===5?'已选满 5 项，移除一项后可更换':'点击未选指标添加 · 仅调整顶部展示');
    const footer=add(box,'div','zt-apply');
    button(footer,'恢复默认',()=>{this.metricDraft=['urgent','late','today','near'];refresh('.zt-metrics h4')});
    button(footer,'取消',exit);button(footer,'保存',()=>{
      try{this.view.app.saveLocalStorage('zhixing-todo-metrics-v1',[...keys])}catch{new Notice('指标仅在本次使用时生效，未能保存到本机')}
      this.metricKeys=[...keys];exit();
    },'zt-save');
  }
  draw(){
    this.stopHold();this.stopPress?.();this.loader?.disconnect();this.list.replaceChildren();this.info.textContent='';this.overview();
    const active=this.groups.find(g=>g.key===this.activeMetric);
    if(active){
      const items=this.rows.filter(active.matches).sort((a,b)=>(a.due||'').localeCompare(b.due||''));
      const bar=add(this.list,'div','zt-filter');add(bar,'strong','',active.label+' · '+items.length);
      button(bar,'显示全部',()=>{this.activeMetric=null;this.draw()});
      if(!items.length)add(this.list,'small','zh-empty','暂无符合条件的待办');
      const results=add(this.list,'div','zt-matches');
      for(const item of items)this.drawTask(item,results);
      this.view.refreshTables?.();return;
    }
    if(!this.rows.length){
      const empty=add(this.list,'div','zh-empty');add(empty,'span','',this.finished.length?'待办已全部完成':'还没有待办');
    }
    for(const group of this.groups){
      const section=add(this.list,'section','zt-group');
      if(!group.items.length)section.classList.add('zt-empty');
      this.heading(section,{...group,label:({near:'明后天',week:'一周内',month:'一个月内'})[group.key]||group.label});
      for(const item of group.items)this.drawTask(item,section);
    }
    if(this.finished.length){
      const section=add(this.list,'section','zt-group zt-finished');section.dataset.bucket='done';
      this.heading(section,{key:'done',label:'已完成',items:this.finished});
      const more=add(section,'small','zt-load');more.setAttribute('role','status');
      let shown=0,previous=null;
      const append=()=>{
        more.remove();
        for(const item of this.finished.slice(shown,this.limit)){
          const date=item.completedAt?dayKey(new Date(item.completedAt)):'';
          if(date!==previous){
            const label=date===dayKey(this.now)?'今天':date===this.groups[1].due?'昨天':date||'完成时间未知';
            add(section,'div','zt-done-date',label);previous=date;
          }
          this.drawTask(item,section);shown++;
        }
        section.append(more);more.textContent=shown>=this.finished.length?`已显示全部 ${shown} 条记录`:'继续滑动加载更多';
        if(shown>=this.finished.length)this.loader?.disconnect();
      };
      append();
      if(shown<this.finished.length){
        const win=section.ownerDocument.defaultView;
        const loader=this.loader=new win.IntersectionObserver(entries=>{
          if(loader!==this.loader||!more.isConnected||this.panel.hidden||this.folded.has('done')||!entries.at(-1).isIntersecting)return;
          loader.unobserve(more);this.limit+=10;append();if(shown<this.finished.length)loader.observe(more);
        },{root:this.view.root,rootMargin:'0px 0px 80px 0px'});
        loader.observe(more);
      }
    }else this.limit=10;
    this.view.refreshTables?.();
  }
  drawTask(item,section,kanban=false){
    const done=!!item.done,title=item.title||'未命名待办',row=add(section,'div','zh-task-row');row.dataset.todoId=item.id;
    row.classList.toggle('zh-done-row',done);row.classList.toggle('is-urgent',!done&&!!item.urgent);row.classList.toggle('is-important',!done&&!!item.important);
    const check=add(add(row,'label','zh-check-hit'),'input','zh-task-check');check.type='checkbox';check.checked=done;
    zActionIcon(check.parentElement,'M5 12.5l4.5 4.5L19 7');
    check.setAttribute('aria-label',(done?'恢复待办：':'完成待办：')+title);check.onchange=()=>this.complete(item,check,!done);
    const b=button(row,'',null,'zh-task'),name=add(b,'span','zh-name');add(name,'strong','',title);
    const meta=add(name,'small','zt-meta');
    if(!done&&item.status==='进行中')add(meta,'span','zt-progress','进行中');
    if(!done&&item.due){const due=add(meta,'span','zt-due');due.dataset.due=item.due;due.dataset.dueTime=item.dueTime||'';due.title=item.due;this.paintDate(due,item,kanban?new Date():this.now)}
    if(item.project)add(meta,'span','zt-tag',zProjectName(item.project)).title='项目 · '+item.project;
    if(!done&&item.board)add(meta,'span','zt-tag',item.board).title='看板 · '+item.board;
    if(done&&item.completedAt)add(b,'time','zt-clock',new Date(item.completedAt).toTimeString().slice(0,5));
    if(!done&&item.urgent)zPriorityIcon(b,true);
    if(!done&&item.important)zPriorityIcon(b);
    if(!done&&item.notes?.trim())add(name,'small','zt-notes',item.notes.trim());
    if(kanban&&item.readonly){check.disabled=b.disabled=true;add(meta,'span','','只读');return row}
    const action=zRowActions(row,'task','待办操作',kanban?null:this,item.id,b);
    action('edit','编辑待办','M14 5l5 5M4 20l5-1L21 7l-5-5L4 14Z',()=>this.openTask(item));
    if(!done)action('defer','调整截止日期','M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9ZM12 7v5l3.5 2',()=>this.defer(item,b));
    action('urgent',item.urgent?'取消紧急':'标记紧急',zUrgentPath,()=>this.toggleFlag(item,'urgent'),!!item.urgent);
    action('important',item.important?'取消重要':'标记重要',zImportantPath,()=>this.toggleFlag(item,'important'),!!item.important);
    action('delete','删除待办',zTrashIcon,()=>this.removeTask(item));
    if(!done&&!kanban&&!this.activeMetric){
      b.title='点击展开操作，长按拖动排序或调整截止日期';
      b.onpointerdown=e=>this.startHold(e,item,b,section);
      b.oncontextmenu=e=>{if(this.hold||Date.now()<this.suppressUntil)e.preventDefault()};
    }
    return row;
  }
  defer(item,trigger){
    const doc=trigger.ownerDocument,box=this.picker=add(doc.body,'dialog','zt-defer');
    const now=new Date(),weekday=(now.getDay()+6)%7,shift=n=>dayKey(new Date(now.getFullYear(),now.getMonth(),now.getDate()+n,12));
    box.setAttribute('aria-label','调整截止日期');box.style.setProperty('--zt-accent',doc.defaultView.getComputedStyle(this.view.root).getPropertyValue('--zx-control'));
    add(box,'strong','','调整截止日期');add(box,'small','',item.title);
    const presets=add(box,'div','zt-presets'),form=add(box,'form');
    const date=add(form,'input');date.type='date';date.value=item.due||shift(0);date.required=true;date.setAttribute('aria-label','截止日期');
    const time=add(form,'input');time.type='time';time.value=item.dueTime||'';time.setAttribute('aria-label','截止时间');
    const apply=due=>{if(this.save(item,{due,dueTime:due?time.value:''}))box.close()};
    for(const [label,n] of [['今天',0],['明天',1],['后天',2],['本周末',Math.max(0,5-weekday)],['下周一',7-weekday],['无截止',null]])button(presets,label,()=>apply(n===null?'':shift(n)));
    button(form,'取消',()=>box.close());add(form,'button','mod-cta','保存').type='submit';
    form.onsubmit=e=>{e.preventDefault();apply(date.value)};
    box.onclose=()=>{box.remove();if(this.picker===box)this.picker=null;if(trigger.isConnected)trigger.focus({preventScroll:true})};box.showModal();
  }
  save(item,patch){
    // Schedule's synchronous plan subscription already scans the visible list after a commit.
    try{return this.plan.save({...item,...patch})}
    catch(e){new Notice(e.message||'待办保存失败');if(!this.panel.hidden)this.scan();return false}
  }
  toggleFlag(item,key){this.save(item,{[key]:!item[key]})}
  complete(item,check,done=true){
    const row=check?.closest('.zh-task-row'),rect=row?.getBoundingClientRect(),inBoard=!!row?.closest('.zh-kanban');
    const saved=this.save(item,{done,status:done?'已完成':'待处理'});
    if(!saved){if(check)check.checked=!done;return false}
    if(done&&row&&rect.width&&!row.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches){
      const ghost=add(this.view.root,'div','zt-completion');ghost.inert=true;
      Object.assign(ghost.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px'});
      row.classList.add('zh-done-row');ghost.append(row);
      ghost.animate([{opacity:1},{opacity:1,offset:.45},{opacity:0,transform:'translateY(-5px) scale(.97)'}],{duration:270}).finished.finally(()=>ghost.remove());
    }
    this.clearUndo();
    if(done&&(!this.panel.hidden||inBoard)&&this.view.owner.options.allowUndo!==false){
      const bar=this.undo=add(this.view.tableUndoHost||this.panel.ownerDocument.body,'div','zh-task-undo');bar.setAttribute('role','status');
      add(bar,'span','','已完成：'+item.title);
      button(bar,'撤销',()=>{this.clearUndo();this.save(saved,{done:false,status:item.status||'待处理'})});
      this.undoTimer=setTimeout(()=>this.clearUndo(),5000);
    }
    return true;
  }
  removeTask(item){
    new ZConfirmModal(this.view.app,'删除待办',`确认删除「${item.title}」？`,()=>this.plan.remove(item),this.view.owner).open();
  }
  startHold(e,item,trigger,section){
    if(e.button!==0||e.isPrimary===false||this.hold)return;
    const doc=trigger.ownerDocument,win=doc.defaultView,row=trigger.closest('.zh-task-row');
    const h=this.hold={item,row,section,trigger,doc,win,id:e.pointerId,x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY,cleanup:[]};
    const listen=(target,type,fn,opts=false)=>{target.addEventListener(type,fn,opts);h.cleanup.push(()=>target.removeEventListener(type,fn,opts))};
    const cancel=()=>this.stopHold();
    listen(win,'blur',cancel);listen(doc,'visibilitychange',cancel);
    listen(doc,'keydown',ev=>{if(ev.key==='Escape')cancel()},true);
    listen(doc,'pointerdown',ev=>{if(ev.pointerId!==h.id)cancel()},true);
    // Native scrolling wins before the hold threshold; after activation keep the drag on the finger.
    listen(trigger,'touchmove',ev=>{if(h.active&&ev.cancelable)ev.preventDefault()},{passive:false});
    listen(doc,'pointercancel',ev=>{if(ev.pointerId===h.id)cancel()},true);
    listen(doc,'pointermove',ev=>{
      if(ev.pointerId!==h.id)return;
      h.x=ev.clientX;h.y=ev.clientY;
      if(!h.active){if(Math.hypot(h.x-h.originX,h.y-h.originY)>9)cancel();return}
      if(ev.cancelable)ev.preventDefault();this.updateDrop(h);
    },true);
    listen(doc,'pointerup',ev=>{
      if(ev.pointerId!==h.id)return;
      if(h.active){h.x=ev.clientX;h.y=ev.clientY;this.updateDrop(h)}
      const target=h.target;cancel();if(!target)return;
      try{this.plan.reorderTodo(item,target.due,target.ids)}
      catch(error){new Notice(error.message||'无法调整待办顺序')}
    },true);
    h.timer=win.setTimeout(()=>{
      if(!row.isConnected||this.panel.hidden){cancel();return}
      h.active=true;zDismissActions(doc,null);
      if(trigger.hasPointerCapture?.(h.id)||e.isTrusted)try{trigger.setPointerCapture(h.id)}catch(error){/* Document listeners also track uncaptured pointers. */}
      const before=row.getBoundingClientRect();this.list.classList.add('zt-dragging');row.classList.add('zt-source');
      h.ghost=zFollowCard(row,item.title,e,before);h.preview=zSortGap(row);
      h.scroll=this.list;while(h.scroll&&h.scroll!==doc.body&&!(h.scroll.scrollHeight>h.scroll.clientHeight&&/auto|scroll/.test(win.getComputedStyle(h.scroll).overflowY)))h.scroll=h.scroll.parentElement;
      if(!h.scroll||h.scroll===doc.body)h.scroll=doc.scrollingElement;
      h.scroll.scrollTop+=row.getBoundingClientRect().top-before.top;
      const tick=()=>{
        if(this.hold!==h)return;
        const bounds=h.scroll.getBoundingClientRect(),top=h.scroll===doc.scrollingElement?0:Math.max(0,bounds.top),bottom=h.scroll===doc.scrollingElement?win.innerHeight:Math.min(win.innerHeight,bounds.bottom);
        if(h.y<top+40||h.y>bottom-40){h.scroll.scrollTop+=h.y<top+40?-9:9;this.updateDrop(h)}
        h.frame=win.requestAnimationFrame(tick);
      };
      this.updateDrop(h);h.frame=win.requestAnimationFrame(tick);
    },420);
  }
  updateDrop(h){
    const {x,y,doc}=h;
    h.ghost.follow(x,y);
    h.mark?.classList.remove('zt-before','zt-after');h.highlight?.classList.remove('zt-target');h.target=null;
    if(Math.hypot(x-h.originX,y-h.originY)<6)return h.preview();
    const dest=doc.elementFromPoint(x,y)?.closest('.zt-group');if(!dest||!this.list.contains(dest))return h.preview();
    const key=dest.dataset.bucket,group=this.groups.find(g=>g.key===key);
    if(!group||(!h.item.urgent&&key==='urgent'))return h.preview();
    const rows=[...dest.querySelectorAll('.zh-task-row')].filter(row=>row!==h.row);
    const index=h.preview(rows,y);
    const ids=rows.map(row=>row.dataset.todoId);ids.splice(index<0?ids.length:index,0,h.item.id);
    const due=dest===h.section||key==='urgent'?h.item.due||'':group.due;
    if(dest===h.section&&ids.every((id,i)=>group.items[i]?.id===id))return;
    h.target={due,ids};h.highlight=dest;dest.classList.add('zt-target');
    h.mark=index<0?rows.at(-1):rows[index];h.mark?.classList.add(index<0?'zt-after':'zt-before');
  }
  stopHold(){
    const h=this.hold;if(!h)return;this.hold=null;
    h.win.clearTimeout(h.timer);if(h.frame)h.win.cancelAnimationFrame(h.frame);
    for(const off of h.cleanup)off();
    if(h.active){
      this.suppressUntil=Date.now()+450;
      if(h.trigger.hasPointerCapture?.(h.id))h.trigger.releasePointerCapture(h.id);
      h.preview();h.ghost.remove();h.row.classList.remove('zt-source');this.list.classList.remove('zt-dragging');
      h.mark?.classList.remove('zt-before','zt-after');h.highlight?.classList.remove('zt-target');
    }
  }
}
// Preserve the exact pointer-to-card offset; only animate neighbouring items.
function zFollowCard(row,title,event,rect=row.getBoundingClientRect()){
  const doc=row.ownerDocument,css=doc.defaultView.getComputedStyle(row);
  const node=add(doc.body,'div','zt-drag-ghost',title);node.setAttribute('aria-hidden','true');
  if(row.classList.contains('zt-source'))node.classList.add('zt-follow-todo');
  Object.assign(node.style,{left:'0',top:'0',width:rect.width+'px',height:rect.height+'px',willChange:'transform',transition:'none',display:'flex',alignItems:'center',color:css.getPropertyValue('--text-normal'),background:css.getPropertyValue('--cal-paper'),borderColor:css.getPropertyValue('--zx-control')});
  node.follow=(x,y)=>{node.style.transform=`translate3d(${rect.left+x-event.clientX}px,${rect.top+y-event.clientY}px,0)`};
  node.follow(event.clientX,event.clientY);return node;
}
function zSortSlots(nodes,from,bounds=nodes.map(n=>n.getBoundingClientRect())){
  return to=>nodes.forEach((n,i)=>{
    if(i===from)return;
    const k=to==null||to<0?i:i>from&&i<=to?i-1:i<from&&i>=to?i+1:i;
    n.classList.toggle('zx-yield',to!=null);n.style.translate=k===i?'':`${bounds[k].left-bounds[i].left}px ${bounds[k].top-bounds[i].top}px`;
  });
}
function zSortGap(source){
  const changed=new Set(),height=source.offsetHeight+(parseFloat(getComputedStyle(source.parentElement).rowGap)||6);
  return (rows=[],y)=>{
    const index=rows.findIndex(n=>{
      const rect=n.getBoundingClientRect(),shift=n.ownerDocument.defaultView.getComputedStyle(n).translate;
      return y<rect.top-(parseFloat(shift.split(' ')[1])||0)+rect.height/2;
    });
    const next=new Map();
    if(rows.length){
      const from=source.parentElement===rows[0].parentElement?rows.filter(n=>n.compareDocumentPosition(source)&4).length:-1;
      const to=index<0?rows.length:index;
      rows.forEach((n,i)=>{
        const offset=from<0?(i>=to?10:i===to-1?-5:0):i>=from&&i<to?-height:i>=to&&i<from?height:0;
        if(offset)next.set(n,offset);
      });
    }
    for(const n of changed)if(!next.has(n)){n.style.translate='';n.classList.remove('zx-yield');changed.delete(n)}
    for(const [n,dy] of next){n.classList.add('zx-yield');n.style.translate=`0px ${dy}px`;changed.add(n)}
    return index;
  };
}
