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
  const protocol=field(connection,'API 协议','','select');protocol.className='zais-protocol';
  for(const [id,name] of [['chat','OpenAI Chat Completions'],['responses','OpenAI Responses'],['anthropic','Anthropic Messages']])add(protocol,'option','',name).value=id;
  protocol.value=zAIProtocol(c);
  const url=field(connection,'API 基址（不含密钥）',c.baseUrl);url.type='url';
  const destination=add(connection,'small','zais-destination');
  const modelFold=add(connection,'details','zais-advanced');add(modelFold,'summary','','连接地址与密钥');
  modelFold.open=!c.enabled;
  modelFold.append(url.parentElement);
  const custom=add(modelFold,'div','zais-custom-api');
  add(custom,'small','','填写含版本路径的基址，如 https://example.com/agentapi/v1。完整的对话接口地址会自动去掉末尾接口名。');
  const lan=toggle(custom,'允许此局域网 IPv4 使用 HTTP（密钥和内容将明文传输）',c.allowLanHttp);
  const transport=toggle(custom,'使用 Obsidian 请求（解决部分跨域问题）',c.nativeRequest);
  add(custom,'small','','仅用于可信且不重定向的网关。兼容模式整条返回，可能跟随重定向，取消不能中止已发出的传输。');
  const nativeTools=toggle(custom,'原生工具调用（关闭时使用文本兼容模式）',c.nativeTools!==false);
  const key=field(connection,'新 API 密钥','');key.type='password';key.autocomplete='new-password';
  const keyState=add(connection,'small','zais-key-state');keyState.setAttribute('role','status');
  const persist=toggle(connection,'存入 Obsidian 密钥库，重启后继续使用',false);
  const secrets=ai.owner.app.secretStorage;
  persist.disabled=!(secrets?.getSecret&&secrets?.setSecret);
  const keyHelp=add(connection,'small','',persist.disabled?'此版本不支持密钥库。新密钥只在本次运行有效，重载后需重新输入。':'勾选后，保存设置会将新密钥（留空则用当前会话密钥）写入密钥库，替换该端点原密钥。未勾选时新密钥仅本次有效。');
  const forgetTools=add(connection,'div','zais-tools');
  modelFold.append(key.parentElement,persist.parentElement,keyHelp,forgetTools);
  destination.after(keyState);
  const picker=group('对话模型'),row=add(picker,'div','zais-picker');
  const models=field(row,'选择模型','','select');
  add(picker,'small','','点击更新才会向上方地址请求模型列表，使用新填或已有密钥。不发送笔记，不保存设置。');
  const manual=add(picker,'details','zais-advanced');add(manual,'summary','','列表不全？手动输入模型 ID');
  const model=field(manual,'模型 ID',c.model);model.maxLength=180;
  let available=[];
  function fillModels(names=[]){
    available=names;
    const current=model.value.trim();
    models.replaceChildren();
    if(!current)add(models,'option','','请选择模型').value='';
    else if(!names.includes(current))add(models,'option','',current+(names.length?'（列表外）':'（未核验）')).value=current;
    for(const name of names)add(models,'option','',name).value=name;
    models.value=current;
  }
  models.onchange=()=>{model.value=models.value;manual.open=false;fillModels(available)};
  model.oninput=()=>fillModels(available);fillModels();
  const stream=toggle(picker,'流式显示回答',c.stream);
  function syncProtocol(){
    const isCustom=provider.value==='custom';
    custom.hidden=protocol.parentElement.hidden=!isCustom;
    stream.disabled=isCustom&&transport.checked;
    lan.parentElement.hidden=!/^http:\/\//i.test(url.value.trim());
  }
  syncProtocol();
  const permissions=group('权限与安全'),target=add(permissions,'div','zais-target');
  add(permissions,'small','','权限只适用于本机当前库。首次向模型发送本库内容时会再次确认；模型提出的写入与批量操作仍需确认。');
  const modeWrap=add(permissions,'section','zais-access-modes');
  add(modeWrap,'h4','','访问级别');
  add(modeWrap,'small','','只控制本库资料权限，不会开启联网搜索或其他授权。');
  const modeCards=add(modeWrap,'div','zais-mode-cards');let accessMode=['read','standard','full','custom'].includes(c.accessMode)?c.accessMode:'custom';
  const modeButtons={};
  for(const [id,title,detail] of [['read','只读','查资料、做分析、写草稿，不改动库内内容。'],['standard','标准','每次写入前核对，多个事项合并确认。'],['full','完全权限','明确、低风险的日常操作直接执行，敏感或批量操作仍需核对。']]){
    const b=button(modeCards,'',()=>selectAccessMode(id));b.type='button';b.classList.add('zais-mode-card');add(b,'strong','',title);add(b,'small','',detail);modeButtons[id]=b;
  }
  const modeState=add(permissions,'small');
  const accessAdvanced=add(permissions,'details','zais-advanced zais-access-advanced');add(accessAdvanced,'summary','','高级权限 · 自定义');
  const accessContent=add(accessAdvanced,'div','zais-access-content');
  add(accessContent,'small','','手动更改下方任一权限会切换到「自定义」。');
  const consent=add(accessContent,'div','zais-tools'),consentState=add(consent,'small');
  const revoke=button(consent,'撤销读取许可',()=>run('撤销读取许可',async()=>{
    await ai.revokeReadConsent();refreshConsent();report('已撤销。本库下次查阅时需重新确认，资料范围开关保持不变。');
  }));
  function refreshConsent(){const granted=ai.hasReadConsent();consentState.textContent=granted?'本库已授权 · 适用于已保存配置':'首次查阅时确认，授权后可复用';revoke.disabled=!granted}
  button(accessContent,'操作记录',()=>zOpenAccessLog(ai,box.ownerDocument));
  const vault=toggle(accessContent,'允许检索笔记并发送相关片段',c.allowVault);
  const business=toggle(accessContent,'允许读取并发送任务、日程和项目等业务资料',c.allowBusiness);
  const autoEvent=toggle(accessContent,'智能助理 · 明确的单次日程直接创建',c.autoEvent);
  add(accessContent,'small','','自动创建仅处理明确表达，写入当前库；发生冲突不写入，撤销仍需确认。');
  const autoTodo=toggle(accessContent,'智能助理 · 明确的待办直接创建',c.autoTodo);
  add(accessContent,'small','','自定义模式下，完成已有待办仍需确认。');
  const writes=toggle(accessContent,'允许小知提出笔记与项目资料写入建议',c.allowWrites);
  add(accessContent,'small','','写入建议、项目创建与批量操作仍须你核对并确认；项目创建不覆盖已有文件。');
  const storage=group('对话与记忆'),scene=group('知境 · 仅本机');
  const counts=toggle(scene,'首页显示事项数量和到时气泡',c.sceneCounts);
  const syncCounts=()=>{counts.disabled=!enabled.checked||!business.checked;if(counts.disabled)counts.checked=false};
  enabled.onchange=business.onchange=syncCounts;syncCounts();
  const syncWrites=()=>{writes.disabled=!enabled.checked||!vault.checked;if(writes.disabled)writes.checked=false};
  for(const el of [enabled,vault])el.addEventListener('change',syncWrites);syncWrites();
  const autoQuick=toggle(accessContent,'智能助理 · 明确的速记直接新建',c.autoQuick);
  add(accessContent,'small','','速记仅在本库新建笔记，不覆盖已有文件。');
  const autoFolder=toggle(accessContent,'智能助理 · 直接新建普通文件夹',c.autoFolder);
  add(accessContent,'small','','直接新建普通文件夹不要求发送笔记或业务资料；多层目录仍需确认。');
  const syncAuto=()=>{
    for(const [key,el,allowed] of [['autoEvent',autoEvent,business.checked],['autoTodo',autoTodo,business.checked],['autoQuick',autoQuick,vault.checked&&writes.checked],['autoFolder',autoFolder,true]]){
      el.name=key;el.disabled=!enabled.checked||!allowed;if(el.disabled)el.checked=false;
    }
  };
  for(const el of [enabled,business,vault,writes])el.addEventListener('change',syncAuto);syncAuto();
  function paintAccessMode(){for(const [id,b] of Object.entries(modeButtons)){b.setAttribute('aria-pressed',String(id===accessMode));b.classList.toggle('is-active',id===accessMode)}modeState.textContent=accessMode==='custom'?'当前为自定义，保留原有开关。选择上方任一模式即可重置。':'可检索未排除的笔记与业务资料。';}
  function selectAccessMode(mode){
    if(c!==ai.config)return report('配置已更新，请关闭后重新打开。',true);
    accessMode=mode;
    if(mode!=='custom'){
      vault.checked=business.checked=true;writes.checked=mode!=='read';
      autoEvent.checked=autoTodo.checked=autoQuick.checked=autoFolder.checked=mode==='full';
      syncCounts();syncWrites();syncAuto();syncExtras();
    }
    paintAccessMode();
  }
  for(const el of [vault,business,writes,autoEvent,autoTodo,autoQuick,autoFolder])el.addEventListener('change',()=>{accessMode='custom';paintAccessMode()});
  paintAccessMode();
  enabled.addEventListener('change',()=>{if(enabled.checked&&!c.enabled&&accessMode!=='custom')selectAccessMode(accessMode);if(!enabled.checked&&accessMode==='full'){accessMode='read';autoEvent.checked=autoTodo.checked=autoQuick.checked=autoFolder.checked=false;paintAccessMode()}});
  add(scene,'small','','需授权任务与日程。仅工作台可见时按提醒、开始或截止时间提示，不显示标题，不联网。共享屏幕可见数量，静默模式不弹气泡。');
  const memory=toggle(storage,'按范围向模型发送个人偏好与记忆',c.useMemory);
  add(storage,'small','','普通问答附偏好与助手记忆；复盘和周报沿用偏好。指定项目时仅附偏好与该项目记忆。仅聊天、直接联网与自定义技能不读取记忆文件。可在「＋ → 记忆与偏好」管理。');
  const network=group('联网搜索');
  const web=toggle(network,'允许联网搜索与阅读公开网页',c.allowWeb);
  add(network,'small','','自动模式优先从中国新闻网、IT之家获取新闻，在本机筛选。通用搜索和网页提取可免密钥试用，受网络和免费额度限制。');
  const service=field(network,'搜索服务','','select');
  add(service,'option','','自动 · 国内新闻优先，免密钥').value='auto';
  add(service,'option','','仅国内新闻与支持的报道').value='domestic';
  add(service,'option','','Tavily · 免密钥试用').value='tavily';
  add(service,'option','','Exa · 免密钥试用').value='exa';
  add(service,'option','','Brave Search · 网页搜索，需独立 API 密钥').value='brave';
  add(service,'option','','维基百科 · 仅手动选用，需网络可达').value='wiki';
  service.value=c.webProvider||'auto';
  const webKey=field(network,'Brave Search 密钥 · 保存在 Obsidian 密钥库','');
  webKey.type='password';webKey.autocomplete='new-password';webKey.placeholder='留空沿用已保存的搜索密钥';
  const webHelp=add(network,'small','','联网前核对目标与关键词或网址。自动模式下，通用查询先试 Tavily，失败时尝试 Exa。搜索服务不接收笔记或历史；结果交给模型。维基百科不是新闻搜索。');
  web.onchange=service.onchange=()=>{service.parentElement.hidden=webHelp.hidden=!web.checked;webKey.parentElement.hidden=!web.checked||service.value!=='brave'};web.onchange();
  const exclude=field(accessContent,'排除检索的库内路径（每行一个）',c.exclude.join('\n'),'textarea');
  exclude.rows=3;exclude.placeholder='私人资料/\n工作/保密.md';
  const index=group('本机笔记索引');
  add(index,'small','','仅在本机检索。重建使用已保存的权限和排除路径，不调用模型。');
  const indexState=add(index,'small'),indexTools=add(index,'div','zais-tools');
  const history=toggle(storage,'在本机保留对话历史',c.history);
  add(storage,'small','','聊天时最多带上当前会话最近 6 轮问答。关闭保存不影响当前对话，也不会清除历史。清除历史不删除偏好、记忆或服务商已收到的数据。');
  const storageTools=add(storage,'div','zais-tools');
  const brief=group('每日简报与项目预警'),semantic=group('语义检索 · 可选'),link=group('智能联动 · 技能 + MCP');
  const named=(el,key)=>{el.name=key;return el};
  const briefOn=named(toggle(brief,'在小知页显示简报，临近时亮点提示',c.briefEnabled),'briefEnabled');
  const guide=named(toggle(brief,'今日建议 · 晨间规划、白天跟进和晚间复盘',c.dayGuide),'dayGuide');
  add(brief,'small','','需要「内容授权」中的业务资料权限。简报只在本机计算，工作台可见时提醒，替代原到时气泡。22:00–07:00 及静默模式下不主动打扰。');
  const timing=add(brief,'div','zais-timing');
  function number(key,title,min,max){const el=named(field(timing,title,c[key]),key);el.type='number';el.min=min;el.max=max;el.step=1;return el}
  const hour=number('briefHour','简报时间（整点，北京时间）',0,23),lead=number('reminderMinutes','提前提醒（分钟）',5,120),stale=number('staleDays','项目停滞（天）',1,90);
  const semOn=named(toggle(semantic,'允许本机向量服务处理查询和候选片段',c.semanticEnabled),'semanticEnabled');
  add(semantic,'small','','需授权笔记检索。仅连接本机 OpenAI 兼容向量服务，不使用对话密钥。每次最多比较 24 段，不是全库向量索引。服务不可用时自动改用关键词。手机的本机地址指手机本身。');
  const local=add(semantic,'div','zais-timing'),base=named(field(local,'本机 API 基址',c.embeddingBase),'embeddingBase'),embed=named(field(local,'向量模型 ID',c.embeddingModel),'embeddingModel');
  base.placeholder='http://127.0.0.1:11434/v1';embed.maxLength=128;
  const semanticState=add(semantic,'small','zais-semantic-status');semanticState.setAttribute('role','status');
  const linkOn=named(toggle(link,'允许在「＋」中启动智能联动',c.linkEnabled),'linkEnabled');
  add(link,'small','','需在「内容授权」允许联网搜索，并在「＋ → 外部工具 · MCP」启用可信工具。当前模型根据问题规划最多 3 次查询，逐项确认后才发送参数。结果经你确认后再交给模型按技能整理。');
  function syncExtras(){
    for(const [el,permitted] of [[briefOn,business.checked],[guide,business.checked&&briefOn.checked],[semOn,vault.checked],[linkOn,web.checked]]){
      el.disabled=!enabled.checked||!permitted;if(el.disabled)el.checked=false;
    }
    timing.hidden=!briefOn.checked;local.hidden=!semOn.checked;semanticState.hidden=!semOn.checked;
  }
  for(const el of [enabled,business,vault,web,briefOn,semOn])el.addEventListener('change',syncExtras);syncExtras();
  const pages=[['模型连接',[connection,picker]],['内容授权',[permissions,network,link]],['本机数据',[storage,index,semantic]],['主动助理',[brief,scene]]];
  const nav=pages.map(([label],i)=>button(tabs,label,()=>selectPage(i)));
  function selectPage(i){
    if(fields.disabled)return;
    pages.forEach(([,groups],k)=>{
      nav[k].setAttribute('aria-pressed',String(i===k));
      for(const g of groups)g.hidden=k!==i;
    });
    box.dataset.page=String(i);body.scrollTop=0;
    if(i===1)refreshConsent();
    if(i!==0&&!enabled.checked)report('小知未启用，请先在「模型连接」中开启。');
    else if(notice.textContent.startsWith('小知未启用'))report('');
    target.textContent=(destination.textContent||'请先配置连接')+' · '+(model.value.trim()||'未选择模型');
  }
  connection.querySelector('h3').hidden=true;
  const excluded=add(permissions,'details','zais-advanced');add(excluded,'summary','','排除路径');
  vault.parentElement.after(excluded);excluded.append(exclude.parentElement);
  model.placeholder='填写服务商提供的模型 ID';
  box.showPermissions=()=>selectPage(1);
  box.showModel=()=>{selectPage(0);modelFold.open=keyState.dataset.state==='missing'};
  let busy=false,controller,revision=0;
  function config(){
    return {enabled:enabled.checked,provider:provider.value,baseUrl:url.value.trim(),model:model.value.trim(),stream:stream.checked,
      protocol:protocol.value,allowLanHttp:lan.checked,nativeRequest:transport.checked,nativeTools:nativeTools.checked,
      scenePet:c.scenePet,scenePace:c.scenePace,sceneCity:c.sceneCity,sceneAI:c.sceneAI&&enabled.checked&&provider.value===c.provider&&url.value.trim()===c.baseUrl&&model.value.trim()===c.model,
      sceneVoice:c.sceneVoice,sceneStyle:c.sceneStyle,sceneLevel:c.sceneLevel,sceneKinds:c.sceneKinds,
      accessMode,allowVault:vault.checked,allowBusiness:business.checked,allowWrites:writes.checked,allowWeb:web.checked,webModeVersion:2,webProvider:service.value,sceneCounts:counts.checked,useMemory:memory.checked,history:history.checked,
      autoEvent:autoEvent.checked,autoTodo:autoTodo.checked,autoQuick:autoQuick.checked,autoFolder:autoFolder.checked,dayGuide:guide.checked,
      briefEnabled:briefOn.checked,briefHour:hour.valueAsNumber,reminderMinutes:lead.valueAsNumber,staleDays:stale.valueAsNumber,
      semanticEnabled:semOn.checked,embeddingBase:base.value.trim(),embeddingModel:embed.value.trim(),linkEnabled:linkOn.checked,
      exclude:exclude.value.split('\n').map(s=>s.trim()).filter(Boolean)};
  }
  function report(text,error=false){notice.textContent=text;notice.classList.toggle('is-error',error)}
  const keyLabels={session:'仅本次运行有效 · 重载后会恢复原密钥或需要重新输入',stored:'已从 Obsidian 密钥库读取密钥',local:'未配置密钥 · 仅限允许免密的本地服务',missing:'此端点没有可用密钥，请在下方填写',error:'密钥库读取失败，请检查 Obsidian 客户端'};
  function paintKey(){
    keyState.textContent=key.value.trim()?(persist.checked?'保存时将写入密钥库':'新密钥仅本次有效，重载后不会保留'):
      persist.checked&&keyState.dataset.state==='session'?'保存时将当前会话密钥写入密钥库':keyLabels[keyState.dataset.state]||'';
  }
  key.oninput=()=>{paintKey();fillModels();report('')};persist.onchange=paintKey;
  async function showEndpoint(){
    const id=++revision,draft=config();
    keyState.dataset.state='';keyState.textContent='';
    try{destination.textContent='对话请求：'+zAIEndpoint(draft)+zAIPath(draft)}
    catch(error){destination.textContent=error.message;return}
    let state;
    try{state=await ai.provider.keyState(draft)}catch{state='error'}
    if(id!==revision||ai.settingsDialog!==box)return;
    keyState.dataset.state=state;paintKey();
    if(draft.enabled&&(state==='missing'||state==='error'))modelFold.open=true;
  }
  function resetEndpoint(){
    key.value=webKey.value='';persist.checked=false;fillModels();manual.open=false;
    accessMode=c.enabled?'custom':'standard';paintAccessMode();
    enabled.checked=vault.checked=business.checked=writes.checked=memory.checked=history.checked=web.checked=false;syncCounts();syncWrites();syncAuto();syncExtras();web.onchange();
    modelFold.open=true;report('端点已更改，请重新启用并检查内容授权。');showEndpoint();
  }
  provider.onchange=()=>{
    const p=zAIPresets.find(p=>p.id===provider.value);
    protocol.value='chat';lan.checked=transport.checked=false;nativeTools.checked=true;
    url.value=p.baseUrl;model.value='';syncProtocol();resetEndpoint();
  };
  url.oninput=()=>{model.value='';lan.checked=transport.checked=false;syncProtocol();resetEndpoint()};
  protocol.onchange=lan.onchange=transport.onchange=()=>{syncProtocol();fillModels();report('');showEndpoint()};
  function refreshIndex(){indexState.textContent=ai.index.status();pause.textContent=ai.index.paused?'继续':'暂停';semanticState.textContent=ai.semanticStatus||'保存后在笔记检索时按需连接；服务不可用时回退到关键词。'}
  async function run(label,work,hint='请检查本机存储后重试。',testing=false){
    if(busy)return;
    busy=true;fields.disabled=test.disabled=save.disabled=true;
    close.disabled=!testing;cancel.hidden=!testing;report(label+'中…');
    try{await work()}
    catch(error){if(testing)manual.open=true;report(controller?.signal.aborted?'已取消测试。':label+'失败。'+(testing&&error instanceof ZAIProviderError?error.message:hint),true)}
    finally{
      controller=null;busy=fields.disabled=test.disabled=save.disabled=close.disabled=false;
      cancel.hidden=true;refreshIndex();
    }
  }
  function validated(requireModel=true){
    const draft=config();
    if(requireModel&&!draft.enabled){
      if(key.value.trim()){selectPage(0);modelFold.open=true;report('请先启用小知，或清空新密钥再保存。',true);return}
      Object.assign(draft,{accessMode:'read',allowVault:false,allowBusiness:false,allowWrites:false,allowWeb:false,sceneCounts:false,useMemory:false,history:false,autoEvent:false,autoTodo:false,autoQuick:false,autoFolder:false});
      if(!draft.baseUrl&&draft.provider==='custom')return draft;
    }
    try{draft.baseUrl=zAIEndpoint(draft)}catch(error){selectPage(0);modelFold.open=true;report(error.message,true);url.focus();return}
    if(requireModel&&draft.enabled&&!draft.model){selectPage(0);report('请选择模型，或手动填写模型 ID。',true);models.focus();return}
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
    key.value='';persist.checked=false;fillModels();await ai.provider.forget(config());await showEndpoint();
  });
  async function changeIndex(method){
    if(method!=='pause'&&(!ai.config.enabled||!ai.config.allowVault))return report('请先启用小知并保存笔记检索授权。',true);
    report('');
    try{await ai.index[method]();refreshIndex()}catch{report('操作失败，请检查检索权限。',true)}
  }
  button(indexTools,'重建索引',()=>changeIndex('rebuild'));
  const pause=button(indexTools,'暂停',()=>changeIndex(ai.index.paused?'resume':'pause'));
  confirmAction(indexTools,'清除索引','清除本机索引？原始笔记不会被删除。',()=>ai.index.clear());
  confirmAction(storageTools,'清除历史','永久清除本机全部对话历史？此操作无法撤销。',()=>ai.store.clear());
  button(storageTools,'管理个人偏好与常用指令',()=>{box.close();ai.editMemory()});
  const cancel=button(actions,'取消更新',()=>controller?.abort());cancel.hidden=true;
  const test=button(row,'更新列表',()=>{
    const draft=validated(false);if(!draft)return;
    return run('更新模型列表',async()=>{
      controller=new AbortController();
      const names=await ai.provider.test(draft,key.value.trim(),controller.signal);
      if(controller.signal.aborted)return report('已取消测试。');
      const secret=key.value.trim();
      fillModels([...new Set(names.filter(name=>name.trim()&&(!secret||!name.includes(secret))))]);
      manual.open=!available.length;
      report(available.length?`已获取 ${available.length} 个模型。请选择对话模型后保存。`:'服务未返回模型，请手动填写模型 ID。');
      models.scrollIntoView({block:'nearest'});
    },'请检查地址、密钥及网络，或手动填写模型 ID。',true);
  });
  button(picker,'测试连接',()=>{
    const draft=validated(false);if(!draft)return;
    if(!draft.model){manual.open=true;model.focus();return report('请先选择模型或手动填写模型 ID。',true)}
    return run('测试连接',async()=>{
      controller=new AbortController();await ai.provider.ping(draft,key.value.trim(),controller.signal);
      if(!controller.signal.aborted)report('连接成功，模型已返回文本。设置尚未保存。');
    },'请核对协议、基址与模型 ID。',true);
  });
  add(picker,'small','','测试仅发送一条简短消息，可能计费。不发送笔记，也不依赖模型列表。');
  const save=button(actions,'保存设置',()=>{
    if(c!==ai.config)return report('配置已更新，请关闭后重新打开。',true);
    const draft=validated();if(!draft)return;
    if(draft.briefEnabled)for(const el of [hour,lead,stale])if(!Number.isInteger(el.valueAsNumber)||!el.validity.valid){selectPage(3);report(`请输入 ${el.min} 到 ${el.max} 的整数。`,true);el.focus();return}
    try{zAIConfig(draft)}catch(e){selectPage(e.message.includes('语义')?2:e.message.includes('排除')?1:0);accessAdvanced.open=excluded.open=true;report(e.message,true);return}
    return run('保存设置',async()=>{
      let state;
      if(draft.enabled){
        if(draft.accessMode==='full'&&c.accessMode!=='full'&&!await zConfirmAccess(ai,box.ownerDocument)){report('已取消授权，未保存。');return}
        try{
          if(key.value.trim())await ai.provider.setKey(draft,key.value.trim(),persist.checked);
          else if(persist.checked&&await ai.provider.keyState(draft)==='session')await ai.provider.persistSession(draft);
          state=await ai.provider.keyState(draft);
        }catch{modelFold.open=true;report('密钥读写或回读验证失败，设置未保存。请检查密钥库或改用仅本次运行。',true);return}
        if(persist.checked&&state!=='stored'){modelFold.open=true;report('没有可保存的密钥，请先输入。',true);return}
        key.value='';persist.checked=false;await showEndpoint();
      }
      if(draft.allowWeb&&draft.webProvider==='brave'){
        if(!secrets?.setSecret||!secrets?.getSecret)return report('当前客户端缺少密钥库，请升级或选择百科搜索。',true);
        if(webKey.value.trim())await secrets.setSecret(zWebSecret,webKey.value.trim());
        if(!await secrets.getSecret(zWebSecret))return report('请先填写 Brave Search 独立密钥。',true);
      }
      if(c!==ai.config)return report('配置已更新，请关闭后重新打开。',true);
      await ai.configure(draft);box.close();new Notice(draft.enabled?'模型设置已保存。'+keyLabels[state]:'连接设置已保存，小知未启用');
    },'请核对密钥状态与本机存储权限。');
  },'mod-cta');
  box.oncancel=e=>{if(close.disabled)e.preventDefault()};
  box.onclose=()=>{
    controller?.abort();key.value='';webKey.value='';clearInterval(timer);box.remove();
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
  const voice=toggle(pet,'开启小知主动表达',c.sceneVoice);
  const options=add(pet,'div','zais-scene-options');
  voice.onchange=()=>{options.hidden=!voice.checked};voice.onchange();
  function choice(label,values,current){
    const select=field(options,label,'','select');
    for(const [key,text] of Object.entries(values))add(select,'option','',text).value=key;
    select.value=current;return select;
  }
  const style=choice('表达风格',zPetStyles,c.sceneStyle),level=choice('主动程度',zPetLevels,c.sceneLevel);
  add(options,'small','','知境每次只说一句，22:00–07:00（北京时间）安静陪伴。长按或右键可稍后再看、今天跳过或暂停同类话题三天。独立日程闹钟不受影响。');
  add(options,'h3','zx-pref-heading','提醒内容');
  add(options,'small','','勾选只决定显示范围，不会新增授权。业务提醒需在小知设置中启用小知、允许读取业务数据，并开启首页事项数量和到时气泡。知识提醒仅使用已授权的观察线索。');
  const kinds=Object.entries(zPetKinds).map(([key,text])=>[key,toggle(options,text,c.sceneKinds.includes(key))]);
  button(options,'重置提醒反馈',()=>{
    zSceneReset(ai);
    for(const scene of ai.scenes)scene.paint();
    report('已重置提醒反馈，立即生效。');
  });
  const pace=toggle(pet,'仅在本机感知忙闲',c.scenePace);
  add(pet,'small','','根据已加载的独立待办和日程调整语气，不读笔记正文，不显示具体事项，也不发给模型。');
  const foot=add(box,'footer'),notice=add(foot,'div');notice.setAttribute('role','status');
  function report(text,error=false){notice.textContent=text;notice.classList.toggle('is-error',error)}
  const weather=toggle(pet,'跟随城市天气换装',!!c.sceneCity);
  const cities=add(pet,'div','zais-pet-city');
  add(cities,'small','','搜索会把城市名发给 Open-Meteo。保存后，横幅可见时约每 30 分钟、向小知询问天气时，使用所选城市的粗略坐标查询。不使用 GPS，不向天气服务发送问题或笔记。');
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
      await ai.configure({...c,scenePet:local.checked,scenePace:pace.checked,sceneCity:weather.checked?results[+city.value]:null,sceneAI:words.checked,
        sceneVoice:voice.checked,sceneStyle:style.value,sceneLevel:level.value,sceneKinds:kinds.filter(([,el])=>el.checked).map(([key])=>key)});
      box.close();new Notice('已保存本机陪伴设置。');
    }catch{save.disabled=false;report('保存失败，请检查本机存储。',true)}
  },'mod-cta');
  box.onclose=()=>{cityOp?.abort();box.remove();if(ai.petDialog===box)ai.petDialog=null};box.showModal();
}
