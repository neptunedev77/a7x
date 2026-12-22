/** Checks a finished game against its signed token before it's saved. */
import { FADER_RANGE_ST } from '../../shared/difficulty.js';
import { ratioToSemitones, ROUND_SECONDS, ROUNDS } from '../../shared/scoring.js';
import { verifyGame } from './token.js';

const TOKEN_MAX_AGE = 24 * 3600 * 1000;
const MIN_GAME_MS = ROUNDS * 3000;

export interface PlayedRound {
  finalRatio: number;
  durationMs: number;
}
export type Checked = { ok: true; gameId: string; results: PlayedRound[] } | { ok: false; code: string; message: string };

export function checkGame(token: unknown, results: unknown, secret: string, now = Date.now()): Checked {
  const bad = (code: string, message: string): Checked => ({ ok: false, code, message });
  const game = verifyGame(token, secret);
  if (!game) return bad('token', 'This game can’t be saved');
  if (now - game.issuedAt > TOKEN_MAX_AGE) return bad('expired', 'This game is too old to save');
  if (now - game.issuedAt < MIN_GAME_MS) return bad('fast', 'That was too quick');
  if (!Array.isArray(results) || results.length !== ROUNDS || game.rounds.length !== ROUNDS) return bad('results', 'Bad results');
  for (let i = 0; i < ROUNDS; i++) {
    const r = results[i] as Partial<PlayedRound> | null;
    if (!r || typeof r.finalRatio !== 'number' || typeof r.durationMs !== 'number' || !(r.finalRatio > 0)) return bad('results', 'Bad results');
    if (r.durationMs < 0 || r.durationMs > (ROUND_SECONDS + 5) * 1000) return bad('results', 'Bad results');
    // The fader reaches startOffset ± FADER_RANGE_ST (plus a little slack).
    if (Math.abs(ratioToSemitones(r.finalRatio) - game.rounds[i].startOffset) > FADER_RANGE_ST + 0.6) return bad('results', 'Bad results');
  }
  return { ok: true, gameId: game.gameId, results: results as PlayedRound[] };
}
