import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';

function keyBytes(): Buffer {
  const raw = process.env.TOTP_ENCRYPTION_KEY ?? process.env.JWT_SECRET ?? 'autotrade-totp';
  return createHash('sha256').update(raw).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(blob: string): string {
  const [ivHex, tagHex, dataHex] = blob.split(':');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyBytes(),
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

export function newTotpSecret(): string {
  return generateSecret();
}

export function totpUri(secret: string, email: string): string {
  return generateURI({
    issuer: 'CELORAX',
    label: email,
    secret,
  });
}

export function verifyTotp(secret: string, token: string): boolean {
  const result = verifySync({ token: token.replace(/\s/g, ''), secret });
  return Boolean(result && (result as { valid?: boolean }).valid);
}
