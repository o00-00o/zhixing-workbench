// apply commits synchronously and redraws; never reorder the source array during a gesture.
function zBoardTabs(panel,page,tabs,active,select,apply,base={}){
  const defaults=[['status','待办看板',base.statusTitle],['board','自定义看板',base.customTitle]];
  const doc=page.ownerDocument,win=doc.defaultView;
  const bar=add(page,'div','zh-board-tools zh-dual zh-bt');
  bar.setAttribute('role','group');bar.setAttribute('aria-label','项目看板');
  const strip=add(bar,'div','zh-bt-strip'),items=[];
  let gesture=null,blockClick=false,selected;
  strip.addEventListener('click',e=>{
    if(blockClick&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
  },true);
  strip.addEventListener('pointerdown',()=>{if(!gesture)blockClick=false},true);
  strip.addEventListener('touchmove',e=>{if(gesture?.moving&&e.cancelable)e.preventDefault()},{passive:false});
  tabs.forEach(({id,title},index)=>{
    const item=add(strip,'div','zh-bt-item');items.push(item);
    const current=id===active;if(current)selected=item;
    item.classList.toggle('is-current',current);
    const tab=button(item,'',()=>current?editor('rename',index):select(id));
    tab.dataset.mode=id;tab.setAttribute('aria-pressed',String(current));
    tab.title=current?title+' · 点击改名':title;add(tab,'span','',title);
    const menu=button(item,'',()=>editor('menu',index),'zh-bt-menu');
    menu.dataset.menu=id;menu.title='管理看板：'+title;
    menu.setAttribute('aria-label',menu.title);menu.setAttribute('aria-haspopup','dialog');
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 20 20');svg.setAttribute('aria-hidden','true');
    for(const y of [4,10,16]){
      const dot=doc.createElementNS(svg.namespaceURI,'circle');
      dot.setAttribute('cx','10');dot.setAttribute('cy',String(y));dot.setAttribute('r','1.7');svg.append(dot);
    }
    menu.append(svg);bindDrag(tab,item,index);
  });
  const plus=button(bar,'＋',()=>editor('add'),'zh-bt-add');
  plus.dataset.action='add';plus.title='新建看板';plus.setAttribute('aria-label',plus.title);plus.setAttribute('aria-haspopup','dialog');
  if(!tabs.length)add(page,'p','zh-bt-empty','还没有看板，点击 ＋ 新建或恢复看板。');
  if(selected)win.requestAnimationFrame(()=>{
    if(!strip.isConnected||gesture)return;
    const rect=selected.getBoundingClientRect(),view=strip.getBoundingClientRect();
    strip.scrollLeft+=Math.max(0,rect.right-view.right)+Math.min(0,rect.left-view.left);
  });

  function editor(action,index){
    const {id='',title='',cards=[]}=tabs[index]||{};
    const builtin=defaults.find(([key])=>key===id),verb=builtin?'隐藏':'删除';
    const box=add(doc.body,'dialog','zh-bt-dialog'),form=add(box,'form');
    const heading=add(form,'h3'),body=add(form,'div','zh-bt-body'),error=add(form,'small'),foot=add(form,'footer');
    error.setAttribute('role','alert');
    const cancel=button(foot,'取消',()=>box.close());
    const submit=add(foot,'button','zh-bt-submit');submit.type='submit';
    function commit(op,key,value){
      if(!box.open||!bar.isConnected||panel.panel?.hidden){box.close();return}
      try{apply(op,key,value);box.close()}
      catch(e){error.textContent=e.message||'操作未完成，请重试'}
    }
    function draw(next){
      action=next;body.replaceChildren();error.textContent='';
      heading.textContent=({menu:title,rename:'修改看板名称',add:'新建看板',remove:verb+'「'+title+'」？'})[action];
      box.setAttribute('aria-label',heading.textContent);
      submit.hidden=action==='menu';submit.textContent=action==='remove'?verb+'看板':action==='add'?'创建':'保存';
      if(action==='menu'){
        for(const [op,text] of [['rename','改名'],['left','向左移动'],['right','向右移动'],['remove',verb+'看板']]){
          const to=op==='left'?index-1:op==='right'?index+1:null;
          const b=button(body,text,()=>to===null?draw(op):commit('move',id,to));
          b.dataset.action=op;b.disabled=to!==null&&(to<0||to>=tabs.length);
        }
      }else if(action==='remove'){
        add(body,'p','',builtin?`可通过 ＋ → 恢复${builtin[1]} 重新显示，不会删除任务或分组，卡片也会保留。`:
          `将删除这个看板及其中的 ${cards.length} 张独立卡片，不会删除项目或项目中的任务。建议先备份。`);
        cancel.focus();
      }else{
        const input=add(body,'input');input.setAttribute('aria-label','看板名称');input.placeholder='输入看板名称';
        input.required=true;input.maxLength=24;input.value=title;
        if(action==='add'){
          add(body,'p','','新看板使用独立卡片，不关联项目任务。');
          for(const [key,label,caption] of defaults){
            if(tabs.some(t=>t.id===key))continue;
            const restore=button(body,'恢复'+label,()=>commit('restore',key));restore.dataset.restore=key;
            if(caption&&caption!==label)add(restore,'span','','（'+caption+'）');
          }
        }
        if(box.open){input.focus();input.select()}
      }
    }
    form.onsubmit=e=>{
      e.preventDefault();if(action==='menu')return;
      const value=body.querySelector('input')?.value.trim();
      if(value===''){error.textContent='请输入看板名称';return}
      commit(action,id,value);
    };
    draw(action);panel.boardEditor=box;
    box.onclose=()=>{if(panel.boardEditor===box)panel.boardEditor=null;box.remove()};
    box.showModal();body.querySelector('input')?.select();
  }

  function bindDrag(tab,item,index){
    tab.oncontextmenu=e=>{if(gesture||blockClick)e.preventDefault()};
    tab.onpointerdown=e=>{
      if(gesture||e.button!==0||!e.isPrimary)return;
      const touch=e.pointerType==='touch';
      const drag={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX,to:index,scroll:false,moving:false};
      gesture=drag;
      if(touch&&tabs.length>1)drag.timer=win.setTimeout(()=>start(drag),400);
      if(e.isTrusted)tab.setPointerCapture(e.pointerId);
    };
    function start(drag){
      if(!strip.isConnected){finish(null);return}
      drag.moving=blockClick=true;item.classList.add('is-dragging');
      drag.scrollStart=strip.scrollLeft;drag.maxScroll=strip.scrollWidth-strip.clientWidth;
      drag.centers=items.map(el=>{const r=el.getBoundingClientRect();return r.left+r.width/2});
      win.addEventListener('blur',cancel);doc.addEventListener('keydown',escape,true);
      frame();
    }
    function frame(){
      const d=gesture;if(!d?.moving)return;
      if(!strip.isConnected){finish(null);return}
      const bounds=strip.getBoundingClientRect();
      const edge=Math.min(36,bounds.width/4);
      const delta=Math.min(0,d.last-bounds.left-edge)+Math.max(0,d.last-bounds.right+edge);
      strip.scrollLeft=Math.min(d.maxScroll,Math.max(0,strip.scrollLeft+Math.max(-14,Math.min(14,delta/3))));
      const x=d.last+strip.scrollLeft-d.scrollStart;
      if(x!==d.previewX){
        d.previewX=x;item.style.transform=`translateX(${x-d.x}px)`;
        const to=destination(d,x);
        if(to!==d.to){
          items[d.to].classList.remove('is-before','is-after');d.to=to;
          if(to!==index)items[to].classList.add(to<index?'is-before':'is-after');
        }
      }
      d.frame=win.requestAnimationFrame(frame);
    }
    function destination(d,x){
      return d.centers.reduce((n,c,i)=>n+Number(i!==index&&(i<index?x>=c:x>c)),0);
    }
    tab.onpointermove=e=>{
      const d=gesture;if(!d||d.id!==e.pointerId)return;
      const dx=e.clientX-d.x,dy=e.clientY-d.y;
      if(!d.moving&&!d.scroll&&Math.hypot(dx,dy)>=7){
        win.clearTimeout(d.timer);blockClick=true;
        if(e.pointerType==='touch'||tabs.length<2)d.scroll=true;
        else start(d);
      }
      if(d.scroll)strip.scrollLeft+=d.last-e.clientX;
      d.last=e.clientX;
    };
    function escape(e){if(e.key==='Escape'){e.stopPropagation();cancel()}}
    function cancel(){finish(null)}
    function finish(e){
      const d=gesture;if(!d||(e&&d.id!==e.pointerId))return;
      win.clearTimeout(d.timer);win.cancelAnimationFrame(d.frame);
      win.removeEventListener('blur',cancel);doc.removeEventListener('keydown',escape,true);
      gesture=null;item.style.removeProperty('transform');
      item.classList.remove('is-dragging');items[d.to].classList.remove('is-before','is-after');
      if(d.moving&&e?.type==='pointerup'&&strip.isConnected){
        const to=destination(d,e.clientX+strip.scrollLeft-d.scrollStart);
        if(to!==index)try{apply('move',tabs[index].id,to)}catch(err){new Notice(err.message||'未能移动看板')}
      }
    }
    tab.onpointerup=tab.onpointercancel=tab.onlostpointercapture=finish;
  }
}
