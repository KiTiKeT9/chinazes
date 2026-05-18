// AI provider abstraction. Stores config (provider + apiKey + model) in
// userData/ai-config.json and exposes a unified `chat(messages)` API.
//
// Providers:
//   groq    — OpenAI-compatible at https://api.groq.com/openai/v1
//   gemini  — Google Generative Language API
//   openai  — https://api.openai.com/v1

const fs = require('node:fs');
const path = require('node:path');
const { app, ipcMain } = require('electron');
const { compressMessages } = require('./tokenjuice.js');

const PROVIDERS = {
  groq: {
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'mixtral-8x7b-32768',
      'gemma2-9b-it',
    ],
    apiKeyUrl: 'https://console.groq.com/keys',
    vision: false,
  },
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-2.0-flash',
    models: ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-flash', 'gemini-1.5-pro'],
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    vision: true,
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo', 'o1-mini'],
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    vision: true,
  },
  deepseek: {
    label: 'DeepSeek 🇨🇳',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    vision: false,
    desc: 'Работает в РФ без VPN. Бюджетный китайский провайдер.',
    baseUrl: 'https://api.deepseek.com/v1',
  },
  openrouter: {
    label: 'OpenRouter 🆓',
    defaultModel: 'meta-llama/llama-3.2-3b-instruct:free',
    models: [
      'meta-llama/llama-3.2-3b-instruct:free',
      'meta-llama/llama-3.1-8b-instruct:free',
      'deepseek/deepseek-chat:free',
      'mistralai/mistral-7b-instruct:free',
      'google/gemma-2-9b-it:free',
    ],
    apiKeyUrl: 'https://openrouter.ai/keys',
    vision: false,
    desc: 'Бесплатные модели (free tier) + платные. Работает в РФ.',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  gigachat: {
    label: 'GigaChat 🇷🇺',
    defaultModel: 'GigaChat',
    models: ['GigaChat', 'GigaChat-Pro', 'GigaChat-Max'],
    apiKeyUrl: 'https://developers.sber.ru/studio',
    vision: true,
    desc: 'Сбер. Работает в РФ без VPN. 1 млн токенов/мес бесплатно.',
    baseUrl: 'https://api.gigachat.ru/v1',
  },
  mistral: {
    label: 'Mistral AI 🇫🇷',
    defaultModel: 'mistral-tiny',
    models: ['mistral-tiny', 'mistral-small-latest', 'mistral-medium-latest', 'pixtral-12b-2409'],
    apiKeyUrl: 'https://console.mistral.ai/api-keys/',
    vision: true,
    desc: 'Французский провайдер. Работает в РФ. Есть бесплатный тариф.',
    baseUrl: 'https://api.mistral.ai/v1',
  },
  ollama: {
    label: 'Ollama 🖥️',
    defaultModel: 'llama3.2',
    models: ['llama3.2', 'llama3.1', 'qwen2.5', 'mistral', 'gemma2', 'phi3'],
    vision: false,
    local: true,
    desc: 'Локальный сервер на вашем ПК. Запустите `ollama serve` (по умолчанию http://localhost:11434). API key не требуется.',
    baseUrl: 'http://localhost:11434/v1',
  },
  lmstudio: {
    label: 'LM Studio 🖥️',
    defaultModel: 'local-model',
    models: ['local-model'],
    vision: false,
    local: true,
    tools: true,
    desc: 'Локальный сервер LM Studio. Включите Local Server (по умолчанию http://localhost:1234). API key не требуется.',
    baseUrl: 'http://localhost:1234/v1',
  },
  lmstudio_tools: {
    label: 'LM Studio + Tools 🛠️',
    defaultModel: 'local-model',
    models: ['local-model'],
    vision: false,
    local: true,
    tools: true,
    desc: 'LM Studio с поддержкой tool calling (Qwen2.5, Llama 3.1+). Включите Local Server.',
    baseUrl: 'http://localhost:1234/v1',
  },
};

let configPath;
let config = { provider: 'groq', apiKey: '', model: '' };

function init() {
  configPath = path.join(app.getPath('userData'), 'ai-config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const loaded = JSON.parse(raw);
    if (loaded && typeof loaded === 'object') config = { ...config, ...loaded };
  } catch {}
  loadRoutingConfig();
}

function save() {
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
  } catch (e) {
    console.error('[ai] save config failed:', e?.message);
  }
}

function getConfig() {
  // Don't expose the API key to non-privileged callers; settings UI gets full
  // config through a separate channel. Renderer needs to know provider + model
  // for UI rendering only.
  return { ...config, hasKey: !!config.apiKey };
}

function getFullConfig() { return { ...config }; }

function setConfig(patch) {
  config = { ...config, ...patch };
  save();
  return getConfig();
}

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
      Object.assign(ROUTING_CONFIG, loaded);
    }
  } catch {}
}

function saveRoutingConfig() {
  try {
    fs.mkdirSync(path.dirname(routingConfigPath), { recursive: true });
    fs.writeFileSync(routingConfigPath, JSON.stringify(ROUTING_CONFIG, null, 2), 'utf8');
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

function getFullRoutingConfig() {
  return JSON.parse(JSON.stringify(ROUTING_CONFIG));
}

function setRoutingConfig(patch) {
  if (patch.enabled !== undefined) ROUTING_CONFIG.enabled = !!patch.enabled;
  if (patch.rules) {
    for (const [type, rule] of Object.entries(patch.rules)) {
      if (ROUTING_CONFIG.rules[type]) {
        Object.assign(ROUTING_CONFIG.rules[type], rule);
      }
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

// ---------------------- chat ----------------------

async function chat({ messages, provider, apiKey, model, skipCompression }, options = {}) {
  // TokenJuice compression
  if (!skipCompression && messages) messages = compressMessages(messages);

  // Model Routing: определяем тип задачи и выбираем модель/провайдер/key
  const taskType = classifyTask(messages);
  const route = getRouteForTask(taskType);
  const p = route.provider || provider || config.provider;
  const routeKey = route.apiKey || '';
  const key = apiKey || routeKey || config.apiKey;
  const m = route.model || model || config.model || PROVIDERS[p]?.defaultModel;

  if (!PROVIDERS[p]) throw new Error('Unknown AI provider: ' + p);
  if (!key && !PROVIDERS[p].local) throw new Error('AI API key not set. Open Settings → AI.');
  if (p === 'gemini') return chatGemini({ messages, key, model: m, options });
  return chatOpenAICompatible({ messages, key: key || 'local', model: m, provider: p, options });
}

/** Вернуть сконфигурированного провайдера (для внешних вызовов) */
function getProviderConfig() {
  return { ...config };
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

async function chatOpenAICompatible({ messages, key, model, provider, options = {} }) {
  const prov = PROVIDERS[provider] || {};
  const url = prov.baseUrl
    ? `${prov.baseUrl}/chat/completions`
    : (provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : 'https://api.groq.com/openai/v1/chat/completions');
  const normalized = normalizeOpenAIMessages(messages);
  
  // Build request body with optional parameters
  const body = {
    model,
    messages: normalized,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.max_tokens ?? 150,
  };
  
  // Only add stop if provided
  if (options.stop) {
    body.stop = options.stop;
  }
  
  // Add tools if provider supports them and tools are enabled
  if (options.tools || (prov.tools && options.enableTools)) {
    body.tools = buildTools();
    body.tool_choice = options.toolChoice || 'auto';
  }
  
  const res = await fetch(url, {
    method: 'POST',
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

async function chatGemini({ messages, key, model }) {
  // Gemini expects { contents: [{ role, parts: [{ text|inlineData }] }] }
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const turns = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: toGeminiParts(m.content),
  }));
  if (sys && turns.length && turns[0].role === 'user') {
    turns[0].parts.unshift({ text: sys + '\n\n' });
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: turns, generationConfig: { temperature: 0.4 } }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  const data = await res.json();
  const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim?.() || '';
  return { reply, model };
}

// Streaming chat. Sends incremental tokens to the renderer via ai:stream-chunk
// (channel keyed by request id) and a final ai:stream-done.
async function chatStream({ requestId, messages, provider, apiKey, model, skipCompression }, sender) {
  // TokenJuice compression
  if (!skipCompression && messages) messages = compressMessages(messages);

  const taskType = classifyTask(messages);
  const route = getRouteForTask(taskType);
  const p = route.provider || provider || config.provider;
  const key = apiKey || config.apiKey;
  const m = route.model || model || config.model || PROVIDERS[p]?.defaultModel;
  const send = (channel, payload) => {
    try { sender.send(channel, { requestId, ...payload }); } catch {}
  };

  if (!PROVIDERS[p]) { send('ai:stream-done', { error: 'Unknown provider: ' + p }); return; }
  if (!key && !PROVIDERS[p].local) { send('ai:stream-done', { error: 'AI API key not set. Open Settings → AI.' }); return; }

  try {
    if (p === 'gemini') {
      await streamGemini({ messages, key, model: m }, (text) => send('ai:stream-chunk', { delta: text }));
    } else {
      await streamOpenAICompat({ messages, key: key || 'local', model: m, provider: p }, (text) => send('ai:stream-chunk', { delta: text }));
    }
    send('ai:stream-done', {});
  } catch (e) {
    send('ai:stream-done', { error: e?.message || String(e) });
  }
}

async function streamOpenAICompat({ messages, key, model, provider }, onChunk) {
  const prov = PROVIDERS[provider] || {};
  const url = prov.baseUrl
    ? `${prov.baseUrl}/chat/completions`
    : (provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : 'https://api.groq.com/openai/v1/chat/completions');
  const normalized = normalizeOpenAIMessages(messages);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: normalized, temperature: 0.4, stream: true }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`${provider} ${res.status}: ${t.slice(0, 300)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const j = JSON.parse(data);
        const delta = j?.choices?.[0]?.delta?.content;
        if (delta) onChunk(delta);
      } catch {}
    }
  }
}

async function streamGemini({ messages, key, model }, onChunk) {
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const turns = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: toGeminiParts(m.content),
  }));
  if (sys && turns.length && turns[0].role === 'user') {
    turns[0].parts.unshift({ text: sys + '\n\n' });
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: turns, generationConfig: { temperature: 0.4 } }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      try {
        const j = JSON.parse(data);
        const delta = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (delta) onChunk(delta);
      } catch {}
    }
  }
}

// Query a local OpenAI-compatible server (Ollama, LM Studio) for its installed
// model list. Returns { ok, models } or { ok: false, error }. Used by the
// Settings UI to populate the model dropdown without manual entry.
async function listLocalModels(provider) {
  const prov = PROVIDERS[provider];
  if (!prov || !prov.local) return { ok: false, error: 'Not a local provider' };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`${prov.baseUrl}/models`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    const models = Array.isArray(data?.data)
      ? data.data.map((m) => m?.id).filter(Boolean)
      : [];
    return { ok: true, models };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

function register() {
  ipcMain.handle('ai:get-config',   ()      => getConfig());
  ipcMain.handle('ai:get-full',     ()      => getFullConfig());
  ipcMain.handle('ai:set-config',   (_e, p) => setConfig(p));
  ipcMain.handle('ai:providers',    ()      => PROVIDERS);
  ipcMain.handle('ai:list-local-models', (_e, provider) => listLocalModels(provider));
  ipcMain.handle('ai:chat',         (_e, args) => chat(args || {}));
  ipcMain.on('ai:chat-stream', (e, args) => chatStream(args || {}, e.sender));
  ipcMain.handle('ai:get-routing',  ()      => getRoutingConfig());
  ipcMain.handle('ai:get-routing-full', ()  => getFullRoutingConfig());
  ipcMain.handle('ai:set-routing',  (_e, p) => setRoutingConfig(p));
}

module.exports = { init, register, buildTools, chat, chatStream, toolRegistry, classifyTask, getProviderConfig, ROUTING_CONFIG, getRoutingConfig, getFullRoutingConfig, setRoutingConfig };
