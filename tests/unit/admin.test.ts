import { afterEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '../../api/admin.ts';
import { POST as visit, sourceOf } from '../../api/visit.ts';

const PW = 'a long enough password';
const IP = { 'x-real-ip': '203.0.113.7', 'user-agent': 'Mozilla/5.0 (iPhone)', 'x-vercel-ip-country': 'PT' };
const login = (password: unknown) => POST(new Request('https://a7x.example/api/admin', { method: 'POST', body: JSON.stringify({ password }), headers: IP }));
const read = (cookie = '', q = 'days=7') => GET(new Request(`https://a7x.example/api/admin?${q}`, { headers: { cookie } }));

function supabase(fails = 0) {
  vi.stubEnv('SUPABASE_URL', 'https://db.example');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_test');
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'HEAD') return new Response(null, { headers: { 'content-range': `*/${url.includes('admin_fails') ? fails : 0}` } });
    calls.push({ url, body: init.body ? JSON.parse(init.body as string) : undefined });
    return init.method === 'POST' ? new Response(null, { status: 201 }) : new Response(url.includes('/rpc/') ? '{"visits":3}' : '[]');
  });
  return calls;
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('admin', () => {
  it('opens only with the password, and a new password signs everyone out', async () => {
    const calls = supabase();
    vi.stubEnv('A7X_ADMIN_PASSWORD', PW);
    expect((await read()).status).toBe(401);
    expect((await login('wrong')).status).toBe(401);
    expect(calls).toEqual([{ url: 'https://db.example/rest/v1/admin_fails', body: { ip: '203.0.113.7' } }]);
    const res = await login(PW);
    const set = res.headers.get('set-cookie')!;
    expect(set).toMatch(/HttpOnly; SameSite=Strict.*Secure/);
    const cookie = set.split(';')[0];
    expect(await (await read(cookie)).json()).toEqual({ visits: 3 });
    expect((await read(cookie.replace('=', '=9'))).status).toBe(401);
    vi.stubEnv('A7X_ADMIN_PASSWORD', `${PW}2`);
    expect((await read(cookie)).status).toBe(401);
    vi.stubEnv('A7X_ADMIN_PASSWORD', PW);
    vi.useFakeTimers({ now: Date.now() + 31 * 86_400_000 });
    expect((await read(cookie)).status).toBe(401);
    expect((await DELETE(new Request('https://a7x.example/api/admin'))).headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('blocks guessing, and does not exist without a proper password', async () => {
    supabase(10);
    vi.stubEnv('A7X_ADMIN_PASSWORD', PW);
    expect((await login(PW)).status).toBe(429);
    vi.stubEnv('A7X_ADMIN_PASSWORD', 'ninechars');
    expect(await (await login('ninechars')).json()).toMatchObject({ error: 'missing', message: expect.stringContaining('10 characters') });
    expect((await read()).status).toBe(404);
  });

  it('keeps a search inside its own filter', async () => {
    const calls = supabase();
    vi.stubEnv('A7X_ADMIN_PASSWORD', PW);
    const cookie = (await login(PW)).headers.get('set-cookie')!.split(';')[0];
    await read(cookie, 'view=games&before=9&name=%26a%25*');
    expect(calls[0].url).toContain('&id=lt.9&name=ilike.*%26a*');
  });
});

describe('visits', () => {
  const send = (from: string, headers: Record<string, string> = IP) => visit(new Request('https://a7x.example/api/visit', { method: 'POST', body: JSON.stringify({ from }), headers }));
  it('counts live visitors without keeping their IP', async () => {
    const calls = supabase();
    await send('www.reddit.com');
    expect(calls).toEqual([]); // not the live site
    vi.stubEnv('VERCEL_ENV', 'production');
    await send('www.reddit.com');
    await send('', { ...IP, 'user-agent': 'Googlebot/2.1' });
    expect(calls.map((c) => c.body)).toEqual([{ visitor: expect.stringMatching(/^[0-9a-f]{20}$/), source: 'Reddit', country: 'PT', device: 'iPhone' }]);
  });
  it('names the source', () => {
    expect(['', 'discord', 't.co', 'x.com', 'netflix.com', 'l.instagram.com', 7].map(sourceOf)).toEqual(['Direct', 'Discord', 'X', 'X', 'Other', 'Instagram', 'Direct']);
  });
});
