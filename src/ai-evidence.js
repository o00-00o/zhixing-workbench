// Local suggestions only: a diary entry can omit the subject.
function zInsightEvidence(text) {
  if (typeof text !== 'string') return [];

  const evidence = [];
  const lines = text.split(/\r\n?|\n/);
  let blockEnd = null;
  let excerptLevel = 0;
  let reported = false;

  const sensitive = /密码|口令|密钥|私钥|秘钥|令牌|验证码|账号|帐号|身份证|护照|银行卡|信用卡|住址|地址|电话|手机号码?|邮箱|微信号|隐私|机密|病历|病史|诊断|用药|性取向|宗教|政治|薪资|工资|收入|password|secret|token|api[-_]?key|sk-/i;
  const planned = /打算|计划|准备|将要|想要|希望|可能|也许|如果|假如|下周|周末|待会|稍后|未来|待办/;
  const actions = '(?:部署|安装|配置|搭建|设置|修复|排查|解决|编写|开发|研究|学习|测试|完成|创建|迁移|备份|升级|优化|调试)';
  const practice = new RegExp(`^我?(?:今天|最近|刚刚|终于|已经|曾经)?(?:在.{1,40})?${actions}(?:了|过).{1,70}$`, 'u');

  for (let i = 0; i < lines.length && evidence.length < 6; i++) {
    const raw = lines[i];
    const s = raw.trim();
    if (blockEnd) {
      if (blockEnd.test(s)) blockEnd = null;
      continue;
    }
    if (i === 0 && s === '---') { blockEnd = /^(?:---|\.\.\.)$/; continue; }
    const fence = s.match(/^(`{3,}|~{3,})/);
    if (fence) { blockEnd = new RegExp(`^${fence[1][0]}{${fence[1].length},}$`); continue; }
    if (s.startsWith('<!--') || s.startsWith('%%') || /^<(?:pre|code)\b/i.test(s)) {
      const end = s.startsWith('<!--') ? /-->/ : s.startsWith('%%') ? /%%/ : /<\/(?:pre|code)>/i;
      if (!end.test(s.slice(2))) blockEnd = end;
      continue;
    }
    if (!s) { if(reported==='body')reported=false; continue; }
    if (/^[“「『"]/.test(s) && !/[”」』"]/.test(s.slice(1))) { blockEnd = /[”」』"]/; continue; }
    const heading = s.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      if(!excerptLevel||level<=excerptLevel)excerptLevel = /摘录|引文|引用|转引|转述|示例|原文|语录|摘抄|模板|AI生成|AI回答/i.test(heading[2]) ? level : 0;
      reported = false;
      continue;
    }
    if (/(?:说|说道|写道|表示|提到|引用|转引|转述|摘录|摘抄|示例|原文|原话|台词)[：:]$/.test(s) || /^(?:摘录|摘抄|引用|转述|原文)$/.test(s)) { reported = true; continue; }
    if (reported) {reported='body';continue;}
    if (excerptLevel || /^ {4}|^ {0,3}\t/.test(raw) || s.length > 120) continue;
    const sentence = s.replace(/[。！!.]$/, '');
    if (!/^[\p{Script=Han}A-Za-z0-9 、，,]+$/u.test(sentence)) continue;
    const compact = sentence.replace(/ /g, '');
    if (s.startsWith('>') || /https?:\/\/|www\.|[\p{Script=Han}A-Za-z0-9_-]*\d{2,}/iu.test(compact) || sensitive.test(compact) || planned.test(compact)) continue;
    if (/^(?:他说|她说|他们|有人|朋友|同事|别人|用户|作者|据说|文中|原文|示例)/.test(compact) || /^(?:[\w-]+)\s*[:：=]/u.test(s)) continue;
    if (/同事|他人|朋友|转述|并未|没有|失败|是否|[吗呢]$/.test(compact))continue;
    if (practice.test(compact)) evidence.push({ line: i + 1, text: s });
  }
  return evidence;
}
