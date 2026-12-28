import React, {useEffect,useState} from 'react';
import './game-desk.css';

const api=window.chinazes?.game || window.game;
const value=(n,suffix='')=>Number.isFinite(n) ? n+suffix : '—';
const clock=(start)=>{
  const seconds=Math.max(0,Math.floor((Date.now()-start)/1000));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
};
function usePerformance() {
  const [data,set]=useState(null);
  useEffect(()=>{
    let waiting=true;
    const off=api.performance(next=>{waiting=false;set(next);});
    api.action('state').then(next=>{if(waiting)set(next);}).catch(()=>{});
    return ()=>{waiting=false;off();};
  },[]);
  return data;
}

function Metrics({data}) {
  return <div className="gd-metrics">
    <span title={data.fps==null?data.fpsHint:'Частота кадров игры'}>FPS <b>{value(data.fps)}</b></span>
    <span>GPU <b>{value(data.load,'%')}</b></span>
    <span>Нагрев <b>{value(data.temp,'°C')}</b></span>
    <span>VRAM <b>{data.used!=null?(data.used/1024).toFixed(1)+' ГБ':'—'}</b></span>
  </div>;
}

export function Hud() {
  const data=usePerformance();
  if (!data) return null;
  return <div className="gd-hud">
    <Metrics data={data}/>
    <div><i data-rec={data.recording}/><span>{data.message || data.name}</span>
      <b>{data.recording?'REC · '+data.elapsed+' с':clock(data.start)}</b>
    </div>
  </div>;
}

export function Journal({id}) {
  const key='chinazes:journal:'+id;
  const [text,edit]=useState(()=>localStorage.getItem(key)||'');
  const [status,tell]=useState('');
  useEffect(()=>{
    const sync=e=>{if(e.key===key){edit(e.newValue||'');tell('Обновлено в другом окне');}};
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  return <label className="gd-journal">
    <span>Заметки к игре <small role="status">{status || 'На этом компьютере'}</small></span>
    <textarea aria-label="Заметки к игре" value={text} placeholder="Задания, тактика, координаты…" maxLength={12000}
      onChange={e=>{
        edit(e.target.value);
        try {
          if (e.target.value) localStorage.setItem(key,e.target.value);
          else localStorage.removeItem(key);
          tell('Сохранено');
        } catch {tell('Не удалось сохранить');}
      }}/>
  </label>;
}

export function ArchiveButton({id}) {
  const [error,set]=useState(false);
  return <button className="gd-folder" onClick={async()=>set(!await api.action('folder',id).catch(()=>false))}>
    {error?'Не удалось открыть папку':'Снимки и повторы ↗'}
  </button>;
}

export function GameDesk({notes}) {
  const game=usePerformance();
  if (!game) return <section className="gd-idle"><b>Нет активной игры</b>
    <p>Запусти игру из библиотеки или включи распознавание игр в разделе «Управление → Ресурсы».</p>
    <small>Для ярлыка открой его карточку и включи игровой сеанс.</small>
  </section>;
  const action=name=>api.action(name,game.id);
  return <section className="gd-desk">
    <div className="gd-hero">
      <small><i data-rec={game.recording}/>{game.external?'Внешний запуск':'Игровой сеанс'} · {clock(game.start)}</small>
      <h2>{game.name}</h2>
      <Metrics data={game}/>
      {game.fps==null && <small>{game.fpsHint}</small>}
    </div>
    <div className="gd-replay">
      <div><b>{game.recording?'Повтор · '+game.elapsed+' из '+game.seconds+' с':'Повтор · '+game.seconds+' с'}</b>
        <button disabled={!game.ready || game.starting} aria-pressed={game.recording}
          onClick={()=>action(game.recording?'stop':'start')}>
          {game.starting?'Подключение…':game.recording?'Остановить':'Включить буфер'}
        </button>
      </div>
      <small>{game.ready?'Только окно игры, без звука. Буфер очищается при остановке.':
        'Жду одно доступное окно игры. Если игра уже открыта, обнови список игр и проверь оконный режим.'}</small>
      <div className="gd-capture">
        <button disabled={!game.ready} onClick={()=>action('shot')}>Снимок <kbd>{game.keys.shot || 'Клавиши заняты'}</kbd></button>
        <button disabled={!game.recording || game.writing || !game.elapsed} onClick={()=>action('replay')}>Сохранить клип <kbd>{game.keys.replay || 'Клавиши заняты'}</kbd></button>
      </div>
      <div><small role="status">{game.message || ('Снимков '+game.shots+' · Клипов '+game.clips)}</small>
        <ArchiveButton id={game.id}/></div>
    </div>
    {notes && <Journal key={game.id} id={game.id}/>}
  </section>;
}
