const fs = require('node:fs');
const path = require('node:path');
const { PROVIDERS } = require('./ai-models');

const cloud = (id) => typeof id === 'string' && Object.hasOwn(PROVIDERS, id) && !PROVIDERS[id].local;

// Only the main process owns credentials. Profiles store a provider ID and a model ID.
function createConnections(dir, storage) {
  const file = path.join(dir, 'ai-config.json');
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch (e) {
    if (e.code !== 'ENOENT') {
      try {
        fs.copyFileSync(file, file + '.backup-' + Date.now(), fs.constants.COPYFILE_EXCL);
      } catch {
        /* A read-only profile can still use local models. */
      }
    }
  }
  let provider = Object.hasOwn(PROVIDERS, saved.provider) ? saved.provider : 'groq';
  let model = typeof saved.model === 'string' ? saved.model : '';
  let encrypted = { ...saved.encryptedKeys };
  let legacy = cloud(provider) && typeof saved.apiKey === 'string' ? saved.apiKey : '';

  function seal(key) {
    if (
      !storage.isEncryptionAvailable() ||
      (process.platform === 'linux' && storage.getSelectedStorageBackend?.() === 'basic_text')
    )
      throw Error('Хранилище ключей недоступно. Подключение не сохранено.');
    return storage.encryptString(key).toString('base64');
  }
  function keyFor(id) {
    if (!cloud(id)) return '';
    if (id === provider && legacy) return legacy;
    if (!encrypted[id]) return '';
    try {
      return storage.decryptString(Buffer.from(encrypted[id], 'base64'));
    } catch {
      return '';
    }
  }
  function write(keys, nextProvider = provider, nextModel = model) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(
      tmp,
      JSON.stringify({ provider: nextProvider, model: nextModel, encryptedKeys: keys }, null, 2),
      { mode: 0o600 },
    );
    fs.renameSync(tmp, file);
    encrypted = keys;
    legacy = '';
    provider = nextProvider;
    model = nextModel;
  }
  function keysWithLegacy() {
    return legacy ? { ...encrypted, [provider]: seal(legacy) } : { ...encrypted };
  }
  if (legacy) {
    try {
      write(keysWithLegacy());
    } catch {
      /* Keep the original file until encrypted storage is available. */
    }
  }
  function config() {
    return { provider, model, hasKey: !!keyFor(provider) };
  }
  function catalog() {
    return Object.fromEntries(
      Object.entries(PROVIDERS).map(([id, info]) => [
        id,
        { ...info, hasKey: !!keyFor(id), selectedModel: id === provider ? model : '' },
      ]),
    );
  }
  function importKeys(entries) {
    const keys = keysWithLegacy();
    let changed = !!legacy;
    for (const [id, value] of Object.entries(entries)) {
      if (!cloud(id) || typeof value !== 'string' || !value.trim() || keys[id]) continue;
      keys[id] = seal(value.trim());
      changed = true;
    }
    if (changed) write(keys);
    return Object.keys(entries).filter((id) => cloud(id) && !!keyFor(id));
  }
  function update(id, key, primary = false, nextModel = model) {
    if (!Object.hasOwn(PROVIDERS, id) || typeof nextModel !== 'string')
      throw Error('Неизвестный провайдер или модель.');
    const keys = keysWithLegacy();
    if (key !== undefined) {
      if (typeof key !== 'string' || (key.trim() && !cloud(id)))
        throw Error('Проверь подключение провайдера.');
      if (key.trim()) keys[id] = seal(key.trim());
      else delete keys[id];
    }
    write(keys, primary ? id : provider, primary ? nextModel : model);
    return config();
  }
  return { config, catalog, keyFor, importKeys, update };
}
module.exports = { createConnections };
