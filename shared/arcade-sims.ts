/**
 * Pure, deterministic 60 Hz simulations for SYNTH INVADERS and NEON BREAKER.
 * Shared identically by the browser Three.js renderers and Cloudflare Worker anti-cheat.
 */

import {
  FIXED_DT,
  INPUT_LEFT,
  INPUT_NITRO,
  INPUT_RIGHT,
  MAX_INPUT_TRANSITIONS,
  MAX_REPLAY_TICKS,
  createRng,
  type InputSpan,
  type ReplayVerificationResult,
} from './sim.ts';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Shared anti-bot RLE input validator (exact same strict rules across all arcade games) */
function validateInputStream(ticks: number, inputs: InputSpan[]): string | null {
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > MAX_REPLAY_TICKS) return 'invalid_ticks';
  if (!Array.isArray(inputs) || inputs.length > MAX_INPUT_TRANSITIONS) return 'invalid_inputs';

  let prevTick = -1;
  let prevMask = -1;
  let prevSteer = 0;
  let steerFlips = 0;
  let shortSteerBursts = 0;
  let totalSteerSegments = 0;
  let lastSteerTick = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    if (!Array.isArray(item) || item.length !== 2) return 'malformed_input_entry';
    const [tk, mask] = item;
    if (!Number.isInteger(tk) || tk < 0 || tk >= ticks || tk <= prevTick) return 'non_monotonic_input';
    if (!Number.isInteger(mask) || (mask & ~7) !== 0 || mask === prevMask) return 'invalid_input_mask';
    prevMask = mask;

    const steer = ((mask & INPUT_RIGHT) ? 1 : 0) - ((mask & INPUT_LEFT) ? 1 : 0);
    if (steer !== prevSteer) {
      const segDur = tk - lastSteerTick;
      if (prevSteer !== 0 && i > 0) {
        totalSteerSegments += 1;
        if (segDur <= 2) shortSteerBursts += 1;
      }
      if (prevSteer !== 0 && steer !== 0 && prevSteer === -steer && segDur <= 6) {
        steerFlips += 1;
      }
      prevSteer = steer;
      lastSteerTick = tk;
    }
    prevTick = tk;
  }

  const durationSec = ticks / 60;
  if (durationSec > 5 && inputs.length / durationSec > 20) return 'inhuman_input_rate';
  if (totalSteerSegments >= 40 && shortSteerBursts / totalSteerSegments > 0.55) return 'bot_micro_steering';
  if (durationSec > 4 && steerFlips / durationSec > 4.5) return 'bot_rapid_flips';
  return null;
}

/* ============================================================================
   GAME 2: SYNTH INVADERS '84 — 3D Vaporwave Space Wave Blaster
   ============================================================================ */

export type InvaderEntity = {
  id: number;
  row: number;
  col: number;
  tier: 0 | 1 | 2; // 0=drone, 1=cruiser, 2=commander
  x: number;
  z: number;
  hp: number;
  alive: boolean;
};

export type BulletEntity = {
  id: number;
  fromPlayer: boolean;
  x: number;
  z: number;
  vz: number;
};

export type UfoEntity = {
  active: boolean;
  x: number;
  z: number;
  vx: number;
};

export type InvaderEvent =
  | { type: 'fire' }
  | { type: 'hit'; x: number; z: number; pts: number; combo: number; tier: number }
  | { type: 'ufo_hit'; x: number; z: number; pts: number }
  | { type: 'player_hit'; x: number; lives: number }
  | { type: 'wave_clear'; wave: number }
  | { type: 'crash'; finalScore: number };

const INV_BOUND_X = 8.4;
const INV_PLAYER_Z = 5.4;

export class SynthInvadersSim {
  private rng: () => number;
  private nextId = 1;

  public tickCount = 0;
  public over = false;
  public playerX = 0;
  public playerVx = 0;
  public lives = 3;
  public invuln = 0;
  public fireCooldown = 0;
  public score = 0;
  public combo = 1;
  public comboTimer = 0;
  public wave = 1;

  public invaders: InvaderEntity[] = [];
  public bullets: BulletEntity[] = [];
  public ufo: UfoEntity = { active: false, x: -13, z: -14.8, vx: 6.5 };

  private formDir = 1;
  private enemyFireTimer = 1.1;
  private ufoTimer = 14;

  constructor(seed: number) {
    this.rng = createRng(seed >>> 0);
    this.spawnWave(1);
  }

  private spawnWave(waveNum: number) {
    this.invaders = [];
    this.bullets = [];
    this.formDir = 1;
    const rows = 4;
    const cols = 8;
    const startZ = -12.6 + Math.min(2.2, (waveNum - 1) * 0.45);
    for (let r = 0; r < rows; r++) {
      const tier: 0 | 1 | 2 = r === 0 ? 2 : r === 1 ? 1 : 0;
      for (let c = 0; c < cols; c++) {
        this.invaders.push({
          id: this.nextId++,
          row: r,
          col: c,
          tier,
          x: (c - (cols - 1) / 2) * 1.85,
          z: startZ + r * 1.75,
          hp: tier === 2 && waveNum >= 3 ? 2 : 1,
          alive: true,
        });
      }
    }
    this.enemyFireTimer = Math.max(0.45, 1.05 - waveNum * 0.08);
  }

  step(inputMask: number): InvaderEvent[] {
    const events: InvaderEvent[] = [];
    if (this.over) return events;

    const dt = FIXED_DT;
    this.tickCount += 1;

    const left = (inputMask & INPUT_LEFT) !== 0;
    const right = (inputMask & INPUT_RIGHT) !== 0;
    const fire = (inputMask & INPUT_NITRO) !== 0;
    const steer = (right ? 1 : 0) - (left ? 1 : 0);

    // Smooth responsive ship flight
    const targetVx = steer * 13.8;
    this.playerVx += (targetVx - this.playerVx) * Math.min(1, dt * 16);
    this.playerX = clamp(this.playerX + this.playerVx * dt, -INV_BOUND_X, INV_BOUND_X);

    if (this.invuln > 0) this.invuln -= dt;
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // Player plasma bolt
    if (fire && this.fireCooldown <= 0) {
      const playerBullets = this.bullets.filter((b) => b.fromPlayer).length;
      if (playerBullets < 3) {
        this.fireCooldown = 0.21;
        this.bullets.push({
          id: this.nextId++,
          fromPlayer: true,
          x: this.playerX,
          z: INV_PLAYER_Z - 1.1,
          vz: -28,
        });
        events.push({ type: 'fire' });
      }
    }

    // Move invader formation (speeds up as fewer invaders remain — classic arcade tension!)
    const alive = this.invaders.filter((inv) => inv.alive);
    const ratio = alive.length / 32;
    const formSpeed = (1.65 + (this.wave - 1) * 0.35) * (1 + (1 - ratio) * 1.9);

    let hitEdge = false;
    for (const inv of alive) {
      inv.x += this.formDir * formSpeed * dt;
      if (inv.x > INV_BOUND_X + 0.3 || inv.x < -INV_BOUND_X - 0.3) hitEdge = true;
    }
    if (hitEdge) {
      this.formDir *= -1;
      for (const inv of alive) {
        inv.x = clamp(inv.x, -INV_BOUND_X - 0.2, INV_BOUND_X + 0.2);
        inv.z += 0.72 + Math.min(0.4, (this.wave - 1) * 0.06);
        if (inv.z >= INV_PLAYER_Z - 1.1) {
          this.over = true;
          events.push({ type: 'crash', finalScore: Math.floor(this.score) });
          return events;
        }
      }
    }

    // Enemy plasma fire (picks bottom-most invader of a random active column)
    this.enemyFireTimer -= dt;
    if (this.enemyFireTimer <= 0 && alive.length > 0) {
      const bottomByCol = new Map<number, InvaderEntity>();
      for (const inv of alive) {
        const cur = bottomByCol.get(inv.col);
        if (!cur || inv.z > cur.z) bottomByCol.set(inv.col, inv);
      }
      const shooters = [...bottomByCol.values()];
      const shooter = shooters[Math.floor(this.rng() * shooters.length)];
      if (shooter) {
        this.bullets.push({
          id: this.nextId++,
          fromPlayer: false,
          x: shooter.x,
          z: shooter.z + 0.7,
          vz: 11.5 + Math.min(8, (this.wave - 1) * 1.4),
        });
      }
      const baseCadence = Math.max(0.28, 0.92 - (this.wave - 1) * 0.085);
      this.enemyFireTimer = baseCadence * (0.7 + this.rng() * 0.65);
    }

    // Bonus Golden UFO saucer
    if (this.ufo.active) {
      this.ufo.x += this.ufo.vx * dt;
      if (Math.abs(this.ufo.x) > 13.5) this.ufo.active = false;
    } else {
      this.ufoTimer -= dt;
      if (this.ufoTimer <= 0) {
        const fromLeft = this.rng() < 0.5;
        this.ufo.active = true;
        this.ufo.x = fromLeft ? -12.8 : 12.8;
        this.ufo.vx = (fromLeft ? 1 : -1) * (5.8 + Math.min(4, this.wave * 0.5));
        this.ufoTimer = 15 + this.rng() * 10;
      }
    }

    // Advance bullets & resolve collisions
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.z += b.vz * dt;

      if (b.z < -17.5 || b.z > 8.5) {
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.fromPlayer) {
        // Check UFO hit
        if (this.ufo.active && Math.abs(b.x - this.ufo.x) < 1.35 && Math.abs(b.z - this.ufo.z) < 0.9) {
          this.ufo.active = false;
          this.bullets.splice(i, 1);
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = 4.2;
          const pts = 500 * this.combo;
          this.score += pts;
          events.push({ type: 'ufo_hit', x: this.ufo.x, z: this.ufo.z, pts });
          continue;
        }

        // Check Invader hit
        let hit = false;
        for (const inv of this.invaders) {
          if (!inv.alive) continue;
          if (Math.abs(b.x - inv.x) < 0.82 && Math.abs(b.z - inv.z) < 0.72) {
            hit = true;
            inv.hp -= 1;
            if (inv.hp <= 0) {
              inv.alive = false;
              this.combo = Math.min(8, this.combo + 1);
              this.comboTimer = 3.6;
              const basePts = inv.tier === 2 ? 220 : inv.tier === 1 ? 150 : 100;
              const pts = basePts * this.combo;
              this.score += pts;
              events.push({ type: 'hit', x: inv.x, z: inv.z, pts, combo: this.combo, tier: inv.tier });
            } else {
              events.push({ type: 'hit', x: inv.x, z: inv.z, pts: 40, combo: this.combo, tier: inv.tier });
              this.score += 40;
            }
            break;
          }
        }
        if (hit) {
          this.bullets.splice(i, 1);
          continue;
        }
      } else if (this.invuln <= 0 && Math.abs(b.x - this.playerX) < 1.05 && Math.abs(b.z - INV_PLAYER_Z) < 0.85) {
        this.bullets.splice(i, 1);
        this.lives -= 1;
        this.combo = 1;
        this.comboTimer = 0;
        this.invuln = 1.6;
        events.push({ type: 'player_hit', x: this.playerX, lives: this.lives });
        if (this.lives <= 0) {
          this.over = true;
          events.push({ type: 'crash', finalScore: Math.floor(this.score) });
          return events;
        }
      }
    }

    // Wave cleared -> spawn next wave with bonus!
    if (this.invaders.every((inv) => !inv.alive)) {
      this.score += 600 * this.wave;
      this.wave += 1;
      events.push({ type: 'wave_clear', wave: this.wave });
      this.spawnWave(this.wave);
    }

    return events;
  }
}

export function verifyInvadersReplay(
  seed: number,
  ticks: number,
  inputs: InputSpan[],
): ReplayVerificationResult {
  const err = validateInputStream(ticks, inputs);
  if (err) return { ok: false, reason: err };

  const sim = new SynthInvadersSim(seed);
  let ptr = 0;
  let curMask = 0;

  for (let tk = 0; tk < ticks; tk++) {
    while (ptr < inputs.length && inputs[ptr][0] === tk) {
      curMask = inputs[ptr][1];
      ptr++;
    }
    sim.step(curMask);
    if (sim.over) {
      if (ticks - sim.tickCount > 2) return { ok: false, reason: 'post_crash_continuation' };
      break;
    }
  }

  return {
    ok: true,
    score: Math.floor(sim.score),
    ticks: sim.tickCount,
    crashed: sim.over,
    nearMissCount: sim.wave - 1,
    crystalCount: 0,
  };
}

/* ============================================================================
   GAME 3: NEON BREAKER '84 — 3D Synthwave Arkanoid / Brick Breaker
   ============================================================================ */

export type BrickEntity = {
  id: number;
  row: number;
  col: number;
  x: number;
  z: number;
  halfW: number;
  halfL: number;
  hp: number;
  maxHp: number;
  alive: boolean;
};

export type BreakerDrop = {
  id: number;
  kind: 'wide' | 'life';
  x: number;
  z: number;
};

export type BreakerEvent =
  | { type: 'launch' }
  | { type: 'paddle_hit' }
  | { type: 'brick_hit'; x: number; z: number; destroyed: boolean; pts: number; combo: number; row: number }
  | { type: 'powerup'; kind: 'wide' | 'life'; x: number; z: number }
  | { type: 'life_lost'; lives: number }
  | { type: 'stage_clear'; stage: number }
  | { type: 'crash'; finalScore: number };

export const BRK_HALF_W = 7.4;
export const BRK_TOP_Z = -13.2;
export const BRK_PADDLE_Z = 5.4;

export class NeonBreakerSim {
  private rng: () => number;
  private nextId = 1;

  public tickCount = 0;
  public over = false;
  public paddleX = 0;
  public paddleVx = 0;
  public paddleHalfW = 1.65;
  public wideTimer = 0;
  public lives = 3;
  public score = 0;
  public combo = 1;
  public stage = 1;

  public ballLaunched = false;
  public ballX = 0;
  public ballZ = BRK_PADDLE_Z - 0.65;
  public ballVx = 0;
  public ballVz = 0;

  public bricks: BrickEntity[] = [];
  public drops: BreakerDrop[] = [];

  constructor(seed: number) {
    this.rng = createRng(seed >>> 0);
    this.spawnStage(1);
    this.resetBall();
  }

  private getBallSpeed(): number {
    return Math.min(24.5, 13.8 + (this.stage - 1) * 1.65 + Math.min(4.2, this.score * 0.00018));
  }

  private resetBall() {
    this.ballLaunched = false;
    this.ballX = this.paddleX;
    this.ballZ = BRK_PADDLE_Z - 0.68;
    this.ballVx = 0;
    this.ballVz = 0;
    this.combo = 1;
  }

  private spawnStage(stageNum: number) {
    this.bricks = [];
    this.drops = [];
    const rows = 5;
    const cols = 8;
    const halfW = 0.78;
    const halfL = 0.36;
    const gapX = 1.72;
    const gapZ = 1.05;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Fun varied stage patterns after stage 1
        if (stageNum % 3 === 2 && (r + c) % 4 === 0 && r > 1) continue;
        if (stageNum % 3 === 0 && (c === 3 || c === 4) && r === 2) continue;
        const armor = r === 0 || (r === 1 && stageNum >= 2) ? 2 : 1;
        this.bricks.push({
          id: this.nextId++,
          row: r,
          col: c,
          x: (c - (cols - 1) / 2) * gapX,
          z: -10.8 + r * gapZ,
          halfW,
          halfL,
          hp: armor,
          maxHp: armor,
          alive: true,
        });
      }
    }
  }

  step(inputMask: number): BreakerEvent[] {
    const events: BreakerEvent[] = [];
    if (this.over) return events;

    const dt = FIXED_DT;
    this.tickCount += 1;

    const left = (inputMask & INPUT_LEFT) !== 0;
    const right = (inputMask & INPUT_RIGHT) !== 0;
    const action = (inputMask & INPUT_NITRO) !== 0;
    const steer = (right ? 1 : 0) - (left ? 1 : 0);

    if (this.wideTimer > 0) {
      this.wideTimer -= dt;
      this.paddleHalfW = this.wideTimer > 0 ? 2.35 : 1.65;
    }

    const paddleSpeed = action ? 17.5 : 14.2;
    const targetVx = steer * paddleSpeed;
    this.paddleVx += (targetVx - this.paddleVx) * Math.min(1, dt * 18);
    const maxPx = BRK_HALF_W - this.paddleHalfW - 0.15;
    this.paddleX = clamp(this.paddleX + this.paddleVx * dt, -maxPx, maxPx);

    if (!this.ballLaunched) {
      this.ballX = this.paddleX;
      this.ballZ = BRK_PADDLE_Z - 0.68;
      // Launch on action press (or auto-launch after 3.5s so idle runs can't stall)
      if (action || this.tickCount % 210 === 209) {
        this.ballLaunched = true;
        const spd = this.getBallSpeed();
        const dir = steer !== 0 ? steer * 0.42 : (this.rng() < 0.5 ? -0.34 : 0.34);
        const len = Math.sqrt(dir * dir + 1);
        this.ballVx = (dir / len) * spd;
        this.ballVz = (-1 / len) * spd;
        events.push({ type: 'launch' });
      }
      return events;
    }

    // Move ball in 2 substeps for tunnel-free high-speed brick collisions
    const subDt = dt * 0.5;
    const ballR = 0.34;
    for (let s = 0; s < 2; s++) {
      this.ballX += this.ballVx * subDt;
      this.ballZ += this.ballVz * subDt;

      // Side wall bounce
      if (this.ballX < -BRK_HALF_W + ballR) {
        this.ballX = -BRK_HALF_W + ballR;
        this.ballVx = Math.abs(this.ballVx);
      } else if (this.ballX > BRK_HALF_W - ballR) {
        this.ballX = BRK_HALF_W - ballR;
        this.ballVx = -Math.abs(this.ballVx);
      }

      // Top wall bounce
      if (this.ballZ < BRK_TOP_Z + ballR) {
        this.ballZ = BRK_TOP_Z + ballR;
        this.ballVz = Math.abs(this.ballVz);
      }

      // Paddle bounce (angle controlled by hit offset!)
      if (
        this.ballVz > 0 &&
        this.ballZ + ballR >= BRK_PADDLE_Z - 0.28 &&
        this.ballZ - ballR <= BRK_PADDLE_Z + 0.35 &&
        Math.abs(this.ballX - this.paddleX) <= this.paddleHalfW + ballR
      ) {
        const offset = clamp((this.ballX - this.paddleX) / this.paddleHalfW, -1, 1);
        const spd = this.getBallSpeed();
        const vxRatio = clamp(offset * 0.82 + this.paddleVx * 0.012, -0.86, 0.86);
        const vzRatio = -Math.sqrt(Math.max(0.24, 1 - vxRatio * vxRatio));
        this.ballVx = vxRatio * spd;
        this.ballVz = vzRatio * spd;
        this.ballZ = BRK_PADDLE_Z - 0.28 - ballR;
        this.combo = 1;
        events.push({ type: 'paddle_hit' });
      }

      // Brick collisions
      for (const b of this.bricks) {
        if (!b.alive) continue;
        const dx = this.ballX - b.x;
        const dz = this.ballZ - b.z;
        const ox = b.halfW + ballR - Math.abs(dx);
        const oz = b.halfL + ballR - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) {
            this.ballX += dx >= 0 ? ox : -ox;
            this.ballVx = dx >= 0 ? Math.abs(this.ballVx) : -Math.abs(this.ballVx);
          } else {
            this.ballZ += dz >= 0 ? oz : -oz;
            this.ballVz = dz >= 0 ? Math.abs(this.ballVz) : -Math.abs(this.ballVz);
          }

          b.hp -= 1;
          const destroyed = b.hp <= 0;
          if (destroyed) {
            b.alive = false;
            this.combo = Math.min(8, this.combo + 1);
            const pts = (b.maxHp === 2 ? 180 : 100) * this.combo;
            this.score += pts;
            events.push({ type: 'brick_hit', x: b.x, z: b.z, destroyed: true, pts, combo: this.combo, row: b.row });

            // Power-up capsule chance (14%)
            if (this.rng() < 0.14) {
              const kind: 'wide' | 'life' = this.lives < 3 && this.rng() < 0.24 ? 'life' : 'wide';
              this.drops.push({ id: this.nextId++, kind, x: b.x, z: b.z });
            }
          } else {
            this.score += 50;
            events.push({ type: 'brick_hit', x: b.x, z: b.z, destroyed: false, pts: 50, combo: this.combo, row: b.row });
          }
          break;
        }
      }
    }

    // Update falling power-ups
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.z += 7.2 * dt;
      if (Math.abs(d.z - BRK_PADDLE_Z) < 0.7 && Math.abs(d.x - this.paddleX) < this.paddleHalfW + 0.55) {
        if (d.kind === 'wide') {
          this.wideTimer = 10;
          this.paddleHalfW = 2.35;
        } else {
          this.lives = Math.min(4, this.lives + 1);
        }
        this.score += 150;
        events.push({ type: 'powerup', kind: d.kind, x: d.x, z: d.z });
        this.drops.splice(i, 1);
        continue;
      }
      if (d.z > 8.5) this.drops.splice(i, 1);
    }

    // Missed ball -> lose life
    if (this.ballZ > BRK_PADDLE_Z + 2.2) {
      this.lives -= 1;
      events.push({ type: 'life_lost', lives: this.lives });
      if (this.lives <= 0) {
        this.over = true;
        events.push({ type: 'crash', finalScore: Math.floor(this.score) });
        return events;
      }
      this.resetBall();
    }

    // Stage cleared!
    if (this.bricks.every((b) => !b.alive)) {
      this.score += 800 * this.stage;
      this.stage += 1;
      events.push({ type: 'stage_clear', stage: this.stage });
      this.spawnStage(this.stage);
      this.resetBall();
    }

    return events;
  }
}

export function verifyBreakerReplay(
  seed: number,
  ticks: number,
  inputs: InputSpan[],
): ReplayVerificationResult {
  const err = validateInputStream(ticks, inputs);
  if (err) return { ok: false, reason: err };

  const sim = new NeonBreakerSim(seed);
  let ptr = 0;
  let curMask = 0;

  for (let tk = 0; tk < ticks; tk++) {
    while (ptr < inputs.length && inputs[ptr][0] === tk) {
      curMask = inputs[ptr][1];
      ptr++;
    }
    sim.step(curMask);
    if (sim.over) {
      if (ticks - sim.tickCount > 2) return { ok: false, reason: 'post_crash_continuation' };
      break;
    }
  }

  return {
    ok: true,
    score: Math.floor(sim.score),
    ticks: sim.tickCount,
    crashed: sim.over,
    nearMissCount: sim.stage - 1,
    crystalCount: 0,
  };
}
