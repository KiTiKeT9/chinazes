import { useEffect, useRef, useState } from 'react';
import { songKey } from './chezReactions.mjs';
import { useAudio } from '../audio.js';
import { stepSkills, parseRecipe } from './studioPolicy.mjs';
import {running, formatTime} from './gameSessions.js';
import { getHub, mixFor, updateHub, updateService, useHub } from '../hub.js';
import { serviceOf, paneSlots } from '../panes.js';
import { layoutFor, planActions } from './assistantActions.mjs';

// Fixed extraction code. No prompt, model output or page text is interpolated.
function pageText(selectionOnly) {
  const selection = window.getSelection();
  if (selectionOnly && (!selection?.rangeCount || selection.isCollapsed)) return '';
  const root = document.body;
  if (!root) return '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = selectionOnly && selection.getRangeAt(0);
  let text = '',
    node,
    count = 0;
  while ((node = walker.nextNode()) && text.length <= 12000 && count++ < 30000) {
    const el = node.parentElement;
    if (!el || !node.textContent.trim() || (range && !range.intersectsNode(node))) continue;
    if (
      el.closest(
        'script,style,noscript,template,form,input,textarea,select,option,[contenteditable],[role="textbox"],[hidden],[aria-hidden="true"]',
      )
    )
      continue;
    if (
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
      !el.getClientRects().length
    )
      continue;
    const from = range && range.startContainer === node ? range.startOffset : 0;
    const to = range && range.endContainer === node ? range.endOffset : node.length;
    text += node.textContent.slice(from, to).trim() + '\n';
  }
  return text.trim().slice(0, 12001);
}
const scripts = {
  text: '(' + pageText.toString() + ')(false)',
  selection: '(' + pageText.toString() + ')(true)',
};
function visible(state) {
  const { panes, focus, services, axis, views } = state;
  const slots = focus ? [focus] : paneSlots(panes);
  return slots.flatMap((slot, i) => {
    const svc = services.find((s) => s.id === serviceOf(slot));
    const view = views.current[slot];
    if (!view?.isConnected || !svc || svc.virtual) return [];
    const side =
      slots.length === 1
        ? ''
        : slots.length > 2
          ? 'Панель ' + (i + 1) + ' · '
          : (axis === 'row' ? ['Слева', 'Справа'] : ['Сверху', 'Снизу'])[i] + ' · ';
    try {
      const url = new URL(view.getURL());
      if (!['http:', 'https:'].includes(url.protocol)) return [];
      return [
        { slot, view, id: view.getWebContentsId(), label: side + svc.name, host: url.host, url: url.href },
      ];
    } catch {
      return [];
    }
  });
}
async function capture(source, mode, current) {
  const { view, id, label, host } = source;
  let data;
  if (mode === 'image') {
    let image = await view.capturePage();
    if (image.isEmpty()) throw Error('Не удалось получить снимок. Дождись загрузки страницы.');
    const { width, height } = image.getSize();
    if (Math.max(width, height) > 1440)
      image = image.resize(width > height ? { width: 1440 } : { height: 1440 });
    data = { image: image.toDataURL() };
  } else {
    if (!Object.hasOwn(scripts, mode)) throw Error('Неизвестный режим.');
    const text = await view.executeJavaScript(scripts[mode]);
    if (typeof text !== 'string' || !text.trim())
      throw Error(
        mode === 'selection'
          ? 'Сначала выдели текст на странице.'
          : 'Не удалось извлечь текст. Попробуй снимок.',
      );
    data = { text: text.slice(0, 12000), truncated: text.length > 12000 };
  }
  if (
    !visible(current.current).some(
      (v) => v.id === id && v.view === view && v.url === source.url && v.label === label,
    )
  )
    throw Error('Вкладка изменилась. Выбери её заново.');
  return { label, host, ...data };
}

async function apply(steps, state) {
  const { panes, axis, applyLayout, ratio, dispatch, detached, setFocus } = state;
  for (const s of steps)
    if (s.kind === 'open' && detached.current.has(s.id))
      throw Error('Верни откреплённую панель в главное окно.');
  const layout = layoutFor(panes, steps, axis, serviceOf);
  const patch = {};
  for (const s of steps) {
    if (s.kind === 'mix') {
      patch.mixer ||= { ...getHub().mixer };
      patch.mixer[s.id] = { volume: 100, muted: false, ...patch.mixer[s.id], ...s.patch };
    }
    if (s.kind === 'dnd') {
      patch.dnd = s.value;
      patch.dndUntil = s.ms ? Date.now() + s.ms : 0;
    }
    if (s.kind === 'timer') patch.timerAt = s.ms ? Date.now() + s.ms : 0;
  }
  if (patch.mixer && getHub().gameMix) {
    for (const s of steps) if (s.kind==='mix') updateService('mixer',s.id,patch.mixer[s.id]);
    delete patch.mixer;
  }
  if (Object.keys(patch).length && !updateHub(patch)) throw Error('Не удалось сохранить настройки.');
  if (steps.some((s) => ['open', 'layout', 'swap'].includes(s.kind))) {
    setFocus(null);
    state.showApp?.();
    const pair = steps.filter((s) => s.kind === 'open').length === 2;
    applyLayout(layout.axis, steps.find((s) => s.ratio)?.ratio ?? (pair ? 0.5 : ratio));
    dispatch({
      type: 'workspace',
      slots: steps.some((s) => s.kind === 'open') ? layout.slots : [...layout.slots, ...(panes.extra || [])],
    });
  }
  for (const s of steps)
    if (s.kind === 'note') {
      try {
        await window.chinazes.notes.add({ text: s.value });
        window.dispatchEvent(new Event('chinazes:notes-changed'));
      } catch {
        throw Error(
          'Не удалось сохранить заметку.' + (steps.length > 1 ? ' Остальные действия уже применены.' : ''),
        );
      }
    }
}

export function useAssistantHub(state) {
  const audio = useAudio();
  const { mixer, streamer, dnd } = useHub();
  const [song, setSong] = useState('');
  const signals = useRef(null);
  useEffect(() => {
    const channel = new BroadcastChannel('chinazes:character');
    signals.current = channel;
    return () => channel.close();
  }, []);
  const appKey = paneSlots(state.panes).map(serviceOf).join(',');
  useEffect(() => {
    if (appKey) signals.current.postMessage('apps');
  }, [appKey]);
  useEffect(() => {
    const selected = ({detail}) => {
      const id = serviceOf(detail?.serviceId);
      setSong(!streamer && !dnd && id ? songKey(id, detail.state, mixFor(id), audio) : '');
    };
    window.addEventListener('chinazes-selected-media', selected);
    window.dispatchEvent(new Event('chinazes:media-request'));
    return () => window.removeEventListener('chinazes-selected-media', selected);
  }, [audio, mixer, streamer, dnd]);
  useEffect(() => {
    if (!song) {
      signals.current.postMessage('music-stop');
      return;
    }
    // Ignore rapid track skips and wait for the player to settle its metadata.
    const timer = setTimeout(() => signals.current.postMessage('music'), 850);
    return () => clearTimeout(timer);
  }, [song]);
  const current = useRef(state);
  current.current = state;
  const pending = useRef(new Map());
  async function request({ type, intent, items, mode, text, launch, token }, client = 'main') {
    const state = current.current;
    if (type === 'music') {
      const detail={intent,answer:'В главном окне пока нет активного плеера.'};
      window.dispatchEvent(new CustomEvent('chinazes:music-command',{detail}));
      return detail.answer;
    }
    if (type === 'game') {
      const live=running();
      if (live) return {name:live.name, status:'Идёт сеанс «'+live.name+'». Время в игре — '+formatTime(Date.now()-live.start)+'.'};
      const names=await window.chinazes.apps?.playing?.().catch(()=>[]) || [];
      if (names.length===1) return {name:names[0],status:'Steam сообщает, что запущена игра «'+names[0]+'».'};
      return {status:names.length ? 'Запущено несколько игр. Уточни название. '+names.join(', ') :
        'Активный сеанс не найден. Запусти игру с профилем из библиотеки Chinazes или укажи название в вопросе.'};
    }
    if (type === 'list') return visible(state).map(({ id, label, host }) => ({ id, label, host }));
    if (type === 'capture') {
      if (!Array.isArray(items) || !items.length || items.length > 2) throw Error('Выбери вкладку.');
      const available = visible(state);
      const chosen = items.map((item) =>
        available.find((v) => v.id === item.id && v.label === item.label && v.host === item.host),
      );
      if (chosen.some((v) => !v)) throw Error('Вкладка изменилась. Обнови список.');
      return Promise.all(chosen.map((v) => capture(v, mode, current)));
    }
    if (type === 'scenario') {
      const recipe = parseRecipe(text);
      let panes = state.panes,
        axis = state.axis,
        actions = 0;
      return recipe.steps.map((line) => {
        const steps = planActions(line, state.services, launch);
        if (!steps?.length) throw Error('В сценарии можно открывать только включённые вкладки.');
        actions += steps.length;
        if (actions > 8) throw Error('В сценарии допускается до восьми действий суммарно.');
        const layout = layoutFor(panes, steps, axis, serviceOf);
        panes = { ...panes, left: layout.slots[0], right: layout.slots[1] };
        axis = layout.axis;
        return {
          line,
          labels: steps.map((s) => s.label),
          required: stepSkills(steps),
          spec: JSON.stringify(steps),
        };
      });
    }
    if (type === 'plan') {
      const steps = planActions(text, state.services, launch);
      if (!steps) return null;
      layoutFor(state.panes, steps, state.axis, serviceOf);
      const labels = steps.map((s) => s.label);
      if (getHub().timerAt > Date.now() && steps.some((s) => s.kind === 'timer' && s.ms))
        labels.push('Текущий таймер будет заменён.');
      const key = crypto.randomUUID();
      pending.current.set(client, {
        key,
        text,
        launch,
        steps,
        panes: state.panes,
        axis: state.axis,
        timerAt: getHub().timerAt,
        expires: Date.now() + 120000,
      });
      return { token: key, labels, required: stepSkills(steps), spec: JSON.stringify(steps) };
    }
    if (type === 'apply') {
      const plan = pending.current.get(client);
      pending.current.delete(client);
      if (
        !plan ||
        plan.key !== token ||
        Date.now() > plan.expires ||
        state.panes !== plan.panes ||
        state.axis !== plan.axis ||
        (plan.steps.some((s) => s.kind === 'timer') && getHub().timerAt !== plan.timerAt) ||
        JSON.stringify(planActions(plan.text, state.services, launch && plan.launch)) !==
          JSON.stringify(plan.steps)
      )
        throw Error('План устарел. Повтори команду.');
      return apply(plan.steps, state);
    }
    throw Error('Неизвестное действие.');
  }
  useEffect(
    () =>
      window.chinazes.chez.onHubRequest(async ({ key, data }) => {
        try {
          window.chinazes.chez.hubResult(key, { value: await request(data, 'desktop') });
        } catch (e) {
          window.chinazes.chez.hubResult(key, { error: e.message });
        }
      }),
    [],
  );
  return {request, music: !!song, inCall: audio.calls.length > 0};
}

export async function desktopHub(data) {
  const result = await window.chinazes.chez.hubRequest(data);
  if (result.error) throw Error(result.error);
  return result.value;
}
