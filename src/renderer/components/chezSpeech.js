import { speechChunks } from './spokenText.mjs';
import { phraseTone } from './voicePolicy.mjs';
import { mouthAt, trackVoice } from './chezFace.mjs';
// One local decoder per renderer. The microphone exists only while capturing a turn.
let loading, unload;
function getModel() {
  clearTimeout(unload);
  if (!loading)
    loading = import('vosk-browser')
      .then(
        ({ Model }) =>
          new Promise((resolve, reject) => {
            const url = new URL('./speech/ru-0.4.tar.gz', document.baseURI);
            const model = new Model(url.href, -2);
            const timer = setTimeout(fail, 45000);
            function fail() {
              clearTimeout(timer);
              if (model.ready) return;
              model.terminate();
              reject(new Error('Не удалось загрузить локальную модель речи.'));
            }
            model.on('load', ({ result }) => {
              clearTimeout(timer);
              if (result) resolve(model);
              else fail();
            });
            model.on('error', fail);
          })
      )
      .catch((error) => {
        loading = null;
        throw error;
      });
  return loading;
}

export function listen({ ready, partial, result, failed, pause = 0, grammar }) {
  let pending = '',
    flush;
  let stopped = false,
    recognizer,
    ctx,
    stream,
    node,
    source;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(flush);
    stream?.getTracks().forEach((track) => track.stop());
    source?.disconnect();
    node?.disconnect();
    node?.port.close();
    recognizer?.remove();
    ctx?.close().catch(() => {});
    unload = setTimeout(() => {
      loading?.then((model) => model.terminate()).catch(() => {});
      loading = null;
    }, 90000);
  }
  function error(err) {
    if (stopped) return;
    stop();
    failed(
      err?.name === 'NotAllowedError'
        ? 'Проверь разрешение на микрофон в Windows.'
        : err?.name === 'NotFoundError'
          ? 'Микрофон не найден.'
          : err?.message || 'Не удалось включить распознавание речи.'
    );
  }
  async function begin() {
    const model = await getModel();
    if (stopped) return;
    const media = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      video: false,
    });
    if (stopped) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = media;
    stream.getAudioTracks()[0].onended = () => error(new Error('Микрофон отключён.'));
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule(new URL('./speech/pcm.js', document.baseURI));
    if (stopped) return;
    await ctx.resume();
    if (stopped) return;
    recognizer = new model.KaldiRecognizer(ctx.sampleRate, grammar && JSON.stringify(grammar));
    recognizer.on('error', error);
    recognizer.on('partialresult', (msg) => {
      if (stopped) return;
      const current = msg.result.partial;
      if (pending && current) {
        clearTimeout(flush);
        flush = setTimeout(commit, 8000);
      }
      partial([pending, current].filter(Boolean).join(' '));
    });
    function commit() {
      if (stopped || !pending) return;
      const phrase = pending;
      pending = '';
      if (result(phrase) !== false) stop();
      else if (!stopped) partial('');
    }
    recognizer.on('result', (msg) => {
      const phrase = msg.result.text?.trim();
      if (!phrase || stopped) return;
      pending = [pending, phrase].filter(Boolean).join(' ');
      clearTimeout(flush);
      if (pause) flush = setTimeout(commit, pause);
      else commit();
    });
    node = new AudioWorkletNode(ctx, 'chez-pcm');
    node.port.onmessage = (e) => {
      if (!stopped) recognizer.acceptWaveformFloat(e.data, ctx.sampleRate);
    };
    node.onprocessorerror = () => error(new Error('Ошибка обработки звука.'));
    source = ctx.createMediaStreamSource(stream);
    source.connect(node).connect(ctx.destination);
    ready();
  }
  begin().catch(error);
  return stop;
}

function playNative(ctx, data, next, rate) {
  const pcm = atob(data.pcm);
  const sampleRate=data.sampleRate||16000;
  const buffer = ctx.createBuffer(1, pcm.length / 2, sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; ++i) {
    const n = pcm.charCodeAt(2 * i) | (pcm.charCodeAt(2 * i + 1) << 8);
    samples[i] = ((n << 16) >> 16) / 32768;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(ctx.destination);
  source.onended = next;
  const start = ctx.currentTime;
  source.start(start);
  trackVoice(() => {
    const time = Math.max(0, (ctx.getOutputTimestamp?.().contextTime ?? ctx.currentTime) - start) * rate;
    const frame = Math.floor(time * sampleRate);
    let sum = 0;
    for (let i = frame; i < Math.min(frame + 480, samples.length); i += 4) sum += samples[i] * samples[i];
    const power = Math.sqrt(sum / 120);
    const [open, width] = data.cues.length ? mouthAt(data.cues, time * 1000 + 22) : [power * 6, 1];
    return [Math.min(1, open) * Math.min(1, power * 95), width];
  });
  return () => {
    source.onended = null;
    source.stop();
    source.disconnect();
  };
}

// Fallback for non-Windows systems or Windows installations without a Russian SAPI voice.
function playBrowser(text, next, error, rate, voice) {
  const synth = window.speechSynthesis;
  if (!synth) return error();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = 'ru-RU';
  const tone = phraseTone(text);
  speech.pitch = tone.pitch;
  speech.rate = rate * tone.pace;
  const voices = synth.getVoices().filter((v) => v.localService && /^ru/i.test(v.lang));
  if (!voices.length) return error();
  speech.voice =
    voices.find((v) => v.name === voice) || voices.find((v) => /irina|ирина/i.test(v.name)) || voices[0];
  const follow = (index) => {
    const start = performance.now();
    const cues = Array.from(text.slice(index).toLowerCase(), (c, i) => ({
      ms: i * 70,
      id: /[мбпmbp]/.test(c)
        ? 21
        : /[оёоуoуuyю]/.test(c)
          ? 8
          : /[аяаa]/.test(c)
            ? 2
            : /[иеыэei]/.test(c)
              ? 4
              : /[a-zа-я]/.test(c)
                ? 19
                : 0,
    }));
    cues.push({ ms: cues.length * 70, id: 0 });
    trackVoice(() => mouthAt(cues, (performance.now() - start) * speech.rate));
  };
  speech.onstart = () => follow(0);
  speech.onboundary = (e) => follow(e.charIndex);
  speech.onend = next;
  speech.onerror = error;
  synth.speak(speech);
  return () => {
    speech.onend = speech.onerror = speech.onstart = speech.onboundary = null;
    synth.cancel();
  };
}

export function voiceFor(profile){
  if(profile.engine==='silero')return profile.sileroVoice||'baya';
  return profile.engine==='browser'?profile.browserVoice:profile.engine==='piper'?(profile.piperVoice||'irina'):
    profile.engine==='speechkit'?(profile.speechkitVoice||'marina'):profile.voiceName;
}
export function expressionFor(profile) {
  return profile.engine==='silero'?{mood:profile.sileroMood||'auto',strength:profile.sileroStrength??65}:undefined;
}
export function say(text, done, rate = 1, voice = '', engine = 'auto', {expression,preview=false,onPlayback}={}) {
  const chunks = speechChunks(text,210,engine==='silero');
  const neural=engine==='silero'||engine==='piper'||engine==='speechkit';
  const api = window.chinazes.chez;
  let stopped = false,
    cancel,
    ctx,
    timer,
    pending;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    trackVoice(null);
    cancel?.();
    if (pending) api.cancelSpeech().catch(() => {});
    ctx?.close().catch(() => {});
  }
  function finish(message) {
    if (stopped) return;
    stop();
    done(message);
  }
  const failed = () => finish(engine==='speechkit'?'SpeechKit не ответил. Проверь API-ключ, доступ к синтезу и подключение.':
    engine==='silero'?'Не удалось озвучить ответ. Проверь пакет Silero в профиле.':
    engine==='piper'?'Не удалось озвучить ответ. Проверь установку голоса Piper в профиле.':
    'Не удалось озвучить ответ. Проверь синтезатор и русский голос в профиле.');
  const prepare=()=>engine==='browser'?null:(preview?api.previewVoice(voice,engine,rate,expression)
    :api.synthesize(chunks[0],voice,engine,rate,expression)).catch(()=>null);
  async function next() {
    if (stopped) return;
    trackVoice(null);
    clearTimeout(timer);
    if (!chunks.length) return finish();
    timer = setTimeout(failed, 65000);
    const data = await (pending ||= prepare());
    if (stopped) return;
    pending = null;
    const phrase = chunks.shift();
    const advance = () => {
      clearTimeout(timer);
      trackVoice(null);
      if (stopped || !chunks.length) return finish();
      timer = setTimeout(() => next().catch(failed), phraseTone(phrase).pause);
    };
    if (data?.pcm) {
      try {
        ctx ||= new AudioContext();
        await ctx.resume();
        if (stopped) return;
        cancel = playNative(ctx, data, advance, neural?1:rate);
        onPlayback?.();
        if (chunks.length) pending = prepare();
        return;
      } catch {
        /* Let the platform's browser voice try this chunk. */
      }
    }
    if (engine === 'native'||neural) return failed();
    cancel = playBrowser(phrase, advance, failed, rate, voice);
  }
  next().catch(failed);
  return stop;
}
