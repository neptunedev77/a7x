import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as game } from '../../api/game.ts';
import { POST as score } from '../../api/score.ts';
import { semitonesToRatio } from '../../shared/scoring.ts';
import type { GameSpec } from '../../shared/types.ts';

const req = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://a7x.example/api/${path}`, { method: 'POST', body: JSON.stringify(body), headers });
const start = async () => (await (await game(req('game', { recentSongIds: [] }))).json()) as GameSpec;
const perfect = Array.from({ length: 5 }, () => ({ finalRatio: 1, durationMs: 9000 }));
const PHONE = { 'x-real-ip': '203.0.113.7', 'x-vercel-ip-country': 'PT', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' };

/** Stands in for Supabase: remembers what was sent. */
function supabase({ recent = 0, status = 201 } = {}) {
  vi.stubEnv('SUPABASE_URL', 'https://db.example/');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_test');
  const rows: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `*/${recent}` } });
    if (status < 300) rows.push(JSON.parse(init.body as string));
    return new Response(null, { status });
  });
  return rows;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('scores', () => {
  it('saves the name, score, IP, country and device of a finished game', async () => {
    const rows = supabase();
    vi.useFakeTimers();
    const g = await start();
    vi.setSystemTime(Date.now() + 60_000);
    const res = await score(req('score', { gameToken: g.gameToken, name: '  Matt  S ', results: perfect }, PHONE));
    expect(await res.json()).toEqual({ ok: true, score: 5000 });
    expect(rows).toEqual([{ game_id: expect.any(String), name: 'Matt S', score: 5000, ip: '203.0.113.7', country: 'PT', device: 'iPhone' }]);
  });

  it('refuses made-up games, impossible results and bad names', async () => {
    const rows = supabase();
    vi.useFakeTimers();
    const g = await start();
    const send = (b: object) => score(req('score', { gameToken: g.gameToken, name: 'Matt', results: perfect, ...b }, PHONE));
    expect((await send({})).status).toBe(400); // finished the moment it started
    vi.setSystemTime(Date.now() + 60_000);
    expect((await send({ gameToken: `${g.gameToken}x` })).status).toBe(400);
    expect((await send({ name: 'x' })).status).toBe(400);
    expect((await send({ results: perfect.slice(1) })).status).toBe(400);
    expect((await send({ results: perfect.map((r) => ({ ...r, finalRatio: semitonesToRatio(24) })) })).status).toBe(400);
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    expect((await send({})).status).toBe(400); // a day old
    expect(rows).toEqual([]);
  });

  it('limits one address, and asks to try again when the database is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    supabase({ recent: 60 });
    const g = await start();
    vi.setSystemTime(Date.now() + 60_000);
    const send = () => score(req('score', { gameToken: g.gameToken, name: 'Matt', results: perfect }, PHONE));
    expect((await send()).status).toBe(429);
    supabase({ status: 500 });
    expect((await send()).status).toBe(503);
  });

  it('says so on Vercel before Supabase is set up', async () => {
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('SUPABASE_URL', '');
    expect((await game(req('game', {}))).status).toBe(503);
  });
});
