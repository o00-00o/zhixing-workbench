// Keep only standalone statements. Never shorten a sentence or remove negation.
function zNoteClues(text) {
  const clues = [];
  const lines = text.split(/\r\n?|\n/);
  const preference = /^我(?:平时|通常|一直|一向|一般)?(?:更|最|比较|很|特别|不太|不|并不|从不)?(?:喜欢|偏好|偏爱|习惯于?|倾向于|讨厌|反感)(.+)$/u;
  const statements = [
    ['interest', /^我(?:一直)?对(.+?)(?:非常|特别|很|比较)?(?:感兴趣|有兴趣)$/],
    ['interest', /^我的(?:兴趣|爱好)(?:是|包括)(.+)$/],
    ['experience', /^我(?:曾经|曾|以前)?(?:完成|参加|参与|学习|负责|从事|担任|做|去|经历|开发|组织|获得)过(.+)$/],
    ['experience', /^我(?:曾经|曾|以前)(?:完成|参加|参与|学习|负责|从事|担任|开发|组织|获得)了?(.+)$/],
    ['goal', /^我的(?:长期|人生|职业|学习)?目标是(.+)$/],
  ];
  const temporary = /今[早晚夜天日]|明[天早晚日]|昨[天晚日]|后天|最近|暂时|临时|目前|现在|这[次回阵几段周月天晚]|本[次周月]|当下|眼下|偶尔|可能|也许|好像|似乎|如果|假如|[吗么呢]$/;
  const uncertain = /[不没]|未(?!来)|从无|毫无|并非|无意|打算|计划|短期|下周|周末|待会|一会儿|稍后|[，,]|转述|转引|引用|摘录|原话|台词|据说|是否|假设/;
  const sensitive = /密码|口令|密钥|私钥|秘钥|令牌|验证码|账号|帐号|身份证|护照|银行卡|信用卡|住址|地址|电话|手机号码?|邮箱|微信号|隐私|机密|病历|病史|诊断|用药|性取向|宗教|政治|薪资|工资|收入|\d{5}|password|secret|token|api[-_]?key|sk-/i;
  let blockEnd = null;
  let reported = null;
  let excerptLevel = 0;
  for (let i = 0; i < lines.length && clues.length < 8; i++) {
    const raw = lines[i];
    const s = raw.trim();
    if (blockEnd) {
      if (blockEnd.test(s)) blockEnd = null;
      continue;
    }
    if (!i && s === '---') {
      blockEnd = /^(?:---|\.\.\.)$/;
      continue;
    }
    const fence = s.match(/^(`{3,}|~{3,})/);
    if (fence) {
      blockEnd = new RegExp(`^${fence[1][0]}{${fence[1].length},}$`);
      continue;
    }
    if (s.startsWith('<!--') || s.startsWith('%%') || /^<(?:pre|code)\b/i.test(s)) {
      const end = s.startsWith('<!--') ? /-->/ : s.startsWith('%%') ? /%%/ : /<\/(?:pre|code)>/i;
      if (!end.test(s.slice(2))) blockEnd = end;
      continue;
    }
    if (!s) {
      if (reported === 'body') reported = null;
      continue;
    }
    if (/^[“「『"]/.test(s) && !/[”」』"]/.test(s.slice(1))) {
      blockEnd = /[”」』"]/;
      continue;
    }
    const heading = s.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      if (!excerptLevel || level <= excerptLevel) {
        excerptLevel = /摘录|引文|引用|转引|转述|示例|原文|语录|摘抄/.test(heading[2]) ? level : 0;
      }
      reported = null;
      continue;
    }
    if (/(?:说|说道|写道|表示|提到|引用|转引|转述|摘录|摘抄|示例|原文|原话|台词)[：:]$/.test(s) || /^(?:摘录|摘抄|引用|转述|原文)$/.test(s)) {
      reported = 'intro';
      continue;
    }
    if (reported) { reported = 'body'; continue; }
    if (excerptLevel || /^(?: {4}| {0,3}\t)/.test(raw) || s.length > 120) continue;
    const sentence = s.replace(/[。！!.]$/, '');
    if (!/^[\p{Script=Han}A-Za-z0-9 、，,]+$/u.test(sentence)) continue;
    const compact = sentence.replace(/ /g, '');
    if (temporary.test(compact) || sensitive.test(compact) || /[，,].*(?:说|原话|转述|引用|台词)/.test(compact)) continue;
    const match = preference.exec(sentence);
    if (match) {
      if (/曾经|以前/.test(compact) || !/[\p{Script=Han}A-Za-z0-9]/u.test(match[1]) || /^(?:的|了|过|吗|呢|于$)|[，,、]$/.test(match[1].trim())) continue;
      clues.push({line: i + 1, text: s});
      continue;
    }
    if (uncertain.test(compact)) continue;
    for (const [kind, pattern] of statements) {
      const result = pattern.exec(compact);
      if (!result || /^(?:的|了|过|、)|[、的]$/.test(result[1])) continue;
      if (kind !== 'experience' && /曾经|以前/.test(compact)) continue;
      clues.push({line: i + 1, text: s, kind});
      break;
    }
  }
  return clues;
}
