import React, { useEffect, useRef, useState } from 'react';
import { createBlink, voiceShape } from './chezFace.mjs';
import sheet from '../chez.png';
import { lowPower, useHub } from '../hub.js';
import { canInitiate, expressions, rhythm } from './chezReactions.mjs';
import { defaults } from './character.mjs';

export function useAvatar(three, values) {
  const canvas = useRef(null);
  const state = useRef(values);
  state.current = values;
  useEffect(() => {
    if (!three) return;
    let disposed = false,
      release;
    const fail = () => {
      if (!disposed) state.current.onFail();
    };
    import('./chezScene.js')
      .then((module) => {
        if (!disposed) release = module.mount(canvas.current, state, fail);
      })
      .catch(fail);
    return () => {
      disposed = true;
      release?.();
    };
  }, [three, values.character?.model, values.character?.outfit, values.character?.accessory]);
  return canvas;
}

function Portrait() {
  const portrait = useRef(null);
  useEffect(() => {
    const blink = createBlink();
    const el = portrait.current;
    let frame, last = 0;
    function draw(ms) {
      frame = requestAnimationFrame(draw);
      if (document.hidden || (lowPower() && ms - last < 50)) return;
      last = ms;
      const [jaw] = voiceShape();
      el.style.setProperty('--lids', blink(ms / 1000).toFixed(2));
      el.style.setProperty('--lips', Math.min(1, jaw * 1.6).toFixed(2));
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={portrait} className="chez-face" style={{ backgroundImage: 'url(' + sheet + ')' }} />;
}

export const modelKey = (id) => (id === 'chez' ? 'chez:3d' : 'chez:3d:' + id);
export default function Chez({ speaking, busy, listening, desktop, character = defaults, expression,
  quietInteraction, profileId = 'chez' }) {
  const [three, setThree] = useState(
    () => location.search === '?portrait=1' || localStorage.getItem(modelKey(profileId)) === 'yes'
  );
  const [failed, setFailed] = useState(false);
  const [reaction, setReaction] = useState(null);
  const prefs = useHub();
  const lastMusic = useRef(-Infinity);
  const receive = useRef(null);
  const blocked = quietInteraction || speaking || listening || busy || !character.music;
  const reduced = lowPower() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stopMusic = () => setReaction(r => r?.name === 'dance' ? null : r);
  receive.current = event => {
    if (event === 'music-stop') return stopMusic();
    if (event !== 'music' || blocked || reaction || document.hidden || !canInitiate(prefs, character)) return;
    const now = performance.now();
    if (now - lastMusic.current < rhythm(prefs).music * 1000) return;
    lastMusic.current = now;
    setReaction({ name: 'dance', ...expressions.dance, start: now / 1000 });
  };
  useEffect(() => {
    const channel = new BroadcastChannel('chinazes:character');
    channel.onmessage = e => receive.current(e.data);
    return () => channel.close();
  }, []);
  useEffect(() => {
    if (blocked || !canInitiate(prefs, character)) stopMusic();
  }, [blocked, prefs, character.quietStart, character.quietEnd]);
  useEffect(() => {
    if (character.emotions && expression && expression.start + expression.duration > performance.now() / 1000)
      setReaction(expression);
  }, [expression, character.emotions]);
  useEffect(() => {
    if (!reaction) return;
    const remaining = (reaction.start + reaction.duration) * 1000 - performance.now();
    const timer = setTimeout(() => setReaction(null), remaining);
    return () => clearTimeout(timer);
  }, [reaction]);
  const mood = reaction?.mood || 0;
  const canvas = useAvatar(three, {
    mood,
    character,
    speaking,
    busy,
    listening,
    reaction: reduced && !reaction?.manual ? null : reaction,
    onFail: () => {
      setFailed(true);
      setThree(false);
    },
  });
  useEffect(() => {
    localStorage.setItem(modelKey(profileId), three ? 'yes' : 'no');
  }, [three, profileId]);
  return (
    <section className="chez" data-mood={reduced ? 0 : mood} data-reaction={reaction?.name} data-still={reduced || undefined}>
      {three ? (
        <canvas
          ref={canvas}
          title="Потяни, чтобы повернуть. Колесо — масштаб. Двойной щелчок — портрет или полный рост."
          aria-label={character?.model === 'orbit' ? 'Орби в 3D' : 'Чез в 3D'}
        />
      ) : (
        <Portrait />
      )}
      {reaction?.name === 'dance' && !reduced && <div className="chez-notes" aria-hidden="true"><i>♫</i><i>♪</i><i>♪</i></div>}
      <span>
        {failed
          ? '3D недоступно'
          : listening
            ? 'Слушаю…'
            : speaking
              ? 'Говорю'
              : busy
                ? 'Думаю…'
                : reaction?.label || (three
                  ? 'Потяни для поворота'
                  : desktop
                    ? 'На рабочем столе'
                    : 'Я здесь')}
      </span>
      {three && (
        <button
          className="ai-chip chez-wave"
          onClick={() => setReaction({ name: 'wave', ...expressions.wave, manual: true, start: performance.now() / 1000 })}
        >
          Помаши
        </button>
      )}
      <button
        className="ai-chip"
        onClick={() => {
          setFailed(false);
          setThree(!three);
        }}
      >
        {three ? 'Включить 2D' : 'Включить 3D'}
      </button>
    </section>
  );
}
