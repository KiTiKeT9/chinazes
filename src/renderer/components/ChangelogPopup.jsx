import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const REPO = 'KiTiKeT9/chinazes';
const API = `https://api.github.com/repos/${REPO}/commits?per_page=10`;

function timeAgo(ts) {
  const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 60) return `${s}с назад`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}м назад`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}ч назад`;
  return `${Math.floor(h / 24)}д назад`;
}

export default function ChangelogPopup() {
  const [open, setOpen] = useState(false);
  const [commits, setCommits] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    if (commits.length) return;
    setLoading(true);
    setError('');
    fetch(API)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error('Invalid response');
        setCommits(data);
      })
      .catch((e) => setError(e?.message || String(e)))
      .finally(() => setLoading(false));
  }, [open, commits.length]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc, true);
    return () => document.removeEventListener('mousedown', onDoc, true);
  }, [open]);

  return (
    <div className="changelog-wrap" ref={wrapRef}>
      <button
        className="changelog-btn"
        onClick={() => setOpen((v) => !v)}
        title="Что нового в Chinazes"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="M4.93 4.93l1.41 1.41" />
          <path d="M17.66 17.66l1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="M6.34 17.66l-1.41 1.41" />
          <path d="M19.07 4.93l-1.41 1.41" />
        </svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="changelog-popup"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
          >
            <div className="changelog-popup__head">
              <span className="changelog-popup__title">Что нового</span>
              <a
                className="changelog-popup__link"
                href={`https://github.com/${REPO}/releases`}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
              >
                Все релизы →
              </a>
            </div>
            <div className="changelog-popup__list">
              {loading && <div className="changelog-loading">Загрузка коммитов…</div>}
              {error && <div className="changelog-error">Ошибка: {error}</div>}
              {!loading && !error && commits.length === 0 && (
                <div className="changelog-empty">Нет коммитов</div>
              )}
              {commits.map((c) => {
                const sha = c.sha?.slice(0, 7) || '';
                const msg = (c.commit?.message || '').split('\n')[0];
                const author = c.commit?.author?.name || c.commit?.committer?.name || '—';
                const date = c.commit?.author?.date || c.commit?.committer?.date || '';
                return (
                  <a
                    key={c.sha}
                    className="changelog-row"
                    href={c.html_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span className="changelog-row__sha">{sha}</span>
                    <span className="changelog-row__msg">{msg}</span>
                    <span className="changelog-row__meta">
                      <span className="changelog-row__author">{author}</span>
                      {date && <span className="changelog-row__date">{timeAgo(date)}</span>}
                    </span>
                  </a>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
