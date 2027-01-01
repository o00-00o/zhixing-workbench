const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '../src/ai-evidence.js'), 'utf8');
const zInsightEvidence = new Function(`${source}\nreturn zInsightEvidence;`)();

assert.deepEqual(zInsightEvidence([
  '今天在 NAS 上部署了一个新的 Docker 容器。',
  '研究了一下反向代理和域名配置。',
  '终于解决了容器之间的网络通信问题。',
  '我在家里的 NAS 上配置了反向代理。',
].join('\n')), [
  { line: 1, text: '今天在 NAS 上部署了一个新的 Docker 容器。' },
  { line: 2, text: '研究了一下反向代理和域名配置。' },
  { line: 3, text: '终于解决了容器之间的网络通信问题。' },
  { line: 4, text: '我在家里的 NAS 上配置了反向代理。' },
]);

assert.deepEqual(zInsightEvidence([
  '计划明天在 NAS 上部署一个容器。',
  '朋友今天在 NAS 上部署了一个容器。',
  '> 今天在 NAS 上部署了一个新的 Docker 容器。',
  '```js',
  '我今天部署了一个容器。',
  '```',
  'https://example.com',
  '我更新了 api_key 并完成部署。',
  '我在 NAS 上配置了反向代理。',
].join('\n')), [{ line: 9, text: '我在 NAS 上配置了反向代理。' }]);

assert.deepEqual(zInsightEvidence('# 摘录\n我今天在 NAS 上部署了一个容器。\n# 自己做的\n我研究了一下容器网络。'), [{ line: 4, text: '我研究了一下容器网络。' }]);
assert.deepEqual(zInsightEvidence(Array.from({ length: 9 }, (_, i) => `我在 NAS 上配置了容器${String.fromCharCode(65 + i)}`).join('\n')).length, 6);
assert.deepEqual(zInsightEvidence(null), []);
for(const sample of ['# 模板\n我部署了容器。','# 引用\n## 摘录\n## 原则\n我部署了容器。','同事说：\n\n我部署了容器。','我在公司听同事说他部署了容器。','我部署了容器吗','我部署了容器但失败了。'])assert.deepEqual(zInsightEvidence(sample),[],sample);
console.log('evidence tests passed');
