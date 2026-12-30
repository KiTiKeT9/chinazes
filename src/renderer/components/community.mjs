export const iconModes = {off:'Без анимации', float:'Волна', pulse:'Пульс'};
export const effects = {
  snow:'По сезону', flakes:'Снег', rain:'Дождь', stars:'Звёзды',
  petals:'Сакура', leaves:'Листья', glow:'Светлячки', off:'Выкл.',
};

export function catalog(data, sceneIds) {
  if (data?.format !== 'chinazes-gallery-1' || !Array.isArray(data.themes) ||
      !data.themes.length || data.themes.length > 48) throw Error('gallery');
  const label = s => typeof s === 'string' && s.trim() && s.length <= 36 && !/[\x00-\x1f<>\u202a-\u202e]/.test(s);
  const names = new Set();
  return data.themes.map(item=>{
    const {name,author,scene,effect,accent,opacity,radius,shade,density,speed,icons} = item;
    if (!label(name) || !label(author) || names.has(name) || !sceneIds.includes(scene) ||
        typeof effect !== 'string' || !Object.hasOwn(effects,effect) ||
        typeof icons !== 'string' || !Object.hasOwn(iconModes,icons) ||
        typeof accent !== 'string' || !/^#[a-f0-9]{6}$/i.test(accent)) throw Error('theme');
    for (const [value,min,max] of [[opacity,28,95],[radius,8,36],[shade,0,85],[density,10,100],[speed,25,200]]) {
      if (!Number.isInteger(value) || value<min || value>max) throw Error('range');
    }
    names.add(name);
    // Remote JSON supplies values only. All assets are bundled with the application.
    return {name,author,scene,effect,accent,opacity,radius,shade,density,speed,icons};
  });
}
export async function fetchCatalog(sceneIds, signal) {
  const response = await fetch('https://raw.githubusercontent.com/KiTiKeT9/chinazes/main/community/themes.json',
    {signal, credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer'});
  if (!response.ok || !response.body) throw Error('network');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let text='', bytes=0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes+=value.length;
    if (bytes>65536) { await reader.cancel(); throw Error('size'); }
    text+=decoder.decode(value,{stream:true});
  }
  return catalog(JSON.parse(text+decoder.decode()),sceneIds);
}
