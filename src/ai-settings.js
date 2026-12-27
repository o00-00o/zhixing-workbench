function zAISettings(ai,container){
  const card=add(container,'section','zx-pref-card zx-pref-ai');
  add(card,'h3','zx-pref-heading','小知 · AI 助手');
  const summary=add(card,'strong'),tools=add(card,'div','zais-tools');
  function refresh(){
    const c=ai.config;
    summary.textContent=c.enabled?`${zAIPresets.find(p=>p.id===c.provider)?.name||'自定义'} · ${c.model}`:'未启用 · 默认不发送内容';
  }
  refresh();
  button(tools,'模型与授权',()=>zAIOpenSettings(ai).addEventListener('close',refresh,{once:true}),'mod-cta');
  button(tools,'打开小知',()=>ai.openChat());
  add(card,'small','','模型、检索权限与对话历史分别管理。授权只在本机生效。');
  return card;
}
function zAIOpenSettings(ai){
  if(ai.settingsDialog?.open)return ai.settingsDialog;
  const doc=ai.owner.app.workspace?.activeLeaf?.view?.containerEl?.ownerDocument||document;
  const box=add(doc.body,'dialog','zais-dialog zh-theme-'+zThemeKey(ai.owner.options.theme));
  ai.settingsDialog=box;
  box.setAttribute('aria-label','小知 · 模型与授权');
  const head=add(box,'header','zais-tools');add(head,'strong','','小知 · 模型与授权');
  const close=button(head,'关闭',()=>box.close());
  const tabs=add(box,'nav','zais-tabs');tabs.setAttribute('aria-label','小知设置分区');
  const body=add(box,'div','zais-body zx-prefs'),fields=add(body,'fieldset');
  const foot=add(box,'footer'),notice=add(foot,'div');notice.setAttribute('role','status');
  const actions=add(foot,'div','zais-tools');
  function group(title){const g=add(fields,'section','zx-pref-card');add(g,'h3','zx-pref-heading',title);return g}
  const {toggle,field}=zPetFields();
  const c=ai.config,connection=group('模型连接');
  const enabled=toggle(connection,'在本机启用小知',c.enabled);
  const provider=field(connection,'服务商','','select');
  for(const p of zAIPresets)add(provider,'option','',p.name).value=p.id;
  provider.value=c.provider;
  const url=field(connection,'API 基址（不含密钥）',c.baseUrl);url.type='url';
  const destination=add(connection,'small','zais-destination');
  const model=field(connection,'模型 ID',c.model);
  const models=field(connection,'测试返回的模型','','select');models.parentElement.hidden=true;
  models.onchange=()=>{if(models.value)model.value=models.value};
  model.oninput=()=>{models.value=model.value};
  const key=field(connection,'新 API 密钥','');key.type='password';key.autocomplete='new-password';
  const keyState=add(connection,'small','zais-key-state');keyState.setAttribute('role','status');
  const persist=toggle(connection,'存入 Obsidian 密钥库，重启后继续使用',false);
  const secrets=ai.owner.app.secretStorage;
  persist.disabled=!(secrets?.getSecret&&secrets?.setSecret);
  const keyHelp=add(connection,'small','',persist.disabled?'此版本不支持密钥库。新密钥只在本次运行有效，重载后需重新输入。':'勾选后，保存设置会将新密钥（留空则用当前会话密钥）写入密钥库，替换该端点原密钥。未勾选时新密钥仅本次有效。');
  const forgetTools=add(connection,'div','zais-tools');
  const stream=toggle(connection,'流式显示回答',c.stream);
  add(connection,'small','','测试只向当前端点请求模型列表，可能发送密钥，不发送笔记、不保存设置。保存后才会应用修改。');
  const permissions=group('内容授权');
  add(permissions,'small','','默认直接发送问题及所选范围的匹配资料，已启用的记忆也会随附。点发送旁的箭头可改为预览发送。外部服务可收到这些内容；本机服务也可能转发，请先确认可信。');
  const vault=toggle(permissions,'允许检索笔记并发送相关片段',c.allowVault);
  const business=toggle(permissions,'允许读取并发送任务、日程和项目等业务资料',c.allowBusiness);
  const counts=toggle(permissions,'知境 · 首页展示今日待办或日程数量（本机）',c.sceneCounts);
  const syncCounts=()=>{counts.disabled=!enabled.checked||!business.checked;if(counts.disabled)counts.checked=false};
  enabled.onchange=business.onchange=syncCounts;syncCounts();
  add(permissions,'small','','只统计本机已载入的独立事项，不显示标题、不联网；共享屏幕时也能看到数量。');
  const memory=toggle(permissions,'允许随提问发送个人偏好与助手记忆',c.useMemory);
  const exclude=field(permissions,'排除检索的库内路径（每行一个）',c.exclude.join('\n'),'textarea');
  exclude.rows=3;exclude.placeholder='私人资料/\n工作/保密.md';
  const index=group('本机笔记索引');
  add(index,'small','','仅在本机检索。重建使用已保存的权限和排除路径，不调用模型。');
  const indexState=add(index,'small'),indexTools=add(index,'div','zais-tools');
  const storage=group('本机数据');
  const history=toggle(storage,'在本机保留对话历史',c.history);
  add(storage,'small','','关闭保存不等于清除。清除历史不删除偏好与记忆，也无法删除服务商已收到的数据。');
  const storageTools=add(storage,'div','zais-tools');
  const target=add(permissions,'div','zais-target');permissions.prepend(target);
  business.parentElement.before(exclude.parentElement);
  stream.parentElement.before(model.parentElement,models.parentElement);
  const pages=[['模型连接',[connection]],['内容授权',[permissions]],['本机数据',[storage,index]]];
  const nav=pages.map(([label],i)=>button(tabs,label,()=>selectPage(i)));
  function selectPage(i){
    if(fields.disabled)return;
    pages.forEach(([,groups],k)=>{
      nav[k].setAttribute('aria-pressed',String(i===k));
      for(const g of groups)g.hidden=k!==i;
    });
    box.dataset.page=String(i);test.hidden=i!==0;body.scrollTop=0;
    if(i!==0&&!enabled.checked)report('小知未启用，请先在「模型连接」中开启。');
    else if(notice.textContent.startsWith('小知未启用'))report('');
    target.textContent=(destination.textContent||'请先配置连接')+' · '+(model.value.trim()||'未选择模型');
  }
  const modelFold=add(connection,'details','zais-advanced');add(modelFold,'summary','','连接详情与密钥');
  modelFold.append(url.parentElement,key.parentElement,persist.parentElement,keyHelp,forgetTools);
  modelFold.open=!c.enabled;
  destination.after(keyState,modelFold);
  connection.querySelector('h3').hidden=permissions.querySelector('h3').hidden=true;
  const excluded=add(permissions,'details','zais-advanced');add(excluded,'summary','','排除路径');
  vault.parentElement.after(excluded);excluded.append(exclude.parentElement);
  model.placeholder='填写模型 ID，或测试连接后选择';
  box.showPermissions=()=>selectPage(1);
  box.showModel=()=>{selectPage(0);modelFold.open=keyState.dataset.state==='missing'};
  let busy=false,controller,revision=0;
  function config(){
    return {enabled:enabled.checked,provider:provider.value,baseUrl:url.value.trim(),model:model.value.trim(),stream:stream.checked,
      scenePet:c.scenePet,scenePace:c.scenePace,sceneCity:c.sceneCity,sceneAI:c.sceneAI&&enabled.checked&&provider.value===c.provider&&url.value.trim()===c.baseUrl&&model.value.trim()===c.model,
      allowVault:vault.checked,allowBusiness:business.checked,sceneCounts:counts.checked,useMemory:memory.checked,history:history.checked,
      exclude:exclude.value.split('\n').map(s=>s.trim()).filter(Boolean)};
  }
  function report(text,error=false){notice.textContent=text;notice.classList.toggle('is-error',error)}
  const keyLabels={session:'仅本次运行有效 · 重载后会恢复原密钥或需要重新输入',stored:'已从 Obsidian 密钥库读取密钥',local:'本机回环服务 · 可免密',missing:'此端点没有可用密钥，请在下方填写',error:'密钥库读取失败，请检查 Obsidian 客户端'};
  function paintKey(){
    keyState.textContent=key.value.trim()?(persist.checked?'保存时将写入密钥库':'新密钥仅本次有效，重载后不会保留'):
      persist.checked&&keyState.dataset.state==='session'?'保存时将当前会话密钥写入密钥库':keyLabels[keyState.dataset.state]||'';
  }
  key.oninput=persist.onchange=paintKey;
  async function showEndpoint(){
    const id=++revision,draft=config();
    keyState.dataset.state='';keyState.textContent='';
    try{destination.textContent='请求发往：'+zAIEndpoint(draft)}
    catch{destination.textContent='请输入有效的 HTTPS 或本机回环基址。';return}
    let state;
    try{state=await ai.provider.keyState(draft)}catch{state='error'}
    if(id!==revision||ai.settingsDialog!==box)return;
    keyState.dataset.state=state;paintKey();
    if(draft.enabled&&(state==='missing'||state==='error'))modelFold.open=true;
  }
  function resetEndpoint(){
    key.value='';persist.checked=false;models.replaceChildren();models.parentElement.hidden=true;
    enabled.checked=vault.checked=business.checked=memory.checked=history.checked=false;syncCounts();
    modelFold.open=true;report('端点已更改，请重新启用并检查内容授权。');showEndpoint();
  }
  provider.onchange=()=>{
    const p=zAIPresets.find(p=>p.id===provider.value);
    url.value=p.baseUrl;model.value=p.model;resetEndpoint();
  };
  url.oninput=resetEndpoint;
  function refreshIndex(){indexState.textContent=ai.index.status()}
  async function run(label,work,hint='请检查本机存储后重试。',testing=false){
    if(busy)return;
    busy=true;fields.disabled=test.disabled=save.disabled=true;
    close.disabled=!testing;cancel.hidden=!testing;report(label+'中…');
    try{await work()}
    catch{report(controller?.signal.aborted?'已取消测试。':label+'失败。'+hint,true)}
    finally{
      controller=null;busy=fields.disabled=test.disabled=save.disabled=close.disabled=false;
      cancel.hidden=true;refreshIndex();
    }
  }
  function validated(requireModel=true){
    const draft=config();
    if(requireModel&&!draft.enabled){
      if(key.value.trim()){selectPage(0);modelFold.open=true;report('请先启用小知，或清空新密钥再保存。',true);return}
      Object.assign(draft,{allowVault:false,allowBusiness:false,sceneCounts:false,useMemory:false,history:false});
      if(!draft.baseUrl&&draft.provider==='custom')return draft;
    }
    try{draft.baseUrl=zAIEndpoint(draft)}catch{selectPage(0);modelFold.open=true;report('请检查 API 基址，不要包含密钥或查询参数。',true);url.focus();return}
    if(requireModel&&draft.enabled&&!draft.model){selectPage(0);report('请填写模型 ID。',true);model.focus();return}
    return draft;
  }
  function confirmAction(parent,title,prompt,work){
    button(parent,title,()=>{
      if(busy)return;
      fields.disabled=test.disabled=save.disabled=true;report(prompt);
      const dismiss=()=>{
        fields.disabled=test.disabled=save.disabled=false;yes.remove();no.remove();report('');
      };
      const no=button(actions,'取消',dismiss);
      const yes=button(actions,'确认'+title,()=>{
        dismiss();return run(title,async()=>{await work();report('已'+title+'。')});
      });
      no.focus();
    });
  }
  confirmAction(forgetTools,'清除密钥','从内存和 Obsidian 密钥库移除此服务商、此端点的密钥？',async()=>{
    key.value='';persist.checked=false;await ai.provider.forget(config());await showEndpoint();
  });
  for(const [name,method] of [['重建索引','rebuild'],['暂停','pause'],['继续','resume']]){
    button(indexTools,name,()=>{
      if(method!=='pause'&&(!ai.config.enabled||!ai.config.allowVault))return report('请先启用小知并保存笔记检索授权。',true);
      report('');
      return Promise.resolve().then(()=>ai.index[method]()).then(refreshIndex,()=>report(name+'失败，请检查检索权限。',true));
    });
  }
  confirmAction(indexTools,'清除索引','清除本机索引？原始笔记不会被删除。',()=>ai.index.clear());
  confirmAction(storageTools,'清除历史','永久清除本机全部对话历史？此操作无法撤销。',()=>ai.store.clear());
  button(storageTools,'管理个人偏好与常用指令',()=>{box.close();ai.editMemory()});
  const cancel=button(actions,'取消测试',()=>controller?.abort());cancel.hidden=true;
  const test=button(actions,'测试连接',()=>{
    const draft=validated(false);if(!draft)return;
    return run('测试连接',async()=>{
      controller=new AbortController();
      const names=await ai.provider.test(draft,key.value.trim(),controller.signal);
      if(controller.signal.aborted)return report('已取消测试。');
      models.replaceChildren();add(models,'option','','选择模型…').value='';
      for(const name of names)if(!key.value.trim()||!name.includes(key.value.trim()))add(models,'option','',name).value=name;
      models.parentElement.hidden=models.options.length<2;
      report('连接成功，尚未保存。');if(!models.parentElement.hidden)models.scrollIntoView({block:'nearest'});
    },'请检查服务地址、密钥、模型及网络。',true);
  });
  const save=button(actions,'保存设置',()=>{
    const draft=validated();if(!draft)return;
    try{zAIConfig(draft)}catch(e){selectPage(e.message.includes('排除')?1:0);excluded.open=true;report(e.message,true);return}
    return run('保存设置',async()=>{
      let state;
      if(draft.enabled){
        try{
          if(key.value.trim())await ai.provider.setKey(draft,key.value.trim(),persist.checked);
          else if(persist.checked&&await ai.provider.keyState(draft)==='session')await ai.provider.persistSession(draft);
          state=await ai.provider.keyState(draft);
        }catch{modelFold.open=true;report('密钥读写或回读验证失败，设置未保存。请检查密钥库或改用仅本次运行。',true);return}
        if(persist.checked&&state!=='stored'){modelFold.open=true;report('没有可保存的密钥，请先输入。',true);return}
        key.value='';persist.checked=false;await showEndpoint();
      }
      await ai.configure(draft);box.close();new Notice(draft.enabled?'模型设置已保存。'+keyLabels[state]:'连接设置已保存，小知未启用');
    },'请核对密钥状态与本机存储权限。');
  },'mod-cta');
  box.oncancel=e=>{if(close.disabled)e.preventDefault()};
  box.onclose=()=>{
    controller?.abort();key.value='';clearInterval(timer);box.remove();
    if(ai.settingsDialog===box)ai.settingsDialog=null;
  };
  showEndpoint();refreshIndex();selectPage(0);box.showModal();
  const timer=setInterval(refreshIndex,1500);
  return box;
}

function zPetFields(){
  function toggle(parent,label,checked){
    const line=add(parent,'label','zais-toggle'),el=add(line,'input');
    el.type='checkbox';el.checked=checked===true;add(line,'span','',label);return el;
  }
  function field(parent,title,value,tag='input'){
    const line=add(parent,'label','zais-field',title),el=add(line,tag);
    el.value=value;el.autocomplete='off';el.spellcheck=false;el.autocapitalize='none';return el;
  }
  return {toggle,field};
}
function zOpenPetSettings(ai,doc){
  if(ai.petDialog?.open)return;
  const {toggle,field}=zPetFields(),c=ai.config;
  const box=ai.petDialog=add(doc.body,'dialog','zais-dialog zh-pet-dialog zh-theme-'+zThemeKey(ai.owner.options.theme));
  box.setAttribute('aria-label','小知陪伴 · 仅本机');
  const head=add(box,'header','zais-tools');add(head,'strong','','小知陪伴 · 仅本机');button(head,'取消',()=>box.close());
  const body=add(box,'div','zais-body zx-prefs'),card=add(body,'section','zx-pref-card');
  const local=toggle(card,'开启本地陪伴',c.scenePet);
  add(card,'small','','约每 15 分钟换一句，配合时段切换表情和小道具。不用模型，不访问笔记。关闭陪伴会清除城市和下面的授权。');
  const pet=add(body,'section','zx-pref-card');
  const pace=toggle(pet,'仅在本机感知忙闲',c.scenePace);
  add(pet,'small','','根据已加载的独立待办和日程调整语气，不读笔记正文，不显示具体事项，也不发给模型。');
  const foot=add(box,'footer'),notice=add(foot,'div');notice.setAttribute('role','status');
  function report(text,error=false){notice.textContent=text;notice.classList.toggle('is-error',error)}
  const weather=toggle(pet,'跟随城市天气换装',!!c.sceneCity);
  const cities=add(pet,'div','zais-pet-city');
  add(cities,'small','','点击搜索会把城市名发给 Open-Meteo。保存后，横幅可见时约每 30 分钟发送所选城市的粗略坐标查询天气。不使用 GPS。');
  const query=field(cities,'城市名','');query.maxLength=48;query.placeholder='例如：杭州';
  const search=button(cities,'搜索城市',async()=>{
    const term=query.value.trim();if(!term)return report('请先输入城市名。',true);
    const op=cityOp=new AbortController();search.disabled=true;report('正在查找城市…');
    try{
      const data=await zPetFetch('https://geocoding-api.open-meteo.com/v1/search?language=zh&count=8&name='+encodeURIComponent(term),op);
      if(op.signal.aborted||!box.open)return;
      results=(data.results||[]).map(r=>zPetCity({...r,name:[r.name,r.admin1,r.country].filter(Boolean).join(' · ')})).filter(Boolean);
      fillCities();report(results.length?'请选择城市，再保存设置。':'未找到城市，试试拼音或附近城市。');
    }catch{if(box.open)report('城市搜索失败，请检查网络后重试。',true)}finally{search.disabled=false}
  });
  let cityOp,results=c.sceneCity?[c.sceneCity]:[];
  const city=field(cities,'选择城市','','select');
  function fillCities(){city.replaceChildren();add(city,'option','','请选择城市').value='';results.forEach((r,i)=>{add(city,'option','',r.name).value=String(i)})}
  fillCities();if(c.sceneCity)city.value='0';
  weather.onchange=()=>{cities.hidden=!weather.checked;if(cities.hidden)cityOp?.abort()};weather.onchange();
  const credit=add(cities,'a','','天气数据：Open-Meteo · 地名：GeoNames');credit.href='https://open-meteo.com/';credit.target='_blank';credit.rel='noreferrer';
  const words=toggle(pet,'允许模型自动写寄语',c.sceneAI);
  words.disabled=!c.enabled;
  add(pet,'small','',c.enabled?'使用当前模型，可能计费。仅提供时段，不发忙闲、城市、天气、笔记或对话。横幅可见时每批最多四句，运行期间约每两小时一次。':'未启用模型也能使用以上功能。需要生成寄语时，先在小知设置里配置模型。');
  local.onchange=()=>{pet.hidden=!local.checked;if(!local.checked)cityOp?.abort()};local.onchange();
  const tools=add(foot,'div','zais-tools');
  const save=button(tools,'保存陪伴设置',async()=>{
    if(local.checked&&weather.checked&&city.value==='')return report('请先搜索并选择城市。',true);
    if(c!==ai.config)return report('配置已更新，请关闭后重新打开。',true);
    save.disabled=true;
    try{
      await ai.configure({...c,scenePet:local.checked,scenePace:pace.checked,sceneCity:weather.checked?results[+city.value]:null,sceneAI:words.checked});
      box.close();new Notice('已保存本机陪伴设置。');
    }catch{save.disabled=false;report('保存失败，请检查本机存储。',true)}
  },'mod-cta');
  box.onclose=()=>{cityOp?.abort();box.remove();if(ai.petDialog===box)ai.petDialog=null};box.showModal();
}
