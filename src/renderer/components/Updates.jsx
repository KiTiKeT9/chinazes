import React, { useEffect, useState } from 'react';
import { version } from '../../../package.json';
import { errors } from './UpdateToast.jsx';
import './updates.css';

const notes = Object.entries(import.meta.glob('../../../docs/releases/v*.md', {
  query: '?raw', import: 'default', eager: true,
})).map(([path, body]) => ({
  id: path.split('/').pop().slice(1, -3),
  rows: body.trim().split(/\r?\n/).filter(Boolean),
})).sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));

function Release({ id, rows }) {
  const clean = text => text.replace(/^#+\s+/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|`/g, '');
  return (
    <details className="release" open={id === version}>
      <summary><b>{id}</b><span>{clean(rows[0] || '')}</span></summary>
      <div>{rows.slice(1).map((line, i) => line.startsWith('#')
        ? <h3 key={i}>{clean(line)}</h3>
        : <p key={i}>{clean(line).replace(/^- /, '• ')}</p>)}</div>
    </details>
  );
}

export default function Updates() {
  const api = window.chinazes?.updater;
  const [info, setInfo] = useState({event:'none'});
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState('');
  useEffect(() => {
    if (!api) return;
    let initial = true;
    const off = api.on((_, state) => {
      initial = false;
      warn('');
      setInfo(state);
    });
    api.state().then(state => {
      if (initial && state?.event) setInfo(state);
    }).catch(() => { if (initial) warn('Не удалось получить состояние обновления.'); });
    return () => { initial = false; off(); };
  }, [api]);

  const ready = info.event === 'downloaded';
  const downloading = ['available', 'progress'].includes(info.event);
  const checking = info.event === 'checking';
  const message = {
    checking: 'Проверяем обновления…',
    available: 'Начинаем загрузку ' + info.version,
    progress: 'Загружаем ' + info.version + ' · ' + Math.round(info.percent) + '%',
    downloaded: 'Версия ' + info.version + (info.deferred ? ' отложена до следующего запуска.' :
      info.onQuit ? ' установится при выходе.' : ' готова к установке.'),
    none: info.checkedAt ? 'Установлена последняя версия' : 'Можно проверить наличие обновлений',
    error: errors[info.reason] || errors.unknown,
  };
  async function act(action) {
    if (busy) return;
    setBusy(true);
    warn('');
    try {
      if (!await api[action]()) warn('Действие недоступно. Проверь состояние обновления.');
    } catch { warn('Не удалось выполнить действие. Повтори попытку.'); }
    finally { setBusy(false); }
  }
  return <div className="cc-form updates">
    <div className="updates-scene">
      <small>Установлено</small>
      <h2>Chinazes {version}</h2>
      <p role="status">{error || message[info.event]}</p>
      {downloading && <progress max="100" value={info.percent} aria-label="Загрузка обновления" />}
      <div className="cc-chips">
        <button className="cc-primary" disabled={busy || checking || downloading || !api}
          onClick={() => act(ready ? 'install' : 'check')}>
          {ready ? 'Перезапустить' : downloading ? 'Загрузка…' : checking ? 'Проверяем…' : info.event === 'error' ? 'Повторить' : 'Проверить обновления'}
        </button>
        {ready && !info.deferred && <button disabled={busy} onClick={() => act('defer')}>Позже</button>}
      </div>
    </div>
    <div className="cc-line">
      <h3>История версий</h3>
      {info.checkedAt && <small>Проверено {new Date(info.checkedAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</small>}
    </div>
    <div>{notes.map(note => <Release key={note.id} {...note} />)}</div>
  </div>;
}
