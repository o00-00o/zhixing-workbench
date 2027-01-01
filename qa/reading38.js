(async()=>{
  const ok=(value,label)=>{if(!value)throw Error('reading38: '+label)};
  const host=add(document.body,'div','zxob zh-theme-forest theme-light');
  host.style.cssText='position:fixed;left:0;top:0;width:320px;height:500px;visibility:hidden';
  const root=add(host,'section','zai-chat zh-theme-forest'),log=add(root,'div','zai-log');
  log.style.gridRow='2';
  const live=add(log,'article','zai-assistant zai-writing'),saved=add(log,'article','zai-assistant');
  const stream=zStreamText(live,log,new AbortController().signal),long='abcdefgh'.repeat(24);
  const chunks=['# 本周','计划\n优先处理 **重','点**，再安排 `复盘`。\n下一行\n\n第二段\n## 工作安排\n**行动',
    '清单**\n1. 跟踪进度\n  - https://offline.invalid/'+long+'\n- [','x] 完成初稿\n### 说明\n> 第一行\n> 第二行\n\n',
    '| 任务 | 进展 | 备注 |\n|---|---:|---','|\n| '+long+' | 50% | '+long+' |\n\n``','`js\nconst key = "'+long,'";\n```\n结尾 `'+long+'`'];
  const fits=(node,label)=>ok(node.clientWidth>0&&node.scrollWidth<=node.clientWidth+1,label);
  let text='';
  try{
    for(const [i,part] of chunks.entries()){
      stream.onDelta(part);text+=part;
      await new Promise(resolve=>requestAnimationFrame(resolve));
      saved.replaceChildren();zAIText(saved,text);
      ok(live.innerHTML===saved.innerHTML,'stream / static mismatch at chunk '+i);
      fits(live,'stream overflow at chunk '+i);
    }
    const colors=new Set(),sizes={};
    for(const theme of ['light','dark'])for(const width of [280,320,720]){
      host.className='zxob zh-theme-forest theme-'+theme;host.style.width=width+'px';
      const key=theme+' '+width;
      for(const row of [live,saved]){
        const el=s=>row.querySelector(s),style=s=>getComputedStyle(el(s)),size=s=>parseFloat(style(s).fontSize);
        const levels=[1,2,3].map(n=>size(`[aria-level="${n}"]`));
        ok(levels[0]>levels[1]&&levels[1]>levels[2]&&levels[2]>size('.zai-md'),key+' heading scale');
        sizes[key]=levels;colors.add(style('.zai-md').color);
        ok(+style('.zai-line b').fontWeight>=650&&+style('.zai-md-label b').fontWeight>=650,key+' emphasis');
        const gap=el('.zai-md-gap'),space=gap.nextElementSibling.getBoundingClientRect().top-gap.previousElementSibling.getBoundingClientRect().bottom;
        ok(space>size('.zai-md')*.6,key+' paragraph spacing');
        ok(style('.zai-md-item').display==='flex'&&el('.zai-md-ordered .zai-md-marker').textContent==='1.'&&el('.zai-md-task .zai-md-marker').textContent==='☑',key+' list');
        ok(parseFloat(style('.zai-md-quote').borderInlineStartWidth)>0&&style('.zai-md-quote+.zai-md-quote').marginTop==='0px',key+' quote');
        ok(+style('th').fontWeight>=600&&el('td:nth-child(2)').style.textAlign==='right',key+' table');
        ok(style('pre code').whiteSpace==='pre'&&style('.zai-line code').whiteSpace==='pre-wrap',key+' code');
        for(const s of ['pre','.zai-md-table']){
          const box=el(s);ok(style(s).overflowX==='auto'&&box.offsetWidth<=el('.zai-md').clientWidth,key+' contained '+s);
        }
        ok(el('pre').scrollWidth>el('pre').clientWidth,key+' code scroll');
        fits(el('.zai-md'),key+' markdown');fits(row,key+' article');fits(log,key+' log');
      }
    }
    ok(colors.size===2,'theme ink');
    return {chunks:chunks.length,streamMatchesStatic:true,headingSizes:sizes,overflow:false};
  }finally{stream.dispose();host.remove()}
})()
