const fs = require('node:fs');
const { mkdir, stat, rename, readdir, unlink } = fs.promises;
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const maxSize = 1024 ** 3;
const installed = new WeakSet();

function publicInstaller(url, options) {
  return url instanceof URL && url.origin === 'https://github.com' && !url.username && !url.password &&
    /^\/KiTiKeT9\/chinazes\/releases\/download\/v(\d+\.\d+\.\d+)\/Chinazes-Setup-\1\.exe$/i.test(url.pathname) &&
    typeof options?.sha512 === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(options.sha512) &&
    !options.sha2 && !Object.keys(options.headers || {}).some(k => /authorization|cookie/i.test(k));
}

async function verified(file, digest, signal) {
  const hash = createHash('sha512');
  for await (const chunk of fs.createReadStream(file, {signal})) hash.update(chunk);
  return hash.digest('base64') === digest;
}

async function receive(url, destination, options, request) {
  // electron-updater clears pending on errors. Keep just one partial beside it
  // on the same filesystem so final handoff is an atomic rename.
  const dir = path.join(path.dirname(destination), '..', 'chinazes-resume');
  const name = Buffer.from(options.sha512, 'base64').toString('hex') + '.part';
  const file = path.join(dir,name);
  await mkdir(dir,{recursive:true});
  for (const old of await readdir(dir)) {
    if (old !== name && /^[a-f0-9]{128}\.part$/.test(old)) await unlink(path.join(dir,old)).catch(()=>{});
  }
  let offset = await stat(file).then(s=>s.size, e=>{ if(e.code !== 'ENOENT') throw e; return 0; });
  if (offset > maxSize) { await unlink(file); offset=0; }

  const ctrl = new AbortController();
  const {signal} = ctrl;
  const cancel = () => ctrl.abort();
  let timer;
  function touch() {
    clearTimeout(timer);
    timer = setTimeout(()=>ctrl.abort(new Error('Network timeout')),45000);
    timer.unref();
  }
  const token = options.cancellationToken;
  token?.onCancel(cancel);
  try {
    signal.throwIfAborted();
    touch();
    const get = from => request(url.href, {headers:from?{Range:'bytes='+from+'-'}:{},
      signal,credentials:'omit',cache:'no-store',redirect:'follow'});
    let response = await get(offset);
    if (offset && response.status === 416) {
      await response.body?.cancel();
      if (await verified(file,options.sha512,signal)) {
        await rename(file,destination);
        return destination;
      }
      await unlink(file);
      offset=0;
      response=await get(0);
    }
    const length=Number(response.headers.get('content-length'));
    let total=length;
    if (response.status===206) {
      const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
      total=Number(match?.[3]);
      if (!offset || !match || Number(match[1])!==offset || Number(match[2])!==total-1 ||
          total<=offset || (length && offset+length!==total)) {
        await unlink(file).catch(()=>{});
        throw Error('Network range mismatch');
      }
    } else if (response.status===200) {
      // Some proxies ignore Range. Replace the previous bytes in this case.
      offset=0;
    } else throw Error('Network HTTP '+response.status);
    if (!response.body || !Number.isSafeInteger(total) || total<0 || total>maxSize)
      throw Error('Network response size');
    let transferred=offset, reported=offset, last=0;
    const start=Date.now();
    function progress(done) {
      const now=Date.now();
      if (!done && now-last<300) return;
      options.onProgress?.({
        total:total || (done?transferred:0),transferred,delta:transferred-reported,
        percent:done?100:total?Math.min(99.9,transferred/total*100):0,
        bytesPerSecond:Math.round((transferred-offset)*1000/Math.max(1,now-start)),
      });
      reported=transferred;
      last=now;
    }
    touch();
    await pipeline(response.body,async function* (chunks) {
      for await (const chunk of chunks) {
        touch();
        transferred+=chunk.length;
        if (transferred>(total || maxSize)) throw Error('Network download too large');
        yield chunk;
        progress(false);
      }
    },fs.createWriteStream(file,{flags:offset?'a':'w',mode:0o600}),{signal});
    clearTimeout(timer);
    if (total && total!==transferred) throw Error('Network download interrupted');
    if (!transferred || !await verified(file,options.sha512,signal)) {
      await unlink(file);
      throw Error('Installer SHA512 checksum mismatch');
    }
    signal.throwIfAborted();
    await rename(file,destination);
    progress(true);
    return destination;
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    token?.removeListener('cancel',cancel);
    ctrl.abort();
  }
}

// Only replace the full public installer transfer. The existing provider still
// resolves releases, performs differential updates and runs signature checks.
function installResume(executor,net) {
  if (!executor?.download || !net?.fetch || installed.has(executor)) return;
  const native=executor.download.bind(executor);
  executor.download=(url,destination,options)=>{
    if (!publicInstaller(url,options)) return native(url,destination,options);
    return receive(url,destination,options,net.fetch.bind(net));
  };
  installed.add(executor);
}

module.exports={installResume};
