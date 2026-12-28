// Profiles only override Chinazes services. Leave Windows and the game's own sound alone.
export function gameApps(ids, services, detached = new Map()) {
  if (!Array.isArray(ids)) return [];
  const allowed = new Set(services.filter(s => !s.virtual).map(s => s.id));
  return [...new Set(ids)].filter(id => allowed.has(id) && !detached.has(id)).slice(0,4);
}

export function gameTarget(value) {
  const {provider,model} = value || {};
  if (!['strata','ollama','lmstudio'].includes(provider) || typeof model !== 'string' ||
      !model.trim() || /(?:[:-]cloud$|^text-embedding-|[\r\n])/i.test(model)) return null;
  return {provider, model};
}

export function lightModels(ids=[]) {
  function size(id) {
    const m = id.match(/(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*([bm])(?:$|[^a-z0-9])/i);
    return m ? Number(m[1]) * (m[2].toLowerCase()==='b'?1000:1) : Infinity;
  }
  return ids.filter(model=>gameTarget({provider:'ollama',model})).sort((a,b)=>size(a)-size(b));
}

export function gameMix(settings, saved = {}) {
  const result = {};
  for (const [id, mix] of Object.entries(saved || {})) {
    if (Number.isFinite(mix?.volume) && mix.volume >= 0 && mix.volume <= 100)
      result[id] = {volume:mix.volume, muted:!!mix.muted};
  }
  for (const [id, volume] of Object.entries(settings?.volumes || {})) {
    if (Number.isFinite(volume) && volume >= 0 && volume <= 100)
      result[id] = {volume, muted:false};
  }
  return result;
}

export function applyProfile(prefs, profile) {
  if (!profile) return prefs;
  const mixer = {...prefs.mixer};
  for (const [id, mix] of Object.entries(profile.levels)) {
    const base = prefs.mixer[id];
    mixer[id] = {...mix, muted:!!(mix.muted || base?.muted || base?.volume === 0)};
  }
  Object.assign(mixer, profile.edits);
  return {...prefs, mixer, dnd:!!profile.quiet || prefs.dnd,
    gameQuiet:!!profile.quiet, gameMix:profile.temporary ? profile.name : ''};
}
