export const aliases = {
  вк: 'vk',
  вконтакте: 'vk',
  ютуб: 'youtube',
  ютюб: 'youtube',
  спотифай: 'spotify',
  телеграм: 'telegram',
  телеграмм: 'telegram',
  дискорд: 'discord',
  лолка: 'lolka',
  лолку: 'lolka',
  тикток: 'tiktok',
  твич: 'twitch',
  гугл: 'google',
  'яндекс музыка': 'yamusic',
  стим: 'steam',
};
const normalize = (value) => value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
const sides = { слева: 0, справа: 1, сверху: 0, снизу: 1 };
const units = { сек: 1, с: 1, мин: 60, м: 60, ч: 3600 };
const numbers = {
  ноль: 0,
  один: 1,
  одну: 1,
  одна: 1,
  два: 2,
  две: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
  одиннадцать: 11,
  двенадцать: 12,
  тринадцать: 13,
  четырнадцать: 14,
  пятнадцать: 15,
  шестнадцать: 16,
  семнадцать: 17,
  восемнадцать: 18,
  девятнадцать: 19,
  двадцать: 20,
  тридцать: 30,
  сорок: 40,
  пятьдесят: 50,
  шестьдесят: 60,
  семьдесят: 70,
  восемьдесят: 80,
  девяносто: 90,
  сто: 100,
};
function numeric(value) {
  return value
    .replace(/(?:^|\s)([а-я]+)(?: ([а-я]+))?$/u, (raw, a, b) => {
      if (numbers[a] >= 20 && numbers[a] < 100 && numbers[b] > 0 && numbers[b] < 10)
        return ' ' + (numbers[a] + numbers[b]);
      if (b && numbers[b] != null) return ' ' + a + ' ' + numbers[b];
      if (!b && numbers[a] != null) return ' ' + numbers[a];
      return raw;
    })
    .trim();
}
function duration(raw) {
  const value = normalize(raw).replace(
    /^(.+) ((?:секунд|минут|час)[а-я]*)$/,
    (_, n, u) => numeric(n) + ' ' + u,
  );
  const m = value
    .replace(/^(\d+)(?=[а-я])/u, '$1 ')
    .match(/^(?:(\d{1,5}|[а-я]+)\s+)?(секунд[аыу]?|сек|с|минут[аыу]?|мин|м|час(?:а|ов)?|ч)$/u);
  if (!m) throw Error('Укажи время, например «15 минут» или «час».');
  const unit = m[2]
    .replace(/^секунд.*$/, 'сек')
    .replace(/^минут.*$/, 'мин')
    .replace(/^час.*$/, 'ч');
  const seconds = (m[1] ? numbers[m[1]] || Number(m[1]) : 1) * units[unit];
  if (!(seconds >= 1 && seconds <= 86400)) throw Error('Выбери интервал от одной секунды до суток.');
  return {
    ms: seconds * 1000,
    time:
      seconds % 3600 === 0
        ? seconds / 3600 + ' ч'
        : seconds % 60 === 0
          ? seconds / 60 + ' мин'
          : seconds + ' с',
  };
}

function serviceByName(name, services) {
  const target = normalize(name);
  const found = services.filter(
    (s) => !s.virtual && (normalize(s.name) === target || s.id === target || s.id === aliases[target]),
  );
  if (found.length > 1) throw Error('Совпало несколько приложений. Уточни название.');
  return found[0];
}
const clean = (value) =>
  value
    .trim()
    .replace(/^чез[,\s]+/i, '')
    .replace(/[.!?]$/, '')
    .trim();
const start =
  /^(?:открой|запусти|(?:поменяй|переставь|расположи) (?:местами )?(?:окна|панели)|громкость|поставь громкость|установи громкость|выключи звук|включи звук|отключи уведомления|включи уведомления|выключи уведомления|не беспокоить|таймер|поставь таймер|заведи таймер|отмени таймер|останови таймер|создай заметку|добавь заметку|заметка)(?:\s|:|$)/i;
export const actionCandidate = (text) => start.test(clean(text));
const notePattern = /^(?:(?:создай|добавь) заметку|заметка)[:\s]+([\s\S]+)$/i;

export function planActions(text, services, launch) {
  if (!actionCandidate(text)) return null;
  // Everything after a note prefix is literal text, even when it resembles another command.
  const source = text.trim().replace(/^чез[,\s]+/i, '');
  const marker = source.search(/(?:^|[,;\n]\s*(?:и\s+)?|\sи\s+)(?:(?:создай|добавь) заметку|заметка)[:\s]/i);
  let head = marker < 0 ? source : source.slice(0, marker);
  // Vosk may return words, digits, or a mixture. Keep text inside notes verbatim.
  const size = head.match(/\s+(?:в пропорции\s+)?([\dа-я]+)(?:\s+(?:на|к)\s+|\s*[\/:]\s*)([\dа-я]+)[.!?]?$/i);
  let ratio;
  if (
    size &&
    /^(?:открой|запусти|расположи)\s/i.test(head) &&
    /(?:слева|справа|сверху|снизу|рядом|друг над другом)[,\s]*$/i.test(head.slice(0, size.index))
  ) {
    const [a, b] = size.slice(1).map((s) => numbers[s.toLowerCase()] ?? Number(s));
    if (!Number.isInteger(a) || a < 15 || a > 85 || a + b !== 100)
      throw Error('Выбери пропорции от 15 на 85 до 85 на 15. В сумме нужно 100.');
    ratio = a / 100;
    head = head.slice(0, size.index).replace(/,$/, '');
  }
  // Offline speech recognition usually drops punctuation between steps.
  const parts = head
    .replace(/(слева|справа|сверху|снизу)\s+(?!и\s)/gi, '$1, ')
    .split(/[,;\n]+(?:\s*и\s+)?|\s+и\s+/i)
    .map(clean)
    .filter(Boolean);
  if (marker >= 0) parts.push(source.slice(marker).replace(/^(?:[,;\n]\s*(?:и\s+)?|\sи\s+)\s*/i, ''));
  if (parts.length > 8) throw Error('Раздели команду на группы до 8 действий.');
  const steps = [];
  for (const part of parts) {
    let m = part.match(notePattern);
    if (m) {
      const value = m[1].trim();
      if (!value || value.length > 2000) throw Error('Для заметки нужно от 1 до 2000 символов.');
      steps.push({ kind: 'note', value, label: 'Создать заметку «' + value + '»' });
      continue;
    }
    const str = normalize(part);
    if (/^(поменяй|переставь) (?:панели местами|местами панели|окна местами|местами окна)$/.test(str)) {
      steps.push({ kind: 'swap', label: 'Поменять панели местами' });
      continue;
    }
    m = str.match(/^расположи (?:панели|окна) (рядом|друг над другом)$/);
    if (m) {
      steps.push({
        kind: 'layout',
        axis: m[1] === 'рядом' ? 'row' : 'column',
        label: 'Расположить панели ' + m[1],
      });
      continue;
    }
    m = str.match(/^(?:отключи уведомления|выключи уведомления|не беспокоить)(?: на (.+))?$/);
    if (m || str === 'включи уведомления') {
      const span = m?.[1] && duration(m[1]);
      steps.push({
        kind: 'dnd',
        value: !!m,
        ms: span?.ms || 0,
        label: m
          ? 'Включить «Не беспокоить»' + (span ? ' на ' + span.time : '')
          : 'Выключить «Не беспокоить»',
      });
      continue;
    }
    m = str.match(/^(?:(?:поставь|заведи) )?таймер (?:на )?(.+)$/);
    if (m) {
      const span = duration(m[1]);
      steps.push({ kind: 'timer', ms: span.ms, label: 'Запустить таймер на ' + span.time });
      continue;
    }
    if (/^(отмени|останови) таймер$/.test(str)) {
      steps.push({ kind: 'timer', ms: 0, label: 'Остановить таймер' });
      continue;
    }
    const volume = str.replace(/\s*(?:%|процент(?:а|ов)?)$/, '');
    m = numeric(volume).match(/^(?:(?:поставь|установи) )?громкость (.+?) (?:на )?(\d{1,3})$/);
    const sound = str.match(/^(выключи|включи) звук (?:в )?(.+)$/);
    if (m || sound) {
      const name = m ? m[1] : sound[2];
      const svc = serviceByName(name, services);
      if (!svc) throw Error('Сервис «' + name + '» не включён в боковой панели.');
      if (m && Number(m[2]) > 100) throw Error('Громкость должна быть от 0 до 100%.');
      steps.push({
        kind: 'mix',
        id: svc.id,
        patch: m ? { volume: Number(m[2]), muted: false } : { muted: sound[1] === 'выключи' },
        label: m
          ? 'Громкость ' + svc.name + ' · ' + Number(m[2]) + '%'
          : (sound[1] === 'выключи' ? 'Выключить' : 'Включить') + ' звук · ' + svc.name,
      });
      continue;
    }
    m = str.match(/^(?:(открой|запусти) )?(.+?)(?: (слева|справа|сверху|снизу))?$/);
    if (m && (m[1] || m[3] || steps.at(-1)?.kind === 'open')) {
      const svc = serviceByName(m[2], services);
      if (!svc && parts.length === 1 && m[1] && !m[3]) return null; // existing library / HTTPS command
      if (!launch) throw Error('Запуск приложений отключён в профиле ассистента.');
      if (!svc) throw Error('Не найдено включённое приложение «' + m[2] + '».');
      const previous = steps.find((s) => s.kind === 'open');
      const side =
        m[3] ??
        (previous
          ? previous.axis === 'column'
            ? previous.side
              ? 'сверху'
              : 'снизу'
            : previous.side
              ? 'слева'
              : 'справа'
          : '');
      if (
        previous &&
        (steps.filter((s) => s.kind === 'open').length >= 2 ||
          (previous.side ?? 0) === sides[side] ||
          (previous.axis && (previous.axis === 'column') !== ['сверху', 'снизу'].includes(side)))
      )
        throw Error('Выбери две разные стороны. Например, «Открой ВК слева и YouTube справа».');
      steps.push({
        kind: 'open',
        id: svc.id,
        side: sides[side],
        axis: side ? (['сверху', 'снизу'].includes(side) ? 'column' : 'row') : null,
        label: 'Открыть ' + svc.name + (side ? ' ' + side : ''),
      });
      continue;
    }
    throw Error('Не удалось разобрать «' + part + '». Открой «Команды», чтобы посмотреть примеры.');
  }
  if (ratio) {
    const step = steps.find((s) => s.kind === 'layout') || steps.filter((s) => s.kind === 'open').at(1);
    if (!step) throw Error('Для пропорций укажи две панели.');
    step.ratio = ratio;
    step.label += ' · ' + Math.round(100 * ratio) + ' / ' + Math.round(100 * (1 - ratio));
  }
  if (steps.filter((s) => s.kind === 'timer').length > 1) throw Error('Можно задать один таймер за раз.');
  return steps;
}

// Resolve slots without unmounting existing webviews, including workspace copies.
export function layoutFor(panes, steps, axis, serviceOf) {
  let { left, right } = panes;
  for (const step of steps) {
    if (step.kind === 'open') {
      const before = step.side !== 1;
      const target = before ? left : right;
      const other = before ? right : left;
      if (serviceOf(target) !== step.id) {
        if (
          serviceOf(other) === step.id &&
          steps.filter((s) => s.kind === 'open' && s.id === step.id).length === 1
        ) {
          if (!target && !steps.some((s) => s.kind === 'open' && s.id !== step.id))
            throw Error('Выбери ещё одно приложение для разделения экрана.');
          [left, right] = [right, left];
        } else {
          const slot =
            panes.mounted.find((k) => k !== other && serviceOf(k) === step.id) ||
            (step.id === other ? step.id + ':copy' : step.id);
          if (before) left = slot;
          else right = slot;
        }
      }
      axis = step.axis || axis;
    } else if (step.kind === 'swap' || step.kind === 'layout') {
      if (!left || !right) throw Error('Для этого действия нужны две панели.');
      if (step.kind === 'swap') [left, right] = [right, left];
      else axis = step.axis;
    }
  }
  if (!left && right) throw Error('Сначала выбери приложение для первой панели.');
  return { slots: [left, right].filter(Boolean), axis };
}
