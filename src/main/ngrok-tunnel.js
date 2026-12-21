const { fork } = require('node:child_process');
const path = require('node:path');
const { checkAddress, checkLocal } = require('./quick-check');

function worker() {
  const { SystemRoot, USERPROFILE, TEMP, TMP, LOCALAPPDATA, APPDATA } = process.env;
  return fork(path.join(__dirname, 'ngrok-worker.js'), [], {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    execArgv: [],
    env: { SystemRoot, USERPROFILE, TEMP, TMP, LOCALAPPDATA, APPDATA, ELECTRON_RUN_AS_NODE: '1' },
  });
}

function startNgrok(session, authtoken, fail, launch = worker) {
  const child = launch();
  const started = Date.now();
  let disconnected = started;
  let next = 0,
    checking = false,
    epoch = 0;
  function error(message) {
    if (!child.killed) fail(message);
  }
  child.on('error', () => error('Не удалось запустить клиент ngrok.'));
  child.once('exit', () => error('Клиент ngrok остановился. Запусти сервер снова.'));
  child.on('message', (msg) => {
    if (child.killed) return;
    if (msg.type === 'error') {
      if (msg.code === 'ERR_NGROK_9040') {
        return error(
          'ngrok отклонил подключение с текущего IP-адреса (ERR_NGROK_9040). Замена токена не поможет. Если считаешь блокировку ошибочной, напиши на support@ngrok.com и укажи код ошибки.',
        );
      }
      const code = /^ERR_NGROK_\d+$/.test(msg.code) ? ' (' + msg.code + ')' : '';
      return error(
        'ngrok не подключился' + code + '. Проверь Authtoken, доступ к сети и активные сеансы ngrok.',
      );
    }
    if (msg.type === 'url') {
      try {
        session.auth.setOrigin(msg.url);
      } catch {
        return error('ngrok не выдал поддерживаемый HTTPS-адрес. Проверь домен в панели ngrok.');
      }
      session.ready = true;
    }
    if (msg.type === 'status' && msg.status === 'closed' && session.ready) {
      disconnected = Date.now();
      session.ready = false;
      session.check = undefined;
      epoch++;
    }
    if (msg.type === 'status' && msg.status === 'connected' && session.auth.origin) {
      session.ready = true;
      next = 0;
    }
  });
  child.send({ addr: new URL(session.endpoint.url).origin, authtoken }, (err) => {
    if (err) error('Клиент ngrok недоступен.');
  });
  async function probe() {
    const current = epoch;
    checking = true;
    try {
      const url = session.auth.origin;
      session.localOk = await checkLocal(url, session.endpoint.url);
      if (child.killed || current !== epoch) return;
      const state = session.localOk ? await checkAddress(url) : 'local';
      if (current === epoch) session.check = state;
    } finally {
      checking = false;
      next = Date.now() + (session.check === 'ok' ? 60000 : 15000);
    }
  }
  function tick() {
    if (child.killed) return;
    if (!session.ready && Date.now() - disconnected > 60000)
      return error('ngrok не ответил за минуту. Проверь соединение.');
    if (session.auth.expired || Date.now() - started > 8 * 3600000)
      return error('Срок подключения истёк. Запусти ngrok снова.');
    if (session.ready && !checking && !session.auth.live() && Date.now() > next) void probe();
    session.timer = setTimeout(tick, 1500);
  }
  tick();
  return child;
}
module.exports = { startNgrok, worker };
