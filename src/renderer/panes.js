// Keys identify mounted views, not their position on screen. A second copy
// shares the service partition but keeps its own tabs and navigation state.
export const serviceOf = (key) => key?.split('@')[0].replace(/:copy$/, '') || null;
export const initialPanes = (id) => ({ left: id, right: null, mounted: id ? [id] : [] });

export const paneSlots = (state) => [state.left, state.right, ...(state.extra || [])].filter(Boolean);
export function panesReducer(state, action) {
  const slots = paneSlots(state);
  const assign = (list, mounted = state.mounted) => {
    const [left = null, right = null, ...extra] = [...new Set(list.filter(Boolean))].slice(0, 4);
    return {
      left,
      right,
      ...(extra.length ? { extra } : {}),
      mounted: [...new Set([...mounted, left, right, ...extra].filter(Boolean))],
    };
  };
  if (action.type === 'return' && slots.length >= 2 && !slots.includes(action.slot)) {
    if (slots.length === 4) return assign(slots, [...state.mounted, action.slot]);
    const index = Number.isInteger(action.index) ? Math.max(0, action.index) : action.before ? 0 : slots.length;
    slots.splice(index, 0, action.slot);
    return assign(slots);
  }
  if(action.type==='exchange'){
    const a=slots.indexOf(action.first), b=slots.indexOf(action.second)
    if(a<0||b<0||a===b)return state
    ;[slots[a],slots[b]]=[slots[b],slots[a]]
    return assign(slots)
  }
  if (action.type === 'workspace') return assign(action.slots);
  if (action.type === 'closeAt' || (state.extra && action.type === 'detach')) {
    if (!slots.includes(action.slot) || slots.length === 1) return state;
    return assign(
      slots.filter((s) => s !== action.slot),
      state.mounted.filter((s) => s !== action.slot),
    );
  }
  if (action.type === 'visit') {
    if (slots.includes(action.slot)) return state;
    return assign([action.slot, ...slots.slice(1)]);
  }
  if (state.extra) {
    if (action.type === 'visible') {
      const kept = state.mounted.filter((k) => action.ids.includes(serviceOf(k)));
      if (kept.length === state.mounted.length) return state;
      const showing = slots.filter((k) => kept.includes(k));
      return assign(showing.length ? showing : [action.ids[0]], kept);
    }
    if (['place', 'open', 'split'].includes(action.type)) {
      const existing = slots.findIndex((s) => serviceOf(s) === action.id);
      if (action.type === 'split' && existing > 0)
        return panesReducer(state, { type: 'closeAt', slot: slots[existing] });
      const index =
        action.type === 'open' || action.before ? 0 : action.type === 'split' ? Math.min(3, slots.length) : 1;
      if (existing >= 0) {
        if (action.type === 'split' || existing === index) return state;
        [slots[existing], slots[index]] = [slots[index], slots[existing]];
      } else slots[index] = state.mounted.find((k) => serviceOf(k) === action.id) || action.id;
      return assign(slots);
    }
  }
  return basicLayout(state, action);
}

function basicLayout(state, action) {
  const { left, right, mounted } = state;
  const { id } = action;
  const without = (key) => mounted.filter((k) => k !== key);
  const add = (keys, key) => (keys.includes(key) ? keys : [...keys, key]);
  switch (action.type) {
    case 'place': {
      if (!left) return initialPanes(id);
      const before = action.before;
      const target = before ? left : right;
      const other = before ? right || left : left;
      if (right && serviceOf(target) === id) return state;
      if (right && serviceOf(other) === id) return { ...state, left: right, right: left };
      const key =
        mounted.find((k) => k !== other && serviceOf(k) === id) || (other === id ? id + ':copy' : id);
      return { left: before ? key : other, right: before ? other : key, mounted: add(mounted, key) };
    }
    case 'detach': {
      const key = action.slot;
      if (!right && key === left) return state;
      return {
        left: key === left ? right : left,
        right: key === right || key === left ? null : right,
        mounted: without(key),
      };
    }
    case 'return': {
      const key = action.slot;
      if (key === left || key === right) return state;
      if (!left) return { left: key, right: null, mounted: add(mounted, key) };
      if (right) return state;
      return {
        left: action.before ? key : left,
        right: action.before ? left : key,
        mounted: add(mounted, key),
      };
    }
    case 'visible': {
      const kept = mounted.filter((k) => action.ids.includes(serviceOf(k)));
      const r = kept.includes(right) ? right : null;
      if (kept.includes(left)) {
        if (kept.length === mounted.length) return state;
        return { left, right: r, mounted: kept };
      }
      const first = r || ((left || action.auto) && action.ids[0]) || null;
      if (!first) return mounted.length ? initialPanes(null) : state;
      const next = kept.find((k) => serviceOf(k) === serviceOf(first)) || first;
      return { left: next, right: null, mounted: add(kept, next) };
    }
    case 'swap':
      return right ? { ...state, left: right, right: left } : state;
    case 'closeLeft':
      return right ? { left: right, right: null, mounted: without(left) } : state;
    case 'closeRight':
      return right ? { left, right: null, mounted: without(right) } : state;
    case 'split': {
      if (!left) return initialPanes(id);
      if (serviceOf(right) === id) return { left, right: null, mounted: without(right) };
      const keys = without(right);
      const key =
        serviceOf(left) === id
          ? left === id
            ? id + ':copy'
            : id
          : keys.find((k) => serviceOf(k) === id) || id;
      return { left, right: key, mounted: add(keys, key) };
    }
    case 'open': {
      if (serviceOf(right) === id) return { ...state, left: right, right: left };
      if (serviceOf(left) === id) return state;
      const key = mounted.find((k) => serviceOf(k) === id) || id;
      const keys = right && serviceOf(left) === serviceOf(right) ? without(left) : mounted;
      return { left: key, right, mounted: add(keys, key) };
    }
    default:
      return state;
  }
}
