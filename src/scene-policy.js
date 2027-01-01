// Scene prompting policy. State stores only hashed item keys, timestamps, and feedback.
const zScenePolicyStoreKey = 'zhixing-scene-policy-v1';
const zScenePolicyMemory = new WeakMap();
function zScenePolicyState(ai) {
  if (!ai || (typeof ai !== 'object' && typeof ai !== 'function')) return {loaded: true, shown: {}, feedback: {}, current: null};
  let state = zScenePolicyMemory.get(ai);
  if (state) return state;
  state = {loaded: false, shown: {}, feedback: {}, current: null};
  zScenePolicyMemory.set(ai, state);
  return state;
}

function zScenePolicyNow(value) {
  if (value instanceof Date) return value.getTime();
  const number = Number(value);
  return Number.isFinite(number) ? number : Date.now();
}
function zScenePolicyStamp(now) {
  if (typeof chinaStamp === 'function') return chinaStamp(now);
  const parts = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(now));
  const get = type => parts.find(part => part.type === type)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:00:00+08:00`;
}
function zScenePolicyHash(value) {
  const text = String(value ?? '');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
function zScenePolicyLoad(ai, now) {
  const state = zScenePolicyState(ai);
  if (state.loaded) {zScenePolicyClean(state, zScenePolicyNow(now));return state;}
  state.loaded = true;
  try {
    const value = ai?.app?.loadLocalStorage?.(zScenePolicyStoreKey);
    if (value && typeof value === 'object') {
      state.shown = value.shown && typeof value.shown === 'object' ? value.shown : {};
      state.feedback = value.feedback && typeof value.feedback === 'object' ? value.feedback : {};
    }
  } catch { /* Obsidian storage is optional */ }
  zScenePolicyClean(state, zScenePolicyNow(now));
  return state;
}
function zScenePolicySave(ai, state) {
  try { ai?.app?.saveLocalStorage?.(zScenePolicyStoreKey, {shown: state.shown, feedback: state.feedback}); } catch { /* Obsidian storage is optional */ }
}
function zScenePolicyClean(state, now) {
  for (const [key, value] of Object.entries(state.feedback)) if (!Number.isFinite(value?.expires) || value.expires <= now) delete state.feedback[key];
  for (const [key, value] of Object.entries(state.shown)) if (!Number.isFinite(value) || value + 3600000 <= now) delete state.shown[key];
  for (const field of ['shown', 'feedback']) {
    const keys = Object.keys(state[field]);
    if (keys.length > 200) for (const key of keys.slice(0, keys.length - 200)) delete state[field][key];
  }
}
function zScenePolicyConfig(ai) {
  const config = ai?.config || {};
  return {level: ['important', 'normal', 'active', 'silent'].includes(config.sceneLevel) ? config.sceneLevel : 'normal', kinds: Array.isArray(config.sceneKinds) ? new Set(config.sceneKinds.filter(kind => typeof kind === 'string')) : null};
}
function zScenePolicyExpiry(action, now) {
  if (action === 'later') return now + 30 * 60 * 1000;
  if (action === 'today' || action === 'handled') {
    const stamp = zScenePolicyStamp(now);
    const day = stamp.slice(0, 10);
    return Date.parse(`${day}T23:59:59.999+08:00`);
  }
  if (action === 'less') return now + 3 * 24 * 60 * 60 * 1000;
  return 0;
}
function zScenePolicyPriority(level) { return ({important: 1, normal: 5, active: 5, silent: -1})[level]; }

/** Pick one eligible scene item without exposing its identifier in local storage. */
function zScenePick(ai, items, now = Date.now()) {
  const state = zScenePolicyLoad(ai, now);
  const timestamp = zScenePolicyNow(now), config = zScenePolicyConfig(ai);
  const hour = Number(zScenePolicyStamp(timestamp).slice(11, 13));
  if (config.level === 'silent' || hour >= 22 || hour < 7 || !Array.isArray(items)) return null;
  const maximum = zScenePolicyPriority(config.level), candidates = [], seen = new Set();
  const bucket = Math.floor(timestamp / (5 * 60 * 1000)), retainedKey = state.current?.bucket === bucket ? state.current.key : '';
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id) || !Number.isFinite(item.priority) || item.priority > maximum) continue;
    if (config.kinds && !config.kinds.has(item.kind)) continue;
    const key = zScenePolicyHash(item.id), kindKey = `kind:${zScenePolicyHash(item.kind || '')}`, feedback = state.feedback[key], kindFeedback = state.feedback[kindKey];
    if (feedback && feedback.expires > timestamp) continue;
    if (kindFeedback?.action === 'less' && kindFeedback.expires > timestamp) continue;
    const cooldown = config.level === 'normal' ? 60 * 60 * 1000 : 30 * 60 * 1000;
    if (Number(state.shown[key] || 0) + cooldown > timestamp && item.priority > 0 && key !== retainedKey) continue;
    seen.add(item.id); candidates.push({item, key});
  }
  if (!candidates.length) return null;
  const bestPriority = Math.min(...candidates.map(candidate => candidate.item.priority));
  const best = candidates.filter(candidate => candidate.item.priority === bestPriority);
  if (state.current && state.current.bucket === bucket) {
    const retained = best.find(candidate => candidate.key === state.current.key);
    if (retained) return retained.item;
  }
  const selected = bestPriority<=2?best[0]:best[bucket % best.length];
  state.shown[selected.key] = timestamp;
  state.current = {bucket, key: selected.key};
  zScenePolicyClean(state,timestamp);
  zScenePolicySave(ai, state);
  return selected.item;
}

/** Record explicit feedback for an item; feedback survives process restarts. */
function zSceneReact(ai, item, action, now = Date.now()) {
  const state = zScenePolicyLoad(ai, now);
  if (!item || typeof item.id !== 'string' || !['later', 'today', 'less', 'handled'].includes(action)) return false;
  const timestamp = zScenePolicyNow(now), key = zScenePolicyHash(item.id);
  if (action === 'less') state.feedback[`kind:${zScenePolicyHash(item.kind || '')}`] = {action, expires: zScenePolicyExpiry(action, timestamp)};
  else state.feedback[key] = {action, expires: zScenePolicyExpiry(action, timestamp)};
  if(action==='later')delete state.shown[key];
  zScenePolicyClean(state,timestamp);
  zScenePolicySave(ai, state);
  return true;
}

/** Clear all persisted scene feedback and in-memory selection state. */
function zSceneReset(ai) {
  const state = zScenePolicyLoad(ai, Date.now());
  state.shown = {};
  state.feedback = {};
  state.current = null;
  zScenePolicySave(ai, state);
}

/** Return whether explicit feedback currently suppresses an item. */
function zSceneSuppressed(ai, item, now = Date.now()) {
  if (!item || typeof item.id !== 'string') return false;
  const state = zScenePolicyLoad(ai, now), timestamp = zScenePolicyNow(now), key = zScenePolicyHash(item.id);
  const feedback = state.feedback[key], kind = state.feedback[`kind:${zScenePolicyHash(item.kind || '')}`];
  return Boolean((feedback && feedback.expires > timestamp) || (kind?.action === 'less' && kind.expires > timestamp));
}
