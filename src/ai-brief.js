// Beijing calendar days, independent of the device timezone. Only use plan records.
function zBriefSnapshot(owner,now,cards){
  const {ai,options,plan}=owner,c=ai.config,stamp=chinaStamp(now),today=stamp.slice(0,10),hour=Number(stamp.slice(11,13));
  const days=c.staleDays,limit=chinaStamp(now+c.reminderMinutes*60000),projects=new Map();
  for(const path of options.projects){
    if(!path||['已完成','已归档'].includes(options.projectInfo?.[path]?.status)||!ai.index.allowed(path)||!ai.index.allowed(path+'/项目资料.md'))continue;
    projects.set(path,{open:0,late:0,last:0,oldest:Infinity});
  }
  const seen=new Set(),rows=[],alerts=[];
  let events=0,tasks=0,late=0,warnings=0,near=0;
  for(const item of plan.items()){
    if(cards?.events&&item.kind==='event'&&!item.done&&item.state!=='deleted')cards.events.push(item);
    const p=projects.get(item.project);
    if(item.project&&!p||item.state==='deleted'||item.state==='conflict')continue;
    const key=JSON.stringify([item.kind,item.project,item.uid||item.id]);
    if(seen.has(key))continue;seen.add(key);
    if(cards?.byId&&item.kind==='todo'&&typeof item.id==='string')cards.byId.set(item.id,item);
    const event=item.kind==='event';
    if(item.done){
      if(item.kind==='todo')cards?.completed?.push(item.completedAt);
      if(p&&!event&&Number.isFinite(item.completedAt)&&item.completedAt<=now)p.last=Math.max(p.last,item.completedAt);
      continue;
    }
    const push=(time,label,overdue=false)=>{
      const soon=time.length===16&&stamp<=time&&time<=limit;
      if(soon){near++;alerts.push(item.id+':'+time)}
      const day=time.slice(0,10);
      if(event&&cards?.guide&&day===today&&time.length===16&&time>=stamp&&(!cards.guide.next||time<cards.guide.next.time))cards.guide.next={time,title:item.title};
      rows.push({id:item.id,day,time,rank:soon?0:overdue?2:3,label:(soon?'临近 · ':'')+label,title:item.title});
    };
    if(event){
      if(!ai.actions.validDate(item.start,true)||item.end&&!ai.actions.validDate(item.end,true))continue;
      for(const e of zEventRange(item,today,limit.slice(0,10))){
        const day=e.start.slice(0,10);
        if(day>today&&(e.start.length!==16||e.start>limit))continue;
        if(day<=today)events++;
        push(e.start,'日程 '+(day<today?'跨日':(day>today?'明天 ':'')+(e.start.slice(11)||'全天')));
      }
    }else if(item.kind==='todo'){
      if(p){
        p.open++;
        if(item.createdAt>0&&Number.isFinite(item.createdAt))p.oldest=Math.min(p.oldest,item.createdAt);
      }
      if(!ai.actions.validDate(item.due))continue;
      const time=item.due+(item.dueTime?'T'+item.dueTime:'');
      if(item.due>today&&(!item.dueTime||time>limit))continue;
      const overdue=item.due<today||!!item.dueTime&&time<stamp;
      if(overdue){late++;if(p)p.late++}else if(item.due===today)tasks++;
      const when=item.due<today?[item.due,item.dueTime].filter(Boolean).join(' '):(item.due>today?'明天 ':'')+(item.dueTime||'今日截止');
      const overdueDays=overdue?Math.max(0,Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(item.due+'T00:00:00Z'))/86400000)):0;
      push(time,overdue?(overdueDays?`逾期 ${overdueDays} 天`:'今日逾期'):'待办 '+when,overdue);
    }
  }
  for(const [path,p] of projects){
    // Avoid calling a newly created project stalled without a dated open task.
    const stale=Math.max(p.oldest,p.last)<=now-days*86400000;
    if(!p.open||!p.late&&!stale)continue;
    warnings++;
    rows.push({rank:1,time:'',path,title:path,label:[p.late&&`逾期 ${p.late} 项`,stale&&`可能停滞 · ${days} 天无完成记录`].filter(Boolean).join(' / ')});
  }
  rows.sort((a,b)=>a.rank-b.rank||a.time.localeCompare(b.time));
  if(hour>=c.briefHour)alerts.push('daily');
  return {today,rows,alerts,near,counts:[events,tasks,late,warnings],quiet:options.sceneQuiet||hour<7||hour>=22,
    summary:`今日日程 ${events} · 待办到期 ${tasks} · 逾期 ${late} · 项目预警 ${warnings}`};
}

function zMountBrief(view){
  const {root,owner}=view,doc=root.ownerDocument,key='zhixing-brief-v1';
  const page=view.assistantPanel,host=page||root;
  const head=add(host,'div','zb-head');add(head,'strong','','今日概览');
  function homeIcon(label,path,run,cls){
    const btn=button(head,'',run,'zb-settings '+cls);
    btn.title=label;btn.setAttribute('aria-label',label);zActionIcon(btn,path);
  }
  if(page)homeIcon('管理卡片','M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',()=>zEditHomeLayout(view,()=>{arrange();check()}),'zhc-edit');
  homeIcon('小知设置','M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',()=>owner.ai.openSettings(),'zhc-settings');
  let risk;
  function refreshRisk(){
    const c=owner.ai.config;
    let warning='';
    if(c.enabled&&c.allowBusiness&&!doc.hidden&&!page?.hidden&&typeof zHealthRisk==='function'){
      try{warning=zHealthRisk(owner)}catch(error){/* A missing summary must not disable the brief. */}
    }
    if(!warning){risk?.remove();risk=null;return}
    if(!risk){risk=button(host,'',()=>zOpenHealth(owner),'zhc-action zhc-health-risk');head.after(risk)}
    risk.textContent=warning+' · 数据健康中心 ›';
  }
  const empty=add(host,'div','zb-welcome');
  add(empty,'strong','','每日简报');const intro=add(empty,'p');
  const setup=button(empty,'打开小知设置',()=>owner.ai.openSettings(),'zb-setup');
  button(empty,'和小知聊聊',()=>view.buddyButton?.click(),'zb-talk');
  const dot=on=>{for(const b of [view.nav?.assistant,view.buddyButton])b?.classList.toggle('zb-unread',on)};
  const deck=add(host,'div','zhc-deck'),box=add(deck,'aside','zb-brief');
  const units={brief:box},contents={};box.dataset.card='brief';
  for(const [id,title] of [['focus','今日建议'],['week','近七天洞察'],['recall','知识回顾']]){
    const unit=units[id]=add(deck,'div','zhc-unit');unit.hidden=true;unit.dataset.card=id;
    const heading=add(unit,'strong','zhc-title',title);
    zActionIcon(heading,{
      focus:'M3 17h18M6 21h12M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2M21 6l-2 2',
      week:'M3 4v16h18M8 15v-4M13 15V5M18 15V9',
      recall:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14'
    }[id]);
    contents[id]=add(unit,'div','zhc-content');
  }
  let layout,recallConfig,releaseRecall;
  function arrange(){
    layout=page?zHomeLayout(view):{order:['brief'],hidden:new Set(['focus','week','recall'])};
    for(const id of layout.order)deck.append(units[id]);
  }
  arrange();
  function resetRecall(){
    releaseRecall?.();releaseRecall=null;recallConfig=null;contents.recall.replaceChildren();units.recall.hidden=true;
  }
  function refreshRecall(){
    const ai=owner.ai,c=ai.config;
    if(!page||page.hidden||doc.hidden||layout.hidden.has('recall')||!c.enabled||!c.allowVault||ai.closed||ai.index.closed||ai.index.paused)return resetRecall();
    if(recallConfig===c)return;
    resetRecall();units.recall.hidden=false;
    const off=zHomeRecall(contents.recall,view);if(typeof off==='function')releaseRecall=off;recallConfig=c;
  }
  let releaseFocus,guideChoice;
  function businessCards(s,now,cards){
    releaseFocus?.();releaseFocus=null;
    if(!cards?.guide)guideChoice=null;
    for(const id of ['focus','week']){
      const target=contents[id];units[id].hidden=true;target.replaceChildren();
      if(!s||!page||page.hidden||layout.hidden.has(id))continue;
      units[id].hidden=(id==='focus'?zHomeFocus(target,view,s,now,check,cards.byId,cards.events,off=>{releaseFocus=off}):zHomeWeek(target,view,s,now,cards.completed))===false;
      if(id==='focus'&&cards.guide){
        guideChoice=zDayGuide(target,s,now,cards,guideChoice,choice=>{guideChoice=choice;check()});
        units.focus.hidden=false;
      }
    }
  }
  box.hidden=true;box.setAttribute('aria-label','本机每日简报');
  const toggle=button(box,'每日简报',()=>update(expanded?'fold':'open'),'zb-toggle');
  const body=add(box,'div','zb-body'),summary=add(body,'div','zb-summary'),list=add(body,'div','zb-list');
  const stats=['今日日程','待办到期','已逾期','项目预警'].map(label=>{const el=add(summary,'div');const n=add(el,'strong');add(el,'span','',label);return n});
  const tools=add(body,'div','zb-tools');
  button(tools,'稍后 10 分钟',()=>update('later'),'zb-later');
  button(tools,'今日忽略',()=>update('ignore'),'zb-ignore');
  const note=add(body,'small','zb-note');
  let disposed=false,expanded=false,manual=false,day='',lastRows='',memory,temporary=false;
  const allowed=()=>{
    const c=owner.ai.config;
    return c.enabled===true&&c.allowBusiness===true&&c.briefEnabled===true&&!owner.plan.closed&&!owner.ai.index.closed;
  };
  function clear(){
    businessCards();
    expanded=manual=false;box.hidden=body.hidden=true;lastRows='';list.replaceChildren();
    dot(false);empty.hidden=false;
    const c=owner.ai.config;
    setup.hidden=!!(c.enabled&&c.allowBusiness&&c.briefEnabled);
    intro.textContent=setup.hidden?'暂时无法读取计划，稍后再试。':[
      !c.enabled&&'启用小知',!c.allowBusiness&&'在「内容授权」中授权业务资料','在「主动助理」中开启每日简报'
    ].filter(Boolean).join('，')+'。开启后，这里会汇总日程、待办和项目预警。';
    for(const n of stats)n.textContent='';note.textContent='';toggle.textContent='每日简报';toggle.setAttribute('aria-expanded','false');
  }
  function jump(row){
    if(disposed||!allowed())return clear();
    const current=zBriefSnapshot(owner,Date.now()).rows.find(x=>row.path?x.path===row.path:x.id===row.id&&x.time===row.time);
    if(!current)return check();
    update('fold');
    if(row.path){
      const panel=view.projects;
      panel.selected=panel.projectDir=row.path;panel.projectPage=panel.tabOrder()[0];panel.finding=false;view.showProjects();
    }else owner.manage(row.day,'','',row.id);
  }
  function renderRows(rows){
    const signature=JSON.stringify(rows);
    if(lastRows===signature)return;
    lastRows=signature;list.replaceChildren();
    for(const [rank,label] of [[0,'即将开始或截止'],[3,'今日安排'],[1,'项目预警'],[2,'逾期待办']]){
      const group=rows.filter(row=>row.rank===rank);if(!group.length)continue;
      const card=add(list,'div','zb-card');add(card,'strong','',label);
      for(const row of group){
      const b=button(card,'',()=>jump(row),'zb-item');
      b.dataset.rank=row.rank;
       if(row.rank===2){add(b,'span','zb-title',row.title);add(b,'span','zb-label',row.label)}
       else{add(b,'span','zb-label',row.label);add(b,'span','zb-title',row.title);add(b,'span','','›')}
      }
    }
    if(!rows.length)add(list,'span','zb-empty','暂无需要关注的事项');
  }
  function update(action){
    if(disposed)return;
    if(action==='open')arrange();
    refreshRisk();
    refreshRecall();
    if(!allowed()||doc.hidden||!root.isConnected||!root.offsetWidth||owner.plan.unavailable)return clear();
    // Share one plan read only within this synchronous refresh. Clicks revalidate independently.
    const cards={};
    if(page&&!page.hidden){
      if(!layout.hidden.has('focus')){cards.byId=new Map();cards.events=[]}
      if(cards.byId&&owner.ai.config.dayGuide===true&&!owner.ai.closed&&!owner.ai.index.paused)cards.guide={};
      if(cards.guide||!layout.hidden.has('week'))cards.completed=[];
    }
    const now=Date.now(),s=zBriefSnapshot(owner,now,cards);
    if(day!==s.today){clear();day=s.today}
    if(!temporary)try{memory=owner.app.loadLocalStorage(key)}catch{temporary=true}
    const state=memory?.day===day?memory:{};
    const seen=new Set(Array.isArray(state.seen)?state.seen.filter(v=>typeof v==='string'):[]);
    let until=Number.isFinite(state.until)?state.until:0,ignored=state.ignored===true;
    if(action==='ignore'){ignored=true;until=0}
    if(action==='later'){until=now+600000;ignored=false}
    const muted=ignored||until>now||s.quiet;
    const visible=!page||!page.hidden,pending=!muted&&!!(until||s.alerts.some(id=>!seen.has(id)));
    businessCards(s,now,cards);
    if(layout.hidden.has('brief')){
      box.hidden=body.hidden=true;expanded=manual=false;list.replaceChildren();lastRows='';dot(false);
      setup.hidden=true;empty.hidden=Object.values(units).some(el=>!el.hidden);intro.textContent='还没有可展示的内容。可在「管理卡片」中打开每日简报。';return;
    }
    dot(!visible&&pending&&!!view.nav?.assistant?.isConnected);
    if(!visible){expanded=manual=false}
    else if(action==='open'){expanded=manual=true}
    else if(action==='fold'||action==='ignore'||action==='later'||muted&&!manual){expanded=manual=false}
    else if(!muted&&(until||s.alerts.some(id=>!seen.has(id))))expanded=true;
    if(!muted&&visible)until=0;
    if(expanded||action==='fold')for(const id of s.alerts)seen.add(id);
    const next={day,seen:[...seen],until,ignored};
    if(JSON.stringify(next)!==JSON.stringify(memory)){
      memory=next;
      if(!temporary)try{owner.app.saveLocalStorage(key,next)}catch{temporary=true}
      if(owner.ai.config.sceneVoice)zQueueScenePaint(owner.ai);
    }
    empty.hidden=true;box.hidden=false;body.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));
    const status=ignored?'今日已忽略':until>now?chinaStamp(until).slice(11)+' 再提醒':s.quiet?'安静时段':s.near?`${s.near} 项临近`:'';
    toggle.replaceChildren();
    zActionIcon(toggle,'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3');
    add(toggle,'strong','','每日简报');
    if(status)add(toggle,'span','zhc-sub',status);
    add(toggle,'span','zb-fold',expanded?'收起 ↑':'展开 ↓');
    if(!expanded){lastRows='';list.replaceChildren();for(const n of stats)n.textContent='';note.textContent='';return}
    stats.forEach((n,i)=>{n.textContent=s.counts[i];n.parentNode.classList.toggle('zb-alert',i>=2&&s.counts[i]>0)});renderRows(s.rows);
    note.textContent=(temporary?'状态仅本次有效 · ':'')+'仅本机 · 北京时间 22:00–07:00 免打扰';
  }
  function check(){
    try{update()}catch{resetRecall();clear()}
  }
  const unsubscribe=owner.plan.subscribe(check);
  doc.addEventListener('visibilitychange',check);check();
  return {check,open(){
    if(disposed)return false;
    if(page?.hidden){view.showAssistant();return !box.hidden}
    try{update('open')}catch{resetRecall();clear();return false}
    if(box.hidden)return false;
    return true;
  },dispose(){
    if(disposed)return;
    disposed=true;view.homeLayoutDialog?.close();unsubscribe();doc.removeEventListener('visibilitychange',check);resetRecall();clear();deck.remove();empty.remove();head.remove();risk?.remove();
  }};
}
