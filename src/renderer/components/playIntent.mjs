// Only complete, explicit user utterances can operate the transport.
export function playIntent(phrase) {
  const clean = phrase.toLowerCase().replace(/ё/g,'е').trim()
    .replace(/^(?:чез[,\s]+)?(?:пожалуйста[,\s]+)?/,'').replace(/[,.!? ]+$/,'').replace(/,? пожалуйста$/,'');
  const phrases = [
    ['next', /^(?:(?:включи|поставь|переключи на) )?(?:следующий трек|следующую песню|следующая песня|следующую композицию)$|^(?:переключи|пропусти) (?:трек|песню)$/],
    ['prev', /^(?:(?:включи|поставь|верни) )?(?:предыдущий трек|предыдущую песню|предыдущая песня|прошлый трек)$/],
    ['pause', /^(?:пауза|(?:поставь на паузу|останови|приостанови)(?: музыку| трек| песню)?|поставь (?:музыку|трек|песню) на паузу)$/],
    ['play', /^(?:продолжи|возобнови|включи) (?:музыку|воспроизведение|трек|песню)$/],
    ['shuffle', /^перемешай (?:музыку|треки|очередь|плейлист)$/],
    ['status', /^(?:что (?:сейчас )?играет|какой (?:сейчас )?трек|что за песня)$/],
    ['game', /^(?:во что я (?:сейчас )?играю|какая (?:сейчас )?игра (?:запущена|открыта)|сколько (?:времени )?я (?:уже )?играю)$/],
    ['hint', /^(?:подскажи по (?:этой |текущей )?игре|(?:дай )?подсказк[ау] (?:по игре|по прохождению|в игре)|помоги пройти (?:эту )?игру)(?:$|[ ,:])/],
  ];
  for (const [action,re] of phrases) if (re.test(clean)) return {action};
  const match=clean.match(/^(?:перемотай|отмотай)(?: трек| музыку)?(?: (вперед|назад))? на (\d{1,3}) (секунд[уы]?|минут[уы]?)(?: (вперед|назад))?$/);
  if (!match || !Number(match[2])) return null;
  const back = match[1] === 'назад' || match[4] === 'назад' || clean.startsWith('отмотай');
  return {action:'seek',delta:Number(match[2])*(match[3].startsWith('мин') ? 60 : 1)*(back ? -1 : 1)};
}

export function controlTrack(intent, track, send) {
  if (!track) return 'В главном окне пока нет активного плеера.';
  const {action,delta}=intent;
  if (action==='status') return [track.title,track.artist].filter(Boolean).join(' — ') + (track.paused ? '. На паузе.' : '.');
  if (action==='shuffle' && track.queue?.shuffled == null) return 'Этот плеер не поддерживает перемешивание.';
  if (action==='shuffle' && track.queue.shuffled) return 'Случайный порядок уже включён.';
  if (action==='seek') {
    if (!track.duration || !Number.isFinite(delta)) return 'Здесь перемотка недоступна.';
    send('seek',{time:Math.max(0,Math.min(track.duration,track.currentTime+delta))});
    return 'Перематываю.';
  }
  const lines = {pause:'Ставлю на паузу.',play:'Продолжаю воспроизведение.',prev:'Включаю предыдущий трек.',
    next:'Включаю следующий трек.',shuffle:'Перемешиваю очередь.'};
  if (!Object.hasOwn(lines,action)) return 'Не поняла команду плеера.';
  send(action);
  return lines[action];
}
