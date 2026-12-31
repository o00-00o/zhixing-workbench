// v2 persists local business fields only. Runtime state and source data stay on the device.
function zRecCheck(ok,field){
  if(!ok)throw Error(`知行总表：${field}无效，请核对后重试`);
}
function zRecString(value,field){
  zRecCheck(typeof value==='string'&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(value),field);
  return value;
}
function zRecDate(value,dayOnly=false){
  zRecCheck(typeof value==='string'&&/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?$/.test(value)&&(!dayOnly||value.length===10),'日期格式');
  const dt=new Date(value+(value.length===10?'T00:00:00Z':':00Z'));
  zRecCheck(Number.isFinite(dt.valueOf())&&dt.toISOString().slice(0,value.length)===value,'日期或时间');
}
function zRecMillis(value,field){
  const time=value??0;
  zRecCheck(Number.isSafeInteger(time)&&time>=0,field);
  return time;
}
function zRecTime(value){return value?new Date(value+480*60000).toISOString().slice(0,16).replace('T',' '):'—'}
const zRecRepeats=new Map([['daily','每天'],['weekly','每周'],['monthly','每月'],['yearly','每年']]);
function zBusiness(row){
  zRecCheck(row&&['todo','event'].includes(row.kind),'记录类型');
  const {id,uid,kind}=row,todo=kind==='todo';
  zRecCheck(typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)&&!id.includes('--'),'ID');
  zRecCheck(zRecString(uid,'UID').trim()&&!/[\r\n]/.test(uid),'UID');
  const calendar=row.calendar??(todo?'inbox':'home');
  zRecCheck(todo?['home','work','personal','inbox'].includes(calendar):zEventCategoryId(calendar),'日历');
  const str=k=>zRecString(row[k]??'',k);
  const bit=k=>{const v=row[k]??false;zRecCheck(typeof v==='boolean',k);return v};
  const tags=row.tags??[],alarm=row.alarm??null;
  zRecCheck(Array.isArray(tags)&&tags.every(v=>zRecString(v,'标签').trim())&&new Set(tags).size===tags.length,'标签');
  zRecCheck(alarm===null||(Number.isSafeInteger(alarm)&&alarm>=0),'提醒');
  const start=str('start'),end=str('end'),due=str('due'),done=bit('done'),readonly=bit('readonly');
  const status=todo?(row.status??(done?'已完成':'待处理')):'';
  zRecCheck(!todo||['待处理','进行中','已完成'].includes(status),'任务状态');
  const board=todo?zRecString(row.board??'','看板'):'';
  const dueTime=todo?zRecString(row.dueTime??'','截止时间'):'';
  zRecCheck(!dueTime||due&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(dueTime),'截止时间');
  const order=row.order??0;zRecCheck(Number.isFinite(order),'排序');
  const repeat=str('repeat'),repeatUntil=str('repeatUntil');
  zRecCheck(!repeat||!todo&&zRecRepeats.has(repeat),'重复周期');
  if(repeatUntil){
    zRecDate(repeatUntil,true);
    zRecCheck(repeat&&repeatUntil>=start.slice(0,10),'重复截止日期');
  }
  if(todo){
    zRecCheck(!start&&!end&&alarm===null,'任务时间字段');
    if(due)zRecDate(due,true);
  }else{
    zRecCheck(!due&&!done,'日程状态');zRecDate(start);if(end)zRecDate(end);
    // Read-only resources may have no end or a range the editable ICS subset cannot express.
    zRecCheck(readonly||(end.length===start.length&&end>start),'日程结束时间');
  }
  const createdAt=zRecMillis(row.createdAt,'创建时间'),updatedAt=zRecMillis(row.updatedAt,'修改时间'),completedAt=zRecMillis(row.completedAt,'完成时间');
  zRecCheck(!completedAt||todo&&done,'完成时间');
  return {id,uid,kind,calendar,title:str('title'),notes:str('notes'),tags:[...tags],important:bit('important'),urgent:bit('urgent'),
    project:str('project'),location:str('location'),alarm,start,end,...(todo?{}:{repeat,repeatUntil}),due,done:todo?status==='已完成':done,readonly,linked:false,status:todo?(status==='已完成'?'已完成':status):'',board,dueTime,order,createdAt,updatedAt,completedAt};
}
function zRecHeader(kind){
  zRecCheck(kind==='todo'||kind==='event','总表类型');
  const label=kind==='todo'?'任务':'日程';
  return `<!-- zhixing-ledger:v2:${kind} -->\n\n# 知行${label}\n\n可编辑已有记录的业务字段。请保留隐藏标识；增删请在工作台操作。时间为北京时间，全天结束日期不含当天。\n`;
}
// Escape Markdown, HTML and Obsidian syntax. Decode exactly once, rejecting noncanonical entities.
function zRecEscape(value,tag=false){
  if(!value)return '&#x2205;';
  const text=value.replace(/[\t\r\n\x80-\x9f\u2028-\u202e\u2066-\u2069\ufeff!"#$%&*.:;<=>?@[\\\]^_`{|}~]/gu,c=>`&#${c.charCodeAt(0)};`);
  const safe=text.replace(/^ | $/g,'&#32;');
  return tag?safe.replace(/、/g,'&#12289;'):safe;
}
function zRecPlain(value,tag=false){
  if(value==='&#x2205;')return '';
  const plain=value.replace(/&#([0-9]{1,5});/g,(_,n)=>String.fromCharCode(Number(n)));
  zRecCheck(value&&zRecEscape(plain,tag)===value,'文本转义');return plain;
}
function zRecTag(value){return /^(?![0-9]+$)[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*$/u.test(value)?'#'+value:zRecEscape(value,true)}
function zRecUid(uid){return encodeURIComponent(uid).replace(/-/g,'%2D')}
function zRecUnique(row,seen){
  const uid=JSON.stringify([row.calendar,row.uid]);
  zRecCheck(!seen.has(row.id)&&!seen.has(uid),'重复 ID 或同日历 UID');
  seen.add(row.id);seen.add(uid);
}
function zRecordsRender(kind,rows){
  const out=[zRecHeader(kind)],seen=new Set();zRecCheck(Array.isArray(rows),'记录列表');
  const ordered=rows.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  for(const raw of ordered){
    zRecCheck(raw?.kind===kind&&!['deleted','conflict'].includes(raw.state),'记录范围');
    const r=zBusiness(raw),title=zRecEscape(r.title);zRecUnique(r,seen);
    if(kind==='todo'){
      out.push(`- [${r.done?'x':' '}] ${title}`);
      if(r.due)out.push(`  - 截止：${r.due}`);
      if(r.dueTime)out.push(`  - 截止时间：${r.dueTime}`);
      if(r.status)out.push(`  - 状态：${r.status}`);
      if(r.board)out.push(`  - 看板：${zRecEscape(r.board)}`);
      if(r.order)out.push(`  - 排序：${r.order}`);
    }else{
      out.push(`- **${title}**`,`  - 开始：${r.start.replace('T',' ')}`);
      if(r.end)out.push(`  - 结束：${r.end.replace('T',' ')}`);
      if(r.repeat)out.push(`  - 重复：${zRecRepeats.get(r.repeat)}`);
      if(r.repeatUntil)out.push(`  - 重复截止：${r.repeatUntil}`);
      if(r.alarm!==null)out.push(`  - 提醒：${r.alarm?`提前 ${r.alarm} 分钟`:'开始时'}`);
    }
    if(r.location)out.push('  - 地点：'+zRecEscape(r.location));
    if(r.project)out.push('  - 项目：'+zRecEscape(r.project));
    const flags=[r.urgent&&'紧急',r.important&&'重要',r.readonly&&'只读'].filter(Boolean);
    if(flags.length)out.push('  - 标记：'+flags.join('、'));
    if(r.tags.length)out.push('  - 标签：'+r.tags.map(zRecTag).join('、'));
    if(r.notes)r.notes.split('\n').forEach((line,i)=>out.push((i?'    - 续行：':'  - 备注：')+zRecEscape(line)));
    out.push(`  - 创建：${zRecTime(r.createdAt)}`);
    if(r.completedAt)out.push(`  - 完成：${zRecTime(r.completedAt)}`);
    out.push(`  <!-- zhixing-id: ${r.id} uid:${zRecUid(r.uid)} calendar:${r.calendar} times:${r.createdAt},${r.updatedAt},${r.completedAt} -->`,'');
  }
  return out.join('\n');
}
function zRecordsRead(kind,text){
  const head=zRecHeader(kind),todo=kind==='todo',seen=new Set(),out=[];
  zRecCheck(typeof text==='string','总表内容');text=text.replace(/\r\n/g,'\n');
  zRecCheck(text.startsWith(head)&&text.endsWith('\n')&&!text.includes('\r'),'文件头或换行');
  if(text===head)return out;
  const columns=[...(todo?['截止','截止时间','状态','看板','排序']:['开始','结束','重复','重复截止','提醒']),'地点','项目','标记','标签','备注','创建','修改','完成'];
  const lines=text.slice(head.length).split('\n');let i=0;
  while(i<lines.length-1){
    zRecCheck(lines[i++]==='','条目分隔');
    const title=(todo?/^- \[([ xX])\] (.+)$/:/^- \*\*(.+)\*\*$/).exec(lines[i++]||'');
    zRecCheck(title,'标题或复选框');
    const r={kind,title:zRecPlain(title[todo?2:1]),done:todo&&title[1]!==' '};let last=-1;
    while(lines[i]?.startsWith('  - ')){
      const field=/^  - ([^：]+)：(.+)$/.exec(lines[i++]);zRecCheck(field,'字段');
      const [,name,v]=field,index=columns.indexOf(name);zRecCheck(index>last,'字段名称、顺序或重复项');last=index;
      switch(name){
        case '截止':r.due=v;break;
        case '截止时间':r.dueTime=v;break;
        case '状态':r.status=v;break;
        case '看板':r.board=zRecPlain(v);break;
        case '排序':r.order=Number(v);break;
        case '开始':case '结束':r[name==='开始'?'start':'end']=v.replace(' ','T');break;
        case '重复':r.repeat=[...zRecRepeats].find(([,label])=>label===v)?.[0];zRecCheck(r.repeat,'重复周期');break;
        case '重复截止':r.repeatUntil=v;break;
        case '提醒':{
          const minutes=/^提前 ([1-9]\d*) 分钟$/.exec(v);zRecCheck(minutes||v==='开始时','提醒');
          r.alarm=minutes?Number(minutes[1]):0;break;
        }
        case '地点':r.location=zRecPlain(v);break;
        case '项目':r.project=zRecPlain(v);break;
        case '标记':{
          const flags=v.split('、');zRecCheck(new Set(flags).size===flags.length&&flags.every(f=>['紧急','重要','只读'].includes(f)),'标记');
          r.urgent=flags.includes('紧急');r.important=flags.includes('重要');r.readonly=flags.includes('只读');break;
        }
        case '标签':r.tags=v.split('、').map(t=>t.startsWith('#')&&zRecTag(t.slice(1))===t?t.slice(1):zRecPlain(t,true));break;
        case '备注':{
          const notes=[zRecPlain(v)],prefix='    - 续行：';
          while(lines[i]?.startsWith(prefix))notes.push(zRecPlain(lines[i++].slice(prefix.length)));
          r.notes=notes.join('\n');break;
        }
        case '创建':r.createdText=v;break;
        case '修改':r.updatedText=v;break;
        case '完成':r.completedText=v;break;
      }
    }
    const meta=/^  <!-- zhixing-id: (\S+) uid:(\S+) calendar:(\w+)(?: linked:[01])?(?: times:(\d+),(\d+),(\d+))? -->$/.exec(lines[i++]||'');
    zRecCheck(meta,'隐藏标识');r.id=meta[1];r.calendar=meta[3];r.linked=false;
    try{r.uid=decodeURIComponent(meta[2])}catch{throw Error('知行总表：UID 编码无效')}
    zRecCheck(zRecUid(r.uid)===meta[2],'UID 编码');
    r.createdAt=meta[4]===undefined?0:Number(meta[4]);r.updatedAt=meta[5]===undefined?0:Number(meta[5]);r.completedAt=meta[6]===undefined?0:Number(meta[6]);
    zRecCheck(r.createdText===undefined||r.createdText===zRecTime(r.createdAt),'创建时间显示');
    zRecCheck(r.completedText===undefined||r.completedText===zRecTime(r.completedAt),'完成时间显示');
    zRecCheck(r.updatedText===undefined,'隐藏修改时间');
    delete r.createdText;delete r.updatedText;delete r.completedText;
    if(todo&&r.done)r.status='已完成';
    if(!r.done){r.completedAt=0;if(r.status==='已完成')r.status='待处理'}
    const row=zBusiness(r);zRecUnique(row,seen);out.push(row);
  }
  zRecCheck(out.length&&i===lines.length-1&&lines[i]==='','记录末尾');return out;
}
