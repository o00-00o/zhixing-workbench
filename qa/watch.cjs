'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=['ai-insights','ai-clues','ai-watch'].map(name=>fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8')).join('\n');
class TFile{
  constructor(path){this.path=path;this.stat={ctime:1,mtime:2,size:100}}
}
const text='我喜欢远足。\n我的目标是学习法语。';
function setup(){
  const root={path:'a/b',children:[]},files=new Map([[root.path,root]]),events=new Map(),timers=new Set(),reads=[],rows=[];
  const file=path=>{const f=new TFile(path);files.set(path,f);return f};
  const note=file('a/b/old.md');
  const vault={
    getAbstractFileByPath:p=>files.get(p),
    on(name,fn){events.set(name,fn);return {name}},offref(ref){assert(events.delete(ref.name))},
    async read(f){reads.push(f.path);return text}
  };
  const ai={config:{enabled:true,useMemory:true,allowVault:true},index:{allowed:p=>!p.includes('skip')},app:{vault,loadLocalStorage:()=>rows}};
  const watch=new Function('TFile','setTimeout','clearTimeout',source+'\nreturn zInsightWatch;')(TFile,(fn,ms)=>{
    assert.equal(ms,500);timers.add(fn);return fn;
  },id=>timers.delete(id));
  const changes=[];
  const start=(dir=root.path)=>watch(ai,dir,(...args)=>{assert.equal(args.length,0);changes.push(1)});
  const emit=(name,...args)=>events.get(name)(...args);
  async function flush(){
    for(const fn of timers){timers.delete(fn);fn()}
    await new Promise(resolve=>setImmediate(resolve));
  }
  return {root,files,events,timers,reads,rows,file,note,vault,ai,changes,start,emit,flush};
}
async function run(){
  {
    const {start,events,reads,emit,file,note,flush,timers,rows,changes}=setup();
    for(const p of ['', '/', '.', 'a/..','missing',note.path])assert.throws(()=>start(p));
    const w=start();assert.equal(w.dir,'a/b');assert(w.active);assert.equal(events.size,4);
    for(const p of ['a/b2/no.md','a/b/skip.md','a/b/no.txt'])emit('modify',file(p));
    const big=file('a/b/big.md');big.stat.size=262145;emit('create',big);
    await flush();assert.deepEqual(reads,[]);
    emit('create',note);emit('modify',note);emit('modify',note);
    assert.equal(timers.size,1);assert.equal(reads.length,0);await flush();
    const [row]=w.list();assert.equal(row,w.list()[0]);assert.deepEqual(reads,[note.path]);
    assert.deepEqual(row,{path:note.path,file:note,stamp:'1:2:100',count:2});
    rows.push({path:note.path,stamp:row.stamp,line:1,key:'远足',digest:'d',text:'已确认'});
    emit('modify',note);assert.equal(w.list().length,0);await flush();assert.equal(w.list()[0].count,1);
    rows.push({...rows[0],line:2});emit('modify',note);await flush();assert.deepEqual(w.list(),[]);
    note.stat.mtime++;emit('modify',note);await flush();assert.equal(w.list()[0].count,2);
    w.dismiss(note.path);assert.deepEqual(w.list(),[]);const n=changes.length;
    emit('modify',note);w.stop();w.stop();assert.equal(changes.length,n+1);assert.equal(events.size+timers.size,0);
  }
  {
    const {start,emit,file,flush,reads}=setup(),w=start();
    for(let i=0;i<90;i++)emit('create',file(`a/b/sub/${i}.md`));
    await flush();assert.equal(reads.length,60);assert.equal(w.list().length,30);
    assert.equal(w.list()[0].path,'a/b/sub/89.md');
    emit('modify',file('a/b/sub/new.md'));emit('rename',{path:'elsewhere'},'a/b/sub');
    await flush();assert.equal(reads.length,60);assert.deepEqual(w.list(),[]);
    emit('rename',file('a/b/sub/n.md'),'x.md');await flush();assert.equal(w.list().length,1);
    emit('delete',{path:'a/b/sub'});assert.deepEqual(w.list(),[]);
    emit('rename',{path:'new'},'a');assert(!w.active);
  }
  for(const mode of ['stop','config','root','paused','closed','disabled','stamp','file','delete','exclude']){
    const {ai,vault,start,emit,note,files,root,file,flush,events,changes}=setup(),w=start();
    let release;vault.read=()=>new Promise(resolve=>{release=resolve});
    emit('modify',note);await flush();
    switch(mode){
      case 'stop':w.stop();break;
      case 'config':ai.config={...ai.config};break;
      case 'root':files.set(root.path,{...root});break;
      case 'paused':case 'closed':ai.index[mode]=true;break;
      case 'disabled':ai.config.useMemory=false;break;
      case 'stamp':note.stat.mtime++;break;
      case 'file':file(note.path);break;
      case 'delete':emit('delete',note);break;
      case 'exclude':ai.index.allowed=p=>p!==note.path;break;
    }
    release(text);await flush();assert.deepEqual(w.list(),[],mode);
    if(['stamp','file','delete','exclude'].includes(mode))assert(w.active);
    else{assert(!w.active);assert.equal(events.size,0);assert.equal(changes.length,1)}
    w.stop();
  }
  {
    const {vault,start,emit,note,file,flush,reads}=setup(),w=start();
    let release;vault.read=async f=>{
      reads.push(f.path);
      if(f===note)return new Promise(resolve=>{release=resolve});
      if(f.path.endsWith('bad.md'))throw Error('unreadable');
      return f.path.endsWith('empty.md')?'':text;
    };
    emit('modify',note);
    for(const name of ['bad','empty','ok'])emit('modify',file(`a/b/${name}.md`));
    await flush();assert.deepEqual(reads,[note.path]);w.dismiss(note.path);release(text);await flush();
    assert.deepEqual(w.list().map(r=>r.path),['a/b/ok.md']);w.stop();
  }
  console.log('watch: scope, debounce, queue, confirmation, invalidation and teardown passed');
}
run().catch(error=>{console.error(error);process.exitCode=1});
