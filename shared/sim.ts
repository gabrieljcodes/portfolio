/**
 * Pure, deterministic 60 Hz simulation engine for NEON DRIFT '84.
 * Shared identically by the browser renderer (src/game.ts) and the
 * Cloudflare Worker replay verifier (worker/index.ts).
 *
 * DETERMINISM RULES:
 * - Zero Math.random(), zero Date.now(), zero wall-clock dt.
 * - Fixed 60 Hz timestep (FIXED_DT = 1 / 60).
 * - Only IEEE-754 basic arithmetic + Math.sqrt/floor/abs/min/max.
 * - Deterministic Fisher-Yates shuffles (never Array.prototype.sort with RNG).
 */

export const FIXED_DT = 1 / 60;
export const LANES = [-3.1, 0, 3.1] as const;
export const ROAD_HALF = 4.9;
export const RIVAL_SPEED = 16;
export const NITRO_START_MIN = 12;
export const NITRO_UNLOCK_MIN = 22;
export const HYPER_SHIFT_SCORE = 100_000;
export const HYPER_SHIFT_STEP = 15_000;

export const INPUT_LEFT = 1;
export const INPUT_RIGHT = 2;
export const INPUT_NITRO = 4;

export type SimObstacle = {
  id: number;
  kind: 'car' | 'barrier';
  lane: number;
  x: number;
  z: number;
  speed: number;
  halfW: number;
  halfL: number;
  accentIdx: number;
  nearMissed: boolean;
};

export type SimPickup = {
  id: number;
  kind: 'crystal' | 'shield';
  lane: number;
  x: number;
  z: number;
  taken: boolean;
};

export type SimEvent =
  | { type: 'nitro_start' }
  | { type: 'obstacle_spawn'; obstacle: SimObstacle }
  | { type: 'obstacle_remove'; id: number; smashed?: boolean; x?: number; z?: number }
  | { type: 'pickup_spawn'; pickup: SimPickup }
  | { type: 'pickup_remove'; id: number; collected?: boolean; kind?: 'crystal' | 'shield'; x?: number; z?: number; pts?: number; combo?: number }
  | { type: 'nearmiss'; pts: number; combo: number }
  | { type: 'shield_break'; x: number; z: number }
  | { type: 'milestone'; step: number }
  | { type: 'hyper_phase'; phase: number }
  | { type: 'crash'; x: number; finalScore: number };

/** Deterministic 32-bit PRNG (Mulberry32) */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class NeonDriftSim {
  private rng: () => number;
  private nextId = 1;

  public tickCount = 0;
  public over = false;
  public carX = 0;
  public carVx = 0;
  public travel = 0;
  public speed = 30;
  public score = 0;
  public combo = 1;
  public comboTimer = 0;
  public nitro = 70;
  public nitroActive = false;
  public nitroLocked = false;
  public nitroWasOn = false;
  public shieldOn = false;
  public invuln = 0;

  public safeLane = 1;
  public waveCooldownDist = 34;
  public waveCooldownTime = 0.7;
  public lastPattern = -1;
  public speedMilestone = 0;
  public hyperPhase = -1;
  public pickupTimer = 0.7;

  public obstacles: SimObstacle[] = [];
  public pickups: SimPickup[] = [];

  // Run integrity stats (used for anti-cheat cross-checks)
  public nearMissCount = 0;
  public crystalCount = 0;
  public shieldCount = 0;

  constructor(seed: number) {
    this.rng = createRng(seed >>> 0);
  }

  getBaseSpeed(): number {
    const s = Math.max(0, this.score);
    return Math.min(134, 30 + Math.sqrt(s) * 0.245 + s * 0.00008);
  }

  getSteerSpeed(base: number, nitroOn: boolean): number {
    const s = 11.5 + Math.min(9.0, Math.max(0, base - 30) * 0.095);
    return nitroOn ? s * 1.15 : s;
  }

  getSpawnZ(base: number): number {
    return -Math.max(170, Math.min(248, base * 2.15));
  }

  private arrivalWindow(z: number, obsSpeed: number, halfL: number, vPlayer: number, padMeters = 4.6) {
    const rel = Math.max(12, vPlayer - obsSpeed);
    const dist = Math.max(0, -z);
    const tCenter = dist / rel;
    const halfT = (halfL + 1.65 + padMeters) / rel;
    return [tCenter - halfT, tCenter + halfT] as const;
  }

  private canPlaceObstacle(lane: number, z0: number, obsSpeed: number, halfL: number): boolean {
    const base = this.getBaseSpeed();
    const testSpeeds = [base, base * 1.24, base * 1.48];
    const steer = this.getSteerSpeed(base, false);
    const switchBuffer = Math.max(0.24, 3.1 / steer + 0.14);

    for (const o of this.obstacles) {
      if (o.lane !== lane) continue;
      if (Math.abs(o.z - z0) < o.halfL + halfL + 14) return false;
      for (const v of testSpeeds) {
        const [a0, a1] = this.arrivalWindow(z0, obsSpeed, halfL, v, 5.5);
        const [b0, b1] = this.arrivalWindow(o.z, o.speed, o.halfL, v, 5.5);
        if (a0 <= b1 && b0 <= a1) return false;
      }
    }

    const otherLanes = [0, 1, 2].filter((l) => l !== lane);
    for (const v of testSpeeds) {
      const [c0, c1] = this.arrivalWindow(z0, obsSpeed, halfL, v, 4.2);
      const winStart = c0 - switchBuffer;
      const winEnd = c1 + switchBuffer;

      let blockedOtherCount = 0;
      for (const ol of otherLanes) {
        const olBlocked = this.obstacles.some((o) => {
          if (o.lane !== ol || o.z > 4) return false;
          const [o0, o1] = this.arrivalWindow(o.z, o.speed, o.halfL, v, 4.2);
          return o0 <= winEnd && o1 >= winStart;
        });
        if (olBlocked) blockedOtherCount++;
      }
      if (blockedOtherCount >= 2) return false;
    }

    return true;
  }

  private isLaneSafeAt(lane: number, z0: number, refSpeed: number): boolean {
    const base = this.getBaseSpeed();
    const testSpeeds = [base, base * 1.24, base * 1.48];
    for (const v of testSpeeds) {
      const [w0, w1] = this.arrivalWindow(z0, refSpeed, 2.0, v, 6.0);
      const hit = this.obstacles.some((o) => {
        if (o.lane !== lane || o.z > 4) return false;
        const [o0, o1] = this.arrivalWindow(o.z, o.speed, o.halfL, v, 5.0);
        return o0 <= w1 + 0.3 && o1 >= w0 - 0.3;
      });
      if (hit) return false;
    }
    return true;
  }

  private addObstacle(lane: number, z0: number, kind: 'car' | 'barrier', events: SimEvent[]): boolean {
    let obsKind = kind;
    let obsSpeed = obsKind === 'barrier' ? 0 : RIVAL_SPEED;
    let halfL = obsKind === 'barrier' ? 0.55 : 1.95;

    if (!this.canPlaceObstacle(lane, z0, obsSpeed, halfL)) {
      if (obsKind === 'barrier' && this.canPlaceObstacle(lane, z0, RIVAL_SPEED, 1.95)) {
        obsKind = 'car';
        obsSpeed = RIVAL_SPEED;
        halfL = 1.95;
      } else {
        return false;
      }
    }

    const accentIdx = Math.floor(this.rng() * 4);
    const obs: SimObstacle = {
      id: this.nextId++,
      kind: obsKind,
      lane,
      x: LANES[lane],
      z: z0,
      speed: obsSpeed,
      halfW: obsKind === 'barrier' ? 1.25 : 0.92,
      halfL,
      accentIdx,
      nearMissed: false,
    };
    this.obstacles.push(obs);
    events.push({ type: 'obstacle_spawn', obstacle: obs });
    return true;
  }

  private spawnPickupInLane(lane: number, z0: number, events: SimEvent[]) {
    if (this.obstacles.some((o) => o.lane === lane && Math.abs(o.z - z0) < 16)) return;
    if (this.pickups.some((p) => p.lane === lane && Math.abs(p.z - z0) < 18)) return;
    const isShield = !this.shieldOn && this.rng() < 0.13;
    const pickup: SimPickup = {
      id: this.nextId++,
      kind: isShield ? 'shield' : 'crystal',
      lane,
      x: LANES[lane],
      z: z0,
      taken: false,
    };
    this.pickups.push(pickup);
    events.push({ type: 'pickup_spawn', pickup });
  }

  private spawnWave(events: SimEvent[]) {
    const base = this.getBaseSpeed();
    const spawnZ = this.getSpawnZ(base);

    // Deterministic candidate ordering: prefer ±1 lane shift (72%) without using Array.sort(rng)
    const movable = [0, 1, 2].filter((l) => l !== this.safeLane && Math.abs(l - this.safeLane) <= 1);
    shuffle(movable, this.rng);
    const preferMove = this.rng() < 0.72;
    const candidates = preferMove ? [...movable, this.safeLane] : [this.safeLane, ...movable];

    const nextSafe = candidates.find((l) => this.isLaneSafeAt(l, spawnZ, RIVAL_SPEED));
    if (nextSafe === undefined) {
      this.waveCooldownDist = 14;
      this.waveCooldownTime = 0.2;
      return;
    }

    const otherLanes = shuffle(
      [0, 1, 2].filter((l) => l !== nextSafe),
      this.rng,
    );
    const difficulty = Math.min(1, Math.max(0, base - 30) / 86);

    let pattern = 0;
    const roll = this.rng();
    const singleChance = 0.62 - difficulty * 0.48;
    const gateChance = singleChance + 0.24 + difficulty * 0.26;
    if (roll < singleChance) pattern = 0;
    else if (roll < gateChance) pattern = 1;
    else pattern = 2;
    if (pattern === this.lastPattern && difficulty > 0.2 && this.rng() < 0.65) {
      pattern = (pattern + 1) % 3;
    }
    this.lastPattern = pattern;

    let extraDist = 0;

    if (pattern === 0) {
      const kind: 'car' | 'barrier' = this.rng() < 0.25 + difficulty * 0.15 ? 'barrier' : 'car';
      this.addObstacle(otherLanes[0], spawnZ, kind, events);
    } else if (pattern === 1) {
      const kind: 'car' | 'barrier' = this.rng() < 0.34 + difficulty * 0.14 ? 'barrier' : 'car';
      const p1 = this.addObstacle(otherLanes[0], spawnZ, kind, events);
      const p2 = this.addObstacle(otherLanes[1], spawnZ, kind, events);
      if (p1 && p2) {
        extraDist = 10;
        if (this.rng() < 0.42) this.spawnPickupInLane(nextSafe, spawnZ - 1, events);
      }
    } else {
      const firstLane = otherLanes[0];
      const secondLane = otherLanes[1];
      const chicaneGap = 24 + difficulty * 10;
      this.addObstacle(firstLane, spawnZ, 'car', events);
      this.addObstacle(secondLane, spawnZ - chicaneGap, 'car', events);
      extraDist = chicaneGap;
    }

    this.safeLane = nextSafe;

    const minDist = Math.max(36, 62 - difficulty * 22) + extraDist + this.rng() * 10;
    const minTime = Math.max(0.36, 0.92 - difficulty * 0.52) + (extraDist > 15 ? 0.18 : 0);
    this.waveCooldownDist = minDist;
    this.waveCooldownTime = minTime;
  }

  private spawnPickup(events: SimEvent[]) {
    const z0 = this.getSpawnZ(this.getBaseSpeed()) + 4;
    const preferred = [this.safeLane, 0, 1, 2].filter((v, i, a) => a.indexOf(v) === i);
    for (const lane of preferred) {
      if (this.isLaneSafeAt(lane, z0, 0)) {
        this.spawnPickupInLane(lane, z0, events);
        return;
      }
    }
  }

  /** Advance the simulation by exactly one 60 Hz tick with the given input bitmask. */
  step(inputMask: number): SimEvent[] {
    const events: SimEvent[] = [];
    if (this.over) return events;

    const dt = FIXED_DT;
    this.tickCount += 1;

    const left = (inputMask & INPUT_LEFT) !== 0;
    const right = (inputMask & INPUT_RIGHT) !== 0;
    const steerInput = (right ? 1 : 0) - (left ? 1 : 0);
    const wantNitro = (inputMask & INPUT_NITRO) !== 0;

    if (this.nitroActive) {
      if (!wantNitro || this.nitro <= 0.1) {
        this.nitroActive = false;
        if (this.nitro <= 0.1) this.nitroLocked = true;
      }
    } else {
      if (this.nitroLocked && this.nitro >= NITRO_UNLOCK_MIN) {
        this.nitroLocked = false;
      }
      if (wantNitro && !this.nitroLocked && this.nitro >= NITRO_START_MIN) {
        this.nitroActive = true;
      }
    }
    const nitroOn = this.nitroActive;
    if (nitroOn && !this.nitroWasOn) events.push({ type: 'nitro_start' });
    this.nitroWasOn = nitroOn;

    const baseSpeed = this.getBaseSpeed();
    const targetSpeed = nitroOn ? baseSpeed * 1.48 : baseSpeed;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 4.5);

    if (nitroOn) {
      this.nitro = Math.max(0, this.nitro - dt * 32);
      if (this.nitro <= 0.1) {
        this.nitro = 0;
        this.nitroActive = false;
        this.nitroLocked = true;
      }
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 7.2);
    }

    const targetVx = steerInput * this.getSteerSpeed(baseSpeed, nitroOn);
    this.carVx += (targetVx - this.carVx) * Math.min(1, dt * 14);
    this.carX = clamp(this.carX + this.carVx * dt, -ROAD_HALF + 1.05, ROAD_HALF - 1.05);

    this.score += dt * this.speed * 0.55 * this.combo * (nitroOn ? 1.8 : 1);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
    if (this.invuln > 0) this.invuln -= dt;

    // Speed milestones & 100k+ hyper color-shift phases
    if (this.score >= HYPER_SHIFT_SCORE) {
      const phase = Math.floor((this.score - HYPER_SHIFT_SCORE) / HYPER_SHIFT_STEP);
      if (phase !== this.hyperPhase) {
        this.hyperPhase = phase;
        events.push({ type: 'hyper_phase', phase });
      }
    } else {
      const step = Math.floor(this.score / 25_000);
      if (step > this.speedMilestone) {
        this.speedMilestone = step;
        events.push({ type: 'milestone', step });
      }
    }

    this.waveCooldownDist -= dt * this.speed;
    this.waveCooldownTime -= dt;
    if (this.waveCooldownDist <= 0 && this.waveCooldownTime <= 0) {
      this.spawnWave(events);
    }
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.spawnPickup(events);
      this.pickupTimer = 1.05 + this.rng() * 0.9;
    }

    this.travel += dt * this.speed;

    // Update obstacles + collisions + near-miss bonus
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.z += dt * (this.speed - o.speed);
      const dz = Math.abs(o.z);
      const dx = Math.abs(o.x - this.carX);

      if (!this.over && this.invuln <= 0 && dz < o.halfL + 1.55 && dx < o.halfW + 0.68) {
        if (this.shieldOn) {
          this.shieldOn = false;
          this.invuln = 1.2;
          events.push({ type: 'shield_break', x: o.x, z: o.z });
          events.push({ type: 'obstacle_remove', id: o.id, smashed: true, x: o.x, z: o.z });
          this.obstacles.splice(i, 1);
          continue;
        } else {
          this.over = true;
          events.push({ type: 'crash', x: this.carX, finalScore: Math.floor(this.score) });
        }
      } else if (!this.over && !o.nearMissed && o.z > 1.2 && dz < 4.5 && dx < o.halfW + 1.65) {
        o.nearMissed = true;
        this.nearMissCount += 1;
        this.combo = Math.min(8, this.combo + 1);
        this.comboTimer = 4.5;
        const pts = 150 * this.combo;
        this.score += pts;
        this.nitro = Math.min(100, this.nitro + 18);
        events.push({ type: 'nearmiss', pts, combo: this.combo });
      }

      if (o.z > 16) {
        events.push({ type: 'obstacle_remove', id: o.id });
        this.obstacles.splice(i, 1);
      }
    }

    // Update pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.z += dt * this.speed;

      if (!this.over && !p.taken && Math.abs(p.z) < 2.2 && Math.abs(p.x - this.carX) < 1.55) {
        p.taken = true;
        if (p.kind === 'shield') {
          this.shieldOn = true;
          this.shieldCount += 1;
          events.push({ type: 'pickup_remove', id: p.id, collected: true, kind: 'shield', x: p.x, z: p.z });
        } else {
          this.crystalCount += 1;
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = 4.5;
          const pts = 100 * this.combo;
          this.score += pts;
          this.nitro = Math.min(100, this.nitro + 22);
          events.push({
            type: 'pickup_remove',
            id: p.id,
            collected: true,
            kind: 'crystal',
            x: p.x,
            z: p.z,
            pts,
            combo: this.combo,
          });
        }
        this.pickups.splice(i, 1);
        continue;
      }

      if (p.z > 14) {
        events.push({ type: 'pickup_remove', id: p.id });
        this.pickups.splice(i, 1);
      }
    }

    return events;
  }
}

export type InputSpan = [tick: number, mask: number];

export type ReplayVerificationResult =
  | {
      ok: true;
      score: number;
      ticks: number;
      crashed: boolean;
      nearMissCount: number;
      crystalCount: number;
    }
  | {
      ok: false;
      reason: string;
    };

export const MAX_REPLAY_TICKS = 108_000; // 30 minutes at 60 Hz
export const MAX_INPUT_TRANSITIONS = 12_000;

/**
 * Replays a complete RLE input log against a server-issued seed and checks for
 * bot-like inhuman input patterns. Returns the authoritative server score.
 */
export function verifyReplay(
  seed: number,
  ticks: number,
  inputs: InputSpan[],
): ReplayVerificationResult {
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > MAX_REPLAY_TICKS) {
    return { ok: false, reason: 'invalid_ticks' };
  }
  if (!Array.isArray(inputs) || inputs.length > MAX_INPUT_TRANSITIONS) {
    return { ok: false, reason: 'invalid_inputs' };
  }

  // Validate RLE monotonicity, bounds, and analyze human input plausibility
  let prevTick = -1;
  let prevMask = -1;
  let prevSteer = 0;
  let steerFlips = 0;
  let shortSteerBursts = 0;
  let totalSteerSegments = 0;
  let lastSteerTick = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    if (!Array.isArray(item) || item.length !== 2) {
      return { ok: false, reason: 'malformed_input_entry' };
    }
    const [tk, mask] = item;
    if (!Number.isInteger(tk) || tk < 0 || tk >= ticks || tk <= prevTick) {
      return { ok: false, reason: 'non_monotonic_input' };
    }
    if (!Number.isInteger(mask) || (mask & ~7) !== 0 || mask === prevMask) {
      return { ok: false, reason: 'invalid_input_mask' };
    }
    prevMask = mask;

    const steer = ((mask & INPUT_RIGHT) ? 1 : 0) - ((mask & INPUT_LEFT) ? 1 : 0);
    if (steer !== prevSteer) {
      const segDur = tk - lastSteerTick;
      if (prevSteer !== 0 && i > 0) {
        totalSteerSegments += 1;
        if (segDur <= 2) shortSteerBursts += 1; // <= 33ms tap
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
  // Inhuman transition rate (> 20 state changes/sec sustained over > 5s)
  if (durationSec > 5 && inputs.length / durationSec > 20) {
    return { ok: false, reason: 'inhuman_input_rate' };
  }
  // Inhuman PWM/bang-bang micro-steering bot (> 55% of steer holds <= 33ms over 40+ steers)
  if (totalSteerSegments >= 40 && shortSteerBursts / totalSteerSegments > 0.55) {
    return { ok: false, reason: 'bot_micro_steering' };
  }
  // Rapid zero-neutral opposite reversals (> 4.5/sec sustained over > 4s)
  if (durationSec > 4 && steerFlips / durationSec > 4.5) {
    return { ok: false, reason: 'bot_rapid_flips' };
  }

  // Authoritative fixed-step simulation
  const sim = new NeonDriftSim(seed);
  let ptr = 0;
  let curMask = 0;

  for (let tk = 0; tk < ticks; tk++) {
    while (ptr < inputs.length && inputs[ptr][0] === tk) {
      curMask = inputs[ptr][1];
      ptr++;
    }
    sim.step(curMask);
    if (sim.over) {
      // Allow at most 2 trailing ticks after crash (accumulator flush), reject fake post-crash continuation
      if (ticks - sim.tickCount > 2) {
        return { ok: false, reason: 'post_crash_continuation' };
      }
      break;
    }
  }

  return {
    ok: true,
    score: Math.floor(sim.score),
    ticks: sim.tickCount,
    crashed: sim.over,
    nearMissCount: sim.nearMissCount,
    crystalCount: sim.crystalCount,
  };
}
