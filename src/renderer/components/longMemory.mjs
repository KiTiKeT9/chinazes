export const kinds = {
  preference: 'Предпочтения',
  game: 'Игры',
  task: 'Дела',
  note: 'Заметки',
};

export function kindOf(fact) {
  if (Object.hasOwn(kinds, fact.kind)) return fact.kind;
  const text = fact.text.trim();
  if (/^(?:мне |я )?(?:нужно|надо|осталось|планирую|хочу закончить|не забудь|задача|дело)(?!\p{L})/iu.test(text)) return 'task';
  if (/(?:играю в |прохожу |прош[её]л |остановил(?:ся|ась) на |в игре |мой персонаж|уровень в |любимая игра|прохождение )/iu.test(text)) return 'game';
  if (/(?:предпочита|люблю |мне нравится|мне нравятся|мой любим|моя любим|не переношу|отвечай |обращайся ко мне)/iu.test(text)) return 'preference';
  return 'note';
}
export const isDone = fact => kindOf(fact) === 'task' && !!fact.done;
export const normalize = value => value.toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ').trim();
export function matchFacts(facts, category = 'all', query = '') {
  const words = normalize(query).split(' ');
  return facts.filter(f => {
    if (category === 'done' ? !isDone(f) : isDone(f) || (category !== 'all' && category !== kindOf(f))) return false;
    const text = normalize(f.text);
    return words.every(w => text.includes(w));
  }).sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
}
export function changeFact(profile, id, patch) {
  const fact = profile.facts.find(f => f.id === id && (!f.project || f.project === profile.project));
  if (!fact) throw Error('Запись больше недоступна.');
  const changes = {};
  if (typeof patch.done === 'boolean' && kindOf(fact) === 'task') changes.done = patch.done;
  if (typeof patch.pinned === 'boolean') changes.pinned = patch.pinned;
  return {...profile, facts:profile.facts.map(f => f === fact ? {...f, ...changes, updated:Date.now()} : f)};
}
export function memoryIntent(phrase) {
  const text = phrase.trim().replace(/^чез[,\s]+/i, '');
  const show = text.match(/^(?:покажи|назови|какие у меня|какие|что у меня в)\s+(?:мои\s+)?(предпочтения|игры|(?:незаверш[её]нные |открытые )?(?:дела|задачи)|выполненные (?:дела|задачи)|заметки в памяти)[?!.]*$/iu);
  if (show) {
    const label = show[1].toLowerCase();
    const category = label.startsWith('предпоч') ? 'preference' : label === 'игры' ? 'game' :
      label.startsWith('выполненные') ? 'done' : label.startsWith('заметки') ? 'note' : 'task';
    return {list:true, category};
  }
  const find = text.match(/^(?:найди|поищи) в памяти(?:[,\s:]+(.*))?$/iu);
  if (find) return {list:true, query:find[1]?.trim() || ''};
  const task = text.match(/^(?:добавь (?:задачу|дело|в дела)|запиши (?:задачу|дело)|запомни (?:задачу|дело))(?:[:\s,]+(.*))?$/iu);
  if (task) return {kind:'task', text:task[1]?.trim() || ''};
  const typed = text.match(/^запомни (игру|предпочтение|заметку)[:\s,]+(.*)$/iu);
  if (typed) return {kind:({игру:'game',предпочтение:'preference',заметку:'note'})[typed[1].toLowerCase()], text:typed[2].trim()};
  const finish = text.match(/^(заверши|закрой|верни|возобнови) (?:дело|задачу)[:\s,]+(.+)$/iu);
  if (finish) return {done:/^(заверши|закрой)$/iu.test(finish[1]), query:finish[2].trim()};
  return null;
}
export function taskChange(profile, command) {
  const matches = matchFacts(profile.facts.filter(f => !f.project || f.project === profile.project),
    command.done ? 'task' : 'done', command.query);
  const exact = matches.filter(f => normalize(f.text) === normalize(command.query));
  const choices = exact.length ? exact : matches;
  if (!choices.length) throw Error('Дело не найдено. Проверь название в разделе «Память».');
  if (choices.length !== 1) throw Error('Подходит несколько дел. Уточни название или выбери запись в разделе «Память».');
  const fact = choices[0];
  return {updated:changeFact(profile,fact.id,{done:command.done}), text:fact.text};
}
export function documentIntent(text) {
  const match = text.trim().match(/^(?:чез[,\s]+)?(?:найди|поищи|ищи) (?:в|по) (?:моих |моим )?(?:документах|документам|файлах|файлам|папках|папкам)(?:[\s:,]+([\s\S]*))?$/iu);
  return match ? {query:match[1]?.trim() || ''} : null;
}
