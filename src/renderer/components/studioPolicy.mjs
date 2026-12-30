import { actionCandidate } from './assistantActions.mjs';
import { saveFact } from './assistants.mjs';
export const skills = {
  music: ['Звук', 'Плеер, перемотка и громкость вкладок', 'Громкость ВК 30%'],
  vision: ['Зрение', 'Фото, текст вкладок и снимки выбранной вкладки, окна или экрана'],
  memory: ['Память', 'Использовать факты в ответах и командах'],
  launch: ['Запуск', 'Открывать приложения и сайты', 'Открой YouTube'],
  search: ['Поиск в сети', 'Искать через DuckDuckGo или SearXNG, уточнять тему по прошлому запросу и читать страницы с цитатами'],
  notes: ['Заметки', 'Добавлять записи в Chinazes', 'Создай заметку: '],
  translate: ['Перевод', 'Переводить выбранный текст'],
  documents: ['Документы', 'Искать в выбранных папках и разбирать TXT, Markdown и CSV'],
  controls: ['Управление', 'Панели, игровые сеансы, таймеры и уведомления', 'Таймер на 25 минут'],
  scripts: ['Сценарии', 'Запускать свои последовательности команд'],
};
export function allowed(p, key) {
  if (!Object.hasOwn(skills, key)) return false;
  if (key === 'launch' || key === 'memory') return !!p[key];
  return p.skills?.[key] ?? !['search', 'scripts', 'documents'].includes(key);
}
export function permission(p, key, value) {
  if (!Object.hasOwn(skills, key)) throw Error('Неизвестный навык.');
  if (key === 'launch' || key === 'memory') return { ...p, [key]: value };
  return { ...p, skills: { ...p.skills, [key]: value } };
}
export function requireSkills(profile, keys) {
  for (const k of new Set(keys)) {
    if (!allowed(profile, k))
      throw Error('В студии отключён навык «' + (skills[k]?.[0] || 'Неизвестный') + '».');
  }
}
export function stepSkills(steps) {
  const byKind = {
    open: 'launch',
    mix: 'music',
    note: 'notes',
    timer: 'controls',
    layout: 'controls',
    swap: 'controls',
    dnd: 'controls',
  };
  return [...new Set(steps.map((s) => byKind[s.kind]))];
}
export function parseRecipe(raw) {
  if (typeof raw !== 'string' || raw.length > 12000) throw Error('Сценарий слишком большой.');
  let item;
  try {
    item = JSON.parse(raw);
  } catch {
    throw Error('Проверь синтаксис JSON.');
  }
  if (
    item?.version !== 1 ||
    typeof item.name !== 'string' ||
    !item.name.trim() ||
    item.name.length > 48 ||
    !Array.isArray(item.steps) ||
    item.steps.length < 1 ||
    item.steps.length > 8 ||
    Object.keys(item).some((k) => !['name', 'version', 'steps'].includes(k))
  )
    throw Error('Укажи версию 1, название и от 1 до 8 команд.');
  if (item.steps.some((s) => typeof s !== 'string' || s.length > 2000 || !actionCandidate(s)))
    throw Error('Допускаются только встроенные команды Chinazes.');
  return { version: 1, name: item.name.trim(), steps: item.steps.map((line) => line.trim()) };
}
export function transferFacts(source, target, ids, project) {
  if (source.id === target.id && source.project === project)
    throw Error('Выбери другой проект или ассистента.');
  const facts = source.facts.filter(
    (f) => ids.includes(f.id) && (!f.project || f.project === source.project),
  );
  if (!facts.length || facts.length !== ids.length) throw Error('Выбери актуальные воспоминания.');
  let next = target;
  for (const f of facts) {
    next = saveFact(next, f.text, undefined, project, {kind:f.kind, device:f.device, done:f.done});
  }
  return next;
}
export function suggestion(text) {
  const value = text.trim().replace(/[.!?]+$/, '');
  if (
    value.length > 180 ||
    value.includes('?') ||
    /https?:|@|\d{6}|ключ|парол|код доступа|токен/i.test(value)
  )
    return '';
  return /^(?:мне нравится|меня зовут|мне (?:нужно|осталось)|я (?:люблю|предпочитаю|изучаю|учу|работаю|играю в|прохожу|планирую))\s+\S+/i.test(value)
    ? value
    : '';
}
export function readDocument(name, text) {
  if (!/\.(txt|md|csv)$/i.test(name) || !text.trim() || text.includes('\0'))
    throw Error('Выбери текстовый файл TXT, MD или CSV в UTF-8.');
  if (text.length > 24000) throw Error('Выбери отрывок до 24 000 символов.');
  return text;
}
