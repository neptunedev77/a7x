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
