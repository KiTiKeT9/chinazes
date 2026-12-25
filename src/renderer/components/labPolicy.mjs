export function assistantIntent(text) {
  const value = text.trim().replace(/^чез[,\s]+/i, '');
  const reminder = value.match(/^напомни(?: мне)?\s+(.+)/i);
  if (reminder) return { section: 'events', seed: reminder[1] };
  if (/^(перескажи|разбери|суммируй|опиши)\s+.*(ролик|видео|ютуб|youtube)/i.test(value))
    return { section: 'lab', mode: 'video', seed: value };
  if (/^(сравни цены|найди (?:обзоры|в интернете|в сети|цены))\s+/i.test(value))
    return { section: 'lab', mode: 'search', seed: value };
  if (
    /^(кодер и ревьюер|командой|вместе с кодером|попроси кодера)($|[,:\s])/i.test(value) ||
    /^команда чез[,: ]/i.test(value)
  )
    return { section: 'lab', mode: 'team', seed: value };
  if (
    /^запусти\s+(.+?)\s+и\s+открой\s+([^,]+)$/i.test(value) &&
    !/(?:слева|справа|сверху|снизу)/i.test(value)
  )
    return { section: 'lab', mode: 'launch', seed: value };
  return null;
}
export function reminderTime(text, now = Date.now()) {
  const match = text.match(/(?:^|\s)через\s+(\d{1,4})\s+(минут[ауы]?|час(?:а|ов)?|д(?:ень|ня|ней))(?:\s|$)/i);
  if (!match || Number(match[1]) < 1) return { text };
  const delay = Number(match[1]) * (/^час/i.test(match[2]) ? 60 : /^д/i.test(match[2]) ? 1440 : 1);
  const when = new Date(now + delay * 60000);
  return {
    text: text.replace(match[0], ' ').trim(),
    date: new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16),
  };
}
export function moodFor(text) {
  if (/ошибк|груст|сожал|трудно|проблем|сочувств|не удалось|жаль|опасн/i.test(text)) return -1;
  if (/отлично|поздравля|супер|классно|спасибо|рада|радуюсь|ура!|получилось|😊|🎉/i.test(text)) return 1;
  return 0;
}
export function readCaptions() {
  const tracks = [...document.querySelectorAll('video')]
    .flatMap((v) => [...v.textTracks])
    .filter((t) => t.cues?.length);
  const track = tracks.find((t) => t.mode === 'showing') || tracks[0];
  const cues = track ? [...track.cues].map((c) => c.text?.trim()) : [];
  const lines = cues.length
    ? cues
    : [
        ...document.querySelectorAll(
          'ytd-transcript-segment-renderer .segment-text, ytd-transcript-segment-renderer yt-formatted-string, transcript-segment-view-model .ytAttributedStringHost',
        ),
      ].map((el) => el.textContent.trim());
  const text = lines.filter((v, i) => v && v !== lines[i - 1]).join(' ');
  return { text: text.slice(0, 26000), truncated: text.length > 26000 };
}
export function researchLinks(rows) {
  return (rows || [])
    .flatMap((r) => {
      try {
        if (typeof r?.url !== 'string' || !/^(https?:)?\/\//i.test(r.url)) return [];
        let u = new URL(r.url, 'https://duckduckgo.com');
        if (/(^|\.)duckduckgo\.com$/.test(u.hostname) && u.searchParams.has('uddg'))
          u = new URL(u.searchParams.get('uddg'));
        if (!/^https?:$/.test(u.protocol) || u.username || u.password) return [];
        return [
          {
            title: String(r.title || u.hostname).slice(0, 200),
            url: u.href,
            snippet: String(r.snippet || '').slice(0, 700),
          },
        ];
      } catch {
        return [];
      }
    })
    .slice(0, 6);
}
