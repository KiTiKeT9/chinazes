export const defaults = {
  model: 'chez',
  outfit: 'classic',
  accessory: 'none',
  personality: 'calm',
  emotions: true,
  music: true,
  apps: true,
  sleep: true,
  ledge: false,
  interval: 0,
  quietStart: '22:00',
  quietEnd: '09:00',
};
export function character(profile) {
  return { ...defaults, ...profile.character };
}
export function quiet(now, { quietStart, quietEnd }) {
  const clock = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return quietStart > quietEnd
    ? clock >= quietStart || clock < quietEnd
    : clock >= quietStart && clock < quietEnd;
}
export function idleReaction(config, seconds, random = Math.random()) {
  if (config.sleep && seconds >= 90) return 'sleep';
  const choices =
    config.personality === 'lively'
      ? ['jump', 'wave', 'joy']
      : ['bow', 'wave', 'curious', 'curious'];
  return choices[Math.floor(random * choices.length)];
}
export function conversationStarter(config, index) {
  const lines =
    config.personality === 'lively'
      ? [
          'Какую музыку включим сегодня?',
          'Хочешь размяться вместе?',
          'Какой момент дня запомнился больше всего?',
        ]
      : [
          'Как проходит твой день?',
          'Есть идея, которую хочется записать?',
          'Хочешь сделать короткий перерыв?',
        ];
  return lines[index % lines.length];
}
