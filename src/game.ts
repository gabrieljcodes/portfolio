import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createLaserBarrier, createPlayerCar, createRivalCar, type PlayerCarRig } from './car';
import { getStoredNick, isValidNick, sanitizeNick, setStoredNick } from './leaderboard';

export type GameSfx = 'collect' | 'nearmiss' | 'nitro' | 'crash' | 'shield' | 'start';
export type GameCallbacks = {
  onSfx?: (kind: GameSfx) => void;
  onScoreChange?: (highScore: number) => void;
  onRunEnd?: (score: number, nick: string) => void;
  onClose?: () => void;
};

type Obstacle = {
  mesh: THREE.Group;
  kind: 'car' | 'barrier';
  lane: number;
  speed: number;
  halfW: number;
  halfL: number;
  passed: boolean;
  nearMissed: boolean;
};

type Pickup = {
  mesh: THREE.Group;
  kind: 'crystal' | 'shield';
  lane: number;
  taken: boolean;
};

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

const LANES = [-3.1, 0, 3.1];
const ROAD_HALF = 4.9;
const HI_KEY = 'neondrift_hi';
const RIVAL_SPEED = 16;
const NITRO_START_MIN = 12;
const NITRO_UNLOCK_MIN = 22;
const HYPER_SHIFT_SCORE = 100_000;
const HYPER_SHIFT_STEP = 15_000;

type GamePalette = {
  line1: string;
  line2: string;
  ground: string;
  road: string;
  horizon: string;
  fogScale: number;
  sunTop: string;
  sunBot: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  light?: boolean;
};

const PALETTE_OUTRUN: GamePalette = {
  line1: '#ff2bd6',
  line2: '#00f0ff',
  ground: '#07000f',
  road: '#06020d',
  horizon: '#ff2d95',
  fogScale: 0.18,
  sunTop: '#ffe66d',
  sunBot: '#ff2b8a',
  skyTop: '#030008',
  skyMid: '#1e0638',
  skyHorizon: '#ff2d95',
};

const PALETTE_VAPOR: GamePalette = {
  line1: '#ff9de2',
  line2: '#7afcff',
  ground: '#140726',
  road: '#0c051a',
  horizon: '#ffb3e6',
  fogScale: 0.24,
  sunTop: '#fffb96',
  sunBot: '#ff71ce',
  skyTop: '#1a0b3a',
  skyMid: '#6b3fa0',
  skyHorizon: '#ffb3e6',
};

// Alternating Dino-style day/night/invert palettes unlocked at 100k+ score
const HYPER_CYCLES: { pt: string; en: string; palette: GamePalette | null }[] = [
  {
    pt: '☀ 100K+ MODO INVERTIDO!',
    en: '☀ 100K+ SOLAR INVERT!',
    palette: {
      line1: '#d4009b',
      line2: '#0066ff',
      ground: '#ded3f5',
      road: '#1a0f2e',
      horizon: '#ffe4ad',
      fogScale: 0.72,
      sunTop: '#160430',
      sunBot: '#ff1e8a',
      skyTop: '#c4dcff',
      skyMid: '#f7c5ee',
      skyHorizon: '#fcebb3',
      light: true,
    },
  },
  {
    pt: '🌑 ECLIPSE CARMESIM!',
    en: '🌑 BLOOD ECLIPSE!',
    palette: {
      line1: '#ff1e42',
      line2: '#ffb800',
      ground: '#080005',
      road: '#090105',
      horizon: '#ff1e42',
      fogScale: 0.2,
      sunTop: '#fff07a',
      sunBot: '#ff1133',
      skyTop: '#050004',
      skyMid: '#2a0214',
      skyHorizon: '#ff2244',
    },
  },
  {
    pt: '⚡ MATRIX INVERTIDA!',
    en: '⚡ CYBER MINT INVERT!',
    palette: {
      line1: '#009e73',
      line2: '#7a28ff',
      ground: '#c9f2e9',
      road: '#0d1b2a',
      horizon: '#b8f7eb',
      fogScale: 0.72,
      sunTop: '#0a1436',
      sunBot: '#00c49a',
      skyTop: '#b8f7ec',
      skyMid: '#72e8da',
      skyHorizon: '#f5ebb0',
      light: true,
    },
  },
  {
    pt: '🌌 TURNO NOTURNO!',
    en: '🌌 NIGHT SHIFT!',
    palette: null, // Returns to user's base dark palette (Outrun / Vapor)
  },
];

const NOISE_GLSL = /* glsl */ `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

function createRoadPalm(rim: string): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshBasicMaterial({ color: '#090016' });
  const edgeMat = new THREE.LineBasicMaterial({ color: rim, transparent: true, opacity: 0.5 });
  let x = 0, y = 0;
  for (let i = 0; i < 6; i++) {
    const t = i / 6, h = 0.82;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * (1 - (t + 0.16) * 0.45), 0.18 * (1 - t * 0.45), h, 6), dark);
    const lean = t * 0.26;
    seg.position.set(x, y + h * 0.5, 0);
    seg.rotation.z = -lean;
    g.add(seg);
    x += Math.sin(lean) * h * 0.92;
    y += Math.cos(lean) * h * 0.92;
  }
  const crown = new THREE.Group();
  crown.position.set(x, y, 0);
  const fShape = new THREE.Shape();
  fShape.moveTo(0, 0);
  fShape.quadraticCurveTo(0.95, 0.48, 2.2, -0.4);
  fShape.quadraticCurveTo(1.05, 0.08, 0, -0.08);
  const fGeo = new THREE.ShapeGeometry(fShape, 5);
  const fEdges = new THREE.EdgesGeometry(fGeo);
  for (let i = 0; i < 7; i++) {
    const h = new THREE.Group();
    h.rotation.y = (i / 7) * Math.PI * 2;
    h.rotation.z = -0.08 + (i % 3) * 0.12;
    const m = new THREE.Mesh(fGeo, dark);
    m.material.side = THREE.DoubleSide;
    h.add(m, new THREE.LineSegments(fEdges, edgeMat));
    crown.add(h);
  }
  g.add(crown);
  return g;
}

function createArch(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#00c8d6', transparent: true, opacity: 0.65 });
  const pink = new THREE.MeshBasicMaterial({ color: '#d422b0', transparent: true, opacity: 0.68 });
  for (const sx of [-6.3, 6.3]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 7.2, 0.14), mat);
    p.position.set(sx, 3.6, 0);
    g.add(p);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(12.74, 0.14, 0.14), pink);
  top.position.set(0, 7.2, 0);
  g.add(top);
  return g;
}

export class NeonDriftGame {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();

  private car!: PlayerCarRig;
  private terrainU!: Record<string, THREE.IUniform>;
  private sunU!: Record<string, THREE.IUniform>;
  private skyU!: Record<string, THREE.IUniform>;
  private palms: { obj: THREE.Group; baseZ: number }[] = [];
  private arches: { obj: THREE.Group; baseZ: number }[] = [];

  private obstacles: Obstacle[] = [];
  private pickups: Pickup[] = [];
  private particles: Particle[] = [];
  private particleGeo = new THREE.OctahedronGeometry(0.16, 0);

  private keys = new Set<string>();
  private touchSteer = 0;
  private touchNitro = false;

  private initialized = false;
  private active = false;
  private state: 'title' | 'playing' | 'over' = 'title';
  private vapor = false;
  private lang: 'pt' | 'en' = 'pt';

  // Gameplay values
  private carX = 0;
  private carVx = 0;
  private travel = 0;
  private speed = 38;
  private score = 0;
  private highScore = Number(localStorage.getItem(HI_KEY) || 0);
  private combo = 1;
  private comboTimer = 0;
  private nitro = 65; // 0..100
  private nitroActive = false;
  private nitroLocked = false;
  private camZ = 8.5;
  private shieldOn = false;
  private invuln = 0;
  private shake = 0;
  private safeLane = 1;
  private waveCooldownDist = 0;
  private waveCooldownTime = 0;
  private lastPattern = -1;
  private speedMilestone = 0;
  private hyperPhase = -1;
  private targetPalette: GamePalette = PALETTE_OUTRUN;
  private tmpColor = new THREE.Color();
  private pickupTimer = 0;
  private nitroWasOn = false;
  private driftSparkTimer = 0;

  // HUD elements
  private hudScore!: HTMLElement;
  private hudBest!: HTMLElement;
  private hudSpeed!: HTMLElement;
  private hudCombo!: HTMLElement;
  private hudNitro!: HTMLElement;
  private hudShield!: HTMLElement;
  private hudPopup!: HTMLElement;
  private overlayTitle!: HTMLElement;
  private overlayOver!: HTMLElement;
  private overScore!: HTMLElement;
  private overBest!: HTMLElement;
  private nickForm!: HTMLFormElement;
  private nickInput!: HTMLInputElement;
  private playerNick = getStoredNick();
  private popupT = 0;

  private cb: GameCallbacks;

  constructor(private root: HTMLElement, callbacks: GameCallbacks = {}) {
    this.cb = callbacks;
    this.canvas = root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.hudScore = root.querySelector('#g-score')!;
    this.hudBest = root.querySelector('#g-best')!;
    this.hudSpeed = root.querySelector('#g-speed')!;
    this.hudCombo = root.querySelector('#g-combo')!;
    this.hudNitro = root.querySelector('#g-nitro')!;
    this.hudShield = root.querySelector('#g-shield')!;
    this.hudPopup = root.querySelector('#g-popup')!;
    this.overlayTitle = root.querySelector('#g-title')!;
    this.overlayOver = root.querySelector('#g-over')!;
    this.overScore = root.querySelector('#g-over-score')!;
    this.overBest = root.querySelector('#g-over-best')!;
    this.nickForm = root.querySelector<HTMLFormElement>('#g-nick-form')!;
    this.nickInput = root.querySelector<HTMLInputElement>('#g-nick')!;

    if (this.playerNick) this.nickInput.value = this.playerNick;
    this.hudBest.textContent = String(this.highScore);
    this.bindControls();
  }

  getHighScore() { return this.highScore; }
  getPlayerNick() { return this.playerNick; }
  setLang(lang: 'pt' | 'en') { this.lang = lang; }

  private basePalette(): GamePalette {
    return this.vapor ? PALETTE_VAPOR : PALETTE_OUTRUN;
  }

  private applyPaletteInstant(p: GamePalette) {
    this.targetPalette = p;
    if (!this.initialized) return;
    this.terrainU.uLine1.value.set(p.line1);
    this.terrainU.uLine2.value.set(p.line2);
    this.terrainU.uGround.value.set(p.ground);
    this.terrainU.uRoad.value.set(p.road);
    this.terrainU.uHorizon.value.set(p.horizon);
    this.terrainU.uFogScale.value = p.fogScale;
    this.sunU.uTop.value.set(p.sunTop);
    this.sunU.uBot.value.set(p.sunBot);
    this.skyU.uTop.value.set(p.skyTop);
    this.skyU.uMid.value.set(p.skyMid);
    this.skyU.uHorizon.value.set(p.skyHorizon);
  }

  private lerpPalette(dt: number) {
    const p = this.targetPalette;
    const k = Math.min(1, dt * 2.4);
    const blend = (c: THREE.Color, hex: string) => c.lerp(this.tmpColor.set(hex), k);
    blend(this.terrainU.uLine1.value, p.line1);
    blend(this.terrainU.uLine2.value, p.line2);
    blend(this.terrainU.uGround.value, p.ground);
    blend(this.terrainU.uRoad.value, p.road);
    blend(this.terrainU.uHorizon.value, p.horizon);
    this.terrainU.uFogScale.value += (p.fogScale - this.terrainU.uFogScale.value) * k;
    blend(this.sunU.uTop.value, p.sunTop);
    blend(this.sunU.uBot.value, p.sunBot);
    blend(this.skyU.uTop.value, p.skyTop);
    blend(this.skyU.uMid.value, p.skyMid);
    blend(this.skyU.uHorizon.value, p.skyHorizon);
  }

  setVapor(on: boolean) {
    this.vapor = on;
    if (this.hyperPhase < 0 || HYPER_CYCLES[this.hyperPhase % HYPER_CYCLES.length].palette === null) {
      this.applyPaletteInstant(this.basePalette());
    }
  }

  private initScene() {
    this.initialized = true;
    const mobile = matchMedia('(max-width: 760px)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.5));
    this.renderer.setSize(innerWidth, innerHeight);

    this.camera = new THREE.PerspectiveCamera(mobile ? 72 : 62, innerWidth / innerHeight, 0.1, 460);
    this.camera.position.set(0, 2.8, 7.6);
    this.camera.lookAt(0, 1.0, -25);

    // Balanced lighting (no blinding specular glare on car cabin)
    this.scene.add(new THREE.AmbientLight('#8f6bff', 1.35));
    const sunLight = new THREE.DirectionalLight('#ffb5e8', 1.05);
    sunLight.position.set(0, 18, -30);
    this.scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight('#00e5ff', 0.95);
    rimLight.position.set(10, 8, 12);
    this.scene.add(rimLight);

    // Sky sphere
    this.skyU = {
      uTop: { value: new THREE.Color('#030008') },
      uMid: { value: new THREE.Color('#1e0638') },
      uHorizon: { value: new THREE.Color('#ff2d95') },
    };
    this.scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(380, 24, 14),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 uTop, uMid, uHorizon; varying vec3 vDir;
          void main(){ float y = vDir.y;
            vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.16, y));
            c = mix(c, uTop, smoothstep(0.14, 0.55, y));
            gl_FragColor = vec4(c, 1.0); }`,
      }),
    ));

    // Sliced Sunset
    this.sunU = {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color('#ffe66d') },
      uBot: { value: new THREE.Color('#ff2b8a') },
    };
    const sun = new THREE.Mesh(
      new THREE.PlaneGeometry(82, 82),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: this.sunU,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime; uniform vec3 uTop, uBot; varying vec2 vUv;
          void main(){
            float d = length(vUv * 2.0 - 1.0);
            float a = smoothstep(1.0, 0.985, d);
            vec3 c = mix(uBot, uTop, smoothstep(0.15, 0.85, vUv.y));
            if (vUv.y < 0.58) {
              float s = fract(vUv.y * 10.0 + uTime * 0.28);
              float th = mix(0.62, 0.06, vUv.y / 0.58);
              a *= smoothstep(th - 0.03, th + 0.03, s);
            }
            gl_FragColor = vec4(c * 0.88, a);
          }`,
      }),
    );
    sun.position.set(0, 42, -245);
    this.scene.add(sun);

    // 3-lane Neon Highway + Mountains
    this.terrainU = {
      uTravel: { value: 0 },
      uLine1: { value: new THREE.Color('#ff2bd6') },
      uLine2: { value: new THREE.Color('#00f0ff') },
      uGround: { value: new THREE.Color('#07000f') },
      uRoad: { value: new THREE.Color('#06020d') },
      uHorizon: { value: new THREE.Color('#ff2d95') },
      uFogScale: { value: 0.18 },
    };
    const tGeo = new THREE.PlaneGeometry(120, 270, mobile ? 96 : 150, mobile ? 160 : 240);
    tGeo.rotateX(-Math.PI / 2);
    const terrain = new THREE.Mesh(tGeo, new THREE.ShaderMaterial({
      uniforms: this.terrainU,
      vertexShader: `${NOISE_GLSL}
        uniform float uTravel; varying vec2 vGrid; varying float vH; varying float vDist;
        void main(){
          vec3 p = position;
          vec2 q = vec2(p.x, p.z - uTravel);
          float side = smoothstep(6.2, 16.0, abs(q.x));
          float h = side * (fbm(q * 0.09) * 11.0 + 1.5);
          p.y += h;
          vGrid = q; vH = h;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uLine1, uLine2, uGround, uRoad, uHorizon; uniform float uFogScale;
        varying vec2 vGrid; varying float vH; varying float vDist;
        void main(){
          float ax = abs(vGrid.x);
          float onRoad = 1.0 - smoothstep(4.75, 5.15, ax);

          // Mountains wireframe grid (works in both dark and inverted daylight palettes)
          vec2 g = vGrid / 2.2;
          vec2 w = fwidth(g);
          vec2 gl = abs(fract(g - 0.5) - 0.5) / max(w, 1e-4);
          float gridLine = 1.0 - min(min(gl.x, gl.y), 1.0);
          vec3 gridTint = mix(uLine1, uLine2, clamp(vH / 10.0, 0.0, 1.0));
          vec3 mCol = mix(uGround, gridTint, gridLine * 0.65);

          // High-contrast road asphalt with crisp thin lane lines & curbs (always readable!)
          vec3 roadCol = uRoad;
          float curb = smoothstep(0.18, 0.02, abs(ax - 4.88));
          float dash = step(0.48, fract(vGrid.y * 0.14));
          float laneMark = smoothstep(0.06, 0.015, abs(ax - 1.55)) * dash;
          float roadGrid = (1.0 - smoothstep(0.0, 0.05, abs(fract(vGrid.y * 0.22) - 0.5))) * 0.06;
          roadCol += uLine2 * curb * 0.85 + uLine1 * laneMark * 0.62 + uLine1 * roadGrid;

          vec3 c = mix(mCol, roadCol, onRoad);
          float fog = smoothstep(95.0, 250.0, vDist);
          c = mix(c, uHorizon * uFogScale, fog * 0.85);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    terrain.position.z = -120;
    this.scene.add(terrain);

    // Palms flanking the road
    const pCount = mobile ? 10 : 16;
    for (let i = 0; i < pCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const palm = createRoadPalm(side < 0 ? '#ff2bd6' : '#00f0ff');
      const z = -10 - i * (150 / pCount);
      palm.position.set(side * (6.6 + (i % 3) * 0.7), -0.1, z);
      palm.scale.setScalar(0.95 + (i % 3) * 0.18);
      if (side < 0) palm.scale.x *= -1;
      this.scene.add(palm);
      this.palms.push({ obj: palm, baseZ: z });
    }

    // Neon highway light gates
    for (let i = 0; i < 4; i++) {
      const arch = createArch();
      const z = -25 - i * 42;
      arch.position.set(0, 0, z);
      this.scene.add(arch);
      this.arches.push({ obj: arch, baseZ: z });
    }

    // Player car
    this.car = createPlayerCar();
    this.car.group.position.set(0, 0, 0);
    this.scene.add(this.car.group);

    // Crisp selective neon bloom (high threshold so road/sun never wash out obstacles)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.36, 0.42, 0.62);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.setVapor(this.vapor);
    addEventListener('resize', this.onResize);
  }

  open() {
    if (!this.initialized) this.initScene();
    this.active = true;
    this.root.classList.add('open');
    this.root.setAttribute('aria-hidden', 'false');
    this.onResize();
    this.showTitle();
    this.clock.getDelta();
    this.renderer.setAnimationLoop(this.tick);
  }

  close() {
    this.active = false;
    this.keys.clear();
    this.touchSteer = 0;
    this.touchNitro = false;
    this.root.classList.remove('open');
    this.root.setAttribute('aria-hidden', 'true');
    if (this.initialized) this.renderer.setAnimationLoop(null);
    this.cb.onClose?.();
  }

  private showTitle(focusNick = false) {
    this.state = 'title';
    this.clearEntities();
    this.carX = 0;
    this.carVx = 0;
    this.speed = 28;
    this.hyperPhase = -1;
    this.applyPaletteInstant(this.basePalette());
    this.car.group.position.set(0, 0, 0);
    this.overlayTitle.hidden = false;
    this.overlayOver.hidden = true;
    this.hudBest.textContent = String(this.highScore);
    const saved = getStoredNick();
    if (saved && !this.nickInput.value) {
      this.playerNick = saved;
      this.nickInput.value = saved;
    }
    if (focusNick) {
      requestAnimationFrame(() => {
        this.nickInput.focus();
        this.nickInput.select();
      });
    }
  }

  startRun() {
    this.clearEntities();
    this.state = 'playing';
    this.carX = 0;
    this.carVx = 0;
    this.speed = 30;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.nitro = 70;
    this.nitroActive = false;
    this.nitroLocked = false;
    this.nitroWasOn = false;
    this.camZ = 8.5;
    this.shieldOn = false;
    this.invuln = 0;
    this.shake = 0;
    this.safeLane = 1;
    this.waveCooldownDist = 34;
    this.waveCooldownTime = 0.7;
    this.lastPattern = -1;
    this.speedMilestone = 0;
    this.hyperPhase = -1;
    this.applyPaletteInstant(this.basePalette());
    this.pickupTimer = 0.7;
    this.overlayTitle.hidden = true;
    this.overlayOver.hidden = true;
    this.cb.onSfx?.('start');
    this.popup('GO!! 🔥');
  }

  private clearEntities() {
    for (const o of this.obstacles) this.scene.remove(o.mesh);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    for (const pt of this.particles) this.scene.remove(pt.mesh);
    this.obstacles = [];
    this.pickups = [];
    this.particles = [];
  }

  private popup(text: string) {
    this.hudPopup.textContent = text;
    this.hudPopup.classList.remove('pop');
    void this.hudPopup.offsetWidth;
    this.hudPopup.classList.add('pop');
    clearTimeout(this.popupT);
    this.popupT = window.setTimeout(() => this.hudPopup.classList.remove('pop'), 1100);
  }

  private spawnParticles(pos: THREE.Vector3, color: string, count: number, spread = 8) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat.clone());
      m.position.copy(pos);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * spread,
        1.5 + Math.random() * spread * 0.6,
        (Math.random() - 0.5) * spread,
      );
      this.scene.add(m);
      this.particles.push({ mesh: m, vel, life: 0.55 + Math.random() * 0.35, maxLife: 0.85 });
    }
  }

  private getBaseSpeed() {
    // Chrome Dino-style ramp: starts chill (30 ≈ 114 km/h), accelerates steadily with score
    // ~48 @ 5k, ~61 @ 15k, ~82 @ 40k, ~115 @ 100k, up to 134 (~510 km/h) for extreme runs
    const s = Math.max(0, this.score);
    return Math.min(134, 30 + Math.sqrt(s) * 0.245 + s * 0.00008);
  }

  private getSteerSpeed(base: number, nitroOn: boolean) {
    // Lateral responsiveness scales with speed so dodges stay crisp even past 400 km/h
    const s = 11.5 + Math.min(9.0, Math.max(0, base - 30) * 0.095);
    return nitroOn ? s * 1.15 : s;
  }

  private getSpawnZ(base: number) {
    // Give ~1.8–2.2s forward sightline as speed increases
    return -Math.max(170, Math.min(248, base * 2.15));
  }

  /**
   * Computes the arrival time window [tStart, tEnd] at z = 0 for an obstacle
   * given a hypothetical player speed v. Includes car half-length + clearance.
   */
  private arrivalWindow(z: number, obsSpeed: number, halfL: number, vPlayer: number, padMeters = 4.6) {
    const rel = Math.max(12, vPlayer - obsSpeed);
    const dist = Math.max(0, -z);
    const tCenter = dist / rel;
    const halfT = (halfL + 1.65 + padMeters) / rel;
    return [tCenter - halfT, tCenter + halfT] as const;
  }

  /**
   * Checks whether placing a candidate obstacle could EVER:
   *  1. Overlap or overtake an existing obstacle in the same lane before reaching z = 0, OR
   *  2. Combine with existing obstacles in the other two lanes to seal all 3 lanes at z = 0
   *     (checked across normal, mid, and full-nitro player speeds!).
   */
  private canPlaceObstacle(lane: number, z0: number, obsSpeed: number, halfL: number): boolean {
    const base = this.getBaseSpeed();
    const testSpeeds = [base, base * 1.24, base * 1.48];
    const steer = this.getSteerSpeed(base, false);
    const switchBuffer = Math.max(0.24, 3.1 / steer + 0.14); // exact time to shift 1 lane + safety margin

    // 1. Same-lane physical separation at spawn & at arrival (prevents catch-up stacking)
    for (const o of this.obstacles) {
      if (o.lane !== lane) continue;
      if (Math.abs(o.mesh.position.z - z0) < o.halfL + halfL + 14) return false;
      for (const v of testSpeeds) {
        const [a0, a1] = this.arrivalWindow(z0, obsSpeed, halfL, v, 5.5);
        const [b0, b1] = this.arrivalWindow(o.mesh.position.z, o.speed, o.halfL, v, 5.5);
        if (a0 <= b1 && b0 <= a1) return false;
      }
    }

    // 2. Cross-lane 3-lane wall prevention across all reachable speeds
    const otherLanes = [0, 1, 2].filter((l) => l !== lane);
    for (const v of testSpeeds) {
      const [c0, c1] = this.arrivalWindow(z0, obsSpeed, halfL, v, 4.2);
      const winStart = c0 - switchBuffer;
      const winEnd = c1 + switchBuffer;

      let blockedOtherCount = 0;
      for (const ol of otherLanes) {
        const olBlocked = this.obstacles.some((o) => {
          if (o.lane !== ol || o.mesh.position.z > 4) return false;
          const [o0, o1] = this.arrivalWindow(o.mesh.position.z, o.speed, o.halfL, v, 4.2);
          return o0 <= winEnd && o1 >= winStart;
        });
        if (olBlocked) blockedOtherCount++;
      }
      if (blockedOtherCount >= 2) return false;
    }

    return true;
  }

  /** Verifies a lane has a clear corridor around a wave's arrival time across all speeds. */
  private isLaneSafeAt(lane: number, z0: number, refSpeed: number): boolean {
    const base = this.getBaseSpeed();
    const testSpeeds = [base, base * 1.24, base * 1.48];
    for (const v of testSpeeds) {
      const [w0, w1] = this.arrivalWindow(z0, refSpeed, 2.0, v, 6.0);
      const hit = this.obstacles.some((o) => {
        if (o.lane !== lane || o.mesh.position.z > 4) return false;
        const [o0, o1] = this.arrivalWindow(o.mesh.position.z, o.speed, o.halfL, v, 5.0);
        return o0 <= w1 + 0.3 && o1 >= w0 - 0.3;
      });
      if (hit) return false;
    }
    return true;
  }

  private addObstacle(lane: number, z0: number, kind: 'car' | 'barrier', accents: string[]): boolean {
    let obsKind = kind;
    let obsSpeed = obsKind === 'barrier' ? 0 : RIVAL_SPEED;
    let halfL = obsKind === 'barrier' ? 0.55 : 1.95;

    // If a barrier would catch up to slower cars in other lanes, try demoting to a traffic-speed car
    if (!this.canPlaceObstacle(lane, z0, obsSpeed, halfL)) {
      if (obsKind === 'barrier' && this.canPlaceObstacle(lane, z0, RIVAL_SPEED, 1.95)) {
        obsKind = 'car';
        obsSpeed = RIVAL_SPEED;
        halfL = 1.95;
      } else {
        return false;
      }
    }

    const mesh = obsKind === 'barrier'
      ? createLaserBarrier()
      : createRivalCar(accents[Math.floor(Math.random() * accents.length)]);
    mesh.position.set(LANES[lane], 0, z0);
    this.scene.add(mesh);
    this.obstacles.push({
      mesh,
      kind: obsKind,
      lane,
      speed: obsSpeed,
      halfW: obsKind === 'barrier' ? 1.25 : 0.92,
      halfL,
      passed: false,
      nearMissed: false,
    });
    return true;
  }

  private spawnWave() {
    const accents = ['#ff2bd6', '#ffe66d', '#00f0ff', '#ff6b35'];
    const base = this.getBaseSpeed();
    const spawnZ = this.getSpawnZ(base);

    // 1. Pick the next guaranteed safe corridor (prefer ±1 lane shifts for smooth, fair flow)
    const candidates = [0, 1, 2].filter((l) => Math.abs(l - this.safeLane) <= 1);
    // Favor changing lanes (72%) for fun slalom rhythm instead of staying straight forever
    candidates.sort((a, b) => {
      const aMove = a !== this.safeLane ? 0 : 1;
      const bMove = b !== this.safeLane ? 0 : 1;
      if (aMove !== bMove) return Math.random() < 0.72 ? aMove - bMove : bMove - aMove;
      return Math.random() - 0.5;
    });

    const nextSafe = candidates.find((l) => this.isLaneSafeAt(l, spawnZ, RIVAL_SPEED));
    if (nextSafe === undefined) {
      // Road ahead is still busy — wait a short stretch instead of forcing a deadlock
      this.waveCooldownDist = 14;
      this.waveCooldownTime = 0.2;
      return;
    }

    const otherLanes = [0, 1, 2].filter((l) => l !== nextSafe).sort(() => Math.random() - 0.5);
    const difficulty = Math.min(1, Math.max(0, base - 30) / 86); // 0 @ start -> 1 @ 100k+

    // 2. Escalate from chill single threats early to relentless Twin Gates & S-Chicanes at high speed
    // 0: single threat | 1: twin gate (2 cars or 2 barriers) | 2: staggered S-chicane
    let pattern = 0;
    const roll = Math.random();
    const singleChance = 0.62 - difficulty * 0.48; // 62% early -> 14% at 100k+
    const gateChance = singleChance + 0.24 + difficulty * 0.26; // 24% -> 50%
    if (roll < singleChance) pattern = 0;
    else if (roll < gateChance) pattern = 1;
    else pattern = 2;
    if (pattern === this.lastPattern && difficulty > 0.2 && Math.random() < 0.65) {
      pattern = (pattern + 1) % 3;
    }
    this.lastPattern = pattern;

    let extraDist = 0;

    if (pattern === 0) {
      const kind: 'car' | 'barrier' = Math.random() < 0.25 + difficulty * 0.15 ? 'barrier' : 'car';
      this.addObstacle(otherLanes[0], spawnZ, kind, accents);
    } else if (pattern === 1) {
      // Synchronized Twin Gate leaving nextSafe wide open!
      const kind: 'car' | 'barrier' = Math.random() < 0.34 + difficulty * 0.14 ? 'barrier' : 'car';
      const p1 = this.addObstacle(otherLanes[0], spawnZ, kind, accents);
      const p2 = this.addObstacle(otherLanes[1], spawnZ, kind, accents);
      if (p1 && p2) {
        extraDist = 10;
        if (Math.random() < 0.42) this.spawnPickupInLane(nextSafe, spawnZ - 1);
      }
    } else {
      // Staggered S-Chicane: weave past lane A, then shift past lane B for double Near Miss
      const firstLane = otherLanes[0];
      const secondLane = otherLanes[1];
      const chicaneGap = 24 + difficulty * 10;
      this.addObstacle(firstLane, spawnZ, 'car', accents);
      this.addObstacle(secondLane, spawnZ - chicaneGap, 'car', accents);
      extraDist = chicaneGap;
    }

    this.safeLane = nextSafe;

    // 3. Dino-style progressive density: spacious early, tight & rhythmic at high speed (always dodgeable)
    const minDist = Math.max(36, 62 - difficulty * 22) + extraDist + Math.random() * 10;
    const minTime = Math.max(0.36, 0.92 - difficulty * 0.52) + (extraDist > 15 ? 0.18 : 0);
    this.waveCooldownDist = minDist;
    this.waveCooldownTime = minTime;
  }

  private spawnPickupInLane(lane: number, z0 = -166) {
    // Never overlap an obstacle or existing pickup near spawn
    if (this.obstacles.some((o) => o.lane === lane && Math.abs(o.mesh.position.z - z0) < 16)) return;
    if (this.pickups.some((p) => p.lane === lane && Math.abs(p.mesh.position.z - z0) < 18)) return;
    const isShield = !this.shieldOn && Math.random() < 0.13;
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: isShield ? '#05ffa1' : '#00f0ff' });
    const core = new THREE.Mesh(
      isShield ? new THREE.IcosahedronGeometry(0.58, 0) : new THREE.OctahedronGeometry(0.55, 0),
      mat,
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.04, 8, 20),
      new THREE.MeshBasicMaterial({ color: isShield ? '#ffe66d' : '#ff2bd6' }),
    );
    g.add(core, ring);
    g.position.set(LANES[lane], 0.95, z0);
    this.scene.add(g);
    this.pickups.push({ mesh: g, kind: isShield ? 'shield' : 'crystal', lane, taken: false });
  }

  private spawnPickup() {
    // Prefer the guaranteed safe lane (or a clear adjacent lane) so pickups are always reachable
    const z0 = this.getSpawnZ(this.getBaseSpeed()) + 4;
    const preferred = [this.safeLane, 0, 1, 2].filter((v, i, a) => a.indexOf(v) === i);
    for (const lane of preferred) {
      if (this.isLaneSafeAt(lane, z0, 0)) {
        this.spawnPickupInLane(lane, z0);
        return;
      }
    }
  }

  private gameOver() {
    this.state = 'over';
    this.shake = 1.4;
    this.cb.onSfx?.('crash');
    this.spawnParticles(new THREE.Vector3(this.carX, 0.7, 0), '#ff2bd6', 28, 16);
    this.spawnParticles(new THREE.Vector3(this.carX, 0.7, 0), '#ffe66d', 18, 12);

    const finalScore = Math.floor(this.score);
    const isNew = finalScore > this.highScore;
    if (isNew) {
      this.highScore = finalScore;
      localStorage.setItem(HI_KEY, String(this.highScore));
      this.hudBest.textContent = String(this.highScore);
      this.cb.onScoreChange?.(this.highScore);
    }
    this.overScore.textContent = String(finalScore);
    this.overBest.textContent = this.lang === 'en'
      ? (isNew ? `★ NEW HIGH SCORE: ${this.highScore}` : `HIGH SCORE: ${this.highScore}`)
      : (isNew ? `★ NOVO RECORDE: ${this.highScore}` : `RECORDE: ${this.highScore}`);
    this.overlayOver.hidden = false;
    this.cb.onRunEnd?.(finalScore, this.playerNick);
  }

  private onResize = () => {
    if (!this.initialized) return;
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
  };

  private syncNickAria() {
    const el = this.nickInput;
    const errorId = el.dataset.error || '';
    const invalid = el.matches(':user-invalid') || el.classList.contains('user-invalid-fallback');
    el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    if (errorId) {
      const ids = (el.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (invalid) ids.push(errorId);
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    }
  }

  private bindControls() {
    const validateNickValue = () => {
      const cleaned = sanitizeNick(this.nickInput.value);
      if (cleaned.length > 0 && !isValidNick(cleaned)) {
        this.nickInput.setCustomValidity('invalid');
      } else {
        this.nickInput.setCustomValidity('');
      }
    };

    this.nickInput.addEventListener('blur', () => {
      this.nickInput.value = sanitizeNick(this.nickInput.value);
      validateNickValue();
      if (!CSS.supports('selector(:user-invalid)')) {
        this.nickInput.classList.toggle('user-invalid-fallback', !this.nickInput.validity.valid);
      }
      this.syncNickAria();
    });
    this.nickInput.addEventListener('input', () => {
      validateNickValue();
      if (!CSS.supports('selector(:user-invalid)') && this.nickInput.classList.contains('user-invalid-fallback')) {
        this.nickInput.classList.toggle('user-invalid-fallback', !this.nickInput.validity.valid);
      }
      this.syncNickAria();
    });
    this.nickInput.addEventListener('invalid', () => {
      if (!CSS.supports('selector(:user-invalid)')) {
        this.nickInput.classList.add('user-invalid-fallback');
      }
      this.syncNickAria();
    });

    this.nickForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.nickInput.value = sanitizeNick(this.nickInput.value);
      validateNickValue();
      if (!this.nickInput.checkValidity()) {
        this.nickInput.focus();
        this.syncNickAria();
        return;
      }
      const saved = setStoredNick(this.nickInput.value);
      if (!saved) {
        this.nickInput.focus();
        return;
      }
      this.playerNick = saved;
      this.nickInput.blur();
      this.syncNickAria();
      this.startRun();
    });

    addEventListener('keydown', (e) => {
      if (!this.active) return;
      const target = e.target as HTMLElement | null;
      const isTyping = !!(
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      );
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isTyping) target.blur();
        else this.close();
        return;
      }
      if (isTyping) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
      if ((e.key === 'Enter' || e.key === ' ') && this.state === 'title') this.nickForm.requestSubmit();
      else if ((e.key === 'Enter' || e.key === ' ') && this.state === 'over') this.startRun();
      if (e.key.toLowerCase() === 'r' && this.state === 'over') this.startRun();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));

    this.root.querySelector('#g-retry')?.addEventListener('click', () => this.startRun());
    this.root.querySelector('#g-change-nick')?.addEventListener('click', () => this.showTitle(true));
    this.root.querySelector('#g-exit')?.addEventListener('click', () => this.close());
    this.root.querySelector('#g-exit-over')?.addEventListener('click', () => this.close());

    // Mobile / pointer touch controls
    const bindHold = (sel: string, down: () => void, up: () => void) => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); down(); el.classList.add('down'); });
      const off = () => { up(); el.classList.remove('down'); };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindHold('#g-left', () => (this.touchSteer = -1), () => (this.touchSteer = 0));
    bindHold('#g-right', () => (this.touchSteer = 1), () => (this.touchSteer = 0));
    bindHold('#g-boost', () => (this.touchNitro = true), () => (this.touchNitro = false));
  }

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    const playing = this.state === 'playing';

    // Input
    const left = this.keys.has('arrowleft') || this.keys.has('a') || this.touchSteer < 0;
    const right = this.keys.has('arrowright') || this.keys.has('d') || this.touchSteer > 0;
    const steerInput = playing ? (right ? 1 : 0) - (left ? 1 : 0) : Math.sin(t * 0.6) * 0.25;
    const wantNitro = playing && (this.keys.has(' ') || this.keys.has('arrowup') || this.keys.has('w') || this.touchNitro);

    // Hysteresis + overheat lockout so holding Nitro at 0% never flickers ON/OFF
    if (!playing) {
      this.nitroActive = false;
      this.nitroLocked = false;
    } else if (this.nitroActive) {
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

    if (nitroOn && !this.nitroWasOn) this.cb.onSfx?.('nitro');
    this.nitroWasOn = nitroOn;

    // Speed & Steering physics
    if (playing) {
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

      // Smooth responsive lateral velocity (scales with speed like an arcade pro racer)
      const targetVx = steerInput * this.getSteerSpeed(baseSpeed, nitroOn);
      this.carVx += (targetVx - this.carVx) * Math.min(1, dt * 14);
      this.carX = THREE.MathUtils.clamp(this.carX + this.carVx * dt, -ROAD_HALF + 1.05, ROAD_HALF - 1.05);

      // Score & combo
      this.score += dt * this.speed * 0.55 * this.combo * (nitroOn ? 1.8 : 1);
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.combo = 1;
      }
      if (this.invuln > 0) this.invuln -= dt;

      // Dino-style speed milestones (25k / 50k / 75k) + 100k+ alternating day/night color shift
      if (this.score >= HYPER_SHIFT_SCORE) {
        const phase = Math.floor((this.score - HYPER_SHIFT_SCORE) / HYPER_SHIFT_STEP);
        if (phase !== this.hyperPhase) {
          this.hyperPhase = phase;
          const cycle = HYPER_CYCLES[phase % HYPER_CYCLES.length];
          this.targetPalette = cycle.palette ?? this.basePalette();
          this.cb.onSfx?.('shield');
          this.popup(this.lang === 'en' ? cycle.en : cycle.pt);
        }
      } else {
        const step = Math.floor(this.score / 25_000);
        if (step > this.speedMilestone) {
          this.speedMilestone = step;
          this.cb.onSfx?.('collect');
          this.popup(this.lang === 'en' ? `⚡ SPEED UP! ${step * 25}K` : `⚡ ACELERANDO! ${step * 25}K`);
        }
      }

      // Drift sparks on sharp steer
      this.driftSparkTimer -= dt;
      if (Math.abs(steerInput) > 0.5 && this.driftSparkTimer <= 0) {
        this.driftSparkTimer = 0.06;
        this.spawnParticles(new THREE.Vector3(this.carX - steerInput * 0.7, 0.12, 1.35), nitroOn ? '#00f0ff' : '#ffe66d', 2, 3.2);
      }

      // Distance + time gated wave spawner (guaranteed solvable, never cramped under Nitro)
      this.waveCooldownDist -= dt * this.speed;
      this.waveCooldownTime -= dt;
      if (this.waveCooldownDist <= 0 && this.waveCooldownTime <= 0) {
        this.spawnWave();
      }
      this.pickupTimer -= dt;
      if (this.pickupTimer <= 0) {
        this.spawnPickup();
        this.pickupTimer = 1.05 + Math.random() * 0.9;
      }
    } else if (this.state === 'over') {
      this.speed += (0 - this.speed) * Math.min(1, dt * 3.5);
    } else {
      // Attract mode on title screen
      this.speed = 32;
      this.carX = Math.sin(t * 0.65) * 2.2;
    }

    this.travel += dt * this.speed;
    this.terrainU.uTravel.value = this.travel;
    this.sunU.uTime.value = t;
    this.lerpPalette(dt);

    // Recycle palms & light gates
    for (const p of this.palms) {
      let z = (p.baseZ + this.travel + 15) % 150;
      if (z < 0) z += 150;
      p.obj.position.z = z - 150 + 15;
    }
    for (const a of this.arches) {
      let z = (a.baseZ + this.travel + 15) % 168;
      if (z < 0) z += 168;
      a.obj.position.z = z - 168 + 15;
    }

    // Update obstacles + collision + near-miss bonus
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.mesh.position.z += dt * (this.speed - o.speed);
      const dz = Math.abs(o.mesh.position.z);
      const dx = Math.abs(o.mesh.position.x - this.carX);

      if (playing && this.invuln <= 0 && dz < o.halfL + 1.55 && dx < o.halfW + 0.68) {
        if (this.shieldOn) {
          this.shieldOn = false;
          this.invuln = 1.2;
          this.shake = 0.85;
          this.cb.onSfx?.('shield');
          this.spawnParticles(o.mesh.position.clone().setY(0.8), '#05ffa1', 22, 14);
          this.scene.remove(o.mesh);
          this.obstacles.splice(i, 1);
          this.popup(this.lang === 'en' ? '🛡 SHIELD ACTIVATED!' : '🛡 ESCUDO ATIVADO!');
          continue;
        } else {
          this.gameOver();
        }
      } else if (playing && !o.nearMissed && o.mesh.position.z > 1.2 && dz < 4.5 && dx < o.halfW + 1.65) {
        o.nearMissed = true;
        this.combo = Math.min(8, this.combo + 1);
        this.comboTimer = 4.5;
        const pts = 150 * this.combo;
        this.score += pts;
        this.nitro = Math.min(100, this.nitro + 18);
        this.cb.onSfx?.('nearmiss');
        this.popup(`⚡ NEAR MISS +${pts}`);
      }

      if (o.mesh.position.z > 16) {
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    // Update pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.mesh.position.z += dt * this.speed;
      p.mesh.rotation.y = t * 2.6;
      p.mesh.position.y = 0.95 + Math.sin(t * 4 + i) * 0.16;

      if (playing && !p.taken && Math.abs(p.mesh.position.z) < 2.2 && Math.abs(p.mesh.position.x - this.carX) < 1.55) {
        p.taken = true;
        if (p.kind === 'shield') {
          this.shieldOn = true;
          this.cb.onSfx?.('shield');
          this.spawnParticles(p.mesh.position, '#05ffa1', 16, 10);
          this.popup(this.lang === 'en' ? '🛡 NEON SHIELD!' : '🛡 ESCUDO NEON!');
        } else {
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = 4.5;
          const pts = 100 * this.combo;
          this.score += pts;
          this.nitro = Math.min(100, this.nitro + 22);
          this.cb.onSfx?.('collect');
          this.spawnParticles(p.mesh.position, '#00f0ff', 14, 9);
          this.popup(`💎 +${pts}  ×${this.combo}`);
        }
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.mesh.position.z > 14) {
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      pt.vel.y -= dt * 14;
      pt.mesh.rotation.x += dt * 7;
      pt.mesh.rotation.y += dt * 5;
      const frac = Math.max(0, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(frac);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    // Car transform & blink on invulnerability
    this.car.group.position.x = this.carX;
    this.car.group.visible = this.invuln <= 0 || Math.floor(t * 18) % 2 === 0;
    this.car.update(dt, steerInput, this.speed, nitroOn, this.shieldOn, t);

    // Higher chase camera for clear visibility of all 3 lanes ahead
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const targetFov = nitroOn ? 75 : 59 + Math.min(10, Math.max(0, this.speed - 30) * 0.1);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
    const sx = (Math.random() - 0.5) * this.shake * 0.65;
    const sy = (Math.random() - 0.5) * this.shake * 0.45;
    this.camera.position.x += (this.carX * 0.55 - this.camera.position.x) * Math.min(1, dt * 7) + sx;
    this.camera.position.y = (this.state === 'title' ? 3.2 : 4.35) + sy;
    const targetCamZ = this.state === 'title' ? 7.0 + Math.sin(t * 0.5) * 0.4 : 8.5 + (nitroOn ? 0.55 : 0);
    this.camZ += (targetCamZ - this.camZ) * Math.min(1, dt * 7.5);
    this.camera.position.z = this.camZ;
    this.camera.lookAt(this.carX * 0.32, 0.85, -24);
    this.camera.rotation.z = -steerInput * 0.025;
    const isLight = Boolean(this.targetPalette.light);
    const targetBloom = isLight ? (nitroOn ? 0.3 : 0.2) : (nitroOn ? 0.52 : 0.36);
    const targetThresh = isLight ? 0.88 : 0.62;
    this.bloom.strength += (targetBloom - this.bloom.strength) * Math.min(1, dt * 5);
    this.bloom.threshold += (targetThresh - this.bloom.threshold) * Math.min(1, dt * 4);

    // HUD updates
    if (playing) {
      this.hudScore.textContent = String(Math.floor(this.score)).padStart(6, '0');
      this.hudSpeed.textContent = `${Math.round(this.speed * 3.8)} KM/H`;
      this.hudCombo.textContent = `×${this.combo}`;
      this.hudCombo.classList.toggle('hot', this.combo >= 3);
      this.hudNitro.style.setProperty('--n', `${this.nitro.toFixed(1)}%`);
      this.hudNitro.classList.toggle('burning', nitroOn);
      this.hudNitro.classList.toggle('recharging', this.nitroLocked);
      this.hudShield.hidden = !this.shieldOn;
    }

    this.composer.render();
  };
}
