import React, { useEffect, useRef, useState } from 'react';
import './local-ai.css';

export function useLocalServer(provider) {
  const [result, setResult] = useState(null);
  const generation = useRef(0);
  const current = result?.provider === provider ? result : null;
  async function run(action = 'list', value) {
    if (!provider) return;
    const id = ++generation.current;
    const ai = window.chinazes.ai;
    setResult({ ...current, provider, busy: action, notice: '' });
    try {
      if (action === 'auto') {
        const auto = await ai.localServer(provider, action, value);
        if (generation.current === id) setResult({ ...current, auto, notice: '' });
        return;
      }
      if (action === 'start') await ai.localServer(provider, action);
      const res = await ai.listLocalModels(provider);
      if (generation.current === id) setResult({ provider, ...res, state: res.ok ? 'ok' : 'err' });
    } catch (e) {
      if (generation.current === id)
        setResult({ ...current, provider, notice: e.message.replace(/^.*?Error: /, '') });
    }
  }
  useEffect(() => {
    setResult(null);
    if (provider) run();
    return () => {
      generation.current++;
    };
  }, [provider]);
  return { local: current, run };
}

export default function LocalServer({ control }) {
  const { local, run } = control;
  const busy = !local || !!local.busy;
  const name = local?.provider === 'ollama' ? 'Ollama' : 'LM Studio';
  return (
    <section className="local-service">
      <div className="local-service__row">
        <span
          className={
            'ai-local-status__dot ai-local-status__dot--' + (busy ? 'busy' : local?.online ? 'ok' : 'idle')
          }
        />
        <strong role="status">
          {busy
            ? local?.busy === 'start'
              ? 'Запускаю сервер…'
              : local?.busy === 'auto'
                ? 'Сохраняю…'
                : 'Проверяю сервер…'
            : local.online
              ? 'Сервер запущен'
              : 'Нет подключения'}
        </strong>
        {!local?.online && local?.installed && (
          <button
            type="button"
            className="ai-chip ai-chip--accent"
            disabled={busy}
            onClick={() => run('start')}
          >
            Запустить сервер
          </button>
        )}
        <button type="button" className="ai-chip" disabled={busy} onClick={() => run()}>
          Обновить
        </button>
      </div>
      {local?.models && (
        <span className="local-service__hint">
          {local.models.length
            ? 'Доступно моделей · ' + local.models.length
            : local.ok
              ? 'Модели не найдены. Скачай модель в ' + name + '.'
              : ''}
        </span>
      )}
      <label className="local-service__auto">
        <input
          type="checkbox"
          disabled={busy || typeof local?.auto !== 'boolean' || (!local.installed && !local.auto)}
          checked={!!local?.auto}
          onChange={(e) => run('auto', e.target.checked)}
        />
        Запускать {name} вместе с Chinazes
      </label>
      {(local?.notice || local?.error) && (
        <span className="local-service__error" role="alert">
          {local.notice || local.error}
        </span>
      )}
      {local?.online && !local.installed && (
        <span className="local-service__hint">
          Для автозапуска нужна команда {name === 'Ollama' ? 'ollama' : 'lms'}.
        </span>
      )}
    </section>
  );
}
