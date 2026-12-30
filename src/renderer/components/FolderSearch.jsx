import React, { useEffect, useRef, useState } from 'react';

export function documents(profile, action, data = {}) {
  return window.chinazes.chez.documents({profile:profile.id, project:profile.project, action, ...data});
}

export default function FolderSearch({profile, initialQuery, selected, choose}) {
  const [query, type] = useState(initialQuery || '');
  const [folders, setFolders] = useState([]);
  const [result, show] = useState(null);
  const [error, warn] = useState('');
  const [pending, wait] = useState('list');
  const serial = useRef(0);
  const channel = useRef(null);
  const current = useRef();
  current.current = {selected, choose};

  async function perform(action, data = {}, auto = false) {
    const n = ++serial.current;
    wait(action);
    warn('');
    show(null);
    try {
      const value = await documents(profile, action, data);
      if (n !== serial.current || value.cancelled) return;
      if (value.error) return warn(value.error);
      if (action === 'search') return show(value);
      const rows = value.folders;
      setFolders(rows);
      const selection = current.current.selected;
      if (selection && !rows.some(row => row.id === selection.folder)) current.current.choose(null);
      if (action === 'add' || action === 'remove') channel.current.postMessage(profile.id);
      if (auto && rows.length && initialQuery) perform('search',{query:initialQuery});
    } catch {
      if (n === serial.current) warn('Поиск в папках недоступен. Открой вкладку заново.');
    } finally {
      if (n === serial.current) wait('');
    }
  }
  useEffect(() => {
    const changes = channel.current = new BroadcastChannel('chinazes:document-folders');
    changes.onmessage = e => { if (e.data === profile.id) perform('list'); };
    perform('list', {}, true);
    return () => {
      serial.current++;
      changes.close();
      documents(profile,'stop').catch(()=>{});
    };
  }, [profile.id, profile.project]);

  const search = () => {
    if (selected) choose(null);
    perform('search', {query:query.trim()});
  };
  const canSearch = !pending && !!folders.length && query.trim().length >= 2;
  return <section className="doc-search" aria-label="Поиск по документам">
    <div className="doc-row">
      <strong>Папки {profile.project ? 'проекта' : 'общего чата'}</strong>
      <button type="button" className="ai-chip doc-add" disabled={!!pending || folders.length >= 8}
        onClick={() => perform('add')}>+ Папка</button>
    </div>
    <p>Поиск по имени и тексту файлов TXT, MD и CSV до 1 МБ в UTF-8. Вложенные папки тоже участвуют.</p>
    {folders.map(folder => <div key={folder.id} className="doc-row doc-folder">
      <strong title={folder.path}>{folder.name}</strong>
      <button type="button" className="ai-chip doc-remove" disabled={!!pending}
        title="Прекратить поиск в папке. Файлы останутся на месте."
        onClick={() => perform('remove',{id:folder.id})}>Отключить</button>
    </div>)}
    <div className="memo-tools">
      <input type="search" placeholder="Например, настройки микшера" aria-label="Найти в документах"
        maxLength={160} value={query} disabled={!!pending}
        onKeyDown={e=>{ if (e.key==='Enter' && canSearch) { e.preventDefault(); search(); } }}
        onChange={e=>{type(e.target.value);show(null);warn('');}}/>
      {pending === 'search'
        ? <button type="button" className="ai-chip" onClick={() => {
          serial.current++; wait(''); documents(profile,'stop').catch(()=>{});
        }}>Стоп</button>
        : <button type="button" className="as-primary doc-find" disabled={!canSearch} onClick={search}>Найти</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <p role="status">{pending === 'search' ? 'Ищу в выбранных папках…' : result
      ? (result.hits.length ? 'Показано файлов · ' + result.hits.length : 'Совпадений нет') +
        ' · Проверено ' + result.checked + (result.skipped ? ' · Пропущено ' + result.skipped : '')
      : !folders.length ? 'Добавь папку, чтобы начать поиск.' : 'Поиск проходит на компьютере. Отправку модели нужно подтвердить.'}</p>
    {result?.limited && <p>Поиск охватил часть папок. Подключи более узкую папку.</p>}
    {!!result?.missing && <p>Недоступно папок · {result.missing}. Проверь, что они на месте.</p>}
    {!!result?.hits.length && <div className="doc-hits">
      {result.hits.map(hit => <button type="button" className="doc-hit" key={hit.folder + '/' + hit.name}
        aria-pressed={hit === selected} onClick={() => choose(hit)}>
        <b>{hit.name}</b>
        <small>{folders.find(f => f.id === hit.folder)?.name} · Строка {hit.line}{hit.truncated && ' · Фрагмент'}</small>
        <span>{hit.snippet}</span>
      </button>)}
    </div>}
    {selected && <div className="doc-row">
      <strong className="doc-tip">{selected.truncated ? 'Выбран фрагмент' : 'Выбран текст'} · {selected.fragment.length} симв.</strong>
      <button type="button" className="ai-chip" onClick={()=>choose(null)}>Убрать</button>
    </div>}
  </section>;
}
