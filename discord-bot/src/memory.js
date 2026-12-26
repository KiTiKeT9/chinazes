import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const directory = fileURLToPath(new URL('../.data/memory/', import.meta.url));
const MAX_NOTES = 16;
const sensitive = /парол|секрет|токен|ключ|паспорт|адрес|телефон|почт|номер|карт[ыау]|диагноз|болею|лекарств|password|token|secret|api[_ -]?key|address|https?:|@|<[#:]|(?:\d[ ()+-]*){6}|[a-z0-9_-]{28}/iu;

// Only the author's own short statements are eligible. Never mine channel
// history or save the model's guesses about a person.
export function factFrom(text) {
  const input = text.trim().replace(/^чез[,\s]+/iu, '');
  if (sensitive.test(input) || /[\n\r]/.test(input)) return null;
  const explicit = /^запомни(?:\s+обо мне)?[,:]?\s+(?:что\s+)?/iu;
  const phrase = input.replace(explicit, '').split(/[.!;]/u)[0].trim();
  if (!phrase || phrase.length > 145 || phrase.includes('?')) return null;
  const name = /^(?:меня зовут|зови меня|называй меня)\s+([\p{L}\p{N}_-]{1,32}(?: [\p{L}-]{1,24})?)$/iu.exec(phrase);
  if (name) return { kind: 'name', text: 'Обращаться ко мне — ' + name[1] };
  if (explicit.test(input) ||
      /^(?:я (?:люблю|предпочитаю|увлекаюсь|изучаю|играю в|занимаюсь)|мне нрав(?:ится|ятся)|мо[йяёеи] любим\p{L}+)\s+\S/iu.test(phrase)) {
    return { kind: 'note', text: phrase };
  }
  return null;
}

export class Notes {
  constructor(root = directory) { this.root = root; }

  file({ guildId, userId, channelId }) {
    if (![guildId, userId, channelId].every(id => typeof id === 'string' && /^\d{1,20}$/.test(id))) {
      throw new Error('Invalid Discord ID');
    }
    return path.join(this.root, guildId, userId + '.json');
  }

  read(who) {
    const file = this.file(who);
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (typeof data.enabled !== 'boolean' || !Array.isArray(data.notes) ||
          data.notes.some(n => !n || typeof n.text !== 'string' || typeof n.channelId !== 'string')) {
        throw new Error('Invalid memory file');
      }
      return data;
    } catch (err) {
      if (err.code === 'ENOENT') return { enabled: true, notes: [] };
      throw err;
    }
  }

  write(who, data) {
    const file = this.file(who);
    if (data.enabled && !data.notes.length) return fs.rmSync(file, { force: true });
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      fs.renameSync(temp, file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  remember(who, data, fact) {
    if (!data.enabled || !fact) return false;
    const notes = data.notes.filter(note => note.channelId !== who.channelId ||
      (note.text.toLowerCase() !== fact.text.toLowerCase() && !(fact.kind === 'name' && note.kind === 'name')));
    notes.push({ channelId: who.channelId, ...fact, at: new Date().toISOString() });
    data.notes = notes.slice(-MAX_NOTES);
    this.write(who, data);
    return true;
  }
}
