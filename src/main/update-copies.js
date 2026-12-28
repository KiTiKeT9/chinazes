// Local update snapshots use a different random password for each archive.
// Only the OS-protected password travels with the encrypted data.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const archive = require('./archive');
const pattern = /^(\d{13})-(\d+\.\d+\.\d+)-([a-f0-9]{12})\.snapshot$/;
function copies(dir, storage) {
  async function list() {
    const files = await fs.readdir(dir, {withFileTypes:true}).catch(e=>{
      if (e.code==='ENOENT') return [];
      throw e;
    });
    return files.filter(f=>f.isFile() && pattern.test(f.name)).map(f=>{
      const [,stamp,version] = f.name.match(pattern);
      return {id:f.name, at:Number(stamp), version};
    }).sort((a,b)=>b.at-a.at);
  }
  async function save(version,data) {
    if (!storage.isEncryptionAvailable() || storage.getSelectedStorageBackend?.()==='basic_text')
      throw Error('storage');
    const name = Date.now()+'-'+version+'-'+crypto.randomBytes(6).toString('hex')+'.snapshot';
    if (!pattern.test(name)) throw Error('version');
    const pass = crypto.randomBytes(32).toString('base64');
    const wrapped = storage.encryptString(pass);
    if (wrapped.length > 65535) throw Error('storage');
    const header = Buffer.alloc(2);
    header.writeUInt16LE(wrapped.length);
    const sealed = await archive.seal({format:1,data},pass);
    await fs.mkdir(dir,{recursive:true});
    const dest = path.join(dir,name);
    const file = await fs.open(dest+'.tmp','wx',0o600);
    try {
      try {
        for(const part of [header,wrapped,sealed]) await file.writeFile(part);
        await file.sync();
      } finally {await file.close();}
      await fs.rename(dest+'.tmp',dest);
    } catch (e) {
      await fs.unlink(dest+'.tmp').catch(()=>{});
      throw e;
    }
    const items = await list();
    for (const old of items.slice(3)) await fs.unlink(path.join(dir,old.id)).catch(()=>{});
    return name;
  }
  async function read(id) {
    if (typeof id!=='string' || !pattern.test(id)) throw Error('Недопустимый номер копии.');
    const file = path.join(dir,id);
    const info = await fs.lstat(file);
    if (!info.isFile() || info.size>archive.limit+65537) throw Error('Неверный файл копии.');
    const bytes = await fs.readFile(file);
    const offset = bytes.readUInt16LE()+2;
    const pass = storage.decryptString(bytes.subarray(2,offset));
    return archive.unseal(bytes.subarray(offset),pass);
  }
  return {list,save,read};
}
function localCopies() {
  const {app,safeStorage} = require('electron');
  return copies(path.join(app.getPath('userData'),'update-copies'),safeStorage);
}
module.exports = {copies, localCopies};
