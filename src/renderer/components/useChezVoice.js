import { useEffect, useRef, useState } from 'react';
import { listen, say } from './chezSpeech.js';

export function useChezVoice({ open, busy, configuring, send, setNotice, profile }) {
  const [prefs, setPrefs] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const voiceKey = profile.id === 'chez' ? 'chez:voice' : 'chez:voice:' + profile.id;
  const [voice, setVoice] = useState(() => localStorage.getItem(voiceKey) === 'yes');
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [turn, setTurn] = useState(0);
  const [partial, setPartial] = useState('');
  const active = useRef(false);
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
    if (active.current) api.claim(false).catch(() => {});
    active.current = false;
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

  // A voice session is half-duplex: close the input during inference and playback.
  useEffect(() => {
    if (!open || configuring || !enabled || busy || speaking) return;
    const timer = setTimeout(() => {
      if (!active.current) return;
      capture.current = listen({
        ready: () => setListening(true),
        partial: setPartial,
        result: (phrase) => {
          setListening(false);
          setPartial('');
          if (active.current) {
            setTurn((n) => n + 1);
            latest.current.send(phrase);
          }
        },
        failed: (message) => {
          stop();
          setNotice(message);
        },
      });
    }, 350);
    return () => {
      clearTimeout(timer);
      capture.current?.();
      capture.current = null;
      setListening(false);
      setPartial('');
    };
  }, [open, enabled, busy, speaking, configuring, turn]);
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
    stop,
    toggle,
    speak,
    demoVoice,
    toggleVoice,
  };
}
