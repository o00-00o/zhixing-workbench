function zFileTools(panel,root,p,head){
  const {view}=panel,{vault}=view.app,owner=view.owner;
  const tools=add(root,'div','zf-tools'),base=p.key+'/知行',folder=base+'/附件';
  const guard=()=>{
    if(!owner.options.projects.includes(p.key)||!zFolderPath(p.key)||!vault.getAbstractFileByPath(p.key)?.children)throw Error('项目文件夹不可用');
  };
  const nextPath=(dir,name)=>{
    if(!name||name!==name.trim()||name.startsWith('.')||/[\\/:*?"<>|\x00-\x1f]|\.$/.test(name))throw Error('请使用有效的文件名，不含路径');
    const dot=name.lastIndexOf('.'),base=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):'';
    for(let i=0;i<10000;i++){
      const path=dir+'/'+base+(i?` (${i})`:'')+ext;
      if(!zIsLedgerPath(path,owner)&&!vault.getAbstractFileByPath(path)&&!vault.getAbstractFileByPathInsensitive?.(path))return path;
    }
    throw Error('同名文件过多');
  };
  const refresh=()=>{if(!panel.panel.hidden&&panel.selected===p.key)panel.load()};
  {
    const start=button(head,'',async()=>{
      if(panel.creatingNote||!start.isConnected||panel.panel.hidden||panel.selected!==p.key)return;
      panel.creatingNote=start.disabled=true;
      let note;
      try{
        guard();const path=nextPath(p.key,'未命名.md');
        const text=zTemplateText(owner,'quick',{title:path.slice(p.key.length+1,-3),project:p.key});
        note=await vault.create(path,text||'');
        if(panel.panel.hidden||panel.selected!==p.key||!panel.panel.isConnected)return;
        refresh();await view.openPath(note.path,false);
      }catch(err){new Notice(note?'已创建笔记，请从项目中打开：'+note.path:err.message||'创建笔记失败')}
      finally{panel.creatingNote=start.disabled=false}
    },'zf-new');
    start.title='新建笔记';start.setAttribute('aria-label',start.title);
    zActionIcon(start,'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M9 14h6m-3-3v6');
  }
  {
    const input=add(tools,'input');input.type='file';input.multiple=true;input.hidden=true;
    const pick=button(head,'',()=>input.click(),'zf-upload');pick.title='上传附件 · 保存至 '+folder;pick.setAttribute('aria-label','上传附件');
    head.querySelector('.zf-new')?.before(pick);
    zActionIcon(pick,'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5');
    input.onchange=async()=>{
      const files=[...input.files];input.value='';if(!files.length||panel.uploading)return;
      if(panel.trashing||panel.renaming)return new Notice('请等待当前文件操作完成');
      panel.uploading=true;pick.disabled=true;const uploaded=[],failed=[];let warning='';
      try{
        for(const file of files){
          try{
            guard();if(/\.md$/i.test(file.name))throw Error('请通过笔记页创建 Markdown 笔记');
            nextPath(folder,file.name);
            for(const dir of [base,folder]){
              guard();
              if(!vault.getAbstractFileByPath(dir)){
                try{await vault.createFolder(dir)}catch(error){if(!vault.getAbstractFileByPath(dir)?.children)throw error}
              }
              if(!vault.getAbstractFileByPath(dir)?.children)throw Error('附件目录不可用');
            }
            const bytes=await file.arrayBuffer();guard();
            if(!vault.getAbstractFileByPath(folder)?.children)throw Error('附件目录不可用');
            const path=nextPath(folder,file.name);
            await vault.createBinary(path,bytes);uploaded.push(path);
          }catch(err){failed.push(file.name+'：'+err.message)}
        }
        if(uploaded.length)try{
          guard();
          const path=base+'/附件清单.md',marker='<!-- zhixing-attachments:v1 -->',file=vault.getAbstractFileByPath(path);
          const lines=uploaded.map(item=>'- '+zProjectFileLink(item)+'\n').join('');
           const home=zProjectHomeLink(owner,p.key),body=zTaggedText(marker+'\n# 附件清单\n\n'+(home?home+'\n\n':''),'项目/附件');
          if(!file&&!vault.getAbstractFileByPathInsensitive?.(path)&&!zIsLedgerPath(path,owner))await vault.create(path,body+lines);
          else if(file instanceof TFile&&vault.process&&!zIsLedgerPath(path,owner))await vault.process(file,previous=>{
            guard();
             const front=zFrontmatter(previous),raw=front?.body??previous;
             if(file.path!==path||!new RegExp('^\\s*'+marker+'\\r?\\n').test(raw))throw Error('清单名称被占用');
             const next=front?previous:zTaggedText(previous.replace(/^(<!-- zhixing-attachments:v1 -->\r?\n# 附件清单\r?\n\r?\n)#知行\/项目\/附件(?: · ((?:\[\[[^\r\n]+\]\]|\[项目主页\]\([^\r\n]+\))))?\r?\n/,(_,h,l)=>h+(l?l+'\n':'')),'项目/附件');
             return next+(next.endsWith('\n')?'':'\n')+lines;
          });
          else throw Error('清单不可写');
        }catch{warning='；附件已保留，清单更新失败，请检查附件清单.md 是否被占用或只读。'}
      }finally{
        panel.uploading=false;pick.disabled=false;
        new Notice(`已保存 ${uploaded.length} 个文件至 ${folder}`+warning+(failed.length?`，${failed.length} 个失败\n${failed.slice(0,3).join('\n')}`:''));refresh();
      }
    };
  }
}
function zProtectedProjectFile(owner,path){
  return zIsLedgerPath(path,owner)||Object.values(owner.options.projectInfo||{}).some(info=>info?.home===path);
}
async function zRemoveAttachmentEntry(owner,key,path,list){
  const {vault}=owner.app,index=key+'/知行/附件清单.md';
  const valid=()=>list instanceof TFile&&list.path===index&&vault.getAbstractFileByPath(index)===list&&
    owner.options.projects.includes(key)&&!zProtectedProjectFile(owner,index)&&!vault.getAbstractFileByPath(path)&&!vault.getAbstractFileByPathInsensitive?.(path);
  if(!valid())throw Error('附件清单或文件路径已变化');
  const target='- '+zProjectFileLink(path);
  await vault.process(list,text=>{
    if(!valid())throw Error('附件清单或文件路径已变化');
    const body=(zFrontmatter(text)?.body??text).replace(/^(?:[ \t]*\r?\n)+/,''),lines=body.split('\n'),plain=lines.map(line=>line.replace(/\r$/,''));
    const i=plain.indexOf(target);
    if(i<0)throw Error('未找到自动生成的条目');
    // Only touch a unique full line in the generated list, never examples or user sections.
    if(plain[0]!=='<!-- zhixing-attachments:v1 -->'||plain[1]!=='# 附件清单'||plain[2]!==''||i!==plain.lastIndexOf(target)||
      !plain.slice(3,i).every(line=>!line||line.startsWith('- [')||line===zProjectHomeLink(owner,key)))throw Error('无法确认自动生成的条目');
    lines.splice(i,1);return text.slice(0,text.length-body.length)+lines.join('\n');
  });
}
function zFilePins(app,key){
  const storage='zhixing-project-file-pins-v1:'+key;
  const read=()=>{
    const saved=app.loadLocalStorage?.(storage);
    return new Set(Array.isArray(saved)?saved.filter(path=>typeof path==='string'):[]);
  };
  let paths;
  try{paths=read()}catch{paths=new Set()}
  return {paths,update(path,next){
    try{
      const pins=read();
      if(!pins.delete(path)&&next!==path)return;
      if(next)pins.add(next);
      app.saveLocalStorage(storage,[...pins]);
    }catch{new Notice('未能更新本机置顶，请检查存储空间或权限')}
  }};
}
function zFileMenu(panel,p,entry,file,pins){
  const {owner,app:{vault}}=panel.view,{key}=p,{path,name}=file,folder=key+'/知行/附件/',index=key+'/知行/附件清单.md';
  const uploaded=path===folder+name&&file.extension.toLowerCase()!=='md';
  const {mtime,ctime,size}=file.stat||{};
  const valid=()=>owner?.options.projects.includes(key)&&zFolderPath(path)&&!zIsLedgerPath(path,owner)&&
    file instanceof TFile&&file.path===path&&file.name===name&&(path===name||path.endsWith('/'+name))&&vault.getAbstractFileByPath(path)===file&&
    file.stat.mtime===mtime&&file.stat.ctime===ctime&&file.stat.size===size&&!!vault.getAbstractFileByPath(key)?.children&&
    (!zProjectInternal(owner,path)||uploaded)&&
    !zProjectInternal(owner,key)&&!/^知行\/(备份|小知|AI助手|日程|待办)\//.test(path);
  if(!valid())return;
  const writable=()=>path.startsWith(key+'/')&&p.home!==path&&!zProtectedProjectFile(owner,path);
  const current=()=>entry.isConnected&&!panel.panel.hidden&&panel.selected===key&&valid();
  const refresh=()=>{if(!panel.panel.hidden&&panel.selected===key)panel.load()};
  const ready=(write=false)=>{
    if(panel.trashing||panel.renaming||write&&panel.uploading){new Notice('请等待当前文件操作完成');return false}
    if(current()&&(!write||writable()))return true;
    new Notice('文件或项目已变化，请重新选择');refresh();return false;
  };
  const close=()=>{entry.querySelector('.zf-trash-confirm')?.remove();more.setAttribute('aria-expanded','false');more.focus()};
  const more=button(entry,'',()=>{
    if(panel.trashing||panel.renaming)return;
    panel.detail.querySelector('.zf-rename-cancel')?.click();
    const open=more.getAttribute('aria-expanded')!=='true';
    panel.detail.querySelector('.zf-options[aria-expanded=true]')?.setAttribute('aria-expanded','false');
    panel.detail.querySelector('.zf-trash-confirm')?.remove();
    more.setAttribute('aria-expanded',String(open));
  },'zf-options zf10-icon');
  more.setAttribute('aria-label','更多操作 · '+name);more.setAttribute('aria-expanded','false');
  zActionIcon(more,'M5 12h.1M12 12h.1M19 12h.1');
  entry.onkeydown=e=>{
    if(e.key==='Escape'&&more.getAttribute('aria-expanded')==='true'&&!panel.trashing&&!panel.renaming){
      e.stopPropagation();close();
    }
  };
  const menu=add(entry,'div','zf-menu'),pinned=pins.paths.has(path);
  menu.setAttribute('role','group');menu.setAttribute('aria-label',name+' 的操作');
  button(menu,pinned?'取消置顶':'置顶',()=>{
    if(!ready())return;
    pins.update(path,pinned?null:path);refresh();
  },'zf-pin');
  if(!writable())return;
  button(menu,'重命名',()=>{
    if(!ready(true))return;
    panel.detail.querySelector('.zf-trash-confirm')?.remove();
    const row=entry.querySelector('.zf10-row');if(!row)return;
    const box=add(entry,'div','zf-rename-form'),dot=name.lastIndexOf('.'),ext=dot>0?name.slice(dot):'';
    more.setAttribute('aria-expanded','false');more.hidden=true;entry.classList.add('zf-editing');
    row.replaceWith(box);box.append(row.querySelector('.zf10-icon'));
    const restore=()=>{
      row.prepend(box.querySelector('.zf10-icon'));box.replaceWith(row);entry.classList.remove('zf-editing');more.hidden=false;more.focus({preventScroll:true});
    };
    const field=add(box,'input','zf-name');field.setAttribute('aria-label','新文件名');field.value=name.slice(0,name.length-ext.length);field.enterKeyHint='done';field.spellcheck=false;
    if(ext)add(box,'span','zf-extension',ext);
    const submit=button(box,'',async()=>{
      if(submit.disabled||!box.isConnected||!ready(true))return;
      let stem=field.value.trim();
      if(ext&&stem!==name.slice(0,dot)&&stem.toLowerCase().endsWith(ext.toLowerCase()))stem=stem.slice(0,-ext.length);
      if(!stem||stem!==stem.trim()||stem.startsWith('.')||/[\\/:*?"<>|\x00-\x1f]|\.$/.test(stem)||!ext&&stem.includes('.'))return new Notice('请使用有效的文件名，不含路径或新扩展名');
      const next=path.slice(0,-name.length)+stem+ext;
      if(next===path){restore();return}
      if(zProtectedProjectFile(owner,next)||vault.getAbstractFileByPath(next)||vault.getAbstractFileByPathInsensitive?.(next))return new Notice('同名文件已存在或名称受保护，请换一个名称');
      panel.renaming=submit.disabled=cancel.disabled=field.disabled=true;
      try{
        await panel.view.app.fileManager.renameFile(file,next);
        pins.update(path,next);new Notice('已重命名为 '+stem+ext);if(box.isConnected){restore();refresh()}
      }catch(err){new Notice('重命名失败：'+(err.message||name))}
      finally{panel.renaming=submit.disabled=cancel.disabled=field.disabled=false}
    },'zf-rename-submit');
    const cancel=button(box,'',restore,'zf-rename-cancel');
    submit.title='确认重命名';cancel.title='取消重命名';
    for(const b of [submit,cancel])b.setAttribute('aria-label',b.title);
    zActionIcon(submit,'M5 12l5 5L20 6');zActionIcon(cancel,'M6 6l12 12M18 6L6 18');
    box.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel.click()}
      else if(e.target===field&&e.key==='Enter'){e.preventDefault();e.stopPropagation();submit.click()}
    };
    field.focus();field.select();
  },'zf-rename');
  const remove=button(menu,'删除',()=>{
    if(!ready(true))return;
    panel.detail.querySelector('.zf-trash-confirm')?.remove();
    const box=add(entry,'div','zf-trash-confirm');box.setAttribute('role','group');box.setAttribute('aria-label','确认删除文件');
    add(box,'strong','','将「'+name+'」移至库内回收站？');add(box,'small','',path);
    const cancel=button(box,'取消',()=>{
      box.remove();
      if(more.getAttribute('aria-expanded')==='true'){more.setAttribute('aria-expanded','false');more.focus()}
      else remove.focus();
    });
    box.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();cancel.click()}};
    const confirm=button(box,'移至回收站',async()=>{
      if(confirm.disabled||!box.isConnected)return;
      if(!ready(true))return;
      if(typeof vault.trash!=='function')return new Notice('库内回收站不可用，未删除');
      const list=uploaded&&vault.getAbstractFileByPath(index);
      panel.trashing=confirm.disabled=cancel.disabled=true;
      try{
        await vault.trash(file,false);
        pins.update(path,null);
        let warning='';
        if(list)try{await zRemoveAttachmentEntry(owner,key,path,list)}catch{warning='；请手动检查附件清单中的链接'}
        new Notice(name+' 已移至库内回收站'+warning);
      }catch(err){new Notice('移至回收站失败：'+(err.message||name))}
      finally{panel.trashing=false;box.remove();refresh()}
    },'zf-trash-submit');
    cancel.focus();
  },'zf-trash');
  remove.title='删除 · '+path;remove.setAttribute('aria-label',remove.title);
}
function zProjectFiles(panel,page,p,mode,query=''){
  const {vault,metadataCache}=panel.view.app,prefix=p.key+'/',root=add(page,'div','zf10');
  const words=query.trim().normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  const empty=text=>add(root,'small','zh-lane-empty',text);
  const hints=new Map();
  if(mode==='search'&&!words.length){empty('搜索文件名、路径、正文或 #标签，空格组合多个关键词。');return}
  const pins=zFilePins(panel.view.app,p.key);
  const collator=new Intl.Collator('zh-CN',{numeric:true});
  const compare=(a,b)=>Number(pins.paths.has(b.path))-Number(pins.paths.has(a.path))||collator.compare(a.name,b.name);
  const batch=(box,rows,render)=>{
    let index=0;
    const append=()=>{
      const end=Math.min(index+60,rows.length);
      while(index<end)render(rows[index++]);
      if(index<rows.length){const more=button(box,`显示更多（剩余 ${rows.length-index}）`,()=>{more.remove();append()},'zf10-more')}
    };
    append();
  };
  const fileRow=(box,file)=>{
    const path=file.path,note=file.extension.toLowerCase()==='md',title=note?file.name.slice(0,-3):file.name;
    const entry=add(box,'div','zf-entry'),row=button(entry,'',()=>panel.view.openPath(path,false),'zf10-row');row.title=path;
    zFileMenu(panel,p,entry,file,pins);
    const glyph=add(row,'span','zf10-icon');glyph.setAttribute('aria-hidden','true');
    const image=/^(png|jpe?g|gif|webp|avif|bmp)$/i.test(file.extension);
    const fallback=()=>{
      glyph.replaceChildren();
      zActionIcon(glyph,note?'M14 3H5v18h14V8Zm0 0v5h5M8 12h8M8 16h6':image?'M3 4h18v16H3ZM3 17l6-6 4 4 3-3 5 5M16 8h.1':'M20 12l-8 8a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8');
    };
    fallback();
    if(image&&file instanceof TFile&&vault.getResourcePath&&file.stat?.size<=12582912){
      try{
        const src=vault.getResourcePath(file);
        if(/^(?:app|capacitor|obsidian|file):\/\//i.test(src)||/^blob:(?:app|capacitor|obsidian):/i.test(src)){
          glyph.replaceChildren();const img=add(glyph,'img');img.loading='lazy';img.decoding='async';img.alt='';img.onerror=fallback;img.src=src;
        }
      }catch{/* Keep the file icon if this device has no local image resource. */}
    }
    const copy=add(row,'span','zf10-copy');add(copy,'span','',title);
    if(pins.paths.has(path))add(row,'span','zf-pinned','置顶');
    if(mode!=='notes'){
      const dir=path.slice(0,path.lastIndexOf('/')<0?0:path.lastIndexOf('/'));
      add(copy,'small','',dir.startsWith(prefix)?dir.slice(prefix.length):dir===p.key?'项目根目录':'关联 · '+(dir||'库根目录'));
      if(hints.has(path))add(copy,'small','zf-snippet',hints.get(path));
    }
  };
  if(mode==='notes'){
    const tree={children:new Map(),notes:[]};
    const folder=path=>{
      let node=tree;
      for(const name of path.split('/').filter(Boolean)){
        if(!node.children.has(name))node.children.set(name,{name,children:new Map(),notes:[]});
        node=node.children.get(name);
      }
      return node;
    };
    const pending=[vault.getAbstractFileByPath(p.key)];
    const visible=path=>panel.groups?zProjectAncestors(panel.groups,path).length:!zProjectInternal(panel.view.owner,path);
    while(pending.length){
      for(const child of pending.pop()?.children||[])if(child.children&&child.path.startsWith(prefix)&&visible(child.path)){
        folder(child.path.slice(prefix.length));pending.push(child);
      }
    }
    for(const file of p.files)if(file.path.startsWith(prefix)){
      const parts=file.path.slice(prefix.length).split('/');parts.pop();folder(parts.join('/')).notes.push(file);
    }
    panel.fileFolders??=new Set();
    const draw=(box,node,path)=>{
      const notes=node.notes.sort(compare),first=notes.findIndex(f=>!pins.paths.has(f.path)),split=first<0?notes.length:first;
      const rows=[...notes.slice(0,split),...[...node.children.values()].sort(compare),...notes.slice(split)];
      if(!rows.length)add(box,'small','zh-lane-empty','此文件夹暂无笔记。');
      batch(box,rows,entry=>{
        if(!entry.notes)return fileRow(box,entry);
        const key=path+'/'+entry.name,details=add(box,'details','zf10-folder'),head=add(details,'summary');
        const glyph=add(head,'span','zf10-icon');zProjectFolderIcon(glyph);add(head,'span','zf10-copy',entry.name);
        const body=add(details,'div','zf10-branch');
        const expand=()=>{if(!body.childElementCount)draw(body,entry,key)};
        if(panel.fileFolders.has(key)){details.open=true;expand()}
        details.ontoggle=()=>{
          if(!details.isConnected)return;
          if(details.open){panel.fileFolders.add(key);expand()}else panel.fileFolders.delete(key);
        };
      });
    };
    draw(root,tree,p.key);return;
  }
  const results=new Map(),pending=[];
  const normalize=text=>String(text).normalize('NFKC').toLowerCase();
  const include=file=>{
    if(mode==='search'){
      const path=normalize(file.path.slice(prefix.length)),unmatched=words.filter(w=>!path.includes(w));
      if(!unmatched.length){results.set(file.path,file);return}
      if(file.extension.toLowerCase()!=='md')return;
      const cache=metadataCache.getFileCache(file);
      const tags=[...(cache?.tags||[]).map(t=>typeof t==='string'?t:t.tag),...[cache?.frontmatter?.tags,cache?.frontmatter?.tag].flat().filter(Boolean).flatMap(t=>String(t).split(/[\s,，]+/))].filter(Boolean).map(t=>'#'+normalize(t).replace(/^#/,''));
      const rest=unmatched.filter(w=>!tags.some(t=>t.includes(w)));
      if(rest.length){pending.push({file,rest});return}
      hints.set(file.path,[...new Set(tags)].join(' '));
    }
    results.set(file.path,file);
  };
  for(const file of vault.getFiles())if(file.path.startsWith(prefix)&&file.extension.toLowerCase()!=='md')include(file);
  for(const note of p.files){
    if(!note.path.startsWith(prefix))continue;
    if(mode==='search'){include(note);continue}
    for(const path of Object.keys(metadataCache.resolvedLinks?.[note.path]||{})){
      if(results.has(path))continue;
      const file=vault.getAbstractFileByPath(path);
      if(file instanceof TFile&&file.extension.toLowerCase()!=='md')include(file);
    }
  }
  if(!results.size&&!pending.length){empty(mode==='search'?'没有匹配的笔记或附件。':'暂无项目附件。');return}
  const count=add(root,'small','zf10-count',`${mode==='search'?'搜索结果':'附件'} · ${results.size}`);
  batch(root,[...results.values()].sort(compare),file=>fileRow(root,file));
  if(!pending.length)return;
  count.textContent+=' · 正在搜索正文…';
  root.ownerDocument.defaultView.setTimeout(async()=>{
    const found=[];let unread=0;
    const valid=()=>root.isConnected&&panel.selected===p.key&&panel.finding;
    for(const {file,rest} of pending){
      if(!valid())return;
      if(!file.path.startsWith(prefix)||zIsLedgerPath(file.path,panel.view.owner))continue;
      try{
        const text=(await vault.cachedRead(file)).normalize('NFKC'),lower=text.toLowerCase();
        if(!rest.every(w=>lower.includes(w)))continue;
        const at=lower.indexOf(rest[0]);hints.set(file.path,(at>22?'…':'')+text.slice(Math.max(0,at-22),at+65).replace(/\s+/g,' '));found.push(file);
      }catch{unread++}
    }
    if(!valid())return;
    const total=results.size+found.length;
    count.textContent=(total?`搜索结果 · ${total}`:'没有匹配的笔记或附件。')+(unread?` · ${unread} 篇未能读取`:'');
    if(found.some(file=>pins.paths.has(file.path))&&!root.querySelector('.zf-rename-form')){
      root.replaceChildren(count);
      batch(root,[...results.values(),...found].sort(compare),file=>fileRow(root,file));
    }else batch(root,found.sort(compare),file=>fileRow(root,file));
  },230);
}
