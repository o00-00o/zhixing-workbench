async function zCreateNote(vault,folder,name,body){
  let dir=vault.getAbstractFileByPath(folder);
  if(!dir){
    try{dir=await vault.createFolder(folder)}catch(error){
      dir=vault.getAbstractFileByPath(folder);if(!dir)throw error;
    }
  }
  if(!Array.isArray(dir.children))throw Error(`${folder} 不是可用的文件夹`);
  for(let n=1;n<=1000;n++){
    const path=`${folder}/${name}${n===1?'':'-'+n}.md`;
    if(vault.getAbstractFileByPath(path))continue;
    try{return await vault.create(path,body)}catch(error){
      if(!vault.getAbstractFileByPath(path))throw error;
    }
  }
  throw Error('同名笔记过多，请检查目录');
}
// Keep a specifically selected date; only today's next half hour may cross midnight.
function zEventStartAt(day,now=Date.now()){
  const slot=1800000,next=chinaStamp((Math.floor(now/slot)+1)*slot);
  return day===chinaStamp(now).slice(0,10)?next:day+next.slice(10);
}
// Keep the original form controls as the source of truth for validation and storage.
function zPlanPickers(form,inputs){
  const {start,end,due,dueTime,repeatUntil}=inputs,doc=form.ownerDocument;
  const today=()=>chinaStamp(Date.now()).slice(0,10),two=n=>String(n).padStart(2,'0');
  const iso=date=>date.toISOString().slice(0,10),week='日一二三四五六';
  const rows=[];
  function choose(anchor,label,value,time,clearable,min,save){
    const pop=add(form.parentElement,'dialog','zp-choose');pop.setAttribute('aria-label',label);
    const bar=add(pop,'div','zp-choose-bar');add(bar,'strong','',label);
    button(bar,'取消',()=>pop.close());
    const apply=v=>{save(v);sync();pop.close()};
    pop.onclose=()=>{pop.remove();if(anchor.isConnected&&!anchor.disabled)anchor.focus({preventScroll:true})};
    pop.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();pop.close()}};
    pop.addEventListener('click',e=>{if(e.target!==pop)return;const r=pop.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)pop.close()});
    if(time){
      const initial=value||zEventStartAt(today()).slice(11);
      const fields=add(pop,'div','zp-digits');
      const number=(v,name,max)=>{
        const el=add(fields,'input');el.type='text';el.inputMode='numeric';el.maxLength=2;el.value=v;el.autocomplete='off';el.setAttribute('aria-label',name);
        el.onfocus=()=>el.select();el.oninput=()=>{el.value=el.value.replace(/\D/g,'');update()};
        el.onblur=()=>{if(el.value&&+el.value<=max)el.value=two(+el.value)};return el;
      };
      const hour=number(initial.slice(0,2),'小时',23);add(fields,'span','',':');const minute=number(initial.slice(3,5),'分钟',59);
      const grids=[];
      for(const [name,el,n,step] of [['小时',hour,24,1],['分钟',minute,60,5]]){
        add(pop,'small','',name);const grid=add(pop,'div','zp-num-grid');grids.push([grid,el]);
        for(let i=0;i<n;i+=step)button(grid,two(i),()=>{el.value=two(i);update()}).dataset.number=i;
      }
      const foot=add(pop,'div','zp-choose-foot');
      if(clearable)button(foot,'清除时间',()=>apply(''));
      const confirm=button(foot,'确定',()=>apply(two(+hour.value)+':'+two(+minute.value)),'mod-cta');
      function update(){
        confirm.disabled=!hour.value||!minute.value||+hour.value>23||+minute.value>59;
        for(const [grid,el] of grids)for(const b of grid.children)b.setAttribute('aria-pressed',String(!!el.value&&+b.dataset.number===+el.value));
      }
      for(const el of [hour,minute])el.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();confirm.click()}};
      update();
    }else{
      const base=value||(!min||min<today()?today():min);const month=new Date(base.slice(0,7)+'-01T00:00:00Z');
      const nav=add(pop,'div','zp-month-nav'),prev=button(nav,'‹',()=>shift(-1)),caption=add(nav,'strong'),next=button(nav,'›',()=>shift(1));
      prev.setAttribute('aria-label','上个月');next.setAttribute('aria-label','下个月');
      const grid=add(pop,'div','zp-month-grid');
      const shift=offset=>{month.setUTCMonth(month.getUTCMonth()+offset);paint()};
      function paint(){
        const y=month.getUTCFullYear(),m=month.getUTCMonth();caption.textContent=`${y} 年 ${m+1} 月`;
        prev.disabled=y<=1&&m===0;next.disabled=y>=9999&&m===11;
        grid.replaceChildren();for(const w of '一二三四五六日')add(grid,'small','',w);
        for(let i=0;i<(month.getUTCDay()+6)%7;i++)add(grid,'span');
        const date=new Date(month);
        while(date.getUTCMonth()===m){
          const day=iso(date),b=button(grid,String(date.getUTCDate()),()=>apply(day));b.dataset.day=day;b.disabled=!!min&&day<min;
          b.setAttribute('aria-label',day);b.setAttribute('aria-pressed',String(value===day));if(day===today())b.setAttribute('aria-current','date');
          date.setUTCDate(date.getUTCDate()+1);
        }
      }
      paint();const foot=add(pop,'div','zp-choose-foot');
      for(const [text,day] of [['今天',today()],['明天',ZIcal.shift(today(),1440)]])button(foot,text,()=>apply(day)).disabled=!!min&&day<min;
      if(clearable)button(foot,'清除日期',()=>apply(''));
    }
    pop.showModal();
  }
  function row(label,date,clock){
    const wrap=add(date.parentElement.parentElement,'div','zp-when');date.parentElement.before(wrap);
    for(const el of new Set([date,clock]))if(el)el.parentElement.hidden=true;
    if(date!==due)add(wrap,'span','',label);
    const change=(el,v)=>{el.value=v;el.onchange?.()};
    const day=button(wrap,'',()=>choose(day,label+'日期',date.value.slice(0,10),false,date===due||date===repeatUntil,date.min,v=>change(date,v+(date.type==='datetime-local'?date.value.slice(10):''))));
    day.dataset.pick=date.name;
    const time=clock&&button(wrap,'',()=>choose(time,label+'时间',clock===date?date.value.slice(11):clock.value,true,clock===dueTime,'',v=>{
      if(clock===dueTime&&!date.value)change(date,today());
      change(clock,clock===date?date.value.slice(0,10)+'T'+v:v);
    }));
    if(time)time.dataset.pick=clock===date?clock.name+'Time':clock.name;
    rows.push(()=>{
      wrap.hidden=date.disabled;const d=date.value.slice(0,10);
      const text=!d?'选择日期':d===today()?'今天':d===ZIcal.shift(today(),1440)?'明天':(d.slice(0,4)===today().slice(0,4)?d.slice(5):d).replaceAll('-','/');
      day.textContent=text+(d?' 周'+week[new Date(d).getUTCDay()]:'');day.setAttribute('aria-label',label+'日期 '+(d||'未设置'));
      if(time){time.hidden=clock===date&&date.type==='date';time.textContent=(clock===date?date.value.slice(11):clock.value)||'设时间';time.setAttribute('aria-label',label+'时间 '+time.textContent)}
    });
  }
  if(start){row('开始',start,start);row('结束',end,end);row('重复至',repeatUntil)}else row('截止',due,dueTime);
  const note=add(form.querySelector('.zp-times'),'small','zp-span-note');note.setAttribute('aria-live','polite');
  function sync(){
    for(const fn of rows)fn();
    if(start){
      const n=(end.valueAsNumber-start.valueAsNumber)/60000;
       const a=start.value.slice(0,10),b=end.value.slice(0,10),span=a&&b&&a!==b?`跨日 · ${a.replaceAll('-','/')} 至 ${b.replaceAll('-','/')} · `:'';
       note.textContent=start.type==='date'?(n<0?'结束日期不能早于开始日期':`全天 · 共 ${1+n/1440} 天`):n<=0?'结束时间须晚于开始时间':span+`时长 ${Math.floor(n/60)?Math.floor(n/60)+' 小时 ':''}${n%60?n%60+' 分钟':''}`;
    }else note.textContent=!due.value?'未设截止日期 · 直接选时间默认今天':dueTime.value?`${due.value.replaceAll('-','/')} ${dueTime.value} 截止`:'仅设日期，不指定时间';
    if(repeatUntil)repeatUntil.parentElement.hidden=true;
  }
  form.addEventListener('change',sync);form.addEventListener('click',sync);sync();
}
class ZPlanner extends Modal {
  constructor(owner,date='',project='',createKind='',openId='',marksOnly=false){
    super(owner.app);this.plan=owner.plan;this.date=date;this.project=project;
    this.projects=owner.options?.projects||[];
    this.owner=owner;this.createKind=createKind;this.openId=openId;this.marksOnly=marksOnly;
  }
  onOpen(){
    this.themeHost=this.modalEl||this.contentEl;
    this.themeHost.classList.add('zh-theme-'+zThemeKey(this.owner.options.theme),'zp-themed');
    this.panel=add(this.contentEl,'div','zx-planner');
    this.status=add(this.panel,'div','zp-info');this.status.setAttribute('role','status');
    this.body=add(this.panel,'div');
    this.unsubscribe=this.plan.subscribe(()=>{
      this.status.textContent=this.plan.status;
      if(!this.editing&&!this.busy)this.list();
    });
    if(this.createKind){this.edit({kind:this.createKind});return}
    this.list();
  }
  onClose(){this.stopFit?.();this.unsubscribe?.();this.themeHost?.classList.remove(...zThemeClasses,'zp-themed');this.contentEl.replaceChildren();this.panel=null}
  fitEditor(){
    this.stopFit?.();
    const doc=this.contentEl.ownerDocument,win=doc.defaultView,vv=win.visualViewport,host=this.modalEl||this.contentEl;
    let frame;
    const fit=()=>{
      const mobile=Platform.isMobile||win.innerWidth<=680;
      const h=Math.max(1,Math.floor(vv?.height||win.innerHeight)),top=vv?.offsetTop||0;
      host.classList.toggle('zp-fit-mobile',mobile);host.classList.toggle('zp-fit-short',h<480);
      host.style.setProperty('--zp-visible',h+'px');host.style.setProperty('--zp-top',top+'px');
      win.cancelAnimationFrame(frame);frame=win.requestAnimationFrame(()=>{
        const fallback=this.body.querySelector('.zp-editor-close');
        if(fallback){
          const shell=host.closest('.modal-container')||host;
          const buttons=shell.querySelectorAll('.modal-close-button,.modal-nav-action.mod-close,.modal-header :is([aria-label="关闭"],[aria-label="Close"],.lucide-x),.modal-nav-action .lucide-x');
          fallback.hidden=mobile&&Array.from(buttons).some(el=>!this.body.contains(el)&&el.getClientRects().length&&win.getComputedStyle(el).visibility==='visible');
        }
        const active=doc.activeElement,fields=this.body.querySelector('.zp-fields');
        if(!fields?.contains(active))return;
        const r=active.getBoundingClientRect(),bounds=fields.getBoundingClientRect();
        if(r.bottom>bounds.bottom-6)fields.scrollTop+=r.bottom-bounds.bottom+6;
        else if(r.top<bounds.top+6)fields.scrollTop+=r.top-bounds.top-6;
      });
    };
    fit();win.addEventListener('resize',fit);vv?.addEventListener('resize',fit);vv?.addEventListener('scroll',fit);host.addEventListener('focusin',fit);
    this.stopFit=()=>{
      win.cancelAnimationFrame(frame);win.removeEventListener('resize',fit);vv?.removeEventListener('resize',fit);vv?.removeEventListener('scroll',fit);host.removeEventListener('focusin',fit);
      host.classList.remove('zp-fit-mobile','zp-fit-short');host.style.removeProperty('--zp-visible');host.style.removeProperty('--zp-top');this.stopFit=null;
    };
  }
  finish(){
    if(this.openId||this.createKind)this.close();else this.list();
  }
  async run(action){
    if(this.busy)return;
    this.busy=true;this.body.inert=true;
    try{
      await action();
      if(this.panel)this.finish();
    }catch(error){
      new Notice(error.message||String(error));
      if(this.panel&&!this.editing)this.list();
    }
    finally{
      this.busy=false;this.body.inert=false;
      if(this.panel)this.status.textContent=this.plan.status;
    }
  }
  projectOptions(select,selected,empty,extra=[]){
    if(empty)add(select,'option','',empty).value='';
    for(const path of new Set([...this.projects,...extra,selected]))if(path)add(select,'option','',path).value=path;
    select.value=selected||'';
  }
  list(){
    this.stopFit?.();
    this.modalEl?.classList.remove('zp-editor-modal');
    this.panel.prepend(this.status);
    this.body.classList.remove('zp-editor','zp-event-editor','zp-task-editor','zp-preview');
    this.editing=false;this.body.replaceChildren();this.status.textContent=this.plan.status;
    const all=this.plan.items();
    if(this.openId){
      const item=all.find(x=>x.id===this.openId);
      if(!item){new Notice('记录已不存在，请刷新后重试。');this.close();return}
      if(item.state==='deleted'||(!this.marksOnly&&item.readonly)){
        this.editorHeading(item,false,true);
        const fields=add(this.body,'div','zp-fields');
        this.row(item,item,fields);fields.append(this.status);this.fitEditor();
      }
      else this.edit(item,this.marksOnly);
      return;
    }
    const bar=add(this.body,'div','zp-bar');
    if(!this.project){
      add(bar,'h2','','回收站');
      const issue=i=>i.state==='deleted';
      const issues=all.filter(issue);
      if(!issues.length)add(this.body,'p','zp-info','回收站为空。');
      for(const item of issues)this.row(item);
      const toggle=button(this.body,this.showCompleted?'收起已完成待办':'查看已完成待办',()=>{
        this.showCompleted=!this.showCompleted;this.list();
      },'zp-completed');
      toggle.setAttribute('aria-expanded',String(!!this.showCompleted));
      if(this.showCompleted){
        const completed=all.filter(i=>i.kind==='todo'&&i.done&&!issue(i));
        if(!completed.length)add(this.body,'p','zp-info','暂无已完成待办。');
        for(const item of completed)this.row(item);
      }
      return;
    }
    add(bar,'h2','','项目日程与待办');
    const filter=add(this.body,'div','zp-bar');
    const date=add(filter,'input');date.type='date';date.value=this.date;date.setAttribute('aria-label','按日期筛选');
    date.onchange=()=>{this.date=date.value;this.list()};
    button(filter,'今天',()=>{this.date=chinaStamp(Date.now()).slice(0,10);this.list()});
    button(filter,'全部日期',()=>{this.date='';this.list()});
    const project=add(filter,'select','zp-project-filter');
    project.setAttribute('aria-label','按项目文件夹筛选');
    this.projectOptions(project,this.project,null,all.map(i=>i.project));
    project.onchange=()=>{this.project=project.value;this.list()};
    const day=this.date,items=all.flatMap(i=>{
      if(i.state==='deleted'||i.project!==this.project)return [];
      if(!day)return [i];
      if(i.kind==='todo')return i.due===day?[i]:[];
      return zEventRange(i,day,day);
    });
    const when=i=>i.start||i.due||'9999';
    items.sort((a,b)=>when(a).localeCompare(when(b)));
    add(filter,'span','zp-info',`${items.length} 项 · 北京时间`);
    if(!items.length)add(this.body,'p','zp-info',day?'当天没有安排。无截止日期的待办请查看「全部日期」。':'暂无日程或待办。');
    const originals=new Map(all.map(i=>[i.id,i]));
    for(const item of items)this.row(originals.get(item.id),item);
  }
  row(item,occurrence=item,parent=this.body){
    const row=add(parent,'article','zp-row'),todo=item.kind==='todo';
    const state={local:'本地',deleted:'已删除'};
    const heading=add(row,'strong','',item.title||'未命名');
    if(item.done)heading.className='zp-done';
    const marks=add(row,'div','zp-marks');
    if(item.important)add(marks,'span','zp-important','重要');
    if(todo&&item.urgent)add(marks,'span','zp-urgent','紧急');
    if(item.project)add(marks,'span','zp-project',item.project);
    const time=todo?(item.due?[item.due,item.dueTime,'截止'].filter(Boolean).join(' '):'无截止日期'):zEventCardTime(occurrence.start,occurrence.end)+(item.repeat?' · 重复':'');
    add(row,'div','zp-info',[todo?'待办':'日程',zCalendarName(this.plan.config,item.calendar),time,item.status,item.board,item.readonly?'只读':state[item.state]].filter(Boolean).join(' · '));
    if(item.location)add(row,'div','zp-info',item.location);
    if(item.notes)add(row,'div','zp-notes',item.notes);
    const bar=add(row,'div','zp-bar');
    if(item.state==='deleted'){
      button(bar,'恢复',()=>this.run(()=>this.plan.restore(item)));return;
    }
    button(bar,'本机标记',()=>this.edit(item,true));
    if(!item.readonly){
      if(todo)button(bar,item.done?'取消完成':'完成',()=>this.run(()=>this.plan.save({...item,done:!item.done})));
      button(bar,'编辑',()=>this.edit(item));
    }
    if(this.plan.canRemove(item))button(bar,'删除',()=>{
      this.confirm(bar,item.repeat?'确认删除整组日程':'确认删除',()=>this.plan.remove(item));
      add(bar,'small','','移入本机回收站，可恢复。');
    });
  }
  confirm(bar,label,action){
    bar.replaceChildren();button(bar,'取消',()=>this.list());button(bar,label,()=>this.run(action),'mod-warning');
  }
  editorHeading(item,marksOnly,preview=false){
    const event=item.kind==='event',kind=event?'日程':'待办';
    this.body.classList.toggle('zp-preview',preview);
    this.body.classList.add('zp-editor');
    this.modalEl?.classList.add('zp-editor-modal');
    this.body.classList.toggle('zp-event-editor',event&&!marksOnly);
    this.body.classList.toggle('zp-task-editor',!event&&!marksOnly);
    const heading=add(this.body,'h2','',marksOnly?'本机标记':preview?kind+'详情':(item.id?'编辑':'新增')+kind);
    if(!marksOnly){
      zActionIcon(heading,event?'M3 6h18v15H3ZM7 3v5m10-5v5M3 11h18M8 15h3':'M4 4h16v16H4ZM8 12l3 3 5-6');
    }
    const close=button(heading,'',()=>this.finish(),'zp-editor-close');close.hidden=true;
    close.setAttribute('aria-label','关闭');zActionIcon(close,'M6 6l12 12M18 6 6 18');
  }
  edit(item,marksOnly=false){
    this.editing=true;this.body.replaceChildren();this.editorHeading(item,marksOnly);
    const event=item.kind==='event',day=item.start?.slice(0,10)||(this.createKind==='event'&&this.date)||chinaStamp(Date.now()).slice(0,10);
    const form=add(this.body,'form','zp-form');
    let section=form;
    function field(name,label,type,value){
      const wrap=add(section,'label',type==='checkbox'?'zp-check':'');
      add(wrap,'span','',label);
      const el=add(wrap,['select','textarea'].includes(type)?type:'input');el.name=name;
      if(el.tagName==='INPUT')el.type=type;
      if(type==='checkbox'){el.checked=!!value;el.setAttribute('role','switch')}else el.value=value??'';
      return el;
    }
    const markFields=primaryImportant=>{
      const project=field('project','项目文件夹','select');
      this.projectOptions(project,item.id?item.project:this.project,'不关联项目');
      if(event){
        const important=primaryImportant||field('important','重要','checkbox',item.important);
        return ()=>({project:project.value,important:important.checked});
      }
      const labels=section;section=add(labels,'div','zp-flags');
      const important=primaryImportant||field('important','重要','checkbox',item.important);
      const urgent=field('urgent','紧急','checkbox',item.urgent);
      section=labels;
      return ()=>({project:project.value,important:important.checked,urgent:urgent.checked});
    };
    const actions=()=>{
      const fields=[...form.children];
      add(form,'div','zp-fields').append(...fields,this.status);
      const bar=add(form,'div','zp-bar');
      button(bar,'取消',()=>this.finish());
      const save=add(bar,'button','mod-cta','保存');save.type='submit';
      this.fitEditor();
    };
    if(marksOnly){
      add(form,'strong','zp-record-name',item.title||'未命名');
      const metadata=markFields();actions();
      form.onsubmit=e=>{e.preventDefault();this.run(()=>this.plan.mark({...item,...metadata()}))};
      this.panel.scrollTop=0;return;
    }
    if(event){
      const group=add(form,'div','zp-category-row');group.setAttribute('role','radiogroup');group.setAttribute('aria-label','类别');
      add(group,'span','','类别');const cards=add(group,'div','zp-category-cards');
      const choices=[...zEventCategories(this.plan.config)];
      if(item.calendar&&!choices.some(c=>c.id===item.calendar))choices.push({id:item.calendar,name:zCalendarName(this.plan.config,item.calendar),color:zCalendarColor(this.plan.config,item.calendar)});
      const preferred=this.owner.options.defaultCalendar;
      const selected=item.calendar||(choices.some(c=>c.id===preferred)?preferred:'personal');
      for(const c of choices){
        const card=add(cards,'label','zp-category-card');card.style.setProperty('--category-color',c.color);
        const radio=add(card,'input');radio.type='radio';radio.name='calendar';radio.value=c.id;radio.required=true;radio.checked=c.id===selected;
        add(card,'span','',c.name);
      }
      if(!cards.querySelector(':checked')&&cards.querySelector('input'))cards.querySelector('input').checked=true;
    }
    const title=field('title','标题','text',item.title);title.required=true;
    title.placeholder=event?'日程名称':'要完成什么？';
    title.parentElement.classList.add('zp-title-field');form.prepend(title.parentElement);
    let start,end,due,dueTime,taskStatus,board,location,important,repeat,repeatUntil,repeatFields;
    const timeRow=add(form,'div','zp-time-row'),caption=add(timeRow,'div','zp-time-header');
    add(caption,'span','',event?'时间':'截止时间');
    const times=add(timeRow,'div',event?'zp-times':'zp-times zp-deadline');
    times.setAttribute('role','group');times.setAttribute('aria-label',caption.textContent+'（北京时间）');
    const presets=add(times,'div','zp-presets');
    if(event){
      section=presets;
      const all=field('allDay','全天','checkbox',item.start?.length===10);
      all.parentElement.classList.add('zp-all-day');section=form;
      important=field('important','重要','checkbox',item.important);important.parentElement.classList.add('zp-importance');
      section=times;
      const type=all.checked?'date':'datetime-local';
      const initial=item.start||zEventStartAt(day);
      const last=all.checked?(item.end>initial?ZIcal.shift(item.end,-1440):initial):item.end||ZIcal.shift(initial,60);
      start=field('start','开始',type,initial);end=field('end','结束',type,last);
      start.required=end.required=true;
      const elapsed=()=>end.valueAsNumber-start.valueAsNumber;
      let duration=elapsed(),clocks=['09:00','10:00'];
      const refresh=()=>{
        if(repeatUntil)repeatUntil.min=start.value.slice(0,10);
        end.min=all.checked?start.value:'';
        for(const b of presets.querySelectorAll('button')){
          b.disabled=!start.value;
          b.setAttribute('aria-pressed',String(!all.checked&&elapsed()===Number(b.dataset.ms)));
        }
        if(elapsed()>0||all.checked&&elapsed()===0)duration=elapsed();
      };
      for(const minutes of [30,60,90]){
        const b=button(presets,minutes+'分钟',()=>{
          if(all.checked){all.checked=false;all.onchange()}
          end.valueAsNumber=start.valueAsNumber+minutes*60000;refresh();
        });
        b.dataset.ms=String(minutes*60000);
      }
      presets.append(all.parentElement);
      start.onchange=()=>{
        if(start.value&&duration>=0)end.valueAsNumber=start.valueAsNumber+duration;
        refresh();
      };
      end.onchange=refresh;refresh();
      all.onchange=()=>{
        const a=start.value.slice(0,10)||day,b=end.value.slice(0,10)||a;
        if(all.checked)clocks=[start.value.slice(11)||'09:00',end.value.slice(11)||'10:00'];
        start.type=end.type=all.checked?'date':'datetime-local';
        start.value=all.checked?a:a+'T'+clocks[0];
        if(all.checked){
          end.value=b>a&&clocks[1]==='00:00'?ZIcal.shift(b,-1440):b<a?a:b;
        }else{
          const endDay=clocks[1]==='00:00'?ZIcal.shift(b,1440):b;
          end.value=endDay+'T'+clocks[1];
          if(end.value<=start.value)end.value=ZIcal.shift(a,1440)+'T'+clocks[1];
        }
        duration=elapsed();
        refresh();
      };
      section=repeatFields=add(form,'div','zp-repeat-fields');
      repeat=field('repeat','重复','select');
      for(const [value,label] of [['','不重复'],['daily','每天'],['weekly','每周'],['monthly','每月'],['yearly','每年']])add(repeat,'option','',label).value=value;
      repeat.value=item.repeat||'';
      repeatUntil=field('repeatUntil','重复至','date',item.repeatUntil);repeatUntil.min=start.value.slice(0,10);
      const hint=add(section,'small','zp-repeat-hint');hint.setAttribute('aria-live','polite');
      repeat.onchange=()=>{
        repeatUntil.parentElement.hidden=repeatUntil.disabled=!repeat.value;
        hint.hidden=!repeat.value&&!item.repeat;
        hint.textContent=(item.id&&item.repeat?'编辑将应用于整组日程。':'')+(repeat.value?'结束日期包含当天，留空则一直重复。':'');
      };
      repeat.onchange();
    }else{
      section=times;
      due=field('due','日期','date',item.due??this.date);
      dueTime=field('dueTime','时间','time',item.dueTime);
      const days=presets;
      section=add(form,'div','zp-task-state');
      taskStatus=field('status','进度','select');
      for(const value of zPlanStates)add(taskStatus,'option','',value).value=value;
      taskStatus.value=item.status||(item.done?'已完成':'待处理');
      board=field('board','看板','text',item.board);board.placeholder='可选';
      const today=chinaStamp(Date.now()).slice(0,10);
      due.onchange=()=>{dueTime.disabled=!due.value;if(!due.value)dueTime.value='';for(const b of days.children)b.setAttribute('aria-pressed',String(b.dataset.day===due.value))};
      for(const [label,value] of [['今天',today],['明天',new Date(Date.parse(today)+86400000).toISOString().slice(0,10)],['无截止','']]){
        button(days,label,()=>{due.value=value;due.onchange()}).dataset.day=value;
      }
      due.onchange();
    }
    const initialNotes=item.id?item.notes:zTemplateText(this.owner,item.kind,{title:'',project:this.project})||'';
    let notes;
    const more=add(form,'details','zp-more');
    zActionIcon(add(more,'summary','',event?'重复、地点与备注':'备注'),'M6 9l6 6 6-6');
    section=add(more,'div','zp-extra');
    if(event){
      section.append(repeatFields);repeatUntil.oninvalid=e=>{e.preventDefault();more.open=true;repeatFields.querySelector('[data-pick=repeatUntil]')?.focus();new Notice('重复截止日期不能早于开始日期')};
      location=field('location','地点','text',item.location);
      notes=field('notes','备注','textarea',initialNotes);
      if(item.repeat||item.location)more.open=true;
    }
    if(!event)notes=field('notes','备注','textarea',initialNotes);
    if(initialNotes)more.open=true;
    const metadata=markFields(important);section=form;
    if(!event){
      const options=add(form,'datalist');options.id='zx-boards-'+crypto.randomUUID();board.setAttribute('list',options.id);
      const refreshBoards=()=>{
        options.replaceChildren();const project=form.elements.project.value;
        if(project)for(const label of this.plan.boardLayout(project).labels)if(label)add(options,'option').value=label;
      };
      form.elements.project.addEventListener('change',refreshBoards);refreshBoards();
    }
    if(!event)form.querySelector('.zp-task-state').before(form.querySelector('.zp-flags'),taskStatus.parentElement);
    let lastTemplate=notes.value;
    const syncDraft=()=>{
      if(item.id||notes.value!==lastTemplate)return;
      notes.value=zTemplateText(this.owner,item.kind,{title:title.value.trim(),project:form.elements.project.value});
      lastTemplate=notes.value;
    };
    if(!item.id){title.addEventListener('input',syncDraft);form.elements.project.addEventListener('change',syncDraft)}
    const destination=()=>event?form.elements.calendar.value:'inbox';
    const projectRow=form.elements.project.parentElement;projectRow.firstElementChild.textContent='项目';
    if(event)more.before(projectRow);else board.parentElement.before(projectRow);
    zPlanPickers(form,{start,end,due,dueTime,repeatUntil});
    actions();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!title.value.trim())return new Notice('请填写标题');
      const allDay=event&&start.type==='date';
      if(event&&(allDay?end.value<start.value:end.value<=start.value))return new Notice(allDay?'结束日期不能早于开始日期':'结束时间必须晚于开始时间');
      if(event&&repeat.value&&repeatUntil.value&&repeatUntil.value<start.value.slice(0,10))return new Notice('重复截止日期不能早于开始日期');
      syncDraft();
      const data={...item,...metadata(),title:title.value.trim(),calendar:destination(),notes:notes.value};
      if(event)Object.assign(data,{start:start.value,end:allDay?ZIcal.shift(end.value,1440):end.value,repeat:repeat.value,repeatUntil:repeat.value?repeatUntil.value:'',location:location.value});
      else Object.assign(data,{due:due.value,dueTime:due.value?dueTime.value:'',status:taskStatus.value,done:taskStatus.value==='已完成',board:board.value.trim()});
      this.run(()=>this.plan.save(data));
    };
    if(!item.id)title.focus();this.panel.scrollTop=0;
  }
}
