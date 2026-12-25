const crypto = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(crypto.scrypt);
const limit = 256 * 1024 * 1024;
const header = Buffer.from('CHZARC01');
async function key(password, salt) {
  if (typeof password !== 'string' || password.length < 10 || password.length > 512)
    throw Error('Пароль должен содержать от 10 до 512 символов.');
  return derive(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
}
async function seal(data, password) {
  const plain = Buffer.from(JSON.stringify(data));
  if (plain.length > limit - 64) throw Error('Архив больше 256 МБ. Сохрани разделы отдельно.');
  const salt = crypto.randomBytes(16),
    iv = crypto.randomBytes(12);
  const secret = await key(password, salt);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', secret, iv);
    cipher.setAAD(header);
    const body = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([header, salt, iv, cipher.getAuthTag(), body]);
  } finally {
    secret.fill(0);
    plain.fill(0);
  }
}
async function unseal(file, password) {
  if (file.length < 53 || file.length > limit || !file.subarray(0, 8).equals(header))
    throw Error('Неподдерживаемый файл Chinazes.');
  const secret = await key(password, file.subarray(8, 24));
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', secret, file.subarray(24, 36));
    decipher.setAAD(header);
    decipher.setAuthTag(file.subarray(36, 52));
    const plain = Buffer.concat([decipher.update(file.subarray(52)), decipher.final()]);
    try {
      return JSON.parse(plain.toString('utf8'));
    } finally {
      plain.fill(0);
    }
  } catch {
    throw Error('Неверный пароль или повреждённая копия.');
  } finally {
    secret.fill(0);
  }
}
module.exports = { seal, unseal, limit };
