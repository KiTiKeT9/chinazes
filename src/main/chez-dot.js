const { createAuth } = require('./quick-auth');
const { startQuick } = require('./quick-tunnel');
const { startNgrok } = require('./ngrok-tunnel');
const { spawn } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DotEvents } = require('./dot-events');
const { listen } = require('./dot-server');
const { pollHealth, regionBlocked } = require('./dot-health');

const binaryHash = 'a247a5b2fb67c18ea9633932ef61d001c451e73a49af51aaf164a0b77d24bc72';
const unavailable = 'Подключи ChatGPT Dot в настройках Чез.';
function launch(binary, id, key, endpoint, health, spawnClient) {
  if (
    !fs.existsSync(binary) ||
    createHash('sha256').update(fs.readFileSync(binary)).digest('hex') !== binaryHash
  )
    throw new Error(
      'В сборке нет проверенного клиента туннеля. Для запуска из исходников выполни npm run setup:dot.',
    );
  // The stored key stays out of argv and is never returned to the renderer. Only the private tunnel client
  // knows the random local bridge header. No public socket is opened.
  return spawnClient(
    binary,
    [
      'run',
      '--control-plane.tunnel-id',
      id,
      '--mcp.server-url',
      endpoint.url,
      '--mcp.oauth-discovery',
      'disabled',
      '--mcp.extra-headers',
      'X-Chez-Bridge: env:CHEZ_MCP_TOKEN',
      '--health.listen-addr',
      '127.0.0.1:0',
      '--health.url-file',
      health,
      '--log.format',
      'json',
      '--log.level',
      'warn',
    ],
    {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        CONTROL_PLANE_API_KEY: key,
        CHEZ_MCP_TOKEN: endpoint.token,
      },
    },
  );
}

function createDot({ app, safeStorage }, { spawnClient = spawn, submit } = {}) {
  const dir = app.getPath('userData');
  const manual = path.join(dir, 'chez-quick-mode');
  const file = path.join(dir, 'chez-dot.bin');
  const binary = path.join(
    app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../../resources'),
    'dot',
    'tunnel-client-runtime.exe',
  );
  let session = null,
    credentials = null,
    issue = '',
    changing = false;
  function save(data) {
    if (!safeStorage.isEncryptionAvailable() || process.platform !== 'win32')
      throw new Error('Недоступно защищённое хранилище Windows.');
    fs.mkdirSync(dir, { recursive: true });
    const sealed = safeStorage.encryptString(JSON.stringify(data));
    fs.writeFileSync(file + '.tmp', sealed, { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    credentials = data;
  }
  function status() {
    const ready = !!session?.ready && (!session.auth || session.auth.live());
    const subscribed = !!session?.events.active;
    return {
      tunnelId: credentials?.id || '',
      running: !!session,
      quick: !!session?.auth,
      ngrok: !!session?.ngrok,
      manual: fs.existsSync(manual),
      publicUrl: session?.auth?.origin ? session.auth.origin + '/mcp' : '',
      connected: !!session?.ready,
      publicCheck: session?.check,
      localOk: session?.localOk,
      canPair: !!session?.auth?.pin,
      ready,
      subscribed,
      available: ready && subscribed,
      error: issue || session?.error || '',
      seen: !!session?.seen,
    };
  }
  function stop() {
    const previous = session;
    session = null;
    if (!previous) return;
    clearTimeout(previous.timer);
    if (previous.endpoint) previous.endpoint.close();
    else previous.events.close();
    previous.child?.kill();
    try {
      fs.rmSync(previous.health, { force: true });
    } catch {}
  }
  async function checkHealth(current) {
    if (current !== session) return;
    let ok = false;
    try {
      const endpoint = fs.readFileSync(current.health, 'utf8').trim();
      if (/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(endpoint)) {
        const res = await fetch(endpoint + '/readyz', {
          redirect: 'error',
          signal: AbortSignal.timeout(1700),
        });
        await res.body?.cancel();
        if (res.ok) {
          const metrics = await fetch(endpoint + '/metrics', {
            redirect: 'error',
            signal: AbortSignal.timeout(1700),
          });
          if (metrics.ok) {
            const body = await metrics.text();
            current.poll = pollHealth(body, current.poll);
            ok = current.poll.ready;
            if (
              current.poll.rejected &&
              current.regionBlocked === undefined &&
              spawnClient === spawn &&
              current === session
            )
              current.regionBlocked = await regionBlocked();
            if (ok) current.regionBlocked = undefined;
          } else await metrics.body?.cancel();
        }
      }
    } catch {}
    if (current !== session) return;
    current.ready = ok;
    if (ok) current.waitSince = Date.now();
    issue =
      current.poll?.rejected && current.regionBlocked
        ? 'OpenAI API отклонил подключение из-за региона сети (403). Проверь список поддерживаемых стран. Замена ключа эту ошибку не устранит.'
        : current.poll?.rejected
          ? 'OpenAI отклонил запрос туннеля (401/403). Проверь Runtime API key, права на туннель и доступ к OpenAI. Значение Workspaces не подходит.'
          : !ok && Date.now() - current.waitSince > 18000
            ? 'Туннель не отвечает. Проверь Tunnel ID, ключ и доступ к OpenAI.'
            : '';
    current.timer = setTimeout(() => checkHealth(current), ok ? 5000 : 1800);
  }
  async function run(config, quick = false) {
    stop();
    issue = '';
    const current = {
      auth: quick ? createAuth(config.provider) : null,
      ngrok: config.provider === 'ngrok',
      health: path.join(dir, 'dot-health-' + randomUUID() + '.txt'),
      waitSince: Date.now(),
      events: new DotEvents({
        owner: config.id,
        subscription: config.subscription,
        submit,
        persist: (subscription) => {
          if (session !== current) throw new Error('Closed');
          if (!quick) save({ ...credentials, subscription });
        },
      }),
    };
    session = current;
    const endpoint = await listen(
      current.events,
      (method, code) => {
        if (method === 'events/list' || method === 'events/subscribe') current.seen = true;
        if (method === 'events/subscribe') current.error = '';
        if (method === 'subscribe-failed')
          current.error =
            code === -32015
              ? 'Не удалось проверить адрес ответа ChatGPT. Повтори подписку.'
              : 'Подписка отклонена. Проверь, что у туннеля только один подписчик.';
      },
      current.auth,
    );
    if (current !== session) {
      endpoint.close();
      return;
    }
    current.endpoint = endpoint;
    if (current.ngrok) {
      current.child = startNgrok(current, config.token, (message) => {
        if (session !== current) return;
        stop();
        issue = message;
      });
      return;
    }
    if (quick) {
      current.child = startQuick(
        path.dirname(binary),
        current,
        spawnClient,
        (message) => {
          if (session !== current) return;
          stop();
          issue = message;
        },
        spawnClient === spawn,
      );
      return;
    }
    current.child = launch(binary, config.id, config.key, endpoint, current.health, spawnClient);
    const exited = () => {
      if (session !== current) return;
      stop();
      issue = 'Клиент туннеля остановлен. Проверь ключ и подключись снова.';
    };
    current.child.once('error', exited);
    current.child.once('exit', exited);
    current.timer = setTimeout(() => checkHealth(current), 600);
  }
  async function configure(action, value) {
    if (changing) return { ...status(), error: 'Подожди завершения настройки Dot.' };
    changing = true;
    try {
      if (action === 'ngrok') {
        const token = typeof value === 'string' ? value.trim() : '';
        if (!/^[a-zA-Z0-9_.-]{16,512}$/.test(token) || token.startsWith('sk-'))
          return { ...status(), error: 'Нужен Authtoken ngrok. Скопируй только значение токена.' };
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(manual, 'manual');
        await run({ id: randomUUID(), provider: 'ngrok', token }, true);
      } else if (action === 'quick') {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(manual, 'manual');
        await run({ id: randomUUID() }, true);
      } else if (action === 'stop-quick') {
        if (session?.auth) stop();
        issue = '';
      } else if (action === 'forget') {
        stop();
        fs.rmSync(file, { force: true });
        fs.rmSync(file + '.tmp', { force: true });
        credentials = null;
        issue = '';
      } else {
        if (action === 'resume') {
          if (!fs.existsSync(file)) return status();
          credentials = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
          if (fs.existsSync(manual)) return status();
        }
        const id = value?.id?.trim?.() || credentials?.id;
        const key = value?.key?.trim?.() || (credentials?.id === id ? credentials?.key : '');
        if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key || '')) {
          const error =
            'Вместо ключа указан идентификатор пространства. Открой API keys и проверь права Tunnels Read и Use.';
          if (action === 'resume') issue = error;
          return { ...status(), error };
        }
        if (
          !/^tunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}$/.test(id || '') ||
          !/^[\x21-\x7e]{16,1024}$/.test(key || '')
        ) {
          return { ...status(), error: 'Проверь Tunnel ID и Runtime API key.' };
        }
        if (action === 'connect') {
          save({ id, key, subscription: credentials?.id === id ? credentials.subscription : null });
        }
        if (action === 'connect') fs.rmSync(manual, { force: true });
        await run(credentials);
      }
    } catch (e) {
      stop();
      issue =
        e.message?.startsWith('В сборке нет') || e.message?.startsWith('Недоступно защищённое')
          ? e.message
          : 'Не удалось настроить Dot. Проверь доступ к профилю Windows.';
    } finally {
      changing = false;
    }
    return status();
  }
  return {
    configure,
    pairing: () => session?.auth?.pin || '',
    status,
    stop,
    cancel: (sender) => session?.events.cancel(sender),
    ask: (sender, text) =>
      status().ready ? session.events.ask(sender, text) : { error: issue || unavailable },
  };
}

module.exports = { createDot };
