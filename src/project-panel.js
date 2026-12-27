const zProjectStates=['进行中','已完成','已归档'];
function zProjectGroups(owner){
  const groups=zGroups(owner),{vault,metadataCache}=owner.app;
  for(const p of groups.values()){
    const info=owner.options.projectInfo?.[p.key];
    p.home=typeof info?.home==='string'?info.home:'';
    const file=p.home&&vault.getAbstractFileByPath(p.home);
    p.homeFile=file instanceof TFile&&kind(file)==='md'&&!zIsLedgerPath(file.path,owner)?file:null;
    const status=p.homeFile&&metadataCache.getFileCache(file)?.frontmatter?.状态;
    p.status=zProjectStates.includes(status)?status:zProjectStates.includes(info?.status)?info.status:zProjectStates[0];
    p.plans=0;p.planDone=0;
  }
  const seen=new Set();
  for(const item of owner.plan.items()){
    const p=groups.get(item.project);
    if(!p||item.kind!=='todo'||['deleted','conflict'].includes(item.state))continue;
    const key=JSON.stringify([p.key,item.uid||item.id]);
    if(seen.has(key))continue;
    seen.add(key);p[item.done?'planDone':'plans']++;
  }
  return groups;
}
class Projects {
  constructor(view,root){
    this.view=view;this.selected='';this.limit=24;
    this.panel=add(root,'section','zh-projects');this.panel.hidden=true;
    const head=add(this.panel,'div','zh-head');add(head,'strong','','项目');
    zCreateButton(head,'folder',()=>new ZFolders(view.owner).open(),'zh-folders');
    this.filters=add(this.panel,'div','zh-project-filters');
    this.filter=this.defaultFilter=view.owner.options.projectFilter||zProjectStates[0];
    this.search=add(this.panel,'div','zh-search');setIcon(add(this.search,'span'),'search');
    this.query=add(this.search,'input');this.query.type='search';this.query.placeholder='按名称或路径筛选项目';this.query.setAttribute('aria-label','筛选项目');
    this.query.oninput=()=>{this.selected='';this.limit=24;this.draw()};
    this.clearSearch=button(this.search,'',()=>{this.query.value='';this.query.oninput();this.query.focus({preventScroll:true})},'zh-search-clear');
    this.clearSearch.title='清空项目搜索';this.clearSearch.setAttribute('aria-label',this.clearSearch.title);
    this.clearSearch.hidden=true;
    zActionIcon(this.clearSearch,'M6 6l12 12M18 6L6 18');
    this.info=add(this.panel,'p','zh-foot');this.info.setAttribute('role','status');
    this.grid=add(this.panel,'div','zh-project-grid');this.detail=add(this.panel,'section','zh-project-detail');
  }
  close(){this.cancelDrag();this.panel.hidden=true;this.groups=null;this.grid.replaceChildren();this.detail.replaceChildren()}
  load(){
    const preferred=this.view.owner.options.projectFilter||zProjectStates[0];
    if(preferred!==this.defaultFilter)this.filter=this.defaultFilter=preferred;
    this.panel.hidden=false;this.groups=zProjectGroups(this.view.owner);
    const {vault,metadataCache}=this.view.app;
    let missing=0;
    const visited=new Set();
    for(const file of vault.getMarkdownFiles()){
      if(visited.has(file.path)||zIsLedgerPath(file.path,this.view.owner))continue;
      visited.add(file.path);
      const keys=this.view.owner.options.projects.filter(key=>file.path.startsWith(key+'/'));
      if(!keys.length)continue;
      const cache=metadataCache.getFileCache(file);
      if(!cache)missing++;
      const {done,todo}=taskStats(cache);
      for(const key of keys){
        const p=this.groups.get(key);p.files.push(file);p.done+=done;p.todo+=todo;
      }
    }
    this.missing=missing;
    if(!this.groups.has(this.selected))this.selected='';
    this.draw();
  }
  draw(){
    this.cancelDrag();
    this.grid.replaceChildren();this.detail.replaceChildren();
    this.clearSearch.hidden=!this.query.value;
    const term=this.query.value.trim().toLowerCase();
    const all=[...this.groups.values()];
    this.filters.replaceChildren();this.filters.hidden=!!this.selected||!all.length;
    for(const state of zProjectStates){
      const n=all.filter(p=>p.status===state).length;
      const b=button(this.filters,`${state} ${n}`,()=>{this.filter=state;this.limit=24;this.draw()});
      b.setAttribute('aria-pressed',String(state===this.filter));
    }
    const matching=all.filter(p=>p.status===this.filter);
    const items=matching.filter(p=>p.key.toLowerCase().includes(term));
    this.visible=items.slice(0,this.limit).map(p=>p.key);
    this.search.hidden=!!this.selected||!this.groups.size;
    this.info.hidden=!!this.selected||!this.groups.size;
    this.info.textContent=this.missing?this.missing+' 篇索引未就绪':'';
    this.grid.hidden=!!this.selected;this.detail.hidden=!this.selected;
    if(this.selected){this.showDetail(this.groups.get(this.selected));return}
    if(!items.length){
      const empty=add(this.grid,'div','zh-empty');
      add(empty,'span','',this.groups.size?(term?'没有匹配的项目。':'暂无'+this.filter+'的项目。'):'选择已有文件夹作为项目，包含子目录，不移动笔记。');
      if(term)button(empty,'清除筛选',()=>this.clearSearch.click());
    }
    for(const [index,key] of this.visible.entries()){
      const p=this.groups.get(key),entry=add(this.grid,'div','zh-project-entry');
      entry.dataset.index=String(index);
      const card=button(entry,'',()=>{
        this.selected=p.key;this.draw();
        this.detail.querySelector('.zh-project-back').focus({preventScroll:true});
        this.panel.scrollIntoView({block:'start'});
      },'zh-project');
      zProjectCard(card,p);
      if(this.view.owner.options.showProgress!==false)this.progress(card.querySelector('.zh-project-body'),p);
      this.actions(entry,p);
      if(this.visible.length>1)this.handle(entry,index,key,card);
    }
    if(items.length>this.limit)button(this.grid,'显示更多',()=>{this.limit+=24;this.draw()},'zh-more');
  }
  actions(entry,p){
    const owner=this.view.owner,action=zRowActions(entry,'project','项目操作');
    const open=kind=>{entry.querySelector('.zh-project-controls').dispatchEvent(new Event('zh-dismiss'));owner.manage(kind==='event'?zAgendaToday():'',p.key,kind)};
    action('todo','新增关联任务','M20 12v7q0 2-2 2H5q-2 0-2-2V6q0-2 2-2h9M8 11l4 4L21 5',()=>open('todo'));
    action('event','新增关联日程','M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M12 13v5m-2.5-2.5h5',()=>open('event'));
    const active=p.status==='进行中';
    action('complete',active?'完成项目':'恢复进行中',active?'M5 12l4 4L20 5':'M3 10h12a6 6 0 0 1 0 12H9M9 4l-6 6 6 6',()=>this.saveProject(p,active?'已完成':'进行中'));
    if(p.status!=='已归档')action('archive','归档项目','M3 4h18v5H3zM5 9v11h14V9M10 13h4',()=>this.saveProject(p,'已归档'));
  }
  async saveProject(p,status,home=p.home,create=false){
    const owner=this.view.owner,{vault,fileManager}=owner.app;
    if(owner.saving||owner.projectSaving)return;
    owner.projectSaving=true;
    try{
      if(home){
        if(!home.startsWith(p.key+'/')||!zFolderPath(home)||!home.endsWith('.md'))throw Error('请在项目内选择 Markdown 主页。');
        const file=vault.getAbstractFileByPath(home);
        if(create){
          if(file)throw Error('同名文件已存在，请选择已有主页。');
          const text=zTemplateText(owner,'project',{title:zProjectName(p.key),project:p.key});
          await vault.create(home,text.replace('状态: 进行中','状态: '+status));
        }else{
          if(!(file instanceof TFile)||kind(file)!=='md'||zIsLedgerPath(home,owner))throw Error('主页不可用，请重新选择。');
          if(Object.entries(owner.options.projectInfo||{}).some(([key,info])=>key!==p.key&&info?.home===home))throw Error('此笔记已关联其他项目。');
          await fileManager.processFrontMatter(file,front=>{
            const current=front.状态;
            if(current!=null&&!zProjectStates.includes(current))throw Error('已有状态不属于项目状态，请先检查主页属性。');
            if(home!==p.home&&current!=null)status=current;
            else if(current!=null&&current!==p.status)throw Error('主页状态已变化，请刷新后重试。');
            if(current!==status)front.状态=status;
          });
        }
      }
      const info={status};if(home)info.home=home;
      await owner.updateOptions({projectInfo:{...owner.options.projectInfo,[p.key]:info}});
      if(this.selected===p.key)this.filter=status;
      zRefreshViews(owner);
    }catch(e){new Notice('项目未能保存：'+(e.message||'请重试。'))}
    finally{owner.projectSaving=false}
  }
  async reorder(from,to,keyboard=false){
    const owner=this.view.owner,keys=this.visible.slice();
    if(owner.saving||from===to||!keys[from]||!keys[to])return false;
    const moved=keys[from];keys.splice(from,1);keys.splice(to,0,moved);
    // Fill only the visible slots; filtered and not-yet-loaded folders keep their positions.
    const slots=new Set(keys),current=owner.options.projects;
    let i=0;
    const projects=current.map(key=>slots.has(key)?keys[i++]:key);
    if(i!==keys.length)return false;
    try{await owner.updateOptions({projects})}
    catch{new Notice('项目顺序未保存，请重试。');return false}
    for(const {view} of owner.app.workspace.getLeavesOfType(TYPE)){
      if(view?.root&&!view.projects.panel.hidden)view.projects.load();
    }
    if(keyboard&&this.visible[to]===moved){
      this.grid.querySelector(`[data-index="${to}"] .zh-project`)?.focus();
      this.info.textContent+=(this.info.textContent?' · ':'')+`已移至第 ${to+1} 位`;
    }
    return true;
  }
  scrollContainer(){
    const doc=this.panel.ownerDocument;
    let node=this.panel.parentElement;
    while(node&&node!==doc.body&&node!==doc.documentElement){
      const style=doc.defaultView.getComputedStyle(node);
      if(/(auto|scroll)/.test(style.overflowY)&&node.scrollHeight>node.clientHeight+2)return node;
      node=node.parentElement;
    }
    return doc.scrollingElement||doc.documentElement;
  }
  cancelDrag(restore=false){
    const drag=this.drag;
    if(!drag){
      if(this.pendingGhost){this.pendingGhost.remove();this.pendingGhost=null}
      return;
    }
    this.drag=null;
    drag.cleanup?.();
    drag.ghost?.remove();
    drag.root?.classList.remove('zh-sorting');
    if(drag.handle?.hasPointerCapture?.(drag.id))drag.handle.releasePointerCapture(drag.id);
    if(this.grid){
      for(const item of this.grid.querySelectorAll('.zh-project-entry')){
        item.classList.remove('is-dragging');
        item.getAnimations().forEach(animation=>animation.cancel());
      }
    }
    if(restore&&this.grid&&!this.panel.hidden)this.draw();
  }
  settleDrop(key,from){
    if(!this.grid||this.panel.hidden||!from?.width)return;
    const win=this.grid.ownerDocument.defaultView;
    if(win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
    const entry=[...this.grid.querySelectorAll('.zh-project-entry')].find(item=>item.querySelector('.zh-project')?.title===key);
    if(!entry?.animate)return;
    const to=entry.getBoundingClientRect();
    if(!to.width||!to.height)return;
    entry.animate([
      {transformOrigin:'top left',transform:`translate(${from.left-to.left}px,${from.top-to.top}px) scale(${from.width/to.width},${from.height/to.height})`,boxShadow:'0 16px 36px #123f3533'},
      {transformOrigin:'top left',transform:'none',boxShadow:'0 0 0 transparent'}
    ],{duration:230,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  handle(entry,index,key,grip){
    const grid=this.grid;
    grip.setAttribute('aria-description','长按或拖动排序，也可使用方向键');
    grip.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown ArrowLeft ArrowRight');
    let suppress=false;
    grip.addEventListener('click',e=>{
      if(suppress&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
      suppress=false;
    },true);
    grip.oncontextmenu=e=>{if(this.drag?.touch||suppress)e.preventDefault()};
    grip.addEventListener('touchmove',e=>{
      if(this.drag?.handle===grip&&this.drag.moving){if(e.cancelable)e.preventDefault();e.stopPropagation()}
    },{passive:false});
    grip.onkeydown=e=>{
      if(e.key==='Escape'&&this.drag){e.preventDefault();e.stopPropagation();this.cancelDrag(true);return}
      const step={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[e.key];
      if(!step||e.altKey||e.ctrlKey||e.metaKey)return;
      e.preventDefault();e.stopPropagation();
      if(!this.drag)this.reorder(index,index+step,true);
    };
    grip.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||this.drag||this.view.owner.saving)return;
      suppress=false;
      const touch=e.pointerType==='touch';
      if(!touch)grip.focus({preventScroll:true});
      const rect=entry.getBoundingClientRect();
      const drag={touch,id:e.pointerId,handle:grip,entry,key,origin:index,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top,moving:false,root:this.view.root,lastEvent:null,frame:0};
      const doc=entry.ownerDocument;
      const onMove=event=>update(event),onUp=event=>finish(event),onCancel=event=>{if(this.drag?.id===event.pointerId&&this.drag.handle===grip)this.cancelDrag(true)};
      doc.addEventListener('pointermove',onMove,true);
      doc.addEventListener('pointerup',onUp,true);
      doc.addEventListener('pointercancel',onCancel,true);
      drag.cleanup=()=>{
        doc.defaultView.clearTimeout(drag.hold);
        doc.removeEventListener('pointermove',onMove,true);
        doc.removeEventListener('pointerup',onUp,true);
        doc.removeEventListener('pointercancel',onCancel,true);
        doc.defaultView.removeEventListener('blur',onBlur);
        doc.removeEventListener('visibilitychange',onVisibility,true);
        if(drag.frame)doc.defaultView.cancelAnimationFrame(drag.frame);
        drag.frame=0;
      };
      this.drag=drag;
      const onBlur=()=>{if(this.drag===drag)this.cancelDrag(true)};
      const onVisibility=()=>{if(doc.hidden&&this.drag===drag)this.cancelDrag(true)};
      doc.defaultView.addEventListener('blur',onBlur);
      doc.addEventListener('visibilitychange',onVisibility,true);
      if(touch)drag.hold=doc.defaultView.setTimeout(()=>{
        if(this.drag===drag&&grip.isConnected)moveTo(drag.x,drag.y,true);
      },460);
      try{grip.setPointerCapture(e.pointerId)}catch{/* Synthetic events and older WebViews may not support capture */}
    };
    const moveTo=(x,y,held=false)=>{
      const drag=this.drag;
      if(!drag)return;
      const doc=entry.ownerDocument,win=doc.defaultView;
      drag.lastX=x;drag.lastY=y;
      if(!drag.moving&&!held){
        const distance=Math.hypot(x-drag.x,y-drag.y);
        if(drag.touch){
          if(distance>9){suppress=true;this.cancelDrag()}
          return;
        }
        if(distance<6)return;
      }
      if(!drag.moving){
        suppress=true;drag.moving=true;drag.scroller=this.scrollContainer();
        const rect=entry.getBoundingClientRect();
        const ghost=entry.cloneNode(true);
        ghost.classList.remove('is-dragging');
        ghost.classList.add('zh-project-ghost');
        ghost.setAttribute('aria-hidden','true');
        ghost.style.width=rect.width+'px';
        ghost.style.height=rect.height+'px';
        ghost.style.transform=`translate3d(${rect.left}px,${rect.top}px,0)`;
        for(const buttonEl of ghost.querySelectorAll('button'))buttonEl.tabIndex=-1;
        this.panel.append(ghost);
        drag.ghost=ghost;
        entry.classList.add('is-dragging');
        drag.root?.classList.add('zh-sorting');
        const tick=()=>{
          if(this.drag!==drag||!drag.moving)return;
          const edge=54,scroller=drag.scroller;
          const box=scroller===doc.documentElement||scroller===doc.body?{top:0,bottom:win.innerHeight}:scroller.getBoundingClientRect();
          let delta=0;
          if(drag.lastY<box.top+edge)delta=-Math.min(16,Math.max(4,(box.top+edge-drag.lastY)/3));
          else if(drag.lastY>box.bottom-edge)delta=Math.min(16,Math.max(4,(drag.lastY-(box.bottom-edge))/3));
          if(delta){
            const before=scroller.scrollTop;
            scroller.scrollTop+=delta;
            if(scroller.scrollTop!==before)moveTo(drag.lastX,drag.lastY);
          }
          drag.frame=win.requestAnimationFrame(tick);
        };
        drag.frame=win.requestAnimationFrame(tick);
      }
      const ghostX=x-drag.offsetX,ghostY=y-drag.offsetY;
      drag.ghost.style.transform=`translate3d(${ghostX}px,${ghostY}px,0) scale(1.018)`;
      // Use layout slots, not the animated pixels crossing under the pointer.
      const box=grid.getBoundingClientRect(),gx=x-box.left-grid.clientLeft,gy=y-box.top-grid.clientTop;
      const items=[...grid.querySelectorAll('.zh-project-entry')];
      const from=items.indexOf(entry),to=items.findIndex(item=>gx>=item.offsetLeft&&gx<item.offsetLeft+item.offsetWidth&&gy>=item.offsetTop&&gy<item.offsetTop+item.offsetHeight);
      if(from<0||to<0||from===to)return;
      for(const item of items)item.getAnimations().forEach(animation=>animation.cancel());
      const places=new Map(items.map(item=>[item,item.getBoundingClientRect()]));
      // Keep the focused, pointer-capturing handle connected even on older WebViews.
      if(to>from){
        for(const item of items.slice(from+1,to+1))grid.insertBefore(item,entry);
      }else{
        const next=entry.nextSibling;
        for(const item of items.slice(to,from))grid.insertBefore(item,next);
      }
      for(const item of items){
        if(item===entry)continue;
        const before=places.get(item),after=item.getBoundingClientRect();
        const dx=before.left-after.left,dy=before.top-after.top;
        if((dx||dy)&&item.animate){
          item.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:185,easing:'cubic-bezier(.2,.8,.2,1)'});
        }
      }
    };
    const update=e=>{
      const drag=this.drag;
      if(!drag||e.pointerId!==drag.id||grip!==drag.handle)return;
      if(drag.lastEvent===e)return;drag.lastEvent=e;
      if(drag.moving)e.stopPropagation();
      moveTo(e.clientX,e.clientY);
    };
    const finish=e=>{
      const drag=this.drag;
      if(!drag||e.pointerId!==drag.id||drag.handle!==grip)return;
      drag.lastEvent=e;
      if(!drag.moving){this.cancelDrag();return}
      const items=[...grid.querySelectorAll('.zh-project-entry')];
      const from=drag.origin,to=items.indexOf(entry);
      const ghostRect=drag.ghost.getBoundingClientRect(),movedKey=drag.key;
      if(to!==from){
        drag.cleanup();
        this.drag=null;
        drag.root?.classList.remove('zh-sorting');
        if(grip.hasPointerCapture?.(drag.id))grip.releasePointerCapture(drag.id);
        this.pendingGhost=drag.ghost;
        this.reorder(from,to).then(done=>{
          if(this.pendingGhost===drag.ghost){drag.ghost.remove();this.pendingGhost=null}
          if(done)this.settleDrop(movedKey,ghostRect);else this.load();
        });
      }else{
        this.cancelDrag();
      }
    };
    grip.onpointermove=update;
    grip.onpointerup=finish;
    grip.onpointercancel=grip.onlostpointercapture=e=>{if(this.drag?.id===e.pointerId&&this.drag.handle===grip)this.cancelDrag(true)};
  }
  progress(parent,p){
    const done=p.done+p.planDone,total=done+p.todo+p.plans;
    if(!total)return;
    add(parent,'small','',`已完成 ${done} / ${total} · ${Math.round(100*done/total)}%`);
    const bar=add(parent,'progress','zh-progress');bar.max=total;bar.value=done;bar.setAttribute('aria-label','项目任务完成进度');
  }
  showDetail(p){
    const box=this.detail,{metadataCache,vault}=this.view.app;
    const head=add(box,'div','zh-head');
    button(head,'‹ 返回列表',()=>{
      this.selected='';this.draw();
      const previous=[...this.grid.querySelectorAll('.zh-project')].find(card=>card.title===p.key);
      (previous||this.query).focus();
    },'zh-project-back');
    if(this.view.owner.ai.config.enabled)button(head,'小知复盘',()=>this.view.owner.ai.openChat({scope:'project',path:p.key}),'zai-project');
    const owner=this.view.owner;
    button(head,'全部计划 ›',()=>owner.manage('',p.key),'zh-project-agenda');
    const summary=add(box,'section','zh-project-summary');
    const title=add(summary,'div','zh-project-heading');
    add(title,'strong','zh-project-title',zProjectName(p.key));
    add(title,'small','zh-project-state',p.status);
    if(p.key.includes('/'))add(summary,'small','zh-project-path',p.key);
    if(p.todo+p.plans+p.done+p.planDone)this.progress(summary,p);
    else add(summary,'small','','还没有任务，添加后这里会显示进度。');
    const stats=add(summary,'div','zh-project-stats');
    for(const [label,n] of [['待完成',p.todo+p.plans],['已完成',p.done+p.planDone],['笔记',p.files.length]]){
      const cell=add(stats,'div');add(cell,'strong','',String(n));add(cell,'small','',label);
    }
    if(p.homeFile)button(summary,'打开项目主页 · '+p.homeFile.name,()=>this.view.openPath(p.home,false),'zh-project-open-home');
    const lanes=add(box,'div','zh-project-lanes');
    const today=zAgendaToday(),now=chinaStamp(Date.now()),seen=new Set();
    const todos=[],events=[];
    for(const item of owner.plan.items()){
      if(item.project!==p.key||item.done||['deleted','conflict'].includes(item.state))continue;
      const id=item.kind+':'+(item.uid||item.id);if(seen.has(id))continue;seen.add(id);
      const open=()=>owner.manage('',p.key,'',item.id);
      if(item.kind==='todo'){
        const due=item.due||'',late=!!due&&due<today;
        const hint=[late?'逾期':'',item.urgent?'紧急':item.important?'重要':'',due===today?'今天':due||'未定日期'].filter(Boolean).join(' · ');
        todos.push({label:item.title||'未命名任务',hint,open,late,rank:late?0:item.urgent?1:2,date:due||'9999'});
      }else if(item.kind==='event'&&item.start){
        const end=item.end||item.start;
        if(item.end?(end.length===10?end<=today:end<=now):(end.length===10?end<today:end<now))continue;
        const day=item.start.slice(0,10),time=item.start.slice(11,16);
        events.push({label:item.title||'未命名日程',hint:(day<today?'进行中':day===today?'今天':day.slice(5))+' · '+(time||'全天'),date:item.start,open});
      }
    }
    // Use the existing metadata index, not a background scan of note bodies.
    for(const file of p.files){
      const count=taskStats(metadataCache.getFileCache(file)).todo;
      if(count)todos.push({label:file.name.replace(/\.md$/i,''),hint:`笔记中 ${count} 项待办`,rank:3,date:'',open:()=>this.view.openPath(file.path,false)});
    }
    todos.sort((a,b)=>a.rank-b.rank||a.date.localeCompare(b.date));events.sort((a,b)=>a.date.localeCompare(b.date));
    for(const [kind,label,items,empty] of [['todo','待办',todos,'暂无待办'],['event','近期日程',events,'暂无接下来的日程']]){
      const lane=add(lanes,'section','zh-project-lane');
      const bar=add(lane,'div','zh-lane-head');add(bar,'strong','',label);
      const create=button(bar,'＋',()=>owner.manage(kind==='event'?zAgendaToday():'',p.key,kind),'zh-lane-add');
      create.title=kind==='event'?'新增项目日程':'新增项目任务';create.setAttribute('aria-label',create.title);
      if(!items.length)add(lane,'small','zh-lane-empty',empty);
      let offset=0;
      const append=()=>{
        for(const row of items.slice(offset,offset+3)){
          const b=button(lane,'',row.open,'zh-lane-row');add(b,'span','',row.label);add(b,'small',row.late?'zh-late':'',row.hint);
        }
        offset+=3;
        if(items.length>offset){const more=button(lane,`展开更多（${items.length-offset}）`,()=>{more.remove();append()},'zh-more')}
      };
      append();
    }
    const settings=add(box,'details','zh-project-options');
    add(settings,'summary','',p.homeFile?'管理项目主页':p.home?'主页文件未找到 · 重新设置':'设置项目主页（可选）');
    const home=add(settings,'div','zh-project-home');
    add(home,'small','','把一篇笔记固定为项目入口，用来记录目标、决策和进展。关联后，项目与笔记的「状态」属性联动；若笔记已有有效状态，将优先采用。取消关联不会删除笔记。');
    if(p.home&&!p.homeFile)add(home,'small','','未找到主页 · '+p.home);
    const choose=add(home,'select','zh-project-choose');choose.setAttribute('aria-label','选择已有项目主页');
    add(choose,'option','','选择项目内的笔记').value='';
    for(const file of p.files)if(file.path!==p.home)add(choose,'option','',file.path).value=file.path;
    const link=button(home,'设为主页',()=>this.saveProject(p,p.status,choose.value),'zh-project-link');
    link.disabled=true;choose.onchange=()=>{link.disabled=!choose.value};
    if(!p.homeFile){
      const path=p.key+'/'+zProjectName(p.key)+'.md';
      const create=button(home,'新建项目主页',()=>this.saveProject(p,p.status,path,true),'zh-project-create');
      create.title=path;create.disabled=!!vault.getAbstractFileByPath(path);
      if(create.disabled)add(home,'small','','已有同名文件，请选择关联。');
    }
    if(p.home)button(home,'取消关联',()=>this.saveProject(p,p.status,''),'zh-project-unlink');
    const assets=new Set();
    for(const file of p.files){
      for(const path of Object.keys(metadataCache.resolvedLinks[file.path]||{})){
        const target=vault.getAbstractFileByPath(path);
        if(target instanceof TFile&&kind(target)!=='md')assets.add(path);
      }
    }
    const columns=add(box,'div','zh-project-columns');box.append(settings);
    const notes=p.files.slice().sort((a,b)=>b.stat.mtime-a.stat.mtime).map(f=>f.path);
    for(const [label,paths] of [['项目笔记',notes],['关联附件',[...assets].sort()]]){
      const group=add(columns,'details','zh-project-files');group.open=paths===notes;add(group,'summary','',`${label} · ${paths.length}`);
      if(!paths.length)add(group,'small','',paths===notes?'此文件夹中暂无笔记':'暂无已解析的附件链接');
      const append=()=>{
        for(const path of paths.splice(0,5)){
          const dest=button(group,'',()=>this.view.openPath(path,false),'zh-dest');
          dest.title=path;dest.setAttribute('aria-label',path);
          const split=path.lastIndexOf('/');
          add(dest,'span','',path.slice(split+1));
          if(split>0&&path.slice(0,split)!==p.key)add(dest,'small','',path.slice(0,split));
        }
        if(paths.length){const more=button(group,'显示更多',()=>{more.remove();append()},'zh-more')}
      };
      append();
    }
  }
}
const calendars=new Map([['home','家庭'],['work','工作'],['personal','个人']]);
