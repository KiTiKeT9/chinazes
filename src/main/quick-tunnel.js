const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { checkAddress, checkLocal } = require('./quick-check');
const hash = '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264';

function startQuick(dir, session, spawn, fail, probe) {
  const binary = path.join(dir, 'cloudflared.exe');
  if (!fs.existsSync(binary) || createHash('sha256').update(fs.readFileSync(binary)).digest('hex') !== hash)
    throw Error('В сборке нет проверенного клиента Cloudflare. Выполни npm run setup:quick.');
  const home = process.env.USERPROFILE;
  if (['config.yaml', 'config.yml'].some((name) => fs.existsSync(path.join(home, '.cloudflared', name))))
    throw Error('В сборке Quick Tunnel не запускается с пользовательской конфигурацией cloudflared.');
  const child = spawn(
    binary,
    [
      'tunnel',
      '--protocol',
      'http2',
      '--no-autoupdate',
      '--metrics',
      '127.0.0.1:0',
      '--url',
      new URL(session.endpoint.url).origin,
    ],
    {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        USERPROFILE: home,
      },
    },
  );
  let connected = false;
  const started = Date.now();
  let disconnectedAt = started;
  let nextProbe = started;
  let checking = false;
  let generation = 0;
  async function checkPublic() {
    const current = generation;
    const url = session.auth.origin;
    checking = true;
    try {
      session.localOk = await checkLocal(url, session.endpoint.url);
      if (current !== generation || child.killed) return;
      const result = session.localOk ? await checkAddress(url) : 'local';
      if (current === generation) session.check = result;
    } finally {
      checking = false;
      nextProbe = current !== generation ? 0 : Date.now() + (session.check === 'ok' ? 60000 : 15000);
    }
  }
  function line(text) {
    const address = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
    if (address && !session.auth.origin) session.auth.setOrigin(address);
    if (/Registered tunnel connection/i.test(text)) {
      connected = true;
      nextProbe = 0;
    }
    if (connected && /Unregistered tunnel connection|Retrying connection/i.test(text)) {
      connected = false;
      disconnectedAt = Date.now();
      generation++;
      session.check = undefined;
    }
    session.ready = connected && !!session.auth.origin;
  }
  for (const stream of [child.stderr, child.stdout])
    readline.createInterface({ input: stream }).on('line', line);
  child.once('error', () => fail('Не удалось запустить Cloudflare.'));
  child.once('exit', () => fail('Cloudflare отключился. Проверь подключение и запусти сервер снова.'));
  function check() {
    if (probe && !checking && session.ready && !session.auth.live() && Date.now() > nextProbe) {
      void checkPublic();
    }
    if (!session.ready && Date.now() - disconnectedAt > 120000)
      return fail('Нет подключения к Cloudflare. Проверь сеть и повтори запуск.');
    if (session.auth.expired || Date.now() - started > 8 * 3600000)
      return fail('Срок подключения истёк. Запусти сервер и обнови адрес плагина.');
    session.timer = setTimeout(check, 2000);
  }
  check();
  return child;
}
module.exports = { startQuick };
