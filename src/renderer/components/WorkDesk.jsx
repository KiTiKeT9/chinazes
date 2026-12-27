import React, { useState, useRef, useEffect } from 'react';
import { extractCode, lineChanges, webAddress } from './workPolicy.mjs';
import './workdesk.css';

export function BrowserPane({ command, visible, game = false }) {
  const ref = useRef();
  const [address, edit] = useState('');
  const [status, report] = useState('Введи адрес или запрос');
  const [current, remember] = useState('');
  const [find, query] = useState('');
  const [manual, take] = useState(false);
  const [history, log] = useState([]);
  function navigate(raw, search, agent) {
    try {
      const url = webAddress(raw, search);
      log((prev) => [...prev.slice(-5), (agent ? 'Чез' : 'Вы') + ' · ' + url]);
      edit(url);
      ref.current.loadURL(url).catch(() => {});
    } catch (e) {
      report(e.message);
    }
  }
  useEffect(() => {
    const view = ref.current;
    const events = {
      'did-start-loading': () => report('Загрузка…'),
      'did-navigate': (e) => {
        edit(e.url);
        remember(e.url);
        report('Страница открыта');
      },
      'did-navigate-in-page': (e) => {
        if (e.isMainFrame) {
          edit(e.url);
          remember(e.url);
        }
      },
      'did-stop-loading': () => report((old) => (old === 'Загрузка…' ? 'Готово' : old)),
      'did-fail-load': (e) => {
        if (e.isMainFrame && e.errorCode !== -3)
          report('Не удалось загрузить страницу · ' + e.errorDescription);
      },
      'found-in-page': (e) => report('Совпадений · ' + e.result.matches),
    };
    Object.entries(events).forEach(([key, fn]) => view.addEventListener(key, fn));
    return () => Object.entries(events).forEach(([key, fn]) => view.removeEventListener(key, fn));
  }, []);
  useEffect(() => {
    if (!command?.address) return;
    if (manual) {
      report('Ручное управление. Чтобы Чез могла открывать страницы, разреши управление.');
      return;
    }
    const view = ref.current;
    const go = () => navigate(command.address, command.search, true);
    try {
      if (view.getWebContentsId()) {
        go();
        return;
      }
    } catch {}
    view.addEventListener('dom-ready', go, { once: true });
    return () => view.removeEventListener('dom-ready', go);
  }, [command]);
  return (
    <section className="wd-pane" hidden={!visible}>
      <form
        className="wd-bar"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(address);
        }}
      >
        <button type="button" title="Назад" onClick={() => ref.current.goBack()}>
          ←
        </button>
        <button type="button" title="Вперёд" onClick={() => ref.current.goForward()}>
          →
        </button>
        <input
          aria-label="Адрес браузера"
          value={address}
          placeholder="Адрес или запрос"
          onChange={(e) => edit(e.target.value)}
        />
        <button>Перейти</button>
      </form>
      <div className="wd-bar">
        <button
          onClick={() => {
            ref.current.stop();
            take(true);
            report('Остановлено');
          }}
        >
          Стоп
        </button>
        {!game && <button
          aria-pressed={manual}
          onClick={() => {
            if (!manual) ref.current.stop();
            take(!manual);
            report(manual ? 'Команды разрешены' : 'Вы управляете браузером');
          }}
        >
          {manual ? 'Разрешить Чез' : 'Взять управление'}
        </button>}
        <input
          aria-label="Поиск на странице"
          placeholder="Найти на странице"
          value={find}
          onChange={(e) => {
            query(e.target.value);
            if (!e.target.value) ref.current.stopFindInPage('clearSelection');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && find) ref.current.findInPage(find);
          }}
        />
      </div>
      <details className="wd-log">
        <summary>
          {status} · Действия ({history.length})
        </summary>
        {history.map((item, i) => (
          <div key={i}>{item}</div>
        ))}
        <div>{current}</div>
      </details>
      <webview
        ref={ref}
        src="about:blank"
        partition={game ? 'game-browser' : 'assistant-browser'}
        webpreferences="sandbox=yes,contextIsolation=yes,nodeIntegration=no"
      />
    </section>
  );
}

export function CodePane({ stream, visible, busy, stop, working }) {
  const [draft, change] = useState('');
  const [name, rename] = useState('example.js');
  const [original, remember] = useState('');
  const [diff, compare] = useState(false);
  const [message, say] = useState('');
  const [confirm, ask] = useState(false);
  const latest = useRef(0);
  const gutter = useRef(null);
  const [last, setLast] = useState(null);
  const output = useRef(null);
  const api = window.chinazes.ai;
  useEffect(() => {
    if (!stream) return;
    const block = extractCode(stream.text);
    if (stream.id !== latest.current) {
      latest.current = stream.id;
      setLast({ text: draft, name });
      remember(draft);
      compare(false);
      ask(false);
      say('');
    }
    if (!stream.name) rename(block.name);
    else rename(stream.name);
    change(block.text);
    if (stream.stopped) say('Генерация остановлена. Сохранён частичный результат.');
  }, [stream]);
  useEffect(() => {
    if (working && output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [draft, busy]);
  const changes = diff ? lineChanges(original, draft) : [];
  async function perform(fn) {
    try {
      say(await fn());
    } catch (e) {
      say(e.message);
    }
  }
  return (
    <section className="wd-pane" hidden={!visible}>
      <div className="wd-bar">
        <input
          aria-label="Имя файла"
          value={name}
          disabled={busy}
          onChange={(e) => {
            rename(e.target.value);
            ask(false);
            say('');
          }}
        />
        <label className="ai-chip">
          Открыть файл
          <input
            hidden
            type="file"
            disabled={busy}
            accept=".js,.jsx,.ts,.tsx,.json,.css,.html,.txt,.py,.cjs,.md"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (file.size > 400000) return say('Файл больше 400 КБ.');
              const text = await file.text();
              rename(file.name);
              change(text);
              remember(text);
              say('Открыто локально. Для правки нажми «В чат».');
              compare(false);
              ask(false);
            }}
          />
        </label>
        <button onClick={() => compare(!diff)} aria-pressed={diff}>
          {diff ? 'Код' : 'Изменения'}
        </button>
      </div>
      <div className="wd-bar">
        <button disabled={!draft || busy} onClick={() => perform(() => api.checkCode(name, draft))}>
          Проверить
        </button>
        <button
          disabled={!draft}
          onClick={() =>
            perform(async () => {
              await navigator.clipboard.writeText(draft);
              return 'Скопировано.';
            })
          }
        >
          Копировать
        </button>
        <button
          disabled={!draft || busy}
          onClick={() =>
            perform(async () => {
              if (draft.length > 32000) return 'Для чата выбери файл до 32 000 символов.';
              window.dispatchEvent(new CustomEvent('chinazes:stage-code', { detail: { name, text: draft } }));
              return 'Добавлено в черновик. Проверь содержимое перед отправкой.';
            })
          }
        >
          В чат
        </button>
        {working ? (
          <button onClick={stop}>Остановить</button>
        ) : (
          <button disabled={!draft || !name.trim()} onClick={() => ask(true)}>
            Сохранить…
          </button>
        )}
      </div>
      {last?.text && !working && (
        <div className="wd-bar">
          <button
            onClick={() => {
              change(last.text);
              rename(last.name);
              setLast(null);
              ask(false);
              say('Восстановлена предыдущая версия.');
            }}
          >
            Вернуть предыдущий код
          </button>
        </div>
      )}
      {confirm && (
        <div className="wd-bar">
          Сохранить текущий код в файл?
          <button
            onClick={() =>
              perform(async () => {
                ask(false);
                const saved = await api.saveCode(name, draft);
                if (!saved) return 'Отменено.';
                remember(draft);
                rename(saved);
                return 'Сохранено · ' + saved;
              })
            }
          >
            Выбрать путь
          </button>
          <button onClick={() => ask(false)}>Отмена</button>
        </div>
      )}
      {message && (
        <div role="status" className="wd-log">
          {message}
        </div>
      )}
      {diff ? (
        <pre className="wd-diff">
          {changes.length
            ? changes.map((line, i) => (
                <div key={i} data-op={line[0]}>
                  {line}
                </div>
              ))
            : 'Изменений нет'}
        </pre>
      ) : (
        <div className="wd-editor">
          <pre aria-hidden="true" ref={gutter}>
            {Array.from({ length: draft.split('\n').length }, (_, i) => i + 1).join('\n')}
          </pre>
          <textarea
            onScroll={(e) => {
              gutter.current.scrollTop = e.currentTarget.scrollTop;
            }}
            className="wd-code"
            aria-label="Редактор кода"
            ref={output}
            readOnly={busy}
            spellCheck={false}
            value={draft}
            onChange={(e) => {
              change(e.target.value);
              say('');
              ask(false);
            }}
            placeholder="Попроси написать код или открой текстовый файл. Содержимое остаётся на компьютере до отправки."
          />
        </div>
      )}
      <div className="wd-log">
        {working ? 'Идёт генерация' : 'Редактор'} · {draft.split('\n').length} строк · {draft.length} символов
      </div>
    </section>
  );
}
export function Desk({ mode, setMode, command, stream, busy, stop, working }) {
  const [browser, load] = useState(mode === 'browser');
  useEffect(() => {
    if (mode === 'browser') load(true);
  }, [mode]);
  return (
    <div className="wd-desk" hidden={!mode}>
      <div className="wd-bar wd-tabs">
        <strong>{mode === 'browser' ? 'Браузер' : 'Редактор кода'}</strong>
        <span>{mode === 'browser' ? 'Изолированная вкладка' : 'На компьютере'}</span>
        <button title="Скрыть вторую панель" onClick={() => setMode('')}>
          ×
        </button>
      </div>
      {browser && <BrowserPane command={command} visible={mode === 'browser'} />}
      <CodePane visible={mode === 'code'} {...{ stream, busy, stop, working }} />
    </div>
  );
}
