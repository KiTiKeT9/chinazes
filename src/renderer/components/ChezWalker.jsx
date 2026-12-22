import React, { useEffect, useRef, useState } from 'react';
import { useAvatar } from './Chez.jsx';
import { voiceStatus } from './voicePolicy.mjs';

const reactions = {
  wave: ['Привет! Я здесь.', 2.2],
  jump: ['Ура!', 1.05],
  bow: ['Спасибо, приятно!', 1.7],
  dance: ['Потанцуем?', 3.2],
};
const actions = Object.keys(reactions);

export default function ChezWalker({
  mic,
  busy,
  notice,
  messages,
  restore,
  gesture,
  waitingDot,
  stopWaiting,
}) {
  const api = window.chinazes.chez;
  const [pose, setPose] = useState({});
  const [ready, setReady] = useState(false);
  const [reaction, setReaction] = useState(null);
  const [bubble, setBubble] = useState('Нажми на меня или перетащи. Правый клик — танец.');
  const pointer = useRef(null);
  const order = useRef(0);
  const timer = useRef(null);
  function show(text, ms) {
    clearTimeout(timer.current);
    setBubble(text);
    timer.current = setTimeout(() => setBubble(''), ms);
  }
  function react(name) {
    const [text, duration] = reactions[name];
    setReaction({ name, duration, start: performance.now() / 1000 });
    show(text, duration * 1000);
    api.motion(name === 'dance' ? 'dance' : 'react');
  }
  useEffect(() => {
    if (gesture) react(gesture.name);
  }, [gesture]);
  const canvas = useAvatar(true, {
    walking: true,
    pose,
    reaction,
    busy,
    speaking: mic.speaking,
    listening: mic.listening,
    onReady: () => setReady(true),
    onFail: () => restore('Для прогулки нужен WebGL. Не удалось загрузить 3D-модель.'),
  });
  useEffect(() => {
    timer.current = setTimeout(() => setBubble(''), 6000);
    const off = api.onPose((value) => {
      if (value.idle) {
        if (!pointer.current) setReaction({ name: 'wave', duration: 2.1, start: performance.now() / 1000 });
      } else setPose(value);
    });
    const drop = () => {
      pointer.current = null;
      api.motion('drop');
    };
    window.addEventListener('blur', drop);
    api.walk(true).catch(() => restore('Не удалось запустить прогулку.'));
    return () => {
      clearTimeout(timer.current);
      off();
      window.removeEventListener('blur', drop);
      api.walk(false).catch(() => {});
    };
  }, []);
  const last = messages.at(-1);
  const seen = useRef(last);
  useEffect(() => {
    if (busy || !last || last === seen.current || last.role !== 'assistant') return;
    seen.current = last;
    show(last.content, 10000);
  }, [last, busy]);
  function pick(e) {
    if (e.button !== 0) return;
    pointer.current = { x: e.screenX, y: e.screenY };
    e.currentTarget.setPointerCapture(e.pointerId);
    api.motion('pick');
  }
  function drop(e) {
    const p = pointer.current;
    pointer.current = null;
    api.motion('drop');
    if (!p || e.type !== 'pointerup' || Math.hypot(p.x - e.screenX, p.y - e.screenY) > 6) return;
    const rect = canvas.current.getBoundingClientRect();
    react((e.clientY - rect.top) / rect.height < 0.2 ? 'bow' : actions[order.current++ % actions.length]);
  }
  const status = mic.listening
    ? voiceStatus(mic,busy)
    : busy
      ? waitingDot
        ? 'Жду ответ Dot…'
        : 'Думаю…'
      : mic.speaking
        ? 'Говорю'
        : mic.enabled
          ? 'Включаю микрофон…'
          : pose.paused
            ? 'Отдыхаю'
            : pose.over
              ? 'Кликни или перетащи меня'
              : '';
  const text = notice || mic.partial || bubble;
  return (
    <main
      className="chez-walk"
      onContextMenu={(e) => {
        e.preventDefault();
        react('dance');
      }}
    >
      {(text || status || !ready) && (
        <div className="chez-bubble" role="status">
          {(status || !ready) && <strong>{!ready ? 'Загружаюсь…' : status}</strong>}
          {text && <span>{text}</span>}
        </div>
      )}
      <canvas
        aria-label="Чез на рабочем столе"
        ref={canvas}
        onPointerDown={pick}
        onPointerUp={drop}
        onPointerCancel={drop}
        onLostPointerCapture={(e) => {
          if (pointer.current) drop(e);
        }}
      />
      <div className="chez-shadow" />
      {pose.over && !pose.dragging && (
        <nav aria-label="Прогулка">
          <button onClick={() => restore()}>Чат</button>
          {mic.speaking && <button onClick={mic.stopOutput}>Прервать</button>}
          {waitingDot ? (
            <button onClick={stopWaiting}>Отменить ожидание</button>
          ) : (
            <button aria-pressed={mic.enabled} onClick={mic.toggle} title={mic.prefs?.hotkey}>
              {mic.enabled ? 'Микр. выкл' : 'Микрофон'}
            </button>
          )}
          <button onClick={() => api.motion('pause')}>{pose.paused ? 'Идти' : 'Стоп'}</button>
        </nav>
      )}
    </main>
  );
}
