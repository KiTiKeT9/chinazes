import React, { useEffect, useRef, useState } from 'react';
import { idleDelay, useHub } from '../hub.js';

// Check inside the guest, returning one boolean only. Never copy form data out.
function safeToUnload() {
  if (
    document.readyState !== 'complete' ||
    document.pictureInPictureElement ||
    window.__chinazesCapturing?.()
  )
    return false;
  if (
    [...document.querySelectorAll('video,audio')].some(
      (m) => !m.paused && !m.ended && (!m.muted || m.srcObject),
    )
  )
    return false;
  for (const el of document.querySelectorAll(
    'input:not([type=hidden]),textarea,select,[contenteditable=true]',
  )) {
    if (
      el.isContentEditable
        ? el.textContent.trim()
        : el.tagName === 'SELECT'
          ? el.selectedIndex !==
            Math.max(
              0,
              [...el.options].findIndex((o) => o.defaultSelected),
            )
          : el.value !== el.defaultValue || el.checked !== el.defaultChecked
    )
      return false;
  }
  return true;
}

export async function canDetach(element) {
  const guests = element.matches('webview') ? [element] : [...element.querySelectorAll('webview')];
  for (const wv of guests) {
    if (
      wv.isLoading() ||
      wv.isCurrentlyAudible() ||
      !(await wv.executeJavaScript('(' + safeToUnload.toString() + ')()'))
    )
      return false;
  }
  return !!guests.length;
}

export default function GuestLife({ service, active, getView, children, pinned = false }) {
  useHub();
  const delay = pinned ? 0 : idleDelay(service.id);
  const ref = useRef(getView);
  ref.current = getView;
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    if (active) {
      setAsleep(false);
      return;
    }
    if (!delay || asleep) return;
    let cancelled = false,
      timer;
    const check = async () => {
      const view = ref.current();
      try {
        if (view?.isConnected && !view.isLoading() && !view.isCurrentlyAudible()) {
          const url = view.getURL();
          const ok =
            /^https?:/.test(url) && (await view.executeJavaScript('(' + safeToUnload.toString() + ')()'));
          if (
            ok &&
            !cancelled &&
            ref.current() === view &&
            view.getURL() === url &&
            !view.isCurrentlyAudible()
          ) {
            setAsleep(true);
            return;
          }
        }
      } catch {} // Navigation or an unavailable guest. Try again later.
      if (!cancelled) timer = setTimeout(check, Math.min(60000, delay));
    };
    timer = setTimeout(check, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, delay, asleep]);
  // Recreate only on demand. Tab state and the current URL live outside this boundary.
  return active || !asleep ? children : null;
}
