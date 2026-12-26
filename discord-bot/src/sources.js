import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import staticFFmpeg from 'ffmpeg-static';
import { createAudioResource, StreamType } from '@discordjs/voice';

const root = fileURLToPath(new URL('../', import.meta.url));
const exec = promisify(execFile);
const extensions = new Set(['.mp3', '.wav', '.ogg', '.opus', '.flac', '.m4a', '.aac', '.webm', '.mp4']);
const maxBytes = 50 * 1024 * 1024;
const hosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);
const cdn = new Set(['cdn.discordapp.com', 'media.discordapp.net']);
export class MediaError extends Error {}

export function titleOf(text) {
  return String(text).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/[\x60*_~|<>[\]\\@]/g, '').trim().slice(0, 100) || 'Без названия';
}

// Only pass a canonical YouTube URL, never the user's raw input, to the extractor.
export function youtubeURL(input) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  let id;
  if (url.hostname === 'youtu.be' && parts.length === 1) id = parts[0];
  if (hosts.has(url.hostname)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    if (parts.length === 2 && ['live','shorts','embed'].includes(parts[0])) id = parts[1];
    if (/^\/@[\p{L}\p{N}._-]{1,50}\/live\/?$/u.test(decodeSafe(url.pathname)) ||
        /^\/channel\/UC[a-zA-Z0-9_-]{22}\/live\/?$/.test(url.pathname)) {
      return 'https://www.youtube.com' + url.pathname.replace(/\/$/, '');
    }
  }
  return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? 'https://www.youtube.com/watch?v=' + id : null;
}
function decodeSafe(path) {
  try { return decodeURIComponent(path); } catch { return ''; }
}

export async function selectSource(query, attachment, directory = process.env.MUSIC_DIR || join(root, 'music')) {
  const name = query?.trim().replace(/^<(.+)>$/, '$1');
  if (!!name === !!attachment) throw new MediaError('Укажи что-то одно — ссылку YouTube, название из библиотеки или файл.');
  if (attachment) {
    let url;
    try { url = new URL(attachment.url); } catch {}
    if (!url || url.protocol !== 'https:' || !cdn.has(url.hostname) || url.port || url.username || url.password ||
        !/^\/attachments\/\d+\/\d+\/[^/]+$/.test(url.pathname) ||
        !extensions.has(extname(attachment.name || '').toLowerCase())) {
      throw new MediaError('Прикрепи аудиофайл Discord, например MP3, WAV, OGG или M4A.');
    }
    if (!(attachment.size > 0 && attachment.size <= maxBytes)) throw new MediaError('Размер файла должен быть до 50 МБ.');
    return { kind: 'upload', title: titleOf(attachment.name), url: url.href };
  }
  const url = youtubeURL(name);
  if (url) return { kind: 'youtube', title: url.includes('/live') ? 'YouTube Live' : 'YouTube · ' + url.slice(-11), url };
  if (/[:\\/]/.test(name)) throw new MediaError('Поддерживаются ссылки YouTube на отдельные видео и прямые эфиры.');
  const key = s => s.normalize('NFC').toLowerCase();
  const items = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const matches = items.filter(f => f.isFile() && !f.name.startsWith('.') &&
    extensions.has(extname(f.name).toLowerCase()) && key(f.name).includes(key(name))).map(f => f.name);
  const full = matches.find(f => key(f) === key(name));
  const exact = matches.filter(f => key(basename(f, extname(f))) === key(name));
  const choices = exact.length ? exact : matches;
  if (!full && !choices.length) throw new MediaError('В локальной библиотеке трек не найден. Прикрепи файл или укажи ссылку YouTube.');
  if (!full && choices.length > 1) throw new MediaError('Уточни название — ' + choices.slice(0, 4).map(titleOf).join(', '));
  const file = full || choices[0];
  return { kind: 'library', title: titleOf(file), path: resolve(directory, file) };
}

// Child processes need system binaries and TLS certificates, never a Discord token.
function childEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    /^(path|systemroot|windir|temp|tmp|tmpdir|home|userprofile|lang|lc_all|ssl_cert_file)$/i.test(k)));
}
const ffmpeg = () => process.env.FFMPEG_PATH || staticFFmpeg || 'ffmpeg';
function extractor() {
  const local = join(root, '.tools', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  return process.env.YTDLP_PATH || (existsSync(local) ? local : 'yt-dlp');
}

export function parseVideo(info) {
  if (info.live_status === 'is_upcoming') throw new MediaError('Эфир ещё не начался.');
  if (info.live_status === 'post_live') throw new MediaError('Эфир завершён. Запись ещё обрабатывается.');
  let url;
  try { url = new URL(info.url); } catch {}
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/(^|\.)googlevideo\.com$/.test(url.hostname) || info.acodec === 'none') {
    throw new MediaError('YouTube не предоставил поддерживаемый аудиопоток.');
  }
  const live = info.is_live === true || info.live_status === 'is_live';
  return { url: url.href, title: titleOf(info.title || 'YouTube'), live, duration: live ? null : info.duration,
    hls: info.protocol?.startsWith('m3u8') || url.pathname.endsWith('.m3u8'),
    agent: info.http_headers?.['User-Agent']?.replace(/[\r\n]/g, '') };
}

// Resolve on dequeue: signed CDN URLs expire and live manifests change.
export async function resolveMedia(source, signal, run = exec) {
  if (source.kind !== 'youtube') return { title: source.title, live: false };
  const url = youtubeURL(source.url);
  if (!url) throw new MediaError('Неподходящая ссылка YouTube.');
  const format = 'bestaudio[protocol=https]/best[protocol=https]/bestaudio[protocol^=m3u8]/best[protocol^=m3u8][height<=360]/worst[protocol^=m3u8]';
  const runtime = process.versions.electron ? 'node' : 'node:' + process.execPath;
  try {
    const { stdout } = await run(extractor(), [
      '--ignore-config', '--no-playlist', '--no-cache-dir', '--no-remote-components', '--no-warnings',
      '--no-js-runtimes', '--js-runtimes', runtime, '--no-live-from-start', '--socket-timeout', '8',
      '--retries', '1', '--extractor-retries', '1', '--dump-single-json', '--skip-download',
      '--format', format, '--', url,
    ], { env: childEnv(), signal, timeout: 30000, maxBuffer: 12 * 1024 * 1024, windowsHide: true });
    return parseVideo(JSON.parse(stdout));
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof MediaError) throw error;
    if (error.code === 'ENOENT') throw new MediaError('Не найден yt-dlp. В папке бота запусти npm run setup:youtube.');
    if (/will begin|premieres in|upcoming|will start/i.test(error.stderr)) throw new MediaError('Эфир ещё не начался.');
    if (/sign in|not a bot|private video|members.only|age.restricted/i.test(error.stderr)) {
      throw new MediaError('YouTube требует авторизацию. Выбери общедоступное видео.');
    }
    throw new MediaError('Не удалось открыть видео. Проверь доступность ссылки, соединение и версию yt-dlp.');
  }
}

async function pipeUpload(url, target, signal) {
  const response = await fetch(url, { redirect: 'error', signal });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new MediaError('Файл Discord недоступен. Прикрепи его заново.');
  }
  await pipeline(response.body, async function* (chunks) {
    let size = 0;
    for await (const chunk of chunks) {
      size += chunk.length;
      if (size > maxBytes) throw new MediaError('Размер файла превышает 50 МБ.');
      yield chunk;
    }
  }, target, { signal });
}

export function openAudio(source, media, signal, fail) {
  signal.throwIfAborted();
  const upload = source.kind === 'upload';
  const input = source.kind === 'youtube' ? [
    '-protocol_whitelist', 'https,tls,tcp,crypto', '-rw_timeout', media.live ? '4000000' : '15000000',
    '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '4',
    '-reconnect_on_network_error', '1', '-reconnect_on_http_error', '5xx',
    // HLS chunks can be served by different CDN hosts. Start near the live edge
    // and limit probing so FFmpeg doesn't wait for several full video segments.
    ...(media.live && media.hls ? [
      '-live_start_index', '-4', '-seg_max_retry', '1', '-analyzeduration', '800000', '-probesize', '262144',
    ] : []),
    ...(media.agent ? ['-user_agent', media.agent] : []), '-i', media.url,
  ] : ['-protocol_whitelist', upload ? 'pipe' : 'file', '-i', upload ? 'pipe:0' : source.path];
  const child = spawn(ffmpeg(), ['-hide_banner', '-loglevel', 'error', '-nostdin',
    ...input, '-map', '0:a:0', '-map_metadata', '-1', '-vn', '-sn', '-dn', '-ar', '48000', '-ac', '2', '-c:a', 'libopus',
    '-application', 'audio', '-frame_duration', '20', '-b:a', '112k', '-f', 'ogg',
    '-page_duration', '20000', '-flush_packets', '1', 'pipe:1',
  ], { env: childEnv(), windowsHide: true, stdio: [upload ? 'pipe' : 'ignore', 'pipe', 'ignore'] });
  const kill = () => { if (child.exitCode == null && !child.killed) child.kill('SIGKILL'); };
  signal.addEventListener('abort', kill, { once: true });
  const report = err => { if (!signal.aborted) fail(err); };
  child.on('error', () => report(new MediaError('Не удалось запустить FFmpeg. Проверь установку бота.')));
  child.stdout.on('error', report);
  child.once('close', code => {
    signal.removeEventListener('abort', kill);
    if (code !== 0) report(new MediaError('Поток оборвался или у файла нет доступной аудиодорожки.'));
  });
  if (upload) {
    child.stdin.on('error', report);
    pipeUpload(source.url, child.stdin, signal).catch(report);
  }
  // Discord accepts 20 ms Opus frames directly. No second encode or PCM buffer.
  return createAudioResource(child.stdout, { inputType: StreamType.OggOpus });
}
