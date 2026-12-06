import * as THREE from 'three';
import {
  BRK_HALF_W,
  BRK_PADDLE_Z,
  BRK_TOP_Z,
  NeonBreakerSim,
  SynthInvadersSim,
} from '../shared/arcade-sims';
import { INPUT_LEFT, INPUT_RIGHT } from '../shared/sim';
import type { PlayableGameId } from './arcade-catalog';

export type ArcadeSfx = 'collect' | 'nearmiss' | 'nitro' | 'crash' | 'shield' | 'start';

export type WorldCallbacks = {
  onSfx: (kind: ArcadeSfx) => void;
  onPopup: (text: string) => void;
  onCrash: (finalScore: number) => void;
};

export type WorldRenderState = {
  score: number;
  combo: number;
  hudBadge: string;
  meterPct: number;
  meterHot: boolean;
  meterWarn: boolean;
  shieldText: string;
  bloomStrength: number;
  bloomThreshold: number;
};

export interface ArcadeGameWorld {
  readonly id: PlayableGameId;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  reset(seed: number): void;
  clearForTitle(): void;
  step(inputMask: number): void;
  render(dt: number, t: number, inputMask: number, state: 'title' | 'playing' | 'over'): WorldRenderState;
  getTickCount(): number;
  getScore(): number;
  isOver(): boolean;
  setVapor(on: boolean): void;
  setLang(lang: 'pt' | 'en'): void;
  onResize(aspect: number): void;
}

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

function createNeonGridFloor(line1: string, line2: string, ground: string): {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
} {
  const uniforms = {
    uTravel: { value: 0 },
    uLine1: { value: new THREE.Color(line1) },
    uLine2: { value: new THREE.Color(line2) },
    uGround: { value: new THREE.Color(ground) },
  };
  const geo = new THREE.PlaneGeometry(80, 70);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `uniform float uTravel; varying vec2 vGrid; varying float vDist;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vGrid = vec2(wp.x, wp.z - uTravel);
          vDist = length(wp.xz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `uniform vec3 uLine1, uLine2, uGround; varying vec2 vGrid; varying float vDist;
        void main(){
          vec2 g = vGrid * 0.55;
          vec2 w = fwidth(g);
          vec2 l = abs(fract(g - 0.5) - 0.5) / max(w, 1e-4);
          float line = 1.0 - min(min(l.x, l.y), 1.0);
          float fade = 1.0 - smoothstep(14.0, 32.0, vDist);
          vec3 tint = mix(uLine1, uLine2, smoothstep(-10.0, 10.0, vGrid.x));
          vec3 c = uGround + tint * line * 0.22 * fade;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  mesh.position.set(0, -0.5, -4);
  return { mesh, uniforms };
}

/* ============================================================================
   3D THREE.JS WORLD 2: SYNTH INVADERS '84
   ============================================================================ */

function buildStarfighter(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: '#21153a', metalness: 0.55, roughness: 0.4 });
  const cyan = new THREE.MeshBasicMaterial({ color: '#56c2d6' });
  const mint = new THREE.MeshBasicMaterial({ color: '#38c793' });
  const pink = new THREE.MeshBasicMaterial({ color: '#d44c9e' });

  // Sleek delta-wing fuselage
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.9, 4), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.rotation.z = Math.PI / 4;
  nose.scale.set(1.2, 1, 0.55);
  g.add(nose);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.72), hullMat);
  wings.position.set(0, -0.05, 0.32);
  g.add(wings);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.66), cyan);
  cockpit.position.set(0, 0.16, 0.08);
  g.add(cockpit);

  for (const sx of [-0.95, 0.95]) {
    const cannon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.92), mint);
    cannon.position.set(sx, 0.02, 0.05);
    g.add(cannon);
  }
  const thruster = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.16), pink);
  thruster.position.set(0, 0, 0.85);
  g.add(thruster);

  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(wings.geometry), new THREE.LineBasicMaterial({ color: '#38c793', transparent: true, opacity: 0.7 }));
  edge.position.copy(wings.position);
  g.add(edge);
  return g;
}

function buildInvaderMesh(tier: 0 | 1 | 2): THREE.Group {
  const g = new THREE.Group();
  const colors = ['#36c48f', '#d94c9e', '#dfb44b'];
  const col = colors[tier];
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#201038',
    emissive: col,
    emissiveIntensity: 0.28,
    roughness: 0.45,
  });
  const neonMat = new THREE.MeshBasicMaterial({ color: col });

  const body = new THREE.Mesh(
    tier === 2 ? new THREE.OctahedronGeometry(0.56, 0) : new THREE.BoxGeometry(1.05, 0.52, 0.65),
    coreMat,
  );
  g.add(body);

  // Classic arcade pixel-voxel arms / antennae
  for (const sx of [-0.62, 0.62]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.38), neonMat);
    wing.position.set(sx, tier === 1 ? 0.14 : -0.1, 0);
    g.add(wing);
  }
  for (const ex of [-0.22, 0.22]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.12), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    eye.position.set(ex, 0.06, 0.34);
    g.add(eye);
  }
  return g;
}

function buildUfoMesh(): THREE.Group {
  const g = new THREE.Group();
  const saucer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 1.15, 0.35, 12),
    new THREE.MeshStandardMaterial({ color: '#2b0948', emissive: '#ffe66d', emissiveIntensity: 0.5 }),
  );
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#00f0ff' }),
  );
  dome.position.y = 0.22;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.055, 8, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe66d' }),
  );
  ring.rotation.x = Math.PI / 2;
  g.add(saucer, dome, ring);
  return g;
}

export class SynthInvadersWorld implements ArcadeGameWorld {
  readonly id: PlayableGameId = 'invaders';
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private sim = new SynthInvadersSim(1);
  private ship: THREE.Group;
  private ufoMesh: THREE.Group;
  private floorU: Record<string, THREE.IUniform>;
  private stars: THREE.Points;
  private invaderMeshes = new Map<number, THREE.Group>();
  private bulletMeshes = new Map<number, THREE.Mesh>();
  private particles: Particle[] = [];
  private particleGeo = new THREE.OctahedronGeometry(0.14, 0);
  private playerBulletGeo = new THREE.BoxGeometry(0.16, 0.16, 0.95);
  private enemyBulletGeo = new THREE.OctahedronGeometry(0.24, 0);
  private playerBulletMat = new THREE.MeshBasicMaterial({ color: '#63d8e8' });
  private enemyBulletMat = new THREE.MeshBasicMaterial({ color: '#e84870' });

  private shake = 0;
  private lang: 'pt' | 'en' = 'pt';
  private vapor = false;
  private travel = 0;

  constructor(aspect: number, private cb: WorldCallbacks) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.1, 140);
    this.camera.position.set(0, 14.5, 14.2);
    this.camera.lookAt(0, 0, -3.5);

    this.scene.background = new THREE.Color('#040010');
    this.scene.add(new THREE.AmbientLight('#8f6bff', 1.4));
    const dl = new THREE.DirectionalLight('#05ffa1', 1.1);
    dl.position.set(6, 16, 8);
    this.scene.add(dl);

    const floor = createNeonGridFloor('#2a9e74', '#a83682', '#060212');
    this.floorU = floor.uniforms;
    this.scene.add(floor.mesh);

    // Subtle glowing arena boundary rails
    const railMat = new THREE.MeshBasicMaterial({ color: '#38b588', transparent: true, opacity: 0.32 });
    for (const sx of [-9.4, 9.4]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 23), railMat);
      r.position.set(sx, 0, -4.5);
      this.scene.add(r);
    }

    // Starfield
    const starPos = new Float32Array(240 * 3);
    for (let i = 0; i < 240; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 48;
      starPos[i * 3 + 1] = 2 + Math.random() * 14;
      starPos[i * 3 + 2] = -36 + Math.random() * 44;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: '#c4f5ff', size: 0.16 }));
    this.scene.add(this.stars);

    this.ship = buildStarfighter();
    this.ship.position.set(0, 0.35, 5.4);
    this.scene.add(this.ship);

    this.ufoMesh = buildUfoMesh();
    this.ufoMesh.visible = false;
    this.scene.add(this.ufoMesh);
  }

  private clearMeshes() {
    for (const m of this.invaderMeshes.values()) this.scene.remove(m);
    for (const m of this.bulletMeshes.values()) this.scene.remove(m);
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
      (pt.mesh.material as THREE.Material).dispose();
    }
    this.invaderMeshes.clear();
    this.bulletMeshes.clear();
    this.particles = [];
  }

  private spawnParticles(x: number, z: number, color: string, count = 14) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat.clone());
      m.position.set(x, 0.4, z);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 10,
        2 + Math.random() * 6,
        (Math.random() - 0.5) * 10,
      );
      this.scene.add(m);
      this.particles.push({ mesh: m, vel, life: 0.55, maxLife: 0.55 });
    }
  }

  reset(seed: number) {
    this.clearMeshes();
    this.sim = new SynthInvadersSim(seed);
    this.shake = 0;
  }

  clearForTitle() {
    this.clearMeshes();
    this.sim = new SynthInvadersSim(1984);
    this.shake = 0;
  }

  step(inputMask: number) {
    const events = this.sim.step(inputMask);
    for (const ev of events) {
      if (ev.type === 'fire') {
        this.cb.onSfx('nitro');
      } else if (ev.type === 'hit') {
        const col = ev.tier === 2 ? '#ffe66d' : ev.tier === 1 ? '#ff2bd6' : '#05ffa1';
        this.spawnParticles(ev.x, ev.z, col, 14);
        this.cb.onSfx('collect');
        if (ev.combo >= 3) this.cb.onPopup(`⚡ +${ev.pts}  ×${ev.combo}`);
      } else if (ev.type === 'ufo_hit') {
        this.spawnParticles(ev.x, ev.z, '#ffe66d', 24);
        this.shake = 0.7;
        this.cb.onSfx('nearmiss');
        this.cb.onPopup(`🛸 UFO +${ev.pts}!`);
      } else if (ev.type === 'player_hit') {
        this.spawnParticles(ev.x, 5.4, '#ff2b6b', 22);
        this.shake = 1.1;
        this.cb.onSfx('crash');
        this.cb.onPopup(this.lang === 'en' ? `⚠ HULL HIT! ${ev.lives} LEFT` : `⚠ DANO! ${ev.lives} VIDAS`);
      } else if (ev.type === 'wave_clear') {
        this.cb.onSfx('shield');
        this.cb.onPopup(this.lang === 'en' ? `✦ WAVE ${String(ev.wave).padStart(2, '0')}!` : `✦ ONDA ${String(ev.wave).padStart(2, '0')}!`);
      } else if (ev.type === 'crash') {
        this.shake = 1.4;
        this.cb.onCrash(ev.finalScore);
      }
    }
  }

  render(dt: number, t: number, inputMask: number, state: 'title' | 'playing' | 'over'): WorldRenderState {
    this.travel += dt * (state === 'playing' ? 14 : 6);
    this.floorU.uTravel.value = this.travel;

    const steer = state === 'playing'
      ? ((inputMask & INPUT_RIGHT) ? 1 : 0) - ((inputMask & INPUT_LEFT) ? 1 : 0)
      : Math.sin(t * 0.9) * 0.5;
    const shipX = state === 'title' ? Math.sin(t * 0.9) * 4.5 : this.sim.playerX;
    this.ship.position.set(shipX, 0.35 + Math.sin(t * 6) * 0.05, 5.4);
    this.ship.rotation.z += (-steer * 0.36 - this.ship.rotation.z) * Math.min(1, dt * 12);
    this.ship.visible = state !== 'playing' || this.sim.invuln <= 0 || Math.floor(t * 18) % 2 === 0;

    // Sync invaders
    const activeInvIds = new Set<number>();
    for (const inv of this.sim.invaders) {
      if (!inv.alive) continue;
      activeInvIds.add(inv.id);
      let m = this.invaderMeshes.get(inv.id);
      if (!m) {
        m = buildInvaderMesh(inv.tier);
        this.scene.add(m);
        this.invaderMeshes.set(inv.id, m);
      }
      m.position.set(inv.x, 0.4 + Math.sin(t * 5 + inv.col * 0.7) * 0.12, inv.z);
      m.rotation.y = Math.sin(t * 3 + inv.row) * 0.28;
    }
    for (const [id, m] of this.invaderMeshes) {
      if (!activeInvIds.has(id)) {
        this.scene.remove(m);
        this.invaderMeshes.delete(id);
      }
    }

    // Sync UFO
    this.ufoMesh.visible = this.sim.ufo.active;
    if (this.sim.ufo.active) {
      this.ufoMesh.position.set(this.sim.ufo.x, 0.75, this.sim.ufo.z);
      this.ufoMesh.rotation.y = t * 4;
    }

    // Sync bullets
    const activeBIds = new Set<number>();
    for (const b of this.sim.bullets) {
      activeBIds.add(b.id);
      let m = this.bulletMeshes.get(b.id);
      if (!m) {
        m = new THREE.Mesh(
          b.fromPlayer ? this.playerBulletGeo : this.enemyBulletGeo,
          b.fromPlayer ? this.playerBulletMat : this.enemyBulletMat,
        );
        this.scene.add(m);
        this.bulletMeshes.set(b.id, m);
      }
      m.position.set(b.x, 0.4, b.z);
      if (!b.fromPlayer) m.rotation.y = t * 6;
    }
    for (const [id, m] of this.bulletMeshes) {
      if (!activeBIds.has(id)) {
        this.scene.remove(m);
        this.bulletMeshes.delete(id);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      pt.vel.y -= dt * 12;
      const frac = Math.max(0, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(frac);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    this.shake = Math.max(0, this.shake - dt * 2.8);
    const sx = (Math.random() - 0.5) * this.shake * 0.6;
    const sy = (Math.random() - 0.5) * this.shake * 0.4;
    this.camera.position.set(shipX * 0.14 + sx, 14.5 + sy, 14.2);
    this.camera.lookAt(shipX * 0.08, 0, -3.5);

    const aliveCount = this.sim.invaders.reduce((a, inv) => a + (inv.alive ? 1 : 0), 0);
    const waveProgress = ((32 - aliveCount) / 32) * 100;
    const hearts = '♥'.repeat(Math.max(0, this.sim.lives));

    return {
      score: this.sim.score,
      combo: this.sim.combo,
      hudBadge: `${this.lang === 'en' ? 'WAVE' : 'ONDA'} ${String(this.sim.wave).padStart(2, '0')}`,
      meterPct: waveProgress,
      meterHot: this.sim.combo >= 4,
      meterWarn: this.sim.lives === 1,
      shieldText: hearts ? `${hearts} ${this.lang === 'en' ? 'SHIELD' : 'VIDAS'}` : '',
      bloomStrength: 0.2,
      bloomThreshold: 0.78,
    };
  }

  getTickCount() { return this.sim.tickCount; }
  getScore() { return this.sim.score; }
  isOver() { return this.sim.over; }
  setLang(lang: 'pt' | 'en') { this.lang = lang; }
  setVapor(on: boolean) {
    this.vapor = on;
    this.scene.background = new THREE.Color(on ? '#140726' : '#040010');
    this.floorU.uLine1.value.set(on ? '#7afcff' : '#05ffa1');
    this.floorU.uLine2.value.set(on ? '#ff9de2' : '#ff2bd6');
    this.floorU.uGround.value.set(on ? '#120624' : '#050012');
    void this.vapor;
  }
  onResize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 66 : 52;
    this.camera.updateProjectionMatrix();
  }
}

/* ============================================================================
   3D THREE.JS WORLD 3: NEON BREAKER '84 (3D Cyber Arkanoid)
   ============================================================================ */

const BRICK_ROW_COLORS = ['#c94088', '#d97343', '#d4b44a', '#3aa8c9', '#34b885'];

export class NeonBreakerWorld implements ArcadeGameWorld {
  readonly id: PlayableGameId = 'breaker';
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private sim = new NeonBreakerSim(1);
  private paddleGroup: THREE.Group;
  private paddleBar: THREE.Mesh;
  private ballMesh: THREE.Mesh;
  private ballLight: THREE.PointLight;
  private trailMeshes: THREE.Mesh[] = [];
  private trailHistory: THREE.Vector3[] = [];
  private floorU: Record<string, THREE.IUniform>;
  private brickMeshes = new Map<number, THREE.Mesh>();
  private dropMeshes = new Map<number, THREE.Mesh>();
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private brickGeo = new THREE.BoxGeometry(1.52, 0.42, 0.68);
  private dropGeo = new THREE.OctahedronGeometry(0.36, 0);

  private shake = 0;
  private lang: 'pt' | 'en' = 'pt';
  private travel = 0;

  constructor(aspect: number, private cb: WorldCallbacks) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 140);
    this.camera.position.set(0, 15.8, 13.4);
    this.camera.lookAt(0, 0, -3.2);

    this.scene.background = new THREE.Color('#050114');
    this.scene.add(new THREE.AmbientLight('#8f6bff', 1.45));
    const dl = new THREE.DirectionalLight('#ffe66d', 1.15);
    dl.position.set(5, 16, 10);
    this.scene.add(dl);

    const floor = createNeonGridFloor('#b59a45', '#2f8ca8', '#080414');
    this.floorU = floor.uniforms;
    this.scene.add(floor.mesh);

    // Subtle arena frame walls (left, right, top — clean contrast without eye strain)
    const wallMat = new THREE.MeshStandardMaterial({ color: '#1b1433', emissive: '#359bb5', emissiveIntensity: 0.35, roughness: 0.4 });
    const topMat = new THREE.MeshStandardMaterial({ color: '#241136', emissive: '#b5387d', emissiveIntensity: 0.35, roughness: 0.4 });
    const sideLen = BRK_PADDLE_Z - BRK_TOP_Z + 2.2;
    for (const sx of [-BRK_HALF_W - 0.15, BRK_HALF_W + 0.15]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.45, sideLen), wallMat);
      w.position.set(sx, 0.2, (BRK_TOP_Z + BRK_PADDLE_Z) * 0.5 + 0.6);
      this.scene.add(w);
    }
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(BRK_HALF_W * 2 + 0.54, 0.45, 0.28), topMat);
    topWall.position.set(0, 0.2, BRK_TOP_Z - 0.15);
    this.scene.add(topWall);

    // Sculpted paddle (crisp & readable, soft glow)
    this.paddleGroup = new THREE.Group();
    this.paddleBar = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 0.36, 0.56),
      new THREE.MeshStandardMaterial({
        color: '#221542',
        emissive: '#38adc4',
        emissiveIntensity: 0.38,
        roughness: 0.35,
      }),
    );
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(3.34, 0.1, 0.6),
      new THREE.MeshBasicMaterial({ color: '#dec068' }),
    );
    trim.position.y = 0.16;
    this.paddleGroup.add(this.paddleBar, trim);
    this.paddleGroup.position.set(0, 0.22, BRK_PADDLE_Z);
    this.scene.add(this.paddleGroup);

    // Clean luminous plasma ball + soft motion trail
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#f2e8b3' }),
    );
    this.ballLight = new THREE.PointLight('#dec068', 1.2, 6);
    this.ballMesh.add(this.ballLight);
    this.scene.add(this.ballMesh);

    for (let i = 0; i < 6; i++) {
      const tm = new THREE.Mesh(
        new THREE.SphereGeometry(0.24 * (1 - i * 0.12), 10, 8),
        new THREE.MeshBasicMaterial({
          color: i < 2 ? '#dec068' : '#b84688',
          transparent: true,
          opacity: 0.3 * (1 - i / 6),
        }),
      );
      tm.visible = false;
      this.scene.add(tm);
      this.trailMeshes.push(tm);
    }
  }

  private clearMeshes() {
    for (const m of this.brickMeshes.values()) {
      this.scene.remove(m);
      (m.material as THREE.Material).dispose();
    }
    for (const m of this.dropMeshes.values()) {
      this.scene.remove(m);
      (m.material as THREE.Material).dispose();
    }
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
      (pt.mesh.material as THREE.Material).dispose();
    }
    this.brickMeshes.clear();
    this.dropMeshes.clear();
    this.particles = [];
    this.trailHistory = [];
    for (const tm of this.trailMeshes) tm.visible = false;
  }

  private spawnParticles(x: number, z: number, color: string, count = 12) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat.clone());
      m.position.set(x, 0.35, z);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        2.2 + Math.random() * 5.5,
        (Math.random() - 0.5) * 9,
      );
      this.scene.add(m);
      this.particles.push({ mesh: m, vel, life: 0.5, maxLife: 0.5 });
    }
  }

  reset(seed: number) {
    this.clearMeshes();
    this.sim = new NeonBreakerSim(seed);
    this.shake = 0;
  }

  clearForTitle() {
    this.clearMeshes();
    this.sim = new NeonBreakerSim(1984);
    this.shake = 0;
  }

  step(inputMask: number) {
    const events = this.sim.step(inputMask);
    for (const ev of events) {
      if (ev.type === 'launch' || ev.type === 'paddle_hit') {
        this.cb.onSfx('nitro');
      } else if (ev.type === 'brick_hit') {
        const col = BRICK_ROW_COLORS[ev.row % BRICK_ROW_COLORS.length];
        this.spawnParticles(ev.x, ev.z, col, ev.destroyed ? 12 : 6);
        this.cb.onSfx('collect');
        if (ev.destroyed && ev.combo >= 3) this.cb.onPopup(`💥 +${ev.pts}  ×${ev.combo}`);
      } else if (ev.type === 'powerup') {
        this.spawnParticles(ev.x, ev.z, ev.kind === 'life' ? '#05ffa1' : '#00f0ff', 16);
        this.cb.onSfx('shield');
        this.cb.onPopup(
          ev.kind === 'wide'
            ? (this.lang === 'en' ? '⚡ WIDE PADDLE!' : '⚡ RAQUETE LARGA!')
            : (this.lang === 'en' ? '♥ EXTRA LIFE!' : '♥ VIDA EXTRA!'),
        );
      } else if (ev.type === 'life_lost') {
        this.shake = 1.1;
        this.cb.onSfx('crash');
        this.cb.onPopup(this.lang === 'en' ? `⚠ BALL LOST! ${ev.lives} LEFT` : `⚠ BOLA PERDIDA! ${ev.lives} VIDAS`);
      } else if (ev.type === 'stage_clear') {
        this.cb.onSfx('shield');
        this.cb.onPopup(this.lang === 'en' ? `★ STAGE ${String(ev.stage).padStart(2, '0')}!` : `★ FASE ${String(ev.stage).padStart(2, '0')}!`);
      } else if (ev.type === 'crash') {
        this.shake = 1.4;
        this.cb.onCrash(ev.finalScore);
      }
    }
  }

  render(dt: number, t: number, _inputMask: number, state: 'title' | 'playing' | 'over'): WorldRenderState {
    this.travel += dt * 4.5;
    this.floorU.uTravel.value = this.travel;

    const px = state === 'title' ? Math.sin(t * 1.4) * 3.8 : this.sim.paddleX;
    const scaleX = this.sim.paddleHalfW / 1.65;
    this.paddleGroup.position.set(px, 0.24, BRK_PADDLE_Z);
    this.paddleGroup.scale.x += (scaleX - this.paddleGroup.scale.x) * Math.min(1, dt * 10);

    const bx = state === 'title' ? Math.sin(t * 2.1) * 4.2 : this.sim.ballX;
    const bz = state === 'title' ? -2 + Math.cos(t * 2.6) * 5.2 : this.sim.ballZ;
    this.ballMesh.position.set(bx, 0.36, bz);

    this.trailHistory.unshift(new THREE.Vector3(bx, 0.36, bz));
    if (this.trailHistory.length > this.trailMeshes.length) this.trailHistory.pop();
    for (let i = 0; i < this.trailMeshes.length; i++) {
      const pos = this.trailHistory[i];
      if (pos) {
        this.trailMeshes[i].visible = true;
        this.trailMeshes[i].position.copy(pos);
      }
    }

    // Sync bricks
    const activeBricks = new Set<number>();
    for (const b of this.sim.bricks) {
      if (!b.alive) continue;
      activeBricks.add(b.id);
      const col = BRICK_ROW_COLORS[b.row % BRICK_ROW_COLORS.length];
      let m = this.brickMeshes.get(b.id);
      if (!m) {
        const mat = new THREE.MeshStandardMaterial({
          color: '#20133a',
          emissive: col,
          emissiveIntensity: b.hp > 1 ? 0.52 : 0.3,
          roughness: 0.38,
          metalness: 0.35,
        });
        m = new THREE.Mesh(this.brickGeo, mat);
        m.position.set(b.x, 0.26, b.z);
        this.scene.add(m);
        this.brickMeshes.set(b.id, m);
      } else {
        (m.material as THREE.MeshStandardMaterial).emissiveIntensity = b.hp > 1 ? 0.52 : 0.26;
      }
    }
    for (const [id, m] of this.brickMeshes) {
      if (!activeBricks.has(id)) {
        this.scene.remove(m);
        (m.material as THREE.Material).dispose();
        this.brickMeshes.delete(id);
      }
    }

    // Sync power-up drops
    const activeDrops = new Set<number>();
    for (const d of this.sim.drops) {
      activeDrops.add(d.id);
      let m = this.dropMeshes.get(d.id);
      if (!m) {
        m = new THREE.Mesh(
          this.dropGeo,
          new THREE.MeshBasicMaterial({ color: d.kind === 'life' ? '#05ffa1' : '#00f0ff' }),
        );
        this.scene.add(m);
        this.dropMeshes.set(d.id, m);
      }
      m.position.set(d.x, 0.45, d.z);
      m.rotation.y = t * 4;
      m.rotation.x = t * 2.5;
    }
    for (const [id, m] of this.dropMeshes) {
      if (!activeDrops.has(id)) {
        this.scene.remove(m);
        (m.material as THREE.Material).dispose();
        this.dropMeshes.delete(id);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      pt.vel.y -= dt * 13;
      const frac = Math.max(0, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(frac);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    this.shake = Math.max(0, this.shake - dt * 2.8);
    const sx = (Math.random() - 0.5) * this.shake * 0.55;
    const sy = (Math.random() - 0.5) * this.shake * 0.4;
    this.camera.position.set(px * 0.1 + sx, 15.8 + sy, 13.4);
    this.camera.lookAt(px * 0.05, 0, -3.2);

    const total = Math.max(1, this.sim.bricks.length);
    const alive = this.sim.bricks.reduce((a, b) => a + (b.alive ? 1 : 0), 0);
    const stagePct = ((total - alive) / total) * 100;
    const hearts = '♥'.repeat(Math.max(0, this.sim.lives));
    const wideTag = this.sim.wideTimer > 0 ? ' · WIDE' : '';

    return {
      score: this.sim.score,
      combo: this.sim.combo,
      hudBadge: `${this.lang === 'en' ? 'STAGE' : 'FASE'} ${String(this.sim.stage).padStart(2, '0')}`,
      meterPct: stagePct,
      meterHot: this.sim.combo >= 4 || this.sim.wideTimer > 0,
      meterWarn: this.sim.lives === 1,
      shieldText: hearts ? `${hearts}${wideTag}` : '',
      bloomStrength: 0.18,
      bloomThreshold: 0.8,
    };
  }

  getTickCount() { return this.sim.tickCount; }
  getScore() { return this.sim.score; }
  isOver() { return this.sim.over; }
  setLang(lang: 'pt' | 'en') { this.lang = lang; }
  setVapor(on: boolean) {
    this.scene.background = new THREE.Color(on ? '#15082e' : '#050114');
    this.floorU.uLine1.value.set(on ? '#fffb96' : '#ffe66d');
    this.floorU.uLine2.value.set(on ? '#7afcff' : '#00f0ff');
    this.floorU.uGround.value.set(on ? '#140726' : '#060114');
  }
  onResize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 66 : 50;
    this.camera.updateProjectionMatrix();
  }
}
