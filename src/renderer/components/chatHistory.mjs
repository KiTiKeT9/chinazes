export const mainThread = 'main';
export const threadPref = ({ id, project }) => 'chinazes:thread:' + JSON.stringify([id, project]);
export const chatKey = ({ id, project }, thread) =>
  thread === mainThread ? [id, project] : [id, project, thread];
// Numeric prefix sorts separately from string thread IDs. Lists never need the photos.
export const indexKey = ({ id, project }, thread) => [id, project, 0, thread];
export function messageText(message) {
  const { content } = message;
  if (typeof content === 'string') return content;
  return [content]
    .flat()
    .map((p) => (p?.type === 'image_url' ? '[Изображение]' : p?.text || ''))
    .join('\n');
}
export function describe(thread, chat, meta = {}) {
  const texts = chat.messages.map(messageText);
  const first = texts[chat.messages.findIndex((m) => m.role === 'user')] || texts[0] || '';
  const compact = (s) => s.replace(/\s+/g, ' ').trim();
  const title = meta.name || compact(first).slice(0, 64) || 'Новый чат';
  return {
    thread,
    title,
    name: meta.name || '',
    pinned: !!meta.pinned,
    updated: meta.updated || 0,
    count: texts.length,
    excerpt: compact(texts.at(-1) || '').slice(0, 100),
    search: texts.join('\n').toLocaleLowerCase('ru'),
    revision: chat.revision,
  };
}
export function findThreads(rows, term = '') {
  const search = term.trim().toLocaleLowerCase('ru');
  return rows
    .filter(
      (r) =>
        !r.deleted &&
        (!search || r.title.toLocaleLowerCase('ru').includes(search) || r.search.includes(search)),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated);
}
export function transcript(title, assistant, messages) {
  return [
    title,
    ...messages.map((m) => (m.role === 'user' ? 'Вы' : m.dot ? 'Dot' : m.author || assistant) + '\n' + messageText(m)),
  ].join('\n\n');
}
