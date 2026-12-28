// IDs survive a rename. Only the built-in catalog supplies the URL and provider.
const key = 'chinazes:accounts-v1';
export const originalService = id => id?.replace(/-acct-[a-f0-9]{32}$/, '');
export const supportsAccount = s => !!s?.partition && !s.custom && !s.account && !s.virtual;

export function accounts(catalog, storage = localStorage) {
  let records;
  try { records = JSON.parse(storage.getItem(key)); } catch {}
  if (!Array.isArray(records)) return [];
  const used = new Set(catalog.map(s => s.id));
  const result = [];
  for (const {id, label} of records.filter(Boolean)) {
    if (typeof id !== 'string' || typeof label !== 'string' || !label.trim() || used.has(id)) continue;
    const service = catalog.find(s => s.id === originalService(id));
    if (!supportsAccount(service)) continue;
    used.add(id);
    result.push({...service, id, account:service.id, label:label.trim().slice(0,32),
      name:service.name + ' · ' + label.trim().slice(0,32), partition:'persist:' + id});
  }
  return result;
}

export function editAccount(catalog, service, label, storage = localStorage) {
  const rows = accounts(catalog,storage);
  const base = service.account || service.id;
  if (!catalog.some(s => s.id === base && supportsAccount(s))) throw Error('Выбери приложение.');
  const id = service.account ? service.id : base+'-acct-'+crypto.randomUUID().replaceAll('-','');
  const next = rows.filter(r => r.id !== id).map(({id,label}) => ({id,label}));
  if (label !== null) {
    label = label.trim().slice(0,32);
    if (!label || rows.some(r => r.account === base && r.id !== id && r.label.toLowerCase() === label.toLowerCase()))
      throw Error('Дай аккаунту уникальное имя.');
    next.push({id,label});
  }
  storage.setItem(key,JSON.stringify(next));
  return id;
}
