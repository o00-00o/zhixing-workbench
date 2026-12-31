function zBoardHeadingColors(names){
  const palette=[['#235ab3','#94bfff'],['#a33f14','#ffb18e'],['#6f3db6','#c8a9ff'],['#00695e','#76ddc9'],
    ['#a32259','#ff9bc5'],['#47651b','#b6db81'],['#913494','#e9a1f2'],['#006684','#7bd6fc'],
    ['#905505','#ffd188'],['#4749b8','#acb4ff'],['#21673c','#89dea4'],['#b22f39','#ffa3a7']];
  const colors=new Map(),used=new Set();
  // Resolve collisions in name order, independent of the visible column order.
  for(const name of names.slice().sort()){
    let hash=0;
    for(const ch of name)hash=(Math.imul(hash,31)+ch.codePointAt(0))>>>0;
    let index=hash%palette.length;
    if(used.size===palette.length)used.clear();
    while(used.has(index))index=(index+1)%palette.length;
    used.add(index);colors.set(name,palette[index]);
  }
  return colors;
}

function zProjectBoard(panel,page,p){
  const owner=panel.view.owner,plan=owner.plan,base=plan.boardLayout(p.key),revision=plan.store.revision;
  const tabs=base.tabs??plan.boardTabs(p.key);
  const modes=panel.boardModes??=new Map(),drafts=panel.boardDrafts??=new Map(),offsets=panel.boardLaneOffsets??=new Map();
  const preferred=modes.get(p.key)??(base.custom?'board':'status');
  const tab=tabs.find(t=>t.id===preferred)||tabs[0],active=tab?.id;
  const select=id=>{modes.set(p.key,id);panel.draw();panel.detail.querySelector('.zh-board-tools [aria-pressed=true]')?.focus({preventScroll:true})};
  zBoardTabs(panel,page,tabs,active,select,(action,id,value)=>{
    zAssert(page.isConnected&&panel.selected===p.key&&!panel.panel.hidden,'项目已切换，请重新打开看板');
    if(action==='remove')for(const [k,text] of drafts){
      const [project,viewId]=JSON.parse(k);
      zAssert(project!==p.key||viewId!==id||!text.trim(),'此看板有未提交的卡片，请先保存或取消草稿。');
    }
    const created=plan.editTab(p.key,revision,action,id,value);
    let next=active;
    if(action==='add')next=created;
    if(action==='restore'||action==='move')next=id;
    if(action==='remove'&&id===active){const i=tabs.indexOf(tab);next=(tabs[i+1]||tabs[i-1])?.id}
    if(next)modes.set(p.key,next);else modes.delete(p.key);
    panel.load();
  },base);
  if(!tab)return;
  const byTag=active!=='status',layout=byTag?tab:base;
  const status=item=>item.done?'已完成':item.status==='进行中'?'进行中':'待处理';
  const lanes=new Map((byTag?layout.labels:layout.order).map(label=>[label,[]]));
  if(byTag){for(const card of tab.cards)lanes.get(card.label)?.push(card)}
  else for(const {item} of p.taskRows)if(item)lanes.get(status(item))?.push(item);
  if(byTag&&layout.noGroup&&!lanes.get('')?.length)lanes.delete('');
  const labels=[...lanes.keys()];
  for(const list of lanes.values())list.sort((a,b)=>(a.order||0)-(b.order||0));
  const display=k=>byTag?k||layout.defaultTitle:layout.aliases[k]||k;
  if(byTag&&!base.tabs&&tab.cards.length){
    const note=add(page,'div','zh-independent-note');
    add(note,'span','','旧分组预览 · 保存后卡片不再跟随待办变化。');
    button(note,'保存为独立卡片',()=>{try{plan.initBoardTabs(p.key,revision);panel.load()}catch(e){new Notice(e.message)}});
  }
  const board=add(page,'div','zh-kanban');board.setAttribute('role','region');board.setAttribute('aria-label',tab.title);board.tabIndex=0;
  const positionKey=JSON.stringify([p.key,active,'']),positions=panel.boardPositions??=new Map();
  board.classList.add('is-bounded');
  function apply(action,label,value,side=''){
    const source=JSON.stringify([p.key,active,label]);
    if(action==='remove'&&drafts.get(source)?.trim())throw Error('请先保存或取消这列未提交的卡片草稿');
    if(action==='move')value=(byTag?layout.labels:layout.order).indexOf(labels[value]);
    const n=byTag?plan.editTabColumn(p.key,revision,active,action,label,value,side):plan.editBoard(p.key,revision,false,action,label,value,side);
    if(action==='rename'&&byTag&&label&&drafts.has(source)){
      drafts.set(JSON.stringify([p.key,active,value]),drafts.get(source));drafts.delete(source);
    }
    if(action==='remove'){drafts.delete(source);new Notice(n?`已移动 ${n} 张卡片，待办保留`:'已删除空列')}
    modes.set(p.key,active);
    positions.set(positionKey,action==='move'||action==='rename'&&(!byTag||!label)?label:value);
    panel.load();
  }
  function editor(action,label=''){
    const doc=page.ownerDocument,box=add(doc.body,'dialog','zh-k-editor zh-theme-'+zThemeKey(owner.options.theme));
    const form=add(box,'form'),name=add(form,'h3'),hint=add(form,'p'),field=add(form,'input'),target=add(form,'select');
    const options=add(form,'div','zh-k-options'),error=add(form,'small'),foot=add(form,'footer');error.setAttribute('role','alert');
    field.setAttribute('aria-label','列名称');target.setAttribute('aria-label','卡片移至');
    button(foot,'取消',()=>box.close());const submit=add(foot,'button','mod-cta');submit.type='submit';
    const count=lanes.get(label).length;
    function draw(next){
      action=next;const menu=action==='menu',del=action==='remove',adding=action==='before'||action==='after';
      options.hidden=!menu;field.hidden=del||menu;target.hidden=!del||!count;submit.hidden=menu;
      name.textContent=menu?display(label):del?'删除列「'+display(label)+'」？':adding?(action==='before'?'在前面添加列':'在后面添加列'):'修改列名称';
      box.setAttribute('aria-label',name.textContent);error.textContent='';field.maxLength=40;
      hint.textContent=del?(count?`请为 ${count} 张卡片选择去向。不会删除待办或改变完成状态。`:'此列没有卡片。'):menu?(labels.length===1?'每个看板至少保留一列。':''):adding?'相邻列：'+display(label):byTag?'只修改此列名称，不改变待办状态。':'只修改显示名称，实际状态仍为「'+label+'」。';
      hint.hidden=!hint.textContent;field.placeholder='输入列名称';field.value=adding?'':display(label);
      submit.textContent=del?(count?'移动并删除列':'删除空列'):adding?'添加':'保存';submit.classList.toggle('zh-k-danger',del);
      if(!field.hidden&&box.open){field.focus();field.select()}else if(del&&count)target.focus();
    }
    if(action==='menu'){
      for(const [id,text] of [['before','在前面添加列'],['after','在后面添加列'],['remove','删除列']]){
        const b=button(options,text,()=>draw(id));b.dataset.action=id;if(id==='remove')b.disabled=labels.length<2;
      }
      for(const k of labels)if(k!==label)add(target,'option','',display(k)).value=k;
    }
    form.onsubmit=e=>{
      e.preventDefault();if(!box.open||action==='menu')return;
      if(panel.panel.hidden||panel.selected!==p.key||!page.isConnected){box.close();return}
      try{
        if(action==='before'||action==='after')apply('add',label,field.value.trim(),':'+action);
        else apply(action,label,action==='remove'?target.value:field.value.trim());
        box.close();
      }catch(e){error.textContent=e.message||'操作未完成，请重新打开看板'}
    };
    draw(action);panel.boardEditor=box;box.onclose=()=>{if(panel.boardEditor===box)panel.boardEditor=null;box.remove()};box.showModal();if(!field.hidden)field.select();
  }
  function editCard(item){
    const doc=page.ownerDocument,box=add(doc.body,'dialog','zh-k-editor zh-independent-editor zh-theme-'+zThemeKey(owner.options.theme));
    const form=add(box,'form'),heading=add(form,'h3','','编辑独立卡片'),field=add(form,'input'),hint=add(form,'p','','只修改当前看板，不影响项目待办。');
    box.setAttribute('aria-label','编辑独立卡片');field.setAttribute('aria-label','卡片标题');field.maxLength=500;field.value=item.title;field.required=true;
    const error=add(form,'small'),foot=add(form,'footer');error.setAttribute('role','alert');
    let removing=false;
    const del=button(foot,'删除',()=>{
      removing=true;heading.textContent='删除这张独立卡片？';hint.textContent=item.title;field.hidden=true;field.disabled=true;del.hidden=true;
      submit.textContent='确认删除';submit.className='zh-k-danger';cancel.focus();
    },'zh-k-delete');
    const cancel=button(foot,'取消',()=>box.close()),submit=add(foot,'button','mod-cta','保存');submit.type='submit';
    form.onsubmit=e=>{e.preventDefault();if(!box.open||panel.selected!==p.key||!page.isConnected)return box.close();
      try{plan.editTabCard(p.key,revision,active,item.id,removing?null:field.value.trim());box.close();panel.load()}catch(e){error.textContent=e.message}
    };
    panel.boardEditor=box;box.onclose=()=>{if(panel.boardEditor===box)panel.boardEditor=null;box.remove()};box.showModal();field.select();
  }
  board.classList.add('zh-todos');
  const move=(item,target,index=Infinity)=>{
    if(!lanes.has(target)||item.readonly)return;
    const rows=lanes.get(target).slice(),at=rows.indexOf(item);
    if(at>=0)rows.splice(at,1);
    const pos=Math.min(index,rows.length);
    if(at===pos)return;
    rows.splice(pos,0,item);
    try{
      const next=byTag?status(item):target;
      positions.set(positionKey,target);
      if(byTag)plan.moveTabCard(p.key,revision,active,item,target,rows);
      else owner.plan.moveBoardCard({...item,status:next,done:next==='已完成',board:item.board||''},rows);
      panel.load();
      const card=[...panel.detail.querySelectorAll('.zh-k-card')].find(c=>c.dataset.id===item.id);
      card?.querySelector('.zh-task')?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest',inline:'nearest'});
    }catch(e){new Notice('未能移动卡片：'+(e.message||'请重试'));panel.load()}
  };
  const headingColors=byTag?zBoardHeadingColors(labels.map(display)):null;
  for(const [columnIndex,label] of labels.entries()){
    const list=lanes.get(label),col=add(board,'section','zh-k-column');col.dataset.key=label;col.tabIndex=-1;
    col.setAttribute('aria-label',display(label));
    const heading=add(col,'div','zh-k-heading'),title=add(heading,'strong','',display(label));add(heading,'small','',String(list.length));
    if(headingColors){
      const [light,dark]=headingColors.get(display(label));
      heading.classList.add('is-custom');
      heading.style.setProperty('--lane-light',light);heading.style.setProperty('--lane-dark',dark);
    }
    title.tabIndex=0;title.title='点击改名 · 长按拖动排序';title.setAttribute('role','button');
    title.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
    let suppressClick=false;
    title.onclick=()=>{if(!suppressClick)editor('rename',label)};
    if(byTag){const edit=button(heading,'⋮',()=>editor('menu',label),'zh-k-edit');edit.setAttribute('aria-label','列操作：'+display(label))}
    const commitColumn=to=>{
      if(to<0||to>=labels.length||to===columnIndex)return;
      try{apply('move',label,to)}catch(error){new Notice(error.message||'排序未保存')}
    };
    title.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();editor('rename',label);return}if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();commitColumn(columnIndex+(e.key==='ArrowRight'?1:-1))}};
    title.oncontextmenu=e=>e.preventDefault();
    title.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      panel.cancelBoardDrag?.();const doc=board.ownerDocument,win=doc.defaultView,id=e.pointerId;
      const nodes=[...board.children],from=nodes.indexOf(col),width=step(),start=board.scrollLeft;
      if(!width)return;
      if(e.isTrusted)title.setPointerCapture(id);
      let to=from,x=e.clientX,active=false,frame=0;
      const preview=zSortSlots(nodes,from);
      const track=()=>{
        if(!board.isConnected)return stop();
        const box=board.getBoundingClientRect();
        const dir=x<box.left+30?-1:x>box.right-30?1:0;
        if(dir)board.scrollLeft+=dir*7;
        const delta=x-e.clientX+board.scrollLeft-start;
        col.style.transform=`translate3d(${delta}px,0,0)`;
        const next=Math.max(0,Math.min(nodes.length-1,from+Math.round(delta/width)));
        if(next!==to){to=next;preview(to)}
        if(dir)frame=win.requestAnimationFrame(track);
      };
      const activate=()=>{suppressClick=true;active=true;board.classList.add('zh-k-sorting');col.classList.add('zh-k-lift')};
      const timer=win.setTimeout(activate,370);
      const escape=ev=>{if(ev.key==='Escape')stop()};
      const stop=()=>{
        if(active)win.setTimeout(()=>{suppressClick=false},250);
        win.clearTimeout(timer);win.cancelAnimationFrame(frame);preview(null);col.style.transform='';
        col.classList.remove('zh-k-lift');board.classList.remove('zh-k-sorting');
        title.onpointermove=title.onpointerup=title.onpointercancel=title.onlostpointercapture=null;
        if(title.hasPointerCapture?.(id))title.releasePointerCapture(id);
        doc.removeEventListener('keydown',escape);win.removeEventListener('blur',stop);panel.cancelBoardDrag=null;
      };
      panel.cancelBoardDrag=stop;win.addEventListener('blur',stop);doc.addEventListener('keydown',escape);
      title.onpointermove=ev=>{
        if(ev.pointerId!==id)return;x=ev.clientX;
        if(!active){if(Math.hypot(x-e.clientX,ev.clientY-e.clientY)<7)return;if(e.pointerType!=='mouse')return stop();win.clearTimeout(timer);activate()}
        win.cancelAnimationFrame(frame);track();
      };
      title.onpointerup=ev=>{if(ev.pointerId!==id)return;stop();if(active)commitColumn(to)};
      title.onpointercancel=title.onlostpointercapture=stop;
    };
    const lane=add(col,'div','zh-k-lane');
    lane.setAttribute('aria-label',display(label)+'的卡片');lane.setAttribute('role','group');
    if(!list.length)add(lane,'small','zh-lane-empty',byTag?'暂无独立卡片':'暂无待办');
    for(const [at,item] of list.entries()){
      const card=byTag?add(lane,'div','zh-independent-card'):panel.view.board.drawTask(item,lane,true);card.classList.add('zh-k-card');card.dataset.id=item.id;
      if(byTag)button(card,item.title,()=>editCard(item),'zh-task');
      if(item.readonly)continue;
      const open=card.querySelector('.zh-task');open.title=byTag?'点击编辑独立卡片，长按拖动':'点击展开操作，长按拖动到其他列';
      open.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight');
      open.onkeydown=e=>{
        if(!e.altKey||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();const step=['ArrowUp','ArrowLeft'].includes(e.key)?-1:1;
        if(['ArrowUp','ArrowDown'].includes(e.key)){if(list[at+step])move(item,label,at+step)}
        else move(item,labels[columnIndex+step]);
      };
      const begin=e=>{
        if(e.button!==0||e.isPrimary===false)return;
        panel.cancelBoardDrag?.();const doc=board.ownerDocument,win=doc.defaultView,id=e.pointerId;
        const handle=e.currentTarget,hold=e.pointerType!=='mouse';
        let timer,ghost,releaseClick,preview,ready=!hold,edgeTimer,edge=0,lockedColumn=null;
        let target=null,frame=0,x=e.clientX,y=e.clientY,dragging=false,marker,index,cards;
        let outer=board.parentElement;
        while(outer&&(!/auto|scroll/.test(win.getComputedStyle(outer).overflowY)||outer.scrollHeight<=outer.clientHeight))outer=outer.parentElement;
        const track=()=>{
          if(!board.isConnected){cancel();return}
          const bounds=board.getBoundingClientRect();
          ghost?.follow(x,y);
          const inside=y>=bounds.top&&y<=bounds.bottom&&x>=bounds.left-10&&x<=bounds.right+10;
          const side=!inside?0:x<bounds.left+24?-1:x>bounds.right-24?1:0;
          const lock=lockedColumn?.getBoundingClientRect();
          if(side!==edge&&(!lock||!inside||side===-edge||x>lock.left+10&&x<lock.right-10)){
            win.clearTimeout(edgeTimer);edge=side;lockedColumn=null;
            if(side&&current+side>=0&&current+side<=max){
              const destination=current+side;
              edgeTimer=win.setTimeout(()=>{
                if(!board.isConnected||!dragging)return;
                lockedColumn=board.children[destination];
                board.scrollTo({left:step()*destination,behavior:'instant'});sync();
                win.cancelAnimationFrame(frame);track();
              },380);
            }
          }
          const hit=inside&&(lockedColumn||doc.elementFromPoint(x,y)?.closest('.zh-k-column'));
          const next=hit&&board.contains(hit)?hit:null;
          if(next!==target){
            target?.classList.remove('is-target');target=next;target?.classList.add('is-target');
            cards=target?[...target.querySelectorAll('.zh-k-card')].filter(node=>node!==card):null;
          }
          marker?.classList.remove('zh-k-before');
          if(target){
            index=preview(cards,y);
            if(index<0)index=cards.length;
            marker=cards[index]||target.querySelector('.zh-k-new');marker?.classList.add('zh-k-before');
          }else preview();
          const scroller=board.classList.contains('is-bounded')?target?.querySelector('.zh-k-lane'):outer;
          const area=scroller?.getBoundingClientRect(),dy=area?(y<area.top+32?-8:y>area.bottom-32?8:0):0;
          if(dy){const old=scroller.scrollTop;scroller.scrollTop+=dy;if(old!==scroller.scrollTop)frame=win.requestAnimationFrame(track)}
        };
        const cancel=()=>{
          marker?.classList.remove('zh-k-before');
          win.cancelAnimationFrame(frame);target?.classList.remove('is-target');card.classList.remove('is-moving');
          win.clearTimeout(edgeTimer);win.clearTimeout(timer);preview?.();ghost?.remove();releaseClick?.();
          handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
          handle.removeEventListener('touchmove',touch);win.removeEventListener('blur',cancel);
          if(handle.hasPointerCapture?.(id))handle.releasePointerCapture(id);
          doc.removeEventListener('keydown',escape);panel.cancelBoardDrag=null;
        };
        const escape=ev=>{if(ev.key==='Escape')cancel()};
        const touch=ev=>{if(ready&&ev.cancelable)ev.preventDefault()};
        try{handle.setPointerCapture(id)}catch{if(e.isTrusted)return}
        handle.addEventListener('touchmove',touch,{passive:false});win.addEventListener('blur',cancel);
        panel.cancelBoardDrag=cancel;doc.addEventListener('keydown',escape);
        const activate=()=>{
          ready=true;zDismissActions(doc,null);card.classList.add('is-moving');
          ghost=zFollowCard(card,item.title,e);preview=zSortGap(card);ghost.follow(x,y);
          const block=ev=>{if(ev.detail){ev.preventDefault();ev.stopImmediatePropagation()}};
          handle.addEventListener('click',block,true);
          const release=()=>{handle.removeEventListener('click',block,true)};
          releaseClick=()=>win.setTimeout(release,350);
        };
        if(hold)timer=win.setTimeout(activate,420);
        handle.onpointermove=ev=>{
          if(ev.pointerId!==id)return;
          x=ev.clientX;y=ev.clientY;const distance=Math.hypot(x-e.clientX,y-e.clientY);
          if(!ready){if(distance>8)cancel();return}
          if(!dragging&&distance<5)return;
          if(!ghost)activate();dragging=true;win.cancelAnimationFrame(frame);track();
        };
        handle.onpointerup=ev=>{if(ev.pointerId!==id)return;
          if(dragging){x=ev.clientX;y=ev.clientY;win.cancelAnimationFrame(frame);track()}
          const dest=target?.dataset.key;cancel();if(dragging&&dest!==undefined)move(item,dest,index);
        };
        handle.onpointercancel=handle.onlostpointercapture=cancel;
      };
      open.onpointerdown=begin;
      open.oncontextmenu=e=>e.preventDefault();
    }
    const footer=add(col,'div','zh-k-new');
    const draftKey=JSON.stringify([p.key,active,label]);
    const start=button(footer,'',()=>edit(true),'zh-k-add');zActionIcon(start,'M5 12h14M12 5v14');start.title='新建卡片';
    start.setAttribute('aria-label',`在${display(label)}新建卡片`);
    function edit(focus){
      start.hidden=true;
      const form=add(footer,'form','zh-k-form'),input=add(form,'input');
      input.placeholder=byTag?'独立卡片标题':'输入卡片标题';if(byTag)input.maxLength=500;input.setAttribute('aria-label',input.placeholder);input.required=true;
      input.value=drafts.get(draftKey)||'';input.oninput=()=>drafts.set(draftKey,input.value);
      const submit=add(form,'button','','添加');submit.type='submit';
      const stop=()=>{drafts.delete(draftKey);form.remove();start.hidden=false;start.focus()};
      button(form,'取消',stop);input.onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();stop()}};
      form.onsubmit=e=>{
        e.preventDefault();const title=input.value.trim();if(!title||submit.disabled||!form.isConnected)return;
        submit.disabled=true;drafts.delete(draftKey);
        try{
          const status=byTag?'待处理':label;
          positions.set(positionKey,label);
          for(const l of board.querySelectorAll('.zh-k-lane'))offsets.set(JSON.stringify([p.key,active,l.parentElement.dataset.key]),l.scrollTop);
          const row=byTag?plan.addTabCard(p.key,revision,active,label,title):owner.plan.save({kind:'todo',title,project:p.key,board:'',status,done:status==='已完成',order:(list.at(-1)?.order??-1)+1});
          panel.load();
          const card=[...panel.detail.querySelectorAll('.zh-k-card')].find(el=>el.dataset.id===row.id);
          if(card){
            const region=card.closest('.zh-k-lane');
            region.scrollTop=region.scrollHeight;offsets.set(draftKey,region.scrollTop);
            card.querySelector('button')?.focus({preventScroll:true});
          }
        }catch(error){drafts.set(draftKey,input.value);submit.disabled=false;new Notice(error.message)}
      };
      if(focus){input.focus({preventScroll:true});input.ownerDocument.defaultView.requestAnimationFrame(()=>{if(form.isConnected&&form.getBoundingClientRect().bottom>innerHeight)form.scrollIntoView({block:'nearest',inline:'nearest'})})}
    }
    lane.onscroll=()=>{if(lane.isConnected&&lane.clientHeight)offsets.set(draftKey,lane.scrollTop)};
    if(drafts.has(draftKey))edit(false);
  }
  const nav=add(page,'nav','zh-k-pager');nav.setAttribute('aria-label','切换看板');
  const win=board.ownerDocument.defaultView;
  const step=()=>board.children.length>1?board.children[1].offsetLeft-board.children[0].offsetLeft:0;
  let current=0,max=0;
  const go=i=>{
    const target=Math.max(0,Math.min(max,i));
    board.scrollTo({left:target*step(),behavior:win.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  const dots=add(nav,'div','zh-k-dots');
  if(!Platform.isMobile){
    board.setAttribute('aria-description','在空白处拖动、触控板横滑或按住 Shift 滚动以切换看板');
    board.onwheel=e=>{
      if(!max||!e.shiftKey||e.ctrlKey||e.deltaX||!e.deltaY||panel.cancelBoardDrag)return;
      const dest=Math.max(0,Math.min(max,current+Math.sign(e.deltaY)));
      if(dest!==current){e.preventDefault();go(dest)}
    };
    board.onpointerdown=e=>{
      if(!max||e.pointerType!=='mouse'||e.button!==0||panel.cancelBoardDrag||e.target.closest('button,strong,input,form,.zh-k-card,a,select'))return;
      const id=e.pointerId,from=board.scrollLeft,base=current;
      let moved=false;
      const end=ev=>{
        if(ev.pointerId!==id)return;
        board.onpointermove=board.onpointerup=board.onpointercancel=board.onlostpointercapture=null;
        if(board.hasPointerCapture(id))board.releasePointerCapture(id);
        panel.cancelBoardDrag=null;board.classList.remove('is-panning');
        if(!moved)return;
        const dx=e.clientX-ev.clientX;
        const distance=Math.abs(dx)<32?0:Math.sign(dx)*Math.max(1,Math.round(Math.abs(dx)/step()));
        go(base+(ev.type==='pointerup'?distance:0));
      };
      if(e.isTrusted)board.setPointerCapture(id);
      panel.cancelBoardDrag=()=>end(e);
      board.onpointermove=ev=>{
        if(ev.pointerId!==id||!moved&&Math.abs(ev.clientX-e.clientX)<5)return;
        moved=true;board.classList.add('is-panning');board.scrollLeft=from+e.clientX-ev.clientX;
      };
      board.onpointerup=board.onpointercancel=board.onlostpointercapture=end;
    };
  }
  const sync=()=>{
    if(!board.isConnected||!board.clientWidth||!max)return;
    const width=step();if(!width)return;
    const next=board.scrollLeft>=board.scrollWidth-board.clientWidth-1?max:Math.max(0,Math.min(max,Math.round(board.scrollLeft/width)));
    if(next===current&&dots.children[current]?.getAttribute('aria-current')==='true')return;
    dots.children[current]?.setAttribute('aria-current','false');current=next;
    if(max)positions.set(positionKey,labels[current]);
    dots.children[current]?.setAttribute('aria-current','true');
    const selected=dots.children[current];if(selected)dots.scrollLeft=selected.offsetLeft-(dots.clientWidth-selected.offsetWidth)/2;
  };
  let adjust=true,restore=true,priorHeight;
  const size=()=>{
    if(!board.isConnected||!board.clientWidth)return;
    const root=panel.view.root.getBoundingClientRect(),top=board.getBoundingClientRect().top;
    const bottom=Math.min(root.bottom,win.innerHeight,win.visualViewport?win.visualViewport.height+win.visualViewport.offsetTop:Infinity);
    const inset=parseFloat(win.getComputedStyle(panel.view.root).getPropertyValue('--zh-ob-inset'))||0;
    let available=Math.floor(bottom-Math.max(top,root.top,0)-(nav.hidden?0:Math.max(42,nav.offsetHeight))-24-inset);
    if(!Platform.isMobile&&(adjust||priorHeight!==root.height)&&available<364){
      const host=panel.view.root,prev=host.scrollTop;
      const bar=panel.detail.querySelector('.zp-tabs').getBoundingClientRect();
      board.style.setProperty('--lane-height','364px');
      host.scrollTop+=Math.min(364-available,Math.max(0,bar.top-root.top-(host.querySelector('.zh-actions')?.offsetHeight||0)-6));
      available+=host.scrollTop-prev;
    }
    priorHeight=root.height;
    board.style.setProperty('--lane-height',Math.max(202,available)+'px');
    if(restore){
      restore=false;
      for(const col of board.children)col.querySelector('.zh-k-lane').scrollTop=offsets.get(JSON.stringify([p.key,active,col.dataset.key]))||0;
    }
  };
  const fit=()=>{
    if(!board.clientWidth)return;
    board.classList.toggle('is-wide',!Platform.isMobile&&board.clientWidth>=700);
    const width=step();max=width?Math.max(0,Math.ceil((board.scrollWidth-board.clientWidth-1)/width)):0;
    if(!max)current=0;
    board.classList.toggle('can-pan',max>0&&!Platform.isMobile);
    nav.hidden=max<=0;dots.replaceChildren();if(nav.hidden){size();return}
    for(let i=0;i<=max;i++){
      const dot=button(dots,'',()=>go(i));dot.setAttribute('aria-current','false');dot.title=display(labels[i]);dot.setAttribute('aria-label','切换至'+dot.title);
    }
    size();board.scrollLeft=Math.max(0,labels.indexOf(positions.get(positionKey)))*step();sync();
  };
  board.onscroll=sync;board.onkeydown=e=>{
    if(e.target!==board||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();go(current+(e.key==='ArrowLeft'?-1:1));
  };
  panel.stopPager?.();const observer=new win.ResizeObserver(fit);observer.observe(board);observer.observe(panel.view.root);fit();
  win.visualViewport?.addEventListener('resize',size);win.addEventListener('resize',size);
  const initialFrame=win.requestAnimationFrame(()=>{size();adjust=false});
  panel.stopPager=()=>{win.cancelAnimationFrame(initialFrame);observer.disconnect();win.visualViewport?.removeEventListener('resize',size);win.removeEventListener('resize',size);board.onscroll=null;panel.stopPager=null};
}
