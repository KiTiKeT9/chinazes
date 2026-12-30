import { allowed } from './studioPolicy.mjs';

export function intent(text, hasImage = false) {
  if (hasImage) return 'vision';
  if (
    /(?:экран|демонстраци|демо экрана|окно браузера)/iu.test(text) &&
    /что (?:сейчас )?на (?:моём |моем )?экране|посмотр|опиш|видишь|покаж|разбер|проверь|следи|наблюд|анализир|смотр[еи]/iu.test(
      text,
    )
  )
    return 'screen';
  if (
    /(?:напиши|пиши|создай|сделай|покажи|проверь|исправь|объясни|разбери|реализуй|сгенерируй|оптимизируй|помоги|добавь|перепиши|построй|придумай|найди|write|fix|debug|implement).{0,100}(?:код(?:а|ом|е)?(?:\s|[.,!:?]|$)|функци|скрипт|javascript|typescript|python|программ[уы]|компонент|алгоритм|сайт|html|css|регулярн.{0,8}выражен|баг|ошибк.{0,12}(?:код|прилож))|(?:^|\s)кодер[, ]|\x60{3}/iu.test(
      text,
    )
  )
    return 'code';
  return '';
}

export function browserRequest(text) {
  const m = text
    .trim()
    .match(
      /^(?:чез[,\s]+)?(?:открой|покажи|найди|поищи)\s+(?:в\s+)?(?:браузер[еа]?|интернете|сети)(?:\s+рядом)?[\s:—-]*(.*)$/iu,
    );
  if (!m) return null;
  const address = m[1].trim();
  return {
    address,
    search:
      /найди|поищи/iu.test(text.split(address || '\n')[0]) ||
      (!!address && !/^(https?:\/\/|[^\s/]+\.[a-zа-я]{2,})/iu.test(address)),
  };
}
export function webAddress(raw, search = false) {
  const text = raw.trim();
  if (!text || text.length > 4000) throw Error('Введи адрес или поисковый запрос.');
  if (/^[a-z][\w+.-]*:/i.test(text) && !/^https?:\/\//i.test(text))
    throw Error('Используй адрес HTTP или HTTPS.');
  if (search || (!text.includes('.') && !text.includes('://')) || /\s/.test(text))
    return 'https://duckduckgo.com/?q=' + encodeURIComponent(text);
  const u = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw Error('Проверь адрес.');
  return u.href;
}

export function selectExecutor({ task, profile, rows, catalog, config, routing, dot }) {
  const vision = task === 'vision' || task === 'screen';
  const skill = vision ? 'vision' : 'code';
  if (vision && !allowed(profile, 'vision')) throw Error('Для этого профиля выключено зрение.');
  const team = profile.id === 'chez' && profile.delegate !== false;
  const candidates = team
    ? rows.filter((p) => {
        const role = p.specialty ?? (p.icon === '⌘' ? 'code' : '');
        return (
          p.id !== profile.id && (role === skill || role === 'both') && (!vision || allowed(p, 'vision'))
        );
      })
    : [];
  const options = [];
  for (const p of [...candidates, profile]) {
    if (p === profile && dot) continue;
    const rule = !p.provider && routing?.enabled ? routing.rules?.[vision ? 'vision' : 'reasoning'] : null;
    const provider = p.provider || rule?.provider || config.provider;
    const info = catalog[provider];
    if (!info || (!info.local && !info.hasKey && !(rule?.provider && rule.hasKey))) continue;
    const model = p.provider
      ? p.model
      : rule?.provider
        ? rule.model || info.defaultModel
        : config.model || info.defaultModel;
    if (!model || model === 'local-model' || (info.local && /[:-]cloud$/i.test(model))) continue;
    if (vision && !(p.imageModel ?? info.vision)) continue;
    options.push({
      id: p.id,
      name: p.name,
      provider,
      model,
      local: !!info.local,
      label: info.label + ' · ' + model,
      task,
      rule: rule?.provider && rule.hasKey ? (vision ? 'vision' : 'reasoning') : undefined,
      reason: vision ? 'Анализ изображения' : 'Работа с кодом',
    });
  }
  return options;
}

const extensions = {
  javascript: 'js',
  js: 'js',
  json: 'json',
  python: 'py',
  py: 'py',
  html: 'html',
  css: 'css',
  tsx: 'tsx',
  typescript: 'ts',
  ts: 'ts',
  jsx: 'jsx',
  sql: 'sql',
  rust: 'rs',
  go: 'go',
  bash: 'sh',
  cpp: 'cpp',
  java: 'java',
};
export function extractCode(text) {
  const match = /\x60{3}([^\n]*)\n([\s\S]*?)(?:\n?\x60{3}|$)/.exec(text);
  if (!match) return { name: 'example.txt', text };
  const lang = match[1].trim().toLowerCase().split(/\s/)[0];
  return { name: 'example.' + (extensions[lang] || 'txt'), text: match[2] };
}
export function lineChanges(before, after) {
  if (before === after) return [];
  const a = before ? before.split('\n') : [],
    b = after ? after.split('\n') : [];
  let from = 0,
    end = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  while (end < a.length - from && end < b.length - from && a[a.length - 1 - end] === b[b.length - 1 - end])
    end++;
  return [
    ...a.slice(from, a.length - end).map((t) => '- ' + t),
    ...b.slice(from, b.length - end).map((t) => '+ ' + t),
  ];
}
export function regionPrompt(mode) {
  if (mode === 'translate') return 'Переведи видимый текст на русский язык. Сохрани структуру, имена и числа. Неразборчивые места отметь явно.';
  return 'Кратко объясни по-русски, что видно в выделенной области и что это означает. Если видна ошибка, подскажи первый шаг для её решения. Укажи, если информации недостаточно.';
}
