import { quiet } from './character.mjs';
import { moodFor } from './labPolicy.mjs';
import { originalService } from '../accounts.mjs';

// Delays in seconds between different suggestions and between unsolicited gestures.
export const rhythms = {
  off: { label: 'По запросу', hints: Infinity, music: Infinity, idle: Infinity },
  calm: { label: 'Редко', hints: 600, music: 180, idle: 120 },
  normal: { label: 'Умеренно', hints: 120, music: 60, idle: 30 },
  lively: { label: 'Чаще', hints: 30, music: 15, idle: 10 },
};
export function rhythm(prefs) {
  return Object.hasOwn(rhythms, prefs.chezInitiative) ? rhythms[prefs.chezInitiative] : rhythms.normal;
}
export function canInitiate(prefs, config, now = new Date()) {
  return rhythm(prefs) !== rhythms.off && !prefs.streamer && !prefs.dnd && !quiet(now, config);
}

// This identifier stays in the main renderer. Other windows receive only a start or stop.
export function songKey(id, track, mix, audio) {
  if (!id || !track || track.kind !== 'audio' || track.paused || track.muted || !(track.volume > 0) ||
      mix.muted || !(mix.volume > 0) || audio.calls.length || audio.quiet.includes(id) ||
      !audio.playing.includes(id)) return '';
  if (!track.live && !(track.duration >= 20)) return '';
  if (!(track.hasMetadata || track.artist || track.publicId || track.queue ||
      ['vk','spotify','yamusic','soundcloud','youtube-music'].includes(originalService(id)))) return '';
  return JSON.stringify([id, track.trackSerial, track.publicId || (track.hasMetadata ? track.title : ''), track.artist]);
}

export const expressions = {
  wave:    { label: 'Привет!', mood: 1, duration: 2.2 },
  joy:     { label: 'Ура!', mood: 1, duration: 2.3 },
  curious: { label: 'Интересно…', mood: 0, duration: 2.1 },
  support: { label: 'Я рядом', mood: -1, duration: 3 },
  bow:     { label: 'Всегда пожалуйста', mood: 1, duration: 2.4 },
  dance:   { label: 'В ритме', mood: 1, duration: 4 },
};

// Only label the current turn, never a history entry or a partial streaming token.
export function expressionFor(text, reply = false) {
  const line = text.trim().slice(-460);
  if (!line) return '';
  if (!reply && /^(?:чез[,\s]+)?(?:привет|доброе утро|добрый (?:день|вечер)|здравствуй|hello|hi)(?!\p{L})/iu.test(line)) return 'wave';
  if (/не (?:получилось|справил|могу справиться)|груст|тяжело|расстро|сочувств|обидно|жалко|😢|😭|💔/iu.test(line)) return 'support';
  if (!reply && /^(?:большое )?(?:спасибо|благодарю|thanks)(?!\p{L})/iu.test(line)) return 'bow';
  const mood = moodFor(line);
  if (mood < 0) return 'support';
  if (mood > 0 || /🥳|🤩|😁|победил|выиграл|(?<!\p{L})ура(?!\p{L})/iu.test(line)) return 'joy';
  if (!reply && /[?？]\s*$/.test(line)) return 'curious';
  return '';
}
