const planNames={home:'家庭',work:'工作',personal:'个人',inbox:'待办清单'};
const zFallbackColors={home:'#3b82f6',work:'#f59e0b',personal:'#8b5cf6',inbox:'#14b8a6'};
function zValidColor(value){return typeof value==='string'&&/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)}
function zEventCategoryId(id){return typeof id==='string'&&/^(?:home|work|personal|cat_[a-f0-9]{32})$/.test(id)}
function zCalendarColor(config,calendar){
  const color=config?.categories?.find(c=>c.id===calendar)?.color??config?.colors?.[calendar];
  return zValidColor(color)?color:zFallbackColors[calendar]||'#64748b';
}
function zCalendarName(config,calendar){
  return config?.categories?.find(c=>c.id===calendar)?.name||config?.names?.[calendar]||planNames[calendar]||(calendar?'其他分类 '+calendar.slice(-6):'日程');
}
function zEventCategories(config){
  return config?.categories?.map(c=>({...c}))??['personal','work'].map(id=>({id,name:zCalendarName(config,id),color:zCalendarColor(config,id)}));
}
function zInitialCalendars(config,rows,preferred){
  const used=new Set(rows.filter(r=>r.kind==='event').map(r=>r.calendar));
  const aliases={personal:/^(mycalendar|日历 ?c)$/i,work:/^(workcalendar|日历 ?[2b])$/i,home:/^(?:family|fmaily)calend(?:ar)?$|^日历 ?[1a]$/i};
  let categories=zEventCategories(config);
  if(!config?.calendarDefaults11){
    if(categories.length===1&&categories[0].id==='personal'&&categories[0].name!=='工作')categories.push({id:'work',name:'工作',color:zCalendarColor(config,'work')});
    categories=categories.filter(c=>c.id!=='home'||used.has(c.id)||preferred===c.id||!aliases.home.test(c.name.trim()));
    for(const c of categories){
      const name=planNames[c.id];
      if(aliases[c.id]?.test(c.name.trim())&&!categories.some(other=>other!==c&&other.name===name))c.name=name;
    }
    for(const id of used)if(!categories.some(c=>c.id===id)&&aliases[id]?.test(zCalendarName(config,id))&&!categories.some(c=>c.name===planNames[id]))categories.push({id,name:planNames[id],color:zCalendarColor(config,id)});
  }
  return zPlanConfig({...config,categories},rows);
}
function zCheckCategories(categories,rows=[]){
  zAssert(Array.isArray(categories),'日程分类格式无效');
  const names=new Set(),ids=new Set();
  const checked=categories.map(c=>{
    zAssert(zEventCategoryId(c?.id)&&!ids.has(c.id),'日程分类标识无效或重复');
    const name=typeof c.name==='string'?c.name.trim():'';
    zAssert(name&&name.length<=80&&!/[\x00-\x1f\x7f]/.test(name)&&!names.has(name),'分类名不能为空、重复或超过 80 字');
    zAssert(zValidColor(c.color),'日程分类颜色无效');
    ids.add(c.id);names.add(name);return {id:c.id,name,color:c.color};
  });
  zAssert(ids.has('personal'),'请保留默认的个人分类');
  zAssert(rows.every(r=>r.kind!=='event'||ids.has(r.calendar)),'分类仍有日程（含回收站），请先调整日程分类');
  return checked;
}
function zPlanConfig(config,rows,categories){
  const next={names:{...config?.names},colors:{...config?.colors},calendarDefaults11:true};
  if(categories===undefined){
    categories=zEventCategories(config);
    // Older stores and Markdown imports may carry IDs without a category dictionary.
    const ids=new Set(categories.map(c=>c.id)),names=new Set(categories.map(c=>c.name));
    for(const {kind,calendar:id} of rows){
      if(kind!=='event'||ids.has(id))continue;
      zAssert(zEventCategoryId(id),'日程分类标识无效');
      const base=zCalendarName(config,id).trim();let name=base;
      for(let n=2;names.has(name);n++)name=base.slice(0,68)+' '+n;
      categories.push({id,name,color:zCalendarColor(config,id)});ids.add(id);names.add(name);
    }
  }
  next.categories=zCheckCategories(categories,rows);
  for(const c of config?.categories||[]){delete next.names[c.id];delete next.colors[c.id]}
  for(const c of next.categories){next.names[c.id]=c.name;next.colors[c.id]=c.color}
  return next;
}
function zPlanRepeat(item){
  const repeat=item.repeat??'',repeatUntil=item.repeatUntil??'';
  zAssert(['','daily','weekly','monthly','yearly'].includes(repeat),'不支持此重复周期');
  zAssert(repeatUntil===''||repeat&&typeof repeatUntil==='string'&&/^\d{4}-\d\d-\d\d$/.test(repeatUntil)&&Number.isFinite(Date.parse(repeatUntil))&&new Date(repeatUntil).toISOString().slice(0,10)===repeatUntil&&repeatUntil>=item.start.slice(0,10),'重复结束日期不能早于开始日期，请检查日期');
  return {repeat,repeatUntil};
}
const zKey='zhixing-planner-local-v2';
function zAgenda(records){
  return records.filter(i=>i.kind==='event'&&i.state!=='deleted'&&i.start).map(i=>{
    const first=i.start.slice(0,10),end=i.end||first;
    const last=!i.end?first:end.length===10||end.endsWith('T00:00')?ZIcal.shift(end.slice(0,10),-1440):end.slice(0,10);
    return {id:i.id,calendar:i.calendar,title:i.title||'未命名',first,last,full:i.start.length===10,from:i.start.slice(11),to:end.endsWith('T00:00')?'24:00':end.slice(11),...zPlanRepeat(i)};
  }).sort((a,b)=>a.first.localeCompare(b.first)||(a.from||'').localeCompare(b.from||''));
}
// Only consider starts whose occupied interval intersects the requested Beijing date.
function zAgendaEntries(local,day){
  const entries=[],target=Date.parse(day),ms=86400000;
  const iso=t=>new Date(t).toISOString().slice(0,10);
  for(const e of local){
    if(e.first>day)continue;
    if(!e.repeat){if(day<=e.last)entries.push({...e});continue}
    const origin=Date.parse(e.first),span=Date.parse(e.last)-origin;
    const min=Math.max(origin,target-span),max=e.repeatUntil&&e.repeatUntil<day?Date.parse(e.repeatUntil):target;
    if(min>max)continue;
    const append=t=>entries.push({...e,first:iso(t),last:iso(Math.min(t+span,Date.parse('9999-12-31')))});
    if(e.repeat==='daily'||e.repeat==='weekly'){
      const step=ms*(e.repeat==='weekly'?7:1);
      for(let t=origin+Math.ceil((min-origin)/step)*step;t<=max;t+=step)append(t);
    }else{
      // Always clamp from the original day, never from the previous short month.
      const month=t=>{const d=new Date(t);return d.getUTCFullYear()*12+d.getUTCMonth()};
      const base=month(origin),step=e.repeat==='yearly'?12:1,limit=month(max),date=Number(e.first.slice(8));
      for(let n=base+Math.ceil((month(min)-base)/step)*step;n<=limit;n+=step){
        const d=new Date(origin);d.setUTCFullYear(Math.floor(n/12),n%12+1,0);
        d.setUTCDate(Math.min(date,d.getUTCDate()));
        if(d.getTime()>=min&&d.getTime()<=max)append(d.getTime());
      }
    }
  }
  const time=e=>e.full?'':e.first<day?'00:00':e.from;
  return entries.sort((a,b)=>time(a).localeCompare(time(b))||a.first.localeCompare(b.first));
}
function zAssert(ok,message){if(!ok)throw Error(message)}
function zIcalMillis(ics,key){
  const match=new RegExp(`^${key}:(\\d{8})T(\\d{6})Z$`,'im').exec(ics||'');
  if(!match)return 0;
  const [,day,clock]=match,iso=`${day.slice(0,4)}-${day.slice(4,6)}-${day.slice(6,8)}T${clock.slice(0,2)}:${clock.slice(2,4)}:${clock.slice(4,6)}Z`,time=Date.parse(iso);
  return Number.isSafeInteger(time)&&new Date(time).toISOString().slice(0,19)+'Z'===iso?time:0;
}
const zPlanStates=['待处理','进行中','已完成'];
function zPlanTodo(item,old,index){
  let status=zPlanStates.includes(item.status)?item.status:item.done?'已完成':'待处理';
  if(old&&item.done!==old.done&&status===old.status)status=item.done?'已完成':'待处理';
  const due=item.due||'',dueTime=due?item.dueTime||'':'';
  zAssert(!due||(/^\d{4}-\d{2}-\d{2}$/.test(due)&&Number.isFinite(Date.parse(due))&&new Date(due).toISOString().slice(0,10)===due),'请检查截止日期');
  zAssert(!dueTime||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(dueTime),'请检查截止时间');
  return {status,done:status==='已完成',board:typeof item.board==='string'?item.board.trim():'',due,dueTime,order:Number.isFinite(item.order)?item.order:index};
}
function zPlanRows(rows,previous=[]){
  const known=new Map(previous.map(r=>[r.id,r])),seen=new Set();
  return rows.map((row,index)=>{
    zAssert(row?.id&&!seen.has(row.id),'无效或重复的本地记录');seen.add(row.id);
    const {href,etag,linked,before,beforeSyncChangedAt,syncChangedAt,remote,...data}=row;
    return {...data,rev:row.rev??1,state:row.state==='deleted'?'deleted':'local',linked:false,
      ...(row.kind==='todo'?zPlanTodo(row,known.get(row.id),index):{calendar:row.calendar||'personal',...zPlanRepeat(row)})};
  });
}
function zTabCaption(id){return id==='status'?'statusTitle':id==='board'?'customTitle':''}
function zBoardNorm(name){return name.trim().normalize('NFC').toLowerCase()}
function zBoardTitle(value,limit){
  const title=typeof value==='string'?value.trim():'';
  zAssert(title&&title.length<=limit&&!/[\x00-\x1f\x7f]/.test(title),`请输入 1–${limit} 字的名称`);
  return title;
}
function zCopyBoardTab(tab,layout){
  const key=zTabCaption(tab.id),title=key?layout[key]:tab.title;
  if(tab.id==='status')return {id:tab.id,title};
  const cards=tab.cards.map(card=>({...card}));
  const labels=[...new Set([...tab.labels,'',...cards.map(card=>card.label)])];
  const noGroup=!!tab.noGroup&&labels.length>1&&!cards.some(card=>!card.label);
  return {id:tab.id,title,labels,defaultTitle:tab.defaultTitle,noGroup,cards};
}
class ZPlan {
  constructor(owner){
    this.owner=owner;this.listeners=new Set();this.status='';
    this.pendingBoards=new Map();
    this.store={revision:0,rows:[],config:zPlanConfig(null,[])};
    try{
      const current=owner.app.loadLocalStorage(zKey);
      const source=current??owner.app.loadLocalStorage('zhixing-planner-v1');
      if(source==null)return;
      zAssert(Array.isArray(source.rows)&&Number.isSafeInteger(source.revision),'无法识别本地记录');
      if(current&&source.rows.some(r=>r.linked||r.state==='conflict'||r.state==='pending'))this.healthBlocked=true;
      const rows=zPlanRows(source.rows);
      const config=zInitialCalendars(source.config,rows,owner.options?.defaultCalendar);
      this.store={revision:current?.revision??0,rows,config,boards:source.boards||{}};
      // The original snapshot, including alternate versions, stays untouched for rollback.
      if(current==null)this.commit(rows,source.revision);
    }catch{this.unavailable=true;this.status='本机数据未能安全载入，已暂停写入。请检查存储空间后重新加载。'}
  }
  subscribe(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn)}
  notify(){for(const fn of this.listeners)fn()}
  metadata(item){
    const tags=Array.isArray(item.tags)?item.tags.filter(t=>typeof t==='string').map(t=>t.trim().replace(/^#+/,'')):[];
    return {project:typeof item.project==='string'?item.project:'',important:!!item.important,urgent:!!item.urgent,tags:[...new Set(tags.filter(Boolean))],...(item.kind==='event'?zPlanRepeat(item):{})};
  }
  items(){return this.store.rows.map(r=>({...r,...this.metadata(r),
    createdAt:r.createdAt??zIcalMillis(r.ics,'CREATED'),updatedAt:r.updatedAt??zIcalMillis(r.ics,'LAST-MODIFIED'),
    completedAt:r.done?(r.completedAt??zIcalMillis(r.ics,'COMPLETED')):0}))}
  get config(){return this.store.config}
  guard(){
    zAssert(!this.closed&&!this.unavailable,'当前本机存储不可用');
    if(this.owner.healthArmed){const risk=zHealthRisk(this.owner);zAssert(!risk,risk)}
    const saved=this.owner.app.loadLocalStorage(zKey);
    zAssert((saved?.revision??0)===this.store.revision,'数据已在别处更改，请重新加载插件');
    zAssert(!this.healthBlocked&&!saved?.rows?.some(r=>r.linked||r.state==='conflict'||r.state==='pending'),'存在待同步、关联或冲突记录，未覆盖本机存储。');
  }
  setCategories(categories){
    zAssert(Array.isArray(categories),'日程分类格式无效');
    this.commit(this.store.rows,0,categories);this.notify();
  }
  commit(rows,legacyRevision=0,categories,boards=this.store.boards||{}){
    this.guard();
    const data=zPlanRows(rows,this.store.rows);
    const next={revision:Math.max(this.store.revision,legacyRevision)+1,rows:data,config:zPlanConfig(this.config,data,categories),boards};
    if(this.owner.healthArmed)zHealthBeforeCommit(this.owner,next);
    this.owner.app.saveLocalStorage(zKey,next);
    const saved=this.owner.app.loadLocalStorage(zKey);
    zAssert(saved?.revision===next.revision&&JSON.stringify(saved.rows)===JSON.stringify(next.rows)&&JSON.stringify(saved.config)===JSON.stringify(next.config)&&JSON.stringify(saved.boards)===JSON.stringify(boards),'本机保存失败，请检查存储空间并重新加载。');
    this.store=next;
    for(const project of this.pendingBoards.keys())if(boards[project]?.tabs||this.owner.healthRestoring)this.pendingBoards.delete(project);
    if(this.owner.healthArmed)zHealthRemember(this.owner);
  }
  current(item){
    const old=this.store.rows.find(x=>x.id===item.id);
    zAssert(old&&old.rev===item.rev,'记录已更新，请重新打开');return old;
  }
  replace(old,row){
    this.commit(old?this.store.rows.map(r=>r===old?row:r):[...this.store.rows,row]);this.notify();
  }
  mark(item){
    const old=this.current(item);zAssert(old.state!=='deleted','请先恢复记录');
    this.replace(old,{...old,...this.metadata({...old,...item}),updatedAt:Date.now(),rev:old.rev+1});
  }
  save(input){
    const {old,row}=this.prepare(input);
    this.replace(old,row);return row;
  }
  prepare(input){
    const old=input.id?this.current(input):null;
    zAssert(!old?.readonly&&old?.state!=='deleted','该项不能编辑');
    const item={...old,...input};
    zAssert(['todo','event'].includes(item.kind)&&(!old||item.kind===old.kind),'不能更改记录类型');
    const preferred=this.owner.options?.defaultCalendar;
    const valid=id=>this.config.categories.some(c=>c.id===id);
    if(!item.calendar)item.calendar=item.kind==='todo'?'inbox':valid(preferred)?preferred:'personal';
    const allowed=item.kind==='todo'?Object.hasOwn(planNames,item.calendar):valid(item.calendar)||['home','work'].includes(item.calendar)&&!old;
    zAssert(item.title?.trim()&&allowed,'请检查标题和分类');
    const uid=old?.uid||crypto.randomUUID(),now=Date.now();
    const todo=item.kind==='todo'?zPlanTodo(item,old,this.store.rows.length):{};
    const fields=ZIcal.parse(ZIcal.encode({...item,...todo,uid}));
    const row={...old,...fields,...todo,...this.metadata(item),createdAt:old?.createdAt??now,updatedAt:now,
      completedAt:todo.done?(old?.done?old.completedAt||now:now):0,id:old?.id||crypto.randomUUID(),calendar:item.calendar,
      state:'local',linked:false,rev:(old?.rev||0)+1};
    return {old,row};
  }
  boardLayout(project){
    const saved=this.store.boards?.[project],strings=a=>Array.isArray(a)?a.filter(s=>typeof s==='string'):[];
    const statuses=['待处理','进行中','已完成'];
    const rows=this.store.rows.filter(r=>r.project===project&&r.kind==='todo'&&r.state!=='deleted');
    const labels=[...new Set([...strings(saved?.labels),'',...rows.map(r=>r.board||'')])];
    const order=[...new Set([...strings(saved?.order).filter(k=>statuses.includes(k)),...statuses])];
    const types=(Array.isArray(saved?.types)?saved.types:[]).map(t=>({name:t.name,labels:strings(t.labels).filter(k=>k&&labels.includes(k))}));
    const caption=(k,fallback)=>typeof saved?.[k]==='string'&&saved[k].trim()?saved[k]:fallback;
    const layout={labels,order,aliases:{...saved?.aliases},custom:saved?.custom===true,types,
      statusTitle:caption('statusTitle','待办看板'),customTitle:caption('customTitle','自定义看板'),defaultTitle:caption('defaultTitle','未分组'),
      hidden:strings(saved?.hidden),noStatus:!!saved?.noStatus,noGroup:!!saved?.noGroup&&labels.length>1&&!rows.some(r=>!r.board),active:saved?.active||''};
    if(Array.isArray(saved?.tabs))layout.tabs=saved.tabs.map(tab=>zCopyBoardTab(tab,layout));
    if(saved?.archivedBoard)layout.archivedBoard=zCopyBoardTab(saved.archivedBoard,layout);
    return layout;
  }
  // Keep the legacy snapshot stable across redraws without persisting it on unrelated writes.
  boardTabs(project){
    const layout=this.boardLayout(project);
    if(layout.tabs)return layout.tabs;
    if(!this.pendingBoards.has(project)){
      const cards=this.store.rows.filter(r=>r.kind==='todo'&&r.project===project&&r.state==='local'&&r.board)
        .map(r=>({id:crypto.randomUUID(),title:r.title,label:r.board,order:r.order}));
      const {labels,defaultTitle,noGroup}=layout;
      this.pendingBoards.set(project,[{id:'status',title:layout.statusTitle},{id:'board',title:layout.customTitle,labels,defaultTitle,noGroup,cards}]);
    }
    return this.pendingBoards.get(project).map(t=>zCopyBoardTab(t,layout));
  }
  tabContext(project,revision,tabId){
    zAssert(project&&this.owner.options.projects.includes(project)&&this.store.revision===revision,'项目或卡片已变化，请刷新后重试');
    const layout=this.boardLayout(project);
    layout.tabs??=this.boardTabs(project);
    const tab=layout.tabs.find(t=>t.id===tabId);
    if(tabId!==undefined)zAssert(tab?.cards,'请选择有效的独立看板');
    return {layout,tab,save:()=>{
      this.commit(this.store.rows,0,undefined,{...this.store.boards,[project]:layout});this.notify();
    }};
  }
  initBoardTabs(project,revision){
    const {save}=this.tabContext(project,revision);
    if(Array.isArray(this.store.boards?.[project]?.tabs))return false;
    save();return true;
  }
  editTab(project,revision,action,id,value){
    const {layout,save}=this.tabContext(project,revision),tabs=layout.tabs;
    const index=tabs.findIndex(t=>t.id===id),key=zTabCaption(id);
    if(action==='restore'){
      zAssert(key&&index<0,'该看板已存在或无法恢复');
      if(id==='board'){
        zAssert(layout.archivedBoard,'未找到原看板');tabs.push(layout.archivedBoard);delete layout.archivedBoard;
      }else tabs.push({id,title:layout[key]});
    }else if(action==='add'||action==='rename'){
      const title=zBoardTitle(value,24),adding=action==='add';
      zAssert(adding||index>=0,'该看板已不存在');
      const taken=tabs.filter(t=>!zTabCaption(t.id)&&(adding||t.id!==id)).map(t=>t.title);
      for(const field of ['statusTitle','customTitle'])if(adding||field!==key)taken.push(layout[field]);
      zAssert(!taken.some(s=>zBoardNorm(s)===zBoardNorm(title)),'已有同名看板，请换一个名称');
      if(adding){
        id=crypto.randomUUID();tabs.push({id,title,labels:[''],defaultTitle:'未分组',noGroup:false,cards:[]});
      }else{
        tabs[index].title=title;if(key)layout[key]=title;
      }
    }else{
      zAssert(index>=0,'该看板已不存在');
      if(action==='move'){
        zAssert(Number.isInteger(value)&&value>=0&&value<tabs.length,'目标位置不可用');
        tabs.splice(value,0,tabs.splice(index,1)[0]);
      }else{
        zAssert(action==='remove','不支持的操作');
        if(id==='board')layout.archivedBoard=tabs[index];
        tabs.splice(index,1);
      }
    }
    save();return id;
  }
  editTabColumn(project,revision,tabId,action,source,value,side=''){
    const {tab,save}=this.tabContext(project,revision,tabId),names=tab.labels,index=names.indexOf(source);
    let moved=0;
    if(action==='restore')tab.noGroup=false;
    else if(action==='move'){
      zAssert(index>=0&&Number.isInteger(value)&&value>=0&&value<names.length,'目标位置不可用');
      names.splice(index,1);names.splice(value,0,source);
    }else if(action==='remove'){
      zAssert(index>=0&&names.includes(value)&&source!==value,'请选择其他分组');
      const moving=tab.cards.filter(c=>c.label===source).sort((a,b)=>a.order-b.order);
      let tail=tab.cards.reduce((n,c)=>c.label===value?Math.max(n,c.order):n,-1);
      for(const card of moving){card.label=value;card.order=++tail}
      moved=moving.length;
      if(source==='')tab.noGroup=true;else names.splice(index,1);
      if(value==='')tab.noGroup=false;
    }else{
      zAssert(action==='add'||action==='rename','不支持的操作');
      value=zBoardTitle(value,40);
      zAssert(!names.some(k=>(action==='add'||k!==source)&&zBoardNorm(k||tab.defaultTitle)===zBoardNorm(value)),'已有同名分组，请换一个名称');
      if(action==='add'&&!side)names.push(value);
      else{
        zAssert(index>=0,'原分组已变化');
        if(action==='add'){
          zAssert([':before',':after'].includes(side),'目标位置不可用');names.splice(index+Number(side===':after'),0,value);
        }else if(source==='')tab.defaultTitle=value;
        else{
          names[index]=value;for(const card of tab.cards)if(card.label===source)card.label=value;
        }
      }
    }
    save();return moved;
  }
  moveTabCard(project,revision,tabId,item,label,ordered){
    const {tab,save}=this.tabContext(project,revision,tabId);
    const order=new Map(ordered.map((card,n)=>[card.id,n]));
    const lane=tab.cards.filter(c=>c.label===label||c.id===item.id);
    zAssert(tab.labels.includes(label)&&order.has(item.id)&&order.size===ordered.length&&lane.length===order.size&&lane.every(c=>order.has(c.id)),'请检查卡片顺序');
    for(const card of lane){card.label=label;card.order=order.get(card.id)}
    if(label==='')tab.noGroup=false;
    save();
  }
  addTabCard(project,revision,tabId,label,title){
    const {tab,save}=this.tabContext(project,revision,tabId);
    zAssert(tab.labels.includes(label),'原分组已变化');
    const order=1+tab.cards.reduce((n,c)=>c.label===label?Math.max(n,c.order):n,-1);
    const card={id:crypto.randomUUID(),title:zBoardTitle(title,500),label,order};
    tab.cards.push(card);
    if(label==='')tab.noGroup=false;
    save();return {...card};
  }
  editTabCard(project,revision,tabId,cardId,title){
    const {tab,save}=this.tabContext(project,revision,tabId),index=tab.cards.findIndex(c=>c.id===cardId);
    zAssert(index>=0,'卡片已不存在');
    if(title===null)tab.cards.splice(index,1);else tab.cards[index].title=zBoardTitle(title,500);
    save();
  }
  editBoard(project,revision,custom,action,source,value,type=''){
    zAssert(project&&this.owner.options.projects.includes(project)&&this.store.revision===revision,'项目或卡片已变化，请刷新后重试');
    const layout=this.boardLayout(project),names=custom?layout.labels:layout.order;
    if(this.pendingBoards.has(project))layout.tabs=this.boardTabs(project);
    const rows=this.store.rows,now=Date.now(),updates=new Map();
    const display=k=>custom?k||layout.defaultTitle:layout.aliases[k]||k;
    const norm=s=>s.trim().normalize('NFC').toLowerCase();
    const checkedType=name=>{
      name=name.trim();zAssert(name&&name.length<=24&&!/[\x00-\x1f]/.test(name),'类型名称须为 1–24 字');
      zAssert(!['按状态','自定义',...layout.types.map(t=>t.name)].some(k=>norm(k)===norm(name)),'已有同名类型');return name;
    };
    if(!['caption','add','status','restore','type-remove','type-rename'].includes(action))zAssert(names.includes(source),'该看板已不存在');
    if(action==='caption'){
      value=value.trim();zAssert(value&&value.length<=24&&!/[\x00-\x1f\x7f]/.test(value),'请输入 1–24 字的名称');
      zAssert(norm(value)!==norm(custom?layout.statusTitle:layout.customTitle),'两个看板不能同名');
      zAssert(!layout.tabs?.some(t=>!zTabCaption(t.id)&&norm(t.title)===norm(value)),'已有同名看板');
      const tab=layout.tabs?.find(t=>t.id===(custom?'board':'status'));if(tab)tab.title=value;
      layout[custom?'customTitle':'statusTitle']=value;
    }else if(action==='status'){
      layout.noStatus=!value;custom=!value;type='';
      if(value)layout.hidden=[];
    }else if(action==='restore'){
      if(custom)layout.noGroup=false;else layout.hidden=[];
    }else if(action==='type-remove'||action==='type-rename'){
      const group=layout.types.find(t=>t.name===source);zAssert(group,'该类型已不存在');
      if(action==='type-remove'){layout.types=layout.types.filter(t=>t!==group);type=''}
      else type=group.name=checkedType(value);
    }else if(action==='remove'&&!custom){
      layout.hidden=[...new Set([...layout.hidden,source])];
      if(layout.order.every(k=>layout.hidden.includes(k))){layout.noStatus=true;custom=true}
    }else if(action==='move'){
      zAssert(Number.isInteger(value)&&value>=0&&value<names.length,'目标位置不可用');
      names.splice(names.indexOf(source),1);names.splice(value,0,source);
    }else{
      zAssert(['add','rename','remove'].includes(action),'不支持的操作');
      if(action!=='remove'){
        value=value.trim();zAssert(value&&value.length<=40&&!/[\x00-\x1f\x7f]/.test(value),'请输入 1–40 字的看板名称');
        zAssert(!names.some(k=>(action==='add'||k!==source)&&norm(display(k))===norm(value)),'已有同名看板，请换一个名称');
      }
      if(!custom){
        zAssert(action==='rename','请选择有效操作');layout.aliases[source]=value;
      }else if(action==='rename'&&source===''){
        layout.defaultTitle=value;
      }else if(action==='add'){
        if(type===':before'||type===':after'){
          zAssert(names.includes(source),'原看板已变化');names.splice(names.indexOf(source)+Number(type===':after'),0,value);type='';
        }else names.push(value);
        if(type){let group=layout.types.find(t=>t.name===type);
          if(!group){group={name:checkedType(type),labels:[]};layout.types.push(group)}
          group.labels.push(value);
        }
      }
      else{
        const removing=action==='remove';
        if(removing)zAssert(names.includes(value)&&source!==value,'请选择其他看板');
        const live=rows.filter(r=>r.project===project&&r.kind==='todo'&&r.state!=='deleted');
        const moving=live.filter(r=>(r.board||'')===source).sort((a,b)=>a.order-b.order);
        let tail=live.filter(r=>(r.board||'')===value).reduce((n,r)=>Math.max(n,r.order||0),-1);
        for(const r of moving){
          zAssert(!r.readonly&&r.state==='local','存在只读或冲突卡片，未更改任何待办');
          updates.set(r.id,{...r,board:value,order:removing?++tail:r.order,updatedAt:now,rev:r.rev+1});
        }
        if(removing&&source===''){layout.noGroup=true}
        else if(removing)names.splice(names.indexOf(source),1);else names[names.indexOf(source)]=value;
        for(const group of layout.types)group.labels=removing?group.labels.filter(k=>k!==source):group.labels.map(k=>k===source?value:k);
        if(removing)type=layout.types.find(t=>t.labels.includes(value))?.name||'';
      }
    }
    layout.custom=custom;layout.active=custom?type:'';
    this.commit(rows.map(r=>updates.get(r.id)||r),0,undefined,{...this.store.boards,[project]:layout});
    this.notify();return updates.size;
  }
  moveBoardCard(input,ordered){
    const {old,row}=this.prepare(input),order=new Map(ordered.map((r,n)=>[r.id,n]));
    zAssert(old&&row.kind==='todo'&&row.project===old.project&&order.has(row.id)&&order.size===ordered.length,'请检查卡片顺序');
    const group=new Map(this.store.rows.filter(r=>order.has(r.id)).map(r=>[r.id,r]));
    for(const item of ordered){
      const r=group.get(item.id);
      zAssert(r&&r.rev===item.rev&&r.project===row.project&&r.kind==='todo'&&r.state==='local','待办已更新，请刷新');
      zAssert(!r.readonly||r.order===order.get(r.id),'不能调整只读卡片顺序');
    }
    // One commit for the encoded task and lane order. Other projects and lanes are left untouched.
    this.commit(this.store.rows.map(r=>{
      if(r===old)return {...row,order:order.get(r.id)};
      if(!order.has(r.id)||r.order===order.get(r.id))return r;
      return {...r,order:order.get(r.id),rev:r.rev+1,updatedAt:row.updatedAt};
    }));this.notify();
  }
  reorderTodo(item,due,orderedIds){
    const current=this.current(item);
    zAssert(current.kind==='todo'&&!current.readonly&&current.state==='local','任务不可移动');
    zAssert(typeof due==='string'&&Array.isArray(orderedIds)&&orderedIds.includes(current.id)&&new Set(orderedIds).size===orderedIds.length,'请检查任务顺序');
    const ids=new Set(this.store.rows.filter(r=>r.kind==='todo'&&r.state==='local').map(r=>r.id));
    zAssert(orderedIds.every(id=>ids.has(id)),'任务分组已变化，请刷新');
    const order=new Map(orderedIds.map((id,n)=>[id,n]));
    const now=Date.now();
    this.commit(this.store.rows.map(row=>{
      const moved=row===current&&row.due!==due;
      if(!order.has(row.id)||!moved&&row.order===order.get(row.id))return row;
      return {...row,...(moved?{due,dueTime:due?row.dueTime:''}:{}),order:order.get(row.id),updatedAt:now,rev:row.rev+1};
    }));this.notify();
  }
  canRemove(item){return item?.state==='local'}
  remove(item){
    const r=this.current(item);zAssert(this.canRemove(r),'记录已删除');
    this.replace(r,{...r,state:'deleted',updatedAt:Date.now(),rev:r.rev+1});
  }
  restore(item){
    const r=this.current(item);zAssert(r.state==='deleted','记录未删除');
    this.replace(r,{...r,state:'local',updatedAt:Date.now(),rev:r.rev+1});
  }
}
