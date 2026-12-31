// The caller owns access checks and passes a fresh brief snapshot for the same instant.
function* zWeekCompleted(view){
  const {options,ai,plan}=view.owner,projects=new Set(),seen=new Set();
  for(const path of options.projects){
    if(!path||['已完成','已归档'].includes(options.projectInfo?.[path]?.status))continue;
    if(ai.index.allowed(path)&&ai.index.allowed(path+'/项目资料.md'))projects.add(path);
  }
  for(const item of plan.items()){
    if(item.kind!=='todo'||item.state==='deleted'||item.state==='conflict'||item.project&&!projects.has(item.project))continue;
    const key=JSON.stringify([item.project,item.uid||item.id]);
    if(seen.has(key))continue;
    seen.add(key);
    if(item.done)yield item.completedAt;
  }
}
function zHomeWeek(host,view,s,now,completed){
  host.replaceChildren();
  const day=86400000,start=Date.parse(s.today+'T00:00:00+08:00')-6*day;
  const bins=Array(7).fill(0),late=s.counts[2];
  let previous=0,unknown=false;
  for(const t of completed??zWeekCompleted(view)){
    if(!Number.isFinite(t)||t<=0||t>now){unknown=true;continue}
    if(t<start-7*day)continue;
    if(t<start)previous++;else bins[Math.floor((t-start)/day)]++;
  }
  const total=bins.reduce((a,b)=>a+b,0);
  if(!total&&!previous&&!late)return false;
  const box=add(host,'div','zhw-insight'),stats=add(box,'div','zhw-stats');
  for(const [label,value,isLate] of [['近 7 天完成',total],['前 7 天完成',previous],['当前逾期',late,late>0]]){
    const stat=add(stats,'div',isLate?'zhw-stat is-late':'zhw-stat');add(stat,'span','',label);add(stat,'strong','',value);
  }
  const chart=add(box,'div','zhw-chart'),peak=Math.max(...bins),varied=Math.min(...bins)<peak;
  chart.setAttribute('role','img');
  const labels=bins.map((n,i)=>{
    const date=chinaStamp(start+i*day).slice(0,10),col=add(chart,'div','zhw-day');
    const best=varied&&n===peak;
    if(best)col.classList.add('is-peak');
    col.title=`${date} · 完成 ${n} 项${best?' · 七日最高':''}`;
    add(col,'span','zhw-count',n);
    const track=add(col,'div','zhw-track');
    if(n)add(track,'div','zhw-fill').style.height=`${100*n/peak}%`;
    add(col,'span','zhw-date',i===6?'今天':date.slice(-2));
    return `${i===6?'今天 ':''}${date.slice(5)} 完成 ${n} 项${best?'（七日最高）':''}`;
  });
  chart.setAttribute('aria-label',labels.join('，'));
  const range=chinaStamp(start).slice(5,10)+' 至 '+s.today.slice(5);
  add(box,'div','zhw-note',`${range} · 北京时间，截至当前${unknown?' · 已略过完成时间不明或异常的待办':''}`);
  return true;
}
