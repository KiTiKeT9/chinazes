import React, { useEffect, useState } from 'react';
import { FREE_POOLS } from '../free-pools.js';
import { useHub, updateHub } from '../hub.js';
import { TiktokIcon } from './Icons.jsx';
import ServiceView from './ServiceView.jsx';
import './tiktok.css';

const labels = { shared: 'Общее подключение', pool: 'Бесплатный список', saved: 'Из моих профилей Xray', local: 'Локальный прокси' };
const api = window.chinazes?.tiktok;
const failure = { phase: 'error', message: 'Не удалось прочитать настройки TikTok.' };

function useRoute(open = false, account = null) {
  const [state, set] = useState(null);
  useEffect(() => {
    let active = true;
    const key = crypto.randomUUID();
    let unsubscribe, registered = false;
    async function connect() {
      if (account) await api.route('account',account);
      if (!active) return;
      unsubscribe = api.onState(set);
      registered = open;
      const data = await api.route(open ? 'open' : 'status', key);
      if (active) set(data);
    }
    connect().catch(()=>{if(active)set(failure);});
    return () => {
      active = false;
      unsubscribe?.();
      if (registered) api.route('close', key).catch(() => {});
    };
  }, [open,account]);
  return state;
}

function describe(state) {
  if (!state) return 'Загрузка…';
  if (state.message) return state.message;
  if (state.profile.mode === 'shared') return 'Как в Chinazes';
  if (state.phase === 'idle') return 'Подключится при открытии TikTok';
  return 'Сайт ответил · ' + state.host;
}

export function TikTokShortcut({ settings }) {
  const state = useRoute();
  return <button type="button" className="tt-open" data-phase={state?.phase}
    title={describe(state)} onClick={settings} aria-label="Подключение TikTok">
    <span />{state?.phase === 'error' ? 'Ошибка' : state?.profile?.mode === 'shared' ? 'Общее' : 'Сеть'}
  </button>;
}

// Mount the guest only after the main process has installed the chosen route.
export function TikTokView({ settings, ...props }) {
  const state = useRoute(true, props.service.account ? props.service.id : null);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const error = state?.phase === 'error' || !!loadError;
  const ready = state?.phase === 'ready';
  useEffect(() => { if (!ready) setLoadError(''); }, [ready]);
  return (
    <>
      {ready && <ServiceView key={revision} {...props} onFailure={setLoadError} />}
      {(!ready || loadError) && (
        <div className="tt-cover" role="status">
          <TiktokIcon width={38} height={38} />
          <strong>{error ? 'TikTok не загрузился' : 'Подключение к TikTok'}</strong>
          <span>{loadError || describe(state)}</span>
          {error && <div>
            <button onClick={() => {
              setLoadError('');
              if (ready && state.profile.mode === 'shared') setRevision(n => n + 1);
              else api.route('retry').catch(() => setLoadError(failure.message));
            }}>Повторить</button>
            {settings && <button onClick={settings}>Настроить</button>}
          </div>}
        </div>
      )}
    </>
  );
}

export function TikTokSettings({ config }) {
  const state = useRoute();
  const [profiles, setProfiles] = useState([]);
  const [draft, edit] = useState(null);
  const [accepted, consent] = useState(false);
  const [error, report] = useState('');
  const { tiktokAutoplay } = useHub();
  useEffect(() => {
    let active = true;
    api.route('profiles').then((data) => { if (active) setProfiles(data); }).catch(() => {});
    return () => { active = false; };
  }, [config]);
  if (!state?.profile) return state?.phase === 'error' ? <small>{state.message}</small> : null;
  const value = draft || state.profile;
  const { mode } = value;
  const shared = mode === 'shared';
  const same = !draft;
  const missing = mode === 'missing' || (mode === 'saved' && !profiles.some(p => p.id === value.id));
  const pending = state.phase === 'connecting';
  const patch = (p) => { edit({ ...value, ...p }); report(''); };
  const submit = async () => {
    report('');
    try {
      const data = { ...value, accept: accepted };
      if (mode === 'local') data.port = Number(value.port);
      await api.route(same ? 'retry' : 'save', data);
      edit(null);
      consent(false);
    } catch {
      report('Проверь выбранный профиль и параметры подключения.');
    }
  };
  return (
    <div className="tt-settings" data-phase={state.phase}>
      <header>
        <div className="tt-logo"><TiktokIcon width={24} height={24} /></div>
        <div><strong>TikTok</strong><small role="status">{describe(state)}</small></div>
      </header>
      <div className="tt-fields">
        <label>Подключение
          <select aria-label="Маршрут TikTok" value={mode} onChange={e => {
            const mode = e.target.value;
            edit({ mode, pool: FREE_POOLS[0].id, id: profiles[0]?.id || '', protocol: 'socks5', port: 1080 });
            consent(false);
            report('');
          }}>
            {mode === 'missing' && <option disabled value="missing">Выбери источник</option>}
            {Object.entries(labels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {mode === 'pool' && <label>Источник
          <select aria-label="Список TikTok" value={value.pool}
            onChange={e => { patch({ pool: e.target.value }); consent(false); }}>
            {FREE_POOLS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>}
        {mode === 'saved' && <label>Сервер
          <select aria-label="Сервер TikTok" value={value.id || ''} onChange={e => patch({ id: e.target.value })}>
            {missing && <option value={value.id || ''} disabled>Выбери профиль</option>}
            {profiles.map((p,i) => <option key={i} value={p.id}>{i+1}. {p.name}</option>)}
          </select>
        </label>}
        {mode === 'local' && <div className="tt-local">
          <label>Протокол<select value={value.protocol} onChange={e => patch({ protocol: e.target.value })}>
            <option value="socks5">SOCKS5</option><option value="http">HTTP</option>
          </select></label>
          <label>Порт<input type="number" min="1" max="65535" value={value.port}
            onChange={e => patch({ port: e.target.value })} /></label>
        </div>}
      </div>
      {shared ? <small>Выбери отдельный маршрут, чтобы подключать только TikTok при открытии вкладки.</small>
        : <small>Маршрут действует для всех вкладок TikTok, включая ссылки внутри них. При смене подключения TikTok перезагрузится. Внешний Zapret продолжит работать.</small>}
      {mode === 'pool' && <div className="tt-warn">
        <small>Свой сервер не нужен. Список загружается с GitHub. Сторонние узлы могут видеть твой IP и адреса сайтов. Скорость и доступ к ленте не гарантированы. Для входа в аккаунт лучше использовать доверенный профиль.</small>
        {!same && <label><input type="checkbox" checked={accepted} onChange={e => consent(e.target.checked)} />Разрешаю использовать этот список для TikTok</label>}
      </div>}
      {mode === 'local' && <small>Укажи порт уже запущенного клиента на 127.0.0.1 без пароля.</small>}
      {mode === 'saved' && !profiles.length && <small>Сначала добавь профиль во вкладке Xray. Общее подключение включать не нужно.</small>}
      <div className="tt-bottom">
        <label><input type="checkbox" checked={!!tiktokAutoplay}
          onChange={e => updateHub({ tiktokAutoplay: e.target.checked })} />Автозапуск роликов</label>
        {(!same || !shared) && <button type="button" disabled={missing || (pending && same) ||
          (mode === 'pool' && !same && !accepted) ||
          (mode === 'local' && !(Number.isInteger(+value.port) && +value.port > 0 && +value.port <= 65535))}
          onClick={submit}>{same ? (pending ? 'Проверка…' : mode === 'pool' ? 'Сменить узел' : 'Проверить снова')
            : shared ? 'Вернуть общее' : 'Сохранить и проверить'}</button>}
      </div>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
