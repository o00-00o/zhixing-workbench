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
const excluded = [
  '', '> 我喜欢阅读。', '“我喜欢阅读。”', '他说我喜欢阅读。', '同事说：\n我喜欢阅读。',
  '---\ntitle: |\n  我喜欢阅读。\n---', '偏好:: 我喜欢阅读。', '![[我喜欢阅读。]]',
  '我喜欢![[相册]]', '我喜欢`代码`', '    我喜欢阅读。', '````md\n```\n我喜欢阅读。\n````',
  '~~~\n我喜欢阅读。\n~~~', '%%\n我喜欢阅读。\n%%', '<!--\n我喜欢阅读。\n-->',
  '我喜欢今天的天气。', '我暂时喜欢阅读。', '我喜欢这次的安排。', '我喜欢阅读吗？',
  '我喜欢阅读。密码另存。', '我喜欢把密码写在纸上。', '我偏好用邮箱登录。', '我喜欢拨打13800000000。',
  '我喜欢。', '我习惯于。', '我喜欢的书', '我打算阅读。', '他喜欢阅读。', '我喜欢阅读，这是他的原话。',
];
for (const text of excluded) assert.deepEqual(clues(text), [], text);
const many = Array.from({length: 10}, (_, i) => `我习惯于每天阅读${i + 1}分钟。`);
assert.deepEqual(clues(many.join('\n')), many.slice(0, 8).map((text, i) => ({line: i + 1, text})));
console.log(`clues: line numbers, negation, ${excluded.length} exclusions and 8-item limit passed`);
