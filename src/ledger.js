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
