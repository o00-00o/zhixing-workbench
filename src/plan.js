const planNames={home:'日历 A',work:'日历 B',personal:'日历 C',inbox:'待办清单'};
const zFallbackColors={home:'#3b82f6',work:'#f59e0b',personal:'#8b5cf6',inbox:'#14b8a6'};
function zValidColor(value){return typeof value==='string'&&/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)}
function zCalendarColor(config,calendar){return zValidColor(config?.colors?.[calendar])?config.colors[calendar]:zFallbackColors[calendar]||'#64748b'}
function zCalendarName(config,calendar){return config?.names?.[calendar]||({home:'日历 1',work:'日历 2',personal:'日历 3',inbox:'收件箱'}[calendar]||'日历')}
const zKey='zhixing-planner-v1';
function zAgenda(records){
  return records.filter(i=>i.kind==='event'&&i.state!=='deleted'&&i.start).map(i=>{
    const first=i.start.slice(0,10),end=i.end||first;
    const last=!i.end?first:end.length===10||end.endsWith('T00:00')?ZIcal.shift(end.slice(0,10),-1440):end.slice(0,10);
    return {id:i.id,calendar:i.calendar,title:i.title||'未命名',first,last,full:!i.end||i.start?.length===10,from:i.start?.slice(11),to:end.endsWith('T00:00')?'24:00':end.slice(11)};
  }).sort((a,b)=>a.first.localeCompare(b.first)||(a.from||'').localeCompare(b.from||''));
}
function zConnection(root,plan){
  const box=add(root,'section','zx-connect'),config=plan.config;
  add(box,'h3','','CalDAV 直连');
  add(box,'small','','只需一个 CalDAV 入口。先在 Obsidian 钥匙串创建专用凭据，再查找日历。颜色从群晖日历读取，日程页不显示日历名称。请使用可信、无跳转的地址。');
  const input=(name,value,parent=box)=>{
    const label=add(parent,'label');add(label,'span','',name);
    const field=add(label,'input');field.type='text';field.value=value||'';field.autocomplete='off';return field;
  };
  const entry=input('CalDAV 地址',config?.entry);entry.placeholder='https://NAS:5001/caldav/';
  const user=input('账号',config?.user);
  const keyLabel=add(box,'label');add(keyLabel,'span','','专用钥匙串条目');
  const secret=add(keyLabel,'select');add(secret,'option','','请选择已有条目').value='';
  for(const name of plan.owner.app.secretStorage?.listSecrets?.()||[])add(secret,'option','',name).value=name;
  secret.value=config?.secret||'';
  const consent=add(box,'label','zc-http'),http=add(consent,'input');http.type='checkbox';http.checked=!!config?.httpOrigin;
  add(consent,'span','','允许此局域网 HTTP 地址：账号、密码和日程不加密，仅限可信私网。推荐 HTTPS。');
  const discover=button(box,'查找日历',()=>run(true),'mod-cta');
  const choices=add(box,'div','zc-choices');
  const advanced=add(box,'details');add(advanced,'summary','','高级：手动填写集合地址（可选）');
  const fields=Object.entries(planNames).map(([key,name])=>[key,input(name,config?.urls[key],advanced)]);
  advanced.open=!!config&&!config.entry;
  let found=[];
  function risk(){consent.hidden=!([entry,...fields.map(([,f])=>f)].some(f=>/^http:/i.test(f.value.trim())))}
  function invalidate(){choices.replaceChildren();http.checked=false;risk()}
  entry.oninput=()=>{for(const [,f] of fields)f.value='';invalidate()};
  user.oninput=secret.onchange=()=>{http.checked=false;risk()};
  for(const [,f] of fields)f.oninput=invalidate;
  risk();
  function render(rows){
    found=rows;
    choices.replaceChildren();
    add(choices,'small','',`找到 ${rows.length} 个集合。只选需要同步的日历，其他保持「不接入」。`);
    for(const [key,field] of fields){
      const wrap=add(choices,'label');add(wrap,'span','',planNames[key]);
      const select=add(wrap,'select');select.dataset.key=key;
      add(select,'option','','不接入').value='';
      for(const row of rows){
        if(row.types.length&&!row.types.includes(key==='inbox'?'VTODO':'VEVENT'))continue;
        const name=rows.some(other=>other!==row&&other.name===row.name)?`${row.name} · ${decodeURIComponent(new URL(row.url).pathname)}`:row.name;
        const option=add(select,'option','',name);option.value=row.url;option.title=row.url;
      }
      select.value=field.value;if(!select.value){select.value='';field.value=''}
      select.onchange=()=>{field.value=select.value};
    }
  }
  if(config?.entry)render([...new Map(Object.entries(config.urls).map(([key,url])=>[url,{url,name:config.names?.[key]||decodeURIComponent(new URL(url).pathname),types:[],color:config.colors?.[key]||''}])).values()]);
  const label=add(box,'label','zc-auto'),auto=add(label,'input');auto.type='checkbox';auto.checked=!!config?.auto;
  add(label,'span','','启用定时双向同步，包括已确认的删除');
  add(box,'small','','测试时只读，但会向填写的地址发送凭据。保存后停用旧快照；绑定记录后不能直接换账号或对应集合。');
  const report=add(box,'small','',plan.status);report.setAttribute('role','status');
  const test=button(box,'测试连接并保存',()=>run(false),'zc-save');
  async function run(finding){
    if(test.disabled)return;
    box.inert=true;test.disabled=discover.disabled=true;report.textContent=finding?'正在查找日历…':'正在只读测试…';
    try{
      const urls=Object.fromEntries(fields.map(([key,field])=>[key,field.value.trim()]));
      const input={urls,entry:entry.value.trim(),user:user.value.trim(),secret:secret.value,auto:auto.checked,allowHttp:http.checked};
      if(finding){
        const rows=await plan.discover(input);render(rows);advanced.open=false;report.textContent='请选择日历后测试并保存。';return;
      }
      const colors={},names={};
      for(const [key,field] of fields){
        const url=field.value.trim();if(!url)continue;
        const row=found.find(r=>r.url===url);
        if(row){
          if(zValidColor(row.color))colors[key]=row.color;
          if(row.name)names[key]=row.name.slice(0,100);
        }else if(config?.urls?.[key]===url){
          if(zValidColor(config.colors?.[key]))colors[key]=config.colors[key];
          if(config.names?.[key])names[key]=config.names[key];
        }
      }
      await plan.configure({...input,colors,names});
      report.textContent=plan.status;
    }catch(e){report.textContent=(finding?'查找失败。':'保存失败，原设置未改变。')+(e.status?`HTTP ${e.status} · `:'')+e.message}
    finally{box.inert=false;test.disabled=discover.disabled=false}
  }
  return button(box,'关闭自动同步',()=>{
    try{plan.pause();auto.checked=false;report.textContent=plan.status}catch(e){report.textContent=e.message;new Notice(e.message)}
  });
}
function zAssert(ok,message){if(!ok)throw Error(message)}
function zContent(x){
  return JSON.stringify([x.uid,x.kind,x.title,x.start||'',x.end||'',x.due||'',!!x.done,x.notes||'',x.location||'',x.alarm??null]);
}
function zIcalMillis(ics,key){
  const match=new RegExp(`^${key}:(\\d{8})T(\\d{6})Z$`,'im').exec(ics||'');
  if(!match)return 0;
  const [,day,clock]=match,iso=`${day.slice(0,4)}-${day.slice(4,6)}-${day.slice(6,8)}T${clock.slice(0,2)}:${clock.slice(2,4)}:${clock.slice(4,6)}Z`,time=Date.parse(iso);
  return Number.isSafeInteger(time)&&new Date(time).toISOString().slice(0,19)+'Z'===iso?time:0;
}
function zConfig(input){
  const {user,secret,urls}=input;
  zAssert(user&&secret,'请填写账号和已创建的钥匙串条目名称');
  const result={};
  const allowed=input.allowHttp===true||!!input.httpOrigin;
  const entry=input.entry?ZDav.collection(input.entry,allowed):'';
  for(const k of Object.keys(planNames))if(urls[k])result[k]=ZDav.collection(urls[k],allowed);
  const all=Object.values(result);
  zAssert(all.length,'请先查找日历并至少选一个集合');
  const origin=new URL(entry||all[0]).origin;
  zAssert(all.every(s=>new URL(s).origin===origin),'入口和所有集合必须使用相同协议、服务器和端口');
  const eventURLs=Object.entries(result).filter(([k])=>k!=='inbox').map(([,v])=>decodeURIComponent(v));
  zAssert(new Set(eventURLs).size===eventURLs.length,'请勿将同一日历重复分配到多个日程分类');
  const httpOrigin=origin.startsWith('http:')?origin:'';
  zAssert(!input.httpOrigin||input.httpOrigin===httpOrigin,'请重新确认 HTTP 地址');
  const colors={},names={};
  for(const k of Object.keys(planNames))if(result[k]){
    if(zValidColor(input.colors?.[k]))colors[k]=input.colors[k];
    if(typeof input.names?.[k]==='string'&&input.names[k].trim())names[k]=input.names[k].trim().slice(0,100);
  }
  return {user,secret,entry,httpOrigin,urls:result,auto:!!input.auto,colors,names};
}
class ZPlan {
  constructor(owner){
    this.owner=owner;this.listeners=new Set();this.status='本机保存 · 未连接';
    this.store={revision:0,rows:[],config:null};
    try{
      const saved=owner.app.loadLocalStorage(zKey);
      if(saved!=null){
        zAssert(Array.isArray(saved.rows)&&Number.isSafeInteger(saved.revision),'无法识别本地记录');
        if(saved.config)saved.config=zConfig(saved.config);
        this.store=saved;
        if(saved.config)this.status='已配置 · 等待同步';
      }
    }catch{this.unavailable=true;this.status='本机存储不可用，已暂停编辑与同步。请检查 Obsidian 版本和存储空间。'}
  }
  subscribe(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn)}
  notify(){for(const fn of this.listeners)fn()}
  metadata(item){
    const tags=Array.isArray(item.tags)?item.tags.filter(t=>typeof t==='string').map(t=>t.trim().replace(/^#+/,'')):[];
    return {project:typeof item.project==='string'?item.project:'',important:!!item.important,urgent:!!item.urgent,tags:[...new Set(tags.filter(Boolean))]};
  }
  items(){return this.store.rows.map(r=>({...r,...this.metadata(r),
    createdAt:r.createdAt??zIcalMillis(r.ics,'CREATED'),updatedAt:r.updatedAt??zIcalMillis(r.ics,'LAST-MODIFIED'),
    completedAt:r.done?(r.completedAt??zIcalMillis(r.ics,'COMPLETED')):0}))}
  get config(){return this.store.config}
  guard(){
    zAssert(!this.closed&&!this.unavailable,'当前本机存储不可用');
    const saved=this.owner.app.loadLocalStorage(zKey);
    zAssert((saved?.revision??0)===this.store.revision,'数据已在别处更改，请重新加载插件');
  }
  commit(rows,config=this.config){
    this.guard();
    const next={revision:this.store.revision+1,rows,config};
    zAssert(JSON.stringify(next).length<=1800000,'记录超过本机容量限制，请减少同步范围');
    try{
      this.owner.app.saveLocalStorage(zKey,next);
      zAssert(this.owner.app.loadLocalStorage(zKey)?.revision===next.revision,'未保存');
    }catch{throw Error('本机保存失败，请检查空间并重新加载。未确认的操作请先核对服务器。')}
    this.store=next;
  }
  current(item){
    zAssert(!this.busy,'正在同步，请稍后再试');
    const old=this.store.rows.find(x=>x.id===item.id);
    zAssert(old&&old.rev===item.rev,'记录已更新，请重新打开');return old;
  }
  replace(old,...items){
    this.commit([...this.store.rows.filter(x=>x!==old),...items]);this.notify();
  }
  mark(item){
    const old=this.current(item);
    zAssert(old.state!=='deleted','请先撤销删除');
    this.replace(old,{...old,...this.metadata({...old,...item}),updatedAt:Date.now(),rev:old.rev+1});
  }
  save(item){
    zAssert(!this.busy,'正在同步，请稍后再试');
    const old=item.id?this.current(item):null;
    zAssert(!old?.readonly&&!['conflict','deleted'].includes(old?.state),'该项不能编辑');
    zAssert(!old||old.kind===item.kind&&(!old.linked||item.calendar===old.calendar),'不能更改同步日历或记录类型');
    if(!item.calendar&&item.kind==='event')item={...item,calendar:['home','work','personal'].includes(this.owner.options?.defaultCalendar)?this.owner.options.defaultCalendar:'home'};
    const connected=!!this.config?.urls?.[item.calendar];
    const linked=!!(old?.linked||item.linked||(!old&&connected));
    zAssert(!linked||connected,'该日历尚未接入，请先检查 CalDAV 设置');
    zAssert(item.title?.trim()&&Object.hasOwn(planNames,item.calendar),'请检查标题和日历');
    const uid=old?.uid||crypto.randomUUID();
    const fields=ZIcal.parse(ZIcal.encode({...item,uid},old?.ics||''));
    if(old&&linked===old.linked&&item.calendar===old.calendar&&zContent(fields)===zContent(old))return this.mark(item);
    const now=Date.now();
    const row={...old,...fields,...this.metadata({...old,...item}),createdAt:old?(old.createdAt||zIcalMillis(old.ics,'CREATED')):now,
      updatedAt:now,completedAt:fields.kind==='todo'&&fields.done?(old?.done?(old.completedAt||zIcalMillis(old.ics,'COMPLETED')):now):0,
      id:old?.id||crypto.randomUUID(),calendar:item.calendar,linked,
      state:linked?'pending':'local',rev:(old?.rev||0)+1};
    this.replace(old,row);
    return row;
  }
  remove(item){
    const r=this.current(item);
    zAssert(!r.readonly&&['local','pending','clean'].includes(r.state),'此项无法删除');
    if(!r.linked)this.replace(r);
    else this.replace(r,{...r,state:'deleted',before:r.state,updatedAt:Date.now(),rev:r.rev+1});
  }
  restore(item){
    const r=this.current(item);zAssert(r.state==='deleted','无法撤销');
    this.replace(r,{...r,state:r.before,updatedAt:Date.now(),rev:r.rev+1});
  }
  resolve(item,mode){
    const r=this.current(item);zAssert(r.state==='conflict'&&['copy','remote'].includes(mode),'无法处理冲突');
    const rows=[];
    if(r.remote)rows.push({...r.remote,...this.metadata(r),id:r.id,rev:r.rev+1});
    if(mode==='copy'){
      const {kind,title,start,end,due,done,alarm,location,notes,calendar}=r;
      rows.push({kind,title,start,end,due,done,alarm,location,notes,calendar,...this.metadata(r),uid:crypto.randomUUID(),id:crypto.randomUUID(),createdAt:Date.now(),updatedAt:Date.now(),completedAt:done?r.completedAt||0:0,state:'local',linked:false,rev:1});
    }
    this.replace(r,...rows);
  }
  async client(config){
    const password=await this.owner.app.secretStorage?.getSecret(config.secret);
    zAssert(password,'未找到凭据。请在 Obsidian 钥匙串创建专用条目（需 1.11.4+）');
    return new ZDav(requestUrl,config.user,password,config.httpOrigin);
  }
  async discover(input){
    this.guard();zAssert(!this.busy,'请等待同步完成');
    zAssert(input.entry,'请填写一个 CalDAV 入口地址');
    const config=zConfig({...input,urls:{home:input.entry}});
    const dav=await this.client(config);this.guard();return dav.discover(config.entry);
  }
  async configure(input){
    zAssert(!this.busy,'请等待当前操作结束');this.guard();
    const config=zConfig(input);
    for(const row of this.store.rows)if(row.linked){
      zAssert(this.config.user===config.user&&this.config.urls[row.calendar]===config.urls[row.calendar],
        '已有绑定记录，不能更换对应账号或集合。可暂停同步。');
      const mixed=Object.values(config.urls).filter(u=>decodeURIComponent(u)===decodeURIComponent(config.urls[row.calendar])).length>1;
      zAssert(!mixed||(row.kind==='todo')===(row.calendar==='inbox'),'已绑定的混合日历不能重新拆分，请保留原映射');
    }
    this.busy=true;
    try{
      const dav=await this.client(config);
      for(const url of new Set(Object.values(config.urls))){this.guard();await dav.probe(url)}
      this.commit(this.store.rows,config);this.status='只读测试通过 · 尚未执行同步';
    }finally{this.busy=false;this.notify()}
  }
  pause(){
    zAssert(!this.busy,'请等待同步结束');
    if(this.config)this.commit(this.store.rows,{...this.config,auto:false});
    this.status='已关闭自动同步';this.notify();
  }
  async sync(){
    zAssert(!this.busy,'正在同步');this.guard();
    zAssert(this.config,'请先在知行工作台设置中测试并保存 CalDAV 连接');
    if(this.owner.records?.state.enabled){
      await this.owner.records.refresh();this.guard();zAssert(!this.busy,'正在同步');
    }
    this.busy=true;this.status='正在同步…';this.notify();
    try{
      const dav=await this.client(this.config);let skipped=0;
      const colors={...this.config.colors},names={...this.config.names};let metaChanged=false;
      const infos=new Map();
      for(const [calendar,url] of Object.entries(this.config.urls)){
        const key=decodeURIComponent(url);
        if(!infos.has(key)){
          try{this.guard();infos.set(key,await dav.info(url))}catch{infos.set(key,null)}
        }
        const info=infos.get(key);if(!info)continue;
        if(zValidColor(info.color)&&colors[calendar]!==info.color){colors[calendar]=info.color;metaChanged=true}
        if(info.name&&names[calendar]!==info.name.slice(0,100)){names[calendar]=info.name.slice(0,100);metaChanged=true}
      }
      for(const [calendar,url] of Object.entries(this.config.urls)){
        this.guard();skipped+=await this.syncOne(dav,calendar,url);
      }
      if(metaChanged)this.commit(this.store.rows,{...this.config,colors,names});
      const conflicts=this.store.rows.filter(x=>x.state==='conflict').length;
      this.status=`已核对 ${chinaStamp(Date.now()).replace('T',' ')} · ${conflicts} 项冲突 · ${skipped} 项不支持`;
    }catch(e){
      this.status='同步未完成 · '+(e.status?`HTTP ${e.status} · `:'')+(e.message||'请核对服务器后重试');
      throw Error(this.status);
    }finally{this.busy=false;this.notify()}
  }
  async syncOne(dav,calendar,url){
    const local=this.store.rows.filter(r=>r.linked&&r.calendar===calendar);
    const shared=Object.values(this.config.urls).filter(u=>decodeURIComponent(u)===decodeURIComponent(url)).length>1;
    const input=await dav.pull(url);this.guard();
    const byUid=new Map(),byHref=new Map();let skipped=0;
    for(const resource of input){
      let fields;
      try{fields=ZIcal.parse(resource.ics)}catch{
        zAssert(!local.some(r=>r.href===resource.href),'已绑定的记录变为不支持的格式，请到群晖检查');skipped++;continue;
      }
      if(shared&&(fields.kind==='todo')!==(calendar==='inbox'))continue;
      zAssert(!byUid.has(fields.uid),'同一集合返回了重复 UID，已停止');
      const row={...fields,...resource,id:crypto.randomUUID(),createdAt:zIcalMillis(resource.ics,'CREATED'),updatedAt:zIcalMillis(resource.ics,'LAST-MODIFIED'),completedAt:zIcalMillis(resource.ics,'COMPLETED'),rev:1,linked:true,state:'clean',calendar};
      byUid.set(row.uid,row);byHref.set(row.href,row);
    }
    const output=this.store.rows.filter(r=>!r.linked||r.calendar!==calendar),writes=[];
    for(const r of local){
      const remote=byUid.get(r.uid);byUid.delete(r.uid);
      const next={...r,rev:r.rev+1};
      const clean=remote&&{...remote,...this.metadata(r),createdAt:remote.createdAt||r.createdAt||0,
        updatedAt:remote.updatedAt||r.updatedAt||0,completedAt:remote.done?remote.completedAt||r.completedAt||0:0,id:r.id,rev:next.rev};
      const conflict=()=>output.push({...next,state:'conflict',remote:clean||null});
      if(r.state==='conflict'){conflict();continue}
      if(r.state==='clean'){
        if(!remote)conflict();else output.push(remote.etag===r.etag&&remote.href===r.href?r:clean);
        continue;
      }
      zAssert(['pending','deleted'].includes(r.state),'未知记录状态');
      const href=r.href||url+r.uid+'.ics';
      if(r.state==='deleted'&&!remote){continue}
      if(r.state==='pending'&&remote&&zContent(r)===zContent(remote)){output.push(clean);continue}
      if(remote?.readonly||remote?.href&&remote.href!==href||remote?.etag!==r.etag||byHref.has(href)&&!remote){conflict();continue}
      const deletion=r.state==='deleted';
      if(deletion&&!r.etag){conflict();continue}
      const payload=deletion?null:ZIcal.encode(r,r.ics||'');
      writes.push({r,href,payload});output.push(r);
    }
    output.push(...byUid.values());
    this.commit(output);
    for(const {r,href,payload} of writes){
      this.guard();
      if(payload)await dav.put(href,payload,r.etag||'',url);
      else await dav.remove(href,r.etag,url);
    }
    if(writes.length){
      this.guard();const check=await dav.pull(url);
      const next=this.items();
      for(const {r,href,payload} of writes){
        const index=next.findIndex(v=>v.id===r.id),resource=check.find(v=>v.href===href);
        if(!payload){zAssert(!resource,'删除未确认，请重新同步');next.splice(index,1);continue}
        zAssert(resource,'写入未确认，请核对群晖后重新同步');
        const parsed=ZIcal.parse(resource.ics);
        zAssert(zContent(parsed)===zContent(r),'写入后内容有变化，请重新同步并处理冲突');
        next[index]={...r,...resource,...parsed,rev:r.rev+1,state:'clean'};
      }
      this.commit(next);
    }
    return skipped;
  }
}
