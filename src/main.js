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
const zUrgentPath='M12 22a8 8 0 0 1-8-8c0-2.5 1.2-5 3.5-7-.3 2 .4 3.5 1.7 4.3C12 8 12.2 5 11 2c4.3 1.7 7.1 5.5 7 9l1.3-1.4A9.8 9.8 0 0 1 20 14a8 8 0 0 1-8 8Z';
const zImportantPath='M12 2.3l3 6.2 6.9 1-5 4.8 1.2 6.9-6.1-3.3-6.1 3.3 1.2-6.9-5-4.8 6.9-1Z';
function zPriorityIcon(parent,urgent=false){
  const icon=add(parent,'span','zh-priority-icon '+(urgent?'zh-flame':'zh-star'));
  icon.setAttribute('role','img');icon.setAttribute('aria-label',urgent?'紧急':'重要');
  zActionIcon(icon,urgent?zUrgentPath:zImportantPath);
}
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
function shiftMonth(key,delta){
  const date=new Date(key+'T12:00:00');
  const last=new Date(date.getFullYear(),date.getMonth()+delta+1,0,12);
  date.setMonth(date.getMonth()+delta,Math.min(date.getDate(),last.getDate()));
  return dayKey(date);
}
function chinaStamp(ms){return new Date(ms+8*3600000).toISOString().slice(0,16)}
function zCreateButton(parent,kind,run,cls){
  const [label,path]={
    event:['新增日程','M7 3v4m10-4v4M3 10h18M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM12 13v5m-2.5-2.5h5'],
    task:['新增待办','M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M8 12l3 3 4-5M19 2v6m-3-3h6'],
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
const zTrashIcon='M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13';
function zDismissActions(root,target){
  for(const controls of root.querySelectorAll('.is-open>.zh-row-controls')){
    if(!controls.contains(target))controls.dispatchEvent(new Event('zh-dismiss'));
  }
}
function zRowActions(row,kind,label,board,key,trigger){
  const controls=add(row,'span',`zh-row-controls zh-${kind}-controls`);
  const more=trigger||button(controls,'',null,`zh-row-more zh-${kind}-more`);
  more.onclick=()=>{
    const open=!row.classList.contains('is-open');expand(open);
    if(trigger&&open)actions.firstElementChild.focus({preventScroll:true});
  };
  if(!trigger){zActionIcon(more,'M15 6l-6 6 6 6');more.title=label;more.setAttribute('aria-label',label)}
  else{controls.setAttribute('role','group');controls.setAttribute('aria-label',label)}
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
  if(!trigger&&!Platform.isMobile){
    more.onpointerenter=e=>{if(e.pointerType==='mouse')expand(true)};
    controls.onpointerleave=e=>{if(e.pointerType==='mouse'&&row.isConnected)expand(false)};
  }
  controls.onfocusout=e=>{if(e.relatedTarget&&!controls.contains(e.relatedTarget)&&row.isConnected)expand(false)};
  controls.onkeydown=e=>{
    if(e.key==='ArrowLeft'&&e.target===more){
      e.preventDefault();expand(true);actions.firstElementChild.focus({preventScroll:true});
    }else if((e.key==='Escape'||e.key==='ArrowRight')&&row.classList.contains('is-open')){
      e.preventDefault();e.stopPropagation();expand(false);more.focus({preventScroll:true});
    }
  };
  return (name,title,path,run,pressed)=>{
    const btn=button(actions,'',()=>{
      if(trigger)expand(false);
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
// Positions are pane-relative. A narrow split or a temporary keyboard must not overwrite them.
function zFloatBuddy(app,root,dock,fab){
  const win=root.ownerDocument.defaultView,key='zhixing-buddy-dock-v1:'+(Platform.isMobile?'mobile':'desktop');
  const clamp=n=>Math.min(1,Math.max(0,n));
  let saved=null,drag=null,block=false;
  try{
    const p=app.loadLocalStorage(key);
    if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))saved={x:clamp(p.x),y:clamp(p.y)};
  }catch{/* Use the original corner if device storage is unavailable. */}
  function paint(p){
    dock.classList.toggle('has-position',!!p);
    if(!p){dock.style.removeProperty('--buddy-y');fab.style.removeProperty('--buddy-x');return}
    dock.style.setProperty('--buddy-y',String(p.y));fab.style.setProperty('--buddy-x',String(p.x));
  }
  function save(p){
    saved=p;paint(p);
    try{app.saveLocalStorage(key,p)}catch{new Notice('小知位置仅本次有效，本机未能保存。')}
  }
  function bounds(){
    const rect=root.getBoundingClientRect(),view=win.visualViewport;
    const top=Math.max(0,(view?.offsetTop||0)-rect.top-root.clientTop);
    const room=parseFloat(win.getComputedStyle(dock).maxHeight)||0;
    const minX=4-dock.getBoundingClientRect().left+rect.left+root.clientLeft;
    const width=Math.max(0,root.clientWidth-fab.offsetWidth-8);
    return {top:rect.top+root.clientTop+top+4,left:rect.left+root.clientLeft+4,width,height:Math.max(0,room-top),minX,topInset:top};
  }
  function fit(){
    const b=bounds();
    dock.style.setProperty('--buddy-start',b.topInset+'px');
    fab.style.setProperty('--buddy-left',b.minX+'px');fab.style.setProperty('--buddy-width',b.width+'px');
  }
  function position(left,top){
    const b=bounds();return {x:b.width?clamp((left-b.left)/b.width):saved?.x??1,y:b.height?clamp((top-b.top)/b.height):saved?.y??1};
  }
  function end(commit){
    if(!drag)return;
    const d=drag;drag=null;fab.classList.remove('is-dragging');
    if(fab.hasPointerCapture?.(d.id))fab.releasePointerCapture(d.id);
    if(d.point){block=true;if(commit)save(d.point);else paint(saved)}
    win.removeEventListener('blur',cancel);win.removeEventListener('keydown',escape,true);
  }
  function cancel(){end(false)}
  function escape(e){if(e.key==='Escape'&&drag){e.preventDefault();e.stopPropagation();cancel()}}
  fab.onpointerdown=e=>{
    if(e.button!==0||e.isPrimary===false||drag)return;
    block=false;const r=fab.getBoundingClientRect();
    try{fab.setPointerCapture(e.pointerId)}catch{if(e.isTrusted)return}
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top};
    win.addEventListener('blur',cancel);win.addEventListener('keydown',escape,true);
  };
  fab.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.point&&Math.hypot(dx,dy)<(e.pointerType==='touch'?8:5))return;
    fab.classList.add('is-dragging');drag.point=position(drag.left+dx,drag.top+dy);paint(drag.point);
  };
  fab.onpointerup=e=>{if(drag?.id===e.pointerId)end(true)};
  fab.onpointercancel=fab.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel()};
  fab.oncontextmenu=e=>e.preventDefault();fab.ondragstart=e=>e.preventDefault();
  fab.addEventListener('click',e=>{if(block&&(e.detail||e.pointerType)){e.preventDefault();e.stopImmediatePropagation();block=false}},true);
  fab.onkeydown=e=>{
    if(drag||e.metaKey||e.ctrlKey||e.altKey)return;
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta&&e.key!=='Home')return;
    e.preventDefault();e.stopPropagation();if(!delta)return save(null);
    const r=fab.getBoundingClientRect(),step=e.shiftKey?32:8;
    save(position(r.left+step*delta[0],r.top+step*delta[1]));
  };
  fab.title+=' · 拖动调整位置';fab.setAttribute('aria-description','拖动或用方向键移动，Home 恢复右下角');
  paint(saved);return {fit,cancel};
}
class Workbench extends ItemView {
  constructor(leaf,owner){super(leaf);this.owner=owner}
  getViewType(){return TYPE}
  getDisplayText(){return '知行工作台'}
  getIcon(){return zBoardIcon}
  async onOpen(){
    const root=add(this.contentEl,'div','zxob zh-pages');this.root=root;
    const dismiss=e=>zDismissActions(root,e.target);
    const doc=root.ownerDocument;
    doc.addEventListener('pointerdown',dismiss,true);
    doc.addEventListener('click',dismiss,true);
    this.stopDismiss=()=>{
      doc.removeEventListener('pointerdown',dismiss,true);
      doc.removeEventListener('click',dismiss,true);
    };
    root.classList.toggle('zh-mobile',Platform.isMobile);
    root.classList.toggle('zh-side',this.getViewType()===Z_SIDE);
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
      if(path===zBoardPath)zBrand(b);else zActionIcon(b,path);
      add(b,'span','zh-full',label);add(b,'span','zh-short',short);return b;
    };
    this.schedule=new Schedule(this,root);
    this.agenda=new Agenda(this,this.schedule.panel);
    this.board=new TaskBoard(this,root);
    this.projects=new Projects(this,root);
    const browser=add(root,'section','zh-browser');browser.hidden=true;
    const recentGrid=add(browser,'div','zh-recent-grid');
    this.list=add(recentGrid,'section','zr-group');
    this.home=add(recentGrid,'section','zr-group');
    const record=entry('速记','速记','M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8M18 3l3 3-10 10-4 1 1-4Z',()=>this.owner.record(),'zh-record');
    const agendaBtn=entry('日程','日程','M4 6h16v14H4ZM4 10h16M8 4v4M16 4v4',()=>this.showAgenda(),'zh-agenda-btn');
    const tasks=entry('待办','待办','M3 6l2 2 4-5M12 6h9M3 13l2 2 4-5M12 13h9M4 20h17',()=>this.openScopedTasks(null),'zh-tasks');
    const projectsBtn=entry('项目','项目','M3 4h7v16H3ZM14 4h7v7h-7ZM14 15h7v5h-7Z',()=>this.showProjects(),'zh-projects-btn');
    const recentBtn=entry('最近','最近','M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0ZM12 7v5l4 2',()=>this.showRecent(),'zh-recent');
    this.nav={agenda:agendaBtn,tasks,projects:projectsBtn,recent:recentBtn};
    this.browser=browser;
    const assistant=this.nav.assistant=entry(zModules.assistant,zModules.assistant,zBoardPath,()=>this.showAssistant(),'zai-entry');
    const home=this.assistantPanel=add(root,'section','zb-home');home.hidden=true;
    const menu={record,...this.nav},panels={agenda:this.schedule.panel,tasks:this.board.panel,projects:this.projects.panel,recent:browser,assistant:home};
    const dock=add(root,'div','zb-dock');root.prepend(dock);
    const fab=this.buddyButton=button(dock,'',()=>{current();return this.owner.ai.openChat()},'zb-fab');
    fab.title=Platform.isMobile?'半屏与小知对话':'打开右侧小知助手';fab.setAttribute('aria-label',fab.title);
    if(Platform.isMobile)fab.setAttribute('aria-haspopup','dialog');zBrand(fab,true);
    const floating=zFloatBuddy(this.owner.app,root,dock,fab);
    this.recentPaths=[];
    const win=doc.defaultView;
    const viewport=win.visualViewport;
    const barSelector='.mobile-navbar,.mobile-navbar-actions,.mobile-toolbar,.mobile-tab-bar';
    let trackedBars=[],frame=0;
    const fit=()=>{
      frame=0;
      const wide=!Platform.isMobile&&root.clientWidth>=900,height=root.clientHeight;
      const bounds=root.getBoundingClientRect();
      let bottom=Math.min(bounds.bottom,viewport?viewport.offsetTop+viewport.height:win.innerHeight);
      let found=false;
      for(const bar of trackedBars){
        const r=bar.getBoundingClientRect();
        if(!r.height||r.left>=bounds.right||r.right<=bounds.left||r.top<bounds.top||r.top>=win.innerHeight||win.getComputedStyle(bar).visibility==='hidden')continue;
        bottom=Math.min(bottom,r.top);found=true;
      }
      const gap=Math.max(0,Math.ceil(bounds.bottom-bottom),Platform.isMobile&&!found?56:0);
      root.classList.toggle('zh-wide',wide);
      root.style.setProperty('--page-height',height+'px');
      root.style.setProperty('--zh-ob-inset',gap+'px');
      floating.fit();
    };
    const observer=new win.ResizeObserver(fit);observer.observe(root);
    const scheduleFit=()=>{if(!frame)frame=win.requestAnimationFrame(fit)};
    const watchBars=()=>{
      for(const bar of trackedBars)observer.unobserve(bar);
      trackedBars=[...doc.querySelectorAll(barSelector)];for(const bar of trackedBars)observer.observe(bar);
    };
    const bars=new win.MutationObserver(changes=>{
      for(const change of changes){
        if(root.contains(change.target))continue;
        for(const nodes of [change.addedNodes,change.removedNodes])for(const n of nodes){
          if(n.nodeType===1&&(n.matches(barSelector)||n.querySelector(barSelector))){watchBars();scheduleFit();return}
        }
      }
    });
    if(Platform.isMobile)bars.observe(doc.body,{subtree:true,childList:true});
    watchBars();fit();viewport?.addEventListener('resize',scheduleFit);viewport?.addEventListener('scroll',scheduleFit);win.addEventListener('resize',scheduleFit);
    this.stopTracking=()=>{floating.cancel();observer.disconnect();bars.disconnect();if(frame)win.cancelAnimationFrame(frame);viewport?.removeEventListener('resize',scheduleFit);viewport?.removeEventListener('scroll',scheduleFit);win.removeEventListener('resize',scheduleFit)};
    const current=()=>{this.owner.currentWorkbench=this};
    root.addEventListener('pointerdown',current,true);root.addEventListener('focusin',current);
    const go=name=>{
      current();this.closeTable?.();zDismissActions(root,null);this.agenda.cancelDateHold?.();this.projects.cancelDrag?.();this.projects.cancelBoardDrag?.();
      this.board.stopHold();if(name!=='tasks')this.board.pause();
      this.activeSection=name;root.dataset.page=name;
      for(const [key,panel] of Object.entries(panels)){
        panel.hidden=key!==name;
        const control=this.nav[key];control.setAttribute('aria-pressed',String(key===name));
        if(key===name)control.setAttribute('aria-current','page');else control.removeAttribute('aria-current');
      }
      if(name==='agenda'){this.schedule.draw();this.agenda.activate()}
      if(name==='tasks')this.board.scan();
      if(name==='projects')this.projects.load();
      if(name==='recent'){this.renderHome();this.renderRecent()}
      if(name==='assistant')this.brief?.open();else this.brief?.check();
      root.scrollTop=0;
    };
    for(const [name,panel] of Object.entries(panels)){
      panel.id='zh-page-'+crypto.randomUUID();panel.setAttribute('aria-label',zModules[name]);
      this.nav[name].setAttribute('aria-controls',panel.id);
    }
    this.showHome=()=>{
      const layout=zLayout(this.owner.options),order=layout.order.filter(k=>!layout.hidden.has(k));
      actions.replaceChildren(...order.map(key=>menu[key]));
      actions.style.gridTemplateColumns=`repeat(${order.length},minmax(0,1fr))`;
      this.atHome=true;this.updateDate();go(order.includes('assistant')?'assistant':order.find(k=>panels[k])||'agenda');
    };
    this.showAgenda=()=>go('agenda');
    this.showAssistant=()=>go('assistant');
    this.showProjects=()=>go('projects');
    this.showRecent=()=>go('recent');
    this.openScopedTasks=scope=>{this.board.scope=scope;go('tasks')};
    const refresh=()=>{clearTimeout(this.timer);this.timer=setTimeout(()=>{
      if(!this.root)return;
      if(!browser.hidden){this.renderHome();this.renderRecent()}
      if(!this.projects.panel.hidden){
        const edit=this.projects.panel.querySelector('.zf-rename-form');
        if(edit)edit.addEventListener('focusout',refresh,{once:true});else this.projects.load();
      }
      if(!this.board.panel.hidden)this.board.scan();
    },350)};
    for(const event of ['create','delete','rename','modify'])this.registerEvent(this.app.vault.on(event,refresh));
    for(const event of ['changed','resolved'])this.registerEvent(this.app.metadataCache.on(event,refresh));
    this.registerInterval(window.setInterval(()=>{this.updateDate()},60000));
    this.showHome();
    this.hints=zMountHints(this,assistant);
    this.stopTables=zMountTables(this);
    this.brief=zMountBrief(this);
    if(this.activeSection==='assistant')this.brief?.open();

  }
  updateDate(){
    if(!this.root)return;
    if(this.schedule.current!==zAgendaToday()){
      if(this.agenda.selected===this.schedule.current)this.agenda.selected=zAgendaToday();
      this.schedule.redraw();
    }
    const now=new Date();
    if(this.board&&!this.board.panel.hidden)this.board.refreshClock(now);
    this.currentDay=dayKey(now);
    this.date.textContent=now.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'long',day:'numeric',weekday:'long'});
    this.scene.paint();
    this.hints?.check();
    this.brief?.check();
  }
  applyTheme(theme=this.owner.options.theme){
    if(!this.root)return;
    const value=zThemeKey(theme);
    this.root.classList.toggle('zh-minimal',!!zThemes[value].minimal);
    this.root.classList.remove(...zThemeClasses);
    this.root.classList.add('zh-theme-'+value);
    for(const chat of this.owner.ai?.panels||[]){
      chat.root.classList.remove(...zThemeClasses);
      chat.root.classList.add('zh-theme-'+value);
    }
  }
  recentGroup(box,files,edited){
    box.replaceChildren();const label=edited?'最近编辑':'最近打开';box.setAttribute('aria-label',label);
    const head=add(box,'div','zr-head');setIcon(add(head,'span'),edited?'pencil-line':'history');
    add(head,'strong','',label);add(head,'small','',String(files.length));
    if(!files.length)add(box,'p','zh-empty',edited?'暂无编辑记录':'暂无打开记录');
    for(const f of files){
      const path=f.path,b=button(box,'',()=>this.openPath(path,false),'zr-note');b.title=path;
      const icon=add(b,'span','zr-type');icon.dataset.kind=kind(f);
      setIcon(icon,({md:'file-text',image:'image',canvas:'layout-dashboard',pdf:'file-type'})[icon.dataset.kind]||'file');
      const text=add(b,'span','zr-copy');add(text,'strong','',f.name.replace(/\.md$/i,''));
      add(text,'small','',path.includes('/')?path.slice(0,path.lastIndexOf('/')):'根目录');
      zRecentTime(b,edited?f.stat.mtime:this.owner.openedAt.get(path),edited?'编辑':'打开');
    }
    this.recentPaths=[...new Set([...this.browser.querySelectorAll('.zr-note')].map(b=>b.title).filter(p=>/\.md$/i.test(p)))];
  }
  renderHome(){
    if(this.browser.hidden)return;
    this.home.hidden=!this.owner.options.showNotes;
    if(this.home.hidden){this.home.replaceChildren();return}
    // Stable top ten without copying and sorting the full vault on every refresh.
    const recent=[],times=[];
    for(const file of this.app.vault.getMarkdownFiles()){
      const time=file.stat.mtime;
      if(times.length===10&&time<=times[9])continue;
      let i=times.length;while(i&&times[i-1]<time)i--;
      times.splice(i,0,time);recent.splice(i,0,file);
      if(times.length>10){times.pop();recent.pop()}
    }
    this.recentGroup(this.home,recent,true);
  }
  renderRecent(){
    const {vault,workspace}=this.app;
    const seen=new Set(),opened=[];
    for(const path of workspace.getLastOpenFiles()){
      if(seen.has(path))continue;seen.add(path);
      const file=vault.getAbstractFileByPath(path);if(file instanceof TFile)opened.push(file);
      if(opened.length===10)break;
    }
    this.recentGroup(this.list,opened,false);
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
  async onClose(){this.brief?.dispose();this.hints?.stop();this.projects?.close();this.scene?.dispose();this.stopTables?.();clearTimeout(this.timer);this.stopDismiss?.();this.stopTracking?.();this.board?.close();this.schedule?.unsubscribe();if(this.owner.currentWorkbench===this)this.owner.currentWorkbench=null;this.agenda?.cancelDateHold?.();this.agenda?.sizeObserver?.disconnect();this.root?.remove();this.root=null}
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
  const openPanel=()=>{cancel();lastTap=null;owner.ai.openChat({floating:true})};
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
    let settingsLoaded=false;
    this.options={sceneQuiet:false,sceneWords:true,sceneFace:true,mobileEntry:true,startup:false,showNotes:true,theme:'forest',allowUndo:true,donePreview:3,showProgress:true,projectFilter:'进行中',defaultCalendar:'personal',templates:{},projectInfo:{}};
    try{
      const stored=await this.loadData();
      for(const key of Object.keys(this.options))if(typeof this.options[key]==='boolean'&&typeof stored?.[key]==='boolean')this.options[key]=stored[key];
      if(Number.isInteger(stored?.donePreview)&&stored.donePreview>=1&&stored.donePreview<=10)this.options.donePreview=stored.donePreview;
      if(zEventCategoryId(stored?.defaultCalendar))this.options.defaultCalendar=stored.defaultCalendar;
      if(['进行中','已完成','已归档'].includes(stored?.projectFilter))this.options.projectFilter=stored.projectFilter;
      for(const key of Object.keys(zTemplateKinds))if(typeof stored?.templates?.[key]==='string')this.options.templates[key]=stored.templates[key];
      if(stored?.projectInfo&&typeof stored.projectInfo==='object'&&!Array.isArray(stored.projectInfo)){
        this.options.projectInfo=Object.fromEntries(Object.entries(stored.projectInfo).filter(([key,value])=>zFolderPath(key)&&value&&typeof value==='object').map(([key,value])=>{
          const entry={status:['进行中','已完成','已归档'].includes(value.status)?value.status:'进行中'};
          if(zFolderPath(value.home)&&value.home.startsWith(key+'/')&&value.home.endsWith('.md'))entry.home=value.home;
          return [key,entry];
        }));
      }
      if(Array.isArray(stored?.projects))this.options.projects=[...new Set(stored.projects.filter(zFolderPath))];
      const layout=zLayout(stored);this.options.moduleOrder=layout.order;this.options.hiddenModules=[...layout.hidden];
      if(Object.hasOwn(zThemes,stored?.theme))this.options.theme=stored.theme;
      settingsLoaded=true;
    }catch{new Notice('无法加载知行设置，已跳过自动打开。')}
    this.options.projects??=[];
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
      for(const {view} of zWorkbenchLeaves(this))if(view?.root&&!view.browser?.hidden)view.renderRecent();
    });
    this.register(()=>workspace.offref(opened));
    this.plan=new ZPlan(this);
    this.ledger=new ZLedgerStore(this);
    this.records=new ZRecordStore(this);this.register(()=>{this.records.stop();this.dataCenter?.close()});
    this.addCommand({id:'backup',name:'备份与恢复',callback:()=>zOpenBackup(this)});
    this.addCommand({id:'health',name:'数据健康中心',callback:()=>zOpenHealth(this)});
    zHealthArm(this);
    this.ai=new ZAssistant(this);this.ai.mount();
    this.entries=new ZEntries(this);
    this.registerView(Z_SIDE,leaf=>new ZSidebar(leaf,this));
    this.addCommand({id:'open-sidebar',name:'打开侧栏工作台',callback:()=>this.entries.open(true)});
    this.registerView(TYPE,leaf=>new Workbench(leaf,this));
    for(const [name,path] of [[zBoardIcon,zBoardPath],[zBuddyIcon,zBuddyPath]]){
      addIcon?.(name,`<path d="${path}" fill="currentColor" fill-rule="evenodd" stroke="none"/>`);
    }
    let ribbonGestures;
    const ribbon=this.addRibbonIcon(zBoardIcon,'打开知行工作台',e=>ribbonGestures?ribbonGestures.click(e):this.show());
    if(ribbon){this.entries.ribbon=ribbon;this.entries.syncRibbon();ribbonGestures=zEntryGestures(this,ribbon);this.register(()=>ribbonGestures.stop())}
    this.register(()=>this.entries.stop());
    this.addCommand({id:'templates',name:'模板管理',callback:()=>zOpenTemplates(this)});
    this.addCommand({id:'capture',name:'速记',callback:()=>this.record()});
    this.addCommand({id:'planner',name:'打开本地回收站',callback:()=>this.manage()});
    this.addCommand({id:'open',name:'打开工作台',callback:()=>this.show()});
    const preferences=new Preferences(this.app,this);this.addSettingTab(preferences);
    this.register(()=>preferences.hide());
    let enabled=true;
    this.register(()=>{enabled=false;this.ai.dispose();this.templateDialog?.close();this.mobileReady=false;this.stopEntry?.();removeIcon?.(zBoardIcon);removeIcon?.(zBuddyIcon);this.plan.closed=true;this.planner?.close();this.layoutEditor?.close()});
    this.app.workspace.onLayoutReady(()=>{
      if(!enabled)return;
      this.records.start();
      zHealthStartAuto(this);
      this.mobileReady=Platform.isMobile;this.refreshEntry();
      this.entries.ready(settingsLoaded&&!Platform.isMobile&&!this.options.startup);
      if(settingsLoaded&&this.options.startup)this.show();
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
      if(patch.projects||patch.projectInfo)this.records?.schedule();
      if(patch.projects||patch.projectInfo||'sceneQuiet' in patch)for(const scene of this.ai?.scenes||[])scene.view?.brief?.check();
      this.entries?.refresh();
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
      return leaf.view;
    }catch{new Notice('工作台打开失败，请确认 Obsidian 版本并重新启用插件。')}
    finally{this.opening=false;this.resetRequested=false}
  }
};
