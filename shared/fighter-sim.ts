/**
 * Pure 60 Hz 2.5D Street Fighter-style combat simulation for CYBER FIGHTER '84.
 * Runs authoritatively inside Cloudflare Durable Object (FightRoomDO) for 1v1 online
 * multiplayer AND locally for Solo vs CPU mode.
 */

export const FIGHT_DT = 1 / 60;
export const ARENA_HALF_X = 7.4;

export const F_LEFT = 1;
export const F_RIGHT = 2;
export const F_JUMP = 4;
export const F_CROUCH = 8;
export const F_PUNCH = 16;
export const F_KICK = 32;
export const F_SPECIAL = 64;

export type FighterId = 'ryuji' | 'kira' | 'titan' | 'zerok';
export type StageId = 'rooftop' | 'dojo' | 'orbital';

export type FighterSpec = {
  id: FighterId;
  name: string;
  jp: string;
  titlePt: string;
  titleEn: string;
  specialName: string;
  accent: string;
  accent2: string;
  maxHp: number;
  walkSpeed: number;
  jumpVel: number;
  punchDmg: number;
  kickDmg: number;
  specialDmg: number;
  projSpeed: number;
  meterGain: number;
};

export const FIGHTERS: readonly FighterSpec[] = [
  {
    id: 'ryuji',
    name: 'RYUJI',
    jp: '龍二',
    titlePt: 'Cyber Karateka · Equilibrado',
    titleEn: 'Cyber Karateka · All-Rounder',
    specialName: 'HADOU WAVE',
    accent: '#38bdf8',
    accent2: '#f43f5e',
    maxHp: 100,
    walkSpeed: 6.2,
    jumpVel: 12.6,
    punchDmg: 8,
    kickDmg: 14,
    specialDmg: 16,
    projSpeed: 13.5,
    meterGain: 1.0,
  },
  {
    id: 'kira',
    name: 'KIRA',
    jp: 'キラ',
    titlePt: 'Neon Kunoichi · Velocidade',
    titleEn: 'Neon Kunoichi · Rushdown',
    specialName: 'SHURIKEN NOVA',
    accent: '#e879f9',
    accent2: '#22d3ee',
    maxHp: 92,
    walkSpeed: 7.5,
    jumpVel: 13.6,
    punchDmg: 7,
    kickDmg: 12,
    specialDmg: 14,
    projSpeed: 16.5,
    meterGain: 1.15,
  },
  {
    id: 'titan',
    name: 'TITAN-84',
    jp: 'タイタン',
    titlePt: 'Heavy Brawler · Força Bruta',
    titleEn: 'Heavy Brawler · Powerhouse',
    specialName: 'SEISMIC ORB',
    accent: '#f59e0b',
    accent2: '#ef4444',
    maxHp: 118,
    walkSpeed: 5.1,
    jumpVel: 11.4,
    punchDmg: 11,
    kickDmg: 18,
    specialDmg: 20,
    projSpeed: 11.0,
    meterGain: 0.92,
  },
  {
    id: 'zerok',
    name: 'ZERO-K',
    jp: 'ゼロ',
    titlePt: 'Shadow Ronin · Técnico',
    titleEn: 'Shadow Ronin · Specialist',
    specialName: 'PHANTOM SLASH',
    accent: '#f43f5e',
    accent2: '#fbbf24',
    maxHp: 96,
    walkSpeed: 6.7,
    jumpVel: 13.0,
    punchDmg: 9,
    kickDmg: 15,
    specialDmg: 17,
    projSpeed: 14.8,
    meterGain: 1.25,
  },
] as const;

export const STAGES: readonly { id: StageId; namePt: string; nameEn: string; accent: string }[] = [
  { id: 'rooftop', namePt: 'NEO-TOKYO ROOFTOP', nameEn: 'NEO-TOKYO ROOFTOP', accent: '#38bdf8' },
  { id: 'dojo', namePt: "SUNSET DOJO '84", nameEn: "SUNSET DOJO '84", accent: '#f59e0b' },
  { id: 'orbital', namePt: 'ORBITAL ARENA', nameEn: 'ORBITAL ARENA', accent: '#a855f7' },
] as const;

export function getFighterSpec(id: unknown): FighterSpec {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

export function isStageId(v: unknown): v is StageId {
  return v === 'rooftop' || v === 'dojo' || v === 'orbital';
}

export type FighterAction =
  | 'idle'
  | 'walk'
  | 'crouch'
  | 'jump'
  | 'punch'
  | 'kick'
  | 'special'
  | 'hitstun'
  | 'blockstun'
  | 'ko'
  | 'win';

export type FighterState = {
  slot: 0 | 1;
  nick: string;
  fighterId: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  superMeter: number; // 0..100
  action: FighterAction;
  actionTick: number;
  actionDur: number;
  hitDidConnect: boolean;
  isSuperSpecial: boolean;
  blocking: boolean;
  comboCount: number;
  comboTimer: number;
  roundsWon: number;
  prevMask: number;
};

export type FightProjectile = {
  id: number;
  owner: 0 | 1;
  fighterId: FighterId;
  x: number;
  y: number;
  vx: number;
  damage: number;
  isSuper: boolean;
  radius: number;
};

export type FightEvent =
  | { type: 'round_start'; round: number }
  | { type: 'fight_go'; round: number }
  | { type: 'attack'; slot: 0 | 1; kind: 'punch' | 'kick' | 'special' | 'super' }
  | { type: 'hit'; attacker: 0 | 1; x: number; y: number; damage: number; blocked: boolean; heavy: boolean; combo: number }
  | { type: 'ko'; winner: 0 | 1; perfect: boolean }
  | { type: 'match_over'; winner: 0 | 1 };

export type FightPhase = 'intro' | 'fighting' | 'round_over' | 'match_over';

export type FightSnapshot = {
  tick: number;
  phase: FightPhase;
  round: number;
  timerSec: number;
  hitstop: number;
  winner: -1 | 0 | 1;
  stage: StageId;
  fighters: [FighterState, FighterState];
  projectiles: FightProjectile[];
};

const GRAVITY = -34;

export class CyberFighterSim {
  public tick = 0;
  public phase: FightPhase = 'intro';
  public phaseTicks = 0;
  public round = 1;
  public roundTimerTicks = 60 * 60; // 60 seconds
  public hitstop = 0;
  public winner: -1 | 0 | 1 = -1;
  public stage: StageId;
  public fighters: [FighterState, FighterState];
  public projectiles: FightProjectile[] = [];
  private nextProjId = 1;

  constructor(
    p1: { nick: string; fighterId: FighterId },
    p2: { nick: string; fighterId: FighterId },
    stage: StageId = 'rooftop',
  ) {
    this.stage = stage;
    this.fighters = [
      this.makeFighter(0, p1.nick, p1.fighterId, -3.1, 1),
      this.makeFighter(1, p2.nick, p2.fighterId, 3.1, -1),
    ];
    this.startRound(1);
  }

  private makeFighter(
    slot: 0 | 1,
    nick: string,
    fighterId: FighterId,
    x: number,
    facing: 1 | -1,
  ): FighterState {
    const spec = getFighterSpec(fighterId);
    return {
      slot,
      nick,
      fighterId: spec.id,
      x,
      y: 0,
      vx: 0,
      vy: 0,
      facing,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      superMeter: 30,
      action: 'idle',
      actionTick: 0,
      actionDur: 0,
      hitDidConnect: false,
      isSuperSpecial: false,
      blocking: false,
      comboCount: 0,
      comboTimer: 0,
      roundsWon: 0,
      prevMask: 0,
    };
  }

  private startRound(roundNum: number) {
    this.round = roundNum;
    this.phase = 'intro';
    this.phaseTicks = 84; // 1.4s "ROUND X — FIGHT!"
    this.roundTimerTicks = 60 * 60;
    this.hitstop = 0;
    this.projectiles = [];
    const posX = [-3.1, 3.1] as const;
    const face = [1, -1] as const;
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      f.x = posX[i];
      f.y = 0;
      f.vx = 0;
      f.vy = 0;
      f.facing = face[i];
      f.hp = f.maxHp;
      f.superMeter = Math.max(30, Math.min(100, f.superMeter + 20));
      f.action = 'idle';
      f.actionTick = 0;
      f.actionDur = 0;
      f.hitDidConnect = false;
      f.isSuperSpecial = false;
      f.blocking = false;
      f.comboCount = 0;
      f.comboTimer = 0;
      f.prevMask = 0;
    }
  }

  getSnapshot(): FightSnapshot {
    return {
      tick: this.tick,
      phase: this.phase,
      round: this.round,
      timerSec: Math.ceil(this.roundTimerTicks / 60),
      hitstop: this.hitstop,
      winner: this.winner,
      stage: this.stage,
      fighters: [
        { ...this.fighters[0] },
        { ...this.fighters[1] },
      ],
      projectiles: this.projectiles.map((p) => ({ ...p })),
    };
  }

  step(mask0: number, mask1: number): FightEvent[] {
    const events: FightEvent[] = [];
    this.tick += 1;

    if (this.phase === 'match_over') return events;

    if (this.phase === 'intro') {
      if (this.phaseTicks === 84) events.push({ type: 'round_start', round: this.round });
      this.phaseTicks -= 1;
      if (this.phaseTicks <= 0) {
        this.phase = 'fighting';
        events.push({ type: 'fight_go', round: this.round });
      }
      return events;
    }

    if (this.phase === 'round_over') {
      this.phaseTicks -= 1;
      // Keep gentle physics for knocked-down fighter
      for (const f of this.fighters) {
        if (f.y > 0 || f.vy !== 0) {
          f.vy += GRAVITY * FIGHT_DT;
          f.y = Math.max(0, f.y + f.vy * FIGHT_DT);
          if (f.y === 0) f.vy = 0;
        }
        f.x = Math.max(-ARENA_HALF_X, Math.min(ARENA_HALF_X, f.x + f.vx * FIGHT_DT));
        f.vx *= 0.86;
      }
      if (this.phaseTicks <= 0) {
        if (this.fighters[0].roundsWon >= 2 || this.fighters[1].roundsWon >= 2) {
          this.phase = 'match_over';
          this.winner = this.fighters[0].roundsWon >= 2 ? 0 : 1;
          events.push({ type: 'match_over', winner: this.winner });
        } else {
          this.startRound(this.round + 1);
          events.push({ type: 'round_start', round: this.round });
        }
      }
      return events;
    }

    // Brief hitstop freeze on meaty impacts for authentic arcade feel!
    if (this.hitstop > 0) {
      this.hitstop -= 1;
      return events;
    }

    // Round timer
    this.roundTimerTicks = Math.max(0, this.roundTimerTicks - 1);
    if (this.roundTimerTicks === 0) {
      const p0Pct = this.fighters[0].hp / this.fighters[0].maxHp;
      const p1Pct = this.fighters[1].hp / this.fighters[1].maxHp;
      const roundWinner: 0 | 1 = p0Pct >= p1Pct ? 0 : 1;
      this.endRound(roundWinner, events);
      return events;
    }

    const masks: [number, number] = [mask0 & 127, mask1 & 127];

    // 1. Update fighter actions & movement
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      const opp = this.fighters[1 - i];
      const spec = getFighterSpec(f.fighterId);
      const mask = masks[i];
      const rising = mask & ~f.prevMask;
      f.prevMask = mask;

      if (f.comboTimer > 0) {
        f.comboTimer -= 1;
        if (f.comboTimer === 0) f.comboCount = 0;
      }

      // Passive super meter trickle
      f.superMeter = Math.min(100, f.superMeter + 1.6 * spec.meterGain * FIGHT_DT);

      const grounded = f.y <= 0.001;
      // Face opponent automatically when grounded and not mid-attack/stun
      const locked =
        f.action === 'punch' ||
        f.action === 'kick' ||
        f.action === 'special' ||
        f.action === 'hitstun' ||
        f.action === 'blockstun';

      if (grounded && !locked) {
        f.facing = opp.x >= f.x ? 1 : -1;
      }

      const left = (mask & F_LEFT) !== 0;
      const right = (mask & F_RIGHT) !== 0;
      const move = (right ? 1 : 0) - (left ? 1 : 0);
      const crouch = (mask & F_CROUCH) !== 0;
      const jump = (rising & F_JUMP) !== 0;

      // Holding back or crouch when not attacking guards incoming hits
      const holdingBack = move !== 0 && move === -f.facing;
      f.blocking = grounded && !locked && (crouch || holdingBack);

      if (locked) {
        f.actionTick += 1;
        // Spawn energy projectile on frame 10 of Special
        if (f.action === 'special' && f.actionTick === 10 && !f.hitDidConnect) {
          f.hitDidConnect = true;
          const isSup = f.isSuperSpecial;
          this.projectiles.push({
            id: this.nextProjId++,
            owner: f.slot,
            fighterId: f.fighterId,
            x: f.x + f.facing * 1.15,
            y: 1.25,
            vx: f.facing * spec.projSpeed * (isSup ? 1.25 : 1),
            damage: isSup ? Math.round(spec.specialDmg * 1.95) : spec.specialDmg,
            isSuper: isSup,
            radius: isSup ? 0.85 : 0.52,
          });
        }
        if (f.actionTick >= f.actionDur) {
          f.action = grounded ? 'idle' : 'jump';
          f.actionTick = 0;
          f.actionDur = 0;
          f.hitDidConnect = false;
          f.isSuperSpecial = false;
        }
      } else {
        // Trigger attacks on rising edge
        if ((rising & F_SPECIAL) !== 0 && grounded && f.superMeter >= 25) {
          const useSuper = f.superMeter >= 100;
          f.superMeter = useSuper ? 0 : f.superMeter - 25;
          f.action = 'special';
          f.actionTick = 0;
          f.actionDur = useSuper ? 30 : 25;
          f.hitDidConnect = false;
          f.isSuperSpecial = useSuper;
          f.vx = 0;
          events.push({ type: 'attack', slot: f.slot, kind: useSuper ? 'super' : 'special' });
        } else if ((rising & F_KICK) !== 0) {
          f.action = 'kick';
          f.actionTick = 0;
          f.actionDur = 22;
          f.hitDidConnect = false;
          if (grounded) f.vx = f.facing * 2.2;
          events.push({ type: 'attack', slot: f.slot, kind: 'kick' });
        } else if ((rising & F_PUNCH) !== 0) {
          f.action = 'punch';
          f.actionTick = 0;
          f.actionDur = 14;
          f.hitDidConnect = false;
          if (grounded) f.vx = f.facing * 1.4;
          events.push({ type: 'attack', slot: f.slot, kind: 'punch' });
        } else if (grounded) {
          if (jump) {
            f.vy = spec.jumpVel;
            f.vx = move * spec.walkSpeed * 0.92;
            f.action = 'jump';
          } else if (crouch) {
            f.vx = 0;
            f.action = 'crouch';
          } else if (move !== 0) {
            f.vx = move * spec.walkSpeed * (holdingBack ? 0.82 : 1.0);
            f.action = 'walk';
          } else {
            f.vx = 0;
            f.action = 'idle';
          }
        }
      }

      // Physics integration
      if (!grounded || f.vy > 0) {
        f.vy += GRAVITY * FIGHT_DT;
        f.y += f.vy * FIGHT_DT;
        if (f.y <= 0) {
          f.y = 0;
          f.vy = 0;
          if (f.action === 'jump') f.action = 'idle';
        }
      } else if (locked) {
        f.vx *= 0.84;
      }

      f.x = Math.max(-ARENA_HALF_X, Math.min(ARENA_HALF_X, f.x + f.vx * FIGHT_DT));
    }

    // 2. Pushbox separation (fighters can't stand inside each other; jumping crosses over cleanly)
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    const sep = f1.x - f0.x;
    const minSep = 1.28;
    if (Math.abs(sep) < minSep && Math.abs(f0.y - f1.y) < 1.65) {
      const push = (minSep - Math.abs(sep)) * 0.5;
      const dir = sep >= 0 ? 1 : -1;
      f0.x = Math.max(-ARENA_HALF_X, Math.min(ARENA_HALF_X, f0.x - dir * push));
      f1.x = Math.max(-ARENA_HALF_X, Math.min(ARENA_HALF_X, f1.x + dir * push));
    }

    // 3. Melee Hitbox Resolution (active windows: Punch frames 4..8, Kick frames 7..12)
    for (let i = 0; i < 2; i++) {
      const att = this.fighters[i];
      const def = this.fighters[1 - i];
      if (att.hitDidConnect) continue;
      const isPunch = att.action === 'punch' && att.actionTick >= 4 && att.actionTick <= 8;
      const isKick = att.action === 'kick' && att.actionTick >= 7 && att.actionTick <= 12;
      if (!isPunch && !isKick) continue;

      const reach = isKick ? 2.15 : 1.72;
      const hitX = att.x + att.facing * (reach * 0.62);
      const hitY = att.y + (isKick ? 1.05 : 1.32);
      const dx = Math.abs(hitX - def.x);
      const dy = Math.abs(hitY - (def.y + 1.05));

      if (dx < reach * 0.56 + 0.45 && dy < 1.15) {
        att.hitDidConnect = true;
        const spec = getFighterSpec(att.fighterId);
        const dmg = isKick ? spec.kickDmg : spec.punchDmg;
        this.applyHit(att, def, dmg, isKick, (att.x + def.x) * 0.5, hitY, events);
        if (this.phase !== 'fighting') return events;
      }
    }

    // 4. Projectiles movement, projectile-vs-projectile clash, & hits
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * FIGHT_DT;

      if (Math.abs(p.x) > ARENA_HALF_X + 2.5) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Projectile clash cancels two normal fireballs (Super plows straight through!)
      let clashed = false;
      for (let j = i - 1; j >= 0; j--) {
        const other = this.projectiles[j];
        if (other.owner === p.owner) continue;
        if (Math.abs(other.x - p.x) < p.radius + other.radius) {
          if (!p.isSuper && !other.isSuper) {
            this.projectiles.splice(i, 1);
            this.projectiles.splice(j, 1);
            i--;
            clashed = true;
            break;
          } else if (p.isSuper && !other.isSuper) {
            this.projectiles.splice(j, 1);
            i--;
          } else if (!p.isSuper && other.isSuper) {
            this.projectiles.splice(i, 1);
            clashed = true;
            break;
          }
        }
      }
      if (clashed) continue;

      const att = this.fighters[p.owner];
      const def = this.fighters[1 - p.owner];
      if (Math.abs(p.x - def.x) < p.radius + 0.52 && Math.abs(p.y - (def.y + 1.05)) < p.radius + 0.95) {
        this.projectiles.splice(i, 1);
        this.applyHit(att, def, p.damage, true, p.x, p.y, events);
        if (this.phase !== 'fighting') return events;
      }
    }

    return events;
  }

  private applyHit(
    att: FighterState,
    def: FighterState,
    rawDmg: number,
    heavy: boolean,
    hx: number,
    hy: number,
    events: FightEvent[],
  ) {
    const attSpec = getFighterSpec(att.fighterId);
    const defSpec = getFighterSpec(def.fighterId);
    const blocked = def.blocking;

    const dmg = blocked ? Math.max(1, Math.round(rawDmg * 0.2)) : rawDmg;
    def.hp = Math.max(0, def.hp - dmg);
    att.superMeter = Math.min(100, att.superMeter + (blocked ? 5 : heavy ? 14 : 9) * attSpec.meterGain);
    def.superMeter = Math.min(100, def.superMeter + (blocked ? 6 : 11) * defSpec.meterGain);

    const pushDir = def.x >= att.x ? 1 : -1;
    if (blocked) {
      def.action = 'blockstun';
      def.actionTick = 0;
      def.actionDur = heavy ? 11 : 7;
      def.vx = pushDir * (heavy ? 4.8 : 2.8);
      this.hitstop = 3;
    } else {
      att.comboCount += 1;
      att.comboTimer = 46;
      def.action = 'hitstun';
      def.actionTick = 0;
      def.actionDur = heavy ? 18 : 12;
      def.vx = pushDir * (heavy ? 8.2 : 4.6);
      if (heavy && def.y > 0) def.vy = 5.5;
      this.hitstop = heavy ? 6 : 4;
    }

    events.push({
      type: 'hit',
      attacker: att.slot,
      x: hx,
      y: hy,
      damage: dmg,
      blocked,
      heavy,
      combo: blocked ? 0 : att.comboCount,
    });

    if (def.hp <= 0) {
      this.endRound(att.slot, events);
    }
  }

  private endRound(winnerSlot: 0 | 1, events: FightEvent[]) {
    const winF = this.fighters[winnerSlot];
    const loseF = this.fighters[1 - winnerSlot];
    winF.roundsWon += 1;
    winF.action = 'win';
    winF.vx = 0;
    loseF.action = 'ko';
    loseF.vx = (loseF.x >= winF.x ? 1 : -1) * 5.2;
    loseF.vy = 5.2;
    this.phase = 'round_over';
    this.phaseTicks = 120; // 2.0s dramatic KO celebration
    this.hitstop = 10;
    events.push({
      type: 'ko',
      winner: winnerSlot,
      perfect: winF.hp >= winF.maxHp,
    });
  }
}

/** Smart, fair Arcade CPU controller for Solo vs CPU mode */
export function computeCpuInput(sim: CyberFighterSim, cpuSlot: 0 | 1 = 1): number {
  if (sim.phase !== 'fighting') return 0;
  const cpu = sim.fighters[cpuSlot];
  const opp = sim.fighters[1 - cpuSlot];
  const dx = opp.x - cpu.x;
  const dist = Math.abs(dx);
  const toward = dx >= 0 ? F_RIGHT : F_LEFT;
  const away = dx >= 0 ? F_LEFT : F_RIGHT;

  // Deterministic pseudo-random spice per 10-tick decision window
  const h = ((sim.tick * 2654435761) >>> 0) % 100;

  // React to incoming enemy projectiles (jump over or block!)
  for (const p of sim.projectiles) {
    if (p.owner === cpuSlot) continue;
    const pd = Math.abs(p.x - cpu.x);
    const approaching = (p.vx > 0 && p.x < cpu.x) || (p.vx < 0 && p.x > cpu.x);
    if (approaching && pd < 4.2 && pd > 1.2) {
      return h < 58 ? (F_JUMP | toward) : F_CROUCH;
    }
  }

  // Block when opponent is swinging close
  if (dist < 2.6 && (opp.action === 'punch' || opp.action === 'kick') && h < 52) {
    return away | F_CROUCH;
  }

  // Close range combat
  if (dist < 1.85) {
    if (sim.tick % 13 === 0) {
      if (cpu.superMeter >= 100 && h < 40) return F_SPECIAL;
      return h < 55 ? F_PUNCH : F_KICK;
    }
    return h < 20 ? away : 0;
  }

  // Mid range: kick poke or Hadouken!
  if (dist < 4.6) {
    if (sim.tick % 22 === 0 && cpu.superMeter >= 25 && h < 58) return F_SPECIAL;
    if (sim.tick % 17 === 0 && dist < 2.4 && h < 60) return F_KICK;
    return h < 68 ? toward : 0;
  }

  // Far range: fire projectile or close gap
  if (sim.tick % 24 === 0 && cpu.superMeter >= 25 && h < 65) return F_SPECIAL;
  if (sim.tick % 48 === 0 && h < 18) return F_JUMP | toward;
  return toward;
}
