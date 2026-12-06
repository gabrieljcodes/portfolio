import { DurableObject } from 'cloudflare:workers';
import {
  verifyReplay,
  MAX_INPUT_TRANSITIONS,
  MAX_REPLAY_TICKS,
  type InputSpan,
} from '../shared/sim';

interface ScoreRow {
  nick: string;
  score: number;
  updated_at: number;
}

interface ActiveRunRow {
  run_id: string;
  nick_key: string;
  seed: number;
  started_at: number;
  ip_hash: string;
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
const RUN_TTL_MS = 35 * 60 * 1000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const START_RATE_MAX = 45;
const SUBMIT_RATE_MAX = 30;
const NICK_WINDOW_MS = 60 * 60 * 1000;
const MAX_NICKS_PER_IP = 6;
const MAX_BODY_BYTES = 96 * 1024;

function sanitizeNick(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2 || cleaned.length > 14) return null;
  if (!/^[A-Za-z0-9_.\- ]+$/.test(cleaned)) return null;
  return cleaned;
}

/** Fast non-reversible IP fingerprint so raw client IPs are never stored in SQLite */
function hashIp(ip: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < ip.length; i++) {
    const c = ip.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function randomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] || 1) >>> 0;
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
  private startRate = new Map<string, { count: number; resetAt: number }>();
  private submitRate = new Map<string, { count: number; resetAt: number }>();
  private ipNicks = new Map<string, { nicks: Set<string>; resetAt: number }>();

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
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS active_runs (
          run_id TEXT PRIMARY KEY,
          nick_key TEXT NOT NULL,
          seed INTEGER NOT NULL,
          started_at INTEGER NOT NULL,
          ip_hash TEXT NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_runs_started
          ON active_runs (started_at ASC)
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

  private checkRate(
    bucket: Map<string, { count: number; resetAt: number }>,
    key: string,
    maxHits: number,
  ): boolean {
    const now = Date.now();
    if (bucket.size > 250) {
      for (const [k, v] of bucket) {
        if (v.resetAt <= now) bucket.delete(k);
      }
    }
    const cur = bucket.get(key);
    if (!cur || cur.resetAt <= now) {
      bucket.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (cur.count >= maxHits) return false;
    cur.count += 1;
    return true;
  }

  private checkNickQuota(ipHash: string, nickKey: string): boolean {
    const now = Date.now();
    if (this.ipNicks.size > 250) {
      for (const [k, v] of this.ipNicks) {
        if (v.resetAt <= now) this.ipNicks.delete(k);
      }
    }
    let rec = this.ipNicks.get(ipHash);
    if (!rec || rec.resetAt <= now) {
      rec = { nicks: new Set<string>(), resetAt: now + NICK_WINDOW_MS };
      this.ipNicks.set(ipHash, rec);
    }
    if (rec.nicks.has(nickKey)) return true;
    if (rec.nicks.size >= MAX_NICKS_PER_IP) return false;
    rec.nicks.add(nickKey);
    return true;
  }

  private pruneOldRuns(now: number) {
    this.ctx.storage.sql.exec('DELETE FROM active_runs WHERE started_at < ?', now - RUN_TTL_MS);
  }

  private async handleRunStart(request: Request, ipHash: string): Promise<Response> {
    if (!this.checkRate(this.startRate, ipHash, START_RATE_MAX)) {
      return json({ error: 'Too many run starts. Slow down a bit.' }, 429);
    }

    const contentLen = Number(request.headers.get('content-length') || 0);
    if (contentLen > 1024) {
      return json({ error: 'Payload too large.' }, 413);
    }

    let body: { nick?: unknown };
    try {
      body = (await request.json()) as { nick?: unknown };
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }

    const nick = sanitizeNick(body.nick);
    if (!nick) {
      return json({ error: 'Invalid nickname.' }, 400);
    }

    const nickKey = nick.toLowerCase();
    const now = Date.now();
    this.pruneOldRuns(now);

    // Limit open runs per IP to 5 (evict oldest) so abandoned restarts don't pile up
    this.ctx.storage.sql.exec(
      `DELETE FROM active_runs WHERE ip_hash = ? AND run_id NOT IN (
        SELECT run_id FROM active_runs WHERE ip_hash = ? ORDER BY started_at DESC LIMIT 4
      )`,
      ipHash,
      ipHash,
    );

    const runId = crypto.randomUUID();
    const seed = randomSeed();

    this.ctx.storage.sql.exec(
      'INSERT INTO active_runs (run_id, nick_key, seed, started_at, ip_hash) VALUES (?, ?, ?, ?, ?)',
      runId,
      nickKey,
      seed,
      now,
      ipHash,
    );

    return json({ runId, seed });
  }

  private async handleScoreSubmit(request: Request, ipHash: string): Promise<Response> {
    if (!this.checkRate(this.submitRate, ipHash, SUBMIT_RATE_MAX)) {
      return json({ saved: false, code: 'rate_limit', error: 'Too many submissions.' }, 429);
    }

    const contentLen = Number(request.headers.get('content-length') || 0);
    if (contentLen > MAX_BODY_BYTES) {
      return json({ saved: false, code: 'payload_too_large', error: 'Replay too large.' }, 413);
    }

    let rawText: string;
    try {
      rawText = await request.text();
    } catch {
      return json({ saved: false, code: 'bad_body', error: 'Invalid request body.' }, 400);
    }
    if (rawText.length > MAX_BODY_BYTES) {
      return json({ saved: false, code: 'payload_too_large', error: 'Replay too large.' }, 413);
    }

    let body: {
      runId?: unknown;
      nick?: unknown;
      ticks?: unknown;
      inputs?: unknown;
      clientScore?: unknown;
      untrustedInputs?: unknown;
    };
    try {
      body = JSON.parse(rawText);
    } catch {
      return json({ saved: false, code: 'bad_json', error: 'Invalid JSON.' }, 400);
    }

    const nick = sanitizeNick(body.nick);
    if (!nick) {
      return json({ saved: false, code: 'invalid_nick', error: 'Invalid nickname.' }, 400);
    }

    const runId = typeof body.runId === 'string' ? body.runId.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(runId)) {
      return json({ saved: false, code: 'missing_session', error: 'Verified run session required.' }, 403);
    }

    const now = Date.now();
    this.pruneOldRuns(now);

    const run = this.ctx.storage.sql
      .exec(
        'SELECT run_id, nick_key, seed, started_at, ip_hash FROM active_runs WHERE run_id = ?',
        runId,
      )
      .toArray()[0] as unknown as ActiveRunRow | undefined;

    if (!run) {
      return json({ saved: false, code: 'invalid_or_used_session', error: 'Run session invalid or already submitted.' }, 403);
    }

    // Consume single-use run token immediately to prevent replay / race attacks
    this.ctx.storage.sql.exec('DELETE FROM active_runs WHERE run_id = ?', runId);

    const nickKey = nick.toLowerCase();
    if (run.nick_key !== nickKey) {
      return json({ saved: false, code: 'nick_mismatch', error: 'Nickname does not match run session.' }, 403);
    }
    if (run.ip_hash !== ipHash) {
      return json({ saved: false, code: 'ip_mismatch', error: 'Session origin mismatch.' }, 403);
    }

    // Reject synthetic untrusted DOM input injection
    if (Number(body.untrustedInputs || 0) > 0) {
      return json({ saved: false, code: 'untrusted_input', error: 'Automated input detected.' }, 403);
    }

    const ticks = Number(body.ticks);
    if (!Number.isInteger(ticks) || ticks < 1 || ticks > MAX_REPLAY_TICKS) {
      return json({ saved: false, code: 'invalid_ticks', error: 'Invalid run length.' }, 400);
    }
    if (!Array.isArray(body.inputs) || body.inputs.length > MAX_INPUT_TRANSITIONS) {
      return json({ saved: false, code: 'invalid_inputs', error: 'Invalid replay log.' }, 400);
    }

    // Wall-clock timing guard against fast-forward and slow-motion speedhacks
    const realElapsedMs = Math.max(0, now - Number(run.started_at));
    const simMs = (ticks / 60) * 1000;

    if (simMs > realElapsedMs * 1.07 + 1600) {
      return json({ saved: false, code: 'speedhack_fast', error: 'Run speed anomaly detected.' }, 403);
    }
    if (simMs >= 4000 && realElapsedMs > simMs * 1.28 + 4500) {
      return json({ saved: false, code: 'speedhack_slow', error: 'Run timing anomaly detected (paused/slow-mo).' }, 403);
    }

    // Authoritative server-side 60 Hz deterministic replay verification
    const replay = verifyReplay(Number(run.seed) >>> 0, ticks, body.inputs as InputSpan[]);
    if (!replay.ok) {
      return json({ saved: false, code: replay.reason, error: 'Replay verification failed.' }, 403);
    }

    // Detect client-side memory tampering (deterministic sim matches within <= 2 pts)
    if (body.clientScore !== undefined) {
      const claimed = Math.floor(Number(body.clientScore));
      if (!Number.isFinite(claimed) || Math.abs(claimed - replay.score) > 2) {
        return json({ saved: false, code: 'score_tampered', error: 'Score integrity check failed.' }, 403);
      }
    }

    const verifiedScore = Math.min(MAX_SCORE, Math.max(0, replay.score));
    if (verifiedScore < 1) {
      return json({ saved: false, code: 'zero_score', error: 'Score too low to rank.' }, 400);
    }

    if (!this.checkNickQuota(ipHash, nickKey)) {
      return json({ saved: false, code: 'nick_flood', error: 'Too many different nicknames from this connection.' }, 429);
    }

    const existing = this.ctx.storage.sql
      .exec('SELECT score FROM scores WHERE nick_key = ?', nickKey)
      .toArray()[0] as { score?: number } | undefined;

    const prevScore = existing ? Number(existing.score) : 0;
    const improved = verifiedScore > prevScore;

    if (!existing) {
      this.ctx.storage.sql.exec(
        'INSERT INTO scores (nick_key, nick, score, updated_at) VALUES (?, ?, ?, ?)',
        nickKey,
        nick,
        verifiedScore,
        now,
      );
    } else if (improved) {
      this.ctx.storage.sql.exec(
        'UPDATE scores SET nick = ?, score = ?, updated_at = ? WHERE nick_key = ?',
        nick,
        verifiedScore,
        now,
        nickKey,
      );
    }

    this.ctx.storage.sql.exec(
      `DELETE FROM scores WHERE nick_key NOT IN (
        SELECT nick_key FROM scores ORDER BY score DESC, updated_at ASC LIMIT ?
      )`,
      STORE_LIMIT,
    );

    const bestScore = Math.max(prevScore, verifiedScore);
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
      verified: true,
      improved,
      entry: {
        nick,
        score: bestScore,
        rank: Number(rankRow?.rank ?? 1),
      },
      ...snapshot,
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const ipHash = hashIp(request.headers.get('cf-connecting-ip') || 'anon');

    if (url.pathname === '/api/run/start' || url.pathname === '/api/run/start/') {
      if (request.method === 'POST') return this.handleRunStart(request, ipHash);
      return json({ error: 'Method not allowed.' }, 405);
    }

    if (url.pathname === '/api/leaderboard' || url.pathname === '/api/leaderboard/') {
      if (request.method === 'GET') return json(this.getSnapshot());
      if (request.method === 'POST') return this.handleScoreSubmit(request, ipHash);
      return json({ error: 'Method not allowed.' }, 405);
    }

    return json({ error: 'Not found.' }, 404);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.pathname === '/api/leaderboard' ||
      url.pathname === '/api/leaderboard/' ||
      url.pathname === '/api/run/start' ||
      url.pathname === '/api/run/start/'
    ) {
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
