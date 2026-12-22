/** API client. A game still works with no connection or no API: it's picked here instead, and just isn't saved. */
import { generateRounds, pickSongs } from '../../shared/difficulty.ts';
import { ROUNDS } from '../../shared/scoring.ts';
import type { GameSpec, RoundResult } from '../../shared/types.ts';
import { SONGS, SONG_BY_ID } from '../state.ts';

function post(path: string, body: unknown, timeout: number, keepalive = false): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  return fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: ctl.signal,
    keepalive,
  }).finally(() => clearTimeout(t));
}

/** Counts this visit once per tab, with where it came from: ?from=discord in the link, or the site that linked here. */
export function countVisit() {
  try {
    if (sessionStorage.getItem('a7x.visit') || navigator.webdriver) return;
    sessionStorage.setItem('a7x.visit', '1');
    const from = new URLSearchParams(location.search).get('from') ?? (document.referrer ? new URL(document.referrer).hostname : '');
    void post('/api/visit', { from: from.slice(0, 100) }, 8000, true).catch(() => {});
  } catch {
    /* no storage: not counted */
  }
}

export function localGame(recent: string[]): GameSpec {
  const { songs, spares } = pickSongs(Math.random, SONGS.map((s) => s.id), recent, ROUNDS, 3);
  return { gameToken: null, rounds: generateRounds(Math.random, songs), spares };
}

/** Next game from the server (signed token), or a local one if unreachable. */
export async function newGame(recent: string[]): Promise<GameSpec> {
  try {
    const res = await post('/api/game', { recentSongIds: recent }, 2500);
    const g = (await res.json()) as GameSpec;
    if (res.ok && g.rounds?.length === ROUNDS && g.rounds.every((r) => SONG_BY_ID.has(r.songId))) return g;
  } catch {
    /* offline or no API */
  }
  return localGame(recent);
}

// The phone's model, which only Chrome-like browsers on Android tell. Asked for early, so sending a score never waits for it.
let model = '';
const hints = (navigator as { userAgentData?: { mobile: boolean; platform: string; getHighEntropyValues(h: string[]): Promise<{ model?: string }> } }).userAgentData;
if (hints?.platform === 'Android') {
  hints
    .getHighEntropyValues(['model'])
    .then((v) => (model = v.model ?? ''))
    .catch(() => {});
}

export interface Finished {
  gameToken: string;
  name: string;
  results: RoundResult[];
}

/** Sends a finished game. 'retry' when it may work later (no connection, server trouble), 'refused' when it never will. */
export async function sendScore(f: Finished): Promise<'saved' | 'retry' | 'refused'> {
  try {
    const results = f.results.map((r) => ({ finalRatio: r.finalRatio, durationMs: r.durationMs }));
    const res = await post('/api/score', { gameToken: f.gameToken, name: f.name, results, model }, 8000, true);
    if (res.ok) return 'saved';
    return res.status >= 500 || res.status === 429 ? 'retry' : 'refused';
  } catch {
    return 'retry';
  }
}
