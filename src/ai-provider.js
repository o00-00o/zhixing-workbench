const zAIPresets = [
  ['deepseek','DeepSeek','https://api.deepseek.com/v1','deepseek-chat'],
  ['openai','OpenAI','https://api.openai.com/v1','gpt-4o-mini'],
  ['kimi','Kimi','https://api.moonshot.cn/v1','moonshot-v1-8k'],
  ['qwen','通义千问','https://dashscope.aliyuncs.com/compatible-mode/v1','qwen-plus'],
  ['zhipu','智谱','https://open.bigmodel.cn/api/paas/v4','glm-4-flash'],
  ['siliconflow','硅基流动','https://api.siliconflow.cn/v1','Qwen/Qwen2.5-7B-Instruct'],
  ['gemini','Gemini','https://generativelanguage.googleapis.com/v1beta/openai','gemini-2.5-flash'],
  ['ollama','Ollama','http://127.0.0.1:11434/v1','qwen2.5:7b'],
  ['lmstudio','LM Studio','http://127.0.0.1:1234/v1',''],
  ['custom','自定义（OpenAI 兼容）','','']
].map(([id,name,baseUrl,model]) => ({id,name,baseUrl,model}));

function zAILocal(host) {
  return host === 'localhost' || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);
}

function zAIEndpoint(config) {
  const raw = String(config.baseUrl || '').trim();
  const invalid = '请输入完整的 API 基地址，不含凭据、查询参数或片段。';
  if (!/^https?:\/\/[^/]/i.test(raw) || /[\s\\?#@\x00-\x1f]/.test(raw)) throw new Error(invalid);
  let url;
  try { url = new URL(raw); } catch (error) { throw new Error(invalid); }
  if (url.username || url.password) throw new Error(invalid);
  if (url.protocol !== 'https:' && !zAILocal(url.hostname)) throw new Error('仅本机回环地址允许 HTTP，其他地址请使用 HTTPS。');
  return url.href.replace(/\/+$/, '');
}

class ZAIProviderError extends Error {}

function zAIKey(value) {
  const key = String(value || '').trim();
  if (!/^[\x21-\x7e]{1,4096}$/.test(key)) throw new ZAIProviderError('请检查 API 密钥，不能含空白或控制字符。');
  return key;
}

function zAIJson(text) {
  let data;
  try { data = JSON.parse(text); } catch (error) { throw new ZAIProviderError('响应格式异常，请检查 API 基地址和兼容性。'); }
  if (!data || data.error) throw new ZAIProviderError('服务返回错误，请检查模型、权限和额度。');
  return data;
}

// Limit decoded HTTP body bytes even without a Content-Length header.
async function zAIRead(response, signal, models, onDelta) {
  const limit = 4 * 1024 * 1024;
  const oversized = '响应超过 4 MiB，请缩短请求或更换模型。';
  if (Number(response.headers.get('content-length')) > limit) throw new ZAIProviderError(oversized);
  if (!response.body?.getReader) throw new ZAIProviderError('无法读取响应，请检查服务或更新客户端。');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, buffer = '', text = '', finished = false, done = false;
  let sse = !models && /text\/event-stream/i.test(response.headers.get('content-type') || '');
  function consume(data) {
    const choice = data.choices?.[0];
    if (choice?.finish_reason === 'content_filter') throw new ZAIProviderError('服务拦截了本次回答。');
    if (choice?.finish_reason === 'length') throw new ZAIProviderError('回答已达模型长度限制，请缩短请求。');
    if (choice?.finish_reason) finished = true;
    const part = choice?.delta?.content ?? choice?.message?.content;
    if (typeof part === 'string' && part && !signal.aborted) {
      text += part;
      onDelta?.(part);
    }
  }
  function event(block) {
    const payload = block.split(/\r\n|\n|\r/).filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n').trim();
    if (payload === '[DONE]') done = true;
    else if (payload) consume(zAIJson(payload));
  }
  try {
    while (!done && !signal.aborted) {
      const chunk = await reader.read();
      if (signal.aborted) break;
      size += chunk.value?.byteLength || 0;
      if (size > limit) throw new ZAIProviderError(oversized);
      buffer += decoder.decode(chunk.value, {stream: !chunk.done});
      if (!models && !sse && /^\s*(?:data:|event:|:)/.test(buffer)) sse = true;
      if (sse) {
        const blocks = buffer.split(/\r\n\r\n|\n\n|\r\r/);
        buffer = blocks.pop();
        for (const block of blocks) {
          event(block);
          if (done || signal.aborted) break;
        }
      }
      if (chunk.done) break;
    }
    if (signal.aborted) throw new ZAIProviderError('请求已取消。');
    if (models) {
      const list = zAIJson(buffer).data;
      if (!Array.isArray(list)) throw new ZAIProviderError('未返回兼容的模型列表，请检查基地址。');
      return [...new Set(list.map(item => item?.id).filter(id => typeof id === 'string' && id.trim()))];
    }
    if (sse) {
      if (!done) event(buffer);
      if (!done && !finished) throw new ZAIProviderError('流式响应中断，请重试或关闭流式输出。');
    } else consume(zAIJson(buffer));
    if (!text.trim()) throw new ZAIProviderError('模型没有返回文本，请检查模型或重试。');
    return text;
  } finally {
    reader.cancel().catch(() => {});
  }
}

class ZAIProvider {
  #keys = new Map();
  #pending = new Set();
  #closed = false;
  constructor(owner) { this.owner = owner; }

  #check() {
    if (this.#closed) throw new ZAIProviderError('AI 服务已关闭。');
  }

  #target(config) {
    this.#check();
    const base = zAIEndpoint(config);
    return {base, id: JSON.stringify([String(config.provider || 'custom'), base])};
  }

  async #secret(id, value) {
    const storage = this.owner.app?.secretStorage;
    if (!storage?.getSecret || !storage?.setSecret) {
      if (value) throw new ZAIProviderError('当前 Obsidian 不支持密钥存储，请改用仅本次会话。');
      return '';
    }
    try {
      const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
      const name = 'zhixing-ai-' + Array.from(new Uint8Array(hash, 0, 16), b => b.toString(16).padStart(2, '0')).join('');
      this.#check();
      if (value === undefined) return await storage.getSecret(name) || '';
      if (!value && storage.deleteSecret) await storage.deleteSecret(name);
      else await storage.setSecret(name, value);
    } catch (error) { throw new ZAIProviderError('无法访问 Obsidian 密钥存储，请检查客户端。'); }
  }

  async #get(id) { return this.#keys.get(id) || await this.#secret(id); }
  async hasKey(config) { return !!(await this.#get(this.#target(config).id)); }
  async keyState(config) {
    const {id,base}=this.#target(config);
    if(this.#keys.has(id))return 'session';
    if(await this.#secret(id))return 'stored';
    return zAILocal(new URL(base).hostname)?'local':'missing';
  }
  async persistSession(config) {
    const value=this.#keys.get(this.#target(config).id);
    if(!value)throw new ZAIProviderError('会话密钥已失效，请重新输入。');
    await this.setKey(config,value,true);
  }
  async setKey(config, key, persist = false) {
    const {id} = this.#target(config), value = zAIKey(key);
    if (persist) {
      await this.#secret(id, value);
      if(await this.#secret(id)!==value)throw new ZAIProviderError('密钥库写入未通过回读验证。');
      this.#keys.delete(id);
    } else this.#keys.set(id, value);
  }
  async forget(config) {
    const {id} = this.#target(config);
    this.#keys.delete(id);
    await this.#secret(id, '');
  }
  dispose() {
    this.#closed = true;
    this.#keys.clear();
    for (const controller of this.#pending) controller.abort();
  }

  async test(config, key, signal) { return this.#request(config, null, key, signal); }
  async chat(config, messages, {signal, onDelta} = {}) {
    const model = String(config.model || '').trim();
    if (!model) throw new ZAIProviderError('请先填写模型名称。');
    const body = JSON.stringify({model, messages: messages.map(({role,content}) => ({role,content})), stream: config.stream !== false});
    return this.#request(config, body, '', signal, onDelta);
  }

  async #request(config, body, key, external, onDelta) {
    const {base,id} = this.#target(config);
    const controller = new AbortController(), {signal} = controller;
    const cancel = () => controller.abort();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; cancel(); }, body ? 120000 : 20000);
    this.#pending.add(controller);
    external?.addEventListener('abort', cancel, {once:true});
    const stopped = new Promise((_,reject) => signal.addEventListener('abort', () => reject(new Error()), {once:true}));
    if (external?.aborted) cancel();
    const run = async () => {
      if (signal.aborted) return;
      const value = key?.trim() || await this.#get(id);
      if (signal.aborted) return;
      const headers = {};
      if (value) headers.Authorization = 'Bearer ' + zAIKey(value);
      else if (!zAILocal(new URL(base).hostname)) throw new ZAIProviderError('当前端点缺少 API 密钥。请点模型名 → 连接详情与密钥，重新输入并选择是否存入密钥库。');
      if (body) headers['Content-Type'] = 'application/json';
      const response = await fetch(base + (body ? '/chat/completions' : '/models'), {
        method: body ? 'POST' : 'GET', headers, body, signal,
        credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store'
      });
      if (signal.aborted) return;
      if (!response.ok || response.redirected) {
        const hint = ({401:'请检查 API 密钥。',403:'请检查访问权限。',404:'请检查基地址和模型名称。',429:'请检查额度或稍后再试。'})[response.status];
        throw new ZAIProviderError(`服务请求失败（HTTP ${response.status}）。${hint || '请检查服务与请求设置。'}`);
      }
      const result=await zAIRead(response, signal, !body, onDelta);
      return body?result:result.filter(name=>name.length<=180&&!/[\x00-\x1f]/.test(name)&&(!value||!name.includes(value))).slice(0,500);
    };
    try { return await Promise.race([stopped, run()]); }
    catch (error) {
      if (timedOut) throw new ZAIProviderError('请求超时，请检查网络或稍后再试。');
      if (signal.aborted) { const e = new Error('请求已取消。'); e.name = 'AbortError'; throw e; }
      if (error instanceof ZAIProviderError) throw error;
      throw new ZAIProviderError('请求失败，请检查网络、跨域权限和基地址（不允许重定向）。');
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', cancel);
      this.#pending.delete(controller);
      cancel();
    }
  }
}
