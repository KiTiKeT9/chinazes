// Injected via session.setPreloads() into every webview.
// Stubs WebAuthn / passkey APIs so sites that probe `navigator.credentials.get()`
// don't trigger the Windows "Select a passkey" dialog.

const { webFrame, ipcRenderer, contextBridge } = require('electron');

// Expose a tiny bridge inside webview so user plugins (CSS+JS injected via
// applyPlugins) can ask the host app to perform privileged actions like
// downloading a video into the notes folder. We use sendToHost so the request
// reaches the parent <webview>'s host (renderer App), which then forwards via
// the main-IPC bridge.
try {
  // Older webviews have no contextBridge; fall back to direct window prop.
  const guestApi = {
    downloadVideo: (url) => ipcRenderer.sendToHost('chinazes:download-video', url),
    ai: {
      // Plugins can ask the host AI: messages = [{role, content}, ...].
      // Returns a Promise resolving with { reply, model } or rejecting.
      chat: (args) => ipcRenderer.invoke('ai:chat', args || {}),
      getConfig: () => ipcRenderer.invoke('ai:get-config'),
      // Streaming variant. onChunk(deltaText), onDone({error?}). Returns
      // cancel(): unbind listeners (does not abort the upstream request).
      chatStream: (args, onChunk, onDone) => {
        const requestId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const chunkFn = (_e, p) => { if (p?.requestId === requestId && p.delta) { try { onChunk?.(p.delta); } catch {} } };
        const doneFn  = (_e, p) => {
          if (p?.requestId !== requestId) return;
          ipcRenderer.removeListener('ai:stream-chunk', chunkFn);
          ipcRenderer.removeListener('ai:stream-done', doneFn);
          try { onDone?.(p); } catch {}
        };
        ipcRenderer.on('ai:stream-chunk', chunkFn);
        ipcRenderer.on('ai:stream-done', doneFn);
        ipcRenderer.send('ai:chat-stream', { requestId, ...(args || {}) });
        return () => {
          ipcRenderer.removeListener('ai:stream-chunk', chunkFn);
          ipcRenderer.removeListener('ai:stream-done', doneFn);
        };
      },
    },
  };
  if (typeof contextBridge !== 'undefined' && contextBridge.exposeInMainWorld) {
    contextBridge.exposeInMainWorld('chinazesGuest', guestApi);
  } else {
    window.chinazesGuest = guestApi;
  }
} catch {}

const stub = `(() => {
  try {
    const denyError = () => {
      const e = new Error('NotAllowedError');
      e.name = 'NotAllowedError';
      return e;
    };
    if (navigator.credentials) {
      const origGet = navigator.credentials.get?.bind(navigator.credentials);
      navigator.credentials.get = (opts) => {
        // Conditional mediation = passive autofill probe (VK QR, Google login,
        // etc. silently call this to listen for passkey autofill). Rejecting
        // it makes some sites break their auth flow. Return a never-resolving
        // promise instead — the page treats this as "no passkey available".
        if (opts && opts.mediation === 'conditional') {
          return new Promise(() => {});
        }
        // Active passkey requests still get denied so Windows Hello UI never appears.
        return Promise.reject(denyError());
      };
      navigator.credentials.create = () => Promise.reject(denyError());
    }
    if (window.PublicKeyCredential) {
      window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(false);
      window.PublicKeyCredential.isConditionalMediationAvailable               = () => Promise.resolve(false);
    }
    // navigator.userAgentData — strict sites (Spotify, VK, banks) read this JS
    // API directly to fingerprint the browser. Electron's default leaks
    // "Chromium" + "Not A Brand"; we override with Chrome 135 brand info that
    // matches the Sec-CH-UA headers we rewrite in the main process.
    try {
      const brands = [
        { brand: 'Google Chrome', version: '135' },
        { brand: 'Chromium',      version: '135' },
        { brand: 'Not.A/Brand',   version: '99'  },
      ];
      const fullVersions = brands.map(b => ({ brand: b.brand, version: b.version + '.0.0.0' }));
      const data = {
        brands,
        mobile: false,
        platform: 'Windows',
        getHighEntropyValues: (keys) => Promise.resolve({
          architecture: 'x86',
          bitness: '64',
          brands,
          fullVersionList: fullVersions,
          mobile: false,
          model: '',
          platform: 'Windows',
          platformVersion: '15.0.0',
          uaFullVersion: '135.0.0.0',
          wow64: false,
          ...Object.fromEntries((keys || []).map(k => [k, undefined])),
        }),
        toJSON: () => ({ brands, mobile: false, platform: 'Windows' }),
      };
      Object.defineProperty(navigator, 'userAgentData', { value: data, configurable: true });
    } catch {}
    // navigator.userAgent — Google and other sites detect "Electron" in the UA
    // string and block login. We strip it to look like regular Chrome.
    try {
      const chromeUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36';
      Object.defineProperty(navigator, 'userAgent', {
        value: chromeUA,
        writable: false,
        configurable: true,
      });
      // Also override appVersion and platform to match
      Object.defineProperty(navigator, 'appVersion', {
        value: '5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
        writable: false,
        configurable: true,
      });
      Object.defineProperty(navigator, 'platform', {
        value: 'Win32',
        writable: false,
        configurable: true,
      });
      // Google checks vendor and webdriver
      Object.defineProperty(navigator, 'vendor', {
        value: 'Google Inc.',
        writable: false,
        configurable: true,
      });
      Object.defineProperty(navigator, 'webdriver', {
        value: false,
        writable: false,
        configurable: true,
      });
      // Add fake window.chrome object if missing
      if (!window.chrome) {
        window.chrome = {
          loadTimes: () => {},
          csi: () => {},
          app: { isInstalled: false },
        };
      }
      // Set languages like real Chrome
      Object.defineProperty(navigator, 'languages', {
        value: ['ru-RU', 'ru', 'en-US', 'en'],
        writable: false,
        configurable: true,
      });
      // Hardware specs like typical desktop
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        value: 8,
        writable: false,
        configurable: true,
      });
      Object.defineProperty(navigator, 'deviceMemory', {
        value: 8,
        writable: false,
        configurable: true,
      });
      // Max touch points (desktop = 0)
      Object.defineProperty(navigator, 'maxTouchPoints', {
        value: 0,
        writable: false,
        configurable: true,
      });
      // PDF viewer plugin (Chrome always has this)
      try {
        const mimeTypes = [
          { type: 'application/pdf', suffixes: 'pdf', description: 'Portable Document Format', enabledPlugin: { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer' } },
          { type: 'application/x-google-chrome-pdf', suffixes: 'pdf', description: 'Portable Document Format', enabledPlugin: { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer' } }
        ];
        Object.defineProperty(navigator, 'mimeTypes', {
          value: mimeTypes,
          writable: false,
          configurable: true,
        });
        Object.defineProperty(navigator, 'plugins', {
          value: [
            { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 2, item: (i) => mimeTypes[i] },
            { name: 'Native Client', filename: 'internal-nacl-plugin', description: '', length: 0 },
          ],
          writable: false,
          configurable: true,
        });
      } catch {}
      // Enhanced chrome object with runtime
      if (window.chrome) {
        window.chrome.runtime = window.chrome.runtime || {
          id: undefined,
          OnInstalledReason: { CHROME_UPDATE: 'chrome_update', INSTALL: 'install', SHARED_MODULE_UPDATE: 'shared_module_update', UPDATE: 'update' },
          OnRestartRequiredReason: { APP_UPDATE: 'app_update', OS_UPDATE: 'os_update', PERIODIC: 'periodic' },
          PlatformArch: { ARM: 'arm', ARM64: 'arm64', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' },
          PlatformNaclArch: { MIPS: 'mips', MIPS64: 'mips64', MIPS64EL: 'mips64el', MIPSEL: 'mipsel', X86_32: 'x86-32', X86_64: 'x86-64' },
          PlatformOs: { ANDROID: 'android', CROS: 'cros', LINUX: 'linux', MAC: 'mac', OPENBSD: 'openbsd', WIN: 'win' },
          RequestUpdateCheckStatus: { NO_UPDATE: 'no_update', THROTTLED: 'throttled', UPDATE_AVAILABLE: 'update_available' },
          OnConnectEvent: { addListener: () => {} },
          OnMessageEvent: { addListener: () => {} },
          getManifest: () => ({}),
          getURL: (path) => 'chrome-extension://' + path,
        };
        window.chrome.app = window.chrome.app || {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
          getDetails: () => null,
          getIsInstalled: () => false,
        };
        window.chrome.csi = window.chrome.csi || (() => ({ startE: Date.now(), onloadT: Date.now() }));
        window.chrome.loadTimes = window.chrome.loadTimes || (() => ({
          commitLoadTime: Date.now() / 1000,
          connectionInfo: 'h2',
          finishDocumentLoadTime: Date.now() / 1000,
          finishLoadTime: Date.now() / 1000,
          firstPaintAfterLoadTime: 0,
          firstPaintTime: Date.now() / 1000,
          navigationType: 'Other',
          npnNegotiatedProtocol: 'h2',
          npnNegotiatedTlsVersion: 'TLS 1.3',
          wasAlternateProtocolAvailable: false,
          wasFetchedViaSpdy: true,
          wasNpnNegotiated: true,
        }));
      }
      // PluginArray and MimeTypeArray prototypes to look real
      try {
        const proto = Object.create(PluginArray.prototype);
        Object.setPrototypeOf(navigator.plugins, proto);
      } catch {}
    } catch {}
  } catch (_) {}
})();`;

// Inject before any page script runs (webFrame runs at preload time).
webFrame.executeJavaScript(stub).catch(() => {});

// Mirror page notifications once. Native notifications remain clickable,
// while the host is responsible for the configured sound.
if (process.isMainFrame) {
  let lastNative = 0;
  let fallbackTimer;
  function notify(payload) {
    try { ipcRenderer.sendToHost('chinazes:notification', {...payload,ts:Date.now()}); } catch {}
  }
  window.addEventListener('message', e => {
    const d=e.data;
    if (e.source!==window || e.origin!==location.origin || d?.__chinazesNotif!==true) return;
    const field = (value,n) => typeof value === 'string' ? value.slice(0,n) : '';
    const title=field(d.title,300), body=field(d.body,1500);
    if (!title && !body) return;
    clearTimeout(fallbackTimer);
    lastNative=Date.now();
    notify({title,body,tag:field(d.tag,200),silent:d.silent===true,
      icon:/^https:\/\//i.test(field(d.icon,2048)) ? field(d.icon,2048) : ''});
  });

  // Keep only live stream references. No samples, device names or form values
  // leave the page. A muted microphone still counts as an active call.
  function trackCapture() {
    const devices=navigator.mediaDevices;
    if(!devices || window.__chinazesCapturing) return;
    const tracks=new Set();
    let timer;
    function sync(){
      clearTimeout(timer);
      const active=window.__chinazesCapturing();
      window.postMessage({__chinazesCall:active},location.origin);
      if(active)timer=setTimeout(sync,1000);
    }
    window.__chinazesCapturing=()=>{
      for(const track of tracks) if(track.readyState==='ended') tracks.delete(track);
      return tracks.size>0;
    };
    for(const name of ['getUserMedia','getDisplayMedia']){
      const original=devices[name];
      if(!original)continue;
      devices[name]=async function(...args){
        const stream=await original.apply(this,args);
        for(const track of stream.getTracks())tracks.add(track);
        sync();
        return stream;
      };
    }
  }
  window.addEventListener('message',e=>{
    if(e.source===window && e.origin===location.origin && typeof e.data?.__chinazesCall==='boolean')
      ipcRenderer.sendToHost('chinazes:call',e.data.__chinazesCall);
  });
  webFrame.executeJavaScript('('+trackCapture.toString()+')()').catch(()=>{});
  function installNotifications() {
    let enabled=false;
    window.addEventListener('message',e=>{
      if(e.source===window && e.origin===location.origin && typeof e.data?.__chinazesAlerts==='boolean')enabled=e.data.__chinazesAlerts;
    });
    function mirror(title,options) {
      try {
        window.postMessage({__chinazesNotif:true,title:String(title||''),body:String(options?.body||''),
          icon:String(options?.icon||''),tag:String(options?.tag||''),silent:!!options?.silent},location.origin);
      } catch {}
    }
    function quiet(options) {
      if (options?.vibrate) return options;
      return {...options,silent:true};
    }
    const Native=window.Notification;
    if (Native && !Native.__chinazesPatched) {
      function Notification(title,options) {
        if (!new.target) return Native(title,options);
        if(!enabled){
          mirror(title,options);
          return Object.assign(new EventTarget(),{title,body:options?.body || '',close(){}});
        }
        const item=new Native(title,quiet(options));
        mirror(title,options);
        return item;
      }
      Notification.prototype=Native.prototype;
      Notification.__chinazesPatched=true;
      Object.defineProperty(Notification,'permission',{get:()=>Native.permission});
      Notification.requestPermission=Native.requestPermission.bind(Native);
      window.Notification=Notification;
    }
    const proto=window.ServiceWorkerRegistration?.prototype;
    if (proto?.showNotification && !proto.__chinazesPatched) {
      const original=proto.showNotification;
      proto.showNotification=async function(title,options){
        if(!enabled){mirror(title,options);return;}
        const result=await original.call(this,title,quiet(options));
        mirror(title,options);
        return result;
      };
      proto.__chinazesPatched=true;
    }
  }
  webFrame.executeJavaScript('('+installNotifications.toString()+')()').catch(()=>{});

  // A title counter is a fallback, not a message stream. Ignore initial
  // sync, decreases, tab title animation and unrelated product counters.
  if (/(^|\.)(vk\.com|vk\.ru|discord\.com|lolka\.app|web\.telegram\.org|mail\.google\.com)$/.test(location.hostname)) {
    const count=()=>{
      const match=document.title.match(/^(?:\((\d+)\)|\[(\d+)\])|(?:\((\d+)\)|\[(\d+)\])$/);
      return match ? Number(match.slice(1).find(Boolean)) : 0;
    };
    function watch() {
      let baseline=count(), candidate=baseline, since=Date.now();
      const warmup=since+3000;
      setInterval(()=>{
        const now=Date.now(), current=count();
        if(now<warmup){baseline=candidate=current;since=now;return;}
        if(current!==candidate){
          candidate=current;
          since=now;
          clearTimeout(fallbackTimer);
          return;
        }
        if(current===baseline || now-since<1200)return;
        const increase=current>baseline;
        baseline=current;
        if(!increase || now-lastNative<5000)return;
        fallbackTimer=setTimeout(()=>{
          if(count()===current)notify({title:'Новые сообщения',body:'Непрочитанных сообщений — '+current,
            tag:'unread-'+current,fallback:true});
        },1000);
      },650);
    }
    if(document.readyState==='complete')watch();
    else window.addEventListener('load',watch,{once:true});
  }
}

// ----------------- Page Visibility spoof (background audio) -----------------
// Chromium pauses media via document.visibilityState/hidden when the embedding
// element gets display:none (which we use to switch tabs). VK / YouTube /
// Yandex.Music explicitly listen for visibilitychange and pause playback when
// the document goes hidden — even with `keep-audio-bg` enabled in our settings,
// the *site* still pauses itself. Override these APIs so the page never thinks
// it's hidden.
const visibilityPatch = `(() => {
  try {
    // Override the visibility properties only — sites that *read* document.hidden /
    // visibilityState during their visibilitychange handler will see 'visible' and
    // therefore won't pause playback. We deliberately don't block the event itself
    // (overriding addEventListener globally breaks SPAs and was causing crashes).
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
    Object.defineProperty(document, 'webkitHidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'webkitVisibilityState', { get: () => 'visible', configurable: true });
  } catch (_) {}
})();`;
if (/^(?:[a-z0-9-]+\.)*(?:youtube\.com|spotify\.com|music\.yandex\.ru|twitch\.tv)$/.test(location.hostname)) webFrame.executeJavaScript(visibilityPatch).catch(() => {});

// ----------------- Telegram Bridge (for AIRI integration) -----------------
const telegramBridge = (function () {
  const isTelegram = location.hostname.includes('web.telegram.org');
  if (!isTelegram) return null;

  function findChatList() {
    return document.querySelector('.chat-list, .ChatsMain, [class*="chat-list"]');
  }

  function findActiveChat() {
    const active = document.querySelector('.chat.active, .ChatInfo, [class*="chat"][class*="active"]');
    return active;
  }

  function extractMessages(chatElement, limit = 50) {
    const messages = [];
    const msgElements = chatElement?.querySelectorAll('.message, .Message, [class*="message"]') || [];
    
    msgElements.forEach((el, idx) => {
      if (idx >= limit) return;
      const textEl = el.querySelector('.message-text, .text-content, [class*="text"]');
      const authorEl = el.querySelector('.message-author, .sender-name, [class*="sender"]');
      const timeEl = el.querySelector('.message-time, .time, [class*="time"]');
      
      messages.push({
        id: el.dataset.id || String(idx),
        text: textEl?.textContent?.trim() || '',
        author: authorEl?.textContent?.trim() || 'Unknown',
        timestamp: timeEl?.textContent?.trim() || '',
        isOutgoing: el.classList.contains('outgoing') || el.classList.contains('message-out'),
      });
    });
    
    return messages;
  }

  function sendMessage(chatId, text) {
    // Try to find and focus input
    const input = document.querySelector('.message-input-field, .NewMessage textarea, [contenteditable="true"]');
    if (!input) return { success: false, error: 'Input not found' };
    
    // Set text
    input.textContent = text;
    input.value = text;
    
    // Trigger input events
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    
    // Find and click send button
    setTimeout(() => {
      const sendBtn = document.querySelector('.send-button, .btn-send, button[type="submit"]');
      if (sendBtn) sendBtn.click();
    }, 100);
    
    return { success: true };
  }

  function getChatList() {
    const chats = [];
    const chatElements = document.querySelectorAll('.chat, .Chat, [class*="chat-item"]');
    
    chatElements.forEach((el, idx) => {
      const nameEl = el.querySelector('.chat-title, .ChatTitle, [class*="title"]');
      const previewEl = el.querySelector('.chat-preview, .last-message, [class*="preview"]');
      
      if (nameEl) {
        chats.push({
          id: el.dataset.chatId || `chat_${idx}`,
          name: nameEl.textContent?.trim() || 'Unknown',
          preview: previewEl?.textContent?.trim() || '',
        });
      }
    });
    
    return chats;
  }

  // Observer for new messages
  let messageObserver = null;
  function observeMessages(callback) {
    if (messageObserver) messageObserver.disconnect();
    
    const chatContainer = document.querySelector('.messages-container, .MessagesList, .history-inner');
    if (!chatContainer) return;
    
    messageObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1 && node.classList?.contains('message')) {
            const textEl = node.querySelector('.message-text, .text-content');
            const authorEl = node.querySelector('.message-author, .sender-name');
            
            if (textEl) {
              callback({
                type: 'new_message',
                text: textEl.textContent?.trim() || '',
                author: authorEl?.textContent?.trim() || 'Unknown',
                isIncoming: !node.classList.contains('outgoing'),
                chatId: findActiveChat()?.dataset?.id || 'unknown',
              });
            }
          }
        });
      });
    });
    
    messageObserver.observe(chatContainer, { childList: true, subtree: true });
  }

  // Notify Chinazes that Telegram is ready
  try {
    ipcRenderer.sendToHost('telegram:ready', { url: location.href });
  } catch {}

  return {
    getMessages: extractMessages,
    sendMessage,
    listChats: getChatList,
    observeMessages,
    getActiveChat: () => findActiveChat()?.dataset?.id,
  };
})();

// Expose for main process to call via executeJavaScript
try {
  if (typeof contextBridge !== 'undefined' && contextBridge.exposeInMainWorld) {
    contextBridge.exposeInMainWorld('telegramBridge', telegramBridge || {});
  } else {
    window.telegramBridge = telegramBridge || {};
  }
} catch {}

// ----------------- Suppress YouTube preload warnings -----------------
// YouTube preloads video resources that may not be used — harmless, but
// spams the console with "was preloaded using link preload but not used".
const _origWarn = console.warn;
console.warn = function (...args) {
  if (args.length && typeof args[0] === 'string' && args[0].includes('was preloaded using link preload')) return;
  return _origWarn.apply(this, args);
};

// ----------------- Media bridge -----------------
// Polls the page for the most-relevant <video>/<audio> + navigator.mediaSession
(function () {
  if (!process.isMainFrame) return;
  // Keep the page player's own volume separate from the application gain.
  const levels=new WeakMap();
  let gain=1, blockClips=false, tiktok=false, allowedUntil=0;
  let feedMode='visible', feedAutoplay=true, suspended=null;
  const feedHost = /(^|\.)tiktok\.com$/.test(location.hostname);
  // VK Music can keep new Audio() outside the document or send audio through a
  // Web Audio graph. Detached elements never bubble play/volumechange to document.
  const vkHost = /(^|\.)vk\.(com|ru)$/.test(location.hostname);
  const tracked = new Set(), registered = new WeakSet(), routed = new WeakSet();
  const mediaEvents = ['playing','pause','ended','emptied','volumechange','loadedmetadata','durationchange'];
  function scheduleMediaPoll() {
    clearTimeout(timer);
    timer = setTimeout(poll, 80);
  }
  function installVkAudio() {
    // Use a native DOM event target across the two JS worlds. No IPC or page
    // callbacks are exposed. The isolated preload only accepts media elements.
    const report = (media, name = 'chinazes:vk-media') =>
      document.dispatchEvent(new FocusEvent(name, { relatedTarget: media }));
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      report(this);
      return original.apply(this, args);
    };
    window.Audio = new Proxy(window.Audio, {
      construct(target, args, ctor) {
        const media = Reflect.construct(target, args, ctor);
        report(media);
        return media;
      },
    });
    // Keep a fallback for VK variants that only expose Media Session.
    const session = navigator.mediaSession;
    const actions = new Map();
    if (session?.setActionHandler) {
      const setAction = session.setActionHandler;
      session.setActionHandler = function (action, fn) {
        const result = setAction.call(this, action, fn);
        if (['nexttrack','previoustrack','play','pause'].includes(action)) {
          if (fn) actions.set(action, fn);
          else actions.delete(action);
        }
        return result;
      };
    }
    // m.vk.ru builds the queue after page load. Resolve it in the page
    // world for every command, including when its controls are unmounted.
    async function move(player, method, id) {
      // VK's prev() restarts the current song past 5 seconds. Wait for the
      // seek to complete, and don't skip again if the queue already advanced.
      if (method === 'prev' && player.getPosition?.() > 5 && typeof player.seek === 'function') {
        await player.seek(0);
        if (player.getCurrentId?.() !== id) return;
      }
      await player[method]();
    }
    document.addEventListener('chinazes:vk-transport', event => {
      const action = event.detail;
      const method = action === 'nexttrack' ? 'next' : action === 'previoustrack' ? 'prev' : null;
      if (method) {
        try {
          const player = window.playerAdapter?.player || window.audio || window.getAudioPlayer?.();
          if (typeof player?.[method] === 'function' && !player.isAdsPlaying?.()) {
            const id = player.getCurrentId?.();
            if (id || typeof player.getCurrentId !== 'function') {
              event.preventDefault();
              // Never also dispatch a DOM click or a second media key on success.
              move(player, method, id).catch(() => console.warn('[Chinazes] VK queue command failed'));
              return;
            }
          }
        } catch {} // Different VK player API. Try the registered media handler.
      }
      const handler = actions.get(action);
      if (!handler) return;
      handler.call(session, {action});
      event.preventDefault();
    });
    if (!window.AudioNode || !window.AudioContext) return;
    const outputs = new WeakMap(), gains = new Set();
    let level = 1;
    const connect = AudioNode.prototype.connect, disconnect = AudioNode.prototype.disconnect;
    function output(dest) {
      let master = outputs.get(dest);
      if (!master) {
        master = dest.context.createGain();
        master.gain.value = level;
        connect.call(master, dest);
        outputs.set(dest, master);
        gains.add(new WeakRef(master));
      }
      return master;
    }
    // Keep the site's gain controls intact. Redirect only the final hop to
    // the speakers, preserving connect chaining and targeted disconnects.
    AudioNode.prototype.connect = function (dest, ...args) {
      if (this.context instanceof AudioContext && this.mediaElement instanceof HTMLMediaElement)
        report(this.mediaElement, 'chinazes:vk-routed');
      if (!(this.context instanceof AudioContext) || dest !== this.context.destination)
        return connect.apply(this, arguments);
      connect.call(this, output(dest), ...args);
      return dest;
    };
    AudioNode.prototype.disconnect = function (dest, ...args) {
      if (outputs.has(dest)) return disconnect.call(this, outputs.get(dest), ...args);
      return disconnect.apply(this, arguments);
    };
    const source = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (media) {
      const node = source.call(this, media);
      report(media, 'chinazes:vk-routed');
      return node;
    };
    window.addEventListener('chinazes:vk-gain', event => {
      if (!Number.isFinite(event.detail) || event.detail < 0 || event.detail > 1) return;
      level = event.detail;
      for (const ref of gains) {
        const node = ref.deref();
        if (!node || node.context.state === 'closed') gains.delete(ref);
        else node.gain.setTargetAtTime(level, node.context.currentTime, 0.012);
      }
    });
  }
  if (vkHost) {
    const track = event => {
      const media = event.relatedTarget;
      if (!(media instanceof HTMLMediaElement) || media.ownerDocument !== document) return;
      if (event.type === 'chinazes:vk-routed') routed.add(media);
      if (!registered.has(media)) {
        registered.add(media);
        tracked.add(new WeakRef(media));
        if (media.tagName === 'AUDIO') {
          for (const name of mediaEvents) media.addEventListener(name, scheduleMediaPoll);
        }
        media.addEventListener('volumechange', () => { if (!media.isConnected) adjust(media); });
      }
      adjust(media);
    };
    document.addEventListener('chinazes:vk-media', track);
    document.addEventListener('chinazes:vk-routed', track);
    webFrame.executeJavaScript('(' + installVkAudio.toString() + ')()').catch(() => {});
  }
  function adjust(m,base){
    const old=levels.get(m);
    if(base===undefined)base=old && Math.abs(m.volume-old.output)<0.00001 ? old.base : m.volume;
    const output=routed.has(m) ? base : base*gain;
    levels.set(m,{base,output});
    if(Math.abs(m.volume-output)>0.00001)m.volume=output;
  }
  function stopAutoplay(m){
    if(m.tagName!=='VIDEO' || m.paused)return;
    if(tiktok && feedMode==='off') {
      m.pause();
      return;
    }
    const block = tiktok || feedHost ? !feedAutoplay :
      blockClips && /(^|\.)youtube\.com$/.test(location.hostname) && location.pathname.startsWith('/shorts/');
    if(block && !navigator.userActivation?.isActive && Date.now()>allowedUntil)m.pause();
  }
  for(const name of ['pointerdown','keydown'])document.addEventListener(name,e=>{if(e.isTrusted)allowedUntil=Date.now()+1500;},true);
  document.addEventListener('play',e=>{
    if(e.target instanceof HTMLMediaElement){adjust(e.target);stopAutoplay(e.target);}
  },true);
  document.addEventListener('volumechange',e=>{if(e.target instanceof HTMLMediaElement)adjust(e.target);},true);
  ipcRenderer.on('chinazes:policy',(_,options)=>{
    const previousMode=feedMode;
    const nextAutoplay=options.tiktokAutoplay!==false;
    const changed=options.tiktok || feedHost ? feedAutoplay && !nextAutoplay : options.previews && !blockClips;
    feedAutoplay=nextAutoplay;
    feedMode=options.mode;
    gain=options.gain;blockClips=options.previews;tiktok=options.tiktok;
    if (vkHost) {
      window.dispatchEvent(new CustomEvent('chinazes:vk-gain', {detail:gain}));
      for (const ref of tracked) {
        const media = ref.deref();
        if (!media) tracked.delete(ref);
        else if (!media.isConnected) adjust(media);
      }
    }
    if(tiktok && feedMode==='off' && previousMode!=='off') {
      // Remember only the current clip. Never start a manually paused or recycled player.
      const videos=[...document.querySelectorAll('video')].filter(v=>!v.paused && !v.ended && v.currentSrc);
      const video=videos.find(v=>v===recent) || videos.find(v=>!v.muted) || videos[0];
      suspended=video ? {video,src:video.currentSrc} : null;
    }
    for(const m of document.querySelectorAll('audio,video')){
      adjust(m);
      if(changed || (tiktok && feedMode==='off'))stopAutoplay(m);
    }
    if(tiktok && feedMode==='visible' && suspended) {
      const {video,src}=suspended;
      suspended=null;
      if(feedAutoplay && video.isConnected && video.paused && !video.ended &&
        src===video.currentSrc && ![...document.querySelectorAll('video')].some(v=>!v.paused)) {
        video.play().catch(()=>{});
      }
    }
    window.postMessage({__chinazesAlerts:options.notifications},location.origin);
  });
  let audible=false;
  let recent = null;
  let source = '';
  let trackSerial = 0;
  let pausedAt = 0;
  let last = '';
  let sentAt = 0;
  let timer;
  // VK's player often lives in new Audio(), outside document.querySelectorAll.
  // Never resurrect removed videos, calls, preloaded files or ended tracks.
  const vkAudio = m => vkHost && m?.tagName === 'AUDIO' && registered.has(m);
  function candidates() {
    const items = [...document.querySelectorAll('audio,video')];
    for (const ref of tracked) {
      const m = ref.deref();
      if (!m) tracked.delete(ref);
      else if (!m.isConnected && vkAudio(m)) items.push(m);
    }
    return items;
  }
  const usable = m => m && (m.isConnected || vkAudio(m)) && !m.ended && !m.muted &&
    !m.srcObject && m.readyState >= 2 && !!m.currentSrc &&
    (m.duration > 0 || (vkAudio(m) && !Number.isFinite(m.duration)));
  function pickMedia(items = candidates()) {
    const playing = m => usable(m) && !m.paused && m.volume > 0;
    if (vkHost) {
      const audio = items.find(m => m.tagName === 'AUDIO' && playing(m));
      if (audio) return audio;
    }
    if (usable(recent) && !recent.paused && recent.currentSrc === source) return recent;
    const current = items.find(m => playing(m) && m.currentTime > 0);
    if (current) return current;
    // Only keep a paused track if it actually played in this document.
    if (usable(recent) && recent.paused && recent.currentSrc === source &&
        (!pausedAt || Date.now()-pausedAt < (vkAudio(recent) ? 300000 : 12000))) return recent;
    return null;
  }
  let sessionPlaying = false;
  // Runs in the VK page. Only return display fields for the requested page.
  // Keep the native queue, playback URLs and VK identifiers inside the guest.
  function readVkQueue(cmd) {
    const player = window.playerAdapter?.player || window.audio || window.getAudioPlayer?.();
    const queue = player?.getPlaylistQueue?.();
    if (!Array.isArray(queue?.list) || !queue.list.length || player.isAdsPlaying?.()) return null;
    const label = value => {
      if (typeof value !== 'string') return '';
      return value.slice(0,200).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
    };
    const idOf = row => queue.getAudioIds(row)?.join('_');
    const current = player.getCurrentId?.();
    const canChoose = typeof player.play === 'function' && typeof queue.getAudioIds === 'function';
    let index = player.getCurrentAudioIndex?.();
    if ((!Number.isInteger(index) || index < 0) && canChoose && current)
      index = queue.list.findIndex(row => Array.isArray(row) && idOf(row) === current);
    if (cmd.action === 'choose' && canChoose) {
      const row = queue.list[cmd.index];
      // The playlist may have changed between opening the list and clicking.
      if (Array.isArray(row) && cmd.title === label(row[3]) && cmd.artist === label(row[4])) {
        const id = idOf(row);
        if (id && id !== current) player.play(id);
      }
    }
    if (cmd.action === 'shuffle') player.shuffle?.();
    if (cmd.action === 'repeat') player.repeat?.();
    const rows = player.getPlaylistQueue()?.list || [];
    const cover = rows[index]?.[14];
    const info = {
      count: rows.length, canChoose, shuffled: typeof player.shuffle === 'function' ? !!(player.shuffled || queue.shuffled) : null,
      repeat: typeof player.repeat === 'function' ? Number(player.canRepeat) || 0 : null,
      cover: typeof cover === 'string' ? cover.split(',').pop().trim().slice(0,2048) : '',
    };
    if (cmd.action === 'queue') {
      const size = 6, search = cmd.query.toLowerCase().trim();
      const matches = [];
      let position = -1;
      for (let i=0; i<rows.length; i++) {
        const row = rows[i];
        if (!Array.isArray(row) || !label(row[3])) continue;
        if (search && !(label(row[3]) + ' ' + label(row[4])).toLowerCase().includes(search)) continue;
        if (index === i) position = matches.length;
        matches.push(i);
      }
      const page = Math.max(0, Math.min(Math.ceil(matches.length/size)-1,
        cmd.page < 0 ? Math.floor(position/size) : cmd.page));
      info.page = {query:cmd.query, page, pages:Math.ceil(matches.length/size), count:matches.length,
        rows:matches.slice(page*size,(page+1)*size).map(i => ({
          index:i, title:label(rows[i][3]), artist:label(rows[i][4]),
          duration:Number(rows[i][5]) || 0, current:i===index,
        })),
      };
    }
    return info;
  }
  let queueInfo = null, queueKey = '', checkedAt = 0, generation = 0;
  let pages = {};
  async function vkCommand(input) {
    const cmd = {
      action:input.action, index:Number.isSafeInteger(input.index) ? input.index : -1,
      title:String(input.title || '').slice(0,200), artist:String(input.artist || '').slice(0,200),
      query:String(input.query || '').slice(0,80), page:Number.isSafeInteger(input.page) ? input.page : -1,
    };
    const target = input.target === 'panel' ? 'panel' : 'bar';
    const version = generation;
    checkedAt = Date.now();
    let result;
    try {
      result = await webFrame.executeJavaScript('(' + readVkQueue.toString() + ')(' + JSON.stringify(cmd) + ')');
    } catch {}
    if (generation !== version) return;
    if (result?.page) {
      pages[target] = {...result.page, expires:Date.now()+15000};
      delete result.page;
    }
    queueInfo = result || null;
    if (cmd.action !== 'info' || queueInfo) scheduleMediaPoll();
  }
  function snapshot(items) {
    const m = pickMedia(items);
    if (m && (recent !== m || m.currentSrc !== source)) trackSerial++;
    recent = m;
    const ms = navigator.mediaSession?.metadata;
    // Some VK streams use Web Audio without a media element. A static title
    // alone is never a signal that playback has started.
    const playback = navigator.mediaSession?.playbackState;
    const sessionOnly = vkHost && !m && ms?.title &&
      !items.some(el => el.readyState >= 2 && (!el.paused || el.ended || el.srcObject)) &&
      (playback === 'playing' || (sessionPlaying && playback === 'paused' && (!pausedAt || Date.now()-pausedAt < 300000)));
    sessionPlaying = !!sessionOnly;
    if (!m && !sessionOnly) {
      if (queueKey) { queueKey=''; queueInfo=null; pages={}; generation++; }
      source=''; pausedAt=0; return null;
    }
    source = m?.currentSrc || '';
    const paused = m ? m.paused : playback === 'paused';
    pausedAt = paused ? pausedAt || Date.now() : 0;
    const live = !Number.isFinite(m?.duration);
    const nativeAudio = vkHost && (m?.tagName === 'AUDIO' || sessionOnly);
    const identity = nativeAudio ? JSON.stringify([trackSerial, ms?.title, ms?.artist]) : '';
    if (identity !== queueKey) {
      queueKey = identity;
      queueInfo = null;
      checkedAt = 0;
      pages = {};
      generation++;
    }
    if (identity && Date.now()-checkedAt >= 5000) vkCommand({action:'info'});
    for (const key of Object.keys(pages)) if (Date.now() > pages[key].expires) delete pages[key];
    const artwork = ms?.artwork?.at(-1)?.src || queueInfo?.cover || '';
    const label = selector => vkHost && m?.tagName === 'AUDIO' && document.querySelector(selector)?.textContent?.trim().slice(0,200);
    return {
      title: ms?.title || label('.audio_page_player_title_song, .top_audio_player_title_song, .audio_row.audio_row__playing .audio_row__title_inner') || document.title,
      artist: ms?.artist || label('.audio_page_player_title_performer, .top_audio_player_title_performer, .audio_row.audio_row__playing .audio_row__performers') || '',
      artwork: /^https:\/\//i.test(artwork) && artwork.length<=4096 || /^data:image\/(png|jpeg|webp);base64,/i.test(artwork) && artwork.length<=65536 ? artwork : '',
      queue: queueInfo && {count:queueInfo.count, canChoose:queueInfo.canChoose, shuffled:queueInfo.shuffled, pages},
      repeat: queueInfo?.repeat ?? (m && !live ? (m.loop ? 2 : 0) : null),
      paused, currentTime: Math.floor(m?.currentTime || 0), live, sessionOnly: !!sessionOnly,
      kind: m?.tagName === 'VIDEO' ? 'video' : 'audio', trackSerial,
      duration:live ? 0 : m.duration, volume:levels.get(m)?.base ?? m?.volume ?? 1, muted:!!m?.muted,
    };
  }

  function poll(force=false) {
    clearTimeout(timer);
    const items = candidates();
    let state=null;
    try {state=snapshot(items);} catch {}
    const active=(state?.sessionOnly && !state.paused) || items.some(m=>!m.paused && !m.ended && !m.muted && m.volume>0 && m.readyState>=2);
    if(active!==audible || force){
      audible=active;
      try{ipcRenderer.sendToHost('chinazes:audio-activity',audible);}catch{}
    }
    const key=state ? JSON.stringify(state) : '';
    if (force || key!==last || (state && Date.now()-sentAt>=5000)) {
      last=key;
      sentAt=Date.now();
      try {ipcRenderer.sendToHost('chinazes:media-state',state);} catch {}
    }
    timer=setTimeout(poll,state || audible ? 1000 : 3000);
  }
  for(const name of mediaEvents){
    document.addEventListener(name,event=>{
      if(!(event.target instanceof HTMLMediaElement))return;
      scheduleMediaPoll();
    },true);
  }
  ipcRenderer.on('chinazes:media-refresh',()=>poll(true));
  timer=setTimeout(poll,1000);

  ipcRenderer.on('chinazes:media-cmd', (_e, cmd) => {
    try {
      const m = pickMedia();
      if(['play','toggle','choose'].includes(cmd?.action))allowedUntil=Date.now()+1500;
      if (['queue','choose','shuffle','repeat'].includes(cmd?.action)) {
        if (vkHost && queueInfo && (m?.tagName === 'AUDIO' || sessionPlaying) &&
            (cmd.action !== 'repeat' || queueInfo.repeat != null)) {
          vkCommand(cmd);
        } else if (cmd.action === 'repeat' && m && Number.isFinite(m.duration)) {
          m.loop = !m.loop;
          scheduleMediaPoll();
        }
        return;
      }
      if (vkHost && (m?.tagName === 'AUDIO' || sessionPlaying)) {
        const action = {next:'nexttrack',prev:'previoustrack',play:'play',pause:'pause'}[cmd?.action];
        if (action && !document.dispatchEvent(new CustomEvent('chinazes:vk-transport', {detail:action,cancelable:true}))) {
          scheduleMediaPoll();
          return;
        }
        if (!m && (action === 'play' || action === 'pause')) {
          document.querySelector('.audio_page_player_play, .top_audio_player_play, [data-testid="audio_player_play"]')?.click();
          return;
        }
      }
      switch (cmd?.action) {
        case 'play':
          if (m && m.paused) m.play().catch(() => {});
          break;
        case 'pause':
          if (m && !m.paused) m.pause();
          break;
        case 'toggle':
          if (m) (m.paused ? m.play().catch(() => {}) : m.pause());
          break;
        case 'seek':
          if (m && typeof cmd.time === 'number' && Number.isFinite(cmd.time)) {
            m.currentTime = Math.max(0, Math.min(m.duration || 0, cmd.time));
          }
          break;
        case 'volume':
          if (m && typeof cmd.value === 'number') {
            adjust(m,Math.max(0, Math.min(1, cmd.value)));
            m.muted = false;
          }
          break;
        case 'next':
        case 'prev': {
          if (vkHost && (m?.tagName === 'AUDIO' || sessionPlaying)) {
            // Avoid unrelated navigation buttons such as the "next" arrow
            // in a VK recommendations carousel.
            const player = '[class*="AudioPlayer"], [class*="audio_player"], [data-testid*="audio_player"]';
            const selector = cmd.action === 'next'
              ? '.audio_page_player_next, .top_audio_player_next, [data-testid="audio_player_next"], [aria-label^="Следующий трек" i], [aria-label^="Next track" i]'
              : '.audio_page_player_prev, .top_audio_player_prev, [data-testid="audio_player_prev"], [aria-label^="Предыдущий трек" i], [aria-label^="Previous track" i]';
            const inner = cmd.action === 'next'
              ? '[aria-label*="Следующ" i], [aria-label^="Next" i], [data-testid*="next" i]'
              : '[aria-label*="Предыдущ" i], [aria-label^="Previous" i], [data-testid*="prev" i]';
            const button = document.querySelector(selector) || document.querySelector(':is(' + player + ') :is(' + inner + ')');
            button?.click();
            scheduleMediaPoll();
            break;
          }
          const sel = cmd.action === 'next'
            ? '[aria-label*="Next" i], [aria-label*="Следующ" i], .ytp-next-button, [data-testid="control-button-skip-forward"], button[data-test-id="player-next-button"], button[data-l*="next" i]'
            : '[aria-label*="Previous" i], [aria-label*="Предыдущ" i], .ytp-prev-button, [data-testid="control-button-skip-back"], button[data-test-id="player-prev-button"], button[data-l*="prev" i]';
          const btn = document.querySelector(sel);
          if (btn) btn.click();
          break;
        }
        case 'search': {
          // Service-specific search
          const host = location.hostname;
          let searchInput = null;
          let searchBtn = null;
          
          if (host.includes('youtube.com')) {
            searchInput = document.querySelector('input#search, input[name="search_query"]');
            searchBtn = document.querySelector('button#search-icon-legacy, button[aria-label*="Search"]');
          } else if (host.includes('spotify.com')) {
            searchInput = document.querySelector('input[data-testid="search-input"], input[placeholder*="Search"]');
          } else if (host.includes('vk.com') || host.includes('vk.ru')) {
            searchInput = document.querySelector('#wall_search, input[placeholder*="Поиск"], input[placeholder*="Search"]');
          }
          
          if (searchInput && cmd.query) {
            searchInput.value = cmd.query;
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            if (searchBtn) searchBtn.click();
          }
          break;
        }
        case 'open': {
          if (cmd.url) {
            window.location.href = cmd.url;
          }
          break;
        }
      }
    } catch (e) { console.warn('[media-cmd]', e); }
  });
})();

// YouTube Mini Player button interception
(function youtubeMiniPlayerIntercept() {
  if (!location.hostname.includes('youtube.com')) return;

  let isProcessingMiniPlayer = false;

  function interceptMiniPlayer() {
    // YouTube's mini player button selector
    const miniPlayerBtn = document.querySelector('button[title="Miniplayer" i], button[aria-label*="Miniplayer" i], button[title="Mini player" i], button[aria-label*="Mini player" i], .ytp-miniplayer-button, button[data-tooltip-text*="mini" i]');

    if (miniPlayerBtn && !miniPlayerBtn._chinazesIntercepted) {
      miniPlayerBtn._chinazesIntercepted = true;

      miniPlayerBtn.addEventListener('click', async (e) => {
        if (isProcessingMiniPlayer) return;

        // Get current video URL
        const videoId = new URLSearchParams(window.location.search).get('v');
        const playlistId = new URLSearchParams(window.location.search).get('list');

        if (videoId) {
          e.preventDefault();
          e.stopPropagation();

          isProcessingMiniPlayer = true;

          // Build the mini player URL (current video, miniplayer mode)
          let miniPlayerUrl = `https://www.youtube.com/watch?v=${videoId}`;
          if (playlistId) {
            miniPlayerUrl += `&list=${playlistId}`;
          }

          // Pause the main video before opening mini player
          const video = document.querySelector('video');
          if (video) {
            video.pause();
          }

          // Open mini player through the main process
          try {
            await ipcRenderer.invoke('youtube-miniplayer:open', miniPlayerUrl);
          } catch (err) {
            console.error('[YouTube MiniPlayer] Failed to open:', err);
          }

          // Reset after a short delay
          setTimeout(() => { isProcessingMiniPlayer = false; }, 500);
        }
      }, true);
    }
  }

  // Watch for dynamic button creation
  const startObserving = () => {
    const target = document.body || document.documentElement;
    if (!target) {
      setTimeout(startObserving, 100);
      return;
    }
    
    const observer = new MutationObserver(() => {
      interceptMiniPlayer();
    });
    
    try {
      observer.observe(target, {
        childList: true,
        subtree: true
      });
    } catch (e) {
      console.warn('[MiniPlayer] Observer failed:', e);
    }
    
    // Initial check
    interceptMiniPlayer();
  };
  
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving);
  } else {
    startObserving();
  }
})();
