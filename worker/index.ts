import { DurableObject } from 'cloudflare:workers';

interface ScoreRow {
  nick: string;
  score: number;
  updated_at: number;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LEADERBOARD: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

const MAX_SCORE = 2_000_000;
const TOP_LIMIT = 10;
const STORE_LIMIT = 100;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_HITS = 25;

function sanitizeNick(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2 || cleaned.length > 14) return null;
  if (!/^[A-Za-z0-9_.\- ]+$/.test(cleaned)) return null;
  return cleaned;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export class LeaderboardDO extends DurableObject {
  private rateMap = new Map<string, { count: number; resetAt: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS scores (
          nick_key TEXT PRIMARY KEY,
          nick TEXT NOT NULL,
          score INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_scores_rank
          ON scores (score DESC, updated_at ASC)
      `);
    });
  }

  private getSnapshot() {
    const rows = this.ctx.storage.sql
      .exec(
        'SELECT nick, score, updated_at FROM scores ORDER BY score DESC, updated_at ASC LIMIT ?',
        TOP_LIMIT,
      )
      .toArray() as unknown as ScoreRow[];

    const totalRow = this.ctx.storage.sql
      .exec('SELECT COUNT(*) AS total FROM scores')
      .toArray()[0] as { total?: number } | undefined;

    const top = rows.map((r, idx) => ({
      rank: idx + 1,
      nick: r.nick,
      score: Number(r.score),
      updatedAt: Number(r.updated_at),
    }));

    return {
      top,
      champion: top[0] ? { nick: top[0].nick, score: top[0].score } : null,
      totalPlayers: Number(totalRow?.total ?? 0),
    };
  }

  private checkRateLimit(ip: string): boolean {
    const now = Date.now();
    // Periodically clean expired entries
    if (this.rateMap.size > 200) {
      for (const [k, v] of this.rateMap) {
        if (v.resetAt <= now) this.rateMap.delete(k);
      }
    }
    const cur = this.rateMap.get(ip);
    if (!cur || cur.resetAt <= now) {
      this.rateMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (cur.count >= RATE_MAX_HITS) return false;
    cur.count += 1;
    return true;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      return json(this.getSnapshot());
    }

    if (request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') || 'anon';
      if (!this.checkRateLimit(ip)) {
        return json({ error: 'Too many submissions. Try again soon.' }, 429);
      }

      const contentLen = Number(request.headers.get('content-length') || 0);
      if (contentLen > 1024) {
        return json({ error: 'Payload too large.' }, 413);
      }

      let body: { nick?: unknown; score?: unknown };
      try {
        body = (await request.json()) as { nick?: unknown; score?: unknown };
      } catch {
        return json({ error: 'Invalid JSON body.' }, 400);
      }

      const nick = sanitizeNick(body.nick);
      if (!nick) {
        return json({ error: 'Invalid nickname (2–14 chars: A-Z, 0-9, _ - .).' }, 400);
      }

      const score = Math.floor(Number(body.score));
      if (!Number.isFinite(score) || score < 1 || score > MAX_SCORE) {
        return json({ error: 'Invalid score.' }, 400);
      }

      const nickKey = nick.toLowerCase();
      const now = Date.now();

      const existing = this.ctx.storage.sql
        .exec('SELECT score FROM scores WHERE nick_key = ?', nickKey)
        .toArray()[0] as { score?: number } | undefined;

      const prevScore = existing ? Number(existing.score) : 0;
      const improved = score > prevScore;

      if (!existing) {
        this.ctx.storage.sql.exec(
          'INSERT INTO scores (nick_key, nick, score, updated_at) VALUES (?, ?, ?, ?)',
          nickKey,
          nick,
          score,
          now,
        );
      } else if (improved) {
        this.ctx.storage.sql.exec(
          'UPDATE scores SET nick = ?, score = ?, updated_at = ? WHERE nick_key = ?',
          nick,
          score,
          now,
          nickKey,
        );
      }

      // Prune beyond STORE_LIMIT so SQLite stays compact
      this.ctx.storage.sql.exec(
        `DELETE FROM scores WHERE nick_key NOT IN (
          SELECT nick_key FROM scores ORDER BY score DESC, updated_at ASC LIMIT ?
        )`,
        STORE_LIMIT,
      );

      const bestScore = Math.max(prevScore, score);
      const rankRow = this.ctx.storage.sql
        .exec(
          `SELECT COUNT(*) + 1 AS rank FROM scores
           WHERE score > ? OR (score = ? AND updated_at < (SELECT updated_at FROM scores WHERE nick_key = ?))`,
          bestScore,
          bestScore,
          nickKey,
        )
        .toArray()[0] as { rank?: number } | undefined;

      const snapshot = this.getSnapshot();
      return json({
        saved: true,
        improved,
        entry: {
          nick,
          score: bestScore,
          rank: Number(rankRow?.rank ?? 1),
        },
        ...snapshot,
      });
    }

    return json({ error: 'Method not allowed.' }, 405);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/leaderboard' || url.pathname === '/api/leaderboard/') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204 });
      }
      const id = env.LEADERBOARD.idFromName('neon-drift-84-global');
      const stub = env.LEADERBOARD.get(id);
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
