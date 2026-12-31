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
  // Only measure incoming WebRTC levels. Do not capture the microphone or
  // send audio, identities or numeric levels outside the Discord page.
  function watchDiscord() {
    if (!window.RTCPeerConnection) return;
    const peers = new Set(), last = new WeakMap();
    let running = false, hold = 0, announced = '', sent = 0;
    async function activity(receiver) {
      try {
        const stats = await receiver.getStats();
        for (const r of stats.values()) {
          if (r.type !== 'inbound-rtp' || r.kind !== 'audio') continue;
          const previous = last.get(receiver);
          last.set(receiver, r);
          if (previous && r.packetsReceived != null && previous.packetsReceived === r.packetsReceived) continue;
          const duration = r.totalSamplesDuration - previous?.totalSamplesDuration;
          const energy = r.totalAudioEnergy - previous?.totalAudioEnergy;
          if (r.audioLevel > 0.02 || (duration > 0 && energy/duration > 0.0004)) return true;
        }
      } catch {} // Track ended during getStats.
      return false;
    }
    async function sample() {
      const jobs = [];
      for (const peer of peers) {
        for (const receiver of peer.getReceivers()) {
          const t = receiver.track;
          if (t?.kind==='audio' && t.readyState==='live' && t.enabled && !t.muted) jobs.push(activity(receiver));
        }
      }
      if ((await Promise.all(jobs)).some(Boolean)) hold = Date.now()+800;
      const connected = peers.size>0;
      const speaking = connected && Date.now()<hold;
      const key = connected + '-' + speaking;
      if (key !== announced || (speaking && Date.now()-sent>850)) {
        window.postMessage({__chinazesRemote:true, connected, speaking}, location.origin);
        announced = key;
        sent = Date.now();
      }
      if (connected) setTimeout(sample,220);
      else { running = false; hold = 0; }
    }
    const proto = RTCPeerConnection.prototype, original = proto.setRemoteDescription;
    const watched = new WeakSet();
    proto.setRemoteDescription = function (...args) {
      if (!watched.has(this)) {
        watched.add(this);
        const sync = () => {
          if (this.connectionState === 'connected' && this.getReceivers().some(r=>r.track?.kind==='audio')) {
            peers.add(this);
            if (!running) { running = true; sample(); }
          } else peers.delete(this);
        };
        this.addEventListener('track',sync);
        this.addEventListener('connectionstatechange',sync);
        // close() may not generate connectionstatechange.
        const close = this.close;
        this.close = function(...params) {
          peers.delete(this);
          return close.apply(this,params);
        };
      }
      return original.apply(this,args);
    };
  }
  if (/(^|\.)discord\.com$/.test(location.hostname)) {
    window.addEventListener('message',e=>{
      if (e.source===window && e.origin===location.origin && e.data?.__chinazesRemote===true)
        ipcRenderer.sendToHost('chinazes:discord', e.data.connected===true, e.data.speaking===true);
    });
    webFrame.executeJavaScript('('+watchDiscord.toString()+')()').catch(()=>{});
  }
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
// Device IDs are scoped to this site and partition. Keep weak references so
// detached Audio elements and pre-existing Web Audio graphs can also switch.
if (process.isMainFrame) {
  function installOutput() {
    const refs = new Set(), states = new WeakMap();
    let target = '', revision = 0, failed = false;
    function status() {
      let any = false;
      for (const ref of refs) {
        const node = ref.deref();
        if (!node || node.state==='closed') refs.delete(ref);
        else if (states.get(node).failed) any = true;
      }
      if (any !== failed) {
        failed = any;
        window.dispatchEvent(new CustomEvent('chinazes:sink-error',{detail:failed}));
      }
    }
    async function route(node, state) {
      if (state.pending || (!target && !state.owned)) return;
      state.pending = true;
      state.owned = true;
      do {
        state.revision = revision;
        try {
          await node.setSinkId(target);
          state.failed = false;
        } catch {
          state.failed = true;
          if (target) try { await node.setSinkId(''); } catch {}
        }
      } while (state.revision !== revision);
      state.pending = false;
      state.owned = !!target || state.failed;
      status();
    }
    function register(node) {
      if (states.has(node)) return;
      const state = {};
      states.set(node,state);
      refs.add(new WeakRef(node));
      if (target) route(node,state);
      if (refs.size % 64 === 0) status();
    }
    function refresh() {
      revision++;
      status();
      for (const ref of refs) {
        const node = ref.deref();
        if (node) route(node,states.get(node));
      }
    }
    window.addEventListener('chinazes:sink',event=>{
      if (typeof event.detail!=='string' || event.detail.length>256 || target===event.detail) return;
      target = event.detail;
      document.querySelectorAll('audio,video').forEach(register);
      refresh();
    });
    navigator.mediaDevices?.addEventListener('devicechange',()=>{if(target)refresh();});
    document.addEventListener('play',e=>{if(e.target instanceof HTMLMediaElement)register(e.target);},true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this instanceof HTMLMediaElement) {
        register(this);
        // Apply the level before native playback, including detached Audio().
        document.dispatchEvent(new FocusEvent('chinazes:before-play', {relatedTarget:this}));
      }
      return play.apply(this,args);
    };
    if (window.AudioContext) {
      const Original = window.AudioContext;
      window.AudioContext = new Proxy(Original,{construct(type,args,ctor){
        const context = Reflect.construct(type,args,ctor);
        if (context.sinkId?.type!=='none') register(context);
        return context;
      }});
      if (window.webkitAudioContext === Original) window.webkitAudioContext = window.AudioContext;
    }
  }
  let sink = '';
  window.addEventListener('chinazes:sink-error', e=>{
    if (typeof e.detail==='boolean') ipcRenderer.sendToHost('chinazes:output-error',e.detail);
  });
  const ready = webFrame.executeJavaScript('('+installOutput.toString()+')()');
  ipcRenderer.on('chinazes:policy',(_,options)=>{
    const next = options.output?.origin === location.origin ? options.output.deviceId : '';
    if (sink===next) return;
    sink = next;
    ready.then(()=>window.dispatchEvent(new CustomEvent('chinazes:sink',{detail:sink})))
      .catch(()=>ipcRenderer.sendToHost('chinazes:output-error',!!sink));
  });
  ready.catch(()=>{});
}

// Polls the page for the most-relevant <video>/<audio> + navigator.mediaSession
(function () {
  if (!process.isMainFrame) return;
  // Keep the page player's own volume separate from the application gain.
  const levels=new WeakMap();
  // The slider belongs to this tab's player, not the current song. Never
  // remember mixer gain, temporary ducking or a preload's default volume.
  const playerLevels = new Map();
  const beforeMute = new Map();
  const levelEvents = ['play','loadedmetadata','playing','volumechange'];
  let pageInputUntil = 0, pageInputTrack = -1;
  let sessionPlaying = false;
  let recent = null, source = '', trackSerial = 0;
  let gain=1, blockClips=false, tiktok=false, allowedUntil=0;
  let feedMode='visible', feedAutoplay=true, suspended=null;
  const feedHost = /(^|\.)tiktok\.com$/.test(location.hostname);
  // VK Music can keep new Audio() outside the document or send audio through a
  // Web Audio graph. Detached elements never bubble play/volumechange to document.
  const vkHost = /(^|\.)vk\.(com|ru)$/.test(location.hostname);
  let musicPlayer=false;
  const musicHost = vkHost || /^(open\.spotify\.com|music\.yandex\.(ru|com|kz|by)|(?:music|www)\.youtube\.com)$/.test(location.hostname);
  const tracked = new Set(), registered = new WeakSet(), routed = new WeakSet();
  const mediaEvents = ['playing','pause','ended','emptied','volumechange','loadedmetadata','durationchange','seeked','ratechange'];
  function reportEnd(event) {
    if(!musicPlayer || event.target!==recent || !recent.ended || recent.loop || !event.isTrusted) return;
    try {ipcRenderer.sendToHost('chinazes:player-ended',trackSerial);} catch {}
  }
  function scheduleMediaPoll() {
    clearTimeout(timer);
    timer = setTimeout(poll, 80);
  }
  function installMusicAudio(vk) {
    // Use a native DOM event target across the two JS worlds. No IPC or page
    // callbacks are exposed. The isolated preload only accepts media elements.
    const report = (media, name = 'chinazes:vk-media') =>
      document.dispatchEvent(new FocusEvent(name, { relatedTarget: media }));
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
      if (vk && method) {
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
    // One rack per output, after the service's own graph. A flat curve
    // bypasses the filters without ever creating a second playback path.
    const racks = new WeakMap();
    let curve = null, context, visualize=false;
    // A parallel analyser has no speaker connection. Leave the site's audio
    // path and the EQ output untouched when the display is switched off.
    const taps=new Map();
    function disconnectTap(master,tap) {
      try {disconnect.call(master,tap.node);}catch{}
      taps.delete(master);
    }
    window.addEventListener('chinazes:spectrum-mode',event=>{
      visualize=event.detail===true;
      if(!visualize)for(const [master,tap] of taps)disconnectTap(master,tap);
    });
    window.addEventListener('chinazes:spectrum-read',()=>{
      if(!visualize)return;
      const bars=Array(48).fill(0);
      for(const [master,tap] of taps)if(master.context.state!=='running')disconnectTap(master,tap);
      for(const ref of gains) {
        const master=ref.deref();
        if(!master){gains.delete(ref);continue;}
        const ctx=master.context;
        if(ctx.state!=='running')continue;
        let tap=taps.get(master);
        if(!tap){
          const node=ctx.createAnalyser();
          node.fftSize=2048;
          node.smoothingTimeConstant=.73;
          node.minDecibels=-88;
          node.maxDecibels=-16;
          connect.call(master,node);
          const hz=ctx.sampleRate/node.fftSize;
          const edges=Array.from({length:49},(_,i)=>Math.min(node.frequencyBinCount,Math.round(45*340**(i/48)/hz)));
          tap={node,edges,data:new Uint8Array(node.frequencyBinCount)};
          taps.set(master,tap);
        }
        const {node,data,edges}=tap;
        node.getByteFrequencyData(data);
        for(let i=0;i<48;i++){
          const end=Math.max(edges[i]+1,edges[i+1]);
          for(let k=edges[i];k<end;k++)bars[i]=Math.max(bars[i],data[k]||0);
        }
      }
      if(taps.size)window.dispatchEvent(new CustomEvent('chinazes:spectrum-bars',{detail:JSON.stringify(bars)}));
    });
    function tune(master) {
      const ctx = master.context;
      let rack = racks.get(master);
      if (!rack && !curve) return;
      if (!rack) {
        const trim = ctx.createGain();
        let tail = trim;
        const filters = [60,120,250,500,1000,2000,4000,8000,16000].map((frequency,i) => {
          const filter = ctx.createBiquadFilter();
          filter.type = i === 0 ? 'lowshelf' : i === 8 ? 'highshelf' : 'peaking';
          filter.frequency.value = Math.min(frequency,ctx.sampleRate*.48);
          filter.Q.value = 1.2;
          connect.call(tail,filter);
          tail = filter;
          return filter;
        });
        disconnect.call(master,ctx.destination);
        connect.call(master,trim);
        connect.call(tail,ctx.destination);
        racks.set(master,rack = {trim,filters});
      }
      const now = ctx.currentTime;
      rack.trim.gain.setTargetAtTime(curve ? 10**(-Math.max(0,...curve)/20) : 1,now,.018);
      rack.filters.forEach((node,i)=>node.gain.setTargetAtTime(curve?.[i] || 0,now,.018));
    }
    window.addEventListener('chinazes:eq-config', event => {
      let data;
      try { data = JSON.parse(event.detail); } catch { return; }
      curve = Array.isArray(data) && data.length === 9 && data.every(v=>Number.isFinite(v) && Math.abs(v)<=9) ? data : null;
      for (const ref of gains) {
        const node = ref.deref();
        if (node && node.context.state !== 'closed') tune(node);
      }
    });
    // A MediaElementSource can't be detached. Never claim a protected
    // stream, a call, or a cross-origin resource that Web Audio could mute.
    const pending = new WeakSet();
    document.addEventListener('chinazes:eq-route', async event => {
      const media = event.relatedTarget;
      if ((!curve && !visualize) || !(media instanceof HTMLMediaElement) || pending.has(media)) return;
      pending.add(media);
      try {
        const src = media.currentSrc;
        context ||= new AudioContext();
        if (context.state !== 'running') await context.resume();
        if ((!curve && !visualize) || context.state !== 'running' || media.currentSrc !== src || media.mediaKeys || media.srcObject) return;
        const url = new URL(src);
        if (url.protocol !== 'data:' && url.origin !== location.origin && !media.crossOrigin) return;
        context.createMediaElementSource(media).connect(context.destination);
      } catch {} finally { pending.delete(media); }
    });
    function output(dest) {
      let master = outputs.get(dest);
      if (!master) {
        master = dest.context.createGain();
        master.gain.value = level;
        connect.call(master, dest);
        outputs.set(dest, master);
        gains.add(new WeakRef(master));
        tune(master);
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
  function track(event) {
    const media = event.relatedTarget;
    if (!(media instanceof HTMLMediaElement) || media.ownerDocument !== document) return;
    if (event.type === 'chinazes:vk-routed') routed.add(media);
    if (musicHost && !registered.has(media)) {
      registered.add(media);
      tracked.add(new WeakRef(media));
      if (media.tagName === 'AUDIO') {
        media.addEventListener('ended',event=>{if(!media.isConnected) reportEnd(event);});
        for (const name of mediaEvents) media.addEventListener(name, scheduleMediaPoll);
      }
      for (const name of levelEvents) {
        media.addEventListener(name, e => { if (!media.isConnected) onLevelEvent(e); });
      }
    }
    if (event.type === 'chinazes:before-play') prepare(media);
    else adjust(media);
  }
  document.addEventListener('chinazes:before-play', track);
  if (musicHost) {
    document.addEventListener('chinazes:vk-media', track);
    document.addEventListener('chinazes:vk-routed', track);
    webFrame.executeJavaScript('(' + installMusicAudio.toString() + ')(' + vkHost + ')').catch(() => {});
  }
  let eq = null, eqStatus = '', lastAttempt = null, lastSource = '', spectrumTimer=null;
  if(musicHost){
    let reading=false;
    window.addEventListener('chinazes:spectrum-bars',event=>{
      if(!reading || typeof event.detail!=='string' || event.detail.length>200)return;
      reading=false;
      try {
        const bins=JSON.parse(event.detail);
        if(Array.isArray(bins) && bins.length===48 && bins.every(n=>Number.isInteger(n) && n>=0 && n<=255))
          ipcRenderer.sendToHost('chinazes:spectrum-frame',bins);
      }catch{}
    });
    ipcRenderer.on('chinazes:spectrum',(_,enabled)=>{
      clearInterval(spectrumTimer);spectrumTimer=null;
      window.dispatchEvent(new CustomEvent('chinazes:spectrum-mode',{detail:enabled===true}));
      if(enabled===true){
        lastAttempt=null;
        spectrumTimer=setInterval(()=>{
          if(recent && (recent.paused || recent.mediaKeys || recent.srcObject || !routed.has(recent)))return;
          reading=true;
          window.dispatchEvent(new Event('chinazes:spectrum-read'));
          reading=false;
        },50);
        scheduleMediaPoll();
      }
    });
  }
  function applyEq(media) {
    eqStatus = eq ? 'unavailable':'';
    if (!eq && !spectrumTimer) return;
    if (!musicHost || !media || media.mediaKeys || media.srcObject) return;
    if (!routed.has(media) && (lastAttempt !== media || lastSource !== media.currentSrc)) {
      if(!media.currentSrc)return;
      const url = new URL(media.currentSrc);
      if (url.protocol !== 'data:' && url.origin !== location.origin && !media.crossOrigin) return;
      lastAttempt = media;
      lastSource = media.currentSrc;
      document.dispatchEvent(new FocusEvent('chinazes:eq-route',{relatedTarget:media}));
    }
    if (eq && routed.has(media)) eqStatus = 'ready';
  }
  ipcRenderer.on('chinazes:equalizer', (_,data) => {
    eq = data?.enabled && Array.isArray(data.gains) && data.gains.length === 9 &&
      data.gains.every(v=>Number.isFinite(v) && Math.abs(v)<=9) ? data.gains : null;
    lastAttempt = null;
    window.dispatchEvent(new CustomEvent('chinazes:eq-config',{detail:JSON.stringify(eq)}));
    scheduleMediaPoll();
  });
  function rememberLevel(kind, level, previous) {
    if (level === 0 && previous > 0) beforeMute.set(kind, previous);
    playerLevels.set(kind, level);
  }
  function nativeLevel(m) {
    const old = levels.get(m);
    if (old && Math.abs(m.volume-old.output)<0.00001) return old.base;
    if (m.srcObject || m.muted || m.paused) return m.volume;
    // A site slider can override Chinazes, but an input that switched songs
    // must not authorize the new song's automatic reset after play() resolves.
    if (old && m === recent && source === m.currentSrc && pageInputTrack === trackSerial &&
        Date.now() < pageInputUntil) rememberLevel(m.tagName, m.volume, old.base);
    return Math.min(m.volume, playerLevels.get(m.tagName) ?? 1);
  }
  function adjust(m, base = nativeLevel(m)) {
    const output=routed.has(m) ? base : base*gain;
    levels.set(m,{base,output});
    if(Math.abs(m.volume-output)>0.00001)m.volume=output;
  }
  function prepare(m) {
    const level = !m.srcObject && !m.muted ? playerLevels.get(m.tagName) : undefined;
    adjust(m, level);
  }
  function updateVkGain() {
    // Only a Media Session without an element needs player volume on the
    // master node. Routed media already has that level on the element.
    const level = sessionPlaying ? playerLevels.get('AUDIO') ?? 1 : 1;
    window.dispatchEvent(new CustomEvent('chinazes:vk-gain', {detail:gain*level}));
  }
  function onLevelEvent(event) {
    const m = event.target;
    if (!(m instanceof HTMLMediaElement)) return;
    if (event.type === 'volumechange' || m.paused) adjust(m);
    else prepare(m);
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
  for (const name of ['pointerdown','keydown','input']) document.addEventListener(name,e=>{
    if (!e.isTrusted) return;
    if (name !== 'input') allowedUntil = Date.now()+1500;
    if (e.target?.closest?.('audio,video,input[type=range],[role=slider],[class*="volume" i],[aria-label*="громк" i]') ||
        (name === 'keydown' && ['ArrowUp','ArrowDown'].includes(e.key))) {
      pageInputTrack = trackSerial;
      pageInputUntil = Date.now()+1500;
    }
  },true);
  for (const name of levelEvents)
    document.addEventListener(name,onLevelEvent,true);
  document.addEventListener('play',e=>{
    if(e.target instanceof HTMLMediaElement)stopAutoplay(e.target);
  },true);
  ipcRenderer.on('chinazes:policy',(_,options)=>{
    const previousMode=feedMode;
    const nextAutoplay=options.tiktokAutoplay!==false;
    const changed=options.tiktok || feedHost ? feedAutoplay && !nextAutoplay : options.previews && !blockClips;
    feedAutoplay=nextAutoplay;
    feedMode=options.mode;
    musicPlayer=musicHost && options.musicPlayer===true;
    gain=options.gain;blockClips=options.previews;tiktok=options.tiktok;
    if (musicHost) {
      updateVkGain();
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
  let pausedAt = 0;
  let last = '';
  let sentAt = 0;
  let timer;
  // VK's player often lives in new Audio(), outside document.querySelectorAll.
  // Never resurrect removed videos, calls, preloaded files or ended tracks.
  const vkAudio = m => musicHost && m?.tagName === 'AUDIO' && registered.has(m);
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
    // Keep the transport available at zero so the next song can be turned up.
    const playing = m => usable(m) && !m.paused &&
      (m.volume > 0 || playerLevels.get(m.tagName) === 0 || (gain === 0 && levels.get(m)?.base > 0));
    if (vkHost) {
      const audio = items.find(m => m.tagName === 'AUDIO' && playing(m));
      if (audio) return audio;
    }
    if (usable(recent) && !recent.paused && recent.currentSrc === source) return recent;
    const current = items.find(m => playing(m) && m.currentTime > 0);
    if (current) return current;
    // Only keep a paused track if it actually played in this document.
    if (usable(recent) && recent.paused && recent.currentSrc === source &&
        (musicPlayer || !pausedAt || Date.now()-pausedAt < (vkAudio(recent) ? 300000 : 12000))) return recent;
    return null;
  }
  // Runs in the VK page. Only return display fields for the requested page.
  // Only a public owner_track pair may leave the guest, never access keys or streams.
  function readVkQueue(cmd) {
    const player = window.playerAdapter?.player || window.audio || window.getAudioPlayer?.();
    if (player?.isAdsPlaying?.()) return null;
    const current = player?.getCurrentId?.();
    const publicId = typeof current === 'string' && /^-?\d{1,20}_\d{1,20}$/.test(current) ? current : '';
    const queue = player?.getPlaylistQueue?.();
    if (!Array.isArray(queue?.list) || !queue.list.length) return publicId ? {publicId} : null;
    const label = value => {
      if (typeof value !== 'string') return '';
      return value.slice(0,200).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
    };
    const idOf = row => queue.getAudioIds(row)?.join('_');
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
      publicId,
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
    const target = ['panel','player'].includes(input.target) ? input.target : 'bar';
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
  function publicTrackPath() {
    let selector;
    if (location.hostname==='open.spotify.com') {
      selector = '[data-testid="now-playing-widget"] a[href*="/track/"], [data-testid="context-item-link"][href*="/track/"]';
    } else if (/^music\.yandex\.(ru|com|kz|by)$/.test(location.hostname)) {
      selector = '.player-controls__track a[href*="/track/"], [class*="PlayerBar"] a[href*="/track/"]';
    } else return '';
    const path = document.querySelector(selector)?.pathname;
    return typeof path==='string' && /^\/(?:intl-[a-z]+\/|album\/\d+\/)?track\/[a-zA-Z0-9]{1,32}\/?$/.test(path) ? path : '';
  }
  function snapshot(items) {
    const m = pickMedia(items);
    applyEq(m);
    if (m && (recent !== m || m.currentSrc !== source)) trackSerial++;
    recent = m;
    const ms = navigator.mediaSession?.metadata;
    // Some VK streams use Web Audio without a media element. A static title
    // alone is never a signal that playback has started.
    const playback = navigator.mediaSession?.playbackState;
    const sessionOnly = vkHost && !m && ms?.title &&
      !items.some(el => el.readyState >= 2 && (!el.paused || el.ended || el.srcObject)) &&
      (playback === 'playing' || (sessionPlaying && playback === 'paused' && (musicPlayer || !pausedAt || Date.now()-pausedAt < 300000)));
    if (sessionPlaying !== !!sessionOnly) {
      sessionPlaying = !!sessionOnly;
      updateVkGain();
    }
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
      publicId:queueInfo?.publicId, playerPath:publicTrackPath(), hasMetadata:!!ms?.title,
      queue: queueInfo?.count ? {count:queueInfo.count, canChoose:queueInfo.canChoose, shuffled:queueInfo.shuffled, pages} : null,
      repeat: queueInfo?.repeat ?? (m && !live ? (m.loop ? 2 : 0) : null),
      paused, currentTime: Math.floor((m?.currentTime || 0)*100)/100, rate:m?.playbackRate || 1,
      live, sessionOnly: !!sessionOnly,
      kind: m?.tagName === 'VIDEO' ? 'video' : 'audio', trackSerial,
      hasVideo: !!(m?.videoWidth && m.videoHeight),
      duration:live ? 0 : m.duration, muted:!!m?.muted,
      volume:playerVolume(m), eqStatus,
      restoreVolume:beforeMute.get(m?.tagName ?? 'AUDIO'),
    };
  }

  function playerVolume(m) {
    return levels.get(m)?.base ?? m?.volume ?? playerLevels.get('AUDIO') ?? 1;
  }
  function poll(force=false) {
    clearTimeout(timer);
    const items = candidates();
    let state=null;
    try {state=snapshot(items);} catch {}
    const active=(state?.sessionOnly && !state.paused && state.volume>0) || items.some(m=>!m.paused && !m.ended && !m.muted && m.volume>0 && m.readyState>=2);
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
      if(name==='ended') reportEnd(event);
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
      if (musicHost && !vkHost && m && ['prev','next'].includes(cmd?.action)) {
        const detail = cmd.action === 'next' ? 'nexttrack' : 'previoustrack';
        if (!document.dispatchEvent(new CustomEvent('chinazes:vk-transport',{detail,cancelable:true}))) return;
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
          if ((m || sessionPlaying) && Number.isFinite(cmd.value)) {
            const level = Math.max(0, Math.min(1, cmd.value));
            const kind = m?.tagName ?? 'AUDIO';
            rememberLevel(kind, level, playerVolume(m));
            if (m) adjust(m,level);
            else updateVkGain();
            scheduleMediaPoll();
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
