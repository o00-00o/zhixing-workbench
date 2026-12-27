'use strict';
const {Plugin, PluginSettingTab, Setting, ItemView, Modal, Notice, Platform, TFile, setIcon, addIcon, removeIcon, requestUrl} = require('obsidian');
const TYPE = 'zhixing-workbench';
const zBoardIcon='zhixing-daybreak';
const zBoardPath='M19 10H81C91 10 92 17 84 25L27 80H65C69 80 69 78 66 75L54 63L62 55L85 77C92 84 89 90 81 90H19C9 90 8 83 16 75L73 20H35C31 20 31 22 34 25L46 37L38 45L15 23C8 16 11 10 19 10Z',zBuddyPath='M21 10H79C94 10 95 22 85 33L32 80H66Q70 80 67 77L54 65L63 57L86 77C94 85 89 91 80 91H17C8 91 6 84 13 77L40 54L14 32C4 23 7 10 21 10Z M33 24a5 5 0 0 1 10 0v8a5 5 0 0 1 -10 0Z M57 24a5 5 0 0 1 10 0v8a5 5 0 0 1 -10 0Z',zBuddyIcon='zhixing-xiaozhi';
function zBrand(parent,buddy=false){
  const node=(host,tag,attrs)=>{
    const el=parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    host.append(el);return el;
  };
  const svg=node(parent,'svg',{viewBox:'0 0 100 100','aria-hidden':'true',class:buddy?'zh-buddy':'zh-silk',focusable:'false'});
  node(svg,'path',{d:buddy?zBuddyPath:zBoardPath,fill:'currentColor','fill-rule':'evenodd',stroke:'none'});
  if(buddy){
    // Eyelids cover the cutouts, so the eyes always match their background.
    for(const x of [32,56])node(svg,'rect',{x,y:18,width:12,height:20,rx:5,fill:'currentColor',stroke:'none'});
  }else if(parent.classList.contains('zh-settings-mark')){
    const id='zh-glow-'+crypto.randomUUID(),defs=node(svg,'defs',{});
    const clip=node(defs,'clipPath',{id});node(clip,'path',{d:zBoardPath});
    const g=node(svg,'g',{'clip-path':'url(#'+id+')'});
    node(g,'path',{class:'zh-glow',d:'M17 15H81Q90 15 80 24L20 76Q10 85 20 85H83',fill:'none',stroke:'currentColor','stroke-width':20,'stroke-linecap':'round',pathLength:100});
  }
  return svg;
}
const zUrgentPath='M12 2v2M6 10a6 6 0 0 1 12 0c0 3 1 5 2 6q1 1.5-1 1.5H5q-2 0-1-1.5c1-1 2-3 2-6ZM10 20a2.3 2.3 0 0 0 4 0';
const zImportantPath='M5 21V4q3.5-2.5 7-.5t7 0V14q-3.5 2-7 0t-7 .5';
function kind(file) {
  const ext=file.extension.toLowerCase();
  if(['jpg','jpeg','png','webp','gif','svg','bmp','avif'].includes(ext))return 'image';
  return ['md','pdf','canvas'].includes(ext)?ext:'other';
}
function add(parent,tag,cls,text){
  const el=parent.ownerDocument.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  parent.appendChild(el);return el;
}
function button(parent,text,fn,cls=''){
  const b=add(parent,'button',cls,text);b.type='button';b.onclick=fn;return b;
}
const SNAPSHOT='.zhixing-local/calendar.json';
function zRecentTime(parent,stamp,label){
  const date=new Date(stamp);
  if(!Number.isFinite(stamp)||!Number.isFinite(date.getTime())){
    add(parent,'small','zh-recent-time','—').title='暂无'+label+'时间';return;
  }
  const day=dayKey(date),clock=date.toTimeString().slice(0,5);
  const time=add(parent,'time','zh-recent-time',(date.getFullYear()===new Date().getFullYear()?day.slice(5):day)+' '+clock);
  time.dateTime=date.toISOString();time.title=label+'：'+day+' '+clock;
}
function dayKey(date){
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function dueDate(text){
  const value=text.match(/(?:📅\uFE0F?\s*|\[due::\s*)(\d{4}-\d{2}-\d{2})(?!\d)/i)?.[1];
  return value&&dayKey(new Date(value+'T12:00:00'))===value?value:'';
}
function taskFilters(now,{near=7,far=30}={}){
  const today=dayKey(now);
  const range=n=>{
    const end=new Date(now);end.setDate(end.getDate()+n-1);const last=dayKey(end);
    return [`近${n}天`,t=>t.due>=today&&t.due<=last];
  };
  return [['今天',t=>t.due===today],range(near),range(far),['逾期',t=>!!t.due&&t.due<today]];
}
function indexDailyNote(map,file){
  const match=/^(\d{4})(-?)(\d{2})\2(\d{2})\.md$/i.exec(file.name);
  if(!match)return;
  const key=`${match[1]}-${match[3]}-${match[4]}`;
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(file.path);
}
function shiftMonth(key,delta){
  const date=new Date(key+'T12:00:00');
  const last=new Date(date.getFullYear(),date.getMonth()+delta+1,0,12);
  date.setMonth(date.getMonth()+delta,Math.min(date.getDate(),last.getDate()));
  return dayKey(date);
}
function taskStats(cache){
  let done=0,todo=0;
  for(const entry of cache?.listItems||[]){
    if(entry.task===' ')todo++;
    else if(entry.task==='x'||entry.task==='X')done++;
  }
  return {done,todo};
}
function validDay(s){
  return typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
}
function timestamp(s){
  if(typeof s!=='string'||!validDay(s.slice(0,10))||!/^.{10}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(s)||!Number.isFinite(Date.parse(s)))throw Error('时间格式错误');
  return Date.parse(s);
}
function chinaStamp(ms){return new Date(ms+8*3600000).toISOString().slice(0,16)}
function readSchedule(data){
  const {version,generatedAt,rangeStart,rangeEnd,events}=data;
  if(version!==1||!validDay(rangeStart)||!validDay(rangeEnd)||rangeStart>=rangeEnd||!Array.isArray(events)||events.length>5000)throw Error('快照格式错误');
  const generated=chinaStamp(timestamp(generatedAt));
  const rows=events.map(({title,calendar,start,end})=>{
    if(!calendars.has(calendar)||typeof title!=='string'||!title.trim()||Array.from(title).length>500)throw Error('日程内容错误');
    const full=validDay(start);
    if(full!==validDay(end))throw Error('日期类型错误');
    const a=full?Date.parse(start):timestamp(start),b=full?Date.parse(end):timestamp(end);
    if(!(a<b))throw Error('时间范围错误');
    const first=full?start:chinaStamp(a).slice(0,10),last=full?new Date(b-1).toISOString().slice(0,10):chinaStamp(b-1).slice(0,10);
    const to=full?'':chinaStamp(b);
    return {calendar,title,first,last,full,from:full?'':chinaStamp(a).slice(11),to:to.slice(0,10)>last?'24:00':to.slice(11)};
  });
  rows.sort((a,b)=>Number(b.full)-Number(a.full)||a.first.localeCompare(b.first)||a.from.localeCompare(b.from));
  return {generated,generatedMs:timestamp(generatedAt),rangeStart,rangeEnd,rows};
}
function zEventList(parent,rows,day,view){
  const list=add(parent,'div','zh-events');
  const {plan}=view.owner;
  const items=new Map(plan.items().filter(item=>item.kind==='event').map(item=>[item.id,item]));
  let shown=0;
  const append=()=>{
    for(const e of rows.slice(shown,shown+20)){
      const row=add(list,'div','zh-event');
      row.style.setProperty('--event-color',zCalendarColor(view.owner.plan.config,e.calendar));
      const time=e.full?'全天':`${e.first<day?'00:00':e.from}–${e.last>day?'24:00':e.to}`;
      add(row,'small','',time);
      const item=e.id&&items.get(e.id);
      if(!item||item.readonly||!['local','clean','pending'].includes(item.state)){
        const label=add(row,'span','zh-event-title',e.title);
        label.title=!item?'快照只读':item.state==='conflict'?'存在同步冲突，暂不可编辑':'只读日程';
        continue;
      }
      const edit=()=>{
        try{plan.current(item)}catch(error){new Notice(error.message);return}
        view.owner.manage(e.first,'','',item.id);
      };
      const remove=()=>{
        const warning=item.linked?'下次同步将向群晖提交删除。':'本机日程删除后不可恢复。';
        new ZConfirmModal(view.app,'删除日程',`确认删除「${e.title}」？${warning}`,()=>plan.remove(item),view.owner).open();
      };
      row.classList.add('has-actions');
      button(row,e.title,edit,'zh-event-title');
      const action=zRowActions(row,'event','日程操作');
      action('edit','编辑日程','M14 5l5 5M4 20l5-1L21 7l-5-5L4 14Z',edit);
      action('delete','删除日程',zTrashIcon,remove);
    }
    shown+=20;
    if(shown<rows.length){const more=button(list,'更多日程',()=>{more.remove();append()})}
  };
  append();
}
function zAgendaToday(){return chinaStamp(Date.now()).slice(0,10)}
class Schedule {
  constructor(view,root){
    this.view=view;this.panel=add(root,'section','zh-schedule');this.revision=0;
    this.plan=view.owner.plan;
    const head=add(this.panel,'div','zh-head');add(head,'strong','','日程');
    zCreateButton(head,'event',()=>view.owner.manage(zAgendaToday(),'','event'),'zh-add-event');
    this.planInfo=add(this.panel,'small','zh-plan-status');this.planInfo.setAttribute('role','status');
    this.info=add(this.panel,'small');this.info.setAttribute('role','status');
    this.status=add(this.panel,'small','zh-sync-status');this.status.setAttribute('role','status');
    this.local=[];
    this.unsubscribe=this.plan.subscribe(()=>{
      if(this.plan.config&&(this.auto||this.data))this.configure(false);
      else this.redraw();
      view.scene?.paint();if(view.atHome)view.renderHome();
      if(view.projects&&!view.projects.panel.hidden)view.projects.load();
    });
    this.draw();
  }
  configure(enabled){
    this.auto=enabled;this.reset();
    if(enabled)return this.check(true);
  }
  async check(force=false){
    if(!this.auto||(!force&&this.pending))return;
    const rev=++this.revision;this.pending=rev;
    const adapter=this.view.app.vault.adapter;
    if(force)this.status.textContent='正在检查本地快照…';
    try{
      const stat=await adapter.stat(SNAPSHOT);
      if(rev!==this.revision)return;
      if(!stat){
        this.data=null;this.signature=null;this.redraw();
        this.status.textContent=`未找到 ${SNAPSHOT}，请检查文件位置或关闭自动读取。`;return;
      }
      if(stat.type!=='file'||!Number.isFinite(stat.size)||stat.size>2097152)throw Error('快照不可用');
      const signature=`${stat.mtime}:${stat.size}`;
      if(force||signature!==this.signature||!this.data){
        const text=await adapter.read(SNAPSHOT);
        if(rev!==this.revision)return;
        if(new Blob([text]).size>2097152)throw Error('快照过大');
        const data=readSchedule(JSON.parse(text));
        this.data=data;this.signature=signature;this.redraw();
      }
      const now=Date.now(),age=now-this.data.generatedMs;
      const warning=age>=3600000?'快照已满 1 小时，请检查导出程序':age< -300000?'导出时间超前，请检查设备时钟':'';
      this.status.textContent=warning||`本地自动读取 · ${chinaStamp(now).slice(11)} 已检查（北京时间）`;
    }catch{
      if(rev!==this.revision)return;
      this.signature=null;
      this.status.textContent='快照读取失败，请检查权限、格式和大小。'+(this.data?'仍显示上次成功读取的日程。':'');
    }finally{if(this.pending===rev)this.pending=0}
  }
  async load(file){
    if(this.auto||this.plan.config)return;
    const rev=++this.revision;
    try{
      if(file.size>2097152)throw Error('文件过大');
      const data=readSchedule(JSON.parse(await file.text()));
      if(rev!==this.revision)return;
      if(this.plan.config)return;
      this.data=data;
    }catch{
      if(rev===this.revision)new Notice('导入失败，现有日程未更改。请选择知行导出的 JSON（不超过 2 MiB、5000 条）。');
      return;
    }
    this.redraw();
  }
  reset(){this.revision++;this.pending=0;this.signature=null;this.status.textContent='';this.data=null;this.redraw()}
  redraw(){
    this.draw();
    if(this.view.agenda)this.view.agenda.redraw();
    const board=this.view.board;
    if(board&&!board.panel.hidden&&!board.scanning)board.scan();
  }
  entries(day){
    const d=this.data;
    const local=this.local.filter(e=>e.first<=day&&day<=e.last);
    if(d&&day>=d.rangeStart&&day<d.rangeEnd)local.push(...d.rows.filter(e=>e.first<=day&&day<=e.last));
    else if(d&&!local.length)return null;
    const order=e=>e.full?'':e.first<day?'00:00':e.from;
    return local.sort((a,b)=>order(a).localeCompare(order(b)));
  }
  draw(){
    const d=this.data;
    const records=this.plan.items();
    this.local=zAgenda(records);
    const conflicts=records.filter(i=>i.state==='conflict').length;
    this.planInfo.textContent=this.plan.unavailable||this.plan.status.startsWith('同步未完成')?this.plan.status:
      conflicts?`${conflicts} 项同步冲突，请到知行工作台设置处理。`:'';
    this.info.hidden=!d;this.info.textContent='';
    if(d)this.info.textContent=`北京时间 · ${d.generated.replace('T',' ')} 导出 · ${d.rangeStart} 至 ${d.rangeEnd}（不含）`;
    this.current=zAgendaToday();
  }
}
class Agenda {
  constructor(view,root){
    this.view=view;this.panel=add(root,'section','zh-agenda');
    this.selected=zAgendaToday();this.mode=['day','week','month'].includes(view.owner.options.agendaMode)?view.owner.options.agendaMode:'month';
    const modes=this.modes=add(this.panel,'div','zh-modes');modes.setAttribute('role','group');modes.setAttribute('aria-label','日历视图');
    this.switches={};
    for(const [mode,label] of Object.entries({day:'日',week:'周',month:'月'})){
      const b=button(modes,label,()=>{this.mode=mode;this.draw()},'zh-mode-'+mode);
      b.setAttribute('aria-label',label+'视图');this.switches[mode]=b;
    }
    this.body=add(this.panel,'div','zh-agenda-body');
  }
  shift(n){
    if(this.mode==='month')return this.choose(shiftMonth(this.selected,n));
    const d=new Date(this.selected+'T12:00:00');
    d.setDate(d.getDate()+n*(this.mode==='week'?7:1));this.choose(dayKey(d));
  }
  week(parent,monday){
    const list=add(parent,'div','zh-week-list');
    for(const label of '一二三四五六日'){
      const key=dayKey(monday),rows=this.view.schedule.entries(key);
      const row=button(list,'',()=>{this.mode='day';this.choose(key)},'zh-week-row');
      row.dataset.date=key;row.setAttribute('aria-pressed',String(key===this.selected));
      if(key===zAgendaToday())row.setAttribute('aria-current','date');
      const date=add(row,'span','zh-week-date');add(date,'strong','','周'+label);add(date,'small','',key.slice(5).replace('-','/'));
      const stack=add(row,'span','zh-week-stack');
      if(!rows?.length)add(stack,'small','',rows?'暂无日程':'快照范围外');
      else{
        for(const e of rows.slice(0,3)){
          const item=add(stack,'span','zh-week-item');item.style.borderColor=zCalendarColor(this.view.owner.plan.config,e.calendar);
          add(item,'small','',e.full?'全天':e.first<key?'跨天':e.from);add(item,'span','',e.title);
        }
        if(rows.length>3)add(stack,'small','',`另有 ${rows.length-3} 项`);
      }
      add(row,'span','zh-week-arrow','›');monday.setDate(monday.getDate()+1);
    }
  }
  draw(){
    const view=this.view,plan=view.owner.plan;
    const today=zAgendaToday(),key=this.selected;
    for(const [mode,b] of Object.entries(this.switches))b.setAttribute('aria-pressed',String(this.mode===mode));
    const panel=this.body;panel.replaceChildren();
    const layout=add(panel,'div','zh-calendar zh-agenda-layout zh-view-'+this.mode);
    const month=add(layout,'section','zh-month');
    const anchor=new Date(key+'T12:00:00');
    const bar=add(month,'div','zh-month-bar');
    let title=`${anchor.getFullYear()} 年 ${anchor.getMonth()+1} 月`;
    if(this.mode==='day')title=`${key} 周${'日一二三四五六'[anchor.getDay()]}`;
    let compact=this.mode==='day'?title.slice(5).replace('-','/'):title.replaceAll(' ','');
    if(this.mode==='week'){
      anchor.setDate(anchor.getDate()-(anchor.getDay()+6)%7);
      const end=new Date(anchor);end.setDate(end.getDate()+6);
      title=dayKey(anchor).replaceAll('-','/')+' – '+dayKey(end).slice(5).replace('-','/');
      compact=title.slice(5).replace(' – ','–');
    }
    const unit={day:'一天',week:'一周',month:'个月'}[this.mode];
    const heading=add(bar,'strong');heading.title=title;heading.setAttribute('aria-label',title);
    add(heading,'span','zh-date-full',title);add(heading,'span','zh-date-short',compact);
    const controls=add(bar,'div','zh-calendar-controls');
    button(controls,'‹',()=>this.shift(-1),'zh-prev').setAttribute('aria-label','上'+unit);
    button(controls,'今天',()=>this.choose(zAgendaToday()),'zh-today');
    button(controls,'›',()=>this.shift(1),'zh-next').setAttribute('aria-label','下'+unit);
    controls.append(this.modes);
    if(this.mode==='week')return this.week(month,anchor);
    if(this.mode==='month')this.grid(month,anchor,key,today,plan);
    const summary=add(this.mode==='day'?month:layout,'section','zh-summary zh-agenda-day');
    const rows=view.schedule.entries(key);
    if(!rows){add(summary,'p','zh-empty','该日不在快照范围内。');return}
    summary.setAttribute('aria-label',key+' 日程');
    if(!rows.length)add(summary,'p','zh-empty','当天暂无日程。');
    else zEventList(summary,rows,key,view);
  }
  grid(month,anchor,key,today,plan){
    const grid=add(month,'div','zh-days');
    for(const label of '一二三四五六日')add(grid,'small','',label);
    anchor.setDate(1);anchor.setDate(1-(anchor.getDay()+6)%7);
    for(let i=0;i<42;i++){
      const day=dayKey(anchor),events=this.view.schedule.entries(day)||[];
      const b=button(grid,'',()=>this.choose(day),'zh-day');b.dataset.date=day;
      b.classList.toggle('zh-outside',day.slice(0,7)!==key.slice(0,7));
      b.setAttribute('aria-pressed',String(day===key));
      if(day===today)b.setAttribute('aria-current','date');
      b.setAttribute('aria-label',`${day}，${events.length} 项日程`);
      add(b,'span','',anchor.getDate());
      const marks=add(b,'span','zh-marks');
      for(const color of [...new Set(events.map(e=>zCalendarColor(plan.config,e.calendar)))].slice(0,4))add(marks,'i','zh-event-dot').style.background=color;
      anchor.setDate(anchor.getDate()+1);
    }
  }
  choose(date){this.selected=date;this.draw()}
  redraw(){if(!this.panel.hidden)this.draw()}
}
function zTaskKey(task){return task.source==='plan'?'plan:'+task.planItem.id:'note:'+task.path+':'+task.nth+':'+task.raw}
function zCreateButton(parent,kind,run,cls){
  const [label,path]={
    event:['新增日程','M7 3v4m10-4v4M3 10h18M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM12 13v5m-2.5-2.5h5'],
    task:['新增任务','M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M8 12l3 3 4-5M19 2v6m-3-3h6'],
    folder:['选择项目文件夹','M2 7q0-2 2-2h5l2 2h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM12 11v5m-2.5-2.5h5']
  }[kind];
  const btn=button(parent,'',run,cls+' zh-create');
  btn.title=label;btn.setAttribute('aria-label',label);zActionIcon(btn,path);
}
function zActionIcon(btn,path){
  const doc=btn.ownerDocument,ns='http://www.w3.org/2000/svg';
  const svg=doc.createElementNS(ns,'svg'),p=doc.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  p.setAttribute('d',path);svg.append(p);btn.append(svg);
}
async function zEditNoteTask(app,task,mode){
  const file=app.vault.getAbstractFileByPath(task.path);
  if(!(file instanceof TFile))throw Error('任务所在笔记已移动或删除，请刷新任务看板。');
  // One shared snapshot per scanned note. Never relocate by text: another identical task may still exist.
  const stale='任务所在笔记已变化，请刷新后再试。';
  if(file!==task.file||typeof app.vault.process!=='function')throw Error(stale);
  const {line,raw,nth,path}=task;
  let changed;
  await app.vault.process(file,data=>{
    if(data!==task.snapshot||file.path!==path)throw Error(stale);
    const lines=data.split(/\r?\n/);
    if(lines[line]!==raw)throw Error(stale);
    if(mode==='delete'){
      lines.splice(line,1);return lines.join(data.includes('\r\n')?'\r\n':'\n');
    }
    const next=mode==='done'?raw.replace(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[) (\])/,'$1x$2'):
      raw.replace(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)[xX](\])/,'$1 $2');
    if(next===raw)throw Error(stale);
    const offset=task.offset;
    const snapshot=data.slice(0,offset)+next+data.slice(offset+raw.length);
    if(data.slice(offset,offset+raw.length)!==raw)throw Error(stale);
    const rank=task.positions.filter(i=>i<line&&lines[i]===next).length;
    changed={...task,raw:next,nth:rank,snapshot};
    return snapshot;
  });
  if(changed){
    // Reindex both sets of duplicates so a flag never moves to the next identical task.
    try{
      let dirty=false;
      const marks=zReadMarks(app).map(m=>{
        if(m.path!==path)return m;
        if(m.raw===raw&&m.nth>=nth){
          dirty=true;return m.nth===nth?{...m,raw:changed.raw,nth:changed.nth}:{...m,nth:m.nth-1};
        }
        if(m.raw===changed.raw&&m.nth>=changed.nth){dirty=true;return {...m,nth:m.nth+1}}
        return m;
      });
      if(dirty)app.saveLocalStorage(zMarksKey,marks);
    }catch{new Notice('笔记已保存，本机任务标记未能更新。')}
  }
  return changed;
}
function zToggleNoteMark(app,task,key){
  const list=zReadMarks(app);
  const idx=list.findIndex(m=>m.path===task.path&&m.raw===task.raw&&m.nth===task.nth);
  const base=idx>=0?list[idx]:{path:task.path,raw:task.raw,nth:task.nth,project:'',important:false,urgent:false,tags:[]};
  const next={...base,[key]:!base[key]};
  if(next.project||next.important||next.urgent||(next.tags&&next.tags.length)){
    if(idx>=0)list[idx]=next;else list.push(next);
  }else if(idx>=0)list.splice(idx,1);
  app.saveLocalStorage(zMarksKey,list);
}
function zDropNoteMark(app,task){
  let list;
  try{list=zReadMarks(app)}catch{return}
  const next=[];
  for(const m of list){
    if(m.path===task.path&&m.raw===task.raw){
      if(m.nth===task.nth)continue;
      if(m.nth>task.nth)next.push({...m,nth:m.nth-1});else next.push(m);
    }else next.push(m);
  }
  try{app.saveLocalStorage(zMarksKey,next)}catch{/* note still changed */}
}
const zTrashIcon='M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13';
function zDismissActions(root,target){
  for(const controls of root.querySelectorAll('.is-open>.zh-row-controls')){
    if(!controls.contains(target))controls.dispatchEvent(new Event('zh-dismiss'));
  }
}
function zRowActions(row,kind,label,board,key){
  const controls=add(row,'span',`zh-row-controls zh-${kind}-controls`);
  const more=button(controls,'',()=>expand(!row.classList.contains('is-open')),`zh-row-more zh-${kind}-more`);
  zActionIcon(more,'M15 6l-6 6 6 6');
  more.title=label;more.setAttribute('aria-label',label);
  const actions=add(controls,'span',`zh-row-actions zh-${kind}-actions`);
  actions.onclick=e=>{if(e.target===actions)expand(false)};
  controls.addEventListener('zh-dismiss',()=>expand(false));
  function expand(open){
    if(open)zDismissActions(row.ownerDocument,controls);
    row.classList.toggle('is-open',open);more.setAttribute('aria-expanded',String(open));
    actions.inert=!open;
    for(const child of row.children)if(child!==controls)child.inert=open;
    if(board){if(open)board.openRows.add(key);else board.openRows.delete(key)}
  }
  expand(!!board?.openRows.has(key));
  if(!Platform.isMobile){
    more.onpointerenter=e=>{if(e.pointerType==='mouse')expand(true)};
    controls.onpointerleave=e=>{if(e.pointerType==='mouse'&&row.isConnected)expand(false)};
  }
  controls.onfocusout=e=>{if(e.relatedTarget&&!controls.contains(e.relatedTarget)&&row.isConnected)expand(false)};
  controls.onkeydown=e=>{
    if(e.key==='ArrowLeft'&&e.target===more){
      e.preventDefault();expand(true);actions.firstElementChild.focus({preventScroll:true});
    }else if((e.key==='Escape'||e.key==='ArrowRight')&&row.classList.contains('is-open')){
      e.preventDefault();e.stopPropagation();more.focus({preventScroll:true});expand(false);
    }
  };
  return (name,title,path,run,pressed)=>{
    const btn=button(actions,'',()=>{
      if(board&&pressed!==undefined&&row.ownerDocument.activeElement===btn&&btn.matches(':focus-visible'))board.restoreAction={key,name};
      run();
      if(row.isConnected&&board)board.restoreAction=null;
    },`zh-act zh-act-${name} zh-${kind}-${name}`+(pressed?' is-active':''));
    btn.title=title;btn.setAttribute('aria-label',title);zActionIcon(btn,path);
    if(pressed!==undefined)btn.setAttribute('aria-pressed',String(pressed));
    if(board?.restoreAction?.key===key&&board?.restoreAction?.name===name){
      board.restoreAction=null;
      if(!actions.inert&&row.ownerDocument.activeElement===row.ownerDocument.body)btn.focus({preventScroll:true});
    }
  };
}
class ZConfirmModal extends Modal{
  constructor(app,title,message,onConfirm,owner){super(app);this.title=title;this.message=message;this.onConfirm=onConfirm;this.owner=owner}
  onOpen(){
    if(this.owner)this.contentEl.classList.add('zh-theme-'+zThemeKey(this.owner.options.theme));
    const box=add(this.contentEl,'div','zo-form');
    add(box,'h3','',this.title);add(box,'small','',this.message);
    const bar=add(box,'div','zp-bar');
    button(bar,'取消',()=>this.close());
    button(bar,'确认删除',async()=>{this.close();try{await this.onConfirm()}catch(e){new Notice(e.message||'操作失败')}},'mod-warning');
  }
  onClose(){this.contentEl.classList.remove(...zThemeClasses);this.contentEl.replaceChildren()}
}
class TaskBoard {
  constructor(view,root){
    this.view=view;this.generation=0;this.rows=[];this.filter=0;this.limit=30;this.openRows=new Set();
    this.panel=add(root,'section','zh-board');this.panel.hidden=true;
    const top=add(this.panel,'div','zh-head');add(top,'strong','','任务');
    this.scanning=false;
    zCreateButton(top,'task',()=>this.addTask(),'zh-add-task mod-cta');
    this.returnProject=button(this.panel,'',()=>view.showProjects(),'zh-return');this.returnProject.hidden=true;
    this.info=add(this.panel,'small','zh-info');this.info.setAttribute('role','status');
    this.filters=add(this.panel,'div','zh-counts');
    this.list=add(this.panel,'div','zh-list');
    this.finished=[];this.donePage=0;this.recentDone=new Map();
  }
  drawFinished(items){
    if(!items.length){this.donePage=0;return}
    const size=this.view.owner.options.donePreview??3,pages=Math.ceil(items.length/size);
    this.donePage=Math.min(this.donePage,pages-1);
    const summary=add(this.list,'div','zh-done-summary',`已完成 · ${items.length}`);
    let nav,prev,counter,next;
    const renderPage=()=>{
      const page=this.donePage;
      const fragment=this.list.ownerDocument.createDocumentFragment();
      for(const task of items.slice(page*size,(page+1)*size))this.drawTask(task,true,fragment);
      // Keep the scroll container, pending rows, filters and focused navigation mounted.
      const top=this.list.scrollTop;
      while(summary.nextElementSibling&&summary.nextElementSibling!==nav)summary.nextElementSibling.remove();
      this.list.insertBefore(fragment,nav||null);
      if(counter){
        prev.disabled=page===0;next.disabled=page===pages-1;
        counter.textContent=`${page+1} / ${pages}`;
      }
      this.list.scrollTop=top;
    };
    if(pages>1){
      nav=add(this.list,'div','zh-done-pages');
      const turn=step=>{this.donePage=Math.max(0,Math.min(pages-1,this.donePage+step));renderPage()};
      prev=button(nav,'上一页',()=>turn(-1));
      counter=add(nav,'small');counter.setAttribute('aria-live','polite');
      next=button(nav,'下一页',()=>turn(1));
    }
    renderPage();
  }
  clearUndo(){clearTimeout(this.undoTimer);this.undo?.remove();this.undo=null}
  offerUndo(task){
    this.clearUndo();
    if(this.view.owner.options.allowUndo===false||this.panel.hidden||!this.panel.isConnected)return;
    const bar=this.undo=add(this.view.tableUndoHost||this.panel.ownerDocument.body,'div','zh-task-undo');bar.setAttribute('role','status');
    add(bar,'span','','已完成：'+task.text);
    button(bar,'撤销',()=>{this.clearUndo();return this.complete(task,null,false)});
    this.undoTimer=setTimeout(()=>this.clearUndo(),5000);
  }
  close(){
    this.clearUndo();this.finished=[];this.donePage=0;
    this.generation++;this.scanning=false;this.panel.hidden=true;this.rows=[];this.filters.replaceChildren();this.list.replaceChildren();
    this.openRows.clear();this.scope=null;this.returnProject.hidden=true;this.returnProject.textContent='';
  }
  addTask(){
    this.view.owner.manage('',this.scope?.key||'','todo');
  }
  async scan(){
    const id=++this.generation;
    const scope=this.scope;
    const finished=[];
    if(this.doneScope!==scope?.key){this.doneScope=scope?.key;this.donePage=0}
    this.returnProject.hidden=!scope;
    if(scope)this.returnProject.textContent='‹ 返回项目 · '+zProjectName(scope.key);
    if(this.panel.hidden)this.limit=30;
    this.panel.hidden=false;this.scanning=true;
    if(!this.rows.length)this.info.textContent='正在读取任务…';
    const {vault,metadataCache}=this.view.app;
    const rows=[];let missing=0,errors=0;
    try{
      const files=vault.getMarkdownFiles(),marks=zReadMarks(this.view.app);
      const markIndex=new Map(marks.map(m=>[JSON.stringify([m.path,m.raw,m.nth]),m]));
      const linkedPaths=new Set(marks.filter(m=>m.project===scope?.key).map(m=>m.path));
      for(const file of files){
        if(id!==this.generation)return;
        if(zIsLedgerPath(file.path,this.view.owner))continue;
        const inside=!scope||file.path.startsWith(scope.key+'/');
        if(!inside&&!linkedPaths.has(file.path))continue;
        const cache=metadataCache.getFileCache(file);
        if(!cache){missing++;continue}
        const positions=(cache.listItems||[]).filter(e=>[' ','x','X'].includes(e.task)).map(e=>e.position.start.line);
        if(!positions.length)continue;
        const path=file.path;
        let snapshot;
        try{snapshot=await vault.cachedRead(file)}catch{errors++;continue}
        if(id!==this.generation)return;
        if(/^<!-- zhixing-ledger:v[12]:(todo|event) -->/.test(snapshot))continue;
        const offsets=[0];for(let i=0;i<snapshot.length;i++)if(snapshot[i]==='\n')offsets.push(i+1);
        const lines=snapshot.split(/\r?\n/),occurrences=new Map();
        for(const line of positions){
          const raw=lines[line]||'';
          const match=raw.match(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/),text=match?.[2].trim();
          if(!text)continue;
          const due=dueDate(text);
          const title=due?text.replace(new RegExp(`📅\\uFE0F?\\s*${due}|\\[due::\\s*${due}\\s*\\]`,'i'),'').trim():text;
          const nth=occurrences.get(raw)||0;occurrences.set(raw,nth+1);
          const mark=markIndex.get(JSON.stringify([path,raw,nth]));
          if(!inside&&mark?.project!==scope.key)continue;
          const plain=title.replace(/(?:^|\s)#[\p{L}\p{N}_\/-]+(?=\s|$)/gu,'').trim();
          const task={source:'note',file,path,line,raw,nth,mark,text:plain||title||'未命名任务',due,snapshot,positions,offset:offsets[line]};
          if(match[1]===' ')rows.push(task);
          else finished.push(task);
        }
      }
      const plan=this.view.owner.plan;
      for(const item of plan.items()){
        if(item.kind!=='todo'||item.state==='deleted'||item.state==='conflict')continue;
        if(scope&&item.project!==scope.key)continue;
        if(item.done){
          const stamp=item.ics?.match(/^COMPLETED:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/im);
          const time=item.completedAt||(stamp?Date.UTC(+stamp[1],stamp[2]-1,+stamp[3],+stamp[4],+stamp[5],+stamp[6]):0);
          finished.push({source:'plan',planItem:item,text:item.title||'未命名待办',due:item.due||'',mark:item,time});continue;
        }
        rows.push({source:'plan',planItem:item,text:item.title||'未命名任务',due:item.due||'',mark:{project:item.project||'',important:!!item.important,urgent:!!item.urgent,tags:item.tags||[]}});
      }
      rows.sort((a,b)=>Number(!a.due)-Number(!b.due)||a.due.localeCompare(b.due)||a.text.localeCompare(b.text)||(a.path||'').localeCompare(b.path||''));
      const keys=new Set([...rows,...finished].map(zTaskKey));
      this.openRows=new Set([...this.openRows].filter(k=>keys.has(k)));
      this.rows=rows;
      for(const t of finished)t.time=this.recentDone.get(zTaskKey(t))||t.time||0;
      this.finished=finished.sort((a,b)=>b.time-a.time);
      const report=[];
      if(missing)report.push(`${missing} 篇未建索引`);
      if(errors)report.push(`${errors} 篇读取失败`);
      this.info.textContent=report.join(' · ');this.draw();
    }catch{this.info.textContent='暂时无法汇总任务，请等待 Obsidian 索引完成，或重新打开工作台。'}
    finally{if(id===this.generation)this.scanning=false}
  }
  draw(){
    const now=new Date(),filters=taskFilters(now,this.view.owner.options);
    this.filters.replaceChildren();this.list.replaceChildren();
    filters.forEach(([label,match],i)=>{
      const b=button(this.filters,'',()=>{this.filter=i;this.limit=30;this.draw()});
      b.setAttribute('aria-pressed',String(i===this.filter));
      add(b,'small','',label);add(b,'strong','',this.rows.filter(match).length);
    });
    if(this.doneFilter!==this.filter){this.doneFilter=this.filter;this.donePage=0}
    const match=filters[this.filter][1];
    const rows=this.rows.filter(match),finished=this.finished.filter(match);
    if(!rows.length&&!finished.length)add(this.list,'p','zh-empty','当前筛选下没有任务。');
    for(const task of rows.slice(0,this.limit))this.drawTask(task,false);
    if(rows.length>this.limit)button(this.list,'显示更多',()=>{this.limit+=30;this.draw()},'zh-more');
    this.drawFinished(finished);this.view.refreshTables?.();
  }
  drawTask(task,done,parent=this.list){
      const key=zTaskKey(task),readonly=!!task.planItem?.readonly;
      const row=add(parent,'div',done?'zh-task-row zh-done-row':'zh-task-row');
      const late=!done&&task.due&&task.due<dayKey(new Date());
      if(late)row.classList.add('is-overdue');
      const check=add(add(row,'label','zh-check-hit'),'input','zh-task-check');check.type='checkbox';check.checked=done;
      check.disabled=readonly;
      check.setAttribute('aria-label',(done?'取消完成：':'完成任务：')+task.text);
      check.onchange=()=>this.complete(task,check,!done);
      const b=button(row,'',()=>readonly?this.view.owner.manage('','','',task.planItem.id,true):this.openTask(task),done?'zh-task zh-done-item':'zh-task');
      if(readonly)b.title='只读任务 · 编辑本机标记';
      const name=add(b,'span','zh-name');
      add(name,'strong','',task.text);
      if(task.source==='note')add(name,'small','',`${task.path} · 第 ${task.line+1} 行`);
      zTaskBadges(name,task,this.view.owner.options.projects);
      if(!done&&name.querySelector('.zo-urgent'))row.classList.add('is-urgent');
      if(!done&&name.querySelector('.zo-important'))row.classList.add('is-important');
      const action=zRowActions(row,'task','任务操作',this,key);
      action('urgent','标记紧急',zUrgentPath,()=>this.toggleFlag(task,'urgent'),!!task.mark?.urgent);
      action('important','标记重要',zImportantPath,()=>this.toggleFlag(task,'important'),!!task.mark?.important);
      if(!readonly){
        action('complete',done?'恢复未完成':'标记完成',done?'M4 10h11a5 5 0 0 1 0 10H9M9 5l-5 5 5 5':'M4 12l5 5L20 6',()=>this.complete(task,null,!done));
        action('delete','标记删除',zTrashIcon,()=>this.removeTask(task));
      }
      add(b,'small',late?'zh-late':'',task.due?(late?'已逾期 · ':'截止 ')+task.due:'未设截止日期');
    }
  openTask(task){
    if(task.source==='plan')this.view.owner.manage('','','',task.planItem.id);
    else this.jump(task);
  }
  toggleFlag(task,key){
    try{
      if(task.source==='plan')this.view.owner.plan.mark({...task.planItem,[key]:!task.planItem[key]});
      else{zToggleNoteMark(this.view.app,task,key);this.scan()}
    }catch(e){new Notice(e.message||'未能保存标记')}
  }
  async complete(task,check,done=true){
    if(check)check.disabled=true;
    try{
      let changed;
      if(task.source==='plan'){
        const saved=await this.view.owner.plan.save({...task.planItem,done});
        changed={...task,planItem:saved};
      }else changed=await zEditNoteTask(this.view.app,task,done?'done':'reopen');
      if(done){
        this.lastDone=Math.max(Date.now(),(this.lastDone||0)+1);
        this.recentDone.set(zTaskKey(changed),this.lastDone);this.donePage=0;
        this.offerUndo(changed);
      }else{this.recentDone.delete(zTaskKey(task));this.clearUndo()}
      if(!this.panel.hidden)await this.scan();
    }catch(e){
      new Notice(e.message||'未能更改任务状态');
      if(check){check.checked=!done;check.disabled=false}
      if(!this.panel.hidden)await this.scan();return false;
    }
  }
  removeTask(task){
    const note=task.source==='note',linked=!note&&task.planItem.linked;
    new ZConfirmModal(this.view.app,'删除任务',note?'将从原笔记中移除这条任务行，笔记文件会保留。':linked?'该待办已绑定日历，确认后下次同步将删除群晖中的记录。':'确认删除这条待办？',async()=>{
      if(note){await zEditNoteTask(this.view.app,task,'delete');zDropNoteMark(this.view.app,task);await this.scan()}
      else await this.view.owner.plan.remove(task.planItem);
    },this.view.owner).open();
  }
  async jump(task){
    const {vault}=this.view.app,id=this.generation;
    const file=vault.getAbstractFileByPath(task.path);
    try{
      if(!(file instanceof TFile))throw Error('moved');
      const lines=(await vault.cachedRead(file)).split(/\r?\n/);
      if(id!==this.generation)return;
      let line=task.line;
      if(lines[line]!==task.raw){
        line=lines.indexOf(task.raw);
        if(line<0||line!==lines.lastIndexOf(task.raw))throw Error('changed');
      }
      await this.view.openPath(task.path,false,line);
    }catch{new Notice('任务已变化或无法定位，正在重新读取任务。');if(!this.panel.hidden)this.scan()}
  }
}
class Workbench extends ItemView {
  constructor(leaf,owner){super(leaf);this.owner=owner}
  getViewType(){return TYPE}
  getDisplayText(){return '知行工作台'}
  getIcon(){return zBoardIcon}
  async onOpen(){
    const root=add(this.contentEl,'div','zxob');this.root=root;
    const dismiss=e=>zDismissActions(root,e.target);
    const doc=root.ownerDocument;
    doc.addEventListener('pointerdown',dismiss,true);
    doc.addEventListener('click',dismiss,true);
    this.stopDismiss=()=>{
      doc.removeEventListener('pointerdown',dismiss,true);
      doc.removeEventListener('click',dismiss,true);
    };
    root.classList.toggle('zh-mobile',Platform.isMobile);
    this.applyTheme();
    const hero=add(root,'header','zh-hero');
    this.scene=new ZScene(this,hero);
    const gear=button(hero,'',()=>{
      this.owner.layoutEditor?.close();
      this.owner.layoutEditor=new ZLayoutEditor(this.owner,gear);this.owner.layoutEditor.open();
    },'zh-layout-button');
    gear.title='外观与偏好';gear.setAttribute('aria-label',gear.title);
    zActionIcon(gear,'M10 2h4l.5 2.5 2 .9 2.2-1.3 2.8 2.8-1.3 2.2.8 1.9 2 .5v3l-2.5.5-.8 1.9 1.2 2.1-2.8 2.7-2.2-1.3-2 .8-.4 1.8h-3l-.6-2.3-2-.8-2.1 1.2L3 18.3 4.2 16l-.8-2-2.4-.5v-3L3.5 10l.8-2-1.2-2L6 3.3l2 1.3 1.6-.6Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0');
    const actions=add(root,'nav','zh-actions');actions.setAttribute('aria-label','工作台导航');
    const entry=(label,short,path,fn,cls)=>{
      const b=button(actions,'',fn,cls);b.title=label;b.setAttribute('aria-label',label);
      if(path===zBuddyPath)zBrand(b,true);else zActionIcon(b,path);
      add(b,'span','zh-full',label);add(b,'span','zh-short',short);return b;
    };
    this.schedule=new Schedule(this,root);
    this.agenda=new Agenda(this,this.schedule.panel);
    this.board=new TaskBoard(this,root);
    this.prompt=add(root,'section','zh-prompt zh-head');
    add(this.prompt,'strong','','任务');
    button(this.prompt,'加载任务',()=>this.loadOverview(),'zh-load');
    zCreateButton(this.prompt,'task',()=>{this.loadOverview();this.board.addTask()},'zh-add-task zh-quick-task');
    this.projects=new Projects(this,root);
    const browser=add(root,'section','zh-browser');browser.hidden=true;
    const bhead=add(browser,'div','zh-head');add(bhead,'strong','','最近');
    const recentGrid=add(browser,'div','zh-recent-grid');
    const opened=add(recentGrid,'div','zh-home-panel');this.recentHeading=add(opened,'strong','','最近打开');
    this.list=add(opened,'div','zh-list');
    this.home=add(recentGrid,'section','zh-home');
    add(browser,'p','zh-foot',Platform.isMobile?'点击文件在新标签中打开':'点击文件在新标签中打开 · 右侧按钮分栏查看');
    const record=entry('速记','速记','M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8M18 3l3 3-10 10-4 1 1-4Z',()=>this.owner.record(),'zh-record');
    const agendaBtn=entry('日程','日程','M4 6h16v14H4ZM4 10h16M8 4v4M16 4v4',()=>this.showAgenda(),'zh-agenda-btn');
    const tasks=entry('任务','任务','M3 6l2 2 4-5M12 6h9M3 13l2 2 4-5M12 13h9M4 20h17',()=>this.openScopedTasks(null),'zh-tasks');
    const projectsBtn=entry('项目','项目','M3 4h7v16H3ZM14 4h7v7h-7ZM14 15h7v5h-7Z',()=>this.showProjects(),'zh-projects-btn');
    const recentBtn=entry('最近','最近','M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0ZM12 7v5l4 2',()=>this.showRecent(),'zh-recent');
    this.nav={agenda:agendaBtn,tasks,projects:projectsBtn,recent:recentBtn};
    this.browser=browser;
    const assistant=entry('小知','小知',zBuddyPath,()=>this.owner.ai.openChat(),'zai-entry');
    const menu={record,assistant,...this.nav},panels={agenda:[this.schedule.panel],tasks:[this.board.panel,this.prompt],projects:[this.projects.panel],recent:[browser]};
    let order=[];
    const sections=()=>order.flatMap(key=>(panels[key]||[]).filter(panel=>!panel.hidden).map(panel=>[key,panel]));
    const win=doc.defaultView;
    const highlight=name=>{
      if(this.activeSection===name)return;
      this.activeSection=name;
      for(const [key,b] of Object.entries(this.nav))b.setAttribute('aria-pressed',String(key===name));
    };
    let pairedTarget='';
    const track=()=>{
      const line=actions.getBoundingClientRect().bottom+32;
      const visible=sections();
      const current=visible.slice().reverse().find(([,panel])=>panel.getBoundingClientRect().top<=line)?.[0]||visible[0]?.[0];
      if((current==='agenda'||current==='tasks')&&!this.board.panel.hidden&&!this.schedule.panel.hidden&&
        Math.abs(this.board.panel.getBoundingClientRect().top-this.schedule.panel.getBoundingClientRect().top)<1){
        highlight(pairedTarget||currentPair[0]);
      }else highlight(current);
    };
    let frame=0;
    const scheduleTrack=()=>{if(!frame)frame=win.requestAnimationFrame(()=>{frame=0;track()})};
    let currentPair=[];
    const observer=new win.ResizeObserver(entries=>{
      const size=entries.find(e=>e.target===root);
      if(size)root.classList.toggle('zh-wide',!Platform.isMobile&&size.contentRect.width>=900);
      scheduleTrack();
    });
    for(const node of [root,actions,this.schedule.panel,this.board.panel,this.projects.panel,browser])observer.observe(node);
    doc.addEventListener('scroll',scheduleTrack,true);
    this.stopTracking=()=>{observer.disconnect();doc.removeEventListener('scroll',scheduleTrack,true);win.cancelAnimationFrame(frame)};
    const go=(name,target)=>{
      pairedTarget=name==='agenda'||name==='tasks'?name:'';
      highlight(name||sections()[0]?.[0]);
      target.scrollIntoView({block:'start',behavior:win.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    };
    this.showHome=()=>{
      const layout=zLayout(this.owner.options);order=layout.order.filter(k=>!layout.hidden.has(k));
      const modules=order.filter(k=>panels[k]);
      currentPair=modules.filter(k=>k==='agenda'||k==='tasks');
      root.classList.toggle('zh-pairable',currentPair.length===2&&Math.abs(modules.indexOf('agenda')-modules.indexOf('tasks'))===1);
      root.classList.toggle('zh-tasks-first',currentPair[0]==='tasks');
      actions.replaceChildren(...order.map(key=>menu[key]));
      actions.style.gridTemplateColumns=`repeat(${order.length},minmax(0,1fr))`;
      for(const key of layout.order)for(const panel of panels[key]||[])root.append(panel);
      this.atHome=true;this.board.close();this.schedule.panel.hidden=layout.hidden.has('agenda');this.schedule.draw();this.agenda.draw();
      this.prompt.hidden=!this.owner.options.showTasks||layout.hidden.has('tasks');
      this.projects.selected='';this.projects.query.value='';
      if(this.owner.options.showProjects&&!layout.hidden.has('projects'))this.projects.load();else this.projects.close();
      this.updateDate();this.renderHome();browser.hidden=layout.hidden.has('recent');this.renderRecent();
      if(!sections().length){
        if(order.includes('tasks'))this.prompt.hidden=false;
        else this.projects.load();
      }
      if(!this.prompt.hidden&&this.owner.options.showTasks&&this.owner.options.autoTasks)this.loadOverview();
      go('',root);
    };
    this.showAgenda=()=>go('agenda',this.schedule.panel);
    this.showProjects=()=>{if(this.projects.panel.hidden)this.projects.load();go('projects',this.projects.panel)};
    this.showRecent=()=>go('recent',browser);
    this.openScopedTasks=scope=>{
      if(this.board.panel.hidden||this.board.scope?.key!==scope?.key){
        this.prompt.hidden=true;this.board.scope=scope;this.board.filter=0;this.board.scan();
      }
      go('tasks',this.board.panel);
    };
    const refresh=()=>{clearTimeout(this.timer);this.timer=setTimeout(()=>{
      if(!this.root)return;
      this.renderHome();this.renderRecent();
      if(!this.projects.panel.hidden)this.projects.load();
      if(!this.board.panel.hidden)this.board.scan();
    },350)};
    for(const event of ['create','delete','rename','modify'])this.registerEvent(this.app.vault.on(event,refresh));
    for(const event of ['changed','resolved'])this.registerEvent(this.app.metadataCache.on(event,refresh));
    this.registerInterval(window.setInterval(()=>{this.updateDate();this.schedule.check()},60000));
    this.showHome();
    this.stopTables=zMountTables(this);
    if(this.owner.options.autoSchedule&&!this.owner.plan.config)this.schedule.configure(true);
  }
  updateDate(){
    if(!this.root)return;
    if(this.schedule.current!==zAgendaToday()){
      if(this.agenda.selected===this.schedule.current)this.agenda.selected=zAgendaToday();
      this.schedule.redraw();
    }
    const now=new Date();
    this.currentDay=dayKey(now);
    this.date.textContent=now.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'long',day:'numeric',weekday:'long'});
    this.scene.paint();
  }
  applyTheme(theme=this.owner.options.theme){
    if(!this.root)return;
    const value=zThemeKey(theme);
    this.root.classList.remove(...zThemeClasses);
    this.root.classList.add('zh-theme-'+value);
  }
  loadOverview(){
    this.prompt.hidden=true;this.board.scope=null;this.board.filter=0;this.board.scan();
  }
  renderHome(){
    const {showNotes}=this.owner.options;
    this.home.replaceChildren();this.home.hidden=!showNotes;
    if(!showNotes)return;
    const files=this.app.vault.getMarkdownFiles().slice().sort((a,b)=>b.stat.mtime-a.stat.mtime);
    const box=add(this.home,'section','zh-home-panel');
    add(box,'strong','','最近修改');
    for(const file of files.slice(0,5)){
      const path=file.path,b=button(box,'',()=>this.openPath(path,false),'zh-home-note');b.title=path;
      const text=add(b,'span','zh-name');add(text,'strong','',file.name.slice(0,-3));add(text,'small','',file.parent?.path||'/');
      zRecentTime(b,file.stat.mtime,'修改');
    }
    if(!files.length)add(box,'p','zh-empty','暂无 Markdown 笔记。');
  }
  renderRecent(){
    const {vault,workspace}=this.app;
    const files=workspace.getLastOpenFiles().map(p=>vault.getAbstractFileByPath(p)).filter(f=>f instanceof TFile);
    this.recentHeading.textContent='最近打开 · '+files.length;
    this.list.replaceChildren();
    if(!files.length)add(this.list,'p','zh-empty','暂无最近打开记录。');
    for(const f of files.slice(0,30)){
      const path=f.path,row=add(this.list,'div','zh-row');
      const main=button(row,'',()=>this.openPath(path,false),'zh-file');main.title=path;
      const text=add(main,'span','zh-name');add(text,'strong','',f.name.replace(/\.md$/i,''));add(text,'small','',f.parent?.path||'/');
      zRecentTime(main,this.owner.openedAt.get(path),'打开');
      if(!Platform.isMobile){
        const split=button(row,'分栏',()=>this.openPath(path,true),'zh-split');
        split.title='分栏打开';split.setAttribute('aria-label','分栏打开 '+path);
      }
    }
  }
  async openPath(path,split,line){
    const file=this.app.vault.getAbstractFileByPath(path);
    if(!(file instanceof TFile)){new Notice('文件已移动或删除，请重新选择。');if(!this.browser.hidden)this.renderRecent();return}
    try{
      const ws=this.app.workspace;
      const target=split?ws.createLeafBySplit(this.leaf,'vertical'):ws.getLeaf('tab');
      const options={active:true};
      if(Number.isInteger(line))options.eState={line};
      await target.openFile(file,options);
    }catch{new Notice('当前环境无法打开该文件，请检查格式支持和相关插件。')}
  }
  async onClose(){this.scene?.dispose();this.stopTables?.();clearTimeout(this.timer);this.stopDismiss?.();this.stopTracking?.();this.board?.close();this.schedule?.unsubscribe();this.schedule?.configure(false);this.root?.remove();this.root=null}
}
async function zAssistantHaptic(win){
  try{
    const haptics=win.Capacitor?.Plugins?.Haptics;
    if(typeof haptics?.impact==='function'){
      await haptics.impact({style:'LIGHT'});
      return;
    }
  }catch{/* Some mobile hosts expose a bridge without the native plugin. */}
  try{win.navigator.vibrate?.(10)}catch{/* Vibration may be disabled by the host. */}
}
function zEntryGestures(owner,entry){
  const win=entry.ownerDocument.defaultView;
  entry.setAttribute('aria-description','单击继续浏览，双击回到顶部，长按打开小知助手');
  let press,blocked=false,lastTap=null;
  const cancel=()=>{if(press)win.clearTimeout(press.timer);press=null};
  const openPanel=()=>{cancel();lastTap=null;owner.ai.openChat()};
  entry.onpointerdown=e=>{
    cancel();if(!e.isPrimary||e.button!==0)return;
    blocked=false;
    press={id:e.pointerId,x:e.clientX,y:e.clientY,timer:win.setTimeout(()=>{
      blocked=true;cancel();if(!entry.isConnected)return;
      openPanel();
      if(Platform.isMobile&&e.pointerType==='touch')void zAssistantHaptic(win);
    },480)};
  };
  entry.onpointermove=e=>{
    if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10){blocked=true;lastTap=null;cancel()}
  };
  entry.onpointerup=entry.onpointercancel=entry.onpointerleave=entry.onlostpointercapture=cancel;
  entry.oncontextmenu=e=>e.preventDefault();
  entry.onkeydown=e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openPanel()}};
  const click=e=>{
    if(blocked&&e?.detail){blocked=false;return}
    const now=win.performance.now();
    const twice=e?.detail===2||(lastTap!==null&&now-lastTap<=330);
    lastTap=twice?null:now;
    return owner.show(twice);
  };
  return {click,stop:cancel};
}
// The mobile navigation bar can be rebuilt when switching panes. Mount only our own button.
function zMobileEntry(owner){
  const ws=owner.app.workspace,doc=ws.containerEl?.ownerDocument||document,win=doc.defaultView;
  const entry=doc.createElement('button');entry.type='button';entry.className='clickable-icon zh-mobile-entry';
  entry.title='打开知行工作台';entry.setAttribute('aria-label',entry.title);zBrand(entry);
  const gestures=zEntryGestures(owner,entry);
  entry.onclick=e=>{e.stopPropagation();gestures.click(e)};
  let fallback,fallbackView,fallbackTimer,fallbackTarget,frame,watched,settleTimer,stopped=false;
  let observed=[];
  const resize=new win.ResizeObserver(()=>schedule());
  const syncActive=()=>{
    const current=ws.activeLeaf?.view?.getViewType?.()===TYPE;
    if(current===entry.hasAttribute('aria-current'))return;
    if(current)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  };
  const cancelFallback=()=>{
    win.clearTimeout(fallbackTimer);fallbackTimer=0;fallbackTarget=null;
    fallback?.remove();fallback=null;fallbackView=null;
  };
  const update=(settled=false)=>{
    if(!settled)frame=0;
    if(stopped)return;
    const active=ws.activeLeaf?.view;
    const bars=[...doc.querySelectorAll('.mobile-navbar-actions')];
    for(const n of doc.querySelectorAll('.mobile-navbar .mobile-navbar-action'))if(!bars.includes(n.parentElement))bars.push(n.parentElement);
    if(!bars.length)bars.push(...doc.querySelectorAll('.mobile-navbar'));
    // A leaving navbar may still have dimensions while the replacement is visible.
    const visible=bars.filter(b=>{
      if(!b.clientWidth||!b.clientHeight||b.closest('[hidden],[aria-hidden="true"]'))return false;
      const style=win.getComputedStyle(b);
      return style.visibility==='visible'&&style.opacity!=='0';
    });
    const bar=(visible.length>1&&visible.find(b=>{
      const r=b.getBoundingClientRect();
      return r.left>=-1&&r.right<=win.innerWidth+1&&r.top<win.innerHeight&&r.bottom>0;
    }))||visible[0]||bars[0];
    const nodes=new Set();
    for(const b of bars){
      for(let node=b;node;node=node.parentElement)nodes.add(node);
      for(const n of b.children)if(n!==entry)nodes.add(n);
    }
    if(!bars.length)nodes.add(doc.body);
    if(bar!==watched||nodes.size!==observed.length||observed.some(n=>!nodes.has(n))){
      observer.disconnect();resize.disconnect();watched=bar;observed=[...nodes];
      for(const node of observed){
        const control=bars.includes(node.parentElement);
        const local=control||bars.includes(node)||node.matches('.mobile-navbar');
        observer.observe(node,local?{childList:!control,attributes:true,attributeFilter:['class','style','hidden','aria-hidden']}:{childList:true,subtree:!bar});
        if(control||bars.includes(node))resize.observe(node);
      }
    }
    if(bar&&!visible.length){
      cancelFallback();entry.remove();return;
    }
    const slots=bar?[...bar.children].filter(node=>node!==entry&&node.matches('.mobile-navbar-action,.clickable-icon,button')&&!node.hidden&&node.offsetWidth):[];
    if(slots.length){
      const anchor=slots[Math.floor(slots.length/2)];
      if(entry.parentElement!==bar||entry.nextElementSibling!==anchor)bar.insertBefore(entry,anchor);
      // Measure within the toolbar, not against the moving viewport during a slide.
      const bounds=bar.getBoundingClientRect();
      const fits=[...slots,entry].every(node=>{
        const r=node.getBoundingClientRect();
        return r.width>=32&&r.height>0&&r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.bottom<=bounds.bottom+1;
      });
      if(fits){cancelFallback();syncActive();return}
    }
    entry.remove();
    if(fallback?.isConnected&&fallbackView===active)return;
    if(fallbackTimer&&fallbackTarget===active)return;
    cancelFallback();
    if(active?.getViewType?.()===TYPE||!active?.addAction)return;
    if(!settled){
      // A temporary gap between two host navbars is not a missing navbar.
      fallbackTarget=active;
      fallbackTimer=win.setTimeout(()=>{
        fallbackTimer=0;fallbackTarget=null;
        if(!stopped&&ws.activeLeaf?.view===active)update(true);
      },320);
      return;
    }
    fallbackView=active;
    fallback=active.addAction(zBoardIcon,'打开知行工作台',()=>owner.show());
    fallback?.classList.add('zh-mobile-header-entry');
  };
  const schedule=()=>{if(!frame&&!stopped)frame=win.requestAnimationFrame(()=>update())};
  const observer=new win.MutationObserver(records=>{
    if(watched&&!watched.isConnected)return schedule();
    if(records.some(r=>r.type==='attributes'))return schedule();
    if(!entry.isConnected&&watched?.clientWidth&&!fallbackTimer&&!fallback&&records.some(r=>[...r.removedNodes].includes(entry))&&!records.some(r=>[...r.addedNodes].includes(entry)))return schedule();
    for(const r of records){
      const changed=[...r.addedNodes,...r.removedNodes].filter(node=>node!==entry&&node.nodeType===1);
      if(r.target===watched&&changed.length)return schedule();
      if(r.target!==watched&&changed.some(node=>node===watched||node.contains?.(watched)||node.matches?.('.mobile-navbar-actions,.mobile-navbar')||node.querySelector?.('.mobile-navbar-actions,.mobile-navbar')))return schedule();
    }
  });
  const onView=()=>{
    syncActive();
    if(!entry.isConnected||!watched?.isConnected)schedule();
    // Coalesce host layout bursts; a transform ending need not emit a resize.
    win.clearTimeout(settleTimer);settleTimer=win.setTimeout(schedule,340);
  };
  const onMotion=e=>{if(observed.includes(e.target))schedule()};
  doc.addEventListener('transitionend',onMotion,true);doc.addEventListener('animationend',onMotion,true);
  const refs=[ws.on('active-leaf-change',onView),ws.on('layout-change',onView),ws.on('css-change',schedule)];
  win.addEventListener('resize',schedule);update();
  const stop=()=>{
    win.clearTimeout(settleTimer);doc.removeEventListener('transitionend',onMotion,true);doc.removeEventListener('animationend',onMotion,true);
    stopped=true;observer.disconnect();resize.disconnect();win.removeEventListener('resize',schedule);
    for(const ref of refs)ws.offref?.(ref);
    gestures.stop();if(frame)win.cancelAnimationFrame(frame);if(fallbackTimer)win.clearTimeout(fallbackTimer);entry.remove();fallback?.remove();
  };
  return stop;
}
module.exports=class Zhixing extends Plugin {
  async onload(){
    this.options={sceneQuiet:false,sceneWords:true,sceneFace:true,mobileEntry:true,startup:false,autoTasks:false,autoSchedule:false,showProjects:true,showNotes:true,showTasks:true,theme:'forest',agendaMode:'month',allowUndo:true,donePreview:3,showProgress:true,projectFilter:'进行中',syncMinutes:5,defaultCalendar:'',templates:{},projectInfo:{}};
    try{
      const stored=await this.loadData();
      for(const key of Object.keys(this.options))if(typeof this.options[key]==='boolean'&&typeof stored?.[key]==='boolean')this.options[key]=stored[key];
      if(Number.isInteger(stored?.donePreview)&&stored.donePreview>=1&&stored.donePreview<=10)this.options.donePreview=stored.donePreview;
      if([5,15,30,60].includes(stored?.syncMinutes))this.options.syncMinutes=stored.syncMinutes;
      if(['home','work','personal'].includes(stored?.defaultCalendar))this.options.defaultCalendar=stored.defaultCalendar;
      if(['进行中','已完成','已归档'].includes(stored?.projectFilter))this.options.projectFilter=stored.projectFilter;
      for(const key of ['todo','event','project','quick','daily'])if(typeof stored?.templates?.[key]==='string')this.options.templates[key]=stored.templates[key];
      if(stored?.projectInfo&&typeof stored.projectInfo==='object'&&!Array.isArray(stored.projectInfo)){
        this.options.projectInfo=Object.fromEntries(Object.entries(stored.projectInfo).filter(([key,value])=>zFolderPath(key)&&value&&typeof value==='object').map(([key,value])=>{
          const entry={status:['进行中','已完成','已归档'].includes(value.status)?value.status:'进行中'};
          if(zFolderPath(value.home)&&value.home.startsWith(key+'/')&&value.home.endsWith('.md'))entry.home=value.home;
          return [key,entry];
        }));
      }
      if(zValidRange(stored?.near,stored?.far))Object.assign(this.options,{near:stored.near,far:stored.far});
      if(Array.isArray(stored?.projects))this.options.projects=[...new Set(stored.projects.filter(zFolderPath))];
      const layout=zLayout(stored);this.options.moduleOrder=layout.order;this.options.hiddenModules=[...layout.hidden];
      if(Object.hasOwn(zThemes,stored?.theme))this.options.theme=stored.theme;
      if(['day','week','month'].includes(stored?.agendaMode))this.options.agendaMode=stored.agendaMode;
    }catch{new Notice('无法加载知行设置，已跳过自动打开。')}
    this.options.projects??=[];this.options.near??=7;this.options.far??=30;
    this.openedAt=new Map();
    const storageKey=TYPE+':recent-open-times';
    try{
      const history=this.app.loadLocalStorage?.(storageKey);
      if(Array.isArray(history))for(const item of history.slice(-30)){
        if(Array.isArray(item)&&typeof item[0]==='string'&&Number.isFinite(item[1]))this.openedAt.set(item[0],item[1]);
      }
    }catch{/* Storage unavailable: keep this session's times only. */}
    const workspace=this.app.workspace;
    const opened=workspace.on('file-open',file=>{
      if(file instanceof TFile){
        this.openedAt.delete(file.path);this.openedAt.set(file.path,Date.now());
        if(this.openedAt.size>30)this.openedAt.delete(this.openedAt.keys().next().value);
        try{this.app.saveLocalStorage?.(storageKey,[...this.openedAt])}catch{/* Keep in-memory history when storage is full. */}
      }
      for(const {view} of workspace.getLeavesOfType(TYPE))if(view?.root&&!view.browser?.hidden)view.renderRecent();
    });
    this.register(()=>workspace.offref(opened));
    this.plan=new ZPlan(this);
    this.ledger=new ZLedgerStore(this);this.register(()=>this.ledger.stop());
    this.records=new ZRecordStore(this);this.register(()=>{this.records.stop();this.dataCenter?.close()});
    this.addCommand({id:'data-center',name:'打开数据中心',callback:()=>zOpenDataCenter(this)});
    this.ai=new ZAssistant(this);this.ai.mount();
    this.registerView(TYPE,leaf=>new Workbench(leaf,this));
    for(const [name,path] of [[zBoardIcon,zBoardPath],[zBuddyIcon,zBuddyPath]]){
      addIcon?.(name,`<path d="${path}" fill="currentColor" fill-rule="evenodd" stroke="none"/>`);
    }
    let ribbonGestures;
    const ribbon=this.addRibbonIcon(zBoardIcon,'打开知行工作台',e=>ribbonGestures?ribbonGestures.click(e):this.show());
    if(ribbon){ribbonGestures=zEntryGestures(this,ribbon);this.register(()=>ribbonGestures.stop())}
    this.addCommand({id:'templates',name:'模板管理',callback:()=>zOpenTemplates(this)});
    this.addCommand({id:'daily',name:'新建或打开每日笔记',callback:()=>zOpenDaily(this)});
    this.addCommand({id:'capture',name:'速记',callback:()=>this.record()});
    this.addCommand({id:'planner',name:'处理同步冲突与待删除记录',callback:()=>this.manage()});
    this.addCommand({id:'open',name:'打开工作台',callback:()=>this.show()});
    const preferences=new Preferences(this.app,this);this.addSettingTab(preferences);
    this.register(()=>preferences.hide());
    let enabled=true;
    let timer;this.resetSyncTimer=()=>{clearInterval(timer);if(enabled)timer=window.setInterval(()=>{
      if(enabled&&this.plan.config?.auto&&!this.plan.busy)this.plan.sync().catch(e=>new Notice(e.message));
    },this.options.syncMinutes*60000)};this.resetSyncTimer();
    this.register(()=>{enabled=false;this.ai.dispose();this.templateDialog?.close();this.mobileReady=false;this.stopEntry?.();removeIcon?.(zBoardIcon);removeIcon?.(zBuddyIcon);clearInterval(timer);this.plan.closed=true;this.planner?.close();this.layoutEditor?.close()});
    this.app.workspace.onLayoutReady(()=>{
      if(!enabled)return;
      this.ledger.start();this.records.start();
      this.mobileReady=Platform.isMobile;this.refreshEntry();
      if(this.options.startup)this.show();
    });
  }
  refreshEntry(){
    if(!this.mobileReady)return;
    if(!this.options.mobileEntry){this.stopEntry?.();this.stopEntry=null}
    else if(!this.stopEntry)this.stopEntry=zMobileEntry(this);
  }
  async updateOptions(patch){
    const save=async()=>{
      const next={...this.options,...patch};await this.saveData(next);this.options=next;
      if('syncMinutes' in patch)this.resetSyncTimer?.();
      this.refreshEntry();
    };
    this.saving=true;
    const job=this.settingsQueue?this.settingsQueue.then(save,save):save();this.settingsQueue=job;
    try{await job}finally{if(this.settingsQueue===job){this.saving=false;this.settingsQueue=null}}
  }
  manage(day='',project='',createKind='',openId='',marksOnly=false){
    this.planner?.close();this.planner=new ZPlanner(this,day,project,createKind,openId,marksOnly);this.planner.open();
  }
  async record(){
    if(this.openingNote)return;
    this.openingNote=true;
    try{
      const file=await zCreateNote(this.app.vault,'速记','未命名',zTemplateText(this,'quick',{title:'未命名',project:''}));
      if(!(file instanceof TFile))throw Error('新笔记未创建');
      const leaf=this.app.workspace.getLeaf('tab');
      await leaf.openFile(file,{active:true});
    }catch(e){new Notice('无法新建速记笔记：'+(e.message||'请检查库写入权限'))}
    finally{this.openingNote=false}
  }
  async show(reset=false){
    if(reset)this.resetRequested=true;
    if(this.opening)return;
    this.opening=true;
    try{
      const ws=this.app.workspace;
      let leaf=ws.activeLeaf?.view?.getViewType?.()===TYPE?ws.activeLeaf:ws.getLeavesOfType(TYPE)[0];
      if(!leaf){leaf=ws.getLeaf('tab');await leaf.setViewState({type:TYPE,active:true})}
      await ws.revealLeaf(leaf);
      if(this.resetRequested)leaf.view?.showHome?.();
    }catch{new Notice('工作台打开失败，请确认 Obsidian 版本并重新启用插件。')}
    finally{this.opening=false;this.resetRequested=false}
  }
};
