import { read } from '../hub.js';
export const logKey = (id) => 'chinazes:events:' + id;
export function activity(id) {
  const items = read(logKey(id), []);
  return Array.isArray(items) ? items : [];
}
// Labels only, never store document text, prompts, credentials, URLs or note bodies.
export function record(profile, action, status = 'Готово') {
  try {
    const item = { at: Date.now(), project: profile.project, action, status };
    localStorage.setItem(logKey(profile.id), JSON.stringify([item, ...activity(profile.id)].slice(0, 100)));
    window.dispatchEvent(new CustomEvent('chinazes-notification', {
      detail: { serviceId: 'cc-agent', serviceName: profile.name || 'Чез', payload: { title: action, body: status, silent: true } },
    }));
  } catch {
    console.warn('Не удалось сохранить событие студии.');
  }
}
