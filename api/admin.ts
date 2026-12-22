/**
 * The owner's page, /admin.
 *  POST   {password}                  → signs in: a cookie that lasts 30 days on this browser.
 *  GET    ?days=1..366                → the numbers for that period.
 *  GET    ?view=games&before=&name=   → finished games, 50 at a time.
 *  DELETE                             → signs out.
 * The password is A7X_ADMIN_PASSWORD (10 characters or more). Without it, every call answers 404.
 * Changing it signs every browser out.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { adminStats, allRecentAdminFails, listGames, recentAdminFails, saveAdminFail, signingSecret } from './_lib/db.js';
import { body, clientIp, fail, json } from './_lib/http.js';

const COOKIE = 'a7x_admin';
const MAX_AGE = 30 * 24 * 3600;

function setup(): { password: string; secret: string } | null {
  const password = process.env.A7X_ADMIN_PASSWORD ?? '';
  const secret = signingSecret();
  return password.length >= 10 && secret ? { password, secret } : null;
}
const missing = () => fail(404, 'missing', 'Not found');
const broken = (e: unknown) => {
  console.error('[admin]', e);
  return fail(503, 'database', 'Couldn’t read the database. Has supabase/admin.sql been run?');
};

const digest = (s: string) => createHash('sha256').update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
const sign = (exp: number, s: { password: string; secret: string }) => createHmac('sha256', s.secret).update(`admin:${exp}:${s.password}`).digest('base64url');

function cookie(req: Request, value: string, maxAge: number) {
  const secure = process.env.VERCEL || new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return { 'set-cookie': `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}` };
}

function signedIn(req: Request, s: { password: string; secret: string }): boolean {
  const value = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
  const [exp, sig] = value.split('.');
  return Number(exp) > Date.now() && !!sig && same(sig, sign(Number(exp), s));
}

export async function POST(req: Request): Promise<Response> {
  const s = setup();
  // Says what's wrong with the setup, never anything about the password itself.
  if (!s) return fail(404, 'missing', process.env.A7X_ADMIN_PASSWORD ? 'The password in Vercel needs at least 10 characters' : 'No password is set up yet: add A7X_ADMIN_PASSWORD in Vercel, then redeploy');
  const ip = clientIp(req);
  const b = await body<{ password: unknown }>(req);
  try {
    if ((await recentAdminFails(ip)) >= 10 || (await allRecentAdminFails()) >= 100) return fail(429, 'rate', 'Too many tries. Try again in an hour');
    if (typeof b.password !== 'string' || !same(b.password, s.password)) {
      await saveAdminFail(ip);
      return fail(401, 'password', 'That’s not it');
    }
  } catch (e) {
    return broken(e);
  }
  const exp = Date.now() + MAX_AGE * 1000;
  return json({ ok: true }, 200, cookie(req, `${exp}.${sign(exp, s)}`, MAX_AGE));
}

export async function DELETE(req: Request): Promise<Response> {
  return json({ ok: true }, 200, cookie(req, '', 0));
}

export async function GET(req: Request): Promise<Response> {
  const s = setup();
  if (!s) return missing();
  if (!signedIn(req, s)) return fail(401, 'signin', 'Sign in');
  const q = new URL(req.url).searchParams;
  try {
    if (q.get('view') === 'games') return json(await listGames(Math.trunc(Number(q.get('before'))) || 0, q.get('name') ?? ''));
    return json(await adminStats(Math.min(366, Math.max(1, Math.trunc(Number(q.get('days'))) || 7))));
  } catch (e) {
    return broken(e);
  }
}
