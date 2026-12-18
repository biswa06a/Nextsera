import crypto from 'node:crypto';
import { config } from '../config.js';

// Derive a stable 32-byte key from SESSION_SECRET.
const KEY = crypto.createHash('sha256').update(config.api.sessionSecret || 'insecure-dev-secret').digest();

/** Encrypt a string with AES-256-GCM. Returns base64(iv|tag|ciphertext). */
export function encryptToken(plaintext) {
  if (plaintext === null || plaintext === undefined) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

/** Decrypt a value produced by encryptToken. Returns null when invalid. */
export function decryptToken(payload) {
  if (!payload) return null;
  try {
    const buf = Buffer.from(payload, 'base64');
    if (buf.length < 28) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Generate a URL-safe random token. */
export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}
