import React, { useEffect, useState, useRef } from 'react';

export default function ZapretPanel({ visible, onOpenSettings }) {
  const [status, setStatus] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [test, setTest] = useState(null);
  const seq = useRef(0);
  const api = window.chinazes.zapret;
  async function perform(action) {
    const ticket = ++seq.current;
    setBusy(true);
    setError('');
    try {
      if (action === 'test') setTest(await api.testConnection());
      else {
        if (action === 'gui') await api.openGui();
        if (action === 'folder') await api.openFolder();
        const result = await api.status();
        if (ticket === seq.current) {
          setStatus(result);
          setTest(null);
        }
      }
    } catch (e) {
      if (ticket === seq.current) setError(e.message || 'Не удалось проверить состояние.');
    } finally {
      if (ticket === seq.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (visible) {
      setStatus(null);
      perform('check');
    }
    return () => {
      seq.current++;
    };
  }, [visible]);
  if (!visible) return null;
  const installed = !!status?.installed;
  return (
    <section className="zapret-panel">
      <header className="zapret-panel__header">
        <div>
          <h1 className="zapret-panel__title">Zapret 2</h1>
          <p className="zapret-panel__subtitle">Внешняя программа для Windows</p>
        </div>
        <button className="zapret-panel__btn" disabled={busy} onClick={() => perform('check')}>
          {busy ? 'Проверяю…' : 'Обновить'}
        </button>
      </header>
      {status && (
        <>
          <div className="zapret-panel__cards">
            <Card
              label="Установка"
              value={
                installed
                  ? status.version && status.version !== 'unknown'
                    ? status.version
                    : 'Обнаружена'
                  : 'Не обнаружена'
              }
              desc="По данным Windows"
            />
            <Card
              label="Рабочий процесс"
              value={status.workerRunning ? 'Запущен' : 'Не обнаружен'}
              desc="winws.exe или winws2.exe"
            />
            <Card
              label="Окно управления"
              value={status.guiRunning ? 'Запущено' : 'Не обнаружено'}
              desc="Zapret.exe"
            />
          </div>
          <p className="zapret-panel__muted">
            Chinazes проверяет процессы при открытии вкладки и по кнопке «Обновить». Наличие процесса не
            гарантирует доступ к сайтам.
          </p>
          {!installed && (
            <p>
              Установка не найдена в реестре. Если программа работает отдельно, управляй ей через её окно.
              Ненужную вкладку можно скрыть в списке приложений.
            </p>
          )}
          <h3 className="zapret-panel__section">Действия</h3>
          <div className="zapret-panel__actions">
            {installed && (
              <>
                <button className="zapret-panel__btn" disabled={busy} onClick={() => perform('gui')}>
                  Открыть Zapret
                </button>
                <button className="zapret-panel__btn" disabled={busy} onClick={() => perform('folder')}>
                  Открыть папку
                </button>
              </>
            )}
            <button className="zapret-panel__btn" disabled={busy} onClick={() => perform('test')}>
              Тест соединения
            </button>
            <button className="zapret-panel__btn" onClick={onOpenSettings}>
              Настройки Chinazes
            </button>
          </div>
        </>
      )}
      {test && (
        <div className="zapret-panel__test-grid">
          {test.map((r) => (
            <div key={r.name} className={'zapret-panel__test-row ' + (r.ok ? 'ok' : 'fail')}>
              <span>{r.name}</span>
              <span className="zapret-panel__test-host">{r.host}</span>
              <span className="zapret-panel__test-result">{r.ok ? r.ms + ' мс' : r.error}</span>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="zapret-panel__err">
          {error}
        </p>
      )}
    </section>
  );
}
function Card({ label, value, desc }) {
  return (
    <div className="zcard">
      <div className="zcard__head">{label}</div>
      <div className="zcard__value">{value}</div>
      <div className="zcard__desc">{desc}</div>
    </div>
  );
}
