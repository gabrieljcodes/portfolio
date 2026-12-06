import type { InputSpan } from '../shared/sim';
import type { PlayableGameId } from './arcade-catalog';

export type LeaderboardEntry = {
  rank: number;
  nick: string;
  score: number;
  updatedAt: number;
};

export type LeaderboardSnapshot = {
  game: PlayableGameId;
  top: LeaderboardEntry[];
  champion: { nick: string; score: number } | null;
  totalPlayers: number;
};

export type AllLeaderboards = Record<PlayableGameId, LeaderboardSnapshot>;

export type VerifiedRunSession = {
  runId: string;
  seed: number;
  game: PlayableGameId;
};

export type RunReplayPayload = {
  game: PlayableGameId;
  runId: string | null;
  nick: string;
  clientScore: number;
  ticks: number;
  inputs: InputSpan[];
  untrustedInputs: number;
};

export type SubmitScoreOutcome =
  | {
      ok: true;
      verified: boolean;
      improved: boolean;
      entry: { nick: string; score: number; rank: number };
      snapshot: LeaderboardSnapshot;
    }
  | {
      ok: false;
      rejected: boolean;
      code: string;
    };

const NICK_KEY = 'neondrift_nick';
const API_LEADERBOARD = '/api/leaderboard';
const API_RUN_START = '/api/run/start';
const NICK_RE = /^[A-Za-z0-9_.\- ]{2,14}$/;

export function sanitizeNick(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function isValidNick(raw: string): boolean {
  const clean = sanitizeNick(raw);
  return NICK_RE.test(clean);
}

export function getStoredNick(): string {
  try {
    const saved = localStorage.getItem(NICK_KEY) || '';
    return isValidNick(saved) ? sanitizeNick(saved) : '';
  } catch {
    return '';
  }
}

export function setStoredNick(raw: string): string {
  const clean = sanitizeNick(raw);
  if (isValidNick(clean)) {
    try {
      localStorage.setItem(NICK_KEY, clean);
    } catch {
      /* ignore storage errors */
    }
    return clean;
  }
  return '';
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function fetchAllLeaderboards(): Promise<AllLeaderboards | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`${API_LEADERBOARD}?all=1`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { games?: Partial<AllLeaderboards> };
    if (
      !data.games ||
      !data.games.neondrift ||
      !data.games.invaders ||
      !data.games.breaker ||
      !data.games.guitar
    ) return null;
    return data.games as AllLeaderboards;
  } catch {
    return null;
  }
}

export async function startVerifiedRun(
  nick: string,
  game: PlayableGameId,
  song?: number,
): Promise<VerifiedRunSession | null> {
  const clean = sanitizeNick(nick);
  if (!isValidNick(clean)) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(API_RUN_START, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ nick: clean, game, ...(song !== undefined ? { song } : {}) }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<VerifiedRunSession>;
    if (typeof data.runId !== 'string' || typeof data.seed !== 'number') return null;
    return { runId: data.runId, seed: data.seed >>> 0, game };
  } catch {
    return null;
  }
}

export async function submitLeaderboardReplay(
  payload: RunReplayPayload,
): Promise<SubmitScoreOutcome> {
  const clean = sanitizeNick(payload.nick);
  if (!payload.runId || !isValidNick(clean) || payload.ticks < 1) {
    return { ok: false, rejected: false, code: 'no_session' };
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const res = await fetch(API_LEADERBOARD, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        runId: payload.runId,
        game: payload.game,
        nick: clean,
        ticks: payload.ticks,
        inputs: payload.inputs,
        clientScore: Math.floor(payload.clientScore),
        untrustedInputs: payload.untrustedInputs,
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const data = (await res.json().catch(() => ({}))) as {
      saved?: boolean;
      verified?: boolean;
      improved?: boolean;
      code?: string;
      entry?: { nick: string; score: number; rank: number };
      top?: LeaderboardEntry[];
      champion?: { nick: string; score: number } | null;
      totalPlayers?: number;
    };
    if (res.ok && data.saved && data.entry && Array.isArray(data.top)) {
      return {
        ok: true,
        verified: Boolean(data.verified),
        improved: Boolean(data.improved),
        entry: data.entry,
        snapshot: {
          game: payload.game,
          top: data.top,
          champion: data.champion ?? null,
          totalPlayers: Number(data.totalPlayers ?? data.top.length),
        },
      };
    }
    return {
      ok: false,
      rejected: res.status === 403,
      code: data.code || `http_${res.status}`,
    };
  } catch {
    return { ok: false, rejected: false, code: 'network' };
  }
}
