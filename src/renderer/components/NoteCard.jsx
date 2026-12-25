import React, { useState } from 'react';

const paths = {
  note: 'M6 3h12q3 0 3 3v8l-7 7H6q-3 0-3-3V6q0-3 3-3Zm8 18v-4q0-3 3-3h4M8 8h8m-8 4h4',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  close: 'm6 6 12 12M18 6 6 18',
  clip: 'M20 11 11 20A6 6 0 0 1 2.5 11.5l9-9a4.3 4.3 0 0 1 6 6l-9 9a2.2 2.2 0 0 1-3-3L14 6',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 16l5 5',
  sliders:
    'M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  enter: 'M20 5v7q0 2-2 2H4m5-5-5 5 5 5',
  plus: 'M5 12h14m-7-7v14',
  copy: 'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5V4q0-1-1-1H5Q3 3 3 5v9q0 1 1 1h1',
  trash: 'M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6',
  edit: 'M5 15 16 4a2.8 2.8 0 0 1 4 4L9 19l-6 2zM14 6l4 4',
  more: 'M4 12h.2m7.6 0h.2m7.6 0h.2',
  arrow: 'M6 18 18 6M7 6h11v11',
  down: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  star: 'M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 2v6m-3-3h6',
  tag: 'M4 4h9l8 8-9 9-8-8V4ZM8 8h.4',
  check: 'M4 12l5 5L20 6',
  play: 'M7 4v16l13-8Z',
  link: 'M10 14l4-4m-3-3 2-2a4.2 4.2 0 0 1 6 6l-2 2m-4 4-2 2a4.2 4.2 0 0 1-6-6l2-2',
};
export function Glyph({ name, size = 17 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3.5 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function IconButton({ name, label, ...props }) {
  return (
    <button type="button" className="nt-icon" title={label} aria-label={label} {...props}>
      <Glyph name={name} />
    </button>
  );
}
export function NotebookArt() {
  return (
    <svg className="nt-art" width="150" height="112" viewBox="0 0 150 112" aria-hidden="true">
      <defs>
        <linearGradient id="nt-paper" x2=".86" y2="1">
          <stop stopColor="currentColor" stopOpacity=".48" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <g transform="rotate(-15 67 52)">
          <rect
            x="37"
            y="22"
            width="55"
            height="68"
            rx="11"
            fill="currentColor"
            fillOpacity=".12"
            strokeOpacity=".45"
          />
          <path d="M47 38h30M47 48h15" opacity=".38" strokeWidth="3" />
        </g>
        <g transform="rotate(11 84 56)">
          <path d="M65 21h34q11 0 11 11v38L91 89H65q-11 0-11-11V32q0-11 11-11Z" fill="#29283e" />
          <path d="M65 21h34q11 0 11 11v38L91 89H65q-11 0-11-11V32q0-11 11-11Z" fill="url(#nt-paper)" />
          <path d="M91 89V78q0-8 8-8h11" fill="currentColor" fillOpacity=".27" />
          <path d="M67 39h30M67 49h24M67 59h15" strokeWidth="3.5" />
        </g>
        <path
          d="M121 9Q122 20 131 20Q122 21 121 31Q120 21 111 20Q120 19 121 9Z"
          fill="currentColor"
          stroke="none"
        />
        <path d="M23 74v10m-5-5h10M34 13v6m-3-3h6" strokeWidth="2" opacity=".7" />
        <circle cx="127" cy="67" r="2" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}
const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const clock = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });
function when(value) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toDateString() === new Date().toDateString() ? clock.format(d) : date.format(d);
}
function getLink(value) {
  const match = value?.match(/https?:\/\/[^\s"'<>]+/i);
  if (!match) return null;
  try {
    const url = new URL(match[0]);
    const host = url.hostname.replace(/^www\./i, '');
    return { href: url.href, host, youtube: /(^|\.)(youtube\.com|youtu\.be)$/i.test(host) };
  } catch {
    return null;
  }
}
export default function NoteCard({ note, categories, perform, reload, allowAI, grid }) {
  const card = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!grid) return;
    const el = card.current;
    const resize = () => {
      el.style.gridRowEnd = 'span ' + Math.ceil((el.offsetHeight + 11) / 4);
    };
    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.style.gridRowEnd = '';
    };
  }, [grid]);
  const api = window.chinazes.notes;
  const [action, change] = useState('');
  const [draft, edit] = useState('');
  const [expanded, expand] = useState(false);
  const [failed, fail] = useState(false);
  const { id, type, text, label, fileUrl, category, createdAt } = note;
  const image = type === 'image' || type === 'gif';
  const media = image || type === 'video';
  const link = getLink(text);
  const title = type === 'text' && label === text.slice(0, 40) ? null : label;
  const long = text && (text.length > 190 || text.split('\n').length > 4);
  function rename() {
    edit(label || '');
    change('rename');
  }
  function save(fn, message) {
    return perform(async () => {
      if (!(await fn())) throw Error();
      change('');
      await reload();
    }, message);
  }
  function open() {
    if (!link) return;
    const external = () => window.open(link.href, '_blank', 'noopener,noreferrer');
    if (link.youtube && window.chinazes.youtubeMiniPlayer?.open)
      window.chinazes.youtubeMiniPlayer.open(link.href).catch(external);
    else external();
  }
  function send() {
    window.dispatchEvent(
      new CustomEvent('chinazes:send-to-ai', {
        detail: { imageUrl: fileUrl, prompt: 'Опиши, что на этом изображении и как его можно улучшить.' },
      }),
    );
  }
  function download() {
    perform(async () => {
      const result = await api.downloadVideo(link.href);
      if (!result?.ok) throw Error();
    }, 'Видео сохранено');
  }
  const toggle = (name) => change(action === name ? '' : name);
  return (
    <article
      ref={card}
      className="note-card"
      data-kind={link ? 'link' : type}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && action) {
          e.preventDefault();
          e.stopPropagation();
          change('');
        }
      }}
    >
      <div className="nt-meta">
        <button
          className="nt-tag"
          title="Выбрать категорию"
          aria-expanded={action === 'category'}
          onClick={() => toggle('category')}
        >
          <i />
          <span>{category || 'Без категории'}</span>
        </button>
        <time title={new Date(createdAt).toLocaleString('ru')}>{when(createdAt)}</time>
        <span className="nt-spacer" />
        <IconButton
          name="copy"
          label="Копировать"
          onClick={() =>
            perform(async () => {
              if (!(await api.copy(id))) throw Error();
            }, 'Скопировано')
          }
        />
        <IconButton
          name="more"
          label="Действия с заметкой"
          aria-expanded={action === 'menu'}
          onClick={() => toggle('menu')}
        />
      </div>
      {action === 'menu' && (
        <div className="nt-subrow">
          <button onClick={rename}>
            <Glyph name="edit" size={14} />
            Название
          </button>
          <button onClick={() => change('category')}>
            <Glyph name="tag" size={14} />
            Категория
          </button>
          <button className="nt-danger" onClick={() => change('remove')}>
            <Glyph name="trash" size={14} />
            Удалить
          </button>
        </div>
      )}
      {action === 'category' && (
        <div className="nt-subrow">
          {[null, ...categories].map((c, i) => (
            <button
              key={i}
              aria-pressed={(category || null) === c}
              onClick={() => save(() => api.setCategory(id, c || ''))}
            >
              {c || 'Без категории'}
            </button>
          ))}
        </div>
      )}
      {action === 'remove' && (
        <div className="nt-subrow">
          Удалить заметку?
          <button onClick={() => change('')}>Отмена</button>
          <button className="nt-danger" onClick={() => save(() => api.remove(id), 'Заметка удалена')}>
            Удалить
          </button>
        </div>
      )}
      {action === 'rename' ? (
        <form
          className="nt-subrow"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) save(() => api.rename(id, draft.trim()));
          }}
        >
          <input
            aria-label="Название заметки"
            value={draft}
            onChange={(e) => edit(e.target.value)}
            autoFocus
            onFocus={(e) => e.target.select()}
          />
          <button type="submit" aria-label="Сохранить название" disabled={!draft.trim()}>
            <Glyph name="check" />
          </button>
          <IconButton label="Отменить" name="close" onClick={() => change('')} />
        </form>
      ) : (
        title && (
          <strong title={title} onDoubleClick={rename}>
            {title}
          </strong>
        )
      )}
      {text && (
        <>
          <p className={'nt-text' + (long && !expanded ? ' nt-folded' : '')} onDoubleClick={rename}>
            {text}
          </p>
          {long && (
            <button className="nt-expand" onClick={() => expand(!expanded)}>
              {expanded ? 'Свернуть' : 'Развернуть'}
            </button>
          )}
        </>
      )}
      {fileUrl && (
        <div
          className="nt-media"
          draggable={true}
          onDragStart={(e) => {
            e.preventDefault();
            api.drag(id);
          }}
          title="Перетащи файл в другой чат"
        >
          {failed ? (
            <span>Файл недоступен</span>
          ) : media ? (
            <button className="nt-preview" aria-label="Открыть вложение" onClick={() => change('preview')}>
              {image ? (
                <img src={fileUrl} loading="lazy" alt={label} draggable={false} onError={() => fail(true)} />
              ) : (
                <>
                  <video src={fileUrl} preload="metadata" muted onError={() => fail(true)} />
                  <i>
                    <Glyph name="play" size={22} />
                  </i>
                </>
              )}
            </button>
          ) : type === 'audio' ? (
            <audio src={fileUrl} preload="metadata" controls />
          ) : (
            <span>
              <Glyph name="clip" /> {note.ext?.toUpperCase() || 'Файл'}
            </span>
          )}
        </div>
      )}
      {image && allowAI && (
        <button className="nt-expand" onClick={send}>
          <Glyph name="star" />
          Отправить в чат
        </button>
      )}
      {link && (
        <div className="nt-link">
          <button onClick={open} title={link.href}>
            <Glyph name="link" />
            <span>{link.host}</span>
            <Glyph name="arrow" size={14} />
          </button>
          {link.youtube && <IconButton label="Скачать видео в заметки" name="down" onClick={download} />}
        </div>
      )}
      {action === 'preview' && <MediaPreview note={note} close={() => change('')} />}
    </article>
  );
}
function MediaPreview({ note, close }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="nt-preview-full"
      aria-label={note.label || 'Просмотр вложения'}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {note.type === 'video' ? (
        <video src={note.fileUrl} controls autoPlay />
      ) : (
        <img src={note.fileUrl} alt={note.label} draggable={false} />
      )}
      <IconButton name="close" label="Закрыть просмотр" onClick={close} />
    </dialog>
  );
}
