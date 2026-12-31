/** Single iCalendar resource. Times use fixed UTC+8; alarm is minutes before event start or null. */
class ZIcal {
  static check(ok) {
    if (!ok) throw new Error('日历格式无效或不支持安全编辑');
  }

  static text(value) {
    this.check(typeof value === 'string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value));
    return value.replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
  }

  static fold(line) {
    let bytes = 0, out = '';
    for (const c of line) {
      const n = c.codePointAt(0);
      const size = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
      if (bytes + size > 75) { out += '\r\n '; bytes = 1; }
      out += c;
      bytes += size;
    }
    return out;
  }

  static shift(local, minutes) {
    const date = new Date(local + (local.length === 10 ? 'T00:00:00Z' : ':00Z'));
    this.check(Number.isFinite(date.getTime()) && date.toISOString().slice(0, local.length) === local);
    return new Date(date.getTime() + minutes * 60000).toISOString().slice(0, local.length);
  }

  static date(prop) {
    if (!prop) return '';
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)([0-5]\d)(Z|\+08:?00)?)?$/i.exec(prop.value);
    this.check(m);
    const day = `${m[1]}-${m[2]}-${m[3]}`;
    if (!m[4]) {
      this.check(/^(;VALUE=DATE)?$/i.test(prop.params));
      return this.shift(day, 0);
    }
    const params = prop.params.toUpperCase().replace(';VALUE=DATE-TIME', '');
    this.check(!params || (!m[7] && /^;TZID=(?:"ASIA\/SHANGHAI"|ASIA\/SHANGHAI|UTC|ETC\/UTC)$/.test(params)));
    const utc = /Z$/i.test(m[0]) || params.endsWith('UTC');
    return this.shift(`${day}T${m[4]}:${m[5]}`, utc ? 480 : 0);
  }

  static parse(ics) { return this.inspect(ics).item; }

  static inspect(ics) {
    const lines = ics.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter(Boolean);
    const props = new Map(), stack = [], alarms = [];
    let kind, endIndex, readonly = false, deleteRestricted = false;
    const unique = new Set('UID SUMMARY DESCRIPTION LOCATION DTSTART DTEND DUE STATUS COMPLETED PERCENT-COMPLETE DTSTAMP LAST-MODIFIED'.split(' '));
    for (const [index, line] of lines.entries()) {
      const match = /^([A-Z0-9-]+)(;(?:[^:"]|"[^"]*")*)?:(.*)$/is.exec(line);
      this.check(match);
      const key = match[1].toUpperCase(), params = match[2] || '', value = match[3];
      const name = value.toUpperCase();
      if (key === 'BEGIN' || key === 'END') {
        this.check(!params && /^[A-Z0-9-]+$/.test(name));
        if (key === 'END') {
          this.check(stack.pop() === name);
          if (name === 'VEVENT' || name === 'VTODO') endIndex = index;
          if (name === 'VALARM') alarms[alarms.length - 1].end = index;
          if (!stack.length) this.check(index === lines.length - 1);
        } else {
          if (!stack.length) this.check(name === 'VCALENDAR');
          else if (stack.length === 1) {
            if (name !== 'VTIMEZONE') {
              this.check(!kind && (name === 'VEVENT' || name === 'VTODO'));
              kind = name === 'VEVENT' ? 'event' : 'todo';
            }
          } else if (stack[1] !== 'VTIMEZONE') {
            this.check(stack.length === 2 && name === 'VALARM');
            alarms.push({ start: index });
          } else this.check(stack.length === 2 && ['DAYLIGHT', 'STANDARD'].includes(name));
          stack.push(name);
        }
        continue;
      }
      this.check(stack.length);
      if (stack.length === 1 && key === 'METHOD') deleteRestricted = true;
      if (stack.length === 1 && (key === 'METHOD' || (key === 'CALSCALE' && name !== 'GREGORIAN'))) readonly = true;
      if (stack.length !== 2 || stack[1] === 'VTIMEZONE') continue;
      if (/^(RRULE|RDATE|EXDATE|EXRULE|RECURRENCE-ID|ATTENDEE|ORGANIZER|REQUEST-STATUS)$/.test(key)) deleteRestricted = true;
      if (deleteRestricted || key === 'DURATION') readonly = true;
      if (unique.has(key)) {
        if (props.has(key)) { readonly = true; if (key === 'UID') deleteRestricted = true; }
        if (params && !['DTSTART', 'DTEND', 'DUE'].includes(key) &&
          !(['SUMMARY', 'DESCRIPTION', 'LOCATION'].includes(key) && /^(;LANGUAGE=[\w-]+|;VALUE=TEXT)+$/i.test(params))) readonly = true;
        props.set(key, { index, params, value });
      }
    }
    this.check(!stack.length && kind && endIndex);
    const raw = key => props.get(key)?.value ?? '';
    const text = key => raw(key).replace(/\\([nN\\;,])/g, (_, c) => /[nN]/.test(c) ? '\n' : c);
    const uid = text('UID');
    this.check(uid.trim() && !/[\r\n]/.test(uid));
    const status = raw('STATUS').toUpperCase(), percent = raw('PERCENT-COMPLETE');
    let start = '', end = '', due = '', alarm = null, done = false;
    if (kind === 'event') {
      start = this.date(props.get('DTSTART'));
      this.check(start);
      end = this.date(props.get('DTEND'));
      if (!end && start.length === 10) end = this.shift(start, 1440);
      if (!end || end.length !== start.length || end <= start || !['', 'CONFIRMED'].includes(status) ||
        props.has('DUE') || props.has('COMPLETED') || props.has('PERCENT-COMPLETE')) readonly = true;
    } else {
      const deadline = this.date(props.get('DUE'));
      due = deadline.slice(0, 10);
      done = status === 'COMPLETED' || props.has('COMPLETED') || percent === '100';
      if (deadline.length > 10 || props.has('DTSTART') || props.has('DTEND') ||
        !['', 'NEEDS-ACTION', 'COMPLETED'].includes(status) || (done && status === 'NEEDS-ACTION') ||
        (props.has('PERCENT-COMPLETE') && percent !== (done ? '100' : '0')) ||
        (props.has('COMPLETED') && !/^\d{8}T\d{6}Z$/i.test(raw('COMPLETED')))) readonly = true;
    }
    if (alarms.length) {
      const a = alarms[0], body = lines.slice(a.start + 1, a.end);
      const triggers = body.filter(l => /^TRIGGER[;:]/i.test(l));
      const t = /^TRIGGER(?:;RELATED=START)?:(-?)P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(0+)S)?)?$/i.exec(triggers[0]);
      const minutes = t && (Number(t[2] || 0) * 1440 + Number(t[3] || 0) * 60 + Number(t[4] || 0));
      if (kind !== 'event' || alarms.length !== 1 || triggers.length !== 1 || !t || !/\d/.test(t[0]) ||
        (!t[1] && minutes) || !Number.isSafeInteger(minutes) || !body.some(l => /^ACTION:DISPLAY$/i.test(l)) ||
        body.some(l => /^(REPEAT|DURATION)[;:]/i.test(l))) readonly = true;
      else {
        alarm = minutes;
        a.trigger = a.start + 1 + body.indexOf(triggers[0]);
      }
    }
    return { lines, props, endIndex, deleteRestricted, reminder: alarms[0], item: { uid, kind, title: text('SUMMARY'), start, end, due,
      done, notes: text('DESCRIPTION'), location: text('LOCATION'), readonly, alarm } };
  }

  /** Pass originalIcs on edits. Only changed fields are replaced; omitted fields retain their values. */
  static encode(item, originalIcs = '') {
    const source = originalIcs ? this.inspect(originalIcs) : null;
    const old = source?.item;
    const data = { title: '', notes: '', location: '', due: '', alarm: null, done: false, ...old, ...item };
    const { kind, uid, start, end, due, alarm, done } = data;
    this.check(!data.readonly && !old?.readonly && (!old || (uid === old.uid && kind === old.kind)));
    this.check(['event', 'todo'].includes(kind) && typeof uid === 'string' && uid.trim() && !/[\r\n]/.test(uid));
    const component = kind === 'event' ? 'VEVENT' : 'VTODO';
    const lines = source?.lines || ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zhixing//iCalendar//CN',
      'BEGIN:' + component, 'UID:' + this.text(uid), 'END:' + component, 'END:VCALENDAR'];
    const additions = [];
    const put = (key, line) => {
      const prop = source?.props.get(key);
      if (prop) lines[prop.index] = line;
      else if (line) additions.push(line);
    };
    const compact = value => value.replace(/[-:]/g, '');
    const stamp = compact(new Date().toISOString().slice(0, 19)) + 'Z';
    put('DTSTAMP', 'DTSTAMP:' + stamp);
    if (source?.props.has('LAST-MODIFIED')) put('LAST-MODIFIED', 'LAST-MODIFIED:' + stamp);
    for (const [field, key] of [['title', 'SUMMARY'], ['notes', 'DESCRIPTION'], ['location', 'LOCATION']]) {
      if (old && data[field] === old[field]) continue;
      const escaped = this.text(data[field]);
      put(key, escaped ? key + (source?.props.get(key)?.params || '') + ':' + escaped : '');
    }
    const writeDate = (key, value) => {
      this.check(typeof value === 'string' && /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(value));
      const day = value.length === 10;
      const date = this.shift(value, day ? 0 : -480);
      put(key, day ? `${key};VALUE=DATE:${compact(date)}` : `${key}:${compact(date)}00Z`);
    };
    if (kind === 'event') {
      this.check(start && end && start.length === end.length && end > start && !due && !done);
      if (start !== old?.start) writeDate('DTSTART', start);
      if (end !== old?.end || (start !== old?.start && !source?.props.has('DTEND'))) writeDate('DTEND', end);
      if (alarm !== (old?.alarm ?? null)) {
        const a = source?.reminder;
        if (alarm === null) lines.fill('', a.start, a.end + 1);
        else {
          this.check(Number.isSafeInteger(alarm) && alarm >= 0);
          const trigger = `TRIGGER:-PT${alarm}M`;
          if (a) lines[a.trigger] = trigger;
          else additions.push('BEGIN:VALARM', 'ACTION:DISPLAY', trigger, 'DESCRIPTION:提醒', 'END:VALARM');
        }
      }
    } else {
      this.check(!start && !end && alarm === null && typeof done === 'boolean' && typeof due === 'string' && (!due || due.length === 10));
      if (due !== old?.due) {
        if (due) writeDate('DUE', due);
        else put('DUE', '');
      }
      if (done !== old?.done) {
        put('STATUS', done ? 'STATUS:COMPLETED' : 'STATUS:NEEDS-ACTION');
        put('PERCENT-COMPLETE', done ? 'PERCENT-COMPLETE:100' : 'PERCENT-COMPLETE:0');
        put('COMPLETED', done ? 'COMPLETED:' + stamp : '');
      }
    }
    lines.splice(source?.reminder?.start ?? source?.endIndex ?? 5, 0, ...additions);
    return lines.filter(Boolean).map(line => this.fold(line)).join('\r\n') + '\r\n';
  }
}
