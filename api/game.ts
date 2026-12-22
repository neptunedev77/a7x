/** POST /api/game {recentSongIds} → five rounds, three spares and a signed game token. */
import { randomInt, randomUUID } from 'node:crypto';
import { generateRounds, pickSongs } from '../shared/difficulty.js';
import { mulberry32 } from '../shared/rng.js';
import { ROUNDS } from '../shared/scoring.js';
import type { GameSpec } from '../shared/types.js';
import songs from '../src/data/songs.json' with { type: 'json' };
import { signingSecret } from './_lib/db.js';
import { body, fail, json } from './_lib/http.js';
import { signGame } from './_lib/token.js';

const POOL = (songs as { id: string }[]).map((s) => s.id);
const KNOWN = new Set(POOL);

export async function POST(req: Request): Promise<Response> {
  const secret = signingSecret();
  if (!secret) return fail(503, 'setup', 'The database isn’t set up yet');
  const b = await body<{ recentSongIds: unknown }>(req);
  const recent = Array.isArray(b.recentSongIds) ? b.recentSongIds.filter((id): id is string => typeof id === 'string' && KNOWN.has(id)).slice(0, 20) : [];
  const rng = mulberry32(randomInt(2 ** 31));
  const picked = pickSongs(rng, POOL, recent, ROUNDS, 3);
  const rounds = generateRounds(rng, picked.songs);
  const gameToken = signGame({ gameId: randomUUID(), rounds, issuedAt: Date.now() }, secret);
  const spec: GameSpec = { gameToken, rounds, spares: picked.spares };
  return json(spec);
}
