// Local-only suggestions. Calendar counts require both the business grant and device opt-in.
const zSceneSlots=[
  [5,'sleep','夜深了，还想和我聊聊吗？','把灵感留下，明天再继续。','不急，先好好睡一觉。','今天就到这里，也很好。'],
  [8,'wake','早呀，先给自己一点时间。','新的一天，想从哪里开始？','早安，今天有什么期待？','慢慢醒来，不用赶。'],
  [11,'curious','今天，最想做好哪件事？','来，挑一件小事开个头。','想把哪个念头变成行动？','先想一想，什么值得花时间？'],
  [14,'rest','午安，给自己留个空档。','到饭点了，记得好好吃饭。','歇一会儿，下午再继续。','抬头看看远处吧。'],
  [17,'focus','下午好，想一起理理思路吗？','卡住的话，换个角度试试？','伸个懒腰，喝口水吧。','把大事情拆成小步，怎么样？'],
  [19,'smile','傍晚了，今天有什么小收获？','忙了一天，给自己留点时间。','今天，有什么值得记下？','想和我说说今天的事吗？'],
  [23,'listen','晚上好，今天过得怎么样？','有想留给明天的事吗？','想聊点工作以外的事吗？','今晚，想记住哪个瞬间？'],
  [24,'drowsy','夜深了，明天再忙也不迟。','今晚就先到这里吧。','还有什么放不下的事吗？','我在呢，慢慢说。']
];
function zSceneMessage(owner,now=Date.now()){
  const o=owner.options,stamp=chinaStamp(now),day=stamp.slice(0,10),hour=Number(stamp.slice(11,13));
  const index=zSceneSlots.findIndex(slot=>hour<slot[0]),slot=zSceneSlots[index];
  const date=new Date(day),weekday=date.getUTCDay(),seed=Math.floor(date.getTime()/86400000);
  const base={scope:'none',mood:slot[1],text:'',choices:[]};
  if(o.sceneQuiet||!o.sceneWords)return {...base,mood:o.sceneQuiet?'still':slot[1]};
  const cfg=owner.ai.config;
  if(cfg.enabled&&cfg.allowBusiness&&cfg.sceneCounts&&hour>=6&&hour<23){
    let events=0,due=0,done=0;
    for(const item of owner.plan.items()){
      if(['deleted','conflict'].includes(item.state)||item.project&&!owner.ai.index.allowed(item.project+'/示例.md'))continue;
      if(item.kind==='todo'){
        if(!item.done&&item.due===day)due++;
        if(item.done&&Number.isFinite(item.completedAt)&&item.completedAt>0&&item.completedAt<8640000000000000-28800000&&chinaStamp(item.completedAt).startsWith(day))done++;
      }else if(item.kind==='event'&&item.start?.slice(0,10)===day&&item.start>stamp)events++;
    }
    if(done&&(hour>=17||!due&&!events))return {scope:'business',mood:'joy',text:`今天已完成 ${done} 项待办，辛苦啦。`,choices:[['回顾今天','请根据今天完成的待办，帮我写一份简短回顾。'],['准备明天','请结合今天未完成的待办和明天的日程，帮我安排明天。']]};
    if(events||due)return {scope:'business',mood:events?'curious':'focus',text:events?`今天还有 ${events} 个日程，排排时间？`:`今天有 ${due} 项待办到期，一起理理？`,choices:[['安排今天','请结合今天的日程和今天到期的待办，帮我安排剩余时间。'],['找出重点','请按重要性和时间，挑出今天最需要关注的事项。']]};
  }
  let text=slot[2+(seed+index)%4];
  if(index===2&&weekday===1)text='新的一周，先做哪件事？';
  if(index===4&&weekday===5)text='周末将至，有想收尾的事吗？';
  if(index===2&&weekday===0)text='星期天，也可以慢一点。';
  if(index===2&&weekday===6)text='周六早呀，想做点什么？';
  const choices=[
    ['放下心事','睡前还有些事放不下，陪我理一理，一次只问一个问题。'],
    ['晨间计划','用三个简单的问题，帮我想想今天要做什么。'],
    ['选一件事','帮我选出最想先做的一件事，请先问我有哪些选择。'],
    ['休息片刻','推荐一个不需要器材、两分钟就能完成的放松方法。'],
    ['拆成小步','帮我把一件事拆成十分钟内可以开始的小步骤。请先问我是哪件事。'],
    ['记录收获','请用一个问题帮我回顾今天值得记下的瞬间。'],
    ['聊聊今天','我想聊聊今天的事。请先听我说，不急着给建议。'],
    ['留给明天','我想把没做完的事情留给明天，陪我列一份简单清单。']
  ];
  return {...base,text,choices:[choices[index],['随便聊聊','陪我随便聊聊吧，从一个轻松的问题开始。']]};
}
const zSceneEyes={
  still:'M33 24a5 5 0 0 1 10 0v8a5 5 0 0 1 -10 0Z M57 24a5 5 0 0 1 10 0v8a5 5 0 0 1 -10 0Z',
  sleep:'M30 27Q38 34 46 27V33Q38 40 30 33Z M54 27Q62 34 70 27V33Q62 40 54 33Z',
  drowsy:'M32 27H44V30Q38 41 32 30Z M56 27H68V30Q62 41 56 30Z',
  wake:'M32 25a6 6 0 1 0 12 0a6 6 0 1 0 -12 0 M56 25a6 6 0 1 0 12 0a6 6 0 1 0 -12 0',
  curious:'M32 22a5 5 0 0 1 10 0v9a5 5 0 0 1 -10 0Z M56 28a6 6 0 1 0 12 0a6 6 0 1 0 -12 0',
  rest:'M30 26H46V32H30Z M54 26H70V32H54Z',
  focus:'M32 20L44 24V31a6 6 0 0 1 -12 0Z M56 24L68 20V31a6 6 0 0 1 -12 0Z',
  smile:'M29 31Q38 14 47 31L43 35Q38 26 33 35Z M53 31Q62 14 71 31L67 35Q62 26 57 35Z',
  joy:'M29 19L47 26V31L29 38V31L38 28L29 25Z M71 19L53 26V31L71 38V31L62 28L71 25Z'
};
class ZScene{
  constructor(view,hero){
    this.view=view;this.hero=hero;
    view.date=add(hero,'div','zh-date');
    this.messageRow=add(hero,'div','zh-scene-message');
    this.face=zBrand(this.messageRow,true);this.face.querySelectorAll('rect').forEach(r=>r.remove());
    this.line=add(this.messageRow,'h1','zh-scene-line');
    this.invite=add(hero,'div','zh-invite');this.caption=add(this.invite,'span');
    const open=()=>{this.paint();const {text,scope,choices}=this.message;view.owner.ai.openChat({fullScreen:true,scene:text?{text,scope,choices}:undefined})};
    this.hit=button(hero,'',open,'zh-scene-hit');hero.onclick=e=>{if(e.target===hero)open()};
    view.owner.ai.scenes.add(this);
  }
  paint(){
    const o=this.view.owner.options,msg=this.message=zSceneMessage(this.view.owner);
    this.hero.dataset.mood=msg.mood;
    this.line.textContent=msg.text;this.line.hidden=!msg.text;
    this.invite.hidden=o.sceneQuiet;this.messageRow.hidden=o.sceneQuiet;this.face.style.display=o.sceneFace?'':'none';
    this.face.querySelector('path').setAttribute('d',zBuddyPath.split(' M33 ')[0]+' '+(zSceneEyes[msg.mood]||zSceneEyes.still));
    this.caption.textContent=(msg.scope==='business'?(msg.mood==='joy'?'一起回顾一下':'看看今天的安排'):'聊一聊')+'  ›';
    this.hit.setAttribute('aria-label',[msg.text,'打开小知对话'].filter(Boolean).join(' · '));
  }
  dispose(){this.view.owner.ai.scenes.delete(this)}
}
