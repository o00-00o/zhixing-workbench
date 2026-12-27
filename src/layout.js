const zModules={record:'速记',agenda:'日程',tasks:'任务',projects:'项目',recent:'最近',assistant:'小知'};
const zThemes={
  forest:{name:'青岚',tag:'晨雾青山',swatches:['#14675e','#e5f3ef','#ec643b']},
  autumn:{name:'枫晚',tag:'杏金夕照',swatches:['#965b36','#f5e6d3','#d97a48']},
  moon:{name:'月白',tag:'暖月浮光',swatches:['#586982','#faf0e4','#e7b66d']},
  peach:{name:'桃汀',tag:'花落溪桥',swatches:['#a24559','#ffebe2','#ef967d']},
  tea:{name:'茶晴',tag:'晴光茶垄',swatches:['#53662f','#f7f1d5','#d8a548']},
  lantern:{name:'灯渡',tag:'水巷灯火',swatches:['#78445b','#fae6da','#e59240']},
  tide:{name:'潮生',tag:'碧海白帆',swatches:['#096783','#dcf4f5','#ea8849']},
  snow:{name:'雪霁',tag:'雪岭松风',swatches:['#315589','#e4ecfa','#d69950']},
  lotus:{name:'荷风',tag:'翠盖红莲',swatches:['#167051','#e1f5e7','#d86578']},
  dune:{name:'沙鸣',tag:'大漠驼铃',swatches:['#9a4925','#ffead2','#e59132']},
  iris:{name:'紫宸',tag:'星河浮塔',swatches:['#69519c','#eee9ff','#ec9b6e']},
  reed:{name:'芦汀',tag:'鹤影秋洲',swatches:['#6c602b','#f7f1d9','#cf7031']}
};
const zThemeClasses=Object.keys(zThemes).map(key=>'zh-theme-'+key);
function zThemeKey(theme){return Object.hasOwn(zThemes,theme)?theme:'forest'}
function zLayout(options){
  const keys=Object.keys(zModules),valid=value=>Array.isArray(value)?value.filter(k=>keys.includes(k)):[];
  const order=[...new Set([...valid(options?.moduleOrder),...keys])];
  const hidden=new Set(valid(options?.hiddenModules));
  if(!keys.some(k=>k!=='record'&&k!=='assistant'&&!hidden.has(k)))hidden.delete('agenda');
  return {order,hidden};
}
class ZLayoutEditor{
  constructor(owner,gear){this.owner=owner;this.gear=gear}
  open(){
    const owner=this.owner,options=owner.options;
    const views=()=>owner.app.workspace.getLeavesOfType(TYPE).map(l=>l.view).filter(view=>view?.root);
    let {order,hidden}=zLayout(options);
    let theme=zThemeKey(options.theme);
    const prefs={
      sceneQuiet:!!options.sceneQuiet,sceneWords:options.sceneWords!==false,sceneFace:options.sceneFace!==false,
      mobileEntry:options.mobileEntry!==false,
      agendaMode:['day','week','month'].includes(options.agendaMode)?options.agendaMode:'month',
      showNotes:options.showNotes!==false,
      showTasks:options.showTasks!==false,
      showProjects:options.showProjects!==false,
      autoTasks:!!options.autoTasks,
      startup:!!options.startup
    };
    const doc=this.gear.ownerDocument;
    const box=this.box=doc.createElement('dialog');
    box.className='zh-settings-shell';
    box.setAttribute('aria-label','外观与偏好');
    box.oncancel=e=>{e.preventDefault();if(!box.inert)this.close()};
    box.onclose=()=>this.close();
    box.onclick=e=>{
      if(e.target!==box||box.inert)return;
      const r=box.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)this.close();
    };
    box.dataset.theme=theme;
    const head=add(box,'header','zh-settings-head');
    const mark=add(head,'span','zh-settings-mark');zBrand(mark);
    const title=add(head,'div','zh-settings-title');
    add(title,'h2','','外观与偏好');
    add(title,'small','','所选方案会应用到当前库的工作台。');
    const close=button(head,'×',()=>this.close(),'zh-settings-close');close.setAttribute('aria-label','关闭设置');
    const tabs=add(box,'div','zh-settings-tabs');tabs.setAttribute('role','tablist');
    const panes={};
    const tabButtons={};
    const activate=key=>{
      for(const [name,btn] of Object.entries(tabButtons)){
        btn.setAttribute('aria-selected',String(name===key));btn.tabIndex=name===key?0:-1;
      }
      for(const [name,pane] of Object.entries(panes))pane.hidden=name!==key;
      content.scrollTop=0;
    };
    for(const [key,label] of [['theme','主题'],['layout','布局'],['preferences','偏好']]){
      const btn=button(tabs,'',()=>activate(key),'zh-settings-tab zh-tab-'+key);
      add(btn,'span','zh-tab-dot');add(btn,'span','',label);
      btn.dataset.tab=key;btn.setAttribute('role','tab');btn.setAttribute('aria-selected','false');
      tabButtons[key]=btn;
    }
    tabs.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const keys=Object.keys(tabButtons),index=keys.findIndex(key=>tabButtons[key].getAttribute('aria-selected')==='true');
      const next=keys[(index+(e.key==='ArrowRight'?1:keys.length-1))%keys.length];
      activate(next);tabButtons[next].focus();
    };
    const content=add(box,'div','zh-settings-content');
    for(const [key,cls] of [['theme','zh-theme-pane'],['layout','zh-layout-pane'],['preferences','zh-prefs-pane']]){
      const pane=add(content,'section','zh-settings-pane '+cls);pane.dataset.pane=key;
      pane.setAttribute('role','tabpanel');panes[key]=pane;
    }

    const preview=value=>{
      theme=zThemeKey(value);box.dataset.theme=theme;
      for(const view of views())view.applyTheme(theme);
      for(const card of panes.theme.querySelectorAll('.zh-theme-card'))card.setAttribute('aria-pressed',String(card.dataset.theme===theme));
    };
    const intro=add(panes.theme,'div','zh-pane-intro');
    add(intro,'strong','','选择你的山水');
    add(intro,'small','','点击预览，保存后应用到工作台和编辑窗口。');
    const themeGrid=add(panes.theme,'div','zh-theme-grid');
    for(const [key,data] of Object.entries(zThemes)){
      const card=button(themeGrid,'',()=>preview(key),'zh-theme-card');card.dataset.theme=key;
      card.setAttribute('aria-pressed',String(key===theme));
      const art=add(card,'span','zh-theme-card-art');art.dataset.theme=key;
      const check=add(art,'span','zh-theme-check','✓');check.setAttribute('aria-hidden','true');
      const meta=add(card,'span','zh-theme-card-meta');
      const line=add(meta,'span','zh-theme-title');add(line,'strong','',data.name);
      add(meta,'small','',data.tag);
      const swatches=add(meta,'span','zh-theme-swatches');
      for(const color of data.swatches){const dot=add(swatches,'i','');dot.style.background=color}
      card.title='切换到'+data.name+'主题';
    }

    const list=add(panes.layout,'div','zh-order-list');
    add(panes.layout,'small','zh-layout-hint','按住右侧六点手柄拖动排序；勾选要显示的入口。保存后顶部菜单与下方模块同步排列。');
    let drag;
    const cancel=()=>{
      if(!drag)return;
      const {grip,id,row}=drag;drag=null;
      row.classList.remove('is-moving');
      for(const child of list.children)child.style.transform='';
      if(grip.hasPointerCapture(id))grip.releasePointerCapture(id);
    };
    box.onkeydown=e=>{if(drag&&e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel()}};
    const draw=()=>{
      cancel();
      list.replaceChildren();
      order.forEach((key,index)=>{
        const row=add(list,'div','zh-order-row');row.dataset.key=key;
        const label=add(row,'label'),check=add(label,'input');check.type='checkbox';check.checked=!hidden.has(key);
        check.onchange=()=>{if(check.checked)hidden.delete(key);else hidden.add(key)};
        add(label,'span','',zModules[key]);
        const grip=add(row,'span','zh-order-grip');grip.title='拖动排序';grip.tabIndex=0;
        grip.setAttribute('role','slider');grip.setAttribute('aria-orientation','vertical');
        grip.setAttribute('aria-label',zModules[key]+'排序');grip.setAttribute('aria-valuemin','1');
        grip.setAttribute('aria-valuemax',String(order.length));grip.setAttribute('aria-valuenow',String(index+1));
        grip.onkeydown=e=>{
          if(drag||!['ArrowUp','ArrowDown'].includes(e.key))return;
          e.preventDefault();e.stopPropagation();const target=index+(e.key==='ArrowUp'?-1:1);
          if(!order[target])return;
          order.splice(index,1);order.splice(target,0,key);draw();list.children[target].querySelector('.zh-order-grip').focus();
        };
        for(const type of ['touchstart','touchmove','touchend','touchcancel'])grip.addEventListener(type,e=>e.stopPropagation(),{passive:true});
        grip.onpointerdown=e=>{
          if(drag||!e.isPrimary||e.button!==0)return;
          e.preventDefault();e.stopPropagation();grip.setPointerCapture(e.pointerId);
          check.focus({preventScroll:true});
          drag={row,grip,id:e.pointerId,y:e.clientY,height:row.getBoundingClientRect().height};
          row.classList.add('is-moving');
        };
        const move=e=>{
          if(drag?.grip!==grip||drag.id!==e.pointerId)return;
          e.stopPropagation();
          const {height,y}=drag,delta=Math.max(-index*height,Math.min(e.clientY-y,(order.length-index-1)*height));
          const target=index+Math.round(delta/height);
          for(const [i,child] of Array.from(list.children).entries()){
            const offset=i===index?delta:i>index&&i<=target?-height:i<index&&i>=target?height:0;
            child.style.transform=`translateY(${offset}px)`;
          }
          return target;
        };
        grip.onpointermove=move;
        grip.onpointerup=e=>{
          const target=move(e);if(target===undefined)return;
          cancel();if(target===index)return;
          order.splice(index,1);order.splice(target,0,key);draw();
          list.children[target].querySelector('input').focus({preventScroll:true});
        };
        grip.onpointercancel=grip.onlostpointercapture=e=>{if(drag?.grip===grip&&drag.id===e.pointerId)cancel()};
      });
    };
    draw();

    const prefIntro=add(panes.preferences,'div','zh-pane-intro');
    add(prefIntro,'strong','','你的工作节奏');
    add(prefIntro,'small','','这些偏好仅保存在当前库的插件配置中，可随时调整。');
    const prefCards=add(panes.preferences,'div','zh-pref-cards');
    const prefCard=add(prefCards,'div','zh-pref-card');
    add(prefCard,'strong','','默认日历视图');
    add(prefCard,'small','','打开日程时默认使用的视图，切换视图不会丢失所选日期。');
    const segment=add(prefCard,'div','zh-segment');
    const modeButtons={};
    for(const [value,label] of [['day','日'],['week','周'],['month','月']]){
      const b=button(segment,label,()=>{prefs.agendaMode=value;syncPrefs()},'zh-segment-btn');
      b.dataset.mode=value;b.setAttribute('aria-pressed',String(prefs.agendaMode===value));modeButtons[value]=b;
    }
    const switches=add(prefCards,'div','zh-pref-switches');
    const inputs={};
    const prefToggle=(key,name,desc)=>{
      const row=add(switches,'label','zh-pref-row');
      const copy=add(row,'span','zh-pref-copy');add(copy,'strong','',name);add(copy,'small','',desc);
      const toggle=add(row,'span','zh-toggle');
      const input=add(toggle,'input','zh-pref-input');input.type='checkbox';input.checked=prefs[key];
      input.setAttribute('role','switch');
      const track=add(toggle,'span','zh-track');track.setAttribute('aria-hidden','true');
      zActionIcon(track,'M5 12l5 5 9-10');
      input.setAttribute('aria-label',name);input.onchange=()=>{prefs[key]=input.checked};
      inputs[key]=input;
    };
    prefToggle('showNotes','显示最近修改笔记','在最近模块中展示最近修改的五篇 Markdown 笔记。');
    if(Platform.isMobile)prefToggle('mobileEntry','工作台常驻工具栏','底栏增加独立入口，保留搜索。空间不足时优先使用页面标题栏。');
    prefToggle('showTasks','显示任务概览','首页保留任务入口与任务列表。关闭后顶部「任务」入口仍可使用。');
    prefToggle('showProjects','显示项目模块','只展示手动选择的项目文件夹。');
    prefToggle('autoTasks','自动汇总任务','打开工作台时自动读取笔记任务与 CalDAV 待办。');
    prefToggle('startup','启动时打开工作台','打开 Obsidian 后自动进入知行工作台，建议只启用一个启动入口。');
    prefToggle('sceneWords','知境 · 时段寄语','本地按北京时间和星期变化。待办与日程摘要需另在小知设置中授权。');
    prefToggle('sceneFace','知境 · 小绸表情','在山水图中展示小知，关闭后只保留文字入口。');
    prefToggle('sceneQuiet','知境 · 安静模式','只留日期和山水，不显示寄语、表情或业务摘要。轻点画面仍可打开小知。');
    const companion=add(panes.preferences,'div','zh-pref-link');
    add(companion,'small','','可选的本机陪伴、忙闲感知、天气和模型寄语。独立保存，安静模式下暂停。');
    button(companion,'小知陪伴设置',()=>zOpenPetSettings(owner.ai,doc),'zh-open-plugin-settings zh-open-pet');
    function syncPrefs(){
      for(const [value,btn] of Object.entries(modeButtons))btn.setAttribute('aria-pressed',String(prefs.agendaMode===value));
      for(const [key,input] of Object.entries(inputs))input.checked=prefs[key];
    }
    if(typeof owner.app.setting?.openTabById==='function'){
      const linkBox=add(panes.preferences,'div','zh-pref-link');
      add(linkBox,'small','','CalDAV 直连、任务时间范围、项目文件夹与只读快照在完整设置中管理。');
      button(linkBox,'打开完整插件设置',()=>{
        this.close();
        owner.app.setting.open();owner.app.setting.openTabById(owner.manifest.id);
      },'zh-open-plugin-settings');
    }

    const bar=add(box,'footer','zh-settings-bar');
    const leftActions=add(bar,'div','zh-settings-bar-left');
    const rightActions=add(bar,'div','zh-settings-bar-right');
    button(leftActions,'恢复默认设置',()=>{
      theme='forest';order=Object.keys(zModules);hidden.clear();
      Object.assign(prefs,{sceneQuiet:false,sceneWords:true,sceneFace:true,agendaMode:'month',showNotes:true,showTasks:true,showProjects:true,autoTasks:false,startup:false,mobileEntry:true});
      draw();syncPrefs();preview(theme);
    },'zh-reset-layout');
    button(rightActions,'取消',()=>this.close(),'zh-cancel-settings');
    button(rightActions,'保存设置',async()=>{
      if(!order.some(k=>k!=='record'&&k!=='assistant'&&!hidden.has(k)))return new Notice('至少保留一个内容模块。');
      box.inert=true;
      try{await owner.updateOptions({theme,moduleOrder:order.slice(),hiddenModules:[...hidden],...prefs})}
      catch(error){box.inert=false;new Notice('布局保存失败：'+error.message);return}
      this.saved=true;
      this.close();
      for(const view of views()){
        view.applyTheme();view.agenda.mode=owner.options.agendaMode;view.showHome();
      }
    },'mod-cta zh-save-layout');
    activate('theme');
    doc.body.append(box);
    box.showModal();
    tabButtons.theme.focus({preventScroll:true});
  }
  close(){
    const box=this.box;if(!box)return;
    this.box=null;box.onclose=null;box.close();box.remove();
    if(this.owner.layoutEditor===this)this.owner.layoutEditor=null;
    if(this.gear.isConnected)this.gear.focus({preventScroll:true});
    if(!this.saved&&this.owner){
      const theme=zThemeKey(this.owner.options.theme);
      for(const {view} of this.owner.app.workspace.getLeavesOfType(TYPE))view?.applyTheme?.(theme);
    }
  }
}
function zScheduleSettings(root,owner){
  const plan=owner.plan,box=add(root,'section','zh-sync-settings');
  add(box,'h3','','日程与待办同步');
  const report=add(box,'small','zh-sync-report');report.setAttribute('role','status');
  const bar=add(box,'div','zh-settings-bar');
  const sync=button(bar,'立即同步',async()=>{
    sync.disabled=true;
    try{await plan.sync();render()}
    catch(error){render();report.textContent=error.message||'同步失败，请检查连接。'}
  },'zh-sync-now mod-cta');
  button(bar,'处理冲突与待删除记录',()=>owner.manage(),'zh-sync-issues');
  add(box,'small','','同步使用已保存的连接，提交所有待处理更改，包括已确认的删除。首次使用请先在下方测试连接并保存。');
  const tools=add(box,'details','zh-snapshot-settings');
  add(tools,'summary','','只读日程快照');
  add(tools,'p','','仅供查看导出的 JSON 副本，不写回群晖。手动导入只在本次工作台打开期间有效。');
  const picker=add(tools,'input');picker.type='file';picker.accept='.json,application/json';picker.hidden=true;
  const current=()=>owner.app.workspace.getLeavesOfType(TYPE).map(l=>l.view?.schedule).filter(Boolean);
  async function schedules(){
    if(!current().length)await owner.show();
    const list=current();if(!list.length)new Notice('请先打开知行工作台。');return list;
  }
  picker.onchange=async()=>{
    const file=picker.files[0];picker.value='';if(!file)return;
    for(const schedule of await schedules())await schedule.load(file);
    render();
  };
  const load=button(tools,'导入快照',async()=>{
    if(!owner.options.autoSchedule)return picker.click();
    for(const schedule of await schedules())await schedule.check(true);
    render();
  },'zh-import');
  const clear=button(tools,'移除快照',()=>{for(const s of current())s.reset();render()},'zh-clear-snapshot');
  function render(){
    sync.disabled=!plan.config||plan.busy||plan.unavailable;
    sync.textContent=plan.busy?'同步中…':'立即同步';report.textContent=plan.status;
    tools.hidden=!!plan.config;
    load.textContent=owner.options.autoSchedule?'重新读取':'导入快照';
    clear.hidden=owner.options.autoSchedule||!current().some(s=>s.data);
  }
  render();const unsubscribe=plan.subscribe(render);
  return {render,unsubscribe};
}
