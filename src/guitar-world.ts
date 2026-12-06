import * as THREE from 'three';
import {
  GUITAR_SONGS,
  SynthHeroSim,
  type SongId,
} from '../shared/guitar-sim';
import type { ArcadeGameWorld, WorldCallbacks, WorldRenderState } from './arcade-games';
import { GuitarSynthAudio } from './guitar-audio';

const LANE_X = [-2.02, -0.68, 0.68, 2.02];
const LANE_COLORS = ['#22c55e', '#f43f5e', '#f59e0b', '#38bdf8'];
const LANE_KEYS = ['A', 'S', 'D', 'F'];
const STRIKE_Z = 4.6;
const NOTE_SPEED = 11.8; // units/sec along fretboard
const VISIBLE_AHEAD = 1.95; // seconds ahead of strike-line visible on neck
const VISIBLE_BEHIND = 0.24;

type NoteVisual = {
  group: THREE.Group;
  head: THREE.Group;
  tail?: THREE.Mesh;
};

type Spark = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

function makeKeyLabelTexture(letter: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(14, 10, 26, 0.9)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 100, 100, 18);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#f8f6ff';
  ctx.font = '800 58px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 64, 67);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SynthHeroWorld implements ArcadeGameWorld {
  readonly id = 'guitar' as const;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private sim = new SynthHeroSim(0);
  private songId: SongId = 0;
  private audio = new GuitarSynthAudio();

  private fretBars: THREE.Mesh[] = [];
  private receptors: { ring: THREE.Mesh; pad: THREE.Mesh; flash: THREE.Mesh; baseCol: THREE.Color }[] = [];
  private eqBars: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; phase: number }[] = [];
  private noteMeshes = new Map<number, NoteVisual>();
  private sparks: Spark[] = [];

  private gemGeo = new THREE.CylinderGeometry(0.46, 0.52, 0.2, 20);
  private capGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.23, 16);
  private tailUnitGeo = new THREE.BoxGeometry(0.22, 0.07, 1);
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private capMat = new THREE.MeshBasicMaterial({ color: '#f4f2ff' });
  private gemMats: THREE.MeshStandardMaterial[];
  private tailMats: THREE.MeshBasicMaterial[];
  private tailActiveMats: THREE.MeshBasicMaterial[];
  private tailDeadMat = new THREE.MeshBasicMaterial({ color: '#475569', transparent: true, opacity: 0.32 });
  private neckEdgeMats: THREE.MeshBasicMaterial[] = [];

  private beatPulse = 0;
  private holdSparkTimer = 0;
  private receptorFlash = [0, 0, 0, 0];
  private lang: 'pt' | 'en' = 'pt';
  private starBlend = 0;

  constructor(aspect: number, private cb: WorldCallbacks) {
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.1, 120);
    this.camera.position.set(0, 6.9, 10.6);
    this.camera.lookAt(0, 0.2, -1.8);

    this.scene.background = new THREE.Color('#090612');
    this.scene.fog = new THREE.Fog('#090612', 18, 42);

    this.scene.add(new THREE.AmbientLight('#a594d9', 1.35));
    const keyLight = new THREE.DirectionalLight('#f8f0ff', 1.1);
    keyLight.position.set(4, 14, 10);
    this.scene.add(keyLight);
    const backLight = new THREE.DirectionalLight('#6366f1', 0.65);
    backLight.position.set(-6, 8, -14);
    this.scene.add(backLight);

    this.gemMats = LANE_COLORS.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.28,
          roughness: 0.3,
          metalness: 0.25,
        }),
    );
    this.tailMats = LANE_COLORS.map(
      (hex) =>
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.52,
        }),
    );
    this.tailActiveMats = LANE_COLORS.map(
      (hex) =>
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.35),
          transparent: true,
          opacity: 0.92,
        }),
    );

    // Sculpted dark charcoal-violet 3D Guitar Neck
    const neck = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.24, 28),
      new THREE.MeshStandardMaterial({ color: '#130e21', roughness: 0.65, metalness: 0.2 }),
    );
    neck.position.set(0, -0.14, -7.2);
    this.scene.add(neck);

    // Subtle side binding rails along the guitar neck
    for (const sx of [-2.96, 2.96]) {
      const em = new THREE.MeshBasicMaterial({ color: '#64748b' });
      this.neckEdgeMats.push(em);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 28), em);
      rail.position.set(sx, -0.1, -7.2);
      this.scene.add(rail);
    }

    // 4 crisp metallic guitar strings
    const stringMat = new THREE.MeshBasicMaterial({ color: '#475569', transparent: true, opacity: 0.55 });
    for (let i = 0; i < 4; i++) {
      const str = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 27.6), stringMat);
      str.position.set(LANE_X[i], 0.0, -7.1);
      this.scene.add(str);
    }

    // Sliding horizontal fret bars (synced to exact BPM beat grid)
    const fretMat = new THREE.MeshBasicMaterial({ color: '#334155', transparent: true, opacity: 0.55 });
    for (let i = 0; i < 10; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(5.68, 0.02, 0.055), fretMat);
      bar.position.set(0, 0.0, -18 + i * 2.6);
      this.scene.add(bar);
      this.fretBars.push(bar);
    }

    // Strike-line bar + 4 sculpted 3D fret receptors + floating keycap labels
    const strikeBar = new THREE.Mesh(
      new THREE.BoxGeometry(5.85, 0.04, 0.14),
      new THREE.MeshBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.45 }),
    );
    strikeBar.position.set(0, 0.01, STRIKE_Z);
    this.scene.add(strikeBar);

    for (let i = 0; i < 4; i++) {
      const col = new THREE.Color(LANE_COLORS[i]);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.54, 0.075, 10, 24),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.25,
          roughness: 0.35,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(LANE_X[i], 0.05, STRIKE_Z);
      this.scene.add(ring);

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.06, 20),
        new THREE.MeshStandardMaterial({
          color: '#1b142e',
          emissive: col,
          emissiveIntensity: 0.12,
          roughness: 0.4,
        }),
      );
      pad.position.set(LANE_X[i], 0.02, STRIKE_Z);
      this.scene.add(pad);

      const flash = new THREE.Mesh(
        new THREE.RingGeometry(0.56, 0.78, 24),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, side: THREE.DoubleSide }),
      );
      flash.rotation.x = -Math.PI / 2;
      flash.position.set(LANE_X[i], 0.06, STRIKE_Z);
      this.scene.add(flash);

      // Clear keycap label (A / S / D / F) right below strike-line
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.76),
        new THREE.MeshBasicMaterial({ map: makeKeyLabelTexture(LANE_KEYS[i], LANE_COLORS[i]), transparent: true }),
      );
      label.rotation.x = -Math.PI / 2.2;
      label.position.set(LANE_X[i], 0.06, STRIKE_Z + 1.15);
      this.scene.add(label);

      this.receptors.push({ ring, pad, flash, baseCol: col });
    }

    // Subtle concert stage equalizer bars flanking the neck (low-glare atmosphere)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const col = LANE_COLORS[i % 4];
        const mat = new THREE.MeshStandardMaterial({
          color: '#17112a',
          emissive: col,
          emissiveIntensity: 0.18,
          roughness: 0.5,
        });
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.0, 0.45), mat);
        m.position.set(side * (4.7 + (i % 2) * 0.75), 0.5, -1 - i * 2.8);
        this.scene.add(m);
        this.eqBars.push({ mesh: m, mat, phase: i * 0.9 + (side > 0 ? 1.5 : 0) });
      }
    }
  }

  setSong(songId: SongId) {
    this.songId = songId;
  }

  getSong(): SongId {
    return this.songId;
  }

  setMuted(muted: boolean) {
    this.audio.muted = muted;
  }

  private clearVisuals() {
    this.audio.stopAll();
    for (const nv of this.noteMeshes.values()) this.scene.remove(nv.group);
    for (const sp of this.sparks) {
      this.scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
    }
    this.noteMeshes.clear();
    this.sparks = [];
    this.receptorFlash = [0, 0, 0, 0];
  }

  private spawnSparks(lane: number, count = 10) {
    const col = LANE_COLORS[lane];
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat.clone());
      m.position.set(LANE_X[lane], 0.25, STRIKE_Z);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 5.2,
        2.5 + Math.random() * 4.5,
        (Math.random() - 0.5) * 3.0,
      );
      this.scene.add(m);
      this.sparks.push({ mesh: m, vel, life: 0.42, maxLife: 0.42 });
    }
  }

  reset(seed: number) {
    this.clearVisuals();
    const s = seed & 3;
    const resolved: SongId = s === 1 ? 1 : s === 2 ? 2 : 0;
    this.songId = resolved;
    this.sim = new SynthHeroSim(resolved);
    this.beatPulse = 0;
    this.starBlend = 0;
  }

  clearForTitle() {
    this.clearVisuals();
    this.sim = new SynthHeroSim(this.songId);
    this.beatPulse = 0;
    this.starBlend = 0;
  }

  step(inputMask: number) {
    const events = this.sim.step(inputMask);
    for (const ev of events) {
      if (ev.type === 'beat') {
        if (ev.kick || ev.snare) this.beatPulse = 1;
        this.audio.playBeat(ev.bassMidi, ev.kick, ev.snare, ev.hat);
      } else if (ev.type === 'hit') {
        const star = ev.mult >= 8;
        this.audio.playLead(ev.midi, ev.duration, star, ev.isSustain ? ev.noteId : undefined);
        this.receptorFlash[ev.lane] = 1;
        this.spawnSparks(ev.lane, ev.grade === 'PERFECT' ? 12 : 7);
        if (ev.streak === 50) {
          this.cb.onPopup('★ STAR POWER ×8! ★');
        } else if (ev.grade === 'PERFECT' || ev.streak % 10 === 0) {
          this.cb.onPopup(`${ev.grade}! +${ev.pts}${ev.mult > 1 ? ` ×${ev.mult}` : ''}`);
        }
      } else if (ev.type === 'sustain_end') {
        if (!ev.completed) {
          this.audio.stopLead(ev.noteId);
        } else {
          this.receptorFlash[ev.lane] = 0.85;
          this.spawnSparks(ev.lane, 10);
          if (ev.bonus > 0) this.cb.onPopup(`♪ SUSTAIN +${ev.bonus}`);
        }
      } else if (ev.type === 'miss') {
        this.audio.playMiss();
        if (!ev.stray) this.cb.onPopup('MISS');
      } else if (ev.type === 'song_clear') {
        this.audio.stopAll();
        this.cb.onSfx('shield');
        this.cb.onPopup(
          this.lang === 'en'
            ? `★ CLEAR! ${ev.accuracy}% ACC`
            : `★ MÚSICA COMPLETA! ${ev.accuracy}%`,
        );
        this.cb.onCrash(ev.finalScore);
      } else if (ev.type === 'fail') {
        this.audio.stopAll();
        this.cb.onCrash(ev.finalScore);
      }
    }
  }

  render(dt: number, t: number, inputMask: number, state: 'title' | 'playing' | 'over'): WorldRenderState {
    const songTime = state === 'playing' ? this.sim.time : (t * 0.8) % 8;
    const spb = 60 / this.sim.bpm;
    const beatSpacing = spb * NOTE_SPEED;

    // Slide fret bars smoothly in lockstep with BPM
    const beatOffset = ((songTime / spb) % 1) * beatSpacing;
    for (let i = 0; i < this.fretBars.length; i++) {
      const z = STRIKE_Z - i * beatSpacing + beatOffset;
      this.fretBars[i].position.z = z;
      this.fretBars[i].visible = z >= -20 && z <= STRIKE_Z + 1.2;
    }

    // Star Power golden neck trim blend
    const isStar = state === 'playing' && this.sim.getMultiplier() >= 8;
    this.starBlend += ((isStar ? 1 : 0) - this.starBlend) * Math.min(1, dt * 5);
    const edgeCol = new THREE.Color('#64748b').lerp(new THREE.Color('#eab308'), this.starBlend);
    for (const em of this.neckEdgeMats) em.color.copy(edgeCol);

    // Receptor press animation, active sustain glow & hit flash rings
    const laneHolding = [false, false, false, false];
    if (state === 'playing') {
      for (const n of this.sim.notes) {
        if (n.holdActive) laneHolding[n.lane] = true;
      }
    }

    this.holdSparkTimer -= dt;
    if (this.holdSparkTimer <= 0 && state === 'playing') {
      this.holdSparkTimer = 0.085;
      for (let i = 0; i < 4; i++) {
        if (laneHolding[i]) this.spawnSparks(i, 2);
      }
    }

    for (let i = 0; i < 4; i++) {
      const pressed = state === 'playing' && (inputMask & (1 << i)) !== 0;
      const holding = laneHolding[i];
      const rec = this.receptors[i];
      this.receptorFlash[i] = holding ? 0.72 : Math.max(0, this.receptorFlash[i] - dt * 5.5);
      const fl = this.receptorFlash[i];

      rec.pad.position.y = pressed ? -0.02 : 0.02;
      rec.ring.position.y = pressed ? 0.02 : 0.05;
      (rec.pad.material as THREE.MeshStandardMaterial).emissiveIntensity = holding ? 0.75 : pressed ? 0.52 : 0.12 + fl * 0.45;
      (rec.ring.material as THREE.MeshStandardMaterial).emissiveIntensity = holding ? 0.8 : pressed ? 0.55 : 0.22 + fl * 0.45;

      const fMat = rec.flash.material as THREE.MeshBasicMaterial;
      fMat.opacity = holding ? 0.55 + Math.sin(t * 24) * 0.18 : fl * 0.72;
      rec.flash.scale.setScalar(holding ? 1.18 + Math.sin(t * 20) * 0.08 : 1 + (1 - fl) * 0.45);
    }

    // Sync visible 3D note gems + dynamically shrinking/glowing sustain tails on the fretboard
    const activeIds = new Set<number>();
    if (state === 'playing') {
      for (const n of this.sim.notes) {
        if (n.missed) continue;
        // Normal (non-sustain) notes vanish on hit; sustain notes stay visible until their tail ends!
        if (n.hit && !n.isSustain) continue;

        const deltaHead = n.time - this.sim.time;
        const deltaEnd = n.holdEndTime - this.sim.time;
        if (deltaHead > VISIBLE_AHEAD) break;
        if (n.isSustain ? deltaEnd < -0.1 : deltaHead < -VISIBLE_BEHIND) continue;

        activeIds.add(n.id);
        let nv = this.noteMeshes.get(n.id);
        if (!nv) {
          const g = new THREE.Group();
          const head = new THREE.Group();
          const puck = new THREE.Mesh(this.gemGeo, this.gemMats[n.lane]);
          const cap = new THREE.Mesh(this.capGeo, this.capMat);
          cap.position.y = 0.02;
          head.add(puck, cap);
          g.add(head);

          let tail: THREE.Mesh | undefined;
          if (n.isSustain) {
            tail = new THREE.Mesh(this.tailUnitGeo, this.tailMats[n.lane]);
            g.add(tail);
          }

          this.scene.add(g);
          nv = { group: g, head, tail };
          this.noteMeshes.set(n.id, nv);
        }

        const headZ = STRIKE_Z - deltaHead * NOTE_SPEED;
        nv.group.position.set(LANE_X[n.lane], 0.14, 0);

        // Hide gem head once hit; keep tail clamped cleanly to strike-line while holding!
        nv.head.visible = !n.hit;
        nv.head.position.z = headZ;

        if (nv.tail) {
          const tailStartZ = n.hit ? Math.min(STRIKE_Z, headZ) : headZ;
          const tailEndZ = STRIKE_Z - deltaEnd * NOTE_SPEED;
          const len = tailStartZ - tailEndZ;
          if (len > 0.06) {
            nv.tail.visible = true;
            nv.tail.scale.set(n.holdActive ? 1.45 : 1.0, n.holdActive ? 1.35 : 1.0, len);
            nv.tail.position.set(0, -0.02, (tailStartZ + tailEndZ) * 0.5);
            nv.tail.material = n.holdActive
              ? this.tailActiveMats[n.lane]
              : n.hit && n.holdDone
                ? this.tailDeadMat
                : this.tailMats[n.lane];
          } else {
            nv.tail.visible = false;
          }
        }
      }
    }
    for (const [id, nv] of this.noteMeshes) {
      if (!activeIds.has(id)) {
        this.scene.remove(nv.group);
        this.noteMeshes.delete(id);
      }
    }

    // Subtle beating stage equalizer pillars
    this.beatPulse = Math.max(0, this.beatPulse - dt * 4.5);
    for (const bar of this.eqBars) {
      const h = 0.7 + (0.45 + Math.sin(t * 4 + bar.phase) * 0.35) * (0.4 + this.beatPulse * 1.4);
      bar.mesh.scale.y = h;
      bar.mesh.position.y = h * 0.5 - 0.15;
      bar.mat.emissiveIntensity = 0.14 + this.beatPulse * 0.22 + this.starBlend * 0.12;
    }

    // Update hit sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      sp.vel.y -= dt * 11;
      const frac = Math.max(0, sp.life / sp.maxLife);
      sp.mesh.scale.setScalar(frac);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      }
    }

    const song = GUITAR_SONGS[this.songId];
    const rock = Math.round(this.sim.rockMeter);
    const mult = this.sim.getMultiplier();

    return {
      score: this.sim.score,
      combo: mult,
      hudBadge: `${song.title} · ${this.sim.getAccuracy()}%`,
      meterPct: this.sim.rockMeter,
      meterHot: mult >= 8,
      meterWarn: rock <= 28,
      shieldText: this.sim.streak >= 5 ? `🔥 ${this.sim.streak} STREAK` : `ROCK ${rock}%`,
      bloomStrength: 0.16,
      bloomThreshold: 0.82,
    };
  }

  getTickCount() { return this.sim.tickCount; }
  getScore() { return this.sim.score; }
  isOver() { return this.sim.over; }
  setLang(lang: 'pt' | 'en') { this.lang = lang; }
  setVapor(on: boolean) {
    this.scene.background = new THREE.Color(on ? '#140c24' : '#090612');
    (this.scene.fog as THREE.Fog).color.set(on ? '#140c24' : '#090612');
  }
  onResize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 62 : 48;
    this.camera.updateProjectionMatrix();
  }
}
