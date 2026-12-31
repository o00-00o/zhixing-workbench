// This dialog owns no backup data. Re-read the selected file for each operation.
function zOpenHealth(owner){
  if(owner.healthDialog?.open){owner.healthDialog.focus();return owner.healthDialog}
  const {vault,workspace}=owner.app,doc=workspace.containerEl?.ownerDocument||document;
  const box=owner.healthDialog=add(doc.body,'dialog','zh-health zh-theme-'+zThemeKey(owner.options.theme));
  box.setAttribute('aria-label','健康中心');
  box.onclose=()=>{box.remove();if(owner.healthDialog===box)owner.healthDialog=null};
  const head=add(box,'header','zhh-row');add(head,'strong','','健康中心');
  const close=button(head,'×',()=>box.close(),'zhh-close');close.setAttribute('aria-label','关闭健康中心');
  const body=add(box,'div','zhh-body'),summary=add(body,'section','zhh-summary');
  const report=add(summary,'div','zhh-report'),risk=add(summary,'div','zhh-error');
  const checks=add(summary,'div','zhh-row');
  button(checks,'重新检查',()=>scan(false));
  button(checks,'深度检查',()=>confirmAction('深度检查','额外核对库内文件与链接，只读不修改。文件较多时可能需要更长时间。','开始深查',()=>scan(true)));
  const fixes=add(body,'div','zhh-row');
  button(fixes,'操作快照与修复',()=>child(()=>zHealthGuardPanel(owner)),'zhh-main');
  button(fixes,'索引核对与修复 · 旧备份',()=>child(()=>zOpenBackup(owner)));
  const findings=add(body,'div','zhh-findings');
  const backups=add(body,'section');add(backups,'strong','','数据备份');
  const privacy='备份是明文 JSON，含个人记录和备注，可能随知识库同步。请妥善保管。';
  const policy='开启后仅在插件运行时每天检查一次，有变化才备份。按 7 日、4 周、6 月分层保留，过期的本机自动备份移入库内回收站。';
  add(backups,'small','',privacy);add(backups,'small','',policy);
  const tools=add(backups,'div','zhh-row');
  button(tools,'立即备份',()=>confirmAction('新建手动备份',privacy,'确认备份',()=>run(async()=>{
    const path=await zHealthSave(owner,false);
    if(box.open)list(path);
    return '已备份至 '+path;
  })),'zhh-main');
  const auto=button(tools,'自动备份',()=>{
    const change=enabled=>run(async()=>{await zHealthSetAuto(owner,enabled);drawAuto();return enabled?'已开启本机自动备份':'已关闭本机自动备份'});
    if(zHealthAutoEnabled(owner))return change(false);
    confirmAction('开启自动备份',privacy+policy,'确认开启',()=>change(true));
  });
  function drawAuto(){
    const active=zHealthAutoEnabled(owner);
    auto.textContent='自动备份：'+(active?'已开启':'已关闭');auto.setAttribute('aria-pressed',String(active));
  }
  const files=add(body,'section');add(files,'strong','','校验与差异恢复');
  add(files,'small','','选择库内备份或导入本地 JSON（最大 16 MiB）。先预览差异，确认后才恢复。');
  const select=add(files,'select');select.setAttribute('aria-label','库内备份');
  const picker=add(files,'input');picker.type='file';picker.accept='.json,application/json';picker.hidden=true;
  const source=add(files,'small','zhh-source'),actions=add(files,'div','zhh-row');
  let local=null;
  button(actions,'导入本地 JSON',()=>picker.click());
  const verify=button(actions,'校验备份',()=>inspect(false));
  const restore=button(actions,'差异恢复',()=>inspect(true),'zhh-main');
  const status=add(box,'div','zhh-status');status.setAttribute('role','status');
  const prompt=add(box,'section','zhh-prompt');prompt.hidden=true;
  let busy=false;
  const info=(text,error=false)=>{status.textContent=text;status.classList.toggle('zhh-error',error)};
  function selected(){
    source.textContent=local?'本地文件：'+local.name:select.value;
    verify.disabled=restore.disabled=!local&&!select.value;
    info('');
  }
  function list(path=select.value){
    const names=vault.getFiles().filter(f=>/^(?:知行\/)?备份\/知行-[^/]+\.json$/.test(f.path)).sort((a,b)=>(b.stat?.mtime||0)-(a.stat?.mtime||0)).map(f=>f.path);
    local=null;select.replaceChildren();
    add(select,'option','',names.length?'请选择库内备份':'暂无库内备份').value='';
    for(const name of names)add(select,'option','',name).value=name;
    select.value=names.includes(path)?path:(names[0]||'');selected();
  }
  select.onchange=()=>{local=null;selected()};
  function checkSize(size){
    if(!Number.isSafeInteger(size)||size<0||size>zBackupLimit)throw Error('无法确认文件大小或超过 16 MiB，未读取。');
  }
  picker.onchange=()=>{
    const file=picker.files[0];picker.value='';if(!file)return;
    select.value='';local=null;selected();
    try{checkSize(file.size);local=file;selected()}catch(e){info(e.message,true)}
  };
  function inspect(preview){
    return run(async()=>{
      const file=local||vault.getAbstractFileByPath(select.value);
      if(!file)throw Error('找不到备份，请重新打开健康中心。');
      checkSize(local?file.size:file.stat?.size);
      const text=await (local?file.text():vault.read(file));
      if(!box.open)return;
      if(preview){await openChild(()=>zHealthRestore(owner,text));return}
      const data=await zHealthVerify(owner,text);
      return data.version===3?'格式及 SHA-256 校验通过 · 版本 3':`格式校验通过 · 版本 ${data.version}（旧版无摘要）`;
    });
  }
  function confirmAction(title,detail,label,action){
    const focus=doc.activeElement;
    body.inert=true;prompt.hidden=false;info('');
    add(prompt,'strong','',title);add(prompt,'small','',detail);
    const row=add(prompt,'div','zhh-row');
    function dismiss(){prompt.replaceChildren();prompt.hidden=true;body.inert=false;focus?.focus()}
    button(row,'取消',dismiss).focus();button(row,label,()=>{dismiss();return action()},'zhh-main');
  }
  async function run(action){
    if(busy||!box.open)return;
    busy=true;body.inert=true;info('正在处理…');
    try{const message=await action();if(box.open)info(message||'')}
    catch(e){if(box.open)info(e.message||'操作未完成，请重试。',true)}
    finally{busy=false;body.inert=false}
  }
  async function openChild(open){
    const panel=await open();
    panel?.addEventListener('close',()=>{if(box.open)scan(false,true)},{once:true});
  }
  function child(open){return run(()=>openChild(open))}
  function scan(deep,refresh=false){
    return run(async()=>{
      report.replaceChildren();findings.replaceChildren();risk.textContent=zHealthRisk(owner);
      if(refresh){drawAuto();list()}
      const {score,critical,counts,checkedAt,groups,issues}=await zHealthCheck(owner,{deep});
      if(!box.open)return;
      const row=add(report,'div','zhh-row');
      add(row,'strong',critical?'zhh-error':'',score+' 分');
      add(row,'b','',critical?'有错误待处理':issues.length?`${issues.length} 条提示`:'未发现异常');
      add(report,'div','',`待办 ${counts.todos}　日程 ${counts.events}　项目 ${counts.projects}`);
      const details=add(report,'details');
      add(details,'summary','',`${deep?'深度':'常规'}检查 · ${groups.length} 组 · ${new Date(checkedAt).toLocaleTimeString()}`);
      add(details,'small','',groups.join('、'));
      for(const {level,group,title,detail} of issues){
        const item=add(findings,'details','zhh-'+level),line=add(item,'summary');
        add(line,'b','',({error:'错误',warn:'注意',info:'提示'})[level]+' · '+group+'　');
        add(line,'span','',title);add(item,'small','',detail);
      }
    });
  }
  box.showModal();scan(false,true);return box;
}
