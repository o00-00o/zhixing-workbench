// Human-readable projection only. Never serialize a whole plan row (DAV metadata).
function zLedgerHeader(kind){
  if(kind==='todo')return '<!-- zhixing-ledger:v1:todo -->\n\n# 知行任务\n\n可勾选或取消勾选任务，其他内容请在知行工作台编辑。\n';
  if(kind==='event')return '<!-- zhixing-ledger:v1:event -->\n\n# 知行日程\n\n时间为北京时间，全天日程的结束日期不含当天。请在知行工作台编辑。\n';
  throw Error('未知的知行清单类型');
}
function zLedgerRequire(valid){if(!valid)throw Error('知行清单结构或标识异常，请检查文件')}
function zLedgerId(id,seen){
  zLedgerRequire(typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)&&!id.includes('--')&&!seen.has(id));
  seen.add(id);return `  <!-- zhixing-id: ${id} -->`;
}
function zLedgerText(value){
  // Keep each field on one physical line, including Markdown inside remote notes.
  zLedgerRequire(typeof value==='string');
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff!"#$%&'()*+.\/:;<=>?@[\\\]^_`{|}~]/gu,c=>`&#${c.charCodeAt(0)};`);
}
function zLedgerRender(kind,rows){
  const head=zLedgerHeader(kind),seen=new Set(),out=[head];
  zLedgerRequire(Array.isArray(rows));
  for(const row of rows){
    zLedgerRequire(row?.kind===kind&&row.state!=='deleted'&&row.state!=='conflict');
    const id=zLedgerId(row.id,seen),title=zLedgerText(row.title||'未命名');
    if(kind==='todo'){
      zLedgerRequire(row.done==null||typeof row.done==='boolean');
      out.push(`- [${row.done?'x':' '}] ${title}`);
      if(row.due)out.push(`  - 截止：${zLedgerText(row.due)}`);
    }else{
      out.push(`- **${title}**`);
      for(const [label,date] of [['开始',row.start],['结束',row.end]]){
        if(!date){zLedgerRequire(label==='结束');continue}
        zLedgerRequire(typeof date==='string'&&/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?$/.test(date));
        out.push(`  - ${label}：${date.replace('T',' ')}`);
      }
      if(row.alarm!=null){
        zLedgerRequire(Number.isSafeInteger(row.alarm)&&row.alarm>=0);
        out.push(`  - 提醒：${row.alarm?`提前 ${row.alarm} 分钟`:'开始时'}`);
      }
    }
    if(row.location)out.push(`  - 地点：${zLedgerText(row.location)}`);
    if(row.project)out.push(`  - 项目：${zLedgerText(row.project)}`);
    const flags=[row.urgent&&'紧急',row.important&&'重要',row.readonly&&'只读'].filter(Boolean);
    if(flags.length)out.push(`  - 标记：${flags.join('、')}`);
    if(row.tags?.length)out.push(`  - 标签：${row.tags.map(zLedgerText).join('、')}`);
    if(row.notes)out.push(`  - 备注：${zLedgerText(row.notes)}`);
    out.push(id,'');
  }
  return out.join('\n');
}
function zLedgerRead(kind,text){
  const head=zLedgerHeader(kind),seen=new Set(),result=[];
  zLedgerRequire(typeof text==='string'&&text.startsWith(head));
  if(text===head)return result;
  const todo=kind==='todo',keys=todo?['截止']:['开始','结束','提醒'];
  keys.push('地点','项目','标记','标签','备注');
  const lines=text.slice(head.length).split('\n');
  const validText=value=>{
    const plain=value.replace(/&#([0-9]{1,5});/g,(_,n)=>String.fromCharCode(Number(n)));
    zLedgerRequire(value.length>0&&zLedgerText(plain)===value);
  };
  let i=0;
  while(i<lines.length-1){
    zLedgerRequire(lines[i++]==='');
    const title=(todo?/^- \[([ xX])\] (.+)$/:/^- \*\*(.+)\*\*$/).exec(lines[i++]||'');
    zLedgerRequire(title);validText(title[todo?2:1]);
    let prev=-1;
    while(lines[i]?.startsWith('  - ')){
      const field=/^  - ([^：]+)：(.+)$/.exec(lines[i++]);zLedgerRequire(field);
      const index=keys.indexOf(field[1]);zLedgerRequire(index>prev&&(todo||prev!==-1||index===0));prev=index;
      const value=field[2];
      if(['开始','结束','截止'].includes(field[1])){
        const date=value.replace(' ','T');
        zLedgerRequire(/^\d{4}-\d\d-\d\d$/.test(value)||(field[1]!=='截止'&&/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(value)));
        const dt=new Date(date+(date.length===10?'T00:00:00Z':':00Z'));
        zLedgerRequire(Number.isFinite(dt.valueOf())&&dt.toISOString().slice(0,date.length)===date);
      }else if(field[1]==='提醒')zLedgerRequire(/^(?:开始时|提前 [1-9]\d* 分钟)$/.test(value));
      else if(field[1]==='标记')zLedgerRequire(['紧急','重要','只读','紧急、重要','紧急、只读','重要、只读','紧急、重要、只读'].includes(value));
      else validText(value);
    }
    zLedgerRequire(todo||prev>=0);
    const id=/^  <!-- zhixing-id: (.+) -->$/.exec(lines[i++]||'')?.[1];
    zLedgerId(id,seen);result.push({id,done:todo&&title[1]!==' '});
  }
  zLedgerRequire(result.length&&i===lines.length-1&&lines[i]==='');
  return result;
}
function zLedgerChecks(kind,text){
  if(kind==='event')return text;
  zLedgerRequire(kind==='todo'&&typeof text==='string');
  return text.replace(/^- \[[xX]\] /gm,'- [ ] ');
}
