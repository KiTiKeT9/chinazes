const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
async function setup() {
  const dir = path.resolve(__dirname, '../resources/dot');
  const version = '2026.12.2';
  const base = 'https://github.com/cloudflare/cloudflared/releases/download/' + version;
  const res = await fetch(base + '/cloudflared-windows-amd64.exe');
  if (!res.ok) throw Error('Download failed: ' + res.status);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (
    createHash('sha256').update(bytes).digest('hex') !==
    '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'
  )
    throw Error('Unexpected cloudflared digest');
  const license = await fetch(
    'https://raw.githubusercontent.com/cloudflare/cloudflared/' + version + '/LICENSE',
  );
  if (!license.ok) throw Error('Missing license');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'cloudflared-LICENSE.txt'), await license.text());
  await fs.writeFile(path.join(dir, 'cloudflared.exe'), bytes);
}
setup().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
