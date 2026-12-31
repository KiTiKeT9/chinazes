const { contextBridge, ipcRenderer } = require('electron');

function subscribeChez(channel, callback) {
  const listener = (_, value) => callback(value);
  ipcRenderer.on('chez:' + channel, listener);
  return () => ipcRenderer.removeListener('chez:' + channel, listener);
}

contextBridge.exposeInMainWorld('chinazes', {
  remote: {
    admin: data => ipcRenderer.invoke('remote:admin', data),
    onRequest: cb => subscribeChez('remote-request', cb),
    onChange: cb => subscribeChez('remote-change', cb),
    reply: (id, value) => ipcRenderer.send('remote:reply', id, value),
  },
  setStreamer: enabled => ipcRenderer.send('privacy:streamer', enabled),
  game: {
    session: config => ipcRenderer.send('game:session',config),
    action: (name,id) => ipcRenderer.invoke('game:action', name,id),
    performance: callback => {
      const receive = (_,data)=>callback(data);
      ipcRenderer.on('game:performance',receive);
      return ()=>ipcRenderer.removeListener('game:performance',receive);
    },
    configure: (key, features) => ipcRenderer.invoke('game:configure', key, features),
    toggle: () => ipcRenderer.invoke('game:toggle'),
    track: track => ipcRenderer.send('game:track', track),
    onControl: callback => {
      const receive = (_, action) => callback(action);
      ipcRenderer.on('game:control', receive);
      return () => ipcRenderer.removeListener('game:control', receive);
    },
  },
  onWallpaper: callback=>{
    const listener=(_,data)=>callback(data);
    ipcRenderer.on('appearance:picture',listener);
    return ()=>ipcRenderer.removeListener('appearance:picture',listener);
  },
  center:{
   liveWallpaper: request=>ipcRenderer.invoke('center:wallpaper-live', request),
   desktopWallpaper: request=>ipcRenderer.invoke('center:wallpaper', request),
   metrics:()=>ipcRenderer.invoke('center:metrics'),
   pressure:()=>ipcRenderer.invoke('center:pressure'),
   canSleep:id=>ipcRenderer.invoke('center:can-sleep',id),
   clearAccount:id=>ipcRenderer.invoke('center:clear-account',id),
   backup:(data,pass)=>ipcRenderer.invoke('center:export',data,pass),
   copies:()=>ipcRenderer.invoke('center:copies'),
   openCopy:id=>ipcRenderer.invoke('center:open-copy',id),
   restore:pass=>ipcRenderer.invoke('center:import',pass),
   merge:key=>ipcRenderer.invoke('center:merge',key),
   forget:()=>ipcRenderer.invoke('center:forget'),
   onEvent:callback=>{const fn=(_,data)=>callback(data);ipcRenderer.on('center:event',fn);return()=>ipcRenderer.removeListener('center:event',fn)}
  },
  panels: {
    musicSite: url=>ipcRenderer.invoke('panel:music-site',url),
    float:value=>ipcRenderer.invoke('panel:float',value),
    open: data=>ipcRenderer.invoke('panel:open',data),
    focus: slot=>ipcRenderer.send('panel:focus',slot),
    notify: data=>ipcRenderer.send('panel:notify',data),
    on: (event,callback)=>{
      if(!['returned','notification'].includes(event))return;
      const fn=(_,data)=>callback(data);
      ipcRenderer.on('panel:'+event,fn);
      return ()=>ipcRenderer.removeListener('panel:'+event,fn);
    }
  },
  plugins: {
    configure: flags => ipcRenderer.send('plugins:filter', flags),
    status: () => ipcRenderer.invoke('plugins:status'),
  },
  chez: {
    documents: request => ipcRenderer.invoke('chez:documents',request),
    regionKey: key => ipcRenderer.invoke('chez:region-key',key),
    pickRegion: () => ipcRenderer.invoke('chez:region-pick'),
    onRegion: cb => subscribeChez('region',cb),
    hubRequest: data => ipcRenderer.invoke('chez:hub-request', data),
    onHubRequest: cb => subscribeChez('hub-request', cb),
    hubResult: (key, result) => ipcRenderer.invoke('chez:hub-result', key, result),
    startQuick: () => ipcRenderer.invoke('chez:quick-start'),
    startNgrok: token => ipcRenderer.invoke('chez:ngrok-start',token),
    ngrokSite: () => ipcRenderer.invoke('chez:ngrok-site'),
    stopQuick: () => ipcRenderer.invoke('chez:quick-stop'),
    quickPin: () => ipcRenderer.invoke('chez:quick-pin'),
    dotStatus: () => ipcRenderer.invoke('chez:dot-status'),
    connectDot: credentials => ipcRenderer.invoke('chez:dot-connect',credentials),
    forgetDot: () => ipcRenderer.invoke('chez:dot-forget'),
    testDot: () => ipcRenderer.invoke('chez:dot-test'),
    askDot: text => ipcRenderer.invoke('chez:dot-ask',text),
    cancelDot: () => ipcRenderer.invoke('chez:dot-cancel'),
    synthesize: (text,voice,engine,rate,expression) => ipcRenderer.invoke('chez:speak',text,voice,engine,rate,expression),
    previewVoice:(voice,engine,rate,expression)=>ipcRenderer.invoke('chez:voice-preview',voice,engine,rate,expression),
    voiceCatalog:()=>ipcRenderer.invoke('chez:voice-catalog'),
    installVoice:id=>ipcRenderer.invoke('chez:voice-install',id),
    speechKey:key=>ipcRenderer.invoke('chez:speech-key',key),
    voices: () => ipcRenderer.invoke('chez:voices'),
    cancelSpeech: () => ipcRenderer.invoke('chez:stop-speech'),
    show: () => ipcRenderer.invoke('chez:show'),
    site: url => ipcRenderer.invoke('chez:site', url),
    panel: open => ipcRenderer.invoke('chez:panel', open),
    claim: active => ipcRenderer.invoke('chez:claim', active),
    preferences: () => ipcRenderer.invoke('chez:preferences'),
    save: values => ipcRenderer.invoke('chez:save', values),
    onPreferences: cb => subscribeChez('preferences', cb),
    onMic: cb => subscribeChez('mic', cb),
    walk: enabled => ipcRenderer.invoke('chez:walk', enabled),
    motion: action => ipcRenderer.send('chez:motion', action),
    onPose: cb => subscribeChez('pose', cb),
    onRestore: cb => subscribeChez('restore', cb),
  },
  app: {
    getVersion:    () => ipcRenderer.invoke('app:get-version'),
    setUserAgent:  (ua) => ipcRenderer.invoke('app:set-user-agent', ua),
    onHotkey: (callback) => {
      const listener = (_e, payload) => callback(payload);
      ipcRenderer.on('app:hotkey', listener);
      return () => ipcRenderer.removeListener('app:hotkey', listener);
    },
  },
  net: {
    onStats: (callback) => {
      const listener = (_e, stats) => callback(stats);
      ipcRenderer.on('net:stats', listener);
      return () => ipcRenderer.removeListener('net:stats', listener);
    },
  },
  window: {
    playerFullscreen: enabled => ipcRenderer.send('window:player-fullscreen', enabled),
    playerMini: (action,data) => ipcRenderer.send('window:player-mini',action,data),
    onPlayerMini: cb => subscribeChez('mini',cb),
    onPlayerRestored: cb => subscribeChez('player-restored', cb),
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
  },
  zapret: {
    status:         () => ipcRenderer.invoke('zapret-panel:status'),
    openGui:        () => ipcRenderer.invoke('zapret-panel:open-gui'),
    openFolder:     () => ipcRenderer.invoke('zapret-panel:open-folder'),
    testConnection: () => ipcRenderer.invoke('zapret-panel:test-connection'),
  },
  tiktok: {
    route: (action, input) => ipcRenderer.invoke('tiktok:route', action, input),
    onState: callback => {
      const handler = (_, state) => callback(state);
      ipcRenderer.on('tiktok:state', handler);
      return () => ipcRenderer.removeListener('tiktok:state', handler);
    },
  },
  proxy: {
    getState:       () => ipcRenderer.invoke('proxy:get-state'),
    getConfig:      () => ipcRenderer.invoke('proxy:get-config'),
    importLink:     (input) => ipcRenderer.invoke('proxy:import-link', input),
    refreshSubscription: () => ipcRenderer.invoke('proxy:refresh-subscription'),
    probeServers:        (opts) => ipcRenderer.invoke('proxy:probe-servers', opts),
    clearXray:           () => ipcRenderer.invoke('proxy:clear-xray'),
    selectServer:   (index) => ipcRenderer.invoke('proxy:select-server', index),
    setEngine:      (engineId) => ipcRenderer.invoke('proxy:set-engine', engineId),
    connect:        () => ipcRenderer.invoke('proxy:connect'),
    disconnect:     () => ipcRenderer.invoke('proxy:disconnect'),
    onState: (callback) => {
      const listener = (_e, state) => callback(state);
      ipcRenderer.on('proxy:state', listener);
      return () => ipcRenderer.removeListener('proxy:state', listener);
    },
  },
  notes: {
    list:   ()        => ipcRenderer.invoke('notes:list'),
    add:    (payload) => ipcRenderer.invoke('notes:add', payload),
    remove: (id)      => ipcRenderer.invoke('notes:remove', id),
    copy:   (id)      => ipcRenderer.invoke('notes:copy', id),
    drag:   (id)      => ipcRenderer.invoke('notes:drag', id),
    rename: (id, label) => ipcRenderer.invoke('notes:rename', id, label),
    setCategory: (id, cat) => ipcRenderer.invoke('notes:set-category', id, cat),
    getCategories: () => ipcRenderer.invoke('notes:get-categories'),
    addCategory: (name) => ipcRenderer.invoke('notes:add-category', name),
    removeCategory: (name) => ipcRenderer.invoke('notes:remove-category', name),
    downloadVideo: (url) => ipcRenderer.invoke('notes:download-video', url),
    onDownloadProgress: (cb) => {
      const fn = (_e, p) => cb(p);
      ipcRenderer.on('notes:download-progress', fn);
      return () => ipcRenderer.removeListener('notes:download-progress', fn);
    },
  },
  ai: {
    search: query => ipcRenderer.invoke('ai:search', query),
    screens: () => ipcRenderer.invoke('ai:screen-list'),
    frame: id => ipcRenderer.invoke('ai:screen-frame', id),
    checkCode: (name,text) => ipcRenderer.invoke('ai:check-code',name,text),
    saveCode: (name,text) => ipcRenderer.invoke('ai:save-code',name,text),
    getConfig:  ()      => ipcRenderer.invoke('ai:get-config'),
    setConfig:  (patch) => ipcRenderer.invoke('ai:set-config', patch),
    providers:  ()      => ipcRenderer.invoke('ai:providers'),
    importConnections: (entries) => ipcRenderer.invoke('ai:import-connections', entries),
    setConnection: (provider, key) => ipcRenderer.invoke('ai:set-connection', provider, key),
    listLocalModels: (provider) => ipcRenderer.invoke('ai:list-local-models', provider),
    localServer: (provider, action, value) => ipcRenderer.invoke('ai:local-server', provider, action, value),
    chat:       (args)  => ipcRenderer.invoke('ai:chat', args),
    getRouting: ()      => ipcRenderer.invoke('ai:get-routing'),
    setRouting: (patch) => ipcRenderer.invoke('ai:set-routing', patch),
    // Streaming: returns a function `cancel`. onChunk(delta), onDone({error?})
    chatStream: (args, onChunk, onDone) => {
      const requestId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const chunkFn = (_e, p) => { if (p?.requestId === requestId) onChunk(p.delta || '', p); };
      const doneFn  = (_e, p) => {
        if (p?.requestId !== requestId) return;
        ipcRenderer.removeListener('ai:stream-chunk', chunkFn);
        ipcRenderer.removeListener('ai:stream-done', doneFn);
        onDone?.(p);
      };
      ipcRenderer.on('ai:stream-chunk', chunkFn);
      ipcRenderer.on('ai:stream-done', doneFn);
      ipcRenderer.send('ai:chat-stream', { requestId, ...args });
      return () => {
        ipcRenderer.send('ai:cancel', requestId);
        ipcRenderer.removeListener('ai:stream-chunk', chunkFn);
        ipcRenderer.removeListener('ai:stream-done', doneFn);
      };
    },
  },
  apps: {
    playing: () => ipcRenderer.invoke('apps:playing'),
    list:    ()      => ipcRenderer.invoke('apps:list'),
    scan:    mode    => ipcRenderer.invoke('apps:scan',mode),
    launch:  (id)    => ipcRenderer.invoke('apps:launch', id),
    foldersGet: ()   => ipcRenderer.invoke('apps:folders:get'),
    foldersSet: (a)  => ipcRenderer.invoke('apps:folders:set', a),
    addManual: (payload) => ipcRenderer.invoke('apps:add-manual', payload),
    remove:    (id)      => ipcRenderer.invoke('apps:remove', id),
    pickFile:  ()        => ipcRenderer.invoke('apps:pick-file'),
    onScanProgress: (cb) => {
      const fn = (_e, p) => cb(p);
      ipcRenderer.on('apps:scan-progress', fn);
      return () => ipcRenderer.removeListener('apps:scan-progress', fn);
    },
  },
  screenShare: {
    // Main → renderer: 'screen-share:request' with sources, renderer responds via answer().
    onRequest: (cb) => {
      const fn = (_e, payload) => cb(payload);
      ipcRenderer.on('screen-share:request', fn);
      return () => ipcRenderer.removeListener('screen-share:request', fn);
    },
    answer: (requestId, sourceId) => ipcRenderer.send('screen-share:answer', { requestId, sourceId }),
  },
  diagnostics: action=>ipcRenderer.invoke('recovery:status',action),
  updater: {
    rollbackTarget: () => ipcRenderer.invoke('updater:rollback-target'),
    rollback: () => ipcRenderer.invoke('updater:rollback'),
    onRollback: cb => {
      const listener = (_,value)=>cb(value);
      ipcRenderer.on('updater:rollback-progress',listener);
      return ()=>ipcRenderer.removeListener('updater:rollback-progress',listener);
    },
    check:   () => ipcRenderer.invoke('updater:check'),
    snapshot: (id,data) => ipcRenderer.invoke('updater:snapshot', id,data),
    skipCopy: () => ipcRenderer.invoke('updater:skip-copy'),
    install: () => ipcRenderer.invoke('updater:install'),
    defer: () => ipcRenderer.invoke('updater:defer'),
    state:      () => ipcRenderer.invoke('updater:state'),
    getAutoUpdate: () => ipcRenderer.invoke('updater:get-auto-update'),
    setAutoUpdate: (val) => ipcRenderer.invoke('updater:set-auto-update', val),
    on: (callback) => {
      const events = ['checking', 'available', 'none', 'progress', 'backup', 'downloaded', 'error'];
      const listeners = events.map((ev) => {
        const channel = `updater:${ev}`;
        const fn = (_e, payload) => callback(ev, payload);
        ipcRenderer.on(channel, fn);
        return [channel, fn];
      });
      return () => listeners.forEach(([c, f]) => ipcRenderer.removeListener(c, f));
    },
  },
  // AIRI Integration APIs
  airi: {
    // Execute a command (media, discord, telegram, web search)
    executeCommand: (command) => ipcRenderer.invoke('airi:execute-command', command),
    // Process a message and get response
    processMessage: (data) => ipcRenderer.invoke('airi:process-message', data),
    // Web search
    webSearch: (query, openWindow = false) => ipcRenderer.invoke('airi:web-search', query, openWindow),
    // Get user context/memory
    getUserContext: (platformId) => ipcRenderer.invoke('airi:get-user-context', platformId),
    // Discord bot connection
    connectDiscord: (token) => ipcRenderer.invoke('airi:discord-connect', token),
    disconnectDiscord: () => ipcRenderer.invoke('airi:discord-disconnect'),
    getDiscordStatus: () => ipcRenderer.invoke('airi:discord-status'),
    // Telegram
    toggleTelegramAutoReply: (chatId, enabled) => ipcRenderer.invoke('airi:telegram-toggle', chatId, enabled),
    getTelegramChats: () => ipcRenderer.invoke('airi:telegram-chats'),
    // Media control
    mediaControl: (service, action, params = {}) => ipcRenderer.send('airi:media-control', { service, action, ...params }),
    // Listen for commands from AIRI
    onCommand: (callback) => {
      const fn = (_e, cmd) => callback(cmd);
      ipcRenderer.on('airi:command', fn);
      return () => ipcRenderer.removeListener('airi:command', fn);
    },
    // Listen for incoming messages from Discord/Telegram
    onIncomingMessage: (callback) => {
      const fn = (_e, msg) => callback(msg);
      ipcRenderer.on('airi:incoming-message', fn);
      return () => ipcRenderer.removeListener('airi:incoming-message', fn);
    },
    // Switch service
    switchService: (serviceId) => ipcRenderer.send('service:switch', serviceId),
    // Open URL in service
    openUrl: (url) => ipcRenderer.send('service:open-url', url),
    // Approval Gates: слушаем запросы на подтверждение опасных тулов
    onConfirmTool: (callback) => {
      const fn = (_e, payload) => callback(payload);
      ipcRenderer.on('airi:confirm-tool', fn);
      return () => ipcRenderer.removeListener('airi:confirm-tool', fn);
    },
    // Ответить на запрос подтверждения тула
    confirmToolResponse: (requestId, approved) => ipcRenderer.invoke('airi:confirm-tool-response', { requestId, approved }),
  },
  // Media control for ServiceView
  onMediaControl: (callback) => {
    const fn = (_e, cmd) => callback(cmd);
    ipcRenderer.on('media:control', fn);
    return () => ipcRenderer.removeListener('media:control', fn);
  },
  // YouTube Mini Player (Picture-in-Picture)
  youtubeMiniPlayer: {
    open: (videoUrl,id) => ipcRenderer.invoke('youtube-miniplayer:open', videoUrl,id),
    close: () => ipcRenderer.invoke('youtube-miniplayer:close'),
    isOpen: () => ipcRenderer.invoke('youtube-miniplayer:is-open'),
  },
});
