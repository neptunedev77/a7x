/**
 * The scores table in Supabase, over its REST API (no client library needed).
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY (the older service_role key works too).
 * On the local dev server without them, scores go to .data/scores.jsonl instead.
 */
import { createHash } from 'node:crypto';

export interface ScoreRow {
  game_id: string;
  name: string;
  score: number;
  ip: string | null;
  country: string | null;
  device: string;
}

function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}
const isDev = () => !process.env.VERCEL;

/** Signs game tokens. Derived from the database key, so there's no extra secret to set up. Null: not configured yet. */
export function signingSecret(): string | null {
  const c = config();
  if (c) return createHash('sha256').update(`a7x-game:${c.key}`).digest('hex');
  return isDev() ? 'dev-only-secret' : null;
}

function rest(c: { url: string; key: string }, query: string, init: RequestInit): Promise<Response> {
  return fetch(`${c.url}/rest/v1/scores${query}`, {
    ...init,
    headers: { apikey: c.key, authorization: `Bearer ${c.key}`, 'content-type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(6000),
  });
}

/** Saves a score. Sending the same game twice keeps the first one. Throws when the database can't be reached. */
export async function saveScore(row: ScoreRow): Promise<void> {
  const c = config();
  if (!c) {
    if (!isDev()) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are not set');
    if (process.env.VITEST) return;
    const { appendFile, mkdir } = await import('node:fs/promises');
    await mkdir('.data', { recursive: true });
    await appendFile('.data/scores.jsonl', JSON.stringify({ created_at: new Date().toISOString(), ...row }) + '\n');
    return;
  }
  const res = await rest(c, '?on_conflict=game_id', {
    method: 'POST',
    headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
}

/** How many scores this address saved in the last hour. */
export async function recentScores(ip: string): Promise<number> {
  const c = config();
  if (!c) return 0;
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const res = await rest(c, `?select=id&ip=eq.${encodeURIComponent(ip)}&created_at=gte.${since}`, { method: 'HEAD', headers: { prefer: 'count=exact' } });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  return Number(res.headers.get('content-range')?.split('/')[1]) || 0;
}
