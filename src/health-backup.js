// SHA-256 detects corruption, not forgery. Validate all fields even on a digest match.
function zHealthBytes(text){
  const limit=16*1024*1024,message='请选择 16 MiB 以内的知行 JSON 备份。';
  zAssert(typeof text==='string'&&text.length<=limit,message);
  const bytes=new TextEncoder().encode(text);
  zAssert(bytes.length<=limit,message);return bytes;
}
async function zHealthDigest(data){
  const hash=await crypto.subtle.digest('SHA-256',zHealthBytes(JSON.stringify(data)));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function zHealthObject(value,keys){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)&&(!keys||Object.keys(value).every(k=>keys.includes(k)));
}
function zHealthList(items,valid){return Array.isArray(items)&&items.every(valid)&&new Set(items).size===items.length}
function zHealthPath(path){return zFolderPath(path)&&!Object.hasOwn(Object.prototype,path)&&path!=='prototype'&&!/[\x7f\ud800-\udfff]/u.test(path)}
function zHealthLayout(board){
  const statuses=['待处理','进行中','已完成'],validStatus=k=>statuses.includes(k);
  const name=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f\x7f\ud800-\udfff]/u.test(s);
  const msg='备份看板布局无效，请核对列名、顺序及分组。';
  zAssert(zHealthObject(board,['labels','order','aliases','custom','types','statusTitle','customTitle','defaultTitle','hidden','noStatus','noGroup','active','tabs','archivedBoard']),msg);
  if(board.tabs!==undefined){
    const uuid=s=>typeof s==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s),ids=new Set(),titles=new Set();
    zAssert(Array.isArray(board.tabs),msg);
    const all=[...board.tabs];if(board.archivedBoard!==undefined){zAssert(board.archivedBoard?.id==='board',msg);all.push(board.archivedBoard)}
    for(const tab of all){
      zAssert(zHealthObject(tab,tab?.id==='status'?['id','title']:['id','title','labels','defaultTitle','noGroup','cards'])&&name(tab.title,24)&&!ids.has(tab.id),msg);
      const title=tab.title.trim().normalize('NFC').toLowerCase();zAssert(!titles.has(title),msg);titles.add(title);ids.add(tab.id);
      if(tab.id==='status'){zAssert(tab.title===board.statusTitle,msg);continue}
      zAssert(tab.id==='board'?tab.title===board.customTitle:uuid(tab.id)&&![board.statusTitle,board.customTitle].some(t=>typeof t==='string'&&t.trim().normalize('NFC').toLowerCase()===title),msg);
      zAssert(zHealthList(tab.labels,k=>k===''||name(k,Infinity))&&tab.labels.includes('')&&name(tab.defaultTitle,40)&&typeof tab.noGroup==='boolean'&&Array.isArray(tab.cards),msg);
      const cards=new Set(),columns=new Set(tab.labels);
      for(const c of tab.cards){
        zAssert(zHealthObject(c,['id','title','label','order'])&&uuid(c.id)&&!cards.has(c.id)&&name(c.title,Infinity)&&columns.has(c.label)&&Number.isFinite(c.order),msg);cards.add(c.id);
      }
    }
    zAssert(ids.has('board'),msg);
  }else zAssert(board.archivedBoard===undefined,msg);
  const {labels,order,aliases,types,active}=board;
  // Unlike board captions, labels can come from free-form task fields.
  zAssert(zHealthList(labels,s=>s===''||name(s,Infinity))&&labels.includes('')&&zHealthList(order,validStatus)&&order.length===3,msg);
  zAssert(zHealthObject(aliases,statuses)&&Object.values(aliases).every(s=>name(s,40))&&zHealthList(board.hidden,validStatus),msg);
  zAssert(['custom','noStatus','noGroup'].every(k=>typeof board[k]==='boolean')&&name(board.defaultTitle,40)&&name(board.statusTitle,24)&&name(board.customTitle,24),msg);
  const available=new Set(labels),names=new Set();
  zAssert(Array.isArray(types),msg);
  for(const type of types){
    zAssert(zHealthObject(type,['name','labels'])&&name(type.name,24)&&!names.has(type.name)&&zHealthList(type.labels,k=>k&&available.has(k)),msg);
    for(const k of type.labels)available.delete(k);
    names.add(type.name);
  }
  zAssert(active===''||names.has(active),msg);
}
function zHealthConfig(data){
  zAssert(zHealthList(data.projects,zHealthPath)&&zHealthObject(data.boards)&&zHealthObject(data.pins),'备份项目配置无效。');
  const known=new Set(data.projects);
  for(const [project,board] of Object.entries(data.boards)){
    zAssert(known.has(project),'看板项目无效。');zHealthLayout(board);
  }
  for(const [project,paths] of Object.entries(data.pins)){
    // Linked attachments may be outside the project. Restore applies its own scope check.
    zAssert(known.has(project)&&zHealthList(paths,zHealthPath),'备份置顶文件路径无效或重复。');
  }
}
/** Read business fields only, even during reconciliation or before repairs. */
function zHealthPayload(owner){
  const {plan,app}=owner,projects=[...(owner.options?.projects||[])],boards={},pins={};
  const rows=plan.items().filter(r=>r.state!=='deleted'&&r.state!=='conflict').map(r=>({...zBusiness(r),linked:r.linked===true}));
  const categories=zCheckCategories(zEventCategories(plan.config),rows);
  for(const key of projects){
    zAssert(zHealthPath(key),'项目路径无效。');
    if(Object.hasOwn(plan.store?.boards||{},key))boards[key]=plan.boardLayout(key);
    const paths=app.loadLocalStorage('zhixing-project-file-pins-v1:'+key)??[];
    zAssert(Array.isArray(paths),'本机置顶配置无效。');
    if(paths.length)pins[key]=[...paths];
  }
  const data={format:'zhixing-business',version:3,created:new Date().toISOString(),categories,rows,boards,pins,projects};
  zHealthConfig(data);return data;
}
/** Compact UTF-8 JSON in exported field order, excluding sha256, is the checksum input. */
async function zHealthEncode(data){
  const snapshot=JSON.parse(JSON.stringify(data));
  const text=JSON.stringify({...snapshot,sha256:await zHealthDigest(snapshot)},null,2)+'\n';
  zHealthBytes(text);return text;
}
function zHealthRows(data){
  const ids=new Set(),uids=new Set(),strict=data.version===3;
  return data.rows.map(raw=>{
    zAssert(zHealthObject(raw)&&typeof raw.readonly==='boolean'&&(raw.linked===undefined||typeof raw.linked==='boolean'),'备份中有不完整的记录。');
    const row=zBusiness(raw);row.linked=raw.linked===true;
    if(strict){
      zAssert(Object.keys(raw).length===Object.keys(row).length&&Object.keys(row).every(k=>JSON.stringify(raw[k])===JSON.stringify(row[k])),'备份中有未知或不一致的业务字段。');
      zAssert(!ids.has(row.id)&&!uids.has(row.uid),'备份记录 ID 或 UID 重复。');
      ids.add(row.id);uids.add(row.uid);
    }else if(raw.state!==undefined){
      zAssert(typeof raw.state==='string'&&raw.state,'备份记录状态无效。');row.state=raw.state;
    }
    return row;
  });
}
/** No destination reads or writes. Legacy exports have no checksum. */
async function zHealthVerify(owner,text){
  zHealthBytes(text);
  let data;
  try{data=JSON.parse(text)}catch{throw Error('无法识别备份，请选择知行导出的 JSON 文件。')}
  zAssert(data?.format==='zhixing-business'&&[1,2,3].includes(data.version)&&Array.isArray(data.rows),'备份格式或版本不受支持。');
  const {format,version,created}=data;
  if(version!==3){
    zAssert(!['sha256','boards','projects','pins','auto','device'].some(k=>Object.hasOwn(data,k)),'旧版备份包含不支持的配置。');
    const rows=zHealthRows(data);
    return {format,version,created,rows,...(version===2?{categories:zCheckCategories(data.categories,rows)}:{})};
  }
  const {sha256,...body}=data;
  zAssert(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256)&&await zHealthDigest(body)===sha256,'备份 SHA-256 校验失败，请重新选择原文件。');
  zAssert(zHealthObject(body,['format','version','created','rows','categories','boards','projects','pins'])&&
    typeof created==='string'&&Number.isFinite(Date.parse(created))&&new Date(created).toISOString()===created,'备份信息无效。');
  body.rows=zHealthRows(body);
  zAssert(Array.isArray(body.categories)&&body.categories.every(c=>zHealthObject(c,['id','name','color'])),'备份分类字段无效。');
  body.categories=zCheckCategories(body.categories,body.rows);
  zHealthConfig(body);return body;
}
