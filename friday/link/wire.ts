/**
 * How the phone and the PC talk on the home Wi-Fi (the phone's side is PcWire.java; both must match).
 * Pairing: the PC shows a 15-letter code: where the PC is (7 letters, with a check) and a one-time secret (8 letters).
 * Both make fresh ECDH keys and prove with the secret, stretched by PBKDF2, that nobody sits between them.
 * After that every message is AES-256-GCM under the link key, tied to a fresh number from the PC, so a copied message
 * can't be played again. Nothing goes through a server on the internet.
 */
import { createCipheriv, createDecipheriv, createECDH, createHmac, pbkdf2Sync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const LINK_PORT = 47181, MAX_LINE = 400_000, MAX_SEALED = 3_000_000, ROUNDS = 120_000;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeCode(ip: string): { code: string; secret: string } {
  const b = ip.split('.').map(Number); if (b.length !== 4 || b.some(x => !(x >= 0 && x <= 255))) throw new Error('IPv4 address needed.');
  const n = ((BigInt(b[0]) << 24n) | (BigInt(b[1]) << 16n) | (BigInt(b[2]) << 8n) | BigInt(b[3])) << 3n | BigInt((b[0] + 3 * b[1] + 5 * b[2] + 7 * b[3]) % 8);
  let where = ''; for (let i = 6n; i >= 0n; i--) where += LETTERS[Number((n >> (i * 5n)) & 31n)];
  let secret = ''; for (let i = 0; i < 8; i++) secret += LETTERS[randomInt(32)];
  return { code: (where + secret).replace(/(.{5})(?=.)/g, '$1-'), secret };
}
export function readCode(raw: string): { ip: string; secret: string } | null {
  const s = raw.toUpperCase().replace(/[\s-]/g, ''); if (s.length !== 15 || [...s].some(c => !LETTERS.includes(c))) return null;
  let n = 0n; for (const c of s.slice(0, 7)) n = (n << 5n) | BigInt(LETTERS.indexOf(c));
  const b = [3, 2, 1, 0].map(i => Number((n >> BigInt(3 + 8 * i)) & 255n));
  return Number(n & 7n) === (b[0] + 3 * b[1] + 5 * b[2] + 7 * b[3]) % 8 ? { ip: b.join('.'), secret: s.slice(7) } : null;
}

const mac = (key: Buffer, text: string) => createHmac('sha256', key).update(text, 'utf8').digest();
export const same = (a: string, b: Buffer) => { const x = Buffer.from(String(a), 'base64'); return x.length === b.length && timingSafeEqual(x, b); };

/** One side of a pairing. `other` is the other side's public key; the phone's key always comes first in the text both sign. */
export class Pairing {
  private ecdh = createECDH('prime256v1');
  readonly pub = this.ecdh.generateKeys('base64');
  finish(side: 'phone' | 'pc', other: string, secret: string, salt: string, name: string) {
    const shared = this.ecdh.computeSecret(Buffer.from(other, 'base64')), text = `friday-link-1|${side === 'phone' ? this.pub : other}|${side === 'phone' ? other : this.pub}`;
    const stretched = pbkdf2Sync(secret, Buffer.from(salt, 'base64'), ROUNDS, 32, 'sha256');
    return { phone: mac(stretched, `${text}|phone|${name}`), pc: mac(stretched, `${text}|pc`), key: mac(shared, `${text}|key|${stretched.toString('base64')}`) };
  }
}

export function seal(key: Buffer, about: string, value: unknown): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(about, 'utf8'));
  return Buffer.concat([iv, c.update(JSON.stringify(value), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
export function open(key: Buffer, about: string, text: string): any {
  const b = Buffer.from(String(text), 'base64'); if (b.length < 29) throw new Error('short');
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAAD(Buffer.from(about, 'utf8')); d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8'));
}
