const assert = require('node:assert/strict');
const fs = require('node:fs');
class TFile {
  constructor(path) { this.path = path; this.stat = {size: 1}; }
}
const source = ['ai-insights', 'ai-linked'].map(name =>
  fs.readFileSync(require.resolve(`../src/${name}.js`), 'utf8')).join('\n');
const [list, check] = new Function('TFile', `${source}\nreturn [zInsightLinks,zInsightLinked];`)(TFile);
const files = new Map();
function file(path) {
  if (!files.has(path)) files.set(path, new TFile(path));
  return files.get(path);
}
const a = 'a.md', b = 'b.md', c = 'c.md', d = 'd.md';
const graph = {
  [a]: {[a]:1, [b]:2, [d]:1, 'secret.md':1, 'missing.md':1, 'big.md':1, 'zero.md':0},
  [b]: {'two.md':1}, [c]: {[a]:1}, [d]: {[a]:1}, 'secret.md': {[a]:1}
};
file('big.md').stat.size = 262145;
const cache = {resolvedLinks:graph, unresolvedLinks:{[a]:{'ghost.md':1}}};
const ai = {
  config:{enabled:true,allowVault:true,useMemory:true},
  index:{allowed:path => path !== 'secret.md'},
  app:{metadataCache:cache, vault:{getAbstractFileByPath:path => path === 'missing.md' ? null : file(path)}}
};
assert.deepEqual(list(ai,a), [
  {path:b,file:file(b),reason:'出链'}, {path:d,file:file(d),reason:'互链'}, {path:c,file:file(c),reason:'反链'}
]);
assert.deepEqual(list(ai,'secret.md'), []);
for (const path of [a,'secret.md','missing.md','two.md','ghost.md','big.md','zero.md']) {
  assert.equal(check(ai,a,path),'');
  assert.equal(check(ai,path,a),'');
}
const refs = {
  [a]:{embeds:[{link:'d#section'},{link:'b'}],links:[{link:'b'}]},
  [c]:{embeds:[{link:'a'}]}
};
cache.getFileCache = f => refs[f.path];
cache.getFirstLinkpathDest = name => file(name+'.md');
assert.equal(check(ai,a,b),'出链');
assert.equal(check(ai,a,d),'反链');
assert.equal(check(ai,a,c),'');
assert.deepEqual(list(ai,a).map(row => row.path), [b,d]);
delete graph[d][a];
assert.equal(check(ai,a,d),'');
cache.getFileCache = () => null;
for (let i=0;i<20;i++) graph[`back${i}.md`] = {[a]:1};
assert.equal(list(ai,a).length,12);
cache.resolvedLinks = new Proxy(graph,{ownKeys(){throw Error('unexpected graph scan');}});
assert.equal(check(ai,a,'back19.md'),'反链');
ai.config.allowVault = false;
assert.equal(check(ai,a,b),'');
assert.deepEqual(list(ai,a),[]);
ai.config.allowVault = true;
delete cache.resolvedLinks;
assert.deepEqual(list(ai,a),[]);
assert.equal(check(ai,a,b),'');
console.log('linked: passed');
