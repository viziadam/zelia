import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const ALGO = 'aes-256-gcm';

function loadKey(keyB64 = process.env.APP_ENCRYPTION_KEY): Buffer {
  if (!keyB64) throw new Error('APP_ENCRYPTION_KEY is not set');
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('APP_ENCRYPTION_KEY must be 32 bytes, base64 encoded');
  return key;
}

/** AES-256-GCM. Output: `v1.<iv>.<tag>.<ciphertext>` (all base64url). */
export function encryptSecret(plain: string, keyB64?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, loadKey(keyB64), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ct.toString('base64url'),
  ].join('.');
}

export function decryptSecret(payload: string, keyB64?: string): string {
  const [version, iv, tag, ct] = payload.split('.');
  if (version !== 'v1' || !iv || !tag || !ct) throw new Error('Invalid encrypted payload');
  const decipher = createDecipheriv(ALGO, loadKey(keyB64), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString(
    'utf8',
  );
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
