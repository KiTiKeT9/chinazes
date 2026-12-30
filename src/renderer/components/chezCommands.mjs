const gestures = [
  [/^(?:помаши|помаши рукой|помаши мне)$/i, 'wave', 'Привет!'],
  [/^(?:прыгни|прыгай|подпрыгни)$/i, 'jump', 'Прыгаю!'],
  [/^(?:танцуй|потанцуй|давай потанцуем)$/i, 'dance', 'Давай!'],
  [/^(?:поклонись|сделай поклон)$/i, 'bow', 'С удовольствием!'],
  [/^(?:стой|остановись|останови прогулку)$/i, 'stay', 'Останусь здесь.'],
  [/^(?:иди дальше|продолжай прогулку|гуляй)$/i, 'resume', 'Иду дальше!'],
];

// Only an explicit user request can launch a library item. Never infer a target
// from model output, a website, or a fuzzy substring of an executable name.
const aliases = new Map([
  ['вар тандер','war thunder'],['вар тандэр','war thunder'],['вар тандерр','war thunder'],['вар сандер','war thunder'],['вартандер','war thunder'],
  ['вар тундра','war thunder'],['вар тандр','war thunder'],['вор тандер','war thunder'],
  ['варфрейм','warframe'],['дота два','dota 2'],['дота 2','dota 2'],['кс два','counter-strike 2'],
  ['скайрим','the elder scrolls v skyrim'],['майнкрафт','minecraft'],
]);
const normalized = s => s.toLowerCase().replace(/ё/g,'е').replace(/[«»"“”®™]/g,'')
  .replace(/[-–—_:]+/g,' ').replace(/\s+/g,' ').trim();
const identity = s => {
  const name=normalized(s);
  return aliases.get(name)||name;
};
const cleanTarget=s=>s.trim().replace(/^(?:пожалуйста[,\s]+)?(?:игру |приложение )?/iu,'')
  .replace(/\s+(?:у меня )?на (?:мо[её]м )?(?:пк|компьютере|компе)$/iu,'')
  .replace(/\s+(?:это|это же) (?:игра|приложение)$/iu,'').trim();
const pronoun=/^(?:е[её]|его|эту игру|игру|эту|это|это приложение|последнюю игру)$/iu;
const launchVerb=/^(?:чез[,\s]+)?(?:открой|запусти)\s+(.+?)\s*[.!?]?$/iu;

function previousTarget(history,apps) {
  const last=history.filter(m=>m.role==='user').at(-1);
  if(!last||typeof last.content!=='string'||last.dot||last.content.length>128) return '';
  const phrase=last.content.trim().replace(/[.!?]+$/,'');
  const target=cleanTarget(phrase.match(launchVerb)?.[1]||phrase);
  if(!target||pronoun.test(target))return '';
  return apps.some(a=>a.name && normalized(a.name)===identity(target))?target:'';
}

// A correction after a failed launch is a suggestion, never a new launch.
export async function librarySuggestion(text,api,history) {
  if(!history.length||text.length>100||launchVerb.test(text))return null;
  const last=history.at(-1);
  if(!last.local||last.role!=='assistant'||!/^(Не нашла «|Уточни название игры)/.test(last.content))return null;
  const match=identity(cleanTarget(text.replace(/[.!?]+$/,'')));
  if(!match)return null;
  const {apps=[]}=await api.apps.list();
  const hits=apps.filter(a=>a.name&&normalized(a.name)===match);
  return hits.length===1?hits[0].name:null;
}

export async function command(text, api, animate, launch = true, history = [], start = id=>api.apps.launch(id)) {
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
      'Для дел скажи «Добавь дело проверить микрофон», «Покажи дела» или «Заверши дело проверить микрофон». После выбора папки в Студии попробуй «Найди в документах настройки звука». ' +
      (launch ? 'Можно сказать «Открой YouTube» или «Запусти …» с точным названием из библиотеки. ' : '') +
      (animate ? 'Во время прогулки скажи «Помаши», «Прыгни», «Потанцуй», «Стой» или «Иди дальше». ' : '') +
      'Для музыки скажи «Следующий трек», «Поставь музыку на паузу», «Перемотай на 15 секунд» или «Что играет?». Спроси «Во что я играю?» или «Подскажи по игре, как пройти босса?». При запросе подсказки название игры получит выбранная модель. ' +
      'Через «Вкладки» можно пересказать страницу, перевести выделение или сравнить две панели. Команды «Громкость ВК 30%», «Поменяй панели местами», «Таймер на 10 минут», «Не беспокоить на час» и «Создай заметку: купить кофе» покажут план. Объедини действия через запятую. Заметку указывай последней.'
    );
  const target = clean.match(launchVerb)?.[1];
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
  const { apps=[] } = await api.apps.list();
  let name=cleanTarget(target);
  if(pronoun.test(name)){
    name=previousTarget(history,apps);
    if(!name) return 'Уточни название игры или приложения из библиотеки.';
  }
  const exact=apps.filter(a=>a.name?.toLowerCase()===target.toLowerCase());
  const matches=exact.length?exact:apps.filter(a=>a.name && normalized(a.name)===identity(name));
  if (matches.length !== 1)
    return matches.length
      ? 'Несколько совпадений. Выбери приложение в библиотеке.'
      : 'Не нашла «' + target + '». Проверь название в библиотеке или укажи домен сайта.';
  return (await start(matches[0].id)) ? 'Запускаю ' + matches[0].name : 'Не удалось запустить приложение.';
}

export function conversationPrompt(system, spoken) {
  return system + '\nУчитывай, зачем собеседник упомянул предмет в предыдущей реплике. Уточнение названия игры после просьбы запустить её не является просьбой пересказать описание. Запуск выполняет только Chinazes. Не сообщай об успехе без результата команды. Отвечая на русском, пиши естественно, без случайных иноязычных вставок. Сохраняй исходные названия игр и программ.' +
    (spoken ? '\nОтвет будет озвучен. Используй короткие фразы без эмодзи, Markdown и списков. Не произноси названия знаков препинания.' : '');
}

export function buildMessages(system, history, text, images, device = false, vision = true, dynamicHistory = false) {
  const parts = text ? [{ type: 'text', text }] : [];
  for (const image of images) parts.push({ type: 'image_url', image_url: { url: image.base64 } });
  const user = { role: 'user', content: images.length ? parts : text };
  const request = [
    { role: 'system', content: system },
    ...history
      .filter((m) => (!m.local || (dynamicHistory && device && m.libraryCommand===true)) && !m.dot && (!m.device || device) && m.content)
      .filter((m) => vision || typeof m.content === 'string')
      .slice(dynamicHistory ? 0 : -24)
      .map(({ role, content }) => ({ role, content })),
    user,
  ];
  return { user, request };
}
