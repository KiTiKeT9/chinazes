const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wait = require('node:timers/promises').setTimeout;
module.exports = async function ({
  c,
  run,
  q,
  click,
  input,
  send,
  check,
  visible,
  shot,
  requests,
  createWindow,
  show,
  temp,
}) {
  const size = (n) => check('document.querySelectorAll(".ch-item").length===' + n);
  const bar = async () => check(q('.ch-history') + ' && !' + q('.ch-history') + '.disabled');
  const fit = async (selector) => check(q(selector) + '.scrollWidth<=' + q(selector) + '.clientWidth+1');
  await click('.ch-history');
  await size(1);
  await click('.ch-pick');
  await send('Идеи для весеннего путешествия');
  await input('.ai-chat-textarea', 'Мой черновик');
  await click('.ch-plus');
  await bar();
  assert.equal(await run(q('.ai-chat-textarea') + '.value'), '');
  await send('Подбери музыку для работы');
  await bar();
  assert.doesNotMatch(JSON.stringify(requests[1]), /путешествия|Старый чат/);
  await click('.ch-history');
  await size(2);
  await fit('.ch-library');
  await click('.ch-more');
  await click('.ch-rename');
  await input('.ch-actions input', 'Плейлист для работы');
  await click('.ch-confirm');
  await visible('Плейлист для работы');
  await click('.ch-more');
  await click('.ch-pin');
  await visible('Закреплённые');
  await input('.ch-filter input', 'пУтЕшЕсТвИя');
  await size(1);
  await click('.ch-pick');
  await visible('Старый чат Чез');
  assert.equal(await run(q('.ai-chat-textarea') + '.value'), 'Мой черновик');
  await send('Нужен маршрут на три дня');
  assert.match(JSON.stringify(requests[2]), /путешествия/);
  assert.doesNotMatch(JSON.stringify(requests[2]), /музыку/);
  await click('.ch-history');
  await click('.ch-new');
  await bar();
  await send('Объясни, как работает автосохранение');
  await bar();
  await fit('.ch-bar');
  await shot('chat');
  await click('.ch-history');
  await size(3);
  assert.equal(await run(q('.ch-pick b') + '.textContent'), 'Плейлист для работы');
  await shot('history');
  await click('.ch-more');
  const output = path.join(temp, 'history.txt');
  c.session.once('will-download', (_event, item) => item.setSavePath(output));
  await click('.ch-export');
  for (let i = 0; i < 40 && !fs.existsSync(output); i++) await wait(100);
  assert.match(fs.readFileSync(output, 'utf8'), /Подбери музыку/);
  await click('.ch-pick');
  await visible('Подбери музыку');
  c.reload();
  await visible('Подбери музыку');
  const other = createWindow();
  await show(other);
  await check('document.body.innerText.includes("Подбери музыку")', other);
  await click('.ch-history');
  await click('.ch-more');
  await click('.ch-danger');
  await click('Отмена');
  await size(3);
  await click('.ch-more');
  await click('.ch-danger');
  await click('.ch-confirm');
  await visible('Объясни, как работает автосохранение');
  await check('document.body.innerText.includes("Объясни, как работает автосохранение")', other);
  await click('.ch-history');
  await size(2);
  await click('.ch-pick');
  await click('Память · 0');
  await input('.as-form select', 'books');
  await bar();
  await click('.ch-history');
  await size(0);
  console.log(
    'PASS legacy migration, new chats, independent drafts/context, search, pin, rename, TXT, restart, cross-window deletion, project isolation',
  );
};
