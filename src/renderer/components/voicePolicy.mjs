// Vosk emits lower-case words without punctuation.
export const normalizeSpeech = (value) =>
  value
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^а-я0-9a-z]+/gi, ' ')
    .trim();

export function wakeInput(text, phrase, armed = false) {
  const trigger = normalizeSpeech(phrase);
  const line = normalizeSpeech(text);
  if (!line) return null;
  if (!trigger) return text;
  if (line === trigger) return '';
  if (line.startsWith(trigger + ' ')) return line.slice(trigger.length + 1);
  return armed ? text : null;
}

export function isStop(text, phrase) {
  const line = normalizeSpeech(text);
  return (
    line === 'стоп' ||
    line === 'замолчи' ||
    line === 'хватит' ||
    (!!phrase && line === normalizeSpeech(phrase) + ' стоп')
  );
}

export const isLocalModel = (provider) => ['ollama', 'lmstudio', 'lmstudio_tools', 'strata'].includes(provider);

// One explicit request. Never reuse the original conversation, attachments or profile.
export function cloudRequest(text, destination) {
  if (!text.trim() || !destination?.model || !destination.provider || isLocalModel(destination.provider))
    throw Error('Проверь облачную модель в разделе «Ассистенты → Подключения и правила».');
  return {
    provider: destination.provider,
    model: destination.model,
    skipCompression: true,
    messages: [{ role: 'user', content: text.trim() }],
  };
}

export function voiceStatus({ enabled, listening, speaking, wake, armed, partial }, busy) {
  if (speaking) return 'Отвечаю…';
  if (busy) return 'Готовлю ответ…';
  if (!enabled) return '';
  if (!listening) return 'Включаю микрофон…';
  if (wake && !armed && !partial) return 'Жду «' + wake + '»';
  return partial || 'Говори, я слушаю…';
}
// Short, bounded differences keep the selected voice and speed recognizable.
export function phraseTone(text) {
  const phrase = text.trim();
  if (/ошибк|сожал|груст|не удалось|жаль/i.test(phrase)) return { pitch: .96, pace: .95, pause: 165 };
  if (phrase.endsWith('?')) return { pitch: 1.07, pace: .97, pause: 185 };
  if (phrase.endsWith('!')) return { pitch: 1.05, pace: 1.035, pause: 140 };
  return { pitch: 1, pace: 1, pause: phrase.endsWith('.') ? 120 : 45 };
}
