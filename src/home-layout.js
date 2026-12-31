const zHomeCards=[['focus','今日建议','简报权限'],['brief','每日简报','简报权限'],['week','近七天洞察','简报权限'],['recall','知识回顾','笔记权限']];
const zHomeLayoutKey='zhixing-home-layout-v1';
/** Returns saved card order and hidden cards for a workbench view. */
function zHomeLayout(view){
  const defaults=zHomeCards.map(([key])=>key);let saved;
  try{saved=view.owner.app.loadLocalStorage(zHomeLayoutKey)}catch{/* Use defaults when storage is unavailable. */}
  const stored=Array.isArray(saved?.order)?saved.order.filter(key=>defaults.includes(key)):[];
  return {order:[...new Set([...stored,...defaults])],hidden:new Set(Array.isArray(saved?.hidden)?saved.hidden.filter(key=>defaults.includes(key)):[])};
}
/** Opens a standalone card manager; visibility does not grant access. */
function zEditHomeLayout(view,onSave){
  const doc=view.root.ownerDocument,owner=view.owner,{order:initialOrder,hidden:initialHidden}=zHomeLayout(view);
  let order=initialOrder.slice(),hidden=new Set(initialHidden),closed=false;
  view.homeLayoutDialog?.close();
  const dialog=doc.createElement('dialog');dialog.className='zh-home-layout-dialog zh-theme-'+zThemeKey(owner.options?.theme);dialog.setAttribute('aria-label','工作台卡片管理');
  const title=doc.createElement('h2');title.textContent='工作台卡片';dialog.append(title);
  const hint=doc.createElement('p');hint.className='zh-home-layout-hint';hint.textContent='勾选要显示的卡片，长按卡片拖动或用 ↑ ↓ 排序。显示卡片不会授予数据权限。';dialog.append(hint);
  const list=doc.createElement('div');list.className='zh-home-layout-list';list.setAttribute('role','list');dialog.append(list);
  const actions=doc.createElement('footer');actions.className='zh-home-layout-actions';dialog.append(actions);
  const action=(text,fn,cls)=>{const button=doc.createElement('button');button.type='button';button.textContent=text;button.className=cls;button.addEventListener('click',fn);actions.append(button)};
  const {bind,clearDrag}=zHoldSort(list);
  const render=()=>{
    clearDrag();list.replaceChildren();
    for(const [index,id] of order.entries()){
      const [,name,permission]=zHomeCards.find(card=>card[0]===id),row=doc.createElement('div');row.className='zh-home-layout-row';row.dataset.key=id;row.dataset.index=String(index);row.setAttribute('role','listitem');
      const move=to=>{
        if(!order[to]||index===to)return;
        order.splice(index,1);order.splice(to,0,id);render();list.children[to].querySelector('input').focus({preventScroll:true});
      };
      bind(row,index,move);
      const label=doc.createElement('label'),check=doc.createElement('input');check.type='checkbox';check.checked=!hidden.has(id);check.addEventListener('change',()=>{if(check.checked)hidden.delete(id);else hidden.add(id)});label.append(check,doc.createTextNode(' '+name));row.append(label);
      const note=doc.createElement('small');note.textContent=permission;row.append(note);list.append(row);
    }
  };
  const close=()=>{if(closed)return;closed=true;clearDrag();dialog.removeEventListener('cancel',cancel);dialog.removeEventListener('close',close);if(dialog.open)dialog.close();dialog.remove();if(view.homeLayoutDialog===dialog)view.homeLayoutDialog=null};
  const cancel=event=>{event.preventDefault();close()};dialog.addEventListener('cancel',cancel);dialog.addEventListener('close',close);
  action('恢复默认',()=>{order=zHomeCards.map(([key])=>key);hidden.clear();render()},'zh-home-layout-reset');action('关闭',close,'zh-home-layout-close');
  action('保存',()=>{if(!dialog.open)return;try{owner.app.saveLocalStorage(zHomeLayoutKey,{order:order.slice(),hidden:[...hidden]})}catch(error){new Notice('卡片设置保存失败：'+error.message);return}close();onSave()},'zh-home-layout-save mod-cta');
  render();doc.body.append(dialog);dialog.showModal();view.homeLayoutDialog=dialog;return dialog;
}

function zHoldSort(list){
  let drag=null;
  const clearDrag=()=>{
    if(!drag)return;
    const {row,pointerId,timer}=drag;drag=null;clearTimeout(timer);
    for(const child of list.children){child.style.transform='';child.classList.remove('is-moving','is-target')}
    if(row.hasPointerCapture(pointerId))row.releasePointerCapture(pointerId);
  };
  const bind=(row,index,move)=>{
    let suppress=false;
    row.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown');
    row.addEventListener('click',e=>{if(suppress&&e.detail){e.preventDefault();e.stopPropagation()}},true);
    row.oncontextmenu=e=>e.preventDefault();
    const matches=e=>drag?.row===row&&drag.pointerId===e.pointerId;
    row.onpointerdown=e=>{
      if(drag||!e.isPrimary||e.button!==0)return;
      suppress=false;if(e.target.closest('input'))return;
      e.stopPropagation();
      const hold=drag={row,pointerId:e.pointerId,x:e.clientX,y:e.clientY,active:false};
      for(let el=list.parentElement;el;el=el.parentElement){
        if(el.scrollHeight>el.clientHeight&&/auto|scroll/.test(el.ownerDocument.defaultView.getComputedStyle(el).overflowY)){
          hold.scroller=el;hold.startScroll=el.scrollTop;break;
        }
      }
      hold.timer=setTimeout(()=>{
        if(drag!==hold)return;
        if(!row.isConnected)return clearDrag();
        if(e.isTrusted)try{row.setPointerCapture(e.pointerId)}catch{clearDrag();return}
        hold.active=suppress=true;hold.tops=Array.from(list.children,x=>x.getBoundingClientRect().top);
        row.classList.add('is-moving');
      },350);
    };
    const track=e=>{
      if(!matches(e))return;
      const dy=e.clientY-drag.y;
      if(!drag.active){
        if(drag.scrolling||Math.hypot(e.clientX-drag.x,dy)>10){
          clearTimeout(drag.timer);drag.scrolling=suppress=true;
          if(drag.scroller&&e.pointerType==='touch')drag.scroller.scrollTop=drag.startScroll-dy;
        }
        return;
      }
      e.stopPropagation();const tops=drag.tops,origin=tops[index];
      const offset=Math.max(tops[0]-origin,Math.min(dy,tops[tops.length-1]-origin));
      const to=tops.reduce((best,y,i)=>Math.abs(y-origin-offset)<Math.abs(tops[best]-origin-offset)?i:best,index);
      Array.from(list.children).forEach((child,i)=>{
        const shift=i===index?offset:i>index&&i<=to?tops[i-1]-tops[i]:i<index&&i>=to?tops[i+1]-tops[i]:0;
        child.style.transform=`translateY(${shift}px)`;child.classList.toggle('is-target',i===to&&i!==index);
      });return to;
    };
    row.onpointermove=track;
    row.onpointerup=e=>{if(!matches(e))return;const to=track(e);clearDrag();if(to!==undefined&&to!==index)move(to)};
    row.onpointerleave=()=>{if(drag?.row===row&&!drag.active)clearDrag()};
    row.onlostpointercapture=e=>{if(e.target===row&&matches(e))clearDrag()};
    row.onpointercancel=e=>{if(matches(e))clearDrag()};
    row.onkeydown=e=>{if(!drag&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();move(index+(e.key==='ArrowUp'?-1:1))}};
  };
  return {bind,clearDrag,get active(){return !!drag}};
}
