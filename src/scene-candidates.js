// Local only. Never copy titles, paths or source IDs into chat or feedback keys.
function zSceneCandidates(owner,now=Date.now()){
  now=Number(now);
  const {ai}=owner,c=ai.config,stamp=chinaStamp(now),today=stamp.slice(0,10),hour=Number(stamp.slice(11,13));
  const out=[],wants=kind=>!Array.isArray(c.sceneKinds)||c.sceneKinds.includes(kind);
  const style=['smart','pro','warm','play','quiet'].indexOf(c.sceneStyle);
  function offer(kind,key,priority,lines,caption,choices,mood,prop='',target){
    const [mode,token]=key,scope=['daily','knowledge'].includes(kind)?'none':'business';
    if(style===1){mood='focus';prop=''}
    if(style===2){mood=priority<2?'concerned':'smile';prop='cup'}
    if(style===3){mood=priority<2?'curious':'joy';prop=hour<18?'sun':'cup'}
    if(style===4){mood='still';prop=''}
    out.push({id:mode+':'+zScenePolicyHash(JSON.stringify([today,token])),kind,priority,text:lines[style]||lines[0],scope,mood,prop,choices,caption,...(target?{target}:{})});
  }
  if(!ai.closed&&!owner.plan.unavailable&&!owner.plan.closed&&c.enabled===true&&c.allowBusiness===true&&c.sceneCounts===true&&['schedule','task','project','growth'].some(wants)){
    const cards={completed:[],byId:new Map(),events:[]};
    const {rows}=zBriefSnapshot(owner,now,cards);
    // cards.events includes excluded records. Only join occurrences admitted by the brief.
    if(wants('schedule')){
      const events=new Map(cards.events.map(e=>[e.id,e])),slots=[];
      for(const row of rows){
        if(!row.id||cards.byId.has(row.id)||row.time.length!==16)continue;
        const event=events.get(row.id);
        if(!event)continue;
        const occurrence=zEventRange(event,today,row.day<today?today:row.day).find(e=>e.start===row.time);
        if(!occurrence||row.time<stamp&&!(occurrence.end>stamp))continue;
        slots.push({row,end:occurrence.end||row.time});
      }
      slots.sort((a,b)=>a.row.time.localeCompare(b.row.time));
      let previous;
      for(const slot of slots){
        const {id,time,rank}=slot.row,target={name:'event',id,time};
        if(previous&&previous.end>time&&slot.end>time&&previous.row.id!==id){
          offer('schedule',['conflict',[previous.row.id,id,time]],0,
            ['两段日程撞在一起了，先看哪一段？','日程时间重叠，请核对。','时间有点挤，我陪你理一理。','两段日程抢了同一个座位！','日程重叠。'],'核对时间',
            [['看看冲突','请找出近期重叠的日程，说明重叠多久。'],['调整顺序','请建议怎样错开重叠日程，先不要修改。']],'concerned','',target);
        }else if(time>=stamp){
          const near=rank===0;
          offer('schedule',['event',[id,time]],near?0:2,near?
            ['日程快开始了，准备好了吗？','近期日程即将开始。','快到时间了，慢慢收个尾吧。','下一站快到啦！','日程将至。']:
            ['今天还有日程，要留点准备时间吗？','今日还有日程，请预留时间。','别排太满，给下一段安排留点空吧。','下个日程还在排队呢。','今日还有日程。'],'查看日程',
            [['做准备','请给下一段日程列一份准备清单。'],['留缓冲','请看看接下来的日程之间能留多久休息。']],'curious','',target);
        }
        if(!previous||slot.end>previous.end)previous=slot;
      }
    }
    if(wants('task'))for(const row of rows){
      if(!row.id||!cards.byId.has(row.id))continue;
      const late=row.rank===2,near=row.rank===0;
      offer('task',['todo',[row.id,row.time]],near?0:late?1:2,late?
        ['有待办过期了，要重新安排吗？','待办已逾期，请复核。','错过截止时间也没关系，咱们再安排。','有件待办没赶上车，换个时间？','待办已逾期。']:near?
        ['待办快到截止时间了。','待办即将截止，请核对进度。','快截止了，我陪你做最后一步。','待办进入倒计时啦！','即将截止。']:
        ['今天有待办截止，先做哪一步？','今日有到期待办。','今天到期的事，咱们一步步来。','今日待办等你打勾啦。','今日截止。'],'查看待办',
        [['排优先级','请给已逾期和即将截止的待办排个顺序。'],['拆小一步','请把最紧迫的待办拆成十分钟能开始的小步骤。']],'focus','',{name:'todo',id:row.id,time:row.time});
    }
    if(wants('project')&&rows.some(r=>r.path&&r.label.includes('可能停滞'))){
      offer('project',['stale'],3,['有项目一阵子没完成待办了。','项目近期缺少完成记录。','有个项目停了一阵，想从小事重启吗？','给停了一阵的项目松松土？','项目可能停滞。'],'梳理项目',
        [['梳理进度','请按待办完成记录梳理近期可能停滞的项目。'],['找下一步','请为可能停滞的项目建议一个能马上开始的动作。']],'thinking');
    }
    if(wants('growth')){
      const n=cards.completed.filter(t=>Number.isFinite(t)&&t<=now&&chinaStamp(t).startsWith(today)).length;
      if(n)offer('growth',['done',n],3,[`今天完成了 ${n} 项，最满意哪一件？`,`今日已完成 ${n} 项待办。`,`辛苦啦，今天已经做完 ${n} 项了。`,`收获 ${n} 个对勾，击个掌！`,`已完成 ${n} 项。`],'回顾今天',
        [['回顾成果','请简短回顾今天完成的待办。'],['总结经验','请根据今天完成的待办，提一个复盘问题。']],'joy',hour<18?'sun':'cup');
    }
  }
  if(wants('knowledge')&&zInsightEnabled(ai)&&!ai.index.paused&&!ai.index.closed&&ai.noteWatch?.active){
    const n=ai.noteWatch.list().length;
    if(n)offer('knowledge',['watch',n],3,['观察目录有笔记更新，想整理一下吗？','观察目录有更新，待核对。','新笔记先放这儿，空了再整理。','笔记冒新芽了，要去看看吗？','笔记有更新。'],'聊聊整理方法',
      [['整理思路','不读取笔记，请给我一个整理新笔记的简单方法。'],['复习方法','不读取笔记，请给我三个自测问题模板。']],'curious','cup');
  }
  if(wants('daily')){
    if(hour<12)offer('daily',['morning'],4,['早上好，今天最想做成什么？','早间规划：确定今日重点。','早呀，慢慢开始就好。','早安！今天先闯哪一关？','早安。'],'开启今天',
      [['定重点','请用一个问题帮我确定今日重点。'],['热热身','给我一个五分钟的晨间热身建议。']],'wake','sun');
    else if(hour<18)offer('daily',['afternoon'],4,['午后了，要歇一会儿吗？','午后建议短暂休息。','喝口水，放松一下肩膀吧。','午后充电站开张啦！','午后小憩。'],'稍事休息',
      [['休息一下','给我一个两分钟的放松练习。'],['找回专注','请给我一个午后恢复专注的小方法。']],'rest','cup');
    else offer('daily',['evening'],4,['晚上好，今天有什么值得记下？','晚间回顾：记录今日收获。','忙了一天，留点时间给自己吧。','今晚收集一件开心事吧！','晚安。'],'晚间回顾',
      [['记一件事','请问我一个适合晚间回顾的问题。'],['放松下来','给我一段简短的睡前放松引导。']],'drowsy','sleep');
  }
  return out.sort((a,b)=>a.priority-b.priority||Number(b.id.startsWith('conflict:'))-Number(a.id.startsWith('conflict:')));
}
