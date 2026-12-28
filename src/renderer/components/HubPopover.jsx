import React, { useEffect, useRef, useState } from 'react';

export function HubIcon({ name }) {
  const icons = {
    headphones: 'M3 16v-4a9 9 0 0 1 18 0v4M3 14h4v7H5a2 2 0 0 1-2-2zM21 14h-4v7h2a2 2 0 0 0 2-2z',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    spaces: 'M3 4h18v16H3zM11 4v16M11 11h10',
    audio: 'M5 4v9m0 4v3M12 4v3m0 4v9M19 4v8m0 4v4M3 13h4v4H3zM10 7h4v4h-4zM17 12h4v4h-4z',
    pop: 'M14 4h6v6m0-6L10 14m0-9H4v15h15v-6',
    full: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
    zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6',
    enlarge: 'M4 10V4h6m4 16h6v-6M4 4l6 6m10 10-6-6M14 4h6v6M4 14v6h6',
    shrink: 'M10 4v6H4m16 4h-6v6M4 4l6 6m10 10-6-6M14 4v6h6M4 14h6v6',
    close: 'M6 6l12 12M18 6L6 18',
    side: 'M3 5h18v14H3zM12 5v14',
    stack: 'M4 3h16v18H4zM4 12h16',
    sound: 'M4 9h4l5-4v14l-5-4H4zM16 9q3 3 0 6M19 6q6 6 0 12',
    silent: 'M4 9h4l5-4v14l-5-4H4zM16 10l5 5m0-5l-5 5',
    edit: 'M5 15L16 4l4 4L9 19l-5 1zM13 7l4 4',
  };
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={icons[name]} />
    </svg>
  );
}

export default function HubPopover({ title, icon, children, indicator, label }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return;
    function close(e) {
      if (!root.current?.contains(e.target)) setOpen(false);
    }
    function key(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', close, true);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', close, true);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className={label?'hub-root space-switch':'hub-root'} ref={root}>
      <button
        type="button"
        className="hub-trigger"
        aria-label={title}
        aria-expanded={open}
        title={title}
        onClick={() => setOpen(!open)}
      >
        <HubIcon name={icon} />
        {label&&<><span>{label}</span><svg width="11" height="8" viewBox="0 0 11 8" aria-hidden="true"><path d="m1 1 4.5 4.5L10 1" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg></>}
        {indicator && <i />}
      </button>
      {open && (
        <section className="hub-pop" role="dialog" aria-label={title}>
          <div className="hub-heading">
            {title}
            <button className="hub-icon" aria-label="Закрыть" onClick={() => setOpen(false)}>
              <HubIcon name="close" />
            </button>
          </div>
          {children(() => setOpen(false))}
        </section>
      )}
    </div>
  );
}
