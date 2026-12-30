import React, { useEffect, useState } from 'react';
import { listProfiles, removeProfile, selectionKey, storeProfile, updates } from './assistantStore.js';
import { read } from '../hub.js';
import { logKey } from './studioLog.js';

export default function AssistantHost({ children, open, onClose, desktop }) {
  const [rows, setRows] = useState([]);
  const [handoffChat, setHandoffChat] = useState(null);
  const [selected, setSelected] = useState(() => localStorage.getItem(selectionKey) || 'chez');
  const [error, setError] = useState(false);
  const reload = () =>
    listProfiles()
      .then((fresh) =>
        setRows((previous) =>
          fresh.map((profile) => {
            const existing = previous.find((row) => row.id === profile.id);
            // A project switch in a second window must not interrupt a voice turn
            // or redirect a draft to another chat.
            return existing ? { ...profile, project: existing.project } : profile;
          }),
        ),
      )
      .catch(() => setError(true));
  useEffect(() => {
    reload();
    const refresh = ({ data }) => {
      if (data.action !== 'chat' && data.action !== 'thread') reload();
    };
    updates.addEventListener('message', refresh);
    return () => updates.removeEventListener('message', refresh);
  }, []);
  useEffect(() => {
    const resume = () => setSelected(localStorage.getItem(selectionKey) || 'chez');
    if (open) resume();
    if (!desktop) return;
    function handoff() {
      const key = selectionKey + ':handoff';
      const transfer = read(key, null);
      if (!Array.isArray(transfer)) return;
      localStorage.removeItem(key);
      const [id, project, thread] = transfer;
      setHandoffChat({ id, project, thread });
      setSelected(id);
      listProfiles()
        .then((all) => setRows(all.map((p) => (p.id === id ? { ...p, project } : p))))
        .catch(() => setError(true));
    }
    handoff();
    return window.chinazes.chez.onRestore(handoff);
  }, [open, desktop]);
  function select(id) {
    localStorage.setItem(selectionKey, id);
    setSelected(id);
  }
  async function save(draft, activate = false) {
    const saved = await storeProfile(draft);
    setRows((all) =>
      all.some((p) => p.id === saved.id) ? all.map((p) => (p.id === saved.id ? saved : p)) : [...all, saved],
    );
    if (activate) select(saved.id);
  }
  async function remove(profile) {
    await removeProfile(profile);
    window.chinazes.chez.documents?.({action:'clearProfile',profile:profile.id,project:profile.project}).catch(()=>{});
    setRows((all) => all.filter((p) => p.id !== profile.id));
    if (selected === profile.id) select('chez');
    localStorage.removeItem('chez:voice:' + profile.id);
    localStorage.removeItem('chez:3d:' + profile.id);
    for (const space of read('chinazes:workspaces', [])) {
      const key = 'chinazes:space-profile:' + space.id;
      if (localStorage.getItem(key) === profile.id) localStorage.removeItem(key);
    }
    localStorage.removeItem(logKey(profile.id));
  }
  if (error && open)
    return (
      <div className="ai-chat-backdrop">
        <aside className="ai-chat-panel chez-settings">
          Не удалось открыть хранилище ассистентов. Перезапусти приложение.
          <button className="ai-chip" onClick={onClose}>
            Закрыть
          </button>
        </aside>
      </div>
    );
  const profile = rows.find((p) => p.id === selected) || rows[0];
  if (!profile) return null;
  return children({ profile, rows, select, save, remove, handoffChat });
}
