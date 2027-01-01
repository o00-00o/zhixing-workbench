// 自动写入只认完整单句。today 由调用方按北京时间提供，不读取设备时钟。
function zAutoEventIntent(text, today, askEnd=false) {
  if (typeof text !== 'string' || text.length > 100 || /[\r\n\u2028\u2029]/.test(text)) return null;
  const match = /^(?:我)?(今天|明天|后天|大后天|\d{4}-\d{2}-\d{2}|\d{4}年\d{1,2}月\d{1,2}日) *(上午|上|下午|晚上|早上)? *([^ 到至—-]+?) *(?:(?:到|至|-|—) *(上午|下午|晚上|早上)? *([^ ]+?) *)?((?:参加|主持|召开)?(?:项目|团队|部门)?(?:周会|例会|晨会|会议|评审会|复盘会)|开会|参加培训|参加面试|参加考试|体检|复诊|上课)[。.]?$/.exec(text.trim());
  if (!match) return null;
  const [, day, period, first, endPeriod, last, title] = match;
  const pad = n => String(n).padStart(2, '0');
  function validDate(value) {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  if (!validDate(today)) return null;
  const offset = ['今天', '明天', '后天', '大后天'].indexOf(day);
  let date = day.replace(/年(\d+)月(\d+)日/, (_, month, d) => `-${pad(month)}-${pad(d)}`);
  if (offset >= 0) {
    const base = new Date(today + 'T00:00:00Z');
    base.setUTCDate(base.getUTCDate() + offset);
    date = base.toISOString().slice(0, 10);
  }
  if (!validDate(date) || date < today) return null;

  function clock(token, part) {
    const colon = /^(\d{1,2})[:：]([0-5]\d)$/.exec(token);
    const m = colon || /^(\d{1,2}|[一二两三四五六七八九十]|十一|十二)点(半|[0-5]?\d分)?$/.exec(token);
    if (!m) return null;
    let hour = /^\d+$/.test(m[1]) ? Number(m[1]) :
      ['零','一','二','三','四','五','六','七','八','九','十','十一','十二'].indexOf(m[1].replace('两', '二'));
    const minute = m[2] === '半' ? 30 : parseInt(m[2] || '0', 10);
    if (part === '下午' || part === '晚上') {
      if (hour < (part === '下午' ? 1 : 6) || hour > (part === '下午' ? 6 : 11)) return null;
      hour += 12;
    } else if (part) {
      if (hour < 1 || hour > 11) return null;
    } else if (hour > 23 || (!colon && hour < 8)) return null;
    return `${pad(hour)}:${pad(minute)}`;
  }
  const start = clock(first, period);
  if(start && !last && askEnd)return {title,start:`${date}T${start}`,prefix:date+(period||'')+first};
  const end = clock(last, endPeriod || period);
  if (!start || !end || start >= end) return null;
  return {title, start: `${date}T${start}`, end: `${date}T${end}`};
}
