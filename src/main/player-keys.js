const keys = {MediaPlayPause:'toggle', MediaNextTrack:'next', MediaPreviousTrack:'prev'};

// Match the overlay's source priority, including a manual choice in a detached window.
function currentTrack(players, selection) {
  const sources = [];
  for (const {owner, sources:items, activeId, detached} of players.values()) {
    for (const item of items) {
      if (!item.track) continue;
      const source = {...item, owner, detached, primary:item.id === activeId};
      if (selection?.owner === owner && selection.id === item.id) return source;
      sources.push(source);
    }
  }
  const playing = sources.filter(item=>!item.track.paused && !item.muted);
  return playing.find(item=>!item.detached && item.primary) || playing[0] ||
    sources.find(item=>item.primary) || sources[0];
}

function mediaKeys(shortcuts, players, deliver, report) {
  const bound = [];
  let active = false;
  let selection = null;
  function press(key) {
    const source = currentTrack(players, selection);
    if (!source) return;
    const action = key === 'toggle' ? (source.track.paused ? 'play' : 'pause') : key;
    deliver(source.owner, {id:source.id, action});
  }
  function update(enabled) {
    if (selection && !players.get(selection.owner)?.sources.some(s=>s.id===selection.id && s.track)) selection = null;
    const wanted = !!enabled && !!currentTrack(players, selection);
    if (wanted === active) return;
    active = wanted;
    if (!active) {
      for (const key of bound.splice(0)) shortcuts.unregister(key);
      report('idle');
      return;
    }
    for (const [key, action] of Object.entries(keys)) {
      try {
        if (shortcuts.register(key, ()=>press(action))) bound.push(key);
      } catch {}
    }
    report(bound.length === Object.keys(keys).length ? 'ready' : 'busy');
  }
  return {update, select: value => {selection=value;}};
}

function playerCommand(input) {
  const {action, id} = input;
  if (typeof id !== 'string') return null;
  switch (action) {
    case 'select': case 'prev': case 'next': case 'pause': case 'play': case 'repeat': case 'shuffle':
      return {id, action};
    case 'seek':
      return Number.isFinite(input.time) && input.time >= 0 ? {id, action, time:input.time} : null;
    case 'volume':
      return Number.isFinite(input.value) && input.value >= 0 && input.value <= 1
        ? {id, action, value:input.value} : null;
    case 'queue':
      if (!Number.isSafeInteger(input.page) || typeof input.query !== 'string') return null;
      return {id, action, page:input.page, query:input.query.slice(0,80), target:'panel'};
    case 'choose':
      if (!Number.isSafeInteger(input.index) || input.index < 0 ||
          typeof input.title !== 'string' || typeof input.artist !== 'string') return null;
      return {id, action, index:input.index, title:input.title.slice(0,200), artist:input.artist.slice(0,200)};
    default: return null;
  }
}
module.exports = {mediaKeys, playerCommand};
