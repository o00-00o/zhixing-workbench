(async()=>{
  const ai=plugin.ai,v=ai.app.vault,ok=(x,msg)=>{if(!x)throw Error(msg)};
  const texts=['今天在 NAS 上部署了一个新的 Docker 容器。','终于解决了容器之间的网络通信问题。'];
  const files=texts.map((text,i)=>Object.assign(Object.create(TFile.prototype),{path:`笔记/模拟${i}.md`,extension:'md',body:`${text}\n不应外发的文字\n[[模拟${1-i}]]`,stat:{ctime:1,mtime:1,size:90}}));
  const [a,b]=files;v.getMarkdownFiles=()=>files;v.getAbstractFileByPath=p=>files.find(f=>f.path===p);v.read=async f=>f.body;
  await ai.configure({...ai.config,enabled:true,allowVault:true,useMemory:true,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  ai.app.metadataCache.resolvedLinks={[a.path]:{[b.path]:1}};ai.app.metadataCache.getFileCache=()=>null;
  let grant=false,calls=0,mode='question',aborted=false;
  ai.hasReadConsent=()=>grant;
  const question='你部署容器后，也处理过容器间的通信问题吗？';
  ai.provider.chat=async(c,m,{signal,beforeSend})=>{
    if(mode==='revoked'){grant=false;ok(!beforeSend(),'pre-send revocation');throw Error('refused')}
    ok(beforeSend(),'send guard');calls++;
    ok(m.length===2&&m[0].role==='system'&&m[1].content===JSON.stringify({甲:texts[0],乙:texts[1]})&&!JSON.stringify(m).includes('模拟')&&!JSON.stringify(m).includes('不应外发'),'payload');
    if(mode==='cancel')return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error())}));
    if(mode==='changed')b.body+='变更';
    if(mode==='invalid')return JSON.stringify({hypothesis:question,actions:['write']});
    return JSON.stringify({hypothesis:mode==='empty'?'':question});
  };
  await ai.editMemory();const panel=document.querySelector('.zai-insights'),q=s=>panel.querySelector(s);
  const pick=q('select');pick.value=a.path;pick.onchange();await q('.zi-scan').onclick();q('.zi-links').click();await q('.zi-compare').onclick();
  const pane=q('.zi-synth');ok(pane,'missing practice evidence');pane.open=true;
  const selects=[...pane.querySelectorAll('.zi-evidence')];for(const s of selects){s.value='0';s.onchange()}
  ok(!q('.zi-synthesize')&&!calls,'missing consent');grant=true;selects[0].onchange();
  const preview=q('.zi-preview').textContent;ok([...texts,'offline.invalid','fixture'].every(x=>preview.includes(x))&&!calls,'preview');
  const send=()=>q('.zi-synthesize').onclick(),rows=()=>zInsightRows(ai);
  mode='revoked';await send();ok(!calls&&!q('.zi-question')&&!rows().length,'revoked request');grant=true;
  const original=b.body;b.body+='变化';await send();ok(!calls,'source changed before request');b.body=original;
  mode='changed';await send();ok(calls===1&&!q('.zi-question'),'stale result');b.body=original;
  for(const name of ['invalid','empty']){mode=name;await send();ok(!q('.zi-question')&&!rows().length,'unexpected reply accepted')}
  mode='cancel';const pending=send();for(let i=0;i<100&&calls<4;i++)await new Promise(r=>setTimeout(r,5));q('.zi-cancel').click();await pending;ok(aborted&&!q('.zi-question')&&!rows().length,'cancel');
  mode='question';await send();ok(q('.zi-question').textContent===question&&!rows().length,'hypothesis saved');q('.zi-reject').click();ok(!rows().length&&!q('.zi-question'),'dismiss');
  await send();q('.zi-accept').click();const field=q('.zi-synth .zi-text');ok(field.value===''&&!rows().length,'model prefilled');
  field.value='我部署过容器并排查过通信问题。';q('.zi-synth .zi-key').value='容器';await q('.zi-synth .zi-save').onclick();
  const row=rows()[0];ok(row.kind==='experience'&&row.text===field.value&&row.support.path===a.path&&row.path===b.path&&!JSON.stringify(row).includes(question),'dual evidence');
  const box=panel.closest('dialog');ok(box.scrollWidth<=box.clientWidth+2,'dialog overflow');
  return {minimalPayload:true,consent:true,digest:true,cancel:true,rejected:true,manualOnly:true,dualSource:true};
})()
