export type LeaderboardEntry = {
  rank: number;
  nick: string;
  score: number;
  updatedAt: number;
};

export type LeaderboardSnapshot = {
  top: LeaderboardEntry[];
  champion: { nick: string; score: number } | null;
  totalPlayers: number;
};

export type SubmitScoreResult = LeaderboardSnapshot & {
  saved: boolean;
  improved: boolean;
  entry: {
    nick: string;
    score: number;
    rank: number;
  };
};

const NICK_KEY = 'neondrift_nick';
const API_URL = '/api/leaderboard';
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

export async function fetchLeaderboard(): Promise<LeaderboardSnapshot | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(API_URL, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LeaderboardSnapshot>;
    if (!Array.isArray(data.top)) return null;
    return {
      top: data.top,
      champion: data.champion ?? null,
      totalPlayers: Number(data.totalPlayers ?? data.top.length),
    };
  } catch {
    return null;
  }
}

export async function submitLeaderboardScore(
  nick: string,
  score: number,
): Promise<SubmitScoreResult | null> {
  const clean = sanitizeNick(nick);
  const pts = Math.floor(score);
  if (!isValidNick(clean) || !Number.isFinite(pts) || pts < 1) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ nick: clean, score: pts }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<SubmitScoreResult>;
    if (!data.saved || !Array.isArray(data.top) || !data.entry) return null;
    return data as SubmitScoreResult;
  } catch {
    return null;
  }
}
