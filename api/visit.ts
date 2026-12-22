/** POST /api/visit {from} → counts one visit. Only on the live site: local runs and previews aren't visitors. */
import { saveVisit } from './_lib/db.js';
import { body, clientCountry, clientDevice, clientIp } from './_lib/http.js';

const SOURCES: [string, RegExp][] = [
  ['Reddit', /reddit|redd\.it/],
  ['Discord', /discord/],
  ['Instagram', /instagram/],
  ['TikTok', /tiktok/],
  ['WhatsApp', /whatsapp|wa\.me/],
  ['Facebook', /facebook|fb\.com|messenger/],
  ['X', /^(x|twitter|t\.co)$|(^|\.)(x|twitter)\.com$/],
  ['YouTube', /youtube|youtu\.be/],
  ['Google', /google/],
  ['bleedcode', /bleedcode\.space$/],
];

export function sourceOf(from: unknown): string {
  const f = typeof from === 'string' ? from.trim().toLowerCase().slice(0, 100) : '';
  if (!f) return 'Direct';
  return SOURCES.find(([, re]) => re.test(f))?.[0] ?? 'Other';
}

export async function POST(req: Request): Promise<Response> {
  const agent = req.headers.get('user-agent') ?? '';
  const ip = clientIp(req);
  if (process.env.VERCEL_ENV === 'production' && ip && !/bot|crawl|spider|preview|headless/i.test(agent)) {
    const b = await body<{ from: unknown }>(req);
    try {
      await saveVisit({ ip, agent, source: sourceOf(b.from), country: clientCountry(req), device: clientDevice(req) });
    } catch (e) {
      console.error('[visit]', e);
    }
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
