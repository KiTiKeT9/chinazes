import React, { useEffect, useRef, useState } from 'react';
import { useAvatar } from './Chez.jsx';
import { voiceStatus } from './voicePolicy.mjs';
import { character, idleReaction, conversationStarter } from './character.mjs';
import { canInitiate, rhythm } from './chezReactions.mjs';
import { useHub, lowPower } from '../hub.js';

const reactions = {
  wave: ['Привет! Я здесь.', 2.2],
  jump: ['Ура!', 1.05],
  bow: ['Спасибо, приятно!', 1.7],
  dance: ['Потанцуем?', 3.2],
  curious: ['Что там?', 2.1],
  joy: ['Здорово!', 2.25],
  sleep: ['Тихонько подремлю…', 7.3],
};
const actions = Object.keys(reactions);

export default function ChezWalker({
  profile,
  answer,
  mic,
  busy,
  notice,
  messages,
  restore,
  gesture,
  expression,
  waitingDot,
  stopWaiting,
}) {
  const api = window.chinazes.chez;
  const config = character(profile);
  const prefs = useHub();
  const pace = rhythm(prefs);
  const reduced = lowPower() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lastSong = useRef(-Infinity);
  const activeAt = useRef(Date.now()),
    nextAt = useRef(Date.now() + config.interval * 60000),
    lastAuto = useRef(0);
  const live = useRef();
  const [pose, setPose] = useState({});
  const [ready, setReady] = useState(false);
  const [reaction, setReaction] = useState(null);
  const [question, setQuestion] = useState('');
  const [bubble, setBubble] = useState('Нажми на меня или перетащи. Правый клик — танец.');
  const pointer = useRef(null);
  const order = useRef(0);
  const timer = useRef(null);
  function show(text, ms) {
    clearTimeout(timer.current);
    setQuestion('');
    setBubble(text);
    timer.current = setTimeout(() => {
      setBubble('');
      setQuestion('');
    }, ms);
  }
  function react(name, automatic = false) {
    if (!automatic) activeAt.current = Date.now();
    const [text, duration] = reactions[name];
    setReaction({ name, duration, start: performance.now() / 1000, automatic });
    show(text, duration * 1000);
    api.motion(['dance', 'sleep'].includes(name) ? name : 'react');
  }
  useEffect(() => {
    if (gesture) react(gesture.name);
  }, [gesture]);
  useEffect(() => {
    if (config.emotions && expression && expression.start + expression.duration > performance.now() / 1000)
      setReaction(expression);
  }, [expression, config.emotions]);
  function cancelAutomatic() {
    if (!reaction?.automatic) return;
    setReaction(null);
    if (question || bubble === reactions[reaction.name][0]) show('', 0);
  }
  useEffect(() => {
    if (!canInitiate(prefs, config) || busy || mic.enabled || mic.speaking) cancelAutomatic();
  }, [prefs, busy, mic.enabled, mic.speaking]);
  const canvas = useAvatar(true, {
    character: config,
    walking: true,
    pose,
    reaction: reduced && (reaction?.automatic || reaction?.label) ? null : reaction,
    mood: reaction?.mood && performance.now() / 1000 < reaction.start + reaction.duration ? reaction.mood : 0,
    busy,
    speaking: mic.speaking,
    listening: mic.listening,
    onReady: () => setReady(true),
    onFail: () => restore('Для прогулки нужен WebGL. Не удалось загрузить 3D-модель.'),
  });
  live.current = (event) => {
    if (event === 'music-stop') {
      if (reaction?.name === 'dance') cancelAutomatic();
      return;
    }
    const now = Date.now();
    if (
      mic.enabled ||
      busy ||
      mic.speaking ||
      pointer.current ||
      pose.paused ||
      !canInitiate(prefs, config)
    )
      return;
    if (event === 'prompt') {
      if (!config.interval || now < nextAt.current || now - activeAt.current < 30000) return;
      nextAt.current = now + config.interval * 60000;
      react('curious', true);
      const line = conversationStarter(config, order.current++);
      show(line, 15000);
      setQuestion(line);
    } else {
      if (question || now - lastAuto.current < 5500 || now - activeAt.current < 3500) return;
      if (event === 'music' && config.music && now - lastSong.current >= pace.music * 1000) {
        lastSong.current = now;
        react('dance', true);
      }
      else if (now - lastAuto.current < pace.idle * 1000) return;
      else if (event === 'idle') react(idleReaction(config, (now - activeAt.current) / 1000), true);
      else if (event === 'apps' && config.apps) react('joy', true);
      else return;
    }
    lastAuto.current = now;
  };
  useEffect(() => {
    nextAt.current = Date.now() + config.interval * 60000;
    const channel = new BroadcastChannel('chinazes:character');
    channel.onmessage = (e) => live.current(e.data);
    const pulse = setInterval(() => live.current('prompt'), 10000);
    return () => {
      channel.close();
      clearInterval(pulse);
    };
  }, [config.interval]);
  useEffect(() => {
    if (pose.over || busy || mic.enabled || mic.speaking) {
      activeAt.current = Date.now();
      setReaction((r) => (r?.name === 'sleep' ? null : r));
    }
  }, [pose.over, busy, mic.enabled, mic.speaking]);
  useEffect(() => {
    timer.current = setTimeout(() => setBubble(''), 6000);
    const off = api.onPose((value) => {
      if (value.idle) {
        live.current('idle');
      } else setPose(value);
    });
    const drop = () => {
      pointer.current = null;
      api.motion('drop');
    };
    window.addEventListener('blur', drop);
    api
      .walk(true)
      .then(() => {
        if (config.ledge) api.motion('ledge');
      })
      .catch(() => restore('Не удалось запустить прогулку.'));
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
    ? voiceStatus(mic, busy)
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
          {question && answer && !mic.enabled ? (
            <button onClick={() => answer(question)}>Ответить</button>
          ) : (
            <button onClick={() => restore()}>Чат</button>
          )}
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
