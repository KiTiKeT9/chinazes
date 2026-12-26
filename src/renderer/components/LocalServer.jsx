import React, { useCallback, useEffect, useRef, useState } from 'react';
import './local-ai.css';

const tasks = {
  restart:'Перезапускаю…', settings:'Сохраняю…', list: 'Ищу модели…', start: 'Запускаю сервер…', auto: 'Сохраняю…',
  load: 'Загружаю в память…', unload: 'Выгружаю…', folder: 'Проверяю папку…',
};
const engine = id => id === 'lmstudio_tools' ? 'lmstudio' : id;

export function useLocalServer(provider) {
  const [result, set] = useState(null);
  const generation = useRef(0);
  const current = result?.provider === provider ? result : null;
  const run = useCallback(async (action = 'list', value) => {
    if (!provider) return;
    const id = ++generation.current;
    const ai = window.chinazes.ai;
    set(old => ({ ...(old?.provider === provider ? old : {}), provider, busy: action, notice: '' }));
    try {
      if (action !== 'list') await ai.localServer(provider, action, value);
      const res = await ai.listLocalModels(provider);
      if (generation.current === id) set({ provider, ...res, state: res.ok ? 'ok' : 'err' });
    } catch (e) {
      if (generation.current === id) set(old => ({ ...old, busy: null, busyAction: null,
        notice: e.message.replace(/^.*?Error: /, '') }));
    } finally {
      if (action !== 'list') window.dispatchEvent(new CustomEvent('model-state', {detail:{ provider, source:generation }}));
    }
  }, [provider]);
  useEffect(() => {
    if (!provider) return;
    run();
    const refresh = e => {
      if (engine(e.detail.provider) === engine(provider) && e.detail.source !== generation) run();
    };
    window.addEventListener('model-state', refresh);
    return () => {
      generation.current++;
      window.removeEventListener('model-state', refresh);
    };
  }, [provider, run]);
  useEffect(() => {
    if (!current?.busyAction || current.busy) return;
    const timer = setTimeout(() => run(), 1400);
    return () => clearTimeout(timer);
  }, [current, run]);
  return { local: current, run, provider };
}

const contextOptions = [[32768,'32K'],[65536,'64K'],[131072,'128K']];
const thinkingOptions = [['full','С анализом'],['auto','Авто'],['fast','Быстро']];
const thinkingHint = {
  full:'Модель может обдумать ответ. Для кода и сложных вопросов.',
  auto:'Короткие приветствия и благодарности без размышлений. Для остального включён анализ.',
  fast:'Ответ без этапа размышлений. На сложных задачах возможны ошибки.',
};

function Meter({label,used,total}) {
  if (!(total>0) || used==null) return null;
  const gib=n=>(n/1073741824).toLocaleString('ru-RU',{maximumFractionDigits:1});
  return <div className="strata-meter">
    <div><b>{label}</b><small>{gib(used)} / {gib(total)} ГБ</small></div>
    <meter aria-label={label} value={used} min={0} max={total} />
  </div>;
}

function Monitor({model}) {
  const [sample, setSample]=useState();
  useEffect(()=>{
    let stopped=false, timer;
    const refresh=async()=>{
      if(!document.hidden) {
        const result=await window.chinazes.ai.localServer('strata','metrics',model).catch(()=>null);
        if(stopped) return;
        setSample(result);
      }
      if(!stopped) timer=setTimeout(refresh,2000);
    };
    refresh();
    return ()=>{stopped=true; clearTimeout(timer);};
  },[model]);
  if(!sample) return <small>{sample===null?'Нет данных мониторинга':'Читаю показатели…'}</small>;
  return <div className="strata-monitor">
    <div><b>Весь компьютер</b>{sample.gpuUtil!=null && <small>GPU · {Math.round(sample.gpuUtil)}%</small>}</div>
    <Meter label="Видеопамять" used={sample.gpuUsed} total={sample.gpuTotal}/>
    <Meter label="Оперативная память" used={sample.ramUsed} total={sample.ramTotal}/>
  </div>;
}

function StrataSettings({model, local, run, disabled}) {
  const details=local?.details?.[model];
  if(!details||local.external) return null;
  const {context,thinking,activeContext}=details;
  const restart=activeContext && context!==activeContext;
  const busy=disabled||!!local.busy||!!local.busyAction;
  const group=(label,key,options)=>(
    <div role="group" aria-label={label} className="strata-choice">
      {options.map(([value,title])=><button type="button" key={value} data-value={value}
        disabled={busy} aria-pressed={value===details[key]} onClick={()=>{
          if(value!==details[key])run('settings',{model,context,thinking,[key]:value});
        }}>{title}</button>)}
    </div>
  );
  return <div className="strata-settings">
    <div className="strata-heading"><b>Контекст</b><small>{context.toLocaleString('ru-RU')} токенов</small></div>
    {group('Контекст Strata','context',contextOptions)}
    {restart ? <div className="strata-apply">
      <small>Сейчас {activeContext/1024}K. Перезапуск очистит кэш модели. Чаты сохранятся.</small>
      <button type="button" className="ai-chip" disabled={busy} onClick={()=>run('restart',model)}>Перезапустить с {context/1024}K</button>
    </div> : <small>{{32768:'Короткие диалоги и меньше расход памяти.',65536:'Для повседневных задач и работы с кодом.',131072:'Для больших документов. Требуется больше памяти.'}[context]}</small>}
    <div className="strata-heading"><b>Размышления</b><small>Следующий ответ</small></div>
    {group('Размышления Strata','thinking',thinkingOptions)}
    <small>{thinkingHint[thinking]}</small>
    {activeContext && !['unload','restart'].includes(local.busy||local.busyAction) && <Monitor key={model} model={model}/>}
    <small className="strata-save">Для всех ассистентов с этой моделью · автосохранение</small>
  </div>;
}

export function StrataQuick({ model, disabled, report }) {
  const [expanded,toggle]=useState(false);
  const { local, run } = useLocalServer('strata');
  const loaded = local?.loaded?.includes(model);
  const busy = local?.busy || local?.busyAction;
  useEffect(() => {
    if (local?.notice) report(local.notice);
  }, [local?.notice, report]);
  if (!local?.models?.includes(model) || local.external || (local.online && !loaded)) return null;
  return (
    <>
    {local.details?.[model] && <button type="button" className="ai-chip strata-toggle"
      title="Контекст, размышления и ресурсы" aria-expanded={expanded} onClick={()=>toggle(v=>!v)}>
      {(local.details[model].activeContext||local.details[model].context)/1024}K {expanded?'⌃':'⌄'}
    </button>}
    <button type="button" className="ai-chip model-quick" data-loaded={!!loaded}
      disabled={disabled || !!busy || !local.installed}
      onClick={() => run(loaded ? 'unload' : 'load', model)}>
      {tasks[busy] || (loaded ? 'Выгрузить' : 'Загрузить')}
    </button>
    {expanded && <StrataSettings model={model} local={local} run={run} disabled={disabled}/>}
    </>
  );
}

export default function LocalServer({ control, model, name }) {
  const { local, run, provider } = control;
  const strata = provider === 'strata';
  const busy = !local ? 'list' : local.busy || local.busyAction;
  const selected = model && local?.models?.includes(model);
  const loaded = selected && local.loaded?.includes(model);
  const details = local?.details?.[model];
  const external = loaded && local.external;
  const available = selected && !external && (local.online || local.installed) && local.loaded !== null;
  const conflict = strata && local?.online && !loaded;
  const status = tasks[busy] || (loaded ? external ? 'Запущена вне Chinazes' : 'В памяти'
    : selected ? 'На диске' : local?.models?.length ? 'Выбери модель' : 'Нет моделей');
  return (
    <section className="local-service" data-engine={provider} data-state={busy || (loaded ? 'loaded' : 'idle')}>
      <div className="local-service__row">
        <div className="local-summary">
          <strong role="status"><i />{status}</strong>
          {local?.models?.length > 0 && <span className="local-service__hint">Доступно моделей · {local.models.length}</span>}
        </div>
        {selected && !external && <button type="button" className="local-power" disabled={!!busy || !available || conflict}
          onClick={() => run(loaded ? 'unload' : 'load', model)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={loaded ? 'M4 18v3h16v-3M12 15V3m-5 5 5-5 5 5' : 'M4 18v3h16v-3M12 3v12m-5-5 5 5 5-5'} />
          </svg>
          {loaded ? 'Выгрузить' : 'Загрузить'}
        </button>}
      </div>
      {details && <div className="local-caps" title={details.folder}>
        {external && details.activeContext && <span>Контекст {details.activeContext.toLocaleString('ru-RU')}</span>}
        {!external && <span>KV · INT8</span>}
        {details.vision && <span>Зрение</span>}
        {details.mtp && <span>MTP</span>}
      </div>}
      {strata && selected && <StrataSettings model={model} local={local} run={run}/>}
      <div className="local-service__row">
        <button type="button" className="ai-chip" disabled={!!busy} onClick={() => run()}>Обновить список</button>
        {strata && <button type="button" className="ai-chip" disabled={!!busy} onClick={() => run('folder')}>+ Папка модели</button>}
        {!strata && !local?.online && local?.installed && (
          <button type="button" className="ai-chip" disabled={!!busy} onClick={() => run('start')}>Запустить сервер</button>
        )}
        {!strata && local?.online && <span className="local-service__hint">Сервер запущен</span>}
      </div>
      {!busy && local?.ok && !local.models.length && <span className="local-service__hint">
        {strata ? 'Укажи папку с комплектом Strata APEX.' : 'Скачай модель в ' + name + ' и обнови список.'}
      </span>}
      {external && <span className="local-service__hint">Эту модель можно использовать. Выгрузи её там, где запускал.</span>}
      {conflict && selected && <span className="local-service__hint">Сначала выгрузи активную модель Strata.</span>}
      {!strata && <label className="local-service__auto">
        <input type="checkbox" disabled={!!busy || typeof local?.auto !== 'boolean' || (!local.installed && !local.auto)}
          checked={!!local?.auto} onChange={e => run('auto', e.target.checked)} />
        Запускать {provider === 'ollama' ? 'Ollama' : 'LM Studio'} вместе с Chinazes
      </label>}
      {local?.loaded === null && <span className="local-service__hint">Сервер не сообщает статус загрузки. Обнови {name}.</span>}
      {(local?.notice || local?.error) && <span className="local-service__error" role="alert">{local.notice || local.error}</span>}
    </section>
  );
}
