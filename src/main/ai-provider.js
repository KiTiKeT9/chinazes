// Shared provider connections and model routing for chat and app services.

const fs = require('node:fs');
const path = require('node:path');
const { app, ipcMain, safeStorage, dialog } = require('electron');
const { compressMessages } = require('./tokenjuice.js');

const { PROVIDERS, generationParams } = require('./ai-models');

const { createLocalAI, contextLimit } = require('./local-ai');
const { readStream, ollamaMessages } = require('./ai-stream');
let localAI;
const { createConnections } = require('./ai-connections');
let connections;

function init() {
  const dir = app.getPath('userData');
  localAI = createLocalAI(dir);
  connections = createConnections(dir, safeStorage);
  loadRoutingConfig();
}

function getConfig() { return connections.config(); }

// ---------------------- Tool Registry ----------------------

/**
 * Typed Tool Registry — централизованное определение тулов
 */
class ToolRegistry {
  constructor() { this.tools = new Map(); }
  register(name, definition) { this.tools.set(name, definition); return this; }
  get(name) { return this.tools.get(name); }
  getAll() { return Array.from(this.tools.values()); }
  has(name) { return this.tools.has(name); }
}

const toolRegistry = new ToolRegistry();

// Регистрация стандартных тулов
toolRegistry
  .register('take_screenshot', {
    type: 'function',
    function: {
      name: 'take_screenshot',
      description: 'Сделать скриншот экрана пользователя и получить base64 изображение. Используй когда нужно понять что видит пользователь на экране.',
      parameters: { type: 'object', properties: {} }
    }
  })
  .register('web_search', {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Поиск информации в интернете по запросу пользователя.',
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'Поисковый запрос на русском языке' } }, required: ['query'] }
    }
  })
  .register('control_mouse', {
    type: 'function',
    function: {
      name: 'control_mouse',
      description: 'Управление мышью на экране компьютера пользователя.',
      parameters: { type: 'object', properties: { action: { type: 'string', enum: ['click', 'doubleClick', 'move', 'scroll_up', 'scroll_down'], description: 'Действие мыши' }, x: { type: 'number', description: 'Координата X' }, y: { type: 'number', description: 'Координата Y' } }, required: ['action'] }
    }
  })
  .register('type_text', {
    type: 'function',
    function: {
      name: 'type_text',
      description: 'Напечатать текст с клавиатуры.',
      parameters: { type: 'object', properties: { text: { type: 'string', description: 'Текст для печати' } }, required: ['text'] }
    }
  })
  .register('press_key', {
    type: 'function',
    function: {
      name: 'press_key',
      description: 'Нажать клавишу или комбинацию клавиш.',
      parameters: { type: 'object', properties: { key: { type: 'string', description: 'Клавиша (enter, escape, tab, arrowup, ctrl+c, etc.)' } }, required: ['key'] }
    }
  })
  .register('get_clipboard', {
    type: 'function',
    function: {
      name: 'get_clipboard',
      description: 'Получить содержимое буфера обмена.',
      parameters: { type: 'object', properties: {} }
    }
  })
  .register('get_screen_info', {
    type: 'function',
    function: {
      name: 'get_screen_info',
      description: 'Получить информацию о экране (размеры, масштаб).',
      parameters: { type: 'object', properties: {} }
    }
  });

/**
 * Build tool definitions for AI function calling.
 * Backward-compatible — uses the registry.
 */
function buildTools() {
  return toolRegistry.getAll();
}

// ---------------------- Model Routing ----------------------

let routingConfigPath;
const ROUTING_CONFIG = {
  enabled: false,
  rules: {
    vision: { provider: null, model: null, apiKey: '' },
    reasoning: { provider: null, model: null, apiKey: '' },
    simple: { provider: null, model: null, apiKey: '' },
  }
};

function loadRoutingConfig() {
  if (!routingConfigPath) routingConfigPath = path.join(app.getPath('userData'), 'ai-routing-config.json');
  try {
    const raw = fs.readFileSync(routingConfigPath, 'utf8');
    const loaded = JSON.parse(raw);
    if (loaded && typeof loaded === 'object') {
      ROUTING_CONFIG.enabled=!!loaded.enabled;
      for(const type of ['simple','reasoning','vision']){
        const rule=loaded.rules?.[type];
        if(!rule)continue;
        let apiKey=rule.apiKey||'';
        if(rule.encryptedKey) apiKey=safeStorage.decryptString(Buffer.from(rule.encryptedKey,'base64'));
        ROUTING_CONFIG.rules[type]={provider:rule.provider,model:rule.model,apiKey};
      }
      if(Object.values(loaded.rules || {}).some(rule=>rule?.apiKey)){
        for(const rule of Object.values(ROUTING_CONFIG.rules)){
          if(!rule.apiKey||!PROVIDERS[rule.provider]||PROVIDERS[rule.provider].local)continue;
          // Distinct legacy credentials remain scoped to their original rule.
          if(connections.keyFor(rule.provider)===rule.apiKey)rule.apiKey='';
        }
        saveRoutingConfig();
      }
    }
  } catch {}
}

function saveRoutingConfig() {
  try {
    fs.mkdirSync(path.dirname(routingConfigPath), { recursive: true });
    const output=JSON.parse(JSON.stringify(ROUTING_CONFIG));
    for(const rule of Object.values(output.rules)){
      if(rule.apiKey)rule.encryptedKey=safeStorage.encryptString(rule.apiKey).toString('base64');
      delete rule.apiKey;
    }
    fs.writeFileSync(routingConfigPath+'.tmp', JSON.stringify(output,null,2),'utf8');
    fs.renameSync(routingConfigPath+'.tmp',routingConfigPath);
  } catch (e) {
    console.error('[ai] save routing config failed:', e?.message);
  }
}

function getRoutingConfig() {
  const safe = JSON.parse(JSON.stringify(ROUTING_CONFIG));
  // Mask keys for non-privileged callers
  for (const rule of Object.values(safe.rules)) {
    if (rule.apiKey) rule.hasKey = true;
    delete rule.apiKey;
  }
  return safe;
}

function setRoutingConfig(patch) {
  if (patch.enabled !== undefined) ROUTING_CONFIG.enabled = !!patch.enabled;
  if (patch.rules) {
    for (const [type, rule] of Object.entries(patch.rules)) {
      if (!Object.hasOwn(ROUTING_CONFIG.rules,type)) continue;
      const prev=ROUTING_CONFIG.rules[type];
      if(rule.provider!==undefined && rule.provider!==prev.provider){
        prev.provider=rule.provider;prev.model=null;prev.apiKey='';
      }
      if(rule.model!==undefined)prev.model=rule.model;
      if(typeof rule.apiKey==='string')prev.apiKey=rule.apiKey;
    }
  }
  saveRoutingConfig();
  return getRoutingConfig();
}

/** Классифицировать задачу по последнему сообщению */
function classifyTask(messages) {
  if (!Array.isArray(messages)) return 'simple';
  // Проверка на изображения
  for (const msg of messages) {
    if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part.type === 'image_url') return 'vision';
      }
    }
  }
  // Проверка на сложные запросы
  const lastMsg = messages[messages.length - 1]?.content || '';
  const reasoningPatterns = [
    /почему/i, /объясни/i, /анализируй/i, /сравни/i, /расскажи подробно/i,
    /explain/i, /why/i, /analyze/i, /compare/i, /detail/i, /elaborate/i,
    /напиши код/i, /напиши программу/i, /write code/i, /debug/i, /исправь/i,
  ];
  if (reasoningPatterns.some(p => p.test(lastMsg))) return 'reasoning';
  return 'simple';
}

/** Получить конфиг модели для задачи */
function getRouteForTask(taskType) {
  if (!ROUTING_CONFIG.enabled) return { provider: null, model: null, apiKey: '' };
  return ROUTING_CONFIG.rules[taskType] || { provider: null, model: null, apiKey: '' };
}

// An explicit provider (e.g. the Settings connection test) takes precedence.
// Neither credentials nor model IDs may leak into a different provider's route.
function resolveTarget(messages, provider, apiKey, model, trusted) {
  const config = getConfig();
  const route = provider ? {} : getRouteForTask(classifyTask(messages));
  const p = provider || route.provider || config.provider;
  const same = p === config.provider;
  const key = route.provider ? route.apiKey : apiKey;
  const selected = route.provider ? route.model : model;
  return {
    p,
    key: key || (same || (trusted && (provider || route.provider)) ? connections.keyFor(p) : ''),
    m: selected || (same && config.model) || PROVIDERS[p]?.defaultModel,
  };
}

// ---------------------- chat ----------------------

async function chat({ messages, provider, apiKey, model, skipCompression }, options = {}) {
  // Model Routing: определяем тип задачи и выбираем модель/провайдер/key
  const { p, key, m } = resolveTarget(messages, provider, apiKey, model, options.trusted !== false);

  if (!PROVIDERS[p]) throw new Error('Unknown AI provider: ' + p);
  if (PROVIDERS[p].local && /[:-]cloud$/i.test(m)) throw new Error('Выбери скачанную локальную модель без пометки cloud.');
  if (!key && !PROVIDERS[p].local) throw new Error('Добавь ключ в разделе «Ассистенты → Подключения и правила».');
  if (p === 'strata') {
    if(options.trusted===false) throw Error('Только для интерфейса Chinazes');
    return localAI.strata.withChat(m,messages,options.signal,(history,extra)=>
      chatOpenAICompatible({messages:history,key:'local',model:m,provider:p,options,extra}));
  }
  if(!skipCompression && messages) messages=compressMessages(messages);
  if (PROVIDERS[p].local && options.trusted !== false) await localAI?.ensure(p, m);
  if (p === 'gemini') return chatGemini({ messages, key, model: m, options });
  return chatOpenAICompatible({ messages, key: key || 'local', model: m, provider: p, options });
}

/** Вернуть сконфигурированного провайдера (для внешних вызовов) */
function getProviderConfig() {
  const {provider,model} = getConfig();
  return {provider,model,apiKey:connections.keyFor(provider)};
}

function normalizeOpenAIMessages(messages) {
  // Convert array-style content (text + images) to OpenAI format
  return messages.map((m) => {
    if (m.role === 'system') return m;
    if (Array.isArray(m.content)) {
      return {
        role: m.role,
        content: m.content.map((c) => {
          if (c.type === 'text') return { type: 'text', text: c.text };
          if (c.type === 'image_url') return { type: 'image_url', image_url: c.image_url };
          return c;
        }),
      };
    }
    return m;
  });
}

async function chatOpenAICompatible({ messages, key, model, provider, options = {}, extra }) {
  const prov = PROVIDERS[provider] || {};
  const url = prov.baseUrl + '/chat/completions';
  const normalized = normalizeOpenAIMessages(messages);
  
  // Build request body with optional parameters
  const body = {
    model,
    messages: normalized,
    ...generationParams(provider, model, options),
    ...extra,
  };

  // Add tools if provider supports them and tools are enabled
  if (options.tools || (prov.tools && options.enableTools)) {
    body.tools = buildTools();
    body.tool_choice = options.toolChoice || 'auto';
  }
  
  const res = await fetch(url, {
    method: 'POST',
    ...(prov.local && {redirect:'error'}),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`${provider} ${res.status}: ${t.slice(0, 300)}`);
  }
  const data = await res.json();
  const message = data?.choices?.[0]?.message;
  const reply = message?.content?.trim?.() || '';
  
  // Return tool_calls if present
  const toolCalls = message?.tool_calls || null;
  return { reply, model, toolCalls };
}

function toGeminiParts(content) {
  // content can be string or array of {type, text|image_url}
  if (typeof content === 'string') return [{ text: content }];
  if (!Array.isArray(content)) return [{ text: String(content) }];
  return content.map((c) => {
    if (c.type === 'text') return { text: c.text };
    if (c.type === 'image_url') {
      // Parse data:image/{mime};base64,{data}
      const url = c.image_url?.url || c.image_url;
      if (typeof url === 'string' && url.startsWith('data:')) {
        const match = url.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const mime = match[1];
          const data = match[2];
          return { inlineData: { mimeType: mime, data } };
        }
      }
      // Fallback to URL reference (if not data URI)
      return { text: `[Image: ${url}]` };
    }
    return { text: String(c.text || c) };
  });
}

function geminiText(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .filter(part => !part.thought).map(part => part.text || '').join('');
}

function geminiBody(messages) {
  const prompt = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  return {
    ...(prompt && { systemInstruction: { parts: [{ text: prompt }] } }),
    contents: messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: toGeminiParts(m.content),
    })),
  };
}

async function chatGemini({ messages, key, model }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(geminiBody(messages)),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  const data = await res.json();
  const reply = geminiText(data).trim();
  return { reply, model };
}

// Streaming chat. Sends incremental tokens to the renderer via ai:stream-chunk
// (channel keyed by request id) and a final ai:stream-done.
async function chatStream({ requestId, messages, provider, apiKey, model, skipCompression, rule }, sender, trusted = true, signal) {
  const explicitRule = trusted && rule && Object.hasOwn(ROUTING_CONFIG.rules,rule) && getRouteForTask(rule);
  if(explicitRule?.provider===provider && explicitRule?.apiKey)apiKey=explicitRule.apiKey;
  const { p, key, m } = resolveTarget(messages, provider, apiKey, model, trusted);
  const send = (channel, payload) => {
    try { sender.send(channel, { requestId, ...payload }); } catch {}
  };

  if (!PROVIDERS[p]) { send('ai:stream-done', { error: 'Unknown provider: ' + p }); return; }
  if (PROVIDERS[p].local && /[:-]cloud$/i.test(m)) {
    send('ai:stream-done', { error: 'Выбери скачанную локальную модель без пометки cloud.' });
    return;
  }
  if (!key && !PROVIDERS[p].local) { send('ai:stream-done', { error: 'Не настроен ключ для ' + PROVIDERS[p].label + '.' }); return; }

  try {
    const onChunk = chunk => send('ai:stream-chunk', chunk);
    if (p==='strata') {
      if(!trusted) throw Error('Только для интерфейса Chinazes');
      const stats=await localAI.strata.withChat(m,messages,signal,async(history,extra,info)=>{
        const result=await streamOpenAICompat({messages:history,key:'local',model:m,provider:p,signal,extra},onChunk);
        return {...result,...info};
      });
      send('ai:stream-done',{stats});
      return;
    }
    if(!skipCompression && messages) messages=compressMessages(messages);
    if (PROVIDERS[p].local && trusted) await localAI?.ensure(p, m);
    const stats = p === 'gemini'
      ? await streamGemini({ messages, key, model: m, signal }, onChunk)
      : await streamOpenAICompat({ messages, key: key || 'local', model: m, provider: p, signal }, onChunk);
    if (PROVIDERS[p].local) stats.limit = await contextLimit(p, m);
    send('ai:stream-done', { stats });
  } catch (e) {
    send('ai:stream-done', { error: e?.message || String(e) });
  }
}

async function streamOpenAICompat({ messages, key, model, provider, signal, extra }, onChunk) {
  const prov = PROVIDERS[provider] || {};
  const native = provider === 'ollama';
  const url = native ? new URL('/api/chat', prov.baseUrl).href : prov.baseUrl + '/chat/completions';
  const normalized = native ? ollamaMessages(messages) : normalizeOpenAIMessages(messages);
  const params = generationParams(provider, model, {}, true);
  const includeUsage = prov.local || provider === 'openai';
  const res = await fetch(url, {
    signal,
    method: 'POST',
    ...(prov.local && {redirect: 'error'}),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: normalized, stream: true, ...extra,
      ...(native ? {options: params} : {...params, ...(includeUsage && {stream_options: {include_usage:true}})}) }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`${provider} ${res.status}: ${t.slice(0, 300)}`);
  }
  return readStream(res.body, { provider, messages: normalized, onChunk });
}

async function streamGemini({ messages, key, model, signal }, onChunk) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(geminiBody(messages)),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  return readStream(res.body, { provider: 'gemini', messages, onChunk });
}

function trustedPanel(e) {
  try {
    if (!e.senderFrame || e.senderFrame !== e.sender.mainFrame || e.sender.getType() === 'webview') return false;
    const url = new URL(e.senderFrame.url);
    if (!app.isPackaged && url.origin === 'http://127.0.0.1:5173') return true;
    return url.protocol === 'file:' && require('node:url').fileURLToPath(url) === path.resolve(__dirname, '../../dist/index.html');
  } catch { return false; }
}

function startLocalServers() {
  app.once('before-quit', () => localAI.close());
  void localAI.startup();
}

function register() {
  ipcMain.handle('ai:get-config',   ()      => getConfig());
  function panelOnly(channel, fn) {
    ipcMain.handle(channel, (e,...args) => {
      if (!trustedPanel(e)) throw Error('Только для интерфейса Chinazes');
      return fn(...args);
    });
  }

  require('./assistant-work').installWork(panelOnly);
  panelOnly('ai:search', query =>
    require('./search-pages').research(require('./web-search').getWebSearch(), query));
  panelOnly('ai:set-config', patch =>
    connections.update(patch.provider || getConfig().provider, patch.apiKey, true, patch.model));
  panelOnly('ai:providers', async () => {
    const catalog = connections.catalog();
    catalog.strata.detected = (await localAI.strata.discover()).size > 0;
    return catalog;
  });
  panelOnly('ai:import-connections', entries => connections.importKeys(entries));
  panelOnly('ai:set-connection', (id,key) => {
    connections.update(id,key);
    return connections.catalog()[id].hasKey;
  });
  panelOnly('ai:list-local-models', provider => localAI.list(provider));
  panelOnly('ai:local-server', async (provider, action, value) => {
    if (action === 'load' || action === 'unload') return localAI.change(provider, action, value);
    if (provider==='strata') {
      if(action==='settings') return localAI.strata.configure(value);
      if(action==='metrics') return localAI.strata.metrics(value);
      if(action==='restart') return localAI.strata.change('restart',value);
    }
    if (provider === 'strata' && action === 'folder') {
      const selection = await dialog.showOpenDialog({
        title: 'Выбери папку модели Strata APEX', properties: ['openDirectory'],
      });
      if (!selection.canceled && selection.filePaths.length) await localAI.strata.addFolder(selection.filePaths[0]);
      return;
    }
    if (action === 'auto') return localAI.setAuto(provider, value);
    if (action === 'start') return localAI.start(provider);
    throw Error('Неизвестная команда сервера');
  });
  ipcMain.handle('ai:chat',         (e, args) => chat(args || {}, {trusted: trustedPanel(e)}));
  const streams=new Map();
  ipcMain.on('ai:cancel', (e,id)=>streams.get(e.sender.id+'/'+id)?.abort());
  ipcMain.on('ai:chat-stream', (e,args)=>{
    const key=e.sender.id+'/'+args?.requestId;
    const ctrl=new AbortController();
    const stop=()=>ctrl.abort();
    streams.set(key,ctrl);
    e.sender.once('destroyed',stop);
    chatStream(args || {},e.sender,trustedPanel(e),ctrl.signal).finally(()=>{
      streams.delete(key);
      e.sender.removeListener('destroyed',stop);
    });
  });
  ipcMain.handle('ai:get-routing',  ()      => getRoutingConfig());
  panelOnly('ai:set-routing', setRoutingConfig);
}

module.exports = { init, register, startLocalServers, buildTools, chat, chatStream, toolRegistry, classifyTask, getProviderConfig, ROUTING_CONFIG, getRoutingConfig, setRoutingConfig };
