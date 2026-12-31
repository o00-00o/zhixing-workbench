/** Opens a searchable reference menu attached to a chat scope button. */
function zChatPicker(chat,kind,choices,onPick,onCancel){
  chat.closeMenu();const menu=chat.showMenu(chat.scopeButton);if(!menu)return;
  menu.classList.add('zai-refpicker');
  const doc=menu.ownerDocument,search=doc.createElement('input'),list=doc.createElement('div'),close=doc.createElement('button');
  search.type='search';search.placeholder=kind==='@'?'搜索引用…':'搜索'+({note:'笔记',folder:'文件夹',project:'项目','/':'命令'}[kind]||'选项')+'…';search.setAttribute('aria-label','搜索');
  list.className='zai-refpicker-list';list.setAttribute('role','listbox');
  close.type='button';close.className='zai-refpicker-close';close.textContent='×';close.setAttribute('aria-label','关闭');
  const head=doc.createElement('div');head.className='zai-refpicker-head';head.append(search,close);menu.replaceChildren(head,list);
  let active=-1,visible=[];const batch=80,index=choices.map(item=>({item,text:`${item.label} ${item.hint||''}`.toLocaleLowerCase()}));
  const render=()=>{
    const query=search.value.trim().toLocaleLowerCase();
    visible=query?index.filter(entry=>entry.text.includes(query)).map(entry=>entry.item):choices;
    active=visible.length?Math.min(Math.max(active,0),visible.length-1):-1;list.replaceChildren();
    const fragment=doc.createDocumentFragment();
    for(const [index,item] of visible.slice(0,batch).entries()){
      const button=doc.createElement('button');button.type='button';button.className='zai-refpicker-option';button.dataset.refId=item.id;button.setAttribute('role','option');
      const label=doc.createElement('span');label.textContent=item.label;button.append(label);
      if(item.hint){const hint=doc.createElement('small');hint.textContent=item.hint;button.append(hint)}
      button.onclick=()=>{if(chat.menu!==menu)return;chat.closeMenu();onPick(item.id)};fragment.append(button);
    }
    if(visible.length>batch){const more=doc.createElement('div');more.className='zai-refpicker-more';more.textContent=`显示前 ${batch} 项，请继续输入以缩小范围`;fragment.append(more)}
    if(!visible.length){const empty=doc.createElement('div');empty.className='zai-refpicker-empty';empty.textContent='没有匹配项';fragment.append(empty)}
    list.append(fragment);markActive();
  };
  const markActive=()=>{const buttons=list.querySelectorAll('.zai-refpicker-option');buttons.forEach((button,index)=>{button.setAttribute('aria-selected',String(index===active));if(index===active)button.scrollIntoView({block:'nearest'})})};
  const cancel=()=>{if(chat.menu!==menu)return;chat.closeMenu();onCancel()};
  close.onclick=cancel;search.oninput=()=>{active=0;render()};
  search.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel()}
    else if(e.key==='ArrowDown'&&visible.length){e.preventDefault();active=Math.min(active+1,Math.min(visible.length,batch)-1);markActive()}
    else if(e.key==='ArrowUp'&&visible.length){e.preventDefault();active=Math.max(0,active-1);markActive()}
    else if(e.key==='Enter'&&active>=0){e.preventDefault();list.querySelectorAll('.zai-refpicker-option')[active]?.click()}
  };
  render();search.focus({preventScroll:true});
}
