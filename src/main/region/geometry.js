const minimum = 8;
const limit = 2048;

// The selector works in fractions of the frozen image, independent of screen
// origin, Windows display scaling and the actual thumbnail resolution.
function cropRect(box, size) {
  if (!box || ![box.x,box.y,box.w,box.h].every(Number.isFinite) ||
      box.x < 0 || box.y < 0 || box.w <= 0 || box.h <= 0 ||
      box.x + box.w > 1.000001 || box.y + box.h > 1.000001) return null;
  const x = Math.round(box.x * size.width), y = Math.round(box.y * size.height);
  const width = Math.min(size.width, Math.round((box.x + box.w) * size.width)) - x;
  const height = Math.min(size.height, Math.round((box.y + box.h) * size.height)) - y;
  if (width < minimum || height < minimum) return null;
  return {x,y,width,height};
}

function monitorSource(display, sources, single) {
  const match = sources.find(item => item.display_id === String(display.id));
  // Older capturers may omit display_id. Never guess on a multi-monitor setup.
  return match || (single && sources.length === 1 && !sources[0].display_id ? sources[0] : null);
}

function makeRegion(frame, box, action) {
  const area = cropRect(box,frame.getSize());
  if (!area || !['explain','translate'].includes(action)) return null;
  let part = frame.crop(area);
  if (Math.max(area.width,area.height) > limit) {
    part = part.resize({[area.width > area.height ? 'width' : 'height']:limit,quality:'best'});
  }
  if (part.isEmpty()) return null;
  const bytes = part.toJPEG(94);
  if (!bytes.length) return null;
  return {
    action,
    label:'Область экрана · ' + area.width + ' × ' + area.height,
    image:'data:image/jpeg;base64,' + bytes.toString('base64'),
  };
}

module.exports={cropRect, monitorSource, makeRegion};
