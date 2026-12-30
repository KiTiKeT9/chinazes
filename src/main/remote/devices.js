const {RemoteServer,interfaces,secret} = require('./server');

// Each paired client has its own origin, token, chat, transfer buffers and sockets.
// Only the media subscription and the permissions selected on the PC are shared.
class RemoteDevices {
  constructor({networks=interfaces,bridge,changed=()=>{}}={}) {
    this.networks=networks;
    this.bridge=bridge;
    this.changed=changed;
    this.clients=new Map();
    this.selected=null;
    this.sharing=false;
  }
  bindPlayer(player) { this.player=player; }
  get current() { return this.clients.get(this.selected); }
  get session() { return this.current?.session || null; }
  get active() {
    return [...this.clients].filter(([,server])=>server.session?.phase==='active');
  }
  notify() {
    const active=this.active;
    if (this.sharing!==!!active.length) {
      this.sharing=!!active.length;
      this.player?.enabled(this.sharing);
    }
    this.changed({phase:this.session?.phase || 'off',count:active.length,
      inbox:active.some(([,server])=>!!server.session.inbox)});
  }
  status() {
    const now=Date.now();
    const devices=this.active.map(([device,{session:s}])=>({
      device,label:s.label,ip:s.ip,since:s.since,lastSeen:s.lastSeen,
      online:now-s.lastSeen<30000,inbox:!!s.inbox
    }));
    return {...(this.current?.status() || {networks:this.networks(),phase:'off'}),device:this.selected,devices};
  }
  async start(address,permissions) {
    if (this.session && this.session.phase!=='active') throw Error('Заверши привязку устройства');
    if (this.clients.size>=8) throw Error('Отключи одно из восьми устройств');
    const id=secret();
    const server=new RemoteServer({networks:this.networks,bridge:this.bridge,changed:()=>{
      if (!server.session) {
        this.clients.delete(id);
        if (this.selected===id) this.selected=this.clients.keys().next().value || null;
      }
      this.notify();
    }});
    server.bindPlayer({
      enabled:()=>this.notify(),
      snapshot:()=>this.player?.snapshot() || [],
      command:input=>this.player?.command(input)
    });
    this.clients.set(id,server);
    this.selected=id;
    try {
      await server.start(address,permissions);
      this.notify();
    } catch (err) {
      if (this.clients.delete(id) && this.selected===id) this.selected=this.clients.keys().next().value || null;
      this.notify();
      throw err;
    }
  }
  select(device) {
    if (this.session?.phase!=='active' || this.clients.get(device)?.session?.phase!=='active')
      throw Error('Список устройств изменился');
    this.selected=device;
    this.notify();
  }
  configure(options) {
    for(const server of this.clients.values()) server.configure(options);
  }
  stop() {
    for(const server of [...this.clients.values()]) server.stop();
  }
}
module.exports={RemoteDevices};
