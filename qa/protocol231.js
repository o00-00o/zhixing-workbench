(async()=>{
  const ok=(v,label)=>{if(!v)throw Error(label)},ai=plugin.ai,provider=ai.provider,original=window.fetch;
  const cfg={provider:'custom',baseUrl:'https://test.invalid/agentapi/v1',model:'fixture',enabled:true};
  const tools=[{type:'function',function:{name:'lookup',parameters:{type:'object',properties:{}}}}];
  const messages=[{role:'system',content:'guide'},{role:'user',content:'hello'}];
  let wire,reply,stream=false,status=200;
  window.fetch=async(url,opts)=>{
    wire={url,headers:opts.headers,body:opts.body&&JSON.parse(opts.body)};
    const data=stream?reply.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''):JSON.stringify(reply);
    return new Response(data,{status,headers:{'content-type':stream?'text/event-stream':'application/json'}});
  };
  try{
    for(const baseUrl of ['http://192.168.50.10:8080/v1','http://172.32.0.1/v1','http://example.invalid/v1','http://169.254.169.254/v1']){
      let rejected=false;try{zAIEndpoint({...cfg,baseUrl,allowLanHttp:!baseUrl.includes('192.168')})}catch{rejected=true}ok(rejected,'private opt-in only');
    }
    const lan={...cfg,baseUrl:'http://192.168.50.10:8080/v1/chat/completions/',allowLanHttp:true};
    ok(zAIEndpoint(lan)==='http://192.168.50.10:8080/v1','normalize');
    reply={models:['m',{name:'n'},{id:'m'}]};ok((await provider.test(lan)).join()==='m,n'&&!wire.headers.Authorization,'no inherited key');
    await provider.setKey(cfg,'fixture-only');
    for(const protocol of ['chat','responses','anthropic']){
      const c=zAIConfig({...cfg,protocol});stream=false;reply={data:[{id:'f'}]};
      ok((await provider.test(c))[0]==='f'&&wire.url===cfg.baseUrl+'/models','list');
      ok(protocol==='anthropic'?wire.headers['x-api-key']==='fixture-only'&&!wire.headers.Authorization:wire.headers.Authorization==='Bearer fixture-only','headers');
      reply=protocol==='chat'?{choices:[{message:{content:'OK'}}]}:protocol==='responses'?{output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]}:{content:[{type:'text',text:'OK'}],stop_reason:'end_turn'};
      await provider.ping(c);ok(wire.url===cfg.baseUrl+zAIPath(c)&&!wire.body.stream,'ping');
      ok(await provider.chat(c,messages)==='OK','chat');if(protocol==='chat')continue;
      stream=true;const anth=protocol==='anthropic';
      reply=anth?[{type:'content_block_start',index:0,content_block:{type:'text',text:''}},{type:'content_block_delta',index:0,delta:{type:'text_delta',text:'OK'}},{type:'message_delta',delta:{stop_reason:'end_turn'}},{type:'message_stop'}]:[{type:'response.output_text.delta',delta:'OK'},{type:'response.completed',response:reply}];
      let text='';ok(await provider.chat(c,messages,{onDelta:s=>text+=s})==='OK'&&text==='OK','stream');
      reply=anth?[{type:'content_block_start',index:0,content_block:{type:'tool_use',name:'lookup',id:'c1'}},{type:'content_block_delta',index:0,delta:{type:'input_json_delta',partial_json:'{}'}},{type:'message_delta',delta:{stop_reason:'tool_use'}},{type:'message_stop'}]:[{type:'response.completed',response:{output:[{type:'function_call',call_id:'c1',name:'lookup',arguments:'{}'}]}}];
      const result=await provider.agent(c,messages,tools,null,()=>{});ok(result.tool_calls[0].id==='c1'&&wire.body.tools[0].name==='lookup','tool');
      const next=JSON.parse(zWireBody(protocol,JSON.stringify({messages:[...messages,{role:'assistant',...result},{role:'tool',tool_call_id:'c1',content:'safe'}]})));
      ok(anth?next.messages.at(-1).content[0].tool_use_id==='c1':next.input.at(-1).call_id==='c1','tool result');
      reply.pop();let failed=false;try{await provider.chat(c,messages)}catch{failed=true}ok(failed,'unfinished');
    }
    const prev=ai.app.mockRequest;
    try{
      const native={...cfg,protocol:'responses',nativeRequest:true};let hits=0;
      ai.app.mockRequest=async req=>{
        hits++;wire=req;
        const data=req.method==='GET'?{models:['fixture']}:{output:[{type:'message',content:[{type:'output_text',text:'buffered'}]}]};
        return {status:200,headers:{'content-type':'application/json'},arrayBuffer:new TextEncoder().encode(JSON.stringify(data)).buffer};
      };
      ok((await provider.test(native))[0]==='fixture'&&wire.url===cfg.baseUrl+'/models','native models');
      ok(await provider.chat(native,messages)==='buffered'&&JSON.parse(wire.body).stream===false&&hits===2,'native chat');
      const ctl=new AbortController();ctl.abort();let aborted=false;try{await provider.test(native,'',ctl.signal)}catch(e){aborted=e.name==='AbortError'}ok(aborted&&hits===2,'native cancelled');
    }finally{ai.app.mockRequest=prev}
    stream=false;await ai.configure(cfg);const box=zAIOpenSettings(ai),protocol=box.querySelector('.zais-protocol');
    const press=label=>[...box.querySelectorAll('button')].find(b=>b.textContent===label).onclick();
    ok(protocol.options.length===3&&protocol.value==='chat'&&protocol.getBoundingClientRect().width>0,'protocol picker');
    protocol.value='responses';protocol.onchange();status=404;await press('更新列表');ok(box.querySelector('footer').innerText.includes('404'),'list error');
    status=200;reply={output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]};await press('测试连接');ok(box.querySelector('footer').innerText.includes('连接成功'),'test without list');
    await press('保存设置');ok(ai.config.protocol==='responses','persist');
    return {protocols:3,stream:true,tools:true,local:true,manual:true,native:true};
  }finally{window.fetch=original;ai.settingsDialog?.close()}
})()
