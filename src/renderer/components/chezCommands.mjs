const gestures = [
  [/^(?:помаши|помаши рукой|помаши мне)$/i, 'wave', 'Привет!'],
  [/^(?:прыгни|прыгай|подпрыгни)$/i, 'jump', 'Прыгаю!'],
  [/^(?:танцуй|потанцуй|давай потанцуем)$/i, 'dance', 'Давай!'],
  [/^(?:поклонись|сделай поклон)$/i, 'bow', 'С удовольствием!'],
  [/^(?:стой|остановись|останови прогулку)$/i, 'stay', 'Останусь здесь.'],
  [/^(?:иди дальше|продолжай прогулку|гуляй)$/i, 'resume', 'Иду дальше!'],
];

export async function command(text, api, animate, launch = true) {
  const clean = text
    .replace(/^чез[,\s]+/i, '')
    .replace(/[.!?]$/, '')
    .trim();
  if (animate) {
    for (const [pattern, name, reply] of gestures) {
      if (!pattern.test(clean)) continue;
      animate(name);
      return reply;
    }
  }
  if (/^(который час|сколько времени)$/i.test(clean))
    return new Date().toLocaleTimeString('ru', { timeStyle: 'short' });
  if (/^(команды|что ты умеешь)$/i.test(clean))
    return (
      'Попробуй «Запомни, что я учу Python», «Что ты помнишь?» или «Который час?». ' +
      (launch ? 'Можно сказать «Открой YouTube» или «Запусти …» с точным названием из библиотеки. ' : '') +
      (animate ? 'Во время прогулки скажи «Помаши», «Прыгни», «Потанцуй», «Стой» или «Иди дальше». ' : '') +
      'Через «Вкладки» можно пересказать страницу, перевести выделение или сравнить две панели. Команды «Громкость ВК 30%», «Поменяй панели местами», «Таймер на 10 минут», «Не беспокоить на час» и «Создай заметку: купить кофе» покажут план. Объедини действия через запятую. Заметку указывай последней.'
    );
  const target = clean.match(/^(?:открой|запусти)\s+(.+)$/i)?.[1];
  if (!target) return null;
  if (!launch) return 'Запуск сайтов и приложений отключён в профиле ассистента.';
  const sites = new Map([
    ['ютуб', 'youtube.com'],
    ['youtube', 'youtube.com'],
    ['гугл', 'google.com'],
    ['google', 'google.com'],
    ['вк', 'vk.com'],
    ['twitch', 'twitch.tv'],
  ]);
  const host = sites.get(target.toLowerCase()) || target.replace(/^https:\/\//i, '');
  if (/^(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/i.test(host)) {
    return (await api.chez.site('https://' + host)) ? 'Открываю ' + host : 'Не удалось открыть сайт.';
  }
  const { apps } = await api.apps.list();
  const matches = apps.filter((a) => a.name?.toLowerCase() === target.toLowerCase());
  if (matches.length !== 1)
    return matches.length
      ? 'Несколько совпадений. Выбери приложение в библиотеке.'
      : 'Не нашла «' + target + '». Проверь название в библиотеке или укажи домен сайта.';
  return (await api.apps.launch(matches[0].id)) ? 'Запускаю ' + target : 'Не удалось запустить приложение.';
}

export function buildMessages(system, history, text, images, device = false, vision = true) {
  const parts = text ? [{ type: 'text', text }] : [];
  for (const image of images) parts.push({ type: 'image_url', image_url: { url: image.base64 } });
  const user = { role: 'user', content: images.length ? parts : text };
  const request = [
    { role: 'system', content: system },
    ...history
      .filter((m) => !m.local && !m.dot && (!m.device || device) && m.content)
      .filter((m) => vision || typeof m.content === 'string')
      .slice(-24)
      .map(({ role, content }) => ({ role, content })),
    user,
  ];
  return { user, request };
}
