import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const release = '2026.12.12';
const mac = ['yt-dlp_macos', '1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619'];
const builds = {
  'win32-x64': ['yt-dlp.exe', '4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6'],
  'win32-arm64': ['yt-dlp_arm64.exe', '3d672ebda85418e572033f6239c9f93f1c93b0db4f85460a84e62333e3e2a229'],
  'linux-x64': ['yt-dlp_linux', '57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a'],
  'linux-arm64': ['yt-dlp_linux_aarch64', '13bfe554bc33a4c476a57f95484ddc3003a67d57381002ce2193005b84cbb81a'],
  'darwin-arm64': mac, 'darwin-x64': mac,
};
const build = builds[process.platform + '-' + process.arch];
if (!build) throw Error('Установи yt-dlp и задай YTDLP_PATH в .env.');
const [name, digest] = build;
const root = new URL('../.tools/', import.meta.url);
const target = fileURLToPath(new URL(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp', root));
const url = 'https://github.com/yt-dlp/yt-dlp/releases/download/' + release + '/' + name;
const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
if (!response.ok) throw Error('Ошибка загрузки yt-dlp, HTTP ' + response.status);
const data = Buffer.from(await response.arrayBuffer());
if (createHash('sha256').update(data).digest('hex') !== digest) throw Error('Ошибка проверки SHA-256 yt-dlp.');
await mkdir(root, { recursive: true });
const temp = target + '.' + process.pid + '.part';
try {
  await writeFile(temp, data, { mode: 0o755, flag: 'wx' });
  await rename(temp, target);
} finally {
  await rm(temp, { force: true });
}
console.log('Установлен yt-dlp ' + release + ' · SHA-256 проверена.');
