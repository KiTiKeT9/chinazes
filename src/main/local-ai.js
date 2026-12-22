const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile, spawn } = require('node:child_process');
const execute = require('node:util').promisify(execFile);
const wait = require('node:timers/promises').setTimeout;
const { PROVIDERS } = require('./ai-models');

function server(provider) {
  if (provider === 'lmstudio_tools') return 'lmstudio';
  if (provider === 'ollama' || provider === 'lmstudio') return provider;
  throw Error('Неизвестный локальный сервер');
}

function executable(id) {
  const win = process.platform === 'win32';
  const name = (id === 'ollama' ? 'ollama' : 'lms') + (win ? '.exe' : '');
  const dirs =
    id === 'ollama'
      ? [
          path.join(
            process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
            'Programs',
            'Ollama',
          ),
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Ollama'),
        ]
      : [path.join(os.homedir(), '.lmstudio', 'bin')];
  dirs.push(...(process.env.PATH || '').split(path.delimiter));
  for (const dir of dirs) {
    if (!path.isAbsolute(dir) || path.resolve(dir) === process.cwd()) continue;
    const file = path.join(dir, name);
    try {
      if (fs.statSync(file).isFile()) return file;
    } catch {}
  }
}

const unique = (ids) =>
  [
    ...new Set(
      ids.filter((id) => typeof id === 'string' && id && !/(?:^text-embedding-|[:-]cloud$)/i.test(id)),
    ),
  ].sort();
const cliOptions = { windowsHide: true, timeout: 12000, maxBuffer: 8 * 1024 * 1024 };

async function ollamaModels(root) {
  const models = [];
  async function walk(dir, parts) {
    for (const entry of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (entry.isDirectory() && parts.length < 5)
        await walk(path.join(dir, entry.name), [...parts, entry.name]);
      if (entry.isFile() && parts.length >= 3) {
        const id = parts.join('/').replace(/^registry\.ollama\.ai\/(?:library\/)?/, '');
        models.push(id + ':' + entry.name);
      }
    }
  }
  await walk(path.join(root, 'manifests'), []);
  return unique(models);
}

async function probe(id, request) {
  try {
    const response = await request(PROVIDERS[id].baseUrl + '/models', {
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    if (!response.ok) return { error: 'Сервер ответил HTTP ' + response.status };
    const json = await response.json();
    if (!Array.isArray(json?.data)) return { error: 'Неизвестный ответ на порту сервера' };
    return { online: true, models: unique(json.data.map((m) => m?.id)) };
  } catch (e) {
    if (e.name === 'TimeoutError') return { error: 'Сервер долго не отвечает. Повтори проверку.' };
    return { online: false };
  }
}

function createLocalAI(
  userData,
  {
    find = executable,
    run = execute,
    launch = spawn,
    request = (...args) => fetch(...args),
    root = process.env.OLLAMA_MODELS || path.join(os.homedir(), '.ollama', 'models'),
  } = {},
) {
  const file = path.join(userData, 'local-servers.json');
  const auto = { ollama: false, lmstudio: false };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const id of Object.keys(auto)) auto[id] = saved?.[id] === true;
  } catch {}
  const pending = new Map();
  let child = null;
  let closed = false;
  function setAuto(provider, value) {
    const id = server(provider);
    if (typeof value !== 'boolean') throw Error('Неверная настройка запуска');
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ ...auto, [id]: value }));
    auto[id] = value;
    return value;
  }
  async function list(provider) {
    const id = server(provider);
    const failure = await pending.get(id)?.then(
      () => null,
      (e) => e.message,
    );
    const result = await probe(id, request);
    const exe = find(id);
    const status = {
      auto: auto[id],
      installed: !!exe,
      online: !!result.online,
      models: [],
      error: result.error || (!result.online && failure),
    };
    if (result.online) {
      let models = result.models;
      if (id === 'lmstudio') {
        // The compatibility API can include embeddings or only loaded instances.
        const catalog = await studioCatalog(request);
        if (catalog?.length && catalog.every((m) => m.type)) {
          models = unique(
            catalog
              .filter((m) => m.type === 'llm')
              .flatMap((m) => [m.key, ...(m.loaded_instances || []).map((instance) => instance.id)]),
          );
        }
      }
      return { ...status, ok: true, models };
    }
    try {
      if (id === 'ollama') status.models = await ollamaModels(root);
      else if (exe) {
        const { stdout } = await run(exe, ['ls', '--llm', '--json'], cliOptions);
        status.models = unique(
          JSON.parse(stdout)
            .filter((m) => m.type === 'llm')
            .map((m) => m.modelKey),
        );
      }
    } catch {
      status.error ||= 'Не удалось прочитать каталог локальных моделей.';
    }
    if (!exe)
      status.error ||=
        id === 'ollama'
          ? 'Ollama не найдена. Установи её или запусти сервер вручную.'
          : 'Команда lms не найдена. Запусти сервер в LM Studio.';
    return { ...status, ok: status.models.length > 0 || !status.error };
  }
  async function startOnce(id) {
    const initial = await probe(id, request);
    if (initial.online) return;
    if (initial.error) throw Error(initial.error);
    if (closed) throw Error('Chinazes закрывается');
    const exe = find(id);
    if (!exe) throw Error(id === 'ollama' ? 'Ollama не найдена' : 'Команда lms не найдена');
    if (id === 'lmstudio') {
      try {
        await run(exe, ['server', 'start', '--bind', '127.0.0.1', '--port', '1234'], {
          ...cliOptions,
          timeout: 45000,
        });
      } catch {
        if ((await probe(id, request)).online) return;
        throw Error('Не удалось запустить LM Studio. Проверь lms и порт 1234.');
      }
    } else if (!child) {
      const proc = launch(exe, ['serve'], {
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, OLLAMA_HOST: '127.0.0.1:11434' },
      });
      child = proc;
      const clear = () => {
        if (child === proc) child = null;
      };
      proc.once('exit', clear);
      proc.once('error', clear);
    }
    const until = Date.now() + 18000;
    do {
      if (closed) break;
      const state = await probe(id, request);
      if (state.online) return;
      if (id === 'ollama' && !child) break;
      await wait(400);
    } while (Date.now() < until);
    throw Error(
      'Сервер не ответил. Проверь порт ' + (id === 'ollama' ? '11434' : '1234') + ' и обнови список.',
    );
  }
  function start(provider) {
    const id = server(provider);
    if (!pending.has(id))
      pending.set(
        id,
        startOnce(id).finally(() => pending.delete(id)),
      );
    return pending.get(id);
  }
  return {
    list,
    setAuto,
    start,
    ensure(provider) {
      const id = server(provider);
      return auto[id] ? start(id) : pending.get(id);
    },
    startup: () =>
      Promise.allSettled(
        Object.keys(auto)
          .filter((id) => auto[id])
          .map(start),
      ),
    close() {
      closed = true;
      child?.kill();
    },
  };
}

async function studioCatalog(request) {
  try {
    const url = new URL('/api/v1/models', PROVIDERS.lmstudio.baseUrl);
    const response = await request(url.href, { signal: AbortSignal.timeout(1000), redirect: 'error' });
    if (response.ok) {
      const { models } = await response.json();
      if (Array.isArray(models)) return models;
    }
  } catch {}
}

async function contextLimit(provider, model, request = fetch) {
  const id = server(provider);
  try {
    let length;
    if (id === 'ollama') {
      const url = new URL('/api/ps', PROVIDERS[id].baseUrl);
      const response = await request(url.href, { signal: AbortSignal.timeout(850), redirect: 'error' });
      if (!response.ok) return;
      const { models } = await response.json();
      length = models.find((m) =>
        [m.name, m.model].some((name) => name === model || name === model + ':latest'),
      )?.context_length;
    } else {
      for (const m of (await studioCatalog(request)) || []) {
        const instances = m.loaded_instances || [];
        const match =
          instances.find((i) => i.id === model) ||
          (m.key === model && instances.length === 1 && instances[0]);
        if (match) {
          length = match.config?.context_length;
          break;
        }
      }
    }
    if (Number.isSafeInteger(length) && length > 0) return length;
  } catch {}
}
module.exports = { createLocalAI, contextLimit };
