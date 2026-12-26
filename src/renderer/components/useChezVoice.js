import { useEffect, useRef, useState } from 'react';
import { listen, say, voiceFor, expressionFor } from './chezSpeech.js';
import { wakeInput, isStop } from './voicePolicy.mjs';
import { duckForAssistant } from '../audio.js';

export function useChezVoice({ open, busy, configuring, send, setNotice, profile }) {
  const [prefs, setPrefs] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const voiceKey = profile.id === 'chez' ? 'chez:voice' : 'chez:voice:' + profile.id;
  const [voice, setVoice] = useState(() => localStorage.getItem(voiceKey) === 'yes');
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [turn, setTurn] = useState(0);
  const [partial, setPartial] = useState('');
  const [armed, setArmed] = useState(0);
  const wake = profile.wake || '';
  const interrupt = !!profile.interrupt;
  const gateUntil = useRef(0);
  function resetGate() {
    gateUntil.current = 0;
    setArmed(0);
  }
  const active = useRef(false);
  const session = useRef(0);
  const currentSession = session.current;
  const output = useRef(null);
  const capture = useRef(null);
  const latest = useRef({});
  latest.current = { open, send, voice, configuring };
  const api = window.chinazes.chez;

  function stopOutput() {
    output.current?.();
    output.current = null;
    setSpeaking(false);
  }
  function stop() {
    if (active.current) {
      session.current++;
      api.claim(false).catch(() => {});
    }
    active.current = false;
    resetGate();
    capture.current?.();
    stopOutput();
    setEnabled(false);
    setListening(false);
    setPartial('');
  }
  function toggle() {
    if (active.current) {
      stop();
      return;
    }
    if (!latest.current.open || latest.current.configuring) return;
    setNotice('');
    stopOutput();
    active.current = true;
    setVoice(true);
    setEnabled(true);
    api.claim(true).catch(() => {
      stop();
      setNotice('Не удалось начать голосовой разговор.');
    });
  }
  function speak(text, demo = false) {
    // Ignore late responses after the user ended a voice session.
    if (!demo && currentSession !== session.current) return;
    if (!latest.current.open || (!demo && !latest.current.voice) || latest.current.configuring) return;
    stopOutput();
    setSpeaking(true);
    output.current = say(
      text,
      (error) => {
        setSpeaking(false);
        if (error) setNotice(error);
      },
      profile.rate,
      voiceFor(profile),
      profile.engine,
      {expression:expressionFor(profile)},
    );
  }
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const unbindMic = api.onMic((action) => (action === 'off' ? stop() : toggle()));
    const unbindSettings = api.onPreferences((values) => {
      setPrefs(values);
      setNotice('');
    });
    api
      .panel(true)
      .then((values) => {
        if (cancelled) return;
        setPrefs(values);
        if (!values.bound) setNotice('Клавиша занята. Назначь другую в настройках Чез.');
      })
      .catch(() => {
        if (!cancelled) setNotice('Настройки Чез недоступны.');
      });
    return () => {
      cancelled = true;
      unbindMic();
      unbindSettings();
      stop();
      api.panel(false).catch(() => {});
    };
  }, [open]);
  useEffect(() => {
    if (configuring) stop();
  }, [configuring]);
  useEffect(() => {
    if (active.current) stop();
  }, [profile.provider, profile.model]);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(resetGate, Math.max(0, gateUntil.current - Date.now()));
    return () => clearTimeout(timer);
  }, [armed, turn]);
  const duck =
    profile.duckVoice !== false && (speaking || (enabled && (!wake || !!armed || busy || !!partial)));
  useEffect(() => {
    if (open && duck) return duckForAssistant();
  }, [open, duck]);
  // During speech the recognizer only accepts a stop command. Never pass
  // other speech (including the assistant's own audio) to the conversation.
  useEffect(() => {
    if (!open || configuring || !enabled || busy || (speaking && !interrupt)) return;
    const timer = setTimeout(
      () => {
        if (!active.current) return;
        capture.current = listen({
          ready: () => setListening(!speaking),
          grammar: speaking
            ? ['стоп', 'замолчи', 'хватит', ...(wake ? [wake + ' стоп'] : []), '[unk]']
            : undefined,
          pause: speaking ? 0 : profile.pauseMs || 0,
          partial: (line) => {
            if (speaking) {
              if (isStop(line, wake)) {
                capture.current?.();
                stopOutput();
              }
              return;
            }
            setPartial(wakeInput(line, wake, Date.now() < gateUntil.current) || '');
          },
          result: (phrase) => {
            if (!active.current) return;
            if (speaking) {
              if (!isStop(phrase, wake)) return false;
              stopOutput();
              return;
            }
            const accepted = wakeInput(phrase, wake, Date.now() < gateUntil.current);
            if (accepted === null) return false;
            if (!accepted) {
              gateUntil.current = Date.now() + 10000;
              setArmed(gateUntil.current);
              return false;
            }
            resetGate();
            setListening(false);
            setPartial('');
            if (active.current) {
              setTurn((n) => n + 1);
              latest.current.send(accepted);
            }
          },
          failed: (message) => {
            stop();
            setNotice(message);
          },
        });
      },
      speaking ? 50 : 280,
    );
    return () => {
      clearTimeout(timer);
      capture.current?.();
      capture.current = null;
      setListening(false);
      setPartial('');
    };
  }, [open, enabled, busy, speaking, configuring, turn, interrupt, wake, profile.pauseMs]);
  useEffect(() => {
    resetGate();
  }, [wake]);
  function demoVoice() {
    if (speaking) {
      stopOutput();
      return;
    }
    if (!active.current) speak('Привет! Я ' + profile.name + '. Как тебе мой голос?', true);
  }
  function toggleVoice() {
    if (voice) stopOutput();
    localStorage.setItem(voiceKey, voice ? 'no' : 'yes');
    setVoice(!voice);
  }
  return {
    prefs,
    enabled,
    voice,
    speaking,
    listening,
    partial,
    armed,
    wake,
    interrupt,
    stopOutput,
    stop,
    toggle,
    speak,
    demoVoice,
    toggleVoice,
  };
}
