/** Small helpers shared by the API handlers (Web-standard Request/Response). */

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export const fail = (status: number, code: string, message: string) => json({ error: code, message }, status);

export async function body<T>(req: Request): Promise<Partial<T>> {
  try {
    const b = (await req.json()) as unknown;
    return b && typeof b === 'object' ? (b as Partial<T>) : {};
  } catch {
    return {};
  }
}

/** Vercel sets these headers itself, so a player can't fake them. */
export const clientIp = (req: Request): string | null =>
  (req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim() || null;
export const clientCountry = (req: Request): string | null => req.headers.get('x-vercel-ip-country');

/** "iPhone", "Android phone", "Windows"… from the browser's user agent. */
export function clientDevice(req: Request): string {
  const ua = req.headers.get('user-agent') ?? '';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Macintosh/.test(ua)) return 'Mac'; // recent iPads say this too
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Other';
}

const BROWSERS: [string, RegExp][] = [
  // Apps with a browser inside come first: they also name the browser they're built on.
  ['Instagram', /Instagram/],
  ['Facebook', /FBAN|FBAV/],
  ['TikTok', /musical_ly|BytedanceWebview|TikTok/i],
  ['Edge', /Edg(e|A|iOS)?\//],
  ['Opera', /OPR\/|OPT\//],
  ['Samsung Internet', /SamsungBrowser/],
  ['DuckDuckGo', /DuckDuckGo|Ddg\//],
  ['Firefox', /Firefox|FxiOS/],
  ['Chrome', /Chrome|CriOS/],
  ['Safari', /Version\/.*Safari/],
];

/**
 * "Pixel 8, Chrome", "iPhone, Safari", "Windows, Firefox": for the list of games on /admin.
 * Only Android tells the model: Chrome gives it to the page (`sent`), some others write it in the user agent.
 */
export function clientModel(req: Request, sent: unknown): string {
  const ua = req.headers.get('user-agent') ?? '';
  let device = clientDevice(req);
  if (device.startsWith('Android')) {
    const inAgent = /Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/.exec(ua)?.[1] ?? '';
    const model = [sent, inAgent]
      .map((m) => (typeof m === 'string' ? m.replace(/[^\w .+()-]/g, '').trim().slice(0, 40) : ''))
      // "K" is what Chrome writes instead of the model; the others aren't models either.
      .find((m) => m.length > 1 && !/^(Mobile|Tablet|wv|rv.*|[a-z]{2}-[a-z]{2})$/i.test(m));
    if (model) device = model;
  }
  const browser = BROWSERS.find(([, re]) => re.test(ua))?.[0];
  return browser ? `${device}, ${browser}` : device;
}
