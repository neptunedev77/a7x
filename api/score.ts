/** POST /api/score {gameToken, name, results} → checks a finished game and saves it. The server works out the points. */
import { points } from '../shared/scoring.js';
import { validateName } from '../shared/names.js';
import { recentScores, saveScore, signingSecret } from './_lib/db.js';
import { body, clientCountry, clientIp, clientModel, fail, json } from './_lib/http.js';
import { checkGame } from './_lib/results.js';

const MAX_PER_HOUR = 60;

export async function POST(req: Request): Promise<Response> {
  const secret = signingSecret();
  if (!secret) return fail(503, 'setup', 'The database isn’t set up yet');
  const b = await body<{ gameToken: unknown; name: unknown; results: unknown; model: unknown }>(req);
  const name = validateName(typeof b.name === 'string' ? b.name : '');
  if (!name.ok) return fail(400, 'name', name.message);
  const game = checkGame(b.gameToken, b.results, secret);
  if (!game.ok) return fail(400, game.code, game.message);

  const score = game.results.reduce((sum, r) => sum + points(r.finalRatio), 0);
  const ip = clientIp(req);
  try {
    if (ip && (await recentScores(ip)) >= MAX_PER_HOUR) return fail(429, 'rate', 'Too many games in an hour');
    await saveScore({ game_id: game.gameId, name: name.value, score, ip, country: clientCountry(req), device: clientModel(req, b.model) });
  } catch (e) {
    console.error('[score]', e);
    return fail(503, 'database', 'Couldn’t save your score');
  }
  return json({ ok: true, score });
}
