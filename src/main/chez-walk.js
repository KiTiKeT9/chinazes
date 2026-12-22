const { screen } = require('electron');

const clamp = (n, low, high) => Math.round(Math.max(low, Math.min(high, n)));
function fit(area, box) {
  return {
    ...box,
    x: clamp(box.x, area.x, area.x + area.width - box.width),
    y: clamp(box.y, area.y, area.y + area.height - box.height),
  };
}

// A small moving window leaves the rest of the desktop clickable.
function startWalk(win, getMain) {
  const prior = { ...win.getBounds(), width: 410 };
  let area = screen.getDisplayMatching(prior).workArea;
  prior.height = Math.min(690, area.height);
  let box = fit(area, {
    width: 300,
    height: Math.min(area.height, 406),
    x: prior.x + prior.width / 2 - 150,
    y: area.y + area.height - 406,
  });
  // Always supply the dimensions. setPosition alone accumulates rounding errors at 125% DPI.
  let x = box.x,
    direction = -1,
    paused = false,
    drag = null,
    ignored = false;
  let velocity = 0,
    ledge = false,
    onLedge = false;
  let waitUntil = Date.now() + 1200,
    nextRest = Date.now() + 8800;
  let last = Date.now(),
    mode = '';
  win.setBounds(box);
  win.setSkipTaskbar(true);
  function displayChanged() {
    area = screen.getDisplayMatching(box).workArea;
    box = fit(area, box);
    x = box.x;
    win.setBounds(box);
  }
  screen.on('display-metrics-changed', displayChanged);
  screen.on('display-removed', displayChanged);
  function tick() {
    if (win.isDestroyed()) return;
    const now = Date.now(),
      dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    const p = screen.getCursorScreenPoint();
    const u = Math.abs(p.x - box.x - box.width / 2),
      v = p.y - box.y;
    const over = v >= 85 && v < box.height && (u < 64 || (v > box.height - 55 && u < 119));
    const pass = !over && !drag;
    if (pass !== ignored) {
      ignored = pass;
      win.setIgnoreMouseEvents(pass, pass ? { forward: true } : {});
    }
    if (drag) {
      area = screen.getDisplayNearestPoint(p).workArea;
      box = fit(area, { ...box, x: p.x - drag.dx, y: p.y - drag.dy });
      x = box.x;
      win.setBounds(box);
    }
    let left = area.x,
      right = area.x + area.width - box.width;
    if (!drag && (ledge || onLedge)) {
      const main = ledge && getMain?.();
      const bounds =
        main && !main.isDestroyed() && main.isVisible() && !main.isMinimized() && main.getBounds();
      const low = bounds && Math.max(left, bounds.x - box.width / 2 + 40);
      const high = bounds && Math.min(right, bounds.x + bounds.width - box.width / 2 - 40);
      const usable =
        !!bounds && high > low && bounds.y >= area.y + box.height - 6 && bounds.y < area.y + area.height;
      if (usable || onLedge) {
        if (usable) {
          left = low;
          right = high;
        }
        const y = usable ? bounds.y - box.height + 6 : area.y + area.height - box.height;
        x = Math.max(left, Math.min(right, x));
        if (box.y !== y || box.x !== Math.round(x)) {
          box = { ...box, x: Math.round(x), y };
          win.setBounds(box);
        }
      }
      onLedge = usable;
    }
    if (over || drag) waitUntil = Math.max(waitUntil, now + 650);
    if (!paused && now >= nextRest && now >= waitUntil && !drag && !over) {
      waitUntil = now + 3000;
      nextRest = now + 11000 + Math.random() * 8000;
      win.webContents.send('chez:pose', { idle: true });
    }
    const moving = !paused && !drag && now >= waitUntil;
    velocity += ((moving ? direction * 75 : 0) - velocity) * (1 - Math.exp(-dt * 11));
    if (paused || drag || over) velocity = 0;
    if (Math.abs(velocity) > 0.2) {
      const end = right;
      x += velocity * dt;
      if (x <= left || x >= end) {
        velocity = 0;
        direction *= -1;
        x = Math.max(left, Math.min(end, x));
        waitUntil = now + 750;
      }
      if (box.x !== Math.round(x)) {
        box.x = Math.round(x);
        win.setBounds(box);
      }
    }
    const key = [moving, direction, paused, over, Boolean(drag)].join();
    if (key !== mode) {
      mode = key;
      win.webContents.send('chez:pose', { moving, direction, paused, over, dragging: Boolean(drag) });
    }
  }
  const timer = setInterval(tick, 16);
  return {
    action(action) {
      if (action === 'ledge') ledge = true;
      if (action === 'floor') ledge = false;
      if (action === 'sleep') waitUntil = Date.now() + 7500;
      if (action === 'pick') {
        ledge = onLedge = false;
        const p = screen.getCursorScreenPoint();
        drag = { dx: p.x - box.x, dy: p.y - box.y };
      }
      if (action === 'drop') drag = null;
      if (action === 'pause') paused = !paused;
      if (action === 'stay') paused = true;
      if (action === 'resume') {
        paused = false;
        waitUntil = 0;
        nextRest = Date.now() + 9000;
      }
      if (action === 'react' || action === 'dance')
        waitUntil = Date.now() + (action === 'dance' ? 3250 : 2300);
      tick();
    },
    stop() {
      clearInterval(timer);
      screen.removeListener('display-metrics-changed', displayChanged);
      screen.removeListener('display-removed', displayChanged);
      if (win.isDestroyed()) return;
      win.setIgnoreMouseEvents(false);
      win.setSkipTaskbar(false);
      win.setBounds(
        fit(area, {
          ...prior,
          x: box.x + (box.width - prior.width) / 2,
          y: box.y + box.height - prior.height,
        })
      );
    },
  };
}
module.exports = { startWalk, fit };
