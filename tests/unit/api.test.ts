import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as game } from '../../api/game.ts';
import { clientModel } from '../../api/_lib/http.ts';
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

describe('the device saved with a game', () => {
  const like = (ua: string, sent?: unknown) => clientModel(new Request('https://a7x.example/', { headers: { 'user-agent': ua } }), sent);
  const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

  it('names the model on Android, from the page or the user agent', () => {
    expect(like(ANDROID, 'Pixel 8')).toBe('Pixel 8, Chrome');
    expect(like(ANDROID, '')).toBe('Android phone, Chrome');
    expect(like('Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 Instagram 300.0.0.0')).toBe('SM-S918B, Instagram');
    expect(like('Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0')).toBe('Android phone, Firefox');
  });

  it('gives the system and browser everywhere else, whatever the page says', () => {
    expect(like('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 'iPhone 99')).toBe('iPhone, Safari');
    expect(like('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1')).toBe('iPhone, Chrome');
    expect(like('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0')).toBe('Windows, Edge');
  });

  it('keeps what the page sends short and plain', () => {
    expect(like(ANDROID, `<img src=x>${'a'.repeat(200)}`)).toMatch(/^[\w .+()-]{1,40}, Chrome$/);
    expect(like(ANDROID, { model: 'x' })).toBe('Android phone, Chrome');
  });
});
