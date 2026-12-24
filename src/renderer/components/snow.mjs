export function snowActive(mode, date = new Date()) {
  if (mode === 'on') return true;
  if (mode !== 'auto') return false;
  return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 14);
}

export function snowCount(width, height, density) {
  if (!width || !height) return 0;
  // Keep a few flakes visible in the settings preview. Cap work on ultrawide displays.
  return Math.min(480, Math.round(((25 + (width * height) / 3950) * density) / 100));
}
