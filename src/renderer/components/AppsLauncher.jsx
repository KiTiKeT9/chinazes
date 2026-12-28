import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// Local launcher panel: searches+launches installed apps/games scanned by
// `apps-scanner.js` (Steam, Start menu and desktop shortcuts). Users can
// create custom folders and tag apps into them; folders are persisted via
// `apps.foldersSet`.

const ALL_FOLDER = { id: '__all__', name: 'Все' };
const STEAM_FOLDER_ID = '__steam__';
const SHORTCUTS = '__shortcuts__';
const searchKey = name=>name.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,'');

import {useGames,changeGame} from './gameSessions'
import GameCard from './GameCard.jsx'
export default function AppsLauncher({ open, onClose, services }) {
  const {games,active}=useGames()
 const [detail,inspect]=useState(null)
 useEffect(()=>{if(!open)inspect(null);const hide=()=>onClose();window.addEventListener('cc-hide-library',hide);return()=>window.removeEventListener('cc-hide-library',hide)},[open,onClose])
 const [apps, setApps] = useState([]);
  const [scannedAt, setScannedAt] = useState(0);
  const [extraDir,setExtraDir]=useState('');
  const [folders, setFolders] = useState([]);
  const [activeFolder, setActiveFolder] = useState('__all__');
  const [search, setSearch] = useState('');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [contextMenu, setContextMenu] = useState(null); // { x, y, app }
  const [dragFolderId, setDragFolderId] = useState(null);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    refresh();
    const off = window.chinazes.apps.onScanProgress(setProgress);
    return () => off?.();
  }, [open]);

  async function refresh() {
    const cache = await window.chinazes.apps.list();
    setApps(cache?.apps || []);
    setScannedAt(cache?.scannedAt || 0);
    setExtraDir(cache?.extraDir||'');
    const f = await window.chinazes.apps.foldersGet();
    setFolders(f || []);
  }

  async function rescan(mode) {
    setScanning(true);
    setProgress({ phase: 'starting' });
    try {
      const data = await window.chinazes.apps.scan(typeof mode==='string'?mode:undefined);
      if(!data)return;
      setExtraDir(data.extraDir||'');
      setApps(data.apps || []);
      setActiveFolder('__all__');
      setScannedAt(data.scannedAt || Date.now());
    } catch {
      alert('Не удалось обновить список. Попробуй ещё раз.');
    } finally {
      setScanning(false);
      setProgress(null);
    }
  }

  async function persistFolders(next) {
    setFolders(next);
    await window.chinazes.apps.foldersSet(next);
  }

  function createFolder() {
    const name = newFolderName.trim();
    if (!name) return;
    const id = 'f_' + Date.now().toString(36);
    const next = [...folders, { id, name, appIds: [] }];
    persistFolders(next);
    setNewFolderName('');
    setCreatingFolder(false);
    setActiveFolder(id);
  }
  function deleteFolder(id) {
    if (!confirm('Удалить папку?')) return;
    const next = folders.filter((f) => f.id !== id);
    persistFolders(next);
    if (activeFolder === id) setActiveFolder('__all__');
  }

  function toggleAppInFolder(folderId, appId) {
    const next = folders.map((f) => {
      if (f.id !== folderId) return f;
      const has = f.appIds.includes(appId);
      return { ...f, appIds: has ? f.appIds.filter((x) => x !== appId) : [...f.appIds, appId] };
    });
    persistFolders(next);
  }

  async function launch(appItem) {
    if(!await window.chinazes.apps.launch(appItem.id).catch(()=>false))
      alert('Не удалось запустить приложение. Проверь ярлык и обнови список.');
  }

  async function addManual() {
    const filePath = await window.chinazes.apps.pickFile();
    if (!filePath) return;
    const item = await window.chinazes.apps.addManual({ filePath });
    if (!item) {
      alert('Не удалось добавить файл');
      return;
    }
    await refresh();
    // If we're inside a custom folder, auto-add to it.
    if ([STEAM_FOLDER_ID,SHORTCUTS].includes(activeFolder))setActiveFolder('__all__');
    else if (activeFolder !== '__all__') {
      const next = folders.map((f) => f.id === activeFolder
        ? { ...f, appIds: f.appIds.includes(item.id) ? f.appIds : [...f.appIds, item.id] }
        : f);
      persistFolders(next);
    }
  }

  async function removeApp(appItem) {
    if (!confirm(`Удалить «${appItem.name}» из лаунчера?`)) return;
    await window.chinazes.apps.remove(appItem.id);
    await refresh();
  }

  function onTileDragStart(e, appItem) {
    e.dataTransfer.setData('application/x-chinazes-app', appItem.id);
    e.dataTransfer.effectAllowed = 'copy';
  }
  function onFolderDragOver(e, folderId) {
    if (folderId === '__all__') return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragFolderId(folderId);
  }
  function onFolderDragLeave(e) {
    setDragFolderId(null);
  }
  function onFolderDrop(e, folderId) {
    e.preventDefault();
    setDragFolderId(null);
    if (folderId === '__all__') return;
    const appId = e.dataTransfer.getData('application/x-chinazes-app');
    if (!appId) return;
    const next = folders.map((f) => f.id === folderId
      ? { ...f, appIds: f.appIds.includes(appId) ? f.appIds : [...f.appIds, appId] }
      : f);
    persistFolders(next);
  }

  const filtered = useMemo(() => {
    let list = apps;
    if(activeFolder==='stars')list=list.filter(a=>games[a.id]?.star)
    else if(activeFolder==='last')list=list.filter(a=>games[a.id]?.last)
    else if (activeFolder === STEAM_FOLDER_ID) {
      list = list.filter((a) => a.source === 'steam');
    } else if (activeFolder===SHORTCUTS) {
      list=list.filter(a=>a.source==='shortcut');
    } else if (activeFolder !== '__all__') {
      const f = folders.find((x) => x.id === activeFolder);
      const ids = new Set(f?.appIds || []);
      list = list.filter((a) => ids.has(a.id));
    }
    const q = searchKey(search);
    if(q)list=list.filter(a=>[a.name,...(a.aliases||[])].some(name=>searchKey(name).includes(q)));
    return [...list].sort((a,b)=>activeFolder==='last'?games[b.id].last-games[a.id].last:a.name.localeCompare(b.name,'ru'));
  }, [apps, folders, activeFolder, search,games]);

  const steamCount = useMemo(() => apps.filter((a) => a.source === 'steam').length, [apps]);

  // Outside click + esc close.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    const onDoc = (e) => {
      if (contextMenu) return;
      if (wrapRef.current && !wrapRef.current.contains(e.target)) onClose?.();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDoc, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDoc, true);
    };
  }, [open, onClose, contextMenu]);

  useEffect(() => {
    const close = () => setContextMenu(null);
    if (contextMenu) {
      window.addEventListener('click', close);
      window.addEventListener('contextmenu', close, { once: true });
      return () => window.removeEventListener('click', close);
    }
  }, [contextMenu]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="apps-backdrop"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        >
          <motion.div
            className="apps-launcher"
            ref={wrapRef}
            initial={{ y: 20, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 20, scale: 0.96, opacity: 0 }}
          >
            <header className="apps-launcher__head">
              <input
                className="input apps-launcher__search"
                placeholder="🔍 Поиск приложений и игр..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
              <button
                className="btn btn--ghost btn--small"
                onClick={addManual}
                disabled={scanning}
                title="Добавить приложение по пути"
              >+ Добавить</button>
              <button className="btn btn--ghost btn--small" onClick={()=>rescan('choose')} disabled={scanning}
                title="Выбрать дополнительную папку с ярлыками .lnk и .url для поиска игр">
                {extraDir?'Сменить папку':'+ Папка ярлыков'}
              </button>
              <button
                className="btn btn--ghost btn--small"
                onClick={rescan}
                disabled={scanning}
                title="Найти игры Steam и ярлыки рабочего стола и меню «Пуск»"
              >{scanning ? 'Поиск…' : '↻ Найти игры'}</button>
              <button className="modal__close" onClick={onClose}>×</button>
            </header>

            <div className="apps-launcher__body">
              <aside className="apps-folders">
                <FolderItem
                  folder={ALL_FOLDER}
                  active={activeFolder === '__all__'}
                  onClick={() => setActiveFolder('__all__')}
                  count={apps.length}
                />
                <FolderItem
                  folder={{ id: STEAM_FOLDER_ID, name: '🎮 Steam' }}
                  active={activeFolder === STEAM_FOLDER_ID}
                  onClick={() => setActiveFolder(STEAM_FOLDER_ID)}
                  count={steamCount}
                />
                <FolderItem
                  folder={{id:SHORTCUTS,name:'Ярлыки'}}
                  active={activeFolder===SHORTCUTS}
                  onClick={()=>setActiveFolder(SHORTCUTS)}
                  count={apps.filter(a=>a.source==='shortcut').length}
                />
                {[['stars','★ Избранное','star'],['last','Недавние','last']].map(([id,name,attr])=><FolderItem key={id} folder={{id,name}} active={activeFolder===id} onClick={()=>setActiveFolder(id)} count={apps.filter(a=>games[a.id]?.[attr]).length}/>)}
                {folders.map((f) => (
                  <FolderItem
                    key={f.id}
                    folder={f}
                    active={activeFolder === f.id}
                    dragOver={dragFolderId === f.id}
                    onClick={() => setActiveFolder(f.id)}
                    count={f.appIds.length}
                    onDelete={() => deleteFolder(f.id)}
                    onDragOver={(e) => onFolderDragOver(e, f.id)}
                    onDragLeave={onFolderDragLeave}
                    onDrop={(e) => onFolderDrop(e, f.id)}
                  />
                ))}
                {creatingFolder ? (
                  <div className="apps-folders__new">
                    <input
                      className="input"
                      autoFocus
                      placeholder="Имя папки"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') createFolder();
                        else if (e.key === 'Escape') { setCreatingFolder(false); setNewFolderName(''); }
                      }}
                    />
                    <button className="btn btn--primary btn--small" onClick={createFolder}>+</button>
                  </div>
                ) : (
                  <button className="btn btn--ghost btn--small apps-folders__add" onClick={() => setCreatingFolder(true)}>
                    + Папка
                  </button>
                )}
              </aside>

              <main className="apps-grid">
                {scanning && (
                  <div className="apps-grid__progress">
                    {progress?.phase === 'icons'
                      ? `Извлечение иконок ${progress.done || 0}/${progress.total || 0}...`
                      : progress?.phase==='shortcuts'?'Ищу ярлыки на рабочем столе и в меню «Пуск»…':'Ищу игры Steam…'}
                  </div>
                )}
                {!scanning && apps.length === 0 && (
                  <div className="apps-grid__empty">
                    <p>Пока пусто.</p>
                    <p style={{ fontSize: 12, marginTop: 4 }}>Проверим библиотеки Steam, рабочий стол и меню «Пуск». Другие игры можно добавить вручную.</p>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
                      <button className="btn btn--primary" onClick={rescan}>↻ Найти игры</button>
                      <button className="btn btn--ghost" onClick={addManual}>+ Добавить файл</button>
                    </div>
                  </div>
                )}
                {filtered.map((a) => (
                  <div key={a.id} className="cc-tile">
                  <button
                    className="app-tile"
                    draggable
                    onDragStart={(e) => onTileDragStart(e, a)}

                    onClick={() => launch(a)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ x: e.clientX, y: e.clientY, app: a });
                    }}
                    title={`${a.name}\n${a.path || a.steamAppId || ''}\nИсточник: ${a.source}\n(перетащи в папку слева)`}
                  >
                    <div className="app-tile__icon">
                      {a.icon
                        ? <img
                            src={a.icon}
                            alt=""
                            draggable={false}
                            onError={(e) => {
                              // For Steam: header.jpg is missing on CDN for some appids
                              // (betas, demos, region-locked). Fall back to library_600x900_2x.jpg,
                              // then to capsule_184x69.jpg, then hide the broken img.
                              const img = e.currentTarget;
                              const id = a.steamAppId;
                              if (a.source === 'steam' && id) {
                                if (img.src.includes('header.jpg')) {
                                  img.src = `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900_2x.jpg`;
                                  return;
                                }
                                if (img.src.includes('library_600x900_2x.jpg')) {
                                  img.src = `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/capsule_184x69.jpg`;
                                  return;
                                }
                              }
                              img.style.display = 'none';
                            }}
                          />
                        : <div className="app-tile__icon-fallback">{a.name.slice(0, 1)}</div>}
                      <span className={`app-tile__src app-tile__src--${a.source}`}>
                        {a.source === 'steam' ? 'Steam' : a.source==='shortcut'?'Ярлык':'Вручную'}
                      </span>
                    </div>
                    <div className="app-tile__name">{a.name}</div>
                  </button>
                  <div className="cc-tile-tools"><button aria-label="Избранное" aria-pressed={!!games[a.id]?.star} onClick={()=>changeGame(a.id,{star:!games[a.id]?.star})}>{games[a.id]?.star?'★':'☆'}</button><button onClick={()=>inspect(a)}>{active?.id===a.id?'● Идёт сеанс':'Подробнее'}</button></div></div>
                ))}
                {!scanning && apps.length > 0 && filtered.length === 0 && (
                  <div className="apps-grid__empty">Ничего не найдено. Нажми «Найти игры», чтобы обновить список.</div>
                )}
              </main>
            </div>

            {detail&&<GameCard services={services} item={detail} launch={launch} close={()=>inspect(null)}/>}
            <footer className="apps-launcher__foot">
              В библиотеке · {apps.length}
              {scannedAt > 0 && ` · отсканировано ${new Date(scannedAt).toLocaleString()}`}
              {extraDir&&<span className="apps-path" title={extraDir}>
                <span>{extraDir}</span>
                <button disabled={scanning} title="Исключить папку из поиска, файлы останутся на диске" onClick={()=>rescan('forget')}>Исключить</button>
              </span>}
            </footer>

            {contextMenu && (
              <div
                className="apps-ctx"
                style={{ left: contextMenu.x, top: contextMenu.y }}
                onContextMenu={(e) => e.preventDefault()}
              >
                <div className="apps-ctx__head">{contextMenu.app.name}</div>
                <button className="apps-ctx__item" onClick={() => { launch(contextMenu.app); setContextMenu(null); }}>
                  ▶ Запустить
                </button>
                {contextMenu.app.source === 'manual' && (
                  <button className="apps-ctx__item" onClick={() => { removeApp(contextMenu.app); setContextMenu(null); }}>
                    🗑 Удалить
                  </button>
                )}
                {activeFolder !== '__all__' && activeFolder !== STEAM_FOLDER_ID && (() => {
                  const f = folders.find((x) => x.id === activeFolder);
                  if (!f || !f.appIds.includes(contextMenu.app.id)) return null;
                  return (
                    <button
                      className="apps-ctx__item"
                      onClick={() => {
                        toggleAppInFolder(activeFolder, contextMenu.app.id);
                        setContextMenu(null);
                      }}
                    >✕ Убрать из «{f.name}»</button>
                  );
                })()}
                <div className="apps-ctx__sep">Папки</div>
                {folders.length === 0 && <div className="apps-ctx__hint">Создай папку слева</div>}
                {folders.map((f) => {
                  const has = f.appIds.includes(contextMenu.app.id);
                  return (
                    <button
                      key={f.id}
                      className="apps-ctx__item"
                      onClick={() => toggleAppInFolder(f.id, contextMenu.app.id)}
                    >
                      {has ? '✓ ' : '   '}{f.name}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function FolderItem({ folder, active, dragOver, onClick, count, onDelete, onDragOver, onDragLeave, onDrop }) {
  return (
    <div
      className={`apps-folder ${active ? 'apps-folder--active' : ''} ${dragOver ? 'apps-folder--dragover' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <button className="apps-folder__btn" onClick={onClick}>
        <span className="apps-folder__name">{folder.name}</span>
        <span className="apps-folder__count">{count}</span>
      </button>
      {onDelete && (
        <button className="apps-folder__del" onClick={(e) => { e.stopPropagation(); onDelete(); }} title="Удалить папку">×</button>
      )}
    </div>
  );
}
