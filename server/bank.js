// Keep the answer key out of the public bundle. Only the signed-in API opens it.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';

function key() {
  const secret = Buffer.from(process.env.GLASSBOUND_BANK_KEY || '', 'base64');
  if (secret.length !== 32) throw new Error('GLASSBOUND_BANK_KEY must be a base64-encoded 32-byte key.');
  return secret;
}

export function sealBank(data) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), nonce);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}

export async function readBank() {
  if (!process.env.VERCEL && !process.env.GLASSBOUND_BANK_KEY) {
    return readFile(new URL('./bank.json.gz', import.meta.url));
  }
  const file = await readFile(new URL('./bank.enc', import.meta.url));
  const cipher = createDecipheriv('aes-256-gcm', key(), file.subarray(0, 12));
  cipher.setAuthTag(file.subarray(12, 28));
  return Buffer.concat([cipher.update(file.subarray(28)), cipher.final()]);
}
