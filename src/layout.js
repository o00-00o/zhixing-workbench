const zModules={assistant:'知行',agenda:'日程',tasks:'待办',projects:'项目',recent:'最近',record:'速记'};
const zThemes={
  native:{name:'墨青',tag:'雾白与深青',minimal:true},
  panda:{name:'熊猫',tag:'黑白分明',minimal:true},
  paper:{name:'素纸',tag:'暖白纸色',minimal:true},
  graphite:{name:'石墨',tag:'冷灰与靛蓝',minimal:true},
  mist:{name:'雾蓝',tag:'清透浅蓝',minimal:true},
  sage:{name:'青灰',tag:'柔和灰绿',minimal:true},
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
    const views=()=>zWorkbenchLeaves(owner).map(l=>l.view).filter(view=>view?.root);
    let {order,hidden}=zLayout(options);
    let theme=zThemeKey(options.theme);
    const prefs={
      sceneQuiet:!!options.sceneQuiet,sceneWords:options.sceneWords!==false,sceneFace:options.sceneFace!==false,
      mobileEntry:options.mobileEntry!==false,
      showNotes:options.showNotes!==false,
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
    box.classList.toggle('zh-minimal',!!zThemes[theme].minimal);
    const host=doc.defaultView.getComputedStyle(doc.body);
    for(const [token,key,fallback] of [['bg','background-primary','#fff'],['panel','background-secondary','#f4f4f5'],['ink','text-normal','#222'],['muted','text-muted','#666'],['accent','interactive-accent',host.getPropertyValue('--text-accent').trim()||'#7652c4']]){
      box.style.setProperty('--host-'+token,host.getPropertyValue('--'+key).trim()||fallback);
    }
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
      box.classList.toggle('zh-minimal',!!zThemes[theme].minimal);
      for(const view of views())view.applyTheme(theme);
      for(const card of panes.theme.querySelectorAll('.zh-theme-card'))card.setAttribute('aria-pressed',String(card.dataset.theme===theme));
    };
    const intro=add(panes.theme,'div','zh-pane-intro');
    add(intro,'strong','','山水系列');
    add(intro,'small','','点击预览，保存后应用到工作台和编辑窗口。');
    const themeGrid=add(panes.theme,'div','zh-theme-grid');
    add(panes.theme,'strong','zh-theme-group-heading','极简系列');
    const minimalGrid=add(panes.theme,'div','zh-theme-grid zh-minimal-grid');
    for(const [key,data] of Object.entries(zThemes)){
      const card=button(data.minimal?minimalGrid:themeGrid,'',()=>preview(key),'zh-theme-card');card.dataset.theme=key;
      card.setAttribute('aria-pressed',String(key===theme));
      const art=add(card,'span','zh-theme-card-art');art.dataset.theme=key;
      if(data.minimal){
        card.classList.add('zh-theme-'+key);
        const mini=add(art,'span','zh-mini-ui');mini.setAttribute('aria-hidden','true');
        add(mini,'i','zh-mini-menu');add(mini,'i','zh-mini-entry');add(mini,'i','zh-mini-entry');add(mini,'i','zh-mini-plus','+');
      }
      const check=add(art,'span','zh-theme-check','✓');check.setAttribute('aria-hidden','true');
      const meta=add(card,'span','zh-theme-card-meta');
      const line=add(meta,'span','zh-theme-title');add(line,'strong','',data.name);
      add(meta,'small','',data.tag);
      const swatches=add(meta,'span','zh-theme-swatches');
      for(const color of data.swatches||['var(--zm-accent)','var(--zm-panel)','var(--zm-muted)']){const dot=add(swatches,'i','');dot.style.background=color}
      card.title='切换到'+data.name+'主题';
    }

    const list=add(panes.layout,'div','zh-order-list');
    add(panes.layout,'small','zh-layout-hint','按住右侧六点手柄拖动排序；勾选要显示的入口。默认打开「知行」，隐藏后打开第一个可见的内容页。');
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
    add(prefIntro,'small','','功能区和侧边栏入口仅保存在本机，其余偏好随当前库保存。');
    const prefCards=add(panes.preferences,'div','zh-pref-cards');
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
    const localEntries=owner.entries?.settings();
    if(localEntries){
      Object.assign(prefs,localEntries);
      prefToggle('ribbon','功能区图标','在 Obsidian 功能区保留完整工作台入口。');
      prefToggle('sidebar','侧栏工作台','启动时自动补回知行标签，不切换当前页面。关闭此开关可停止恢复。');
    }
    prefToggle('showNotes','显示最近编辑','在最近页显示最近编辑的十篇 Markdown 笔记。');
    if(Platform.isMobile)prefToggle('mobileEntry','工作台常驻工具栏','底栏增加独立入口，保留搜索。空间不足时优先使用页面标题栏。');
    prefToggle('startup','启动时打开工作台','打开 Obsidian 后自动进入知行工作台，建议只启用一个启动入口。');
    prefToggle('sceneWords','知境 · 时段寄语','本地按北京时间和星期变化。待办与日程摘要需另在小知设置中授权。');
    prefToggle('sceneFace','知境 · 小绸表情','在山水图中展示小知，关闭后只保留文字入口。');
    prefToggle('sceneQuiet','知境 · 安静模式','只留日期和山水，不显示寄语、表情或业务摘要。轻点画面仍可打开小知。');
    zCategorySettings(panes.preferences,owner);
    const companion=add(panes.preferences,'div','zh-pref-link');
    add(companion,'small','','可选的本机陪伴、忙闲感知、天气和模型寄语。独立保存，安静模式下暂停。');
    button(companion,'小知陪伴设置',()=>zOpenPetSettings(owner.ai,doc),'zh-open-plugin-settings zh-open-pet');
    function syncPrefs(){
      for(const [key,input] of Object.entries(inputs))input.checked=prefs[key];
    }
    if(typeof owner.app.setting?.openTabById==='function'){
      const linkBox=add(panes.preferences,'div','zh-pref-link');
      add(linkBox,'small','','在完整设置中管理本地日历、项目文件夹与数据备份。');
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
      Object.assign(prefs,{sceneQuiet:false,sceneWords:true,sceneFace:true,showNotes:true,startup:false,mobileEntry:true});
      if(localEntries)Object.assign(prefs,{ribbon:false,sidebar:true});
      draw();syncPrefs();preview(theme);
    },'zh-reset-layout');
    button(rightActions,'取消',()=>this.close(),'zh-cancel-settings');
    button(rightActions,'保存设置',async()=>{
      if(!order.some(k=>k!=='record'&&k!=='assistant'&&!hidden.has(k)))return new Notice('至少保留一个内容模块。');
      box.inert=true;
      const {ribbon,sidebar,...shared}=prefs;
      try{
        await owner.updateOptions({theme,moduleOrder:order.slice(),hiddenModules:[...hidden],...shared});
        if(localEntries&&(sidebar!==localEntries.sidebar||ribbon!==localEntries.ribbon))await owner.entries.apply({ribbon,sidebar},localEntries);
      }
      catch(error){box.inert=false;new Notice('布局保存失败：'+error.message);return}
      this.saved=true;
      this.close();
      for(const view of views()){
        view.applyTheme();view.showHome();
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
      for(const {view} of zWorkbenchLeaves(this.owner))view?.applyTheme?.(theme);
    }
  }
}
