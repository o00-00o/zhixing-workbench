(async()=>{
  const {ai,app}=plugin,v=app.vault,ok=(x,label)=>{if(!x)throw Error(label)},tree=new Map();
  await ai.configure({enabled:true,history:true,accessMode:'standard',provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'});
  ai.hasReadConsent=()=>true;
  v.getAbstractFileByPath=p=>tree.get(p);v.getAllFolders=()=>[...tree.values()].filter(x=>x.children);
  v.createFolder=async path=>{if(tree.has(path))throw Error('collision');tree.set(path,{path,children:[]})};
  v.create=async(path,text)=>{if(tree.has(path))throw Error('collision');const f=new MockFile(path,0);f.text=text;tree.set(path,f);return f};
  for(const p of ['创作','创作/在做','笔记','隐私'])await v.createFolder(p);
  await plugin.updateOptions({projects:['创作/在做']});
  const host=add(document.body,'div','zxob'),chat=ai.attach(host);
  const ask='帮我做一个项目计划和日程安排',answer='## 春季企划\n\n项目目标：拍摄三集短片。',grant=ai.historyGrant();
  chat.messages=[{role:'user',content:ask,scope:'agent',grant},{role:'assistant',content:answer,skill:'智能规划',scope:'agent',grant,proposals:[{title:'先写脚本',date:'',time:''}]}];
  chat.id=ai.store.save('',chat.messages);chat.draw();
  const current=()=>[...document.querySelectorAll('.zai-sheet-layer[open]')].at(-1),q=s=>current().querySelector(s),click=s=>q(s).click();
  const openNote=()=>chat.log.querySelector('.zai-capture-trigger').click();
  const layout=()=>{
    const close=q('.zai-sheet-close'),rect=close.getBoundingClientRect(),icon=close.querySelector('svg').getBoundingClientRect();
    ok(rect.width===40&&rect.height===40&&getComputedStyle(close).borderRadius==='50%'&&Math.abs(icon.x+icon.width/2-rect.x-20)<1&&Math.abs(icon.y+icon.height/2-rect.y-20)<1,'round close '+JSON.stringify([rect,icon]));
    const d=current(),c=q('.zai-sheet-card'),b=q('.zai-buttons .mod-cta').getBoundingClientRect();
    ok(d.scrollWidth<=innerWidth+1&&c.scrollWidth<=c.clientWidth+1&&b.bottom<=innerHeight+1&&b.top>0,'layout '+[c.clientWidth,c.scrollWidth,b.top,b.bottom]);
  };
  openNote();layout();click('[data-mode=answer]');ok(q('textarea').value===answer,'answer');click('[data-mode=turn]');ok(q('textarea').value.includes(ask),'question');
  q('.zai-capture-title').value='春季访谈';click('.zai-capture-target:not([hidden]) .zai-destination-open');
  ok(!current().innerText.includes('隐私'),'exclude');const search=q('input[type=search]');search.value='笔记';search.oninput();click('.zai-destination-row');click('.zai-destination-new');q('.zai-destination-name').value='素材';
  [...current().querySelectorAll('button')].find(b=>b.textContent==='选择新目录').click();
  ok(!tree.has('笔记/素材')&&q('.zai-destination-input').value==='笔记/素材','deferred');click('.zai-sheet-close');ok(!current(),'closed');chat.draw();openNote();
  ok(q('.zai-capture-title').value==='春季访谈','draft');await q('.mod-cta').onclick();const path='笔记/素材/春季访谈.md';
  ok(tree.get(path)?.text.includes(ask)&&!current(),'write note '+current()?.innerText);
  const load=()=>ai.store.list({id:chat.id})[0];ok(load().messages[1].zxNote.files[0]===path,'note receipt');
  chat.switchTo(load());chat.log.querySelector('.zai-preview').click();layout();click('[data-mode=project]');click('.zai-project-existing .zai-destination-open');click('.zai-destination-row');
  const group=q('[data-group=notes]');group.open=true;group.querySelector('.zai-project-all').click();ok(!group.querySelector('.zai-select-one').checked,'uncheck notes');group.querySelector('.zai-project-all').click();
  await q('.zai-buttons .mod-cta').onclick();ok(!current(),'existing save '+current()?.innerText);
  const saved=load(),receipt=saved.messages[1].zxProject;ok(receipt.files.length===2&&receipt.items.length===1&&receipt.project==='创作/在做'&&saved.messages[1].zxNote,'linked receipt '+JSON.stringify(receipt));
  const count=tree.size;chat.switchTo(saved);ok(!chat.log.querySelector('[data-zai-action=retry]')&&chat.log.querySelectorAll('.zai-action-card').length===2,'restore');
  document.body.classList.add('theme-dark');chat.log.querySelector('.zai-action-card').click();layout();ok(current().innerText.includes('先写脚本')&&!q('.zai-project-write'),'read only');click('.zai-sheet-close');
  tree.delete(path);chat.log.querySelectorAll('.zai-action-card')[1].click();ok(current().innerText.includes('已移除')&&tree.size===count-1,'missing file');ai.detach(chat);ok(!current(),'cleanup');
  return {folder:true,drafts:true,history:true,existing:true,missing:true,layout:true};
})()
