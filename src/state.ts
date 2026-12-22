/** Game state store + local storage (spec §11.7). The code is never stored on the client. */
import type { GameSpec, RoundResult, Song } from '../shared/types.ts';
import songsJson from './data/songs.json';

export const SONGS = songsJson as Song[];
export const SONG_BY_ID = new Map(SONGS.map((s) => [s.id, s]));
export const HOME_SONG = SONG_BY_ID.get('bat-country') ?? SONGS[0]; // City of Evil cover

export interface GameState {
  spec: GameSpec;
  songs: Song[];
  results: RoundResult[];
  round: number; // 0-based
}

export const store = {
  game: null as GameState | null,
};

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode / quota */
  }
}

export interface HistoryEntry {
  date: string;
  total: number;
  pcts: number[];
  songIds: string[];
}

export const local = {
  get best(): number {
    return read('a7x.best', 0);
  },
  get history(): HistoryEntry[] {
    return read('a7x.history', []);
  },
  get recentSongs(): string[] {
    return read('a7x.recentSongs', []);
  },
  recordGame(results: RoundResult[], total: number) {
    const entry: HistoryEntry = {
      date: new Date().toISOString(),
      total,
      pcts: results.map((r) => Math.round(r.pct * 10) / 10),
      songIds: results.map((r) => r.songId),
    };
    write('a7x.history', [entry, ...this.history].slice(0, 20));
    write('a7x.recentSongs', [...entry.songIds, ...this.recentSongs.filter((id) => !entry.songIds.includes(id))].slice(0, 10));
    const isBest = total > this.best;
    if (isBest) write('a7x.best', total);
    return isBest;
  },
};
