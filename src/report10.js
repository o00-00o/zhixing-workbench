function zProjectReport(panel,page,p){
  const today=zAgendaToday(),shift=n=>ZIcal.shift(today,n*1440);
  const days=Array.from({length:7},(_,i)=>({day:shift(i-6),count:0}));
  const rows=p.taskRows,notes=rows.filter(r=>!r.item),local=rows.filter(r=>r.item);
  const done=rows.filter(r=>r.done).length,pending=rows.length-done;
  const progress=local.filter(r=>!r.done&&r.item.status==='进行中').length;
  const late=local.filter(r=>!r.done&&r.item.due&&r.item.due<today).length;
  let unknown=0;
  for(const {item,done} of local){
    if(!done)continue;
    if(!item.completedAt){unknown++;continue}
    const bucket=days.find(d=>d.day===chinaStamp(item.completedAt).slice(0,10));
    if(bucket)bucket.count++;
  }
  const seen=new Set(),end=shift(6);let events=0;
  for(const e of panel.view.owner.plan.items()){
    if(e.kind!=='event'||e.project!==p.key||!e.start||e.done||['deleted','conflict'].includes(e.state))continue;
    const id=e.uid||e.id;if(seen.has(id))continue;seen.add(id);
    events+=zEventRange(e,today,end).length;
  }
  const root=add(page,'section','zpr-report');root.setAttribute('aria-label','项目报告');
  const stats=add(root,'div','zpr-stats');
  for(const [key,label,n] of [['pending','待完成',pending],['done','已完成',done],['late','已逾期',late],['events','未来 7 天日程',events]]){
    const stat=add(stats,'div','zpr-stat');stat.dataset.stat=key;add(stat,'span','',label);add(stat,'strong','',String(n));
    if(key==='late'&&n)stat.classList.add('is-late');
  }
  const charts=add(root,'div','zpr-charts'),status=add(charts,'section','zpr-card');
  const heading=(card,label,metric)=>{
    const top=add(card,'div','zpr-head');add(top,'strong','',label);add(top,'b','',metric);
  };
  heading(status,'任务完成率',rows.length?Math.round(100*done/rows.length)+'%':'—');
  const track=add(status,'div','zpr-track');track.setAttribute('aria-hidden','true');
  for(const [key,label,n] of [['done','已完成',done],['active','进行中',progress],['todo','待处理',pending-progress]]){
    if(n)add(track,'i','zpr-'+key).style.flex=String(n);
    const line=add(status,'div','zpr-row');line.dataset.state=key;
    add(line,'i','zpr-'+key);add(line,'span','',label);add(line,'b','',String(n));
  }
  add(status,'small','zpr-caption',rows.length?`笔记勾选项 ${notes.length} 条 · 本地待办 ${local.length} 条`:'暂无任务');
  const trend=add(charts,'section','zpr-card'),sum=days.reduce((s,d)=>s+d.count,0),max=Math.max(1,...days.map(d=>d.count));
  heading(trend,'近 7 天完成',sum+' 条');
  const bars=add(trend,'div','zpr-bars');
  for(const {day,count} of days){
    const bar=add(bars,'div','zpr-day');bar.title=`${day} 完成 ${count} 条`;bar.dataset.date=day;
    add(bar,'b','',String(count));add(bar,'i').style.height=70*count/max+'px';
    add(bar,'span','',day===today?'今':day.slice(8));
  }
  add(trend,'small','zpr-caption',`仅统计有完成时间的本地待办，按北京时间归日。${unknown?'另有 '+unknown+' 条完成时间未知。':''}`);
  add(root,'small','zpr-caption','笔记勾选项按勾选状态计入已完成或待处理。逾期仅统计截止日在今天之前的未完成本地待办。日程从今天起算，重复按次、跨日不重复计数。');
}
