function zLifeIntent(text){
  const s=text.trim().replace(/[。.]$/,'');
  let m=/^(?:请)?(?:帮我|给我)?(?:(?:新建|新增|添加|创建|记)(?:一条|一个|个)?速记|速记(?=[:：\s])|记一下|记下来|随手记(?=[:：\s]))\s*[:：]?\s*([\s\S]*)$/.exec(s);
  if(m)return {kind:'quick',title:m[1]};
  m=/^(?:已完成|完成)待办\s*[:：]?\s*([\s\S]*)$/.exec(s)||/^(?:待办\s*[:：]?\s*)?(.+?)\s*已(?:经)?完成了?$/.exec(s)||/^(?:请)?(?:帮我)?把(?:待办)?(.+?)标记为(?:已)?完成$/.exec(s);
  if(m)return {kind:'done',title:m[1]};
  m=/^(?:请)?(?:帮我|给我)?(?:(?:新建|新增|添加|创建|加|记)(?:一条|一个|个)?待办(?:事项)?|待办(?=[:：\s]))\s*[:：]?\s*([\s\S]*)$/.exec(s);
  if(m)return {kind:'todo',title:m[1]};
  m=/^(?:请)?(今天|明天|后天)?提醒我\s*[:：]?\s*([\s\S]*)$/.exec(s);
  if(/^(?:今天|明天|后天|周[一二三四五六日天])(?:下班|(?:上午|下午|晚上|早上)?(?:[零一二两三四五六七八九十\d]{1,2}点(?:半|\d{1,2}分)?|\d{1,2}[:：]\d{2}))?(?:之)?前\s*(?:不用|不要|提交|交|整理|准备|完成|写|更新|发|检查|联系|处理|归还|购买|买|预约|把|要把|我要)/.test(s))return {kind:'todo',title:s};
  return m?{kind:'todo',title:(m[1]||'')+m[2]}:null;
}
async function zLifeQuick(ai,guard,title){
  const vault=ai.owner.app.vault,folder='速记',name='速记-'+Array.from(title.replace(/[^\p{L}\p{N}]+/gu,' ').trim()).slice(0,40).join('').trim();
  const path=folder+'/'+name+'.md',lookup=p=>vault.getAbstractFileByPathInsensitive?.(p)||vault.getAbstractFileByPath(p);
  function check(){
    guard();
    zAssert(ai.actions.noteEnabled()&&ai.actions.writeEnabled()&&ai.index.allowed(path)&&vault===ai.owner.app.vault,'速记目录未授权。');
    zAssert(!lookup(path),'已有同名速记，未重复创建或覆盖。');
  }
  check();
  const body=zTemplateText(ai.owner,'quick',{title:name,project:''}).trimEnd()+'\n\n'+title+'\n';
  if(!lookup(folder))await vault.createFolder(folder);
  check();
  const dir=lookup(folder);
  zAssert(dir?.path===folder&&Array.isArray(dir.children),'请检查速记目录。');
  try{
     const file=await vault.create(path,body);
     zAssert(file?.path===path&&lookup(path)===file,'未找到新增速记。');
     zAccessRecord(ai,'quick');
    return {content:'已新建速记：'+path};
  }catch{return {content:'速记保存结果待核实，请检查速记目录，暂勿重复发送。'}}
}
function zLifeReceipt(ai,plan,config,saved,previous,decision){
  const snapshot=JSON.stringify(saved),done=!!previous;
  const receipt={content:(done?'已完成待办：':'已添加待办：')+saved.title+(saved.due?' · 截止 '+saved.due+(saved.dueTime?' '+saved.dueTime:'')+' 北京时间':' · 无截止日期')+'（不设闹钟）',render(chat,card,message){
    if(receipt.undone)return;
    const actions=add(card,'div','zai-buttons'),status=add(card,'small');status.setAttribute('role','status');
    function current(){
      zAssert(!receipt.undone&&card.isConnected&&!chat.closed&&chat.messages.includes(message)&&zAccessDecision(chat,done?'done':'todo')===decision,'会话或权限已变化。');
      zAssistantPlanGuard(ai,plan,config);
      const row=plan.store.rows.find(r=>r.id===saved.id);
      zAssert(row?.state==='local'&&!row.readonly&&!row.linked&&JSON.stringify(row)===snapshot,'待办已变化，不能撤销。');
      return row;
    }
    const undo=chat.btn(actions,done?'撤销完成':'撤销新增','todo-undo',async()=>{
      if(undo.disabled)return;undo.disabled=true;
      try{
        current();
        if(!await ai.review('撤销这次操作？',done?'恢复原待办状态。':'将此待办移入回收站。',saved.title,'确认撤销'))return;
        const row=current();
        try{
         if(done)plan.save({...row,done:false,status:previous.status});else plan.remove(row);
         zAccessRecord(ai,'undo');
        }catch{ai.actions.uncertainBatch=true;throw Error('撤销结果待核实，请检查待办。')}
        receipt.undone=true;actions.remove();status.textContent=message.content=receipt.content='已撤销：'+saved.title;
      }catch(error){status.textContent=error.message||'请检查待办。'}finally{undo.disabled=false}
    });
  }};
  return receipt;
}
async function zLifeTurn(chat,text,signal){
  const intent=zLifeIntent(text);if(!intent)return null;
  const {ai}=chat,config=ai.config,{plan}=ai.owner,quick=intent.kind==='quick',done=intent.kind==='done';
  const accessKind=quick?'quick':done?'done':'todo',decision=zAccessDecision(chat,accessKind);
  if(decision==='deny')return {content:'当前为只读模式，无法写入或修改本机事项。'};
  if(decision==='legacy'&&!(quick?config.autoQuick:config.autoTodo))return null;
  const guard=()=>{
      const currentDecision=zAccessDecision(chat,accessKind);
      zAssert(!signal?.aborted&&!ai.closed&&!chat.closed&&chat.root.isConnected&&ai.config===config&&currentDecision===decision&&(currentDecision!=='legacy'||(quick?config.autoQuick:config.autoTodo)===true),'会话或权限已变化。');
    if(!quick)zAssistantPlanGuard(ai,plan,config);
  };
  let title=intent.title.trim(),due='',dueTime='',writing=false;
  try{
    guard();
    const clean=text.normalize('NFKC');
    zAssert(!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@`{}\[\]\\/]|密码|口令|密钥|私钥|秘钥|令牌|验证码|账号|帐号|身份证|护照|银行卡|信用卡|住址|地址|电话|手机号码?|邮箱|微信号|隐私|机密|病历|病史|诊断|用药|体检|复诊|面试|性取向|宗教|政治|薪资|工资|收入|转账|付款|\d{5}|password|secret|token|api[ _-]?key|sk-/iu.test(clean),'含敏感信息或特殊格式，请手动处理。');
    zAssert(!/[?？]|如果|假如|可能|也许|不要|不用|别记|不必|不想|不需要|取消|删除|覆盖|修改|测试一下|例如|比如|是否|能否|可以吗|怎么|如何|什么|为什么|在哪|能不能|要不要|暂时|[吗呢吧]$/.test(title),'请明确说明一条要记录的内容。');
    if(intent.kind==='todo'){
      const date=/^(今天|明天|后天|周[一二三四五六日天]|\d{4}-\d{2}-\d{2})\s*/.exec(title);
      if(date){
        const now=Date.now(),today=chinaStamp(now).slice(0,10);
        const offset=date[1].startsWith('周')?('日一二三四五六'.indexOf(date[1][1].replace('天','日'))-new Date(today).getUTCDay()+7)%7:['今天','明天','后天'].indexOf(date[1]);
        due=offset<0?date[1]:chinaStamp(now+offset*86400000).slice(0,10);
        zAssert(ai.actions.validDate(due)&&due>=today,'请检查截止日期。');
        title=title.slice(date[0].length);
        const clock=/^(?:(?:上午|下午|晚上|早上)?(?:[零一二两三四五六七八九十\d]{1,2}点(?:半|\d{1,2}分)?|\d{1,2}[:：]\d{2}))/.exec(title);
        if(clock){
          const parsed=zAutoEventIntent(due+clock[0]+'开会',today,true);
          zAssert(parsed?.start>chinaStamp(now),'请检查截止时间。');
          dueTime=parsed.start.slice(11);title=title.slice(clock[0].length);
        }
        title=title.replace(/^(?:之前|前(?!往|去|来|台|面|同事))\s*/,'').trim();
      }
      zAssert(!/下班|上班前|稍后|之前|以后|等会|过会|大概|左右|^后|^前/.test(title),'请明确截止日期和时间。');
      zAssert(!/今天|明天|后天|昨天|早上|上午|下午|晚上|中午|今晚|明早|明晚|明日|星期|[本下这]周|周[一二三四五六日天末]|月底|下月|每天|每年|每月|截止|提醒|已完成|[\d一二三四五六七八九十两]+[年月日号点时分]|^\d+-/.test(title),'时间或状态不明确，请使用「待办：明天买牛奶」或手动设置时间。');
    }
    zAssert(title.length>=2&&title.length<=(quick?300:80)&&/[\p{L}]/u.test(title)&&!/^(这个|那个|这件事|那件事|一下|一条|待办|速记|全部|所有|什么)$/.test(title),'请提供具体内容。');
     if(quick){
       if(decision==='ask'&&!await ai.review('确认新建速记？','只会在「速记」目录新增一条本机笔记。',title,'确认新建',signal))return {content:'已取消，未创建速记。'};
       guard();return await zLifeQuick(ai,guard,title);
     }
    zAssert(/^[\p{L}\p{N} _-]+$/u.test(title)&&!/或者|然后|以及|再加|并且|不确定/.test(title),'请一次只说明一条待办。');
    const key=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase();
    const matches=()=>plan.store.rows.filter(r=>r.kind==='todo'&&r.state!=='deleted'&&!r.done&&key(r.title)===key(title));
    const rows=matches();let old;
    if(done){
     zAssert(rows.length===1&&rows[0].title===title,'没有唯一匹配的未完成待办，请到待办页核对。');
      old=rows[0];const snapshot=JSON.stringify(old);
      zAssert(old.state==='local'&&!old.readonly&&!old.linked&&zBatchProject(ai,old.project),'不能修改此待办。');
        if(decision!=='auto'&&!await ai.review('确认完成待办？','只会更新这一条待办。',[title,old.project,old.due,old.dueTime].filter(Boolean).join(' · '),'确认完成',signal))return {content:'已取消，待办未变化。'};
      guard();const current=matches();
      zAssert(current.length===1&&JSON.stringify(current[0])===snapshot&&zBatchProject(ai,old.project),'待办已变化，请重新核对。');
     }else{
       zAssert(!rows.length,'已有同名未完成待办，未重复添加。');
        if(decision==='ask'&&!await ai.review('确认添加待办？','仅新增这一条本机待办；不设闹钟。',[title,due||'无截止日期',dueTime].filter(Boolean).join(' · '),'确认添加',signal))return {content:'已取消，待办未变化。'};
       guard();zAssert(!matches().length,'待办状态已变化，请重新核对。');
     }
    const {row}=plan.prepare(done?{...old,done:true,status:'已完成'}:{kind:'todo',calendar:'inbox',title,due,dueTime});
    zAssert(row.title===title&&row.kind==='todo'&&row.done===done&&row.due===(old?.due||due)&&(row.dueTime||'')===(old?.dueTime||dueTime),'请检查待办格式。');
    writing=true;
    plan.commit(done?plan.store.rows.map(r=>r.id===old.id?row:r):[...plan.store.rows,row]);
     const saved=plan.store.rows.find(r=>r.id===row.id);
     zAssert(saved?.uid===row.uid&&saved.done===done,'请检查待办。');
     zAccessRecord(ai,done?'done':'todo',{row:saved,previous:old||null});
     const receipt=zLifeReceipt(ai,plan,config,saved,old,decision);writing=false;
    try{plan.notify()}catch{receipt.content+='。界面未能刷新，请重新打开核对。'}
    return receipt;
  }catch(error){
    if(writing){ai.actions.uncertainBatch=true;return {content:'保存结果待核实，请检查待办，暂勿重复发送。'}}
    return {content:'未自动写入。'+(error.message||'请手动核对。')};
  }
}
