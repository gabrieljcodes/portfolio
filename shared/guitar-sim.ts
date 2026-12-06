/**
 * Pure, deterministic 60 Hz Guitar Hero / Synth Hero simulation & Public Domain
 * retro-rock song charts (Korobeiniki 1861, Für Elise 1810, Turkish March 1783).
 * Shared identically by the browser 3D highway & Web Audio synth AND Cloudflare Worker anti-cheat.
 */

import {
  FIXED_DT,
  MAX_INPUT_TRANSITIONS,
  MAX_REPLAY_TICKS,
  type InputSpan,
  type ReplayVerificationResult,
} from './sim.ts';

export type SongId = 0 | 1 | 2;

export type SongMeta = {
  id: SongId;
  title: string;
  composer: string;
  year: string;
  bpm: number;
  diffPt: string;
  diffEn: string;
  accent: string;
};

export const GUITAR_SONGS: readonly SongMeta[] = [
  {
    id: 0,
    title: "KOROBEINIKI '84",
    composer: 'Traditional (Public Domain)',
    year: '1861',
    bpm: 136,
    diffPt: 'NORMAL',
    diffEn: 'NORMAL',
    accent: '#22c55e',
  },
  {
    id: 1,
    title: "FÜR ELISE '84",
    composer: 'Beethoven (Public Domain)',
    year: '1810',
    bpm: 132,
    diffPt: 'DIFÍCIL',
    diffEn: 'HARD',
    accent: '#f59e0b',
  },
  {
    id: 2,
    title: "TURKISH MARCH '84",
    composer: 'Mozart (Public Domain)',
    year: '1783',
    bpm: 144,
    diffPt: 'EXPERT',
    diffEn: 'EXPERT',
    accent: '#f43f5e',
  },
] as const;

export const SUSTAIN_MIN_DUR = 0.44;

export type ChartNote = {
  id: number;
  lane: 0 | 1 | 2 | 3;
  time: number;     // seconds from song start
  duration: number; // note duration in seconds (for audio + sustain tail)
  holdEndTime: number;
  isSustain: boolean;
  midi: number;     // MIDI pitch for Web Audio synth-guitar
  hit: boolean;
  missed: boolean;
  holdActive: boolean;
  holdDone: boolean;
};

export type BackingBeat = {
  time: number;
  bassMidi: number;
  kick: boolean;
  snare: boolean;
  hat: boolean;
};

export type GuitarEvent =
  | { type: 'beat'; bassMidi: number; kick: boolean; snare: boolean; hat: boolean }
  | { type: 'hit'; noteId: number; lane: number; midi: number; duration: number; isSustain: boolean; grade: 'PERFECT' | 'GREAT' | 'GOOD'; pts: number; streak: number; mult: number }
  | { type: 'sustain_end'; noteId: number; lane: number; completed: boolean; bonus: number }
  | { type: 'miss'; lane: number; stray: boolean }
  | { type: 'song_clear'; finalScore: number; accuracy: number; maxStreak: number }
  | { type: 'fail'; finalScore: number };

const LEAD_IN_SEC = 2.1;
const WIN_PERFECT = 0.062;
const WIN_GREAT = 0.112;
const WIN_GOOD = 0.158;
const MISS_AFTER = 0.168;

/** Compact musical phrase token: [midi (0 = rest), beats, optional explicit lane 0..3] */
type PhraseTok = [midi: number, beats: number, lane?: 0 | 1 | 2 | 3];

function midiToLane(midi: number, low: number, high: number): 0 | 1 | 2 | 3 {
  const t = (midi - low) / Math.max(1, high - low);
  if (t < 0.25) return 0;
  if (t < 0.52) return 1;
  if (t < 0.78) return 2;
  return 3;
}

function compileSong(
  bpm: number,
  phrases: PhraseTok[],
  bassLoop: number[],
  chordEveryN = 0,
): { notes: ChartNote[]; backing: BackingBeat[]; totalSec: number } {
  const secPerBeat = 60 / bpm;
  const pitches = phrases.filter(([m]) => m > 0).map(([m]) => m);
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);

  const notes: ChartNote[] = [];
  let beat = 0;
  let id = 1;
  let prevLane = -1;
  let prevMidi = -1;
  let noteIdx = 0;

  for (const [midi, durBeats, explicitLane] of phrases) {
    if (midi > 0) {
      let lane: 0 | 1 | 2 | 3 = explicitLane ?? midiToLane(midi, low, high);
      // Keep melodic motion intuitive: if pitch moved up/down from previous note, shift lane accordingly
      if (explicitLane === undefined && prevMidi > 0 && lane === prevLane) {
        if (midi > prevMidi && lane < 3) lane = (lane + 1) as 0 | 1 | 2 | 3;
        else if (midi < prevMidi && lane > 0) lane = (lane - 1) as 0 | 1 | 2 | 3;
      }
      const time = LEAD_IN_SEC + beat * secPerBeat;
      const duration = Math.max(0.14, durBeats * secPerBeat * 0.88);
      const isSustain = duration > SUSTAIN_MIN_DUR;
      const holdEndTime = isSustain ? time + duration * 0.86 : time;
      notes.push({
        id: id++,
        lane,
        time,
        duration,
        holdEndTime,
        isSustain,
        midi,
        hit: false,
        missed: false,
        holdActive: false,
        holdDone: !isSustain,
      });
      // Optional power-chord double-note on strong downbeats for higher difficulty tracks
      if (chordEveryN > 0 && noteIdx > 0 && noteIdx % chordEveryN === 0 && durBeats >= 0.75) {
        const partner = ((lane + 2) % 4) as 0 | 1 | 2 | 3;
        notes.push({
          id: id++,
          lane: partner,
          time,
          duration,
          holdEndTime,
          isSustain,
          midi: midi - 5,
          hit: false,
          missed: false,
          holdActive: false,
          holdDone: !isSustain,
        });
      }
      prevLane = lane;
      prevMidi = midi;
      noteIdx++;
    }
    beat += durBeats;
  }

  // Generate driving 80s rock 8th-note backing grid (bass + kick/snare/hat)
  const backing: BackingBeat[] = [];
  const totalHalfBeats = Math.ceil(beat * 2) + 4;
  for (let hb = 0; hb < totalHalfBeats; hb++) {
    const bIdx = Math.floor(hb / 2);
    const onBeat = hb % 2 === 0;
    const barBeat = bIdx % 4;
    const bassMidi = bassLoop[Math.floor(bIdx / 2) % bassLoop.length];
    backing.push({
      time: LEAD_IN_SEC + hb * 0.5 * secPerBeat,
      bassMidi: onBeat ? bassMidi : bassMidi + 12,
      kick: onBeat && (barBeat === 0 || barBeat === 2),
      snare: onBeat && (barBeat === 1 || barBeat === 3),
      hat: true,
    });
  }

  return {
    notes,
    backing,
    totalSec: LEAD_IN_SEC + beat * secPerBeat + 2.0,
  };
}

// =========================================================================
// PUBLIC DOMAIN SONG CHARTS (Expired Copyright: 1861, 1810, 1783)
// =========================================================================

// Song 0: Korobeiniki (1861 Traditional — Tetris Theme, E minor)
const KORO_A: PhraseTok[] = [
  [76, 1], [71, 0.5], [72, 0.5], [74, 1], [72, 0.5], [71, 0.5],
  [69, 1], [69, 0.5], [72, 0.5], [76, 1], [74, 0.5], [72, 0.5],
  [71, 1.5], [72, 0.5], [74, 1], [76, 1],
  [72, 1], [69, 1], [69, 1.5], [0, 0.5],
];
const KORO_A2: PhraseTok[] = [
  [0, 0.5], [74, 1], [77, 0.5], [81, 1], [79, 0.5], [77, 0.5],
  [76, 1.5], [72, 0.5], [76, 1], [74, 0.5], [72, 0.5],
  [71, 1], [71, 0.5], [72, 0.5], [74, 1], [76, 1],
  [72, 1], [69, 1], [69, 2],
];
const KORO_B: PhraseTok[] = [
  [76, 2], [72, 2], [74, 2], [71, 2],
  [72, 2], [69, 2], [68, 2], [71, 1.5], [0, 0.5],
  [76, 2], [72, 2], [74, 2], [71, 2],
  [72, 1], [76, 1], [81, 2], [80, 3], [0, 1],
];
const KORO_PHRASES: PhraseTok[] = [...KORO_A, ...KORO_A2, ...KORO_B, ...KORO_A, ...KORO_A2];
const KORO_BASS = [40, 40, 45, 45, 47, 47, 45, 40, 43, 45, 47, 45, 40, 47, 45, 45];

// Song 1: Für Elise '84 (Beethoven 1810, A minor Synth-Rock)
const ELISE_MOTIF: PhraseTok[] = [
  [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5],
  [69, 1.5], [60, 0.5], [64, 0.5], [69, 0.5], [71, 1.0],
  [64, 0.5], [68, 0.5], [71, 0.5], [72, 1.5], [64, 0.5],
  [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5],
  [69, 1.5], [60, 0.5], [64, 0.5], [69, 0.5], [71, 1.0],
  [64, 0.5], [72, 0.5], [71, 0.5], [69, 1.5], [0, 0.5],
];
const ELISE_B: PhraseTok[] = [
  [71, 0.5], [72, 0.5], [74, 0.5], [76, 1.5], [67, 0.5], [77, 0.5], [76, 0.5],
  [74, 1.5], [65, 0.5], [76, 0.5], [74, 0.5], [72, 1.5], [64, 0.5], [74, 0.5], [72, 0.5],
  [71, 1.5], [64, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5],
  [74, 0.5], [72, 0.5], [69, 2],
];
const ELISE_PHRASES: PhraseTok[] = [...ELISE_MOTIF, ...ELISE_B, ...ELISE_MOTIF];
const ELISE_BASS = [45, 45, 40, 40, 45, 45, 40, 45, 48, 43, 41, 40, 45, 40, 45, 45];

// Song 2: Turkish March '84 (Mozart 1783, Rondo Alla Turca — Shred Metal)
const TURK_A: PhraseTok[] = [
  [71, 0.5], [69, 0.5], [68, 0.5], [69, 0.5], [72, 1.5], [0, 0.5],
  [74, 0.5], [72, 0.5], [71, 0.5], [72, 0.5], [76, 1.5], [0, 0.5],
  [77, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [83, 0.5], [81, 0.5], [80, 0.5], [81, 0.5],
  [83, 0.5], [81, 0.5], [80, 0.5], [81, 0.5], [84, 1.5], [0, 0.5],
  [81, 0.75], [84, 0.75], [79, 0.75], [81, 0.75], [77, 0.75], [79, 0.75], [76, 1.5],
];
const TURK_CHORUS: PhraseTok[] = [
  [76, 0.5], [77, 0.5], [79, 0.5], [79, 0.5], [81, 0.5], [79, 0.5], [77, 0.5], [76, 0.5],
  [74, 1.0], [72, 0.5], [74, 0.5], [76, 0.5], [76, 0.5], [77, 0.5], [76, 0.5],
  [74, 0.5], [72, 0.5], [71, 1.0], [69, 0.5], [71, 0.5], [72, 0.5], [74, 0.5],
  [76, 0.5], [72, 0.5], [71, 0.5], [69, 0.5], [68, 0.5], [71, 0.5], [69, 2.0],
];
const TURK_PHRASES: PhraseTok[] = [...TURK_A, ...TURK_CHORUS, ...TURK_A, ...TURK_CHORUS];
const TURK_BASS = [45, 45, 48, 48, 45, 40, 45, 45, 48, 43, 48, 43, 41, 40, 45, 45];

export function buildGuitarChart(songId: SongId) {
  if (songId === 1) return compileSong(GUITAR_SONGS[1].bpm, ELISE_PHRASES, ELISE_BASS, 12);
  if (songId === 2) return compileSong(GUITAR_SONGS[2].bpm, TURK_PHRASES, TURK_BASS, 9);
  return compileSong(GUITAR_SONGS[0].bpm, KORO_PHRASES, KORO_BASS, 0);
}

export class SynthHeroSim {
  public readonly songId: SongId;
  public readonly bpm: number;
  public readonly totalSec: number;
  public readonly notes: ChartNote[];
  private readonly backing: BackingBeat[];
  private backingPtr = 0;

  public tickCount = 0;
  public time = 0;
  public over = false;
  public cleared = false;

  public score = 0;
  public streak = 0;
  public maxStreak = 0;
  public hits = 0;
  public misses = 0;
  public rockMeter = 55; // 0..100 (0 = booed off stage)
  public prevMask = 0;
  public guitarMutedTimer = 0;

  constructor(songId: SongId) {
    this.songId = songId;
    this.bpm = GUITAR_SONGS[songId].bpm;
    const built = buildGuitarChart(songId);
    this.notes = built.notes;
    this.backing = built.backing;
    this.totalSec = built.totalSec;
  }

  getMultiplier(): number {
    if (this.streak >= 50) return 8; // STAR POWER!
    if (this.streak >= 30) return 4;
    if (this.streak >= 20) return 3;
    if (this.streak >= 10) return 2;
    return 1;
  }

  getAccuracy(): number {
    const total = this.hits + this.misses;
    return total === 0 ? 100 : Math.round((this.hits / total) * 100);
  }

  getProgress(): number {
    return Math.min(100, Math.max(0, (this.time / Math.max(1, this.totalSec)) * 100));
  }

  step(inputMask: number): GuitarEvent[] {
    const events: GuitarEvent[] = [];
    if (this.over) return events;

    const dt = FIXED_DT;
    this.tickCount += 1;
    this.time = this.tickCount * dt;
    if (this.guitarMutedTimer > 0) this.guitarMutedTimer = Math.max(0, this.guitarMutedTimer - dt);

    // Emit backing track beats cleanly locked to simulation clock
    while (this.backingPtr < this.backing.length && this.backing[this.backingPtr].time <= this.time) {
      const b = this.backing[this.backingPtr++];
      events.push({ type: 'beat', bassMidi: b.bassMidi, kick: b.kick, snare: b.snare, hat: b.hat });
    }

    // Detect rising-edge fret presses (bits 0..3 -> lanes 0..3)
    const rising = (inputMask & 15) & ~(this.prevMask & 15);
    this.prevMask = inputMask & 15;

    for (let lane = 0; lane < 4; lane++) {
      if ((rising & (1 << lane)) === 0) continue;

      // Find closest unhit, unmissed note on this lane inside hit window
      let bestNote: ChartNote | null = null;
      let bestAbs = 999;
      for (const n of this.notes) {
        if (n.lane !== lane || n.hit || n.missed) continue;
        const diff = Math.abs(n.time - this.time);
        if (diff <= WIN_GOOD && diff < bestAbs) {
          bestAbs = diff;
          bestNote = n;
        }
        if (n.time > this.time + WIN_GOOD + 0.05) break;
      }

      if (bestNote) {
        bestNote.hit = true;
        if (bestNote.isSustain) {
          bestNote.holdActive = true;
          bestNote.holdDone = false;
        }
        this.hits += 1;
        this.streak += 1;
        if (this.streak > this.maxStreak) this.maxStreak = this.streak;
        const mult = this.getMultiplier();
        let grade: 'PERFECT' | 'GREAT' | 'GOOD' = 'GOOD';
        let basePts = 60;
        let rockGain = 1.0;
        if (bestAbs <= WIN_PERFECT) {
          grade = 'PERFECT';
          basePts = 150;
          rockGain = 3.8;
        } else if (bestAbs <= WIN_GREAT) {
          grade = 'GREAT';
          basePts = 100;
          rockGain = 2.4;
        }
        const pts = basePts * mult;
        this.score += pts;
        this.rockMeter = Math.min(100, this.rockMeter + rockGain);
        this.guitarMutedTimer = 0;
        events.push({
          type: 'hit',
          noteId: bestNote.id,
          lane,
          midi: bestNote.midi,
          duration: bestNote.duration,
          isSustain: bestNote.isSustain,
          grade,
          pts,
          streak: this.streak,
          mult,
        });
      } else {
        // Stray/empty fret press penalty (stops blind 4-key mashing!)
        this.misses += 1;
        this.streak = 0;
        this.rockMeter = Math.max(0, this.rockMeter - 3.8);
        this.guitarMutedTimer = 0.25;
        events.push({ type: 'miss', lane, stray: true });
      }
    }

    // Process active sustain notes (must keep lane key held along the tail!)
    const heldMask = inputMask & 15;
    const curMult = this.getMultiplier();
    for (const n of this.notes) {
      if (!n.holdActive) continue;
      const stillHeld = (heldMask & (1 << n.lane)) !== 0;
      if (!stillHeld) {
        // Player lifted finger early -> cut note & stop earning sustain bonus (tail turns grey)
        n.holdActive = false;
        n.holdDone = true;
        events.push({ type: 'sustain_end', noteId: n.id, lane: n.lane, completed: false, bonus: 0 });
      } else if (this.time >= n.holdEndTime) {
        // Held the entire sustain tail cleanly!
        n.holdActive = false;
        n.holdDone = true;
        const bonus = 80 * curMult;
        this.score += bonus;
        this.rockMeter = Math.min(100, this.rockMeter + 1.5);
        events.push({ type: 'sustain_end', noteId: n.id, lane: n.lane, completed: true, bonus });
      } else {
        // Continuous Guitar Hero sustain ticking points & rock meter recharge
        this.score += 180 * curMult * dt;
        this.rockMeter = Math.min(100, this.rockMeter + 2.2 * dt);
      }
    }

    // Check missed notes that scrolled past strike-line
    for (const n of this.notes) {
      if (n.hit || n.missed) continue;
      if (this.time - n.time > MISS_AFTER) {
        n.missed = true;
        this.misses += 1;
        this.streak = 0;
        this.rockMeter = Math.max(0, this.rockMeter - 6.8);
        this.guitarMutedTimer = 0.35;
        events.push({ type: 'miss', lane: n.lane, stray: false });
      } else if (n.time > this.time) {
        break;
      }
    }

    // Fail condition (Rock Meter depleted)
    if (this.rockMeter <= 0) {
      this.over = true;
      this.cleared = false;
      events.push({ type: 'fail', finalScore: Math.floor(this.score) });
      return events;
    }

    // Song finished! Award accuracy & completion bonus
    if (this.time >= this.totalSec) {
      const acc = this.getAccuracy();
      const clearBonus = Math.round(acc * 25 + this.maxStreak * 15);
      this.score += clearBonus;
      this.over = true;
      this.cleared = true;
      events.push({
        type: 'song_clear',
        finalScore: Math.floor(this.score),
        accuracy: acc,
        maxStreak: this.maxStreak,
      });
    }

    return events;
  }
}

/** Server-authoritative deterministic replay verifier for Synth Hero '84 */
export function verifyGuitarReplay(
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

  let prevTick = -1;
  let prevMask = -1;
  let oneTickHolds = 0;
  let totalReleases = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    if (!Array.isArray(item) || item.length !== 2) return { ok: false, reason: 'malformed_input_entry' };
    const [tk, mask] = item;
    if (!Number.isInteger(tk) || tk < 0 || tk >= ticks || tk <= prevTick) {
      return { ok: false, reason: 'non_monotonic_input' };
    }
    if (!Number.isInteger(mask) || (mask & ~15) !== 0 || mask === prevMask) {
      return { ok: false, reason: 'invalid_input_mask' };
    }
    if (prevMask > 0 && (mask & prevMask) < prevMask) {
      totalReleases += 1;
      if (tk - prevTick <= 1) oneTickHolds += 1;
    }
    prevTick = tk;
    prevMask = mask;
  }

  const durationSec = ticks / 60;
  if (durationSec > 5 && inputs.length / durationSec > 26) {
    return { ok: false, reason: 'inhuman_input_rate' };
  }
  if (totalReleases >= 40 && oneTickHolds / totalReleases > 0.65) {
    return { ok: false, reason: 'bot_micro_tapping' };
  }

  const rawSong = seed & 3;
  const songId: SongId = rawSong === 1 ? 1 : rawSong === 2 ? 2 : 0;
  const sim = new SynthHeroSim(songId);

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
    nearMissCount: sim.maxStreak,
    crystalCount: sim.hits,
  };
}
