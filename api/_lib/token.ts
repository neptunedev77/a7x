/** Game tokens: a signed copy of the rounds the server picked, so a score can be checked when it comes back. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RoundSpec } from '../../shared/types.js';

export interface GamePayload {
  gameId: string;
  rounds: RoundSpec[];
  issuedAt: number;
}

const mac = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export function signGame(p: GamePayload, secret: string): string {
  const data = Buffer.from(JSON.stringify(p)).toString('base64url');
  return `${data}.${mac(data, secret)}`;
}

export function verifyGame(token: unknown, secret: string): GamePayload | null {
  if (typeof token !== 'string') return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const want = Buffer.from(mac(data, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString()) as GamePayload;
  } catch {
    return null;
  }
}
