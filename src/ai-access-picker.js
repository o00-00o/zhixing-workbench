const zPickerModes={read:'只读',standard:'标准',full:'完全权限',custom:'自定义'};
const zPickerPending=new WeakSet();

function zUpdateAccessButton(chat){
  const b=chat.accessButton,mode=zAccessMode(chat);
  const label=zPickerModes[mode];
  if(b.dataset.mode!==mode||!b.firstElementChild){
    b.replaceChildren();
    zActionIcon(b,'M10.7 2.8a3.3 3.3 0 0 1 2.6 0l5.6 2.4A2.6 2.6 0 0 1 20.5 7.6v3.2c0 4.5-3 8.2-7.2 10.3a3 3 0 0 1-2.6 0C6.5 19 3.5 15.3 3.5 10.8V7.6a2.6 2.6 0 0 1 1.6-2.4Z');
    const mark=b.firstElementChild.firstElementChild.cloneNode(false);
    mark.setAttribute('d',({read:'M9 11.5h6',full:'M8.3 11.6l2.5 2.5 5-5.2',custom:'M9.3 10v2.6m5.4-2.6v2.6',standard:'M12 8.4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 1 0 0-3.6Zm0 3.6v2.6'})[mode]);
    b.firstElementChild.append(mark);
  }
  b.dataset.mode=mode;
  b.title='小知权限：'+label;
  b.setAttribute('aria-label',b.title);
}

function zOpenAccessPicker(chat){
  const {ai,root}=chat,doc=root.ownerDocument;
  if(chat.closed||chat.op||chat.switching||chat.closeAccess||!root.isConnected)return;
  if(zPickerPending.has(ai)){chat.status.textContent='正在切换权限，请稍后再试。';return}
  chat.closeMenu();chat.updateAccess();
  const current=zAccessMode(chat),config=ai.config;
  const dialog=add(doc.body,'dialog','zai-confirm zai-access-picker zh-theme-'+zThemeKey(ai.owner.options.theme));
  dialog.setAttribute('aria-label','小知权限');
  const close=()=>{
    if(chat.closeAccess!==close)return;
    chat.closeAccess=null;dialog.close();dialog.remove();
  };
  chat.closeAccess=close;dialog.onclose=close;
  add(dialog,'h3','','小知权限');
  add(dialog,'small','','当前：'+zPickerModes[current]+' · 在本机当前库持续生效，直到你更改。');
  const choices=add(dialog,'div','zai-access-modes');
  let mode=current;
  for(const [key,detail] of Object.entries({read:'小知不能写入库。',standard:'写入前先向你确认。',full:'明确、低风险的日常事务可自动执行。模型提案、批量或敏感操作仍需确认。'})){
    const b=button(choices,'',()=>{mode=key;sync()});b.dataset.mode=key;
    add(b,'strong','',zPickerModes[key]);add(b,'small','',detail);
  }
  add(dialog,'small','','可访问未排除的笔记和业务资料。首次发送给模型前另行确认。');
  const actions=add(dialog,'div','zai-buttons');
  button(actions,'取消',close);
  const apply=button(actions,'应用',async()=>{
    if(chat.closeAccess!==close||!dialog.open||apply.disabled)return;
    close();
    if(chat.closed||chat.op||chat.switching||!root.isConnected)return;
    if(zPickerPending.has(ai)||config!==ai.config||current!==zAccessMode(chat)){
      chat.updateAccess();chat.status.textContent='权限或设置已变动，请重新选择。';return;
    }
    zPickerPending.add(ai);chat.switching=true;chat.busy(false);
    chat.status.textContent='正在切换权限…';
    try{
      const changed=await zSwitchAccess(chat,mode);
      if(!chat.closed)chat.status.textContent=changed?'已切换到'+zPickerModes[mode]+'。':'已取消权限切换。';
    }catch(error){if(!chat.closed)chat.status.textContent=error.message||'权限切换失败，请重试。'}
    finally{
      zPickerPending.delete(ai);chat.switching=false;
      if(!chat.closed){chat.busy(!!chat.op);chat.updateAccess();chat.accessButton.focus({preventScroll:true})}
    }
  },'mod-cta');
  function sync(){
    for(const b of choices.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
    apply.disabled=mode===current;
  }
  sync();dialog.showModal();
}
