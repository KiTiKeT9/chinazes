// VK_XBUTTON1 and VK_XBUTTON2 only. Never read keyboard state.
function watchMouse(key, trigger, read = require('koffi').load('user32.dll')
  .func('short __stdcall GetAsyncKeyState(int)')) {
  const vk = key === 'Mouse4' ? 5 : 6;
  const pressed = () => Boolean(read(vk) & 0x8000);
  let down = pressed();
  const timer = setInterval(() => {
    const next = pressed();
    if (next && !down) trigger();
    down = next;
  }, 12);
  return () => clearInterval(timer);
}
module.exports = { watchMouse };
