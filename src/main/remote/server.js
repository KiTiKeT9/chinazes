const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes, randomInt, X509Certificate } = require('node:crypto');
const ipaddr = require('ipaddr.js');

const MAX_FILE = 25 * 1024 * 1024;
const secret = () => randomBytes(32).toString('base64url');
const fail = (status, message = 'Нет доступа') => { throw Object.assign(new Error(message), {status}); };
const assets = new Map([['/', ['index.html','text/html; charset=utf-8']], ['/remote.css',['remote.css','text/css']], ['/remote.js',['remote.js','text/javascript']], ['/chez.png',['chez.png','image/png']]]);
function interfaces() {
  const virtual = n => Number(/virtual|hyper-v|vmware|vethernet|loopback|tap-|vpn|wireguard|wsl/i.test(n.name));
  return Object.entries(os.networkInterfaces()).flatMap(([name, entries]) => (entries || [])
    .filter(i => i.family === 'IPv4' && !i.internal && ipaddr.parse(i.address).range() === 'private')
    .map(({address,netmask}) => ({name, address, netmask}))).sort((a,b)=>virtual(a)-virtual(b));
}
function sameNetwork(address, {address: host, netmask}) {
  if (!ipaddr.IPv4.isValid(address)) return false;
  const client = ipaddr.parse(address);
  const prefix = ipaddr.parse(netmask).prefixLengthFromSubnetMask();
  return prefix !== null && client.range() === ipaddr.parse(host).range() && client.match(ipaddr.parse(host),prefix);
}
function safeName(name) {
  const s = String(name || '').split(/[/\\]/).pop().replace(/[\x00-\x1f<>:"|?*\u202a-\u202e\u2066-\u2069]/g,'_')
    .slice(0,140).replace(/^[. ]+|[. ]+$/g,'');
  return !s || /^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s) ? 'file.bin' : s;
}
function link(text) {
  if (typeof text !== 'string' || text.length > 3000 || !/^https?:\/\//i.test(text)) fail(400,'Нужна ссылка http или https');
  let url;
  try { url = new URL(text); } catch { fail(400,'Проверь ссылку'); }
  if (url.username || url.password) fail(400,'Убери данные входа из ссылки');
  return url.href;
}
function body(req, limit) {
  return new Promise((resolve,reject) => {
    const chunks = [];
    let bytes = 0;
    const tooLarge = () => reject({status:413,message:'Слишком большой запрос'});
    if (Number(req.headers['content-length']) > limit) return tooLarge();
    req.on('data',chunk => {
      bytes += chunk.length;
      if (bytes > limit) { req.pause(); return tooLarge(); }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error',reject);
  });
}
function metrics() {
  const sample = () => os.cpus().reduce(([idle,total],{times}) =>
    [idle+times.idle,total+Object.values(times).reduce((a,b)=>a+b,0)], [0,0]);
  let [idle,total] = sample(), last = 0, stats;
  return () => {
    if (Date.now()-last >= 1000) {
      const [i,t] = sample();
      const ram = os.totalmem();
      stats = {cpu:t > total ? Math.max(0,Math.min(100,Math.round(100*(1-(i-idle)/(t-total))))) : null,
        used:ram-os.freemem(), total:ram};
      idle=i; total=t; last=Date.now();
    }
    return stats;
  };
}
function itemInfo(item) {
  return item && {id:item.id,name:item.name,size:item.data?.length,url:item.url};
}

class RemoteServer {
  constructor({networks = interfaces, bridge, changed = () => {}} = {}) {
    this.networks = networks;
    this.bridge = bridge;
    this.changed = changed;
  }
  bindPlayer(player) { this.player = player; }
  status() {
    const s = this.session;
    return {networks:this.networks(), phase:s?.phase || 'off', expires:s?.expires,
      origin:s?.origin, fingerprint:s?.fingerprint, qr:s?.qr, code:s?.code,
      ip:s?.ip, permissions:s?.permissions, inbox:itemInfo(s?.inbox), outbox:itemInfo(s?.outbox)};
  }
  assertLive(s) {
    if (!s || this.session !== s || (s.expires && Date.now() >= s.expires)) fail(401);
  }
  async start(address, options) {
    if (this.session) fail(409,'Сначала отключи текущий пульт');
    const network = this.networks().find(n => n.address === address);
    if (!network) fail(400,'Выбери локальную сеть');
    const s = this.session = {phase:'starting', network, sockets:new Set(), requests:new Map(), turns:[]};
    try {
      this.configure(options);
      const keys = await require('selfsigned').generate([{name:'commonName',value:'Chinazes Remote'}],{
        keySize:2048,algorithm:'sha256',notAfterDate:new Date(Date.now()+86400000),
        extensions:[{name:'basicConstraints',cA:false},{name:'subjectAltName',altNames:[{type:7,ip:address}]}]
      });
      this.assertLive(s);
      s.fingerprint = new X509Certificate(keys.cert).fingerprint256;
      const server = s.server = https.createServer({cert:keys.cert,key:keys.private,minVersion:'TLSv1.2',
        requestTimeout:90000,headersTimeout:10000,handshakeTimeout:10000,maxHeaderSize:8192}, (req,res) => {
        res.setHeader('Cache-Control','no-store');
        res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'");
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Referrer-Policy','no-referrer');
        this.route(s, req, res).catch(err => {
          if (res.destroyed || res.headersSent) return;
          const status = Number.isInteger(err.status) ? err.status : 500;
          res.writeHead(status,{'Content-Type':'application/json', Connection:'close'});
          res.end(JSON.stringify({error:status===500 ? 'Не удалось выполнить действие на ПК' : err.message}));
        });
      });
      server.on('connection',socket => {
        if (s !== this.session || !sameNetwork(socket.remoteAddress,network) || s.sockets.size >= 20) return socket.destroy();
        s.sockets.add(socket);
        socket.once('close',()=>s.sockets.delete(socket));
      });
      await new Promise((resolve,reject) => {
        server.once('error',reject);
        server.listen(0,address,()=>{server.removeListener('error',reject); resolve();});
      });
      server.on('error',()=>this.stop(s));
      this.assertLive(s);
      s.origin = 'https://'+address+':'+server.address().port;
      s.ticket = secret();
      const qr = require('qrcode-generator')(0,'M');
      qr.addData(s.origin+'/#'+s.ticket);
      qr.make();
      s.qr = qr.createDataURL(6,24);
      s.stats = metrics();
      s.phase = 'pair';
      this.expiry(s,180000);
    } catch (error) {
      this.stop(s);
      throw error;
    }
  }
  expiry(s,ms) {
    clearTimeout(s.timer);
    s.expires = Date.now()+ms;
    s.timer = setTimeout(()=>this.stop(s),ms);
    s.timer.unref();
  }
  configure({chat,files,games}={}) {
    const s = this.session;
    this.assertLive(s);
    s.permissions = {chat:chat===true,files:files===true,games:Array.isArray(games) ? games.slice(0,60) : []};
    if (!s.permissions.files) { s.inbox=s.outbox=null; s.upload=null; }
    if (!s.permissions.chat) { s.chat?.abort(); s.turns=[]; }
    if (s.game && !s.permissions.games.some(g=>g.id===s.game.id)) s.game.controller.abort();
    this.changed();
  }
  approve(code) {
    const s = this.session;
    this.assertLive(s);
    if (s.phase !== 'pending' || code!==s.code) fail(409,'Повтори привязку');
    s.phase='active'; s.code=null;
    clearTimeout(s.timer);
    s.timer=null;
    s.expires=null;
    s.since=s.lastSeen=Date.now();
    this.player?.enabled(true);
    this.changed();
  }
  stop(s=this.session) {
    if (!s || s !== this.session) return;
    this.session=null;
    clearTimeout(s.timer);
    s.chat?.abort();
    s.game?.controller.abort();
    s.inbox=s.outbox=s.turns=s.ticket=s.token=s.qr=null;
    s.server?.close();
    for (const socket of s.sockets) socket.destroy();
    if (s.phase==='active') this.player?.enabled(false);
    this.changed();
  }
  transfer(s, item) {
    this.assertLive(s);
    if (s.phase!=='active' || !s.permissions.files) fail(403);
    if (item.data?.length > MAX_FILE) fail(413,'Максимальный размер файла 25 МБ');
    s.outbox = {id:secret(),...item};
    this.changed();
  }
  async route(s,req,res) {
    this.assertLive(s);
    if (!s.origin || 'https://'+req.headers.host !== s.origin) fail(403);
    const ip = req.socket.remoteAddress;
    const now = Date.now();
    if (!s.lastNetworkCheck || now-s.lastNetworkCheck>=10000) {
      s.lastNetworkCheck=now;
      if (!this.networks().some(n=>n.address===s.network.address && n.netmask===s.network.netmask && n.name===s.network.name)) {
        this.stop(s);
        return;
      }
    }
    const rate = s.requests.get(ip);
    if (!rate || now-rate.start>10000) {
      if (s.requests.size>256) s.requests.clear();
      s.requests.set(ip,{start:now,count:1});
    } else if (++rate.count > 100) fail(429,'Слишком много запросов');
    if (req.method==='GET' && assets.has(req.url)) {
      const [name,type] = assets.get(req.url);
      let filename = path.join(__dirname,'site',name);
      if (name === 'chez.png') {
        const dir = path.join(__dirname,'../../../dist/assets');
        const logo = fs.existsSync(dir) && fs.readdirSync(dir).find(asset=>/^chinazes-[\w-]+\.png$/.test(asset));
        filename = logo ? path.join(dir,logo) : path.join(__dirname,'../../renderer/chinazes.png');
      }
      const buffer = fs.readFileSync(filename);
      res.writeHead(200,{'Content-Type':type});
      return res.end(buffer);
    }
    if (req.method!=='POST' || req.headers.origin!==s.origin) fail(403);
    const upload = req.url==='/file';
    if (req.headers['content-type'] !== (upload ? 'application/octet-stream' : 'application/json')) fail(415);
    const pair = req.url==='/pair';
    if (!pair && (!s.token || s.ip!==ip || req.headers.authorization!=='Bearer '+s.token)) fail(401);
    if (!pair && s.phase==='active') s.lastSeen=Date.now();
    const json = (obj={ok:true}) => {
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(obj));
    };
    if (upload) {
      if (s.phase!=='active' || !s.permissions.files) fail(403);
      if (s.inbox || s.upload) fail(409,'Дождись приёма файла или ссылки на ПК');
      const id = s.upload = secret();
      try {
        const data = await body(req,MAX_FILE);
        this.assertLive(s);
        if (id!==s.upload || !s.permissions.files) fail(403);
        let name;
        try { name=safeName(decodeURIComponent(req.headers['x-file-name'] || '')); } catch { fail(400); }
        s.inbox={id,name,data};
        this.changed();
        return json();
      } finally { if (s.upload===id) s.upload=null; }
    }
    const raw = await body(req,16384);
    this.assertLive(s);
    let input;
    try { input=JSON.parse(raw.toString()); } catch { fail(400); }
    if (!input || typeof input!=='object' || Array.isArray(input)) fail(400);
    if (pair) {
      if (s.phase!=='pair' || input.ticket!==s.ticket) fail(401,'Нужен новый QR-код');
      s.ticket=s.qr=null;
      const ua=req.headers['user-agent'] || '';
      s.label=['iPhone','iPad','Android','Windows','Macintosh','Linux'].find(label=>ua.includes(label)) || 'Браузер';
      s.ip=ip; s.phase='pending'; s.token=secret();
      s.code=String(randomInt(1000000)).padStart(6,'0');
      this.expiry(s,120000);
      this.changed();
      return json({token:s.token,code:s.code});
    }
    if (req.url==='/disconnect') {
      res.once('finish',()=>this.stop(s));
      return json();
    }
    if (s.phase!=='active') {
      if (req.url==='/state') return json({phase:s.phase,code:s.code});
      fail(403);
    }
    const {files,chat,games} = s.permissions;
    switch (req.url) {
      case '/state':
        return json({phase:s.phase, stats:s.stats(), sources:this.player?.snapshot() || [],
          chat, files, games:games.map(({name,key})=>({name,key})), outbox:itemInfo(s.outbox),
          waiting:!!s.inbox, turns:s.turns, thinking:!!s.chat});
      case '/player':
        if (!this.player?.command(input)) fail(400,'Обнови список источников');
        return json();
      case '/link':
        if (!files) fail(403);
        if (s.inbox || s.upload) fail(409,'Дождись приёма на ПК');
        s.inbox={id:secret(),url:link(input.url)};
        this.changed();
        return json();
      case '/download':
        if (!files || !s.outbox?.data || input.id!==s.outbox.id) fail(403);
        res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment'});
        return res.end(s.outbox.data);
      case '/launch': {
        const game = games.find(g=>g.key===input.key);
        if (!game) fail(403);
        if (s.game || now-s.launched<10000) fail(429,'Подожди 10 секунд перед следующим запуском');
        s.launched=now;
        const controller = new AbortController();
        s.game={controller,id:game.id};
        try {
          const result=await this.bridge('launch',game.id,controller.signal);
          if (controller.signal.aborted || !result?.ok) fail(409,'Не удалось запустить игру на ПК');
          return json();
        } finally { s.game=null; }
      }
      case '/chat': {
        if (!chat) fail(403);
        const text=typeof input.text==='string' && input.text.trim();
        if (!text || text.length>2000) fail(400,'Сообщение должно содержать от 1 до 2000 символов');
        if (s.chat) fail(409,'Чез ещё отвечает');
        const controller = s.chat = new AbortController();
        const message={role:'user',content:text};
        const history=s.turns.slice(-10);
        s.turns=[...history,message];
        try {
          const result=await this.bridge('chat',s.turns,controller.signal);
          if (controller.signal.aborted) fail(403);
          if (!result?.answer) fail(409,'Проверь подключение модели Чез на ПК');
          s.turns.push({role:'assistant',content:String(result.answer).slice(0,8000)});
          return json();
        } finally {
          if (s.turns?.at(-1)===message) s.turns=history;
          s.chat=null;
        }
      }
      default: fail(404);
    }
  }
}
module.exports = {RemoteServer, interfaces, MAX_FILE, safeName, link, secret, sameNetwork};
