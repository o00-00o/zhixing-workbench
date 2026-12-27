// requestUrl 不保证暴露最终地址。只配置可信且无跳转的入口。
class ZDav {
  #request;
  #auth;
  #httpOrigin;

  static error(message, status = 0) {
    return Object.assign(new Error(message), { status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0 });
  }

  constructor(requestUrl, user, password, httpOrigin='') {
    if (typeof requestUrl !== 'function' || typeof user !== 'string' || !user || /[:\r\n]/.test(user) || typeof password !== 'string' || !password) {
      throw ZDav.error('请检查日历连接配置和登录凭据');
    }
    this.#request = requestUrl;
    this.#httpOrigin = httpOrigin;
    const bytes = new TextEncoder().encode(`${user}:${password}`);
    this.#auth = 'Basic ' + btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
  }

  static #url(raw, base) {
    try {
      if (typeof raw !== 'string' || !raw || /[\x00-\x20\x7f\\?#]/.test(raw)) throw Error();
      const absolute = /^https?:\/\/([^/]+)/i.exec(raw);
      if (absolute ? absolute[1].includes('@') : !base || /^(?:\/\/|[a-z][\w+.-]*:)/i.test(raw)) throw Error();
      // 在 URL 构造器消除点段之前检查；不接受二次编码、路径参数或编码分隔符。
      const path = absolute ? raw.slice(absolute[0].length) : raw;
      if (path.includes('//')) throw Error();
      for (const part of path.split('/')) {
        const value = decodeURIComponent(part);
        if (/^[.]{1,2}$|[\x00-\x1f\x7f%/\\;?#]/.test(value) || value !== value.trim()) throw Error();
      }
      const url = new URL(raw, base);
      if (url.username || url.password) throw Error();
      if (url.protocol === 'http:') {
        const host=url.hostname;
        if (!/^(?:10\.\d+|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d+\.\d+$/.test(host)) throw Error();
        if (absolute && absolute[1].split(':')[0]!==host) throw Error();
      } else if(url.protocol!=='https:') throw Error();
      return url.href;
    } catch {
      throw ZDav.error('地址无效，请使用 HTTPS 或局域网私有 IPv4 的 HTTP 地址');
    }
  }

  static collection(url,allowHttp=false) {
    const href = ZDav.#url(url);
    if(href.startsWith('http:')&&allowHttp!==true)throw ZDav.error('HTTP 不加密，请先确认局域网风险');
    return href.endsWith('/') ? href : href + '/';
  }

  static #resource(raw, collectionURL) {
    const base = ZDav.collection(collectionURL,true);
    const href = ZDav.#url(raw, base);
    const name = href.slice(base.length);
    if (!href.startsWith(base) || !name || name.includes('/')) throw ZDav.error('资源不属于指定日历集合');
    return href;
  }

  static #etag(value) {
    if (typeof value !== 'string' || !/^"[\x21\x23-\x7e]+"$/.test(value)) throw ZDav.error('缺少有效的强版本标识，请重新拉取');
    return value;
  }

  async #send(method, url, headers, body) {
    const target=new URL(url);
    if(target.protocol==='http:'&&target.origin!==this.#httpOrigin)throw ZDav.error('未授权此 HTTP 服务器');
    let response;
    try {
      response = await this.#request({ method, url, throw: false, headers: { ...headers, Authorization: this.#auth }, ...(body === undefined ? {} : { body }) });
    } catch (error) {
      throw ZDav.error('日历请求失败，请检查网络、证书和登录凭据', error?.status);
    }
    const status = response?.status;
    const allowed = ['REPORT','PROPFIND'].includes(method) ? [207] : method === 'PUT' ? [200, 201, 204] : [200, 204];
    if (!allowed.includes(status)) {
      throw ZDav.error(status === 412 ? '远端版本已变更，请重新拉取' : '日历服务器未成功处理请求', status);
    }
    return response;
  }

  async put(href, ics, etag, collectionURL) {
    const url = ZDav.#resource(href, collectionURL);
    if (typeof ics !== 'string' || !ics.trim()) throw ZDav.error('日历内容不能为空');
    const condition = etag === '' ? { 'If-None-Match': '*' } : { 'If-Match': ZDav.#etag(etag) };
    await this.#send('PUT', url, { ...condition, 'Content-Type': 'text/calendar; charset=utf-8' }, ics);
  }

  async remove(href, etag, collectionURL) {
    await this.#send('DELETE', ZDav.#resource(href, collectionURL), { 'If-Match': ZDav.#etag(etag) });
  }

  async probe(url) {
    await this.pull(url);
  }

  async info(url) {
    const base=ZDav.collection(url,true);
    const body=`<d:propfind xmlns:d="DAV:" xmlns:a="http://apple.com/ns/ical/"><d:prop><d:displayname/><a:calendar-color/></d:prop></d:propfind>`;
    const response=await this.#send('PROPFIND',base,{Depth:'0','Content-Type':'application/xml; charset=utf-8'},body);
    const text=response.text;
    if(typeof text!=='string'||text.length>65536||/<!DOCTYPE|\uFFFD/i.test(text))throw ZDav.error('日历属性响应格式错误');
    const doc=new DOMParser().parseFromString(text,'application/xml');
    const root=doc.documentElement;
    if(root.namespaceURI!=='DAV:'||root.localName!=='multistatus'||doc.querySelector('parsererror'))throw ZDav.error('日历属性响应格式错误');
    const child=(el,key,ns)=>[...(el?.children||[])].find(c=>c.localName===key&&(!ns||c.namespaceURI===ns));
    for(const node of [...root.children]){
      if(node.namespaceURI!=='DAV:'||node.localName!=='response')continue;
      for(const part of [...node.children]){
        if(part.namespaceURI!=='DAV:'||part.localName!=='propstat')continue;
        if(!/^HTTP\/\S+ 200(?:\s|$)/.test(child(part,'status','DAV:')?.textContent.trim()||''))continue;
        const prop=child(part,'prop','DAV:');if(!prop)continue;
        const color=child(prop,'calendar-color')?.textContent.trim();
        const name=child(prop,'displayname','DAV:')?.textContent.trim();
        if(color||name)return {color:color||'',name:name||''};
      }
    }
    return {color:'',name:''};
  }

  async discover(entry) {
    const base=ZDav.collection(entry,true),origin=new URL(base).origin;
    const DAV='DAV:',CAL='urn:ietf:params:xml:ns:caldav';
    const child=(el,key,ns=DAV)=>[...(el?.children||[])].find(c=>c.namespaceURI===ns&&c.localName===key);
    const resolve=(raw,from)=>{
      const url=ZDav.#url(raw,from);
      if(new URL(url).origin!==origin)throw ZDav.error('发现了跨服务器的日历地址，已停止');
      return url;
    };
    const find=async(url,depth)=>{
      const body=`<d:propfind xmlns:d="DAV:" xmlns:c="${CAL}" xmlns:a="http://apple.com/ns/ical/"><d:prop><d:current-user-principal/><c:calendar-home-set/><d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/></d:prop></d:propfind>`;
      const response=await this.#send('PROPFIND',url,{Depth:String(depth),'Content-Type':'application/xml; charset=utf-8'},body);
      const text=response.text;
      if(typeof text!=='string'||text.length>2097152||/<!DOCTYPE|\uFFFD/i.test(text))throw ZDav.error('发现响应过大或格式错误');
      const doc=new DOMParser().parseFromString(text,'application/xml');
      const root=doc.documentElement;
      if(root.namespaceURI!==DAV||root.localName!=='multistatus'||doc.querySelector('parsererror'))throw ZDav.error('未收到有效 CalDAV 响应');
      const rows=[];
      for(const node of root.children){
        if(node.namespaceURI!==DAV||node.localName!=='response')continue;
        const props=[];
        for(const part of node.children){
          if(part.namespaceURI===DAV&&part.localName==='propstat'&&/^HTTP\/\S+ 200(?:\s|$)/.test(child(part,'status')?.textContent.trim())){
            const prop=child(part,'prop');if(prop)props.push(prop);
          }
        }
        const get=(key,ns)=>props.map(p=>child(p,key,ns)).find(Boolean);
        const link=el=>{const raw=child(el,'href')?.textContent.trim();return raw?resolve(raw,url):''};
        const resource=get('resourcetype');
        if(child(resource,'calendar',CAL)){
          const href=link(node);if(!href)continue;
          const types=[...(get('supported-calendar-component-set',CAL)?.children||[])].filter(c=>c.namespaceURI===CAL&&c.localName==='comp').map(c=>c.getAttribute('name')?.toUpperCase());
          const color=props.map(p=>[...(p.children||[])].find(c=>c.localName==='calendar-color')).find(Boolean)?.textContent.trim();
          const row={url:ZDav.collection(href,true),name:get('displayname')?.textContent.trim()||decodeURIComponent(new URL(href).pathname),types};
          if(color)row.color=color;
          rows.push(row);
        }else if(!depth)rows.push({principal:link(get('current-user-principal')),home:link(get('calendar-home-set',CAL))});
      }
      return rows;
    };
    const initial=await find(base,0);
    if(initial.length!==1)throw ZDav.error('无法确认入口，请检查 CalDAV 地址');
    if(initial[0].url)return initial;
    let {principal,home}=initial[0];
    if(!home&&principal&&principal!==base)home=(await find(principal,0))[0]?.home;
    const rows=await find(ZDav.collection(home||base,true),1);
    if(!rows.length)throw ZDav.error('没有发现可用日历，请核对账号权限或使用高级设置');
    return [...new Map(rows.map(row=>[row.url,row])).values()];
  }

  async pull(url) {
    const base = ZDav.collection(url,true);
    // VCALENDAR 根过滤匹配全部组件；同级 VEVENT、VTODO 条件并非逻辑或。
    const body = `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
      <d:prop><d:getetag/><c:calendar-data/></d:prop>
      <c:filter><c:comp-filter name="VCALENDAR"/></c:filter>
    </c:calendar-query>`;
    const response = await this.#send('REPORT', base, { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }, body);
    try {
      // requestUrl 已缓冲响应；在创建 XML DOM 前限制到 16 MiB。
      const limit = 16 * 1024 * 1024;
      if (response.arrayBuffer?.byteLength > limit) throw Error();
      const text = response.text;
      if (typeof text !== 'string' || text.length > limit || new TextEncoder().encode(text).length > limit) throw Error();
      return ZDav.#parse(text, base);
    } catch {
      throw ZDav.error('日历响应过大、不完整或不可信，已停止同步', 207);
    }
  }

  static #parse(text, base) {
    if (/<!DOCTYPE|\uFFFD/i.test(text)) throw Error();
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const root = doc.documentElement;
    const is = (el, name, ns = 'DAV:') => el.localName === name && el.namespaceURI === ns;
    const children = el => {
      if ([...el.childNodes].some(n => n.nodeType !== 1 && n.nodeType !== 8 && n.textContent.trim())) throw Error();
      return [...el.children];
    };
    const one = (el, name, ns) => {
      const matches = children(el).filter(child => is(child, name, ns));
      if (matches.length !== 1) throw Error();
      return matches[0];
    };
    const scalar = el => {
      if (el.children.length || !el.textContent.trim()) throw Error();
      return el.textContent;
    };
    if (!is(root, 'multistatus') || doc.querySelector('parsererror')) throw Error();
    const seen = new Set();
    return children(root).map(row => {
      if (!is(row, 'response') || children(row).length !== 2) throw Error();
      const href = ZDav.#resource(scalar(one(row, 'href')), base);
      const key = decodeURIComponent(href);
      if (seen.has(key)) throw Error();
      seen.add(key);
      const stat = one(row, 'propstat');
      if (children(stat).length !== 2 || !/^HTTP\/\d+(?:\.\d+)? 200(?: [^\r\n]*)?$/.test(scalar(one(stat, 'status')).trim())) throw Error();
      const prop = one(stat, 'prop');
      if (children(prop).length !== 2) throw Error();
      const etag = ZDav.#etag(scalar(one(prop, 'getetag')).trim());
      const ics = scalar(one(prop, 'calendar-data', 'urn:ietf:params:xml:ns:caldav'));
      const lines = ics.trim().replace(/\r?\n[ \t]/g, '').toUpperCase().split(/\r?\n/);
      if (lines[0] !== 'BEGIN:VCALENDAR' || lines.at(-1) !== 'END:VCALENDAR') throw Error();
      const stack = [];
      let found = false;
      for (const line of lines.slice(1, -1)) {
        if (line.startsWith('BEGIN:')) {
          const name = line.slice(6);
          if (name === 'VCALENDAR') throw Error();
          if (!stack.length && (name === 'VEVENT' || name === 'VTODO')) found = true;
          stack.push(name);
        } else if (line.startsWith('END:') && stack.pop() !== line.slice(4)) throw Error();
      }
      if (!found || stack.length) throw Error();
      return { href, etag, ics };
    });
  }
}
