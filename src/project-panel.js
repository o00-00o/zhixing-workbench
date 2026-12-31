const zProjectStates=['进行中','已完成','已归档'];
function zProjectHomePath(owner,key){
  const path=owner.options.projectInfo?.[key]?.home;
  if(!key||!owner.options.projects.includes(key)||!zFolderPath(path)||!path.startsWith(key+'/')||zIsLedgerPath(path,owner))return '';
  const file=owner.app.vault.getAbstractFileByPath(path);
  return file instanceof TFile&&file.path===path&&kind(file)==='md'?path:'';
}
function zProjectFileLink(path,label=''){
  if(!path)return '';
  if(/[\[\]#|^{}<>`\x00-\x1f]/.test(path)){
    const target=path.split('/').map(part=>encodeURIComponent(part).replace(/\(/g,'%28').replace(/\)/g,'%29')).join('/');
    return `[${label||path.split('/').pop().replace(/[\[\]`{}<>]/g,'_')}](${target})`;
  }
  return `[[${path.replace(/\.md$/i,'')}${label?'|'+label:''}]]`;
}
function zProjectHomeLink(owner,key){return zProjectFileLink(zProjectHomePath(owner,key),'项目主页')}
function zProjectInternal(owner,path){
  return owner.options.projects.some(key=>path===key+'/知行'||path.startsWith(key+'/知行/'));
}
// A nested note belongs to every project ancestor, unless any ancestor owns its internal folder.
function zProjectAncestors(groups,path){
  const matches=[];
  for(let i=path.indexOf('/');i>=0;i=path.indexOf('/',i+1)){
    const project=groups.get(path.slice(0,i));
    if(!project)continue;
    if(path.startsWith('/知行/',i)||path.slice(i)==='/知行')return [];
    matches.push(project);
  }
  return matches;
}
function zProjectGroups(owner){
  const groups=new Map(),{vault,metadataCache}=owner.app;
  for(const key of owner.options.projects)groups.set(key,{key,files:[],done:0,todo:0,events:0});
  for(const p of groups.values()){
    const info=owner.options.projectInfo?.[p.key];
    p.home=typeof info?.home==='string'?info.home:'';
    const file=p.home&&zProjectHomePath(owner,p.key)&&vault.getAbstractFileByPath(p.home);
    p.homeFile=file instanceof TFile&&kind(file)==='md'&&!zIsLedgerPath(file.path,owner)?file:null;
    const status=p.homeFile&&metadataCache.getFileCache(file)?.frontmatter?.状态;
    p.status=zProjectStates.includes(status)?status:zProjectStates.includes(info?.status)?info.status:zProjectStates[0];
    p.plans=0;p.planDone=0;p.taskRows=[];
  }
  const seen=new Set();
  for(const item of owner.plan.items()){
    const p=groups.get(item.project);
    if(!p||item.state==='deleted')continue;
    if(item.kind==='event'&&!item.done)p.events++;
    if(item.kind!=='todo'||item.state==='conflict')continue;
    const key=JSON.stringify([p.key,item.uid||item.id]);
    if(seen.has(key))continue;
    seen.add(key);p[item.done?'planDone':'plans']++;p.taskRows.push({item,done:!!item.done});
  }
  return groups;
}
class Projects {
  constructor(view,root){
    this.view=view;this.selected='';this.limit=24;
    this.panel=add(root,'section','zh-projects');this.panel.hidden=true;
    this.overview=add(this.panel,'div','zh-portfolio');
    this.filters=add(this.overview,'nav','zh-project-filters');this.filters.setAttribute('aria-label','项目状态');
    this.filter=this.defaultFilter=view.owner.options.projectFilter||zProjectStates[0];
    const results=add(this.overview,'section','zh-project-results');
    this.info=add(results,'p','zh-foot');this.info.setAttribute('role','status');
    this.grid=add(results,'div','zh-project-grid');this.detail=add(this.panel,'section','zh-project-detail');
  }
  close(){this.boardEditor?.close();this.stopMotion?.();this.stopPager?.();this.cancelBoardDrag?.();this.cancelDrag();this.panel.hidden=true;this.groups=null;this.grid.replaceChildren();this.detail.replaceChildren()}
  toggleProject(p,card){
    this.stopMotion?.();
    const root=this.view.root,win=root.ownerDocument.defaultView,opening=!!card;
    const animate=!!root.animate&&!win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bounds=root.getBoundingClientRect(),start=(card||this.detail.querySelector('.zh-project-back')).getBoundingClientRect();
    const outgoing=[];
    if(opening){
      this.listScroll=root.scrollTop;
      if(animate)for(const entry of this.grid.querySelectorAll('.zh-project-entry')){
        const r=entry.getBoundingClientRect();
        if(entry.contains(card)||r.bottom<bounds.top||r.top>bounds.bottom)continue;
        const copy=entry.cloneNode(true);copy.inert=true;copy.setAttribute('aria-hidden','true');
        Object.assign(copy.style,{position:'absolute',left:r.left-bounds.left+'px',top:r.top-bounds.top+'px',width:r.width+'px',height:r.height+'px'});
        outgoing.push(copy);
      }
      this.projectPage=this.tabOrder()[0];this.projectDir=p.key;
    }
    this.selected=opening?p.key:'';this.finding=false;this.draw();
    const previous=opening?null:[...this.grid.querySelectorAll('.zh-project')].find(c=>c.title===p.key);
    const focus=opening?this.detail.querySelector('.zh-project-back'):previous||this.filters.querySelector('[aria-pressed=true]');
    if(opening){
      const r=focus.getBoundingClientRect();
      if(Platform.isMobile){if(this.listScroll>0)root.scrollTop=0}
      else if(r.top<bounds.top+60||r.top>bounds.top+root.clientHeight*.45)this.panel.scrollIntoView({block:'start',behavior:'instant'});
    }else root.scrollTop=this.listScroll||0;
    focus.focus({preventScroll:true});
    if(!animate)return;
    const layer=add(root,'div','zh-projects zp-motion');layer.inert=true;layer.style.top=root.scrollTop+'px';layer.append(...outgoing);
    const timing={duration:240,easing:'cubic-bezier(.2,.72,.24,1)'};
    const end=focus.getBoundingClientRect(),offset=v=>Math.max(-90,Math.min(90,v));
    const motions=[focus.animate([{transform:`translate(${offset(start.left-end.left)}px,${offset(start.top-end.top)}px)`,opacity:.45},{transform:'none',opacity:1}],timing),
      (opening?this.detail:this.overview).animate([{opacity:.15,transform:`translateY(${opening?12:22}px)`},{opacity:1,transform:'none'}],timing),
      layer.animate([{opacity:.8,transform:'none'},{opacity:0,transform:'translateY(34px)'}],{duration:155,fill:'forwards'})];
    const stop=this.stopMotion=()=>{for(const motion of motions)motion.cancel();layer.remove();this.stopMotion=null};
    motions[0].onfinish=()=>{if(this.stopMotion===stop)stop()};
  }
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
      const projects=zProjectAncestors(this.groups,file.path);
      if(!projects.length)continue;
      const cache=metadataCache.getFileCache(file);
      if(!cache)missing++;
      const tasks=(cache?.listItems||[]).filter(e=>[' ','x','X'].includes(e.task)).map(e=>({file,line:e.position?.start?.line,done:e.task!==' '}));
      for(const p of projects){
        p.files.push(file);
        for(const row of tasks){p[row.done?'done':'todo']++;p.taskRows.push(row)}
      }
    }
    this.missing=missing;
    if(!this.groups.has(this.selected))this.selected='';
    this.draw();
  }
  draw(){
    this.stopMotion?.();
    this.stopPager?.();
    this.cancelBoardDrag?.();
    this.cancelDrag();
    const field=this.detail.querySelector('.zp-query');
    const cursor=field&&field===field.ownerDocument.activeElement?[field.selectionStart,field.selectionEnd]:null;
    this.grid.replaceChildren();this.detail.replaceChildren();
    const all=[...this.groups.values()];
    this.overview.hidden=!!this.selected;this.overview.classList.toggle('is-empty',!all.length);
    this.grid.dataset.layout=this.layout||'grid';
    this.view.syncProjectTools?.();
    this.filters.replaceChildren();this.filters.hidden=!!this.selected||!all.length;
    for(const state of zProjectStates){
      const n=all.filter(p=>p.status===state).length;
      const b=button(this.filters,'',()=>{this.filter=state;this.limit=24;this.draw();this.filters.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})});
      add(b,'span','',state+' ');add(b,'small','',String(n));
      b.setAttribute('aria-pressed',String(state===this.filter));
    }
    const items=all.filter(p=>p.status===this.filter);
    this.visible=items.slice(0,this.limit).map(p=>p.key);
    this.info.hidden=!!this.selected||!this.groups.size;
    this.info.textContent=`${items.length} 个项目 · 待完成 ${items.reduce((n,p)=>n+p.todo+p.plans,0)}`+(this.missing?' · '+this.missing+' 篇索引未就绪':'');
    this.grid.hidden=!!this.selected;this.detail.hidden=!this.selected;
    if(this.selected){
      this.showDetail(this.groups.get(this.selected));
      if(cursor&&this.finding){const input=this.detail.querySelector('.zp-query');input.focus({preventScroll:true});input.setSelectionRange(...cursor)}
      return;
    }
    if(!items.length){
      const empty=add(this.grid,'div','zh-empty');
      add(empty,'span','',this.groups.size?'暂无'+this.filter+'的项目。':'还没有项目');
      if(!this.groups.size){
        button(empty,'选择文件夹',()=>new ZFolders(this.view.owner).open(),'zh-project-empty-action');
        add(empty,'small','','包含子文件夹，不会移动笔记。');
      }
    }
    const today=zAgendaToday();
    for(const [index,key] of this.visible.entries()){
      const p=this.groups.get(key),entry=add(this.grid,'div','zh-project-entry');
      entry.dataset.index=String(index);
      const card=button(entry,'',()=>this.toggleProject(p,card),'zh-project');
      zProjectCard(card,p);
      let late=0,urgent=0;
      for(const {item,done} of p.taskRows)if(item&&!done){
        if(item.due&&item.due<today)late++;
        if(item.urgent)urgent++;
      }
      if(late||urgent)add(card.querySelector('.zh-project-body'),'small','zh-project-alert',[late&&`${late} 项逾期`,urgent&&`${urgent} 项紧急`].filter(Boolean).join(' · '));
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
          const text=zTemplateText(owner,'project',{title:zProjectName(p.key),project:p.key,status});
          await vault.create(home,text);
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
    for(const {view} of zWorkbenchLeaves(owner)){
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
      drag.ghost.style.transform=`translate3d(${ghostX}px,${ghostY}px,0)`;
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
    const box=this.detail,head=add(box,'div','zp-head');
    const icon=(cls,label,path,run)=>{
      const b=button(head,'',run,cls);b.title=label;b.setAttribute('aria-label',label);zActionIcon(b,path);return b;
    };
    const crumb=button(head,'',()=>this.toggleProject(p),'zh-project-back zp-breadcrumb');
    crumb.title=p.key+' · 点击收起';crumb.setAttribute('aria-label','收起《'+zProjectName(p.key)+'》，返回项目列表');
    add(crumb,'span','','项目');add(crumb,'span','','/').setAttribute('aria-hidden','true');
    add(crumb,'strong','',zProjectName(p.key));
    const search=icon('zp-find',this.finding?'关闭搜索':'搜索项目文件',this.finding?'M6 6l12 12M18 6L6 18':'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',()=>{
      this.finding=!this.finding;this.fileQuery='';this.draw();
      box.querySelector(this.finding?'.zp-query':'.zp-find').focus({preventScroll:true});
    });
    search.setAttribute('aria-expanded',String(!!this.finding));
    zFileTools(this,box,p,head);
    if(this.finding){
      const field=add(box,'input','zp-query');field.type='search';field.placeholder='搜索文件名、正文、路径或 #标签';field.setAttribute('aria-label',field.placeholder);field.value=this.fileQuery||'';
      const results=add(box,'section','zh-project-page');
      field.oninput=()=>{this.fileQuery=field.value;results.replaceChildren();zProjectFiles(this,results,p,'search',field.value)};
      field.onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();search.click()}};
      field.oninput();return;
    }
    const tabs=add(box,'nav','zh-project-tabs zp-tabs');tabs.setAttribute('aria-label','项目页签，拖动或按 Alt 加左右方向键排序');
    const active=this.projectPage||'notes';
    for(const key of this.tabOrder()){
      const tab=button(tabs,zProjectTabs[key],()=>{
        if(active===key)return;
        this.projectPage=key;this.draw();box.querySelector('.zp-tabs [aria-pressed=true]').focus({preventScroll:true});
      });
      tab.dataset.page=key;tab.setAttribute('aria-pressed',String(active===key));tab.title='拖动排序 · Alt + ← / →';
      this.tabDrag(tabs,tab);
    }
    const content=add(box,'div','zh-project-content');
    const page=add(content,'section','zh-project-page');page.setAttribute('aria-label',zProjectTabs[active]);
    if(active==='kanban')zProjectBoard(this,page,p);
    else if(active==='report')zProjectReport(this,page,p);
    else zProjectFiles(this,page,p,active);
  }
  tabOrder(){
    const keys=Object.keys(zProjectTabs);
    try{
      const saved=this.view.app.loadLocalStorage(zProjectTabKey);
      if(Array.isArray(saved)&&keys.length===saved.length&&keys.every(k=>saved.includes(k)))return saved;
    }catch{/* Use the original order when storage is unavailable. */}
    return keys;
  }
  tabDrag(tabs,tab){
    const buttons=()=>[...tabs.children];let drag,block=false;
    const commit=to=>{
      const order=buttons().map(b=>b.dataset.page),from=order.indexOf(tab.dataset.page);
      if(from===to||!order[to])return;
      order.splice(to,0,...order.splice(from,1));
      try{this.view.app.saveLocalStorage(zProjectTabKey,order)}catch{new Notice('未能保存项目页签顺序');return}
      for(const {view} of zWorkbenchLeaves(this.view.owner)){
        const bar=view?.projects?.detail.querySelector('.zp-tabs');if(!bar)continue;
        const nodes=[...bar.children];for(const key of order)bar.append(nodes.find(n=>n.dataset.page===key));
      }
      tab.focus({preventScroll:true});
    };
    tab.onkeydown=e=>{
      if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();commit(buttons().indexOf(tab)+(e.key==='ArrowLeft'?-1:1));
      }
    };
    tab.addEventListener('click',e=>{if(block&&e.detail){e.preventDefault();e.stopImmediatePropagation();block=false}},true);
    tab.onpointerdown=e=>{
      if(e.button!==0||e.isPrimary===false)return;
      block=false;drag={id:e.pointerId,x:e.clientX,preview:zSortSlots(buttons(),buttons().indexOf(tab))};
      if(e.isTrusted)try{tab.setPointerCapture?.(e.pointerId)}catch{drag=null}
    };
    tab.onpointermove=e=>{
      if(!drag||drag.id!==e.pointerId||(!block&&Math.abs(e.clientX-drag.x)<7))return;
      block=true;const r=tabs.getBoundingClientRect();
      drag.to=Math.max(0,Math.min(tabs.children.length-1,Math.floor((e.clientX-r.left)*tabs.children.length/r.width)));
      drag.preview(drag.to);tab.style.transform=`translate3d(${e.clientX-drag.x}px,0,0)`;tab.classList.add('zp-drag');
    };
    tab.onpointerup=tab.onpointercancel=tab.onlostpointercapture=e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const to=drag.to;drag.preview(null);tab.style.transform='';drag=null;tab.classList.remove('zp-drag');
      if(e.type==='pointerup'&&block)commit(to);
    };
  }
}
const zProjectTabs={notes:'笔记',kanban:'看板',assets:'附件',report:'报告'},zProjectTabKey='zhixing:project-tabs:v1';
const calendars=new Map([['home','家庭'],['work','工作'],['personal','个人']]);
