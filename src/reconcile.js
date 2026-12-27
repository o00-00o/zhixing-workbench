// Three-way merge of normalized zBusiness rows only. No sync metadata or file I/O.
function zReconcile(base,local,disk){
  const rows=[],conflicts=[];
  const reject=(row,reason)=>conflicts.push({id:typeof row?.id==='string'?row.id:'',reason});
  const identity=['uid','kind','calendar','linked','readonly'];
  const labels={title:'名称',notes:'备注',tags:'标签',important:'重要',urgent:'紧急',project:'项目',
    location:'地点',alarm:'提醒',start:'开始时间',end:'结束时间',due:'截止时间',done:'完成状态'};
  const fields=Object.keys(labels);
  const same=(a,b,key)=>key==='tags'?a.tags.length===b.tags.length&&a.tags.every((t,i)=>t===b.tags[i]):a[key]===b[key];
  const unchanged=(a,b)=>identity.every(k=>same(a,b,k))&&fields.every(k=>same(a,b,k));
  const emit=(row,...others)=>{
    const candidates=[row,...others].filter(Boolean);
    const created=candidates.map(r=>r.createdAt||0).filter(Boolean);
    rows.push({...row,tags:row.tags.slice(),createdAt:created.length?Math.min(...created):0,
      updatedAt:Math.max(0,...candidates.map(r=>r.updatedAt||0)),completedAt:row.kind==='todo'&&row.done?Math.max(0,...candidates.map(r=>r.completedAt||0)):0});
  };

  // Match local IDs first. Only linked records may alias another device's ID,
  // and only within the same calendar. Never pick between two candidate rows.
  const remoteKey=r=>JSON.stringify([r.calendar,r.uid]);
  function index(records,side){
    const ids=new Map(),uids=new Map(),used=new Set();
    if(!Array.isArray(records))reject(null,side+'记录格式无效');
    else for(const r of records){
      if(!r?.id||!r.uid||!r.calendar||!['todo','event'].includes(r.kind)||!Array.isArray(r.tags)){
        reject(r,side+'记录缺少必要字段');continue;
      }
      const key=remoteKey(r);
      if(ids.has(r.id)||uids.has(key)){reject(r,side+'记录标识或同日历 UID 重复');continue}
      ids.set(r.id,r);uids.set(key,r);
    }
    function take(anchor){
      const exact=ids.get(anchor.id),other=uids.get(remoteKey(anchor));
      if(other&&other!==exact&&(exact||!other.linked||!anchor.linked||other.kind!==anchor.kind)){
        reject(anchor,side+'标识与日历 UID 不一致');return;
      }
      const match=exact||other;
      if(match){
        if(used.has(match)){reject(anchor,side+'存在多个匹配项');return}
        used.add(match);
      }
      return match;
    }
    return {ids,used,take};
  }
  const original=index(base,'基线'),device=index(local,'本机'),file=index(disk,'文件');
  if(conflicts.length)return {rows:[],conflicts};
  for(const b of original.ids.values()){
    const l=device.take(b),d=file.take(b);
    if(!l){
      if(d&&!unchanged(b,d))reject(b,'本机已移除，文件仍有修改');
      continue;
    }
    if(!d){reject(l,'文件缺少记录，请恢复原行；删除请在工作台操作');continue}
    if(unchanged(b,d)||unchanged(l,d)){emit(l,d);continue}
    if(!identity.every(k=>same(b,d,k))){reject(l,'不能从文件更改标识、类型、日历、绑定或只读状态');continue}
    if(l.readonly||b.readonly){reject(l,'只读记录不能从文件修改');continue}
    if(!identity.every(k=>same(b,l,k))){reject(l,'本机绑定或记录属性已变化，请先核对文件修改');continue}
    const merged={...l},diverged=[];
    for(const key of fields){
      if(same(b,d,key)||same(l,d,key))continue;
      if(!same(b,l,key))diverged.push(labels[key]);
      else merged[key]=d[key];
    }
    if(diverged.length)reject(l,'两边都修改了'+diverged.join('、'));
    else if(merged.kind==='event'&&(merged.start.length!==merged.end.length||merged.start>=merged.end)){
      reject(l,'合并后日程起止时间不匹配，请核对时间');
    }else emit(merged,l,d);
  }
  for(const l of device.ids.values())if(!device.used.has(l)){
    const d=file.take(l);
    if(d&&!unchanged(l,d))reject(l,'新增记录内容不一致，请核对后保留同一版本');
    else emit(l,d);
  }
  for(const d of file.ids.values())if(!file.used.has(d)){
    if(d.linked||d.readonly)reject(d,'文件不能新增已绑定或只读记录');
    else emit(d);
  }
  // A UID alias that reuses another record's ID across devices is ambiguous,
  // even if one side removed that record in this batch.
  for(const d of file.ids.values()){
    const l=device.ids.get(d.id);
    if(l&&remoteKey(l)!==remoteKey(d)&&!original.ids.has(d.id))reject(d,'设备间标识指向不同记录');
  }
  return {rows:conflicts.length?[]:rows,conflicts};
}
