const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/ai-event-intent.js'), 'utf8');
const parse = new Function(`${source}\nreturn zAutoEventIntent;`)();
const today = '2028-02-28';
let count = 0;
function accept(text, title, day, first, last, base = today) {
  assert.deepEqual(parse(text, base), {title, start: `${day}T${first}`, end: `${day}T${last}`}, text);
  count++;
}
function reject(text, base = today) {
  assert.equal(parse(text, base), null, `${base}: ${text}`);
  count++;
}
for (const part of ['上午', '上', '']) {
  accept(`明天${part}10点到11点参加周会`, '参加周会', '2028-02-29', '10:00', '11:00');
}
accept('明天10:00-11:00开会', '开会', '2028-02-29', '10:00', '11:00');
accept('后天下午三点到四点参加项目周会', '参加项目周会', '2028-03-01', '15:00', '16:00');
accept('我今天 早上 八点半 至 九点05分 体检。', '体检', today, '08:30', '09:05');
accept('明天晚上七点到晚上九点上课', '上课', '2029-01-01', '19:00', '21:00', '2028-12-31');
accept('2029年1月3日下午两点到三点半参加面试', '参加面试', '2029-01-03', '14:00', '15:30');
accept('2028-02-28 14：00—14：30主持团队例会', '主持团队例会', today, '14:00', '14:30');
accept('今天上午十点至下午一点参加培训', '参加培训', today, '10:00', '13:00');
const statement = '明天上午10点到11点参加周会';
for (const prefix of ['不', '取消', '或许', '讨论一下', '如果', '我想', '老板', '小明说', '她说：', '帮他安排', '改到', '提醒我', '每周', '示例：', '>', '昨天开会，', '查一下']) reject(prefix + statement);
for (const suffix of ['吗', '？', '?', '吧', '可能', '待定', '改到后天', '取消', '不用记', '记得提前提醒', '并发邮件', '和培训', '，下午再开会', '。' + statement, '\n' + statement, '每周重复', '（线上）']) reject(statement + suffix);
for (const task of ['不参加周会', '可能开会', '讨论开会', '帮朋友开会', '张三开会', '他说参加周会', '取消会议', '提醒开会', '参加周会并复诊', '参加周会或开会', '写代码', '参加', '', '“开会”']) reject('明天10点到11点' + task);
for (const time of ['10点', '', '到11点', '上午到下午', '10点左右到11点', '10点到11点半左右', '十一点到十点', '10点到10点', '24:00-25:00', '23:00-24:00', '9:60-10:00', '9:00-10:70', '9:0-10:00', '9点60分到10点', '下午13点到14点', '上午十二点到一点', '晚上十点到两点', '23:00-01:00', '23点到后天1点', '三点到四点', '10点到11点到12点', '10点到11点、13点到14点', '上周10点到11点']) reject('明天' + time + '开会');
for (const day of ['昨天', '每周一', '周三', '下次', '', '2028-02-27', '2028-02-30', '2029年2月29日', '2028-13-01', '2028-02-00']) reject(day + '10:00-11:00开会');
for (const base of ['2027-02-29', '2028-2-28', '9999-12-31', '', null, 123]) reject(statement, base);
for (const text of [null, 123, {}, '', `「${statement}」`, '明天\n10点到11点开会']) reject(text);
console.log(`event intent: ${count} checks passed`);
