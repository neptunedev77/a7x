/**
 * The scores table in Supabase, over its REST API (no client library needed).
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY (the older service_role key works too).
 * On the local dev server without them, scores go to .data/scores.jsonl instead.
 */
import { createHash, createHmac } from 'node:crypto';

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

function rest(c: { url: string; key: string }, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${c.url}/rest/v1/${path}`, {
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
  const res = await rest(c, 'scores?on_conflict=game_id', {
    method: 'POST',
    headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
}

/** How many scores this address saved in the last hour. */
export async function recentScores(ip: string): Promise<number> {
  return recent('scores', `&ip=eq.${encodeURIComponent(ip)}`);
}

/** Rows added to a table in the last hour that match a filter. */
async function recent(table: string, filter = ''): Promise<number> {
  const c = config();
  if (!c) return 0;
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const res = await rest(c, `${table}?select=id&created_at=gte.${since}${filter}`, { method: 'HEAD', headers: { prefer: 'count=exact' } });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  return Number(res.headers.get('content-range')?.split('/')[1]) || 0;
}

async function insert(table: string, row: object): Promise<void> {
  const c = config();
  if (!c) return;
  const res = await rest(c, table, { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
}

async function read<T>(path: string): Promise<T> {
  const c = config();
  if (!c) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are not set');
  const res = await rest(c, path);
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

// ───── Visits and the admin page (supabase/admin.sql)

/** Counts a visit. The address is scrambled first, so the visits table never holds an IP. */
export async function saveVisit(v: { ip: string; agent: string; source: string; country: string | null; device: string }): Promise<void> {
  const secret = signingSecret();
  if (!secret) return;
  const visitor = createHmac('sha256', secret).update(`visitor:${v.ip}|${v.agent}`).digest('hex').slice(0, 20);
  if ((await recent('visits', `&visitor=eq.${visitor}`)) >= 20) return;
  await insert('visits', { visitor, source: v.source, country: v.country, device: v.device });
}

export const saveAdminFail = (ip: string | null) => insert('admin_fails', { ip });
export const recentAdminFails = (ip: string | null) => recent('admin_fails', ip ? `&ip=eq.${encodeURIComponent(ip)}` : '');
export const allRecentAdminFails = () => recent('admin_fails');

export const adminStats = (days: number) => read<Record<string, unknown>>(`rpc/admin_stats?days=${days}`);

export interface GameRow {
  id: number;
  created_at: string;
  name: string;
  score: number;
  country: string | null;
  device: string | null;
  ip: string | null;
}
/** Finished games, newest first, 50 at a time. `before` is the last id already shown. */
export async function listGames(before: number, name: string): Promise<{ games: GameRow[]; more: boolean }> {
  const PAGE = 50;
  const find = name.replace(/[*%_\\]/g, '').trim().slice(0, 16);
  const rows = await read<GameRow[]>(
    `scores?select=id,created_at,name,score,country,device,ip&order=id.desc&limit=${PAGE + 1}` +
      (before > 0 ? `&id=lt.${before}` : '') +
      (find ? `&name=ilike.${encodeURIComponent(`*${find}*`)}` : ''),
  );
  return { games: rows.slice(0, PAGE), more: rows.length > PAGE };
}
