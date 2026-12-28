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

const causes = {window:'Сбой главного окна',guest:'Сбой вкладки',gpu:'Сбой графического процесса',
  unclean:'Незавершённый сеанс',unresponsive:'Окно не отвечало',update:'Ошибка обновления'};
const reasons = {oom:'Недостаточно памяти',killed:'Процесс остановлен',network:'Сеть',integrity:'Ошибка проверки файла',
  space:'Мало места', 'launch-failed':'Ошибка запуска', 'integrity-failure':'Ошибка целостности'};

function Recovery({api, disabled}) {
  const [status,show]=useState(null);
  const [target,setTarget]=useState(null);
  const [progress,track]=useState(null);
  const [pending,lock]=useState(false);
  const [message,tell]=useState('');
  async function refresh(action) {
    try {show(await window.chinazes.diagnostics(action));} catch {}
  }
  useEffect(()=>{
    refresh();
    api?.rollbackTarget?.().then(setTarget).catch(()=>{});
    return api?.onRollback?.(track);
  },[api]);
  async function rollback(){
    tell('');
    lock(true);
    try {
      const result=await api.rollback();
      if(!result || result.error)tell(result?.error || 'Откат сейчас недоступен.');
    } catch {tell('Не удалось начать восстановление.');}
    finally {lock(false);track(null);}
  }
  async function copy(){
    try {
      await navigator.clipboard.writeText(JSON.stringify(status,null,2));
      tell('Отчёт скопирован.');
    } catch {tell('Буфер обмена недоступен.');}
  }
  return <section className="cc-surface recovery-tools">
    <div className="cc-line"><h3>Восстановление</h3>
      {target && <button disabled={pending || disabled || progress!=null} onClick={rollback}>
        Вернуться к {target.version} · {Math.ceil(target.bytes/1048576)} МБ
      </button>}</div>
    <small>{target ? 'Откат запускает проверенный установщик предыдущей версии. Сначала сохрани копию данных в разделе «Копия».' :
      'Откат доступен в установленной версии для Windows при наличии предыдущей проверенной сборки.'}</small>
    {progress!=null && <progress max={100} value={progress} aria-label="Загрузка предыдущей версии"/>}
    {message && <small role="status">{message}</small>}
    {status && <details>
      <summary>Диагностика · {status.events.length} событий</summary>
      <small>Локальный журнал хранит последние 24 события без адресов сайтов и текста чатов.</small>
      <small>{status.platform} · {status.arch} · Electron {status.electron}</small>
      {status.events.map((e,i)=><div className="recovery-entry" key={i}>
        <time>{new Date(e.time).toLocaleString('ru-RU')}</time>
        <span>{causes[e.kind]}{reasons[e.reason]?' · '+reasons[e.reason]:''}</span><b>{e.version}</b>
      </div>)}
      <div className="cc-chips">
        <button onClick={copy}>Скопировать отчёт</button>
        <button onClick={()=>refresh()}>Обновить</button>
        <button disabled={!status.events.length} onClick={()=>refresh('clear')}>Очистить</button>
      </div>
    </details>}
  </section>;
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
  const checking = ['checking','backup'].includes(info.event);
  const message = {
    backup: 'Обновление загружено. Сохраняем копию данных на этом ПК…',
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
      {ready && <small>{info.saved ? 'Автокопия сохранена в разделе «Копия».' : 'Установка без резервной копии.'}</small>}
      {downloading && <progress max="100" value={info.percent} aria-label="Загрузка обновления" />}
      <div className="cc-chips">
        <button className="cc-primary" disabled={busy || checking || downloading || !api}
          onClick={() => act(ready ? 'install' : 'check')}>
          {ready ? 'Перезапустить' : downloading ? 'Загрузка…' : checking ? 'Проверяем…' : info.event === 'error' ? 'Повторить' : 'Проверить обновления'}
        </button>
        {ready && !info.deferred && <button disabled={busy} onClick={() => act('defer')}>Позже</button>}
        {info.reason==='backup' && <button disabled={busy} onClick={()=>act('skipCopy')}>Продолжить без копии</button>}
      </div>
    </div>
    <Recovery api={api} disabled={busy || checking || downloading}/>
    <div className="cc-line">
      <h3>История версий</h3>
      {info.checkedAt && <small>Проверено {new Date(info.checkedAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</small>}
    </div>
    <div>{notes.map(note => <Release key={note.id} {...note} />)}</div>
  </div>;
}
