const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/ai-clues.js'), 'utf8');
const clues = new Function(`${source}\nreturn zNoteClues;`)();

const note = '# 日记\r\n  我喜欢上午写方案。  \r\n\r\n我不喜欢晚上开会。\r\n我更偏好用 Markdown 写作';
assert.deepEqual(clues(note), [
  {line: 2, text: '我喜欢上午写方案。'},
  {line: 4, text: '我不喜欢晚上开会。'},
  {line: 5, text: '我更偏好用 Markdown 写作'},
]);
const typed = [
  {line: 2, text: '我对摄影感兴趣。', kind: 'interest'},
  {line: 3, text: '我曾经完成过摄影课程。', kind: 'experience'},
  {line: 4, text: '我的目标是拍摄一部短片。', kind: 'goal'},
  {line: 5, text: '我对 Python 很有兴趣！', kind: 'interest'},
  {line: 6, text: '我参加过摄影比赛。', kind: 'experience'},
  {line: 7, text: '我的长期目标是成为摄影师。', kind: 'goal'},
  {line: 8, text: '我的目标是未来三年拍摄一部短片。', kind: 'goal'},
];
assert.deepEqual(clues(['# 日记', ...typed.map(item => item.text), '我喜欢阅读。'].join('\r\n')),
  [...typed, {line: 9, text: '我喜欢阅读。'}]);
assert.deepEqual(clues('## 摘录\n\n我对摄影感兴趣。\n### 例子\n我的目标是拍摄一部短片。\n## 自述\n我参加过摄影比赛。'),
  [{line: 7, text: '我参加过摄影比赛。', kind: 'experience'}]);
const excluded = [
  '', '> 我喜欢阅读。', '“我喜欢阅读。”', '他说我喜欢阅读。', '同事说：\n我喜欢阅读。',
  '---\ntitle: |\n  我喜欢阅读。\n---', '偏好:: 我喜欢阅读。', '![[我喜欢阅读。]]',
  '我喜欢![[相册]]', '我喜欢`代码`', '    我喜欢阅读。', '````md\n```\n我喜欢阅读。\n````',
  '~~~\n我喜欢阅读。\n~~~', '%%\n我喜欢阅读。\n%%', '<!--\n我喜欢阅读。\n-->',
  '我喜欢今天的天气。', '我暂时喜欢阅读。', '我喜欢这次的安排。', '我喜欢阅读吗？',
  '我喜欢阅读。密码另存。', '我喜欢把密码写在纸上。', '我偏好用邮箱登录。', '我喜欢拨打13800000000。',
  '我喜欢。', '我习惯于。', '我喜欢的书', '我打算阅读。', '他喜欢阅读。', '我喜欢阅读，这是他的原话。',
  '我对摄影不感兴趣。', '我对摄影没有兴趣。', '我曾经没有完成过摄影课程。', '我的目标不是拍摄短片。',
  '我的目标是不拍短片。', '我曾经完成过摄影课程吗？', '我对摄影感兴趣，这是他的原话。',
  '老师写道：\n我曾经完成过摄影课程。', '转引：\n\n我对摄影感兴趣。', '摘录：\n我的目标是拍摄一部短片。',
  '我的目标是明天拍完短片。', '我的目标是临时拍一部短片。', '我最近对摄影感兴趣。', '我计划拍摄短片。',
  '我的目标是。', '我曾经完成过。', '我对感兴趣。', '我的目标是提高工资。',
  ...typed.flatMap(({text}) => [`> ${text}`, `「${text}」`, `\`${text}\``, `\`\`\`md\n${text}\n\`\`\``, `    ${text}`]),
];
for (const text of excluded) assert.deepEqual(clues(text), [], text);
const many = Array.from({length: 10}, (_, i) => `我习惯于每天阅读${i + 1}分钟。`);
assert.deepEqual(clues(many.join('\n')), many.slice(0, 8).map((text, i) => ({line: i + 1, text})));
console.log(`clues: preferences, ${typed.length} typed statements, ${excluded.length} exclusions and 8-item limit passed`);
