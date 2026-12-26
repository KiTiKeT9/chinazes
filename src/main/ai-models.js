// Curated IDs for the protocols used by ai-provider. The first model is the
// default for a new selection. A user's existing ID is never silently replaced.
const lmStudio = {
  models: ['local-model'],
  local: true,
  tools: true,
  modelsUrl: 'https://lmstudio.ai/docs/developer/openai-compat',
  baseUrl: 'http://localhost:1234/v1',
};

const PROVIDERS = {
  groq: {
    label: 'Groq',
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'],
    desc: 'GPT-OSS для быстрых ответов, анализа и кода.',
    apiKeyUrl: 'https://console.groq.com/keys',
    modelsUrl: 'https://console.groq.com/docs/models',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
  gemini: {
    label: 'Google Gemini',
    models: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'],
    desc: 'Текст и изображения через Gemini API. Ключ из Google AI Studio.',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    modelsUrl: 'https://ai.google.dev/gemini-api/docs/models',
    vision: true,
  },
  openai: {
    label: 'OpenAI',
    models: [
      'gpt-5.4-mini',
      'gpt-5.4-nano',
      'gpt-5.4',
      'gpt-5.5',
      'gpt-6.1-terra',
      'gpt-6.2-sol',
      'gpt-6.3-astra',
    ],
    desc: 'Чат, анализ изображений и код. Оплата API отдельно от подписки ChatGPT.',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    modelsUrl: 'https://developers.openai.com/api/docs/models',
    baseUrl: 'https://api.openai.com/v1',
    vision: true,
  },
  deepseek: {
    label: 'DeepSeek',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    desc: 'Flash для повседневных задач, Pro для сложных запросов.',
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    modelsUrl: 'https://api-docs.deepseek.com/quick_start/pricing/',
    baseUrl: 'https://api.deepseek.com/v1',
  },
  openrouter: {
    label: 'OpenRouter',
    models: ['openrouter/free', 'openrouter/auto'],
    desc: 'Free выбирает бесплатную модель. Auto может использовать платные модели.',
    apiKeyUrl: 'https://openrouter.ai/settings/keys',
    modelsUrl: 'https://openrouter.ai/models',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  gigachat: {
    label: 'GigaChat',
    models: ['GigaChat-2', 'GigaChat-2-Pro', 'GigaChat-2-Max'],
    desc: 'Для подключения нужен действующий токен доступа GigaChat API.',
    apiKeyUrl: 'https://developers.sber.ru/docs/ru/gigachat/api/reference/rest/post-token',
    modelsUrl: 'https://developers.sber.ru/docs/ru/gigachat/guides/selecting-a-model',
    baseUrl: 'https://api.giga.chat/v1',
  },
  mistral: {
    label: 'Mistral AI',
    models: ['mistral-small-latest', 'mistral-large-latest'],
    desc: 'Small для коротких ответов, Large для анализа и работы с текстом.',
    apiKeyUrl: 'https://console.mistral.ai/api-keys',
    modelsUrl: 'https://docs.mistral.ai/models',
    baseUrl: 'https://api.mistral.ai/v1',
    vision: true,
  },
  strata: {
    label: 'Strata', local: true, models: [], vision: true,
    desc: 'Локальные модели Strata · Qwen4 APEX',
    modelsUrl: 'https://github.com/crl33/strata/blob/main/docs/TERMINAL.md',
    baseUrl: 'http://127.0.0.1:18082/v1',
  },
  ollama: {
    label: 'Ollama',
    models: ['qwen3:4b', 'gemma3:4b', 'qwen3:8b'],
    local: true,
    desc: 'Выбери скачанную модель Ollama. Ключ не нужен.',
    modelsUrl: 'https://ollama.com/library',
    baseUrl: 'http://localhost:11434/v1',
  },
  lmstudio: {
    ...lmStudio,
    label: 'LM Studio',
    desc: 'Выбери модель из каталога LM Studio. При отключённой автозагрузке загрузи её в LM Studio.',
  },
  lmstudio_tools: {
    ...lmStudio,
    label: 'LM Studio + Tools',
    desc: 'Локальный сервер для моделей с поддержкой вызова инструментов.',
  },
};
for (const provider of Object.values(PROVIDERS)) provider.defaultModel = provider.models[0];

function generationParams(provider, model, options, stream = false) {
  // Modern OpenAI reasoning models reject legacy sampling and token parameters.
  if (provider === 'openai' && /^(?:gpt-(?:[5-9]|\d{2,})\b|o\d)/i.test(model)) {
    return stream ? {} : { max_completion_tokens: options.max_tokens ?? 4096 };
  }
  if (stream) return { temperature: 0.4 };
  return {
    temperature: options.temperature ?? 0.7,
    max_tokens: options.max_tokens ?? 2048,
    ...(options.stop && { stop: options.stop }),
  };
}

module.exports = { PROVIDERS, generationParams };
