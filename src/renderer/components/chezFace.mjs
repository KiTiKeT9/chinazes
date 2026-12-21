// SAPI visemes. Width is relative to the resting smile.
const shapes = [
  [0, 1],
  [0.73, 1],
  [1, 0.93],
  [0.8, 0.66],
  [0.6, 1],
  [0.42, 0.95],
  [0.34, 1.12],
  [0.36, 0.56],
  [0.64, 0.63],
  [0.78, 0.85],
  [0.53, 0.72],
  [0.65, 1],
  [0.48, 1],
  [0.33, 0.91],
  [0.36, 1],
  [0.14, 1.04],
  [0.25, 0.78],
  [0.22, 0.96],
  [0.08, 0.96],
  [0.21, 0.95],
  [0.29, 0.94],
  [0, 0.91],
];
const rest = shapes[0];
export function mouthAt(cues, ms) {
  let lo = 0,
    hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].ms <= ms) lo = mid + 1;
    else hi = mid;
  }
  if (!lo) return rest;
  const prev = cues[lo - 1];
  const next = cues[lo];
  const a = shapes[prev.id] || rest;
  if (!next) return a;
  const b = shapes[next.id] || rest;
  const f = Math.max(0, 1 - (next.ms - ms) / Math.min(65, (next.ms - prev.ms) * 0.65));
  const k = f * f * (3 - 2 * f);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

// Each window plays a single voice. Both avatar modes use its playback clock.
let track = null;
export function trackVoice(sample) {
  track = sample;
}
export function voiceShape() {
  return track?.() || rest;
}

const ease = (t) => t * t * (3 - 2 * t);
export function createBlink(random = Math.random) {
  let at = null,
    double = false;
  return (time) => {
    if (at === null) at = time + 1.4 + random();
    const age = time - at;
    if (age < 0) return 0;
    if (age < 0.075) return ease(age / 0.075);
    if (age < 0.11) return 1;
    if (age < 0.23) return 1 - ease((age - 0.11) / 0.12);
    double = !double && random() < 0.12;
    at = time + (double ? 0.105 : 2.1 + random() * 3.7);
    return 0;
  };
}
