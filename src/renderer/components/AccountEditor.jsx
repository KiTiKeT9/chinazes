import React, {useState} from 'react';
import {SERVICES} from '../services.js';
import {editAccount, supportsAccount} from '../accounts.mjs';
import './accounts.css';

export default function AccountEditor({services, hidden, refresh}) {
  const options = services.filter(s=>supportsAccount(s)||s.account);
  const [id,select] = useState(()=>options.find(s=>!hidden.has(s.id))?.id);
  const service = options.find(s=>s.id===id) || options[0];
  const [label,write] = useState(service?.label||'');
  const [message,tell] = useState('');
  const [confirm,ask] = useState(false);
  const [busy,wait] = useState(false);
  if (!service) return null;
  const editing = !!service.account;
  async function save(remove) {
    wait(true);
    try {
      if (remove) {
        if (!editing || !hidden.has(service.id)) throw Error('Сначала выключи этот аккаунт в списке ниже.');
        if (!await window.chinazes.center.clearAccount(service.id)) throw Error('Закрой окна этого аккаунта и повтори.');
        for (const key of Object.keys(localStorage)) {
          if (['tabs','last-url','keep-audio-bg'].some(k=>key.startsWith('chinazes:'+k+':'+service.id))) localStorage.removeItem(key);
        }
      }
      const result = editAccount(SERVICES,service,remove ? null : label);
      refresh();
      select(remove ? service.account : result);
      write(remove ? '' : label.trim());
      tell(remove ? 'Данные входа удалены с этого компьютера.' : editing ? 'Имя сохранено.' : 'Готово. Открой новый значок и войди на сайте. Shift + клик откроет его рядом.');
    } catch (e) { tell(e.name==='Error' ? e.message : 'Не удалось сохранить изменения.'); }
    finally { wait(false); ask(false); }
  }
  return <details className="account-editor">
    <summary>Аккаунты <span>＋ Добавить или изменить</span></summary>
    <p>У каждого аккаунта свой вход, вкладки и громкость. Для нового входа выбери приложение. Для смены имени выбери созданный аккаунт.</p>
    <form onSubmit={e=>{e.preventDefault(); if (!confirm && !busy) save(false);}}>
      <select aria-label="Приложение или аккаунт" disabled={busy} value={service.id} onChange={e=>{
        select(e.target.value); write(options.find(s=>s.id===e.target.value)?.label||''); ask(false); tell('');
      }}>{options.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <input placeholder="Например, Работа" aria-label="Имя аккаунта" maxLength={32} value={label}
        disabled={busy} onChange={e=>{write(e.target.value);ask(false);tell('');}}/>
      <button className="btn btn--primary" disabled={busy || !label.trim() || confirm}>{editing?'Переименовать':'Добавить'}</button>
    </form>
    {editing && <div>
      {confirm ? <>Удалить вход и данные сайта для «{service.name}» на этом ПК?
        <button disabled={busy} onClick={()=>ask(false)}>Отмена</button>
        <button disabled={busy} onClick={()=>save(true)}>Удалить данные</button></>
        : <button disabled={busy} onClick={()=>{tell('');ask(true);}}>Удалить аккаунт с ПК</button>}
    </div>}
    {message && <p role="status">{message}</p>}
  </details>;
}
