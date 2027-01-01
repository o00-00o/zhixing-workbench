// Foreground-only local reminders. Never store task titles or send a prompt.
function zMountHints(view,entry){
  const owner=view.owner,doc=entry.ownerDocument,win=doc.defaultView,key='zhixing-hints-v1';
  const ui=add(view.root,'aside','zh-notice-bubble');ui.hidden=true;ui.setAttribute('aria-live','polite');
  let timer,active=[],seen=[];
  try{const ids=owner.app.loadLocalStorage(key);if(Array.isArray(ids))seen=ids.slice(-100)}catch{/* Session only */}
  const allowed=()=>{const c=owner.ai.config;return c.enabled&&c.allowBusiness&&c.sceneCounts&&!c.briefEnabled&&!owner.options.sceneQuiet&&entry.isConnected&&entry.offsetWidth&&!doc.hidden};
  const hide=()=>{win.clearTimeout(timer);ui.hidden=true};
  const dismiss=()=>{hide();active=[];entry.classList.remove('has-hint');entry.setAttribute('aria-label','小知')};
  const open=button(ui,'',()=>{
    if(!allowed()||!active.length){dismiss();return}
    const event=active[0].event;dismiss();if(event)view.showAgenda();else view.openScopedTasks(null);
  },'zh-hint-open');
  button(ui,'×',dismiss,'zh-hint-close').setAttribute('aria-label','关闭提醒');
  const show=()=>{
    if(!active.length||!allowed())return dismiss();
    const a=entry.getBoundingClientRect(),r=view.root.getBoundingClientRect();
    if(a.top<r.top-1||a.bottom>r.bottom)return;
    const n=active.filter(h=>h.event).length,t=active.length-n;
    open.textContent=[n&&`${n} 个日程到提醒时间了`,t&&`${t} 项待办到期了`].filter(Boolean).join('，')+' ›';
    ui.hidden=false;ui.style.top=(a.bottom-r.top+view.root.scrollTop+3)+'px';
    ui.style.left=Math.max(4,Math.min(a.left-r.left,view.root.clientWidth-ui.offsetWidth-5))+'px';
    entry.classList.add('has-hint');entry.setAttribute('aria-label','小知，有未读提醒');
    win.clearTimeout(timer);timer=win.setTimeout(hide,8000);
    return true;
  };
  const check=()=>{
    if(!allowed())return dismiss();
    const stamp=chinaStamp(Date.now()).slice(0,16),now=Date.parse(stamp+'+08:00'),due=[];
    for(const row of owner.plan.items()){
      if(row.done||row.state==='deleted'||row.state==='conflict'||row.project&&!owner.ai.index.allowed(row.project+'/示例.md'))continue;
      const event=row.kind==='event';let time;
      if(event){
        if(!row.start?.includes('T'))continue;
        const advance=(row.alarm??0)*60000,day=chinaStamp(now+advance).slice(0,10);
        const instance=zAgendaEntries(zAgenda([row]),day).find(v=>v.first===day);if(!instance)continue;
        time=Date.parse(day+'T'+instance.from.slice(0,5)+'+08:00')-advance;
      }else if(row.due&&row.dueTime)time=Date.parse(row.due+'T'+row.dueTime.slice(0,5)+'+08:00');
      if(time<=now&&now-time<300000)due.push({event,id:row.id+':'+time});
    }
    active=active.filter(h=>due.some(x=>x.id===h.id));
    const fresh=due.filter(h=>!seen.includes(h.id));
    if(!fresh.length){if(!active.length)dismiss();return}
    active=due.filter(h=>active.some(a=>a.id===h.id)||!seen.includes(h.id));
    if(!show())return;
    seen=seen.concat(fresh.map(h=>h.id)).slice(-100);
    try{owner.app.saveLocalStorage(key,seen)}catch{/* Session only */}
  };
  const clicked=()=>dismiss();entry.addEventListener('click',clicked,true);
  const unsubscribe=owner.plan.subscribe(check);doc.addEventListener('visibilitychange',check);view.root.addEventListener('scroll',hide);check();
  return {check,stop(){dismiss();unsubscribe();doc.removeEventListener('visibilitychange',check);entry.removeEventListener('click',clicked,true);view.root.removeEventListener('scroll',hide);ui.remove()}};
}
// Counts require the existing business grants. Local pace alone never exposes counts.
const zSceneSlots=[
  [5,'sleep','夜深了，还想和我聊聊吗？','把灵感留下，明天再继续。','有想记下来的灵感吗？','今天就到这里，也很好。'],
  [8,'wake','早呀，先给自己一点时间。','新的一天，想从哪里开始？','早安，今天有什么期待？','慢慢醒来，不用赶。'],
  [11,'curious','今天，最想做好哪件事？','来，挑一件小事开个头。','想把哪个念头变成行动？','先想一想，什么值得花时间？'],
  [14,'rest','午安，给自己留个空档。','到饭点了，记得好好吃饭。','歇一会儿，下午再继续。','抬头看看远处吧。'],
  [17,'focus','下午好，想一起理理思路吗？','卡住的话，换个角度试试？','伸个懒腰，喝口水吧。','把大事情拆成小步，怎么样？'],
  [19,'smile','傍晚了，今天有什么小收获？','忙了一天，给自己留点时间。','今天，有什么值得记下？','想和我说说今天的事吗？'],
  [23,'listen','晚上好，今天过得怎么样？','有想留给明天的事吗？','想聊点工作以外的事吗？','今晚，想记住哪个瞬间？'],
  [24,'drowsy','夜深了，明天再忙也不迟。','今晚就先到这里吧。','还有什么放不下的事吗？','我在呢，慢慢说。']
];
function zSceneBase(owner,now,turn,casual=false){
  const o=owner.options,stamp=chinaStamp(now),day=stamp.slice(0,10),hour=Number(stamp.slice(11,13));
  const index=zSceneSlots.findIndex(slot=>hour<slot[0]),slot=zSceneSlots[index];
  const date=new Date(day),weekday=date.getUTCDay(),seed=Math.floor(date.getTime()/86400000);
  const base={scope:'none',mood:slot[1],text:'',choices:[]};
  if(o.sceneQuiet||!o.sceneWords)return {...base,mood:o.sceneQuiet?'still':slot[1]};
  const cfg=owner.ai.config;
  const counts=cfg.enabled&&cfg.allowBusiness&&cfg.sceneCounts;
  if(!casual&&(counts||cfg.scenePace)&&hour>=6&&hour<23){
    let events=0,due=0,done=0;
    for(const item of owner.plan.items()){
      if(['deleted','conflict'].includes(item.state)||item.project&&!owner.ai.index.allowed(item.project+'/示例.md'))continue;
      if(item.kind==='todo'){
        if(!item.done&&item.due===day)due++;
        if(item.done&&Number.isFinite(item.completedAt)&&item.completedAt>0&&item.completedAt<8640000000000000-28800000&&chinaStamp(item.completedAt).startsWith(day))done++;
      }else if(item.kind==='event'&&item.start&&zEventRange(item,day,day).some(e=>e.start>stamp))events++;
    }
    if(!counts){
      const busy=events+due>=4;
      if(events||due||done){
        const lines=busy?['一件一件来，我在呢。','先松松肩膀，不急。','忙的时候，我就安静陪你。','喝一口水再继续吧。']:done&&!due&&!events?['辛苦啦，碰个杯！','给今天的自己点个赞。','我来撒一点小花。','一起伸个懒腰吧。']:['先做一件顺手的小事？','想让我在旁边陪着吗？','留一点空白给自己。','一起歇一小会儿吧。'];
        return {...base,pace:busy?'忙碌':'有安排',mood:busy?'focus':done&&!due&&!events?'joy':slot[1],text:lines[turn%4]};
      }
    }
    if(done&&(hour>=17||!due&&!events))return {scope:'business',pace:'收尾',mood:'joy',text:[`完成 ${done} 项啦，碰个杯？`,`今天已完成 ${done} 项待办，辛苦啦。`,`今天的 ${done} 项成果，想记下哪一件？`,`做完 ${done} 项，给自己放首歌吧。`][turn%4],choices:[['回顾今天','请根据今天完成的待办，帮我写一份简短回顾。'],['准备明天','请结合今天未完成的待办和明天的日程，帮我安排明天。']]};
    if(events||due){
      const busy=events+due>=4,info=events?`今天还有 ${events} 个日程`:`今天有 ${due} 项待办到期`;
      const lines=[events&&due?'日程和待办，先看看时间冲突？':info+'，先看哪一个？',info+'，一起理理？',busy?'今天事情不少，帮你挑出重点？':'想给今天的安排留点空档吗？',events?'下个日程前，想先准备什么？':'到期的待办，先拆哪一件？'];
      return {scope:'business',pace:busy?'忙碌':'有安排',mood:events?'curious':'focus',text:lines[turn%4],choices:[['安排今天','请结合今天的日程和今天到期的待办，帮我安排剩余时间。'],['找出重点','请按重要性和时间，挑出今天最需要关注的事项。']]};
    }
    base.pace='空闲';
  }
  let text=slot[2+(seed+index+(cfg.scenePet?turn:0))%4];
  if((!cfg.scenePet||turn%4===0)&&index===2&&weekday===1)text='新的一周，先做哪件事？';
  if((!cfg.scenePet||turn%4===0)&&index===4&&weekday===5)text='周末将至，有想收尾的事吗？';
  if((!cfg.scenePet||turn%4===0)&&index===2&&weekday===0)text='星期天，也可以慢一点。';
  if((!cfg.scenePet||turn%4===0)&&index===2&&weekday===6)text='周六早呀，想做点什么？';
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
const zPetWeather={
  rain:['小伞撑好了，出门记得带伞。','雨点在打拍子，我也跟着晃。','下雨啦，给鞋子挑条干路吧。'],
  snow:['有雪呀！我接住了一小片。','雪落得轻，出门慢慢走。','想给今天的雪起个名字吗？'],
  sun:['分你一小束阳光。','天气晴，去窗边伸个懒腰？','把阳光装进口袋，出发！'],
  cloud:['云有点多，我泡了杯热茶。','今天的云，像不像一团棉花？','要不要陪我看一会儿云？'],
  fog:['起雾啦，路上慢一点。','雾把远处的山藏起来了。','雾蒙蒙的，出门多留点时间。']
};
function zSceneMessage(owner,now=Date.now(),weather=''){
  const enabled=owner.ai.config.scenePet,turn=enabled?Math.floor(now/900000):1,msg=zSceneBase(owner,now,turn);
  if(!enabled)return msg;
  if(!msg.text)return msg;
  const hour=Number(chinaStamp(now).slice(11,13)),night=hour<6||hour>=19;
  msg.period=['深夜','清晨','上午','午间','下午','傍晚','晚上','深夜'][zSceneSlots.findIndex(s=>hour<s[0])];
  const sky=weather==='sun'&&night?'':weather;
  const resting=msg.mood==='rest'||msg.pace==='空闲'||(msg.pace!=='忙碌'&&turn%4===3);
  msg.prop=['rain','snow'].includes(sky)?sky:['sleep','drowsy'].includes(msg.mood)?'sleep':!night&&(sky==='sun'||msg.mood==='joy'||msg.mood==='smile')?'sun':resting?'cup':'';
  if(zPetWeather[sky]&&turn%3===0)Object.assign(msg,{text:zPetWeather[sky][Math.floor(turn/3)%3],scope:'none',choices:[['出门准备','针对你提到的天气，出门要注意什么？'],['找点乐趣','这种天气适合做点什么？']]});
  else if(msg.prop==='cup'&&turn%4===3&&msg.scope==='none')msg.text=['你喝什么？我今天选热茶。','偷偷歇两分钟，陪我喝一口？','我捧着杯子，听你慢慢说。'][Math.floor(turn/4)%3];
  return msg;
}
function zPetProp(svg,kind=''){
  if(svg.dataset.prop===kind)return;
  svg.dataset.prop=kind;svg.querySelector('.zh-pet-prop')?.remove();if(!kind)return;
  const node=(tag,attrs,parent)=>{const el=svg.ownerDocument.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);parent.append(el);return el};
  const g=node('g',{class:'zh-pet-prop',fill:'none','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':5},svg);
  const draw=(d,stroke,fill='none',motion='')=>node('path',{d,stroke,fill,class:motion},g);
  if(kind==='rain'){
    draw('M29 -30L13 40q-2 11 8 10','#43749c');
    draw('M-9 2Q4 -42 46 -22Q63 -15 64 14Q52 4 41 10Q30 0 17 6Q5 -4 -9 2Z','#39749b','#87d7ef');
    draw('M17 5Q22 -20 33 -25Q43 -13 41 9','#ebfbff');draw('M-5 15l-4 9M-9 39l-3 7M64 -18l-3 7','#68b9df','none','zh-pet-drop');
  }else if(kind==='cup'){
    draw('M30 65h9q13 1 7 12q-3 5-13 4','#b96b35');draw('M0 61H36L32 87Q18 95 5 87Z','#b96b35','#ffd499');draw('M6 67h23','#fff2d5');draw('M11 53q-6-6 0-13M24 52q-5-5 0-11','currentColor','none','zh-pet-steam');
  }else if(kind==='sun'){
    draw('M8 -13v-7M8 24v7M-10 5h-6M26 5h7M-5 -8l-5-5M21 -8l5-5M-5 18l-5 5M21 18l5 5','#efa137','none','zh-pet-rays');draw('M-4 5a12 12 0 1 0 24 0a12 12 0 1 0 -24 0','#f19c2b','#ffe18b');
  }else if(kind==='snow'){
    draw('M-3 17Q-2 0 19 1H79Q99 1 98 18L78 14Q72 25 63 14H32Q21 24 13 14Z','#78abcb','#f3fcff');draw('M13 -28v21M4 -23l18 11M4 -12l18-11M-8 33v12M-14 39h12','#85c9ef','none','zh-pet-drop');
  }else if(kind==='sleep')draw('M-5 4h15L-5 20h15M14 -20h19L14 -3h19','currentColor','none','zh-pet-steam');
}
// Round eyes cut through the ribbon; lids close over them in the same colour.
const zSceneEyes={
  round:'M33 27a5 6 0 1 0 10 0a5 6 0 1 0 -10 0 M57 27a5 6 0 1 0 10 0a5 6 0 1 0 -10 0',
  soft:'M33 29a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M57 29a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
  smile:'M31 30Q38 16 45 30Q45 36 41 32Q38 26 35 32Q31 36 31 30Z M55 30Q62 16 69 30Q69 36 65 32Q62 26 59 32Q55 36 55 30Z',
  rest:'M31 26Q38 32 45 26V31Q38 38 31 31Z M55 26Q62 32 69 26V31Q62 38 55 31Z'
};
function zBuddyMood(svg,mood){
  if(!svg||svg.dataset.mood===mood)return;
  svg.dataset.mood=mood;
  const eyes=['smile','joy','wake'].includes(mood)?'smile':['sleep','rest','drowsy'].includes(mood)?'rest':['concerned','focus','thinking'].includes(mood)?'soft':'round';
  svg.querySelector('path').setAttribute('d',zBuddyPath.split(' M33 ')[0]+' '+zSceneEyes[eyes]);
  if(!svg.querySelector('.zh-idea')){
    const spark=svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg','path');
    spark.setAttribute('class','zh-idea');spark.setAttribute('d','M94 -7Q95 6 106 7Q96 8 94 20Q92 8 82 7Q92 6 94 -7');svg.append(spark);
  }
}
function zBuddyFace(parent,mood='still'){
  const svg=zBrand(parent,true);zBuddyMood(svg,mood);return svg;
}
function zPetCity(v){
  if(!v||typeof v.name!=='string'||!v.name.trim()||!Number.isFinite(v.latitude)||Math.abs(v.latitude)>90||!Number.isFinite(v.longitude)||Math.abs(v.longitude)>180)return null;
  return Object.freeze({name:v.name.trim().slice(0,75),latitude:+v.latitude.toFixed(2),longitude:+v.longitude.toFixed(2)});
}
async function zPetFetch(url,controller){
  const timer=setTimeout(()=>controller.abort(),9000);
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('天气服务暂时不可用');
    return await response.json();
  }finally{clearTimeout(timer)}
}
function zPetSky(code){
  if(!Number.isInteger(code))return '';
  if([0,1].includes(code))return 'sun';
  if([2,3].includes(code))return 'cloud';
  if([45,48].includes(code))return 'fog';
  if([71,73,75,77,85,86].includes(code))return 'snow';
  return [51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code)?'rain':'';
}
// One cache per assistant, shared by panes. No note, history or memory retrieval.
class ZPetFeed{
  constructor(ai){this.ai=ai;this.sky='';this.lines=[];this.nextSky=0;this.nextAI=0}
  dispose(){this.stopped=true;this.weatherOp?.abort();this.modelOp?.abort()}
  refresh(){if(!this.stopped)for(const scene of this.ai.scenes)scene.paint()}
  async weather(city){
    const op=this.weatherOp=new AbortController();this.nextSky=Date.now()+1800000;
    try{
      const data=await zPetFetch(`https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&current=weather_code`,op);
      if(!op.signal.aborted)this.sky=zPetSky(data.current?.weather_code);
    }catch{this.sky=''}finally{this.weatherOp=null;this.refresh()}
  }
  async generate(c,context){
    const op=this.modelOp=new AbortController();this.nextAI=Date.now()+7200000;
    const timer=setTimeout(()=>op.abort(),20000);
    try{
      const text=await this.ai.provider.chat({...c,stream:false},[
        {role:'system',content:'你是住在山水画里的小知。结合时段写四个不同的轻松开场问题，每行一句，8至20字，纯文字，不编号。围绕新点子、兴趣、休息、当天收获等具体话题，让人能自然接话。不要揣测用户心情、编造具体事项、声称看见用户或完成操作。不要链接。'},
        {role:'user',content:context}
      ],{signal:op.signal});
      if(op.signal.aborted)return;
      const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(s=>/^[\u3400-\u9fff，。？！、…～“”‘’]{6,24}$/u.test(s));
      this.lines=[...new Set(lines)].slice(0,4);this.context=context;
    }catch{this.lines=[]}finally{clearTimeout(timer);this.modelOp=null;this.refresh()}
  }
  message(owner,visible){
    const now=Date.now(),c=this.ai.config,city=c.sceneCity;
    if(visible&&city&&!this.weatherOp&&now>=this.nextSky){this.sky='';this.weather(city)}
    const sky=city&&now<this.nextSky?this.sky:'';
    const msg=zSceneMessage(owner,now,sky);
    if(!c.sceneAI||!msg.text)return msg;
    const context=msg.period;
    if(visible&&!this.weatherOp&&!this.modelOp&&now>=this.nextAI)this.generate(c,context);
    if(this.context===context&&now<this.nextAI&&this.lines.length&&Math.floor(now/900000)%2===0&&!(sky&&Math.floor(now/900000)%3===0)){
      msg.text=this.lines[Math.floor(now/1800000)%this.lines.length];msg.scope='none';
      msg.choices=[['你先说说','这个话题挺有意思，你先分享一个想法吧。'],['举个例子','围绕刚才的话题，举个具体的例子吧。']];
    }
    return msg;
  }
}
function zTintBuddy(svg,peek=false){
  const make=(parent,name,attrs)=>{
    const el=svg.ownerDocument.createElementNS(svg.namespaceURI,name);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    parent.append(el);return el;
  };
  const id='zh-pet-'+crypto.randomUUID();
  const gradient=make(make(svg,'defs',{}),'linearGradient',{id,x1:0,y1:0,x2:0,y2:1});
  // Keep the face flat so the animated eyelids blend into the ribbon.
  make(gradient,'stop',{offset:'.4','stop-color':'currentColor'});
  make(gradient,'stop',{offset:'1',class:'zh-pet-tail'});
  const body=svg.querySelector('path');
  if(peek){
    // Reveal ink through the existing eye cutouts. The eyelids still blink over it.
    body.classList.add('zh-peek-ribbon');body.style.setProperty('--peek-ribbon',`url(#${id}) currentColor`);
    const eyes=make(svg,'g',{class:'zh-peek-eyes'});svg.insertBefore(eyes,body);
    for(const cx of [38,62]){
      make(eyes,'ellipse',{cx,cy:27,rx:8,ry:9,fill:'#183247'});
      make(eyes,'circle',{cx:cx-1.5,cy:24.8,r:1.85,fill:'#fffdf2',class:'zh-peek-light'});
    }
    make(svg,'path',{class:'zh-peek-shine',d:'M17 20Q18 15 25 15H41M24 84H49',fill:'none',stroke:'#fff','stroke-opacity':'.45','stroke-width':3.3,'stroke-linecap':'round'});
  }else body.setAttribute('fill',`url(#${id}) currentColor`);
  for(const cx of [27,73])make(svg,'ellipse',{class:'zh-pet-blush',cx,cy:34,rx:5.4,ry:3.3});
}
// Reconcile changes after the current plan notification, including changes in other panes.
function zQueueScenePaint(ai){
  if(ai.scenePaintQueued||ai.closed)return;
  ai.scenePaintQueued=true;
  queueMicrotask(()=>{
    ai.scenePaintQueued=false;if(ai.closed)return;
    for(const scene of ai.scenes)scene.paint();
    for(const chat of ai.panels)if(chat.topic?.voice&&!chat.topic.selected&&!chat.topic.allowed())chat.clearTopic();
  });
}
function zVoiceAwake(owner,now){
  const {config:c}=owner.ai,hour=Number(chinaStamp(now).slice(11,13));
  return c.sceneVoice&&c.scenePet&&c.sceneLevel!=='silent'&&hour>=7&&hour<22&&!owner.options.sceneQuiet&&owner.options.sceneWords;
}
function zVoicePool(owner,now){
  const {ai}=owner,c=ai.config;
  if(!zVoiceAwake(owner,now))return [];
  const items=zSceneCandidates(owner,now);
  let brief;
  if(c.briefEnabled)try{brief=owner.app.loadLocalStorage('zhixing-brief-v1')}catch{/* No shared brief state. */}
  const today=chinaStamp(now).slice(0,10);
  return items.filter(item=>{
    if(!c.sceneKinds.includes(item.kind))return false;
    if(item.scope!=='business'||brief?.day!==today)return true;
    if(brief.ignored||brief.until>now)return false;
    if(item.target&&!item.id.startsWith('conflict:')&&Array.isArray(brief.seen)&&brief.seen.includes(item.target.id+':'+item.target.time))return false;
    return true;
  });
}
function zVoiceMessage(owner,visible){
  const {ai}=owner,c=ai.config,now=Date.now(),stamp=chinaStamp(now);
  const idle={text:'',mood:'still',scope:'none',choices:[],quiet:true};
  if(!visible||!zVoiceAwake(owner,now))return idle;
  const items=zVoicePool(owner,now);
  const primary=zScenePick(ai,items,now);
  if(primary)return primary;
  items.length=0;
  const casual=c.sceneLevel!=='important'&&c.sceneStyle!=='quiet';
  if(casual){
    const available=kind=>c.sceneKinds.includes(kind)&&!zSceneSuppressed(ai,{id:'category',kind},now);
    const care=available('care'),weather=available('weather')&&c.sceneCity;
    const turn=Math.floor(now/900000),hour=Number(stamp.slice(11,13));
    if(care||weather){
      const feed=ai.pet??=new ZPetFeed(ai);
      if(weather&&!feed.weatherOp&&now>=feed.nextSky){feed.sky='';feed.weather(c.sceneCity)}
      const sky=weather&&now<feed.nextSky&&feed.sky;
      if(sky&&zPetWeather[sky]&&!(sky==='sun'&&(hour<6||hour>=19))){
        items.push({id:`sky:${stamp.slice(0,10)}:${sky}`,priority:5,kind:'weather',scope:'none',mood:'smile',prop:sky==='cloud'?'cup':sky==='fog'?'':sky,text:zPetWeather[sky][Math.floor(turn/3)%3],choices:[['出门准备','这种天气出门要注意什么？']]});
      }
      if(care){
        const period=['深夜','清晨','上午','午间','下午','傍晚','晚上','深夜'][zSceneSlots.findIndex(slot=>hour<slot[0])];
        const msg=zSceneBase(owner,now,turn,true);
        if(c.sceneAI&&!feed.weatherOp&&!feed.modelOp&&now>=feed.nextAI)feed.generate(c,period);
        if(c.sceneAI&&feed.context===period&&now<feed.nextAI&&feed.lines.length){
          msg.text=feed.lines[Math.floor(turn/2)%feed.lines.length];msg.choices=[['接着说','围绕这个话题，举个例子吧。']];
        }else if(c.sceneStyle==='pro')msg.text='要一起理理接下来的安排吗？';
        else if(c.sceneStyle==='play')msg.text=['我在山里等你，聊两句？','伸个懒腰，再出发？','来，跟小绸眨眨眼。'][turn%3];
        else if(c.sceneStyle==='warm')msg.text=['慢慢来，先做一件就好。','想歇会儿，还是一起想想？','我在这儿，想聊就来。'][turn%3];
        items.push({...msg,kind:'care',priority:5,id:`care:${stamp.slice(0,10)}:${period}`,prop:msg.mood==='rest'?'cup':''});
      }
    }
  }
  return zScenePick(ai,items,now)||idle;
}
function zVoiceOffer(scene,item){
  const {owner}=scene.view,{ai}=owner,c=ai.config,until=Date.now()+10*60000;
  const valid=()=>{
    const now=Date.now();
    if(ai.closed||c!==ai.config||!ai.scenes.has(scene)||!zVoiceAwake(owner,now)||now>=until||!c.sceneKinds.includes(item.kind))return false;
    if(zSceneSuppressed(ai,item,now))return false;
    if(item.priority===5)return true;
    return zVoicePool(owner,now).some(row=>row.kind===item.kind&&row.id===item.id&&row.target?.id===item.target?.id);
  };
  const handled=()=>{if(ai.config===c){zSceneReact(ai,item,'handled',Date.now());zQueueScenePaint(ai)}};
  const offer={text:item.text,scope:item.scope,mood:item.mood,choices:item.choices,valid,handled};
  if(item.target||item.kind==='knowledge'||(item.kind==='daily'||item.kind==='project')&&c.briefEnabled){
    offer.action=item.kind==='knowledge'?'核对线索':item.target?.name==='event'?'查看日程':item.target?'查看待办':'今日建议';
    offer.visit=()=>{
      if(!valid())return;
      if(item.kind==='knowledge')ai.editMemory();
      else if(item.target){
        const row=owner.plan.items().find(r=>r.id===item.target.id&&r.kind===item.target.name&&!r.done&&!['deleted','conflict'].includes(r.state));
        if(!row)return;
        ai.sheet?.close();owner.manage(item.target.time.slice(0,10),'','',row.id);
      }else{ai.sheet?.close();scene.view.showAssistant()}
      handled();
    };
  }
  return offer;
}
class ZScene{
  constructor(view,hero){
    this.view=view;this.hero=hero;
    view.date=add(hero,'div','zh-date');
    this.messageRow=add(hero,'div','zh-scene-message');
    this.face=zBuddyFace(this.messageRow);zTintBuddy(this.face);
    this.line=add(this.messageRow,'h1','zh-scene-line');
    this.invite=add(hero,'div','zh-invite');this.caption=add(this.invite,'span');
    const open=()=>{if(this.folded)return;if(!this.message)this.paint();
      if(this.localPlay){
        this.taps=(this.taps||0)+1;
        const reply=['我在呀，再碰一下？','嘿，接住一颗小星星！','你来了，我就醒啦。','要不要一起伸个懒腰？'][(this.taps-1)%4];
        this.line.textContent=reply;zBuddyMood(this.face,this.taps%2?'joy':'curious');
        this.hit.setAttribute('aria-label',reply+' · 碰碰小知');return;
      }
      const {text,scope,choices,mood,id}=this.message;
      const offer=id?zVoiceOffer(this,this.message):text?{text,scope,choices,mood}:undefined;
      if(offer?.valid&&!offer.valid()){this.paint();return}
      view.owner.ai.openChat({fullScreen:true,scene:offer})};
    this.hit=button(hero,'',open,'zh-scene-hit');hero.onclick=e=>{if(e.target===hero)open()};
    this.unbindFeedback=zBindSceneFeedback(this,()=>!this.folded&&this.message?.id?this.message:null,(item,action)=>{
      if(item.id!==this.message?.id||!view.owner.ai.config.sceneVoice)return;
      zSceneReact(view.owner.ai,item,action,Date.now());zQueueScenePaint(view.owner.ai);
    });
    this.compact=add(hero,'div','zh-mini-date');
    this.monthDay=add(this.compact,'span');this.weekday=add(this.compact,'span');
    this.toggle=button(hero,'',()=>this.toggleFold(),'zh-scene-toggle');
    zActionIcon(this.toggle,'M5 15l7-7 7 7');
    this.foldKey='zhixing-scene-fold-v1';
    let folded=false;
    try{folded=view.app.loadLocalStorage?.(this.foldKey)===true}catch{/* Default to the full banner when local storage is unavailable. */}
    this.setFold(folded,false);
    view.owner.ai.scenes.add(this);
    this.visibility=()=>this.paint();hero.ownerDocument.addEventListener('visibilitychange',this.visibility);
    const Observer=hero.ownerDocument.defaultView.IntersectionObserver;
    if(Observer){this.observer=new Observer(entries=>{this.visible=entries.at(-1).isIntersecting;this.paint()});this.observer.observe(hero)}
    else this.visible=true;
  }
  toggleFold(){
    const folded=!this.folded;
    try{this.view.app.saveLocalStorage(this.foldKey,folded)}catch{new Notice('知境状态未能保存，本次切换仍然有效。')}
    for(const scene of this.view.owner.ai.scenes)scene.setFold(folded,true);
  }
  setFold(folded,animate){
    const {hero,toggle}=this,win=hero.ownerDocument.defaultView;
    const start=hero.getBoundingClientRect().height;
    this.motion?.cancel();this.folded=folded;
    hero.classList.toggle('zh-collapsed',folded);this.hit.hidden=folded;
    toggle.title=folded?'展开知境':'收起知境';toggle.setAttribute('aria-label',toggle.title);
    toggle.setAttribute('aria-expanded',String(!folded));
    if(!animate)return;
    this.paint();
    if(!start||win.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const end=hero.getBoundingClientRect().height;
    this.motion=hero.animate([{height:start+'px',minHeight:0},{height:end+'px',minHeight:0}],{duration:260,easing:'cubic-bezier(.22,.75,.25,1)'});
    for(const node of folded?[this.compact]:[this.view.date,this.messageRow,this.invite])node.animate([{opacity:0},{opacity:1}],{duration:220});
  }
  paint(){
    const owner=this.view.owner,{ai,options:o}=owner;if(ai.closed||!ai.scenes.has(this))return;
    if((ai.config.sceneVoice&&!zVoiceAwake(owner,Date.now()))||![...ai.scenes].some(s=>!s.folded&&s.visible&&s.hero.isConnected&&!s.hero.ownerDocument.hidden&&!s.view.owner.options.sceneQuiet&&s.view.owner.options.sceneWords)){
      ai.pet?.modelOp?.abort();ai.pet?.weatherOp?.abort();
    }
    if(this.folded){
      this.message=null;this.line.textContent='';
      const now=new Date(),zone={timeZone:'Asia/Shanghai'};
      this.monthDay.textContent=now.toLocaleDateString('zh-CN',{...zone,month:'long',day:'numeric'});
      this.weekday.textContent=now.toLocaleDateString('zh-CN',{...zone,weekday:'long'});return;
    }
    const active=!o.sceneQuiet&&o.sceneWords&&(ai.config.sceneCity||ai.config.sceneAI);
    const visible=this.visible&&!this.hero.ownerDocument.hidden&&this.hero.isConnected;
    const msg=this.message=ai.config.sceneVoice?zVoiceMessage(owner,visible):active?(ai.pet??=new ZPetFeed(ai)).message(owner,visible):zSceneMessage(owner);
    this.hero.dataset.mood=msg.mood;
    this.line.textContent=msg.text;this.line.hidden=!msg.text;
    this.invite.hidden=o.sceneQuiet||!!msg.quiet;this.messageRow.hidden=o.sceneQuiet;this.face.style.display=o.sceneFace?'':'none';
    zBuddyMood(this.face,msg.mood);zPetProp(this.face,msg.prop);
    this.caption.textContent=(msg.scope==='business'?(msg.mood==='joy'?'一起回顾一下':'看看今天的安排'):'聊一聊')+'  ›';
    this.localPlay=ai.config.scenePet&&!ai.config.enabled&&!o.sceneQuiet&&!!msg.text;
    if(this.localPlay)this.caption.textContent='碰一碰  ›';
    else if(msg.caption)this.caption.textContent=msg.caption+'  ›';
    this.hit.title=msg.id?'点击接着聊 · 长按或右键调整话题':'';
    this.hit.setAttribute('aria-label',[msg.text,this.localPlay?'碰碰小知':'打开小知对话'].filter(Boolean).join(' · '));
  }
  dispose(){
    this.unbindFeedback?.();this.hero.onclick=null;
    this.motion?.cancel();
    this.observer?.disconnect();this.hero.ownerDocument.removeEventListener('visibilitychange',this.visibility);
    const ai=this.view.owner.ai;ai.scenes.delete(this);if(!ai.scenes.size){ai.pet?.weatherOp?.abort();ai.pet?.modelOp?.abort()}
  }
}
