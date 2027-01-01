(async()=>{
  const {ai}=plugin,ok=(value,label)=>{if(!value)throw Error(label)},original=ai.config,read=ai.app.vault.readBinary,getFiles=ai.app.vault.getFiles,chatMethod=ai.provider.chat;
  const host=add(document.body,'div','zxob'),frame=add(document.body,'iframe');let sent=0,reads=0,chat;
  const doc=frame.contentDocument;
  try{
    await ai.configure({...original,enabled:true,accessMode:'custom',allowVault:false,allowBusiness:false,provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
    ai.app.vault.readBinary=async()=>{reads++;throw Error('device file must not use vault')};
    ai.app.vault.getFiles=()=>{reads++;throw Error('device file must not enumerate vault')};
    chat=ai.attach(host);
    const box=zFilePanel(ai,doc),device=box.querySelector('input[type=file]'),search=box.querySelector('input[type=search]'),pick=box.querySelector('select[aria-label="选择库内附件"]');
    ok(box.ownerDocument===doc&&box.open,'panel opens in requested owner document');
    ok(pick.hidden&&search.hidden,'vault picker hidden without authorization');
    const file=new File(['local preview text'], 'memo.txt',{type:'text/plain'});
    Object.defineProperty(device,'files',{configurable:true,value:[file]});device.onchange();
    ok(device.files[0]===file,'device selection');
    const info=zLocalFileInfo(ai,file);ok(info.size===file.size&&info.kind==='text','local file info');
    let tooLarge=false;try{zLocalFileInfo(ai,new File([new Uint8Array(1048577)],'large.txt'))}catch(error){tooLarge=/1 MiB/.test(error.message)}
    ok(tooLarge,'local size limit');
    await box.querySelector('.zfp-local').onclick();
    ok(box.querySelector('.zfp-preview').textContent.includes('local preview text'),'local preview');
    ok(!sent&&reads===0,'preview is not sent and does not read vault');
    ai.provider.chat=async(config,messages,options)=>{ok(options.beforeSend(),'send authorization');sent++;ok(messages[1].content.includes('local preview text'),'send preview only');return 'ok'};
    await box.querySelector('.zai-approve').onclick();
    ok(sent===1&&reads===0,'confirmed send does not read vault');
    const stale=zLocalFileInfo(ai,file);
    ai.config={...ai.config,allowVault:true};let expired=false;try{zFileCheck(ai,stale)}catch{expired=true}
    ok(expired,'config change expires device selection');
    return {deviceWithoutVault:true,sizeLimit:true,previewBeforeSend:true,confirmedSend:true,authorizationExpiry:true,noVaultReads:reads};
  }finally{ai.app.vault.readBinary=read;ai.app.vault.getFiles=getFiles;ai.provider.chat=chatMethod;ai.cancelDialog?.();ai.detach(chat);frame.remove();host.remove();await ai.configure(original)}
})()
