// Only consume the brief's filtered records. The focus calendar also holds private busy intervals.
function zDayGuide(host,s,now,cards,choice,select){
  const stamp=chinaStamp(now),hour=Number(stamp.slice(11,13));
  const period=hour<12?'morning':hour<18?'day':'evening',key=s.today+period;
  if(choice?.key!==key)choice=null;
  const phase=choice?.phase||period;
  const [,due,late,warnings]=s.counts,next=cards.guide.next;
  const done=cards.completed.filter(t=>Number.isFinite(t)&&t<=now&&t>=Date.parse(s.today+'T00:00:00+08:00')).length;
  const meeting=next?`${next.time.slice(11)} 有「${next.title||'未命名日程'}」，记得留点准备时间。`:'';
  let text;
  if(phase==='morning'){
    const plan=late?`有 ${late} 项已逾期，先挑一件最要紧的处理。`:due?`今天有 ${due} 项待办到期，先给最重要的一件留出时间。`:'';
    text=plan+meeting||'今天不妨从一件想完成的小事开始。';
  }else if(phase==='day'){
    const progress=done?`今天已完成 ${done} 项。`:'';
    const follow=late?`还有 ${late} 项逾期，看看哪一项需要协调。`:warnings?`有 ${warnings} 个项目值得跟进，看看进展卡在哪里。`:due?`今天还有 ${due} 项待办到期，选一件继续吧。`:'';
    text=progress+(meeting||follow||'眼下没有紧迫的截止事项，可以按自己的节奏来。');
  }else{
    const review=done?`今天完成了 ${done} 项待办。`:'今天有什么进展值得记下来？';
    text=review+(due+late?`还有 ${due+late} 项到期或逾期，不妨想想明天先接着做哪一件。`:'没有到期或逾期的待办，可以安心收尾了。');
  }
  const box=add(host,'div','zhc-guide');host.prepend(box);box.dataset.phase=phase;
  const nav=add(box,'div','zhc-guide-nav');nav.setAttribute('role','group');nav.setAttribute('aria-label','切换今日建议时段');
  for(const [id,title] of [['morning','晨间规划'],['day','白天跟进'],['evening','晚间复盘']]){
    const btn=button(nav,title,()=>{
      if(!box.isConnected)return;
      select(id===period?null:{key,phase:id});
      host.querySelector('.zhc-guide-nav [aria-pressed=true]')?.focus({preventScroll:true});
    },'zhc-action');
    btn.setAttribute('aria-pressed',String(id===phase));
  }
  add(box,'div','',text);
  add(box,'small','zhc-sub','仅本机 · 北京时间'+(choice?' · 下一时段恢复自动':' · 自动切换'));
  return choice;
}
