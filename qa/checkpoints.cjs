const assert=require('node:assert/strict');
const {test}=require('node:test');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/ai-checkpoints.js'),'utf8');
const open=new Function(source+'\nreturn zInsightCheckpoints;')();
const digest=n=>n.toString(16).padStart(64,'0');
function storage(){
  const data=new Map();
  return {
    data,
    loadLocalStorage(key){return data.get(key)},
    saveLocalStorage(key,value){data.set(key,JSON.parse(JSON.stringify(value)))}
  };
}
test('默认不写入，关闭清空，旧实例不能重新开启',()=>{
  const app=storage(),first=open(app),id=digest(10);
  assert.equal(first.enabled,false);
  first.commit([id]);assert.equal(app.data.size,0);
  first.setEnabled(true);first.commit([id]);
  const other=open(app);assert.ok(other.has(id));
  other.setEnabled(false);assert.equal(other.has(id),false);
  app.saveLocalStorage=()=>assert.fail('关闭后不应写入');
  first.commit([digest(11)]);
  assert.equal(first.enabled,false);assert.equal(first.has(id),false);
  assert.deepEqual([...app.data.values()],[{enabled:false,ids:[]}]);
});
test('合并最新记录，去重后保留最近 2000 个摘要',()=>{
  const app=storage(),first=open(app);
  first.setEnabled(true);const other=open(app);
  first.commit(Array.from({length:2000},(_,i)=>digest(i)));
  other.commit([digest(0),digest(2000),digest(10).toUpperCase()]);
  const current=open(app);
  assert.ok(current.has(digest(0))&&current.has(digest(2000))&&current.has(digest(10)));
  assert.equal(current.has(digest(1)),false);
  assert.equal([...app.data.values()][0].ids.length,2000);
});
test('不写入路径、正文或无效摘要，批次失败不部分保存',()=>{
  const app=storage(),c=open(app);c.setEnabled(true);
  for(const bad of ['notes/private.md','正文','a'.repeat(63),'g'.repeat(64),'b'.repeat(65),{path:'private.md'}]){
    assert.throws(()=>c.commit([digest(1),bad]));
  }
  assert.deepEqual([...app.data.values()],[{enabled:true,ids:[]}]);
});
test('读取、写入及回读校验失败时抛错，不更新内存',()=>{
  const app=storage(),c=open(app);c.setEnabled(true);
  app.saveLocalStorage=()=>{};
  assert.throws(()=>c.commit([digest(1)]));assert.equal(c.has(digest(1)),false);
  app.saveLocalStorage=()=>{throw Error('quota')};
  assert.throws(()=>c.setEnabled(false),/quota/);assert.ok(c.enabled);
  app.loadLocalStorage=()=>{throw Error('read')};
  assert.throws(()=>c.commit([digest(1)]),/read/);
  app.loadLocalStorage=()=>({enabled:true,ids:['notes/private.md']});
  assert.throws(()=>open(app));
});
