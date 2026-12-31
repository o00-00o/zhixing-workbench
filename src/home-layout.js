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
  let order=initialOrder.slice(),hidden=new Set(initialHidden),drag=null,closed=false;
  view.homeLayoutDialog?.close();
  const dialog=doc.createElement('dialog');dialog.className='zh-home-layout-dialog zh-theme-'+zThemeKey(owner.options?.theme);dialog.setAttribute('aria-label','工作台卡片管理');
  const title=doc.createElement('h2');title.textContent='工作台卡片';dialog.append(title);
  const hint=doc.createElement('p');hint.className='zh-home-layout-hint';hint.textContent='拖动手柄或用 ↑ ↓ 排序，勾选要显示的卡片。卡片显隐不是授权。除知识回顾外，其他卡片均需简报权限。知识回顾需笔记权限，按需刷新。';dialog.append(hint);
  const list=doc.createElement('div');list.className='zh-home-layout-list';list.setAttribute('role','list');dialog.append(list);
  const actions=doc.createElement('footer');actions.className='zh-home-layout-actions';dialog.append(actions);
  const action=(text,fn,cls)=>{const button=doc.createElement('button');button.type='button';button.textContent=text;button.className=cls;button.addEventListener('click',fn);actions.append(button)};
  const clearDrag=()=>{
    if(!drag)return;
    const {row,grip,pointerId}=drag;drag=null;
    row.classList.remove('is-moving');
    for(const child of list.children)child.classList.remove('is-target');
    if(grip.hasPointerCapture(pointerId))grip.releasePointerCapture(pointerId);
  };
  const render=()=>{
    clearDrag();list.replaceChildren();
    for(const [index,id] of order.entries()){
      const [,name,permission]=zHomeCards.find(card=>card[0]===id),row=doc.createElement('div');row.className='zh-home-layout-row';row.dataset.key=id;row.dataset.index=String(index);row.setAttribute('role','listitem');
      const grip=doc.createElement('button');grip.type='button';grip.className='zh-home-layout-grip';grip.textContent='⠿';grip.setAttribute('aria-label',`${name}排序，第 ${index+1} 项，共 ${order.length} 项`);grip.title='拖动排序';
      const move=to=>{
        if(!order[to]||index===to)return;
        order.splice(index,1);order.splice(to,0,id);render();list.children[to].querySelector('button').focus();
      };
      const target=y=>Array.from(list.children).reduce((best,item)=>{
        const rect=item.getBoundingClientRect(),distance=Math.abs(y-rect.top-rect.height/2);
        return distance<best.distance?{item,distance}:best;
      },{distance:Infinity}).item;
      for(const type of ['touchstart','touchmove','touchend','touchcancel'])grip.addEventListener(type,e=>e.stopPropagation(),{passive:true});
      grip.onpointerdown=e=>{
        if(drag||!e.isPrimary||e.button!==0)return;
        e.preventDefault();e.stopPropagation();
        if(e.isTrusted)grip.setPointerCapture(e.pointerId);
        drag={row,grip,pointerId:e.pointerId};row.classList.add('is-moving');
      };
      grip.onpointermove=e=>{
        if(drag?.grip!==grip||drag.pointerId!==e.pointerId)return;
        const dest=target(e.clientY);
        for(const item of list.children)item.classList.toggle('is-target',item===dest);
      };
      grip.onpointerup=e=>{
        if(drag?.grip!==grip||drag.pointerId!==e.pointerId)return;
        const to=Number(target(e.clientY).dataset.index);clearDrag();move(to);
      };
      grip.onlostpointercapture=grip.onpointercancel=e=>{if(drag?.grip===grip&&drag.pointerId===e.pointerId)clearDrag()};
      grip.onkeydown=e=>{
        if(drag||!['ArrowUp','ArrowDown'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();move(index+(e.key==='ArrowUp'?-1:1));
      };
      row.append(grip);const label=doc.createElement('label'),check=doc.createElement('input');check.type='checkbox';check.checked=!hidden.has(id);check.addEventListener('change',()=>{if(check.checked)hidden.delete(id);else hidden.add(id)});label.append(check,doc.createTextNode(' '+name));row.append(label);
      const note=doc.createElement('small');note.textContent=permission;row.append(note);list.append(row);
    }
  };
  const close=()=>{if(closed)return;closed=true;clearDrag();dialog.removeEventListener('cancel',cancel);dialog.removeEventListener('close',close);if(dialog.open)dialog.close();dialog.remove();if(view.homeLayoutDialog===dialog)view.homeLayoutDialog=null};
  const cancel=event=>{event.preventDefault();close()};dialog.addEventListener('cancel',cancel);dialog.addEventListener('close',close);
  action('恢复默认',()=>{order=zHomeCards.map(([key])=>key);hidden.clear();render()},'zh-home-layout-reset');action('关闭',close,'zh-home-layout-close');
  action('保存',()=>{if(!dialog.open)return;try{owner.app.saveLocalStorage(zHomeLayoutKey,{order:order.slice(),hidden:[...hidden]})}catch(error){new Notice('卡片设置保存失败：'+error.message);return}close();onSave()},'zh-home-layout-save mod-cta');
  render();doc.body.append(dialog);dialog.showModal();view.homeLayoutDialog=dialog;return dialog;
}
