const networks = ['doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
  'an.yandex.ru', 'yabs.yandex.ru', 'ad.mail.ru'];
const vkNetworks = ['ad.mail.ru', 'ads.vk.com', 'ads.vk.ru'];
const matches = (host, domain) => host === domain || host.endsWith('.' + domain);

function shouldBlock({url, resourceType}, isVk, flags) {
  if (resourceType === 'mainFrame' || (!flags.global && !(isVk && flags.vk))) return false;
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(parsed.protocol)) return false;
  const host = parsed.hostname;
  if (flags.global && networks.some(domain => matches(host, domain))) return true;
  if (!isVk || !flags.vk) return false;
  if (vkNetworks.some(domain => matches(host, domain))) return true;
  if (!matches(host, 'vk.com') && !matches(host, 'vk.ru')) return false;
  return /^\/(?:audio_ads?|ads\/audio|method\/(?:audio\.getAds?|ads\.getAdsForAudio))(?:\/|$)/i.test(parsed.pathname);
}

function createFilter() {
  const sessions = new WeakSet();
  let flags = { global: false, vk: false };
  let blocked = 0;
  return {
    configure(value) { flags = { global: value?.global === true, vk: value?.vk === true }; },
    status() { return { ...flags, blocked }; },
    attach(ses, isVk, canRequest) {
      if (sessions.has(ses)) return;
      sessions.add(ses);
      const urls = ['http://*/*', 'https://*/*'];
      if (canRequest) urls.push('ws://*/*', 'wss://*/*');
      ses.webRequest.onBeforeRequest({urls}, (details, done) => {
        if (canRequest && !canRequest()) return done({ cancel: true });
        const cancel = shouldBlock(details, isVk, flags);
        if (cancel) blocked++;
        done({ cancel });
      });
    }
  };
}
module.exports = { createFilter, shouldBlock };
