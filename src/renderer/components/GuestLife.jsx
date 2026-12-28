import React, { useEffect, useRef, useState } from 'react';
import { idleDelay, useHub } from '../hub.js';
import {activeMedia} from '../audio.js';

// One poll per window, only while there are eligible background tabs.
const idle = new Map();
let pressureTimer, checking = false;
export async function relievePressure(manual = false) {
  if (checking) return 0;
  checking = true;
  let count = 0;
  try {
    if (!manual && !(await window.chinazes.center.pressure()).low) return 0;
    for (const [check, since] of [...idle]) {
      if (!idle.has(check) || (!manual && Date.now()-since < 45000)) continue;
      if (await check()) count++;
      if (!manual && count >= 2) break;
    }
    return count;
  } finally {checking = false;}
}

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
      (m) => !m.paused && !m.ended || m.srcObject?.active,
    )
  )
    return false;
  for (const el of document.querySelectorAll(
    'input:not([type=hidden]),textarea,select,[contenteditable]:not([contenteditable=false])',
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
  const {smartSleep = true} = useHub();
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
    let cancelled = false, running = false, timer;
    const check = async () => {
      if (cancelled || running) return false;
      running = true;
      clearTimeout(timer);
      const view = ref.current();
      try {
        if (view?.isConnected && !view.isLoading() && !view.isCurrentlyAudible() && !activeMedia(view)) {
          const url = view.getURL();
          const ok =
            /^https?:/.test(url) && (await window.chinazes.center.canSleep(view.getWebContentsId())) &&
            (await view.executeJavaScript('(' + safeToUnload.toString() + ')()'));
          if (
            ok &&
            !cancelled &&
            ref.current() === view &&
            view.getURL() === url &&
            !view.isLoading() && !view.isCurrentlyAudible() && !activeMedia(view)
          ) {
            setAsleep(true);
            return true;
          }
        }
      } catch {} // Navigation or an unavailable guest. Try again later.
      running = false;
      if (!cancelled) timer = setTimeout(check, Math.min(60000, delay));
      return false;
    };
    timer = setTimeout(check, delay);
    if (smartSleep) {
      idle.set(check,Date.now());
      pressureTimer ??= setInterval(()=>relievePressure().catch(()=>{}),30000);
    }
    return () => {
      cancelled = true;
      idle.delete(check);
      if (!idle.size) { clearInterval(pressureTimer); pressureTimer = null; }
      clearTimeout(timer);
    };
  }, [active, delay, asleep, smartSleep]);
  // Recreate only on demand. Tab state and the current URL live outside this boundary.
  return active || !asleep ? children : null;
}
