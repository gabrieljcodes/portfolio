import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createLaserBarrier, createPlayerCar, createRivalCar, type PlayerCarRig } from './car';
import { CABINETS, type PlayableGameId } from './arcade-catalog';
import {
  NeonBreakerWorld,
  SynthInvadersWorld,
  type ArcadeGameWorld,
} from './arcade-games';
import { SynthHeroWorld } from './guitar-world';
import { GUITAR_SONGS, type SongId } from '../shared/guitar-sim';
import {
  getStoredNick,
  isValidNick,
  sanitizeNick,
  setStoredNick,
  startVerifiedRun,
  type RunReplayPayload,
} from './leaderboard';
import {
  FIXED_DT,
  INPUT_LEFT,
  INPUT_NITRO,
  INPUT_RIGHT,
  NeonDriftSim,
  type InputSpan,
  type SimEvent,
} from '../shared/sim';

export type GameSfx = 'collect' | 'nearmiss' | 'nitro' | 'crash' | 'shield' | 'start';
export type GameCallbacks = {
  onSfx?: (kind: GameSfx) => void;
  onScoreChange?: (game: PlayableGameId, highScore: number) => void;
  onRunEnd?: (payload: RunReplayPayload) => void;
  onClose?: () => void;
};

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

const RIVAL_ACCENTS = ['#ff2bd6', '#ffe66d', '#00f0ff', '#ff6b35'];

function loadHi(game: PlayableGameId): number {
  const key = CABINETS.find((c) => c.id === game)?.hiKey || 'neondrift_hi';
  return Number(localStorage.getItem(key) || 0);
}

function saveHi(game: PlayableGameId, score: number) {
  const key = CABINETS.find((c) => c.id === game)?.hiKey || 'neondrift_hi';
  localStorage.setItem(key, String(score));
}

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

function createPickupMesh(kind: 'crystal' | 'shield'): THREE.Group {
  const isShield = kind === 'shield';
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
  return g;
}

export class NeonDriftGame {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private renderPass!: RenderPass;
  private bloom!: UnrealBloomPass;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();

  private activeGame: PlayableGameId = 'neondrift';
  private extraWorlds: Partial<Record<'invaders' | 'breaker' | 'guitar', ArcadeGameWorld>> = {};
  private selectedSong: SongId = 0;
  private guitarMuted = false;

  private car!: PlayerCarRig;
  private terrainU!: Record<string, THREE.IUniform>;
  private sunU!: Record<string, THREE.IUniform>;
  private skyU!: Record<string, THREE.IUniform>;
  private palms: { obj: THREE.Group; baseZ: number }[] = [];
  private arches: { obj: THREE.Group; baseZ: number }[] = [];

  private obstacleMeshes = new Map<number, THREE.Group>();
  private pickupMeshes = new Map<number, THREE.Group>();
  private particles: Particle[] = [];
  private particleGeo = new THREE.OctahedronGeometry(0.16, 0);

  private keys = new Set<string>();
  private touchSteer = 0;
  private touchNitro = false;
  private touchFrets = [false, false, false, false];

  private initialized = false;
  private active = false;
  private starting = false;
  private state: 'title' | 'playing' | 'over' = 'title';
  private vapor = false;
  private lang: 'pt' | 'en' = 'pt';

  // Deterministic simulation & verified replay state
  private sim: NeonDriftSim = new NeonDriftSim(1);
  private accumulator = 0;
  private runId: string | null = null;
  private inputLog: InputSpan[] = [];
  private lastInputMask = 0;
  private untrustedInputs = 0;

  // Visual-only state (decoupled from simulation RNG)
  private visualTravel = 0;
  private visualSpeed = 30;
  private visualCarX = 0;
  private highScores: Record<PlayableGameId, number> = {
    neondrift: loadHi('neondrift'),
    invaders: loadHi('invaders'),
    breaker: loadHi('breaker'),
    guitar: loadHi('guitar'),
  };
  private camZ = 8.5;
  private shake = 0;
  private hyperPhase = -1;
  private targetPalette: GamePalette = PALETTE_OUTRUN;
  private tmpColor = new THREE.Color();
  private driftSparkTimer = 0;

  // HUD elements
  private hudScore!: HTMLElement;
  private hudBest!: HTMLElement;
  private hudSpeed!: HTMLElement;
  private hudCombo!: HTMLElement;
  private hudNitro!: HTMLElement;
  private hudMeterLabel!: HTMLElement;
  private hudShield!: HTMLElement;
  private hudPopup!: HTMLElement;
  private overlayTitle!: HTMLElement;
  private overlayOver!: HTMLElement;
  private titleSub!: HTMLElement;
  private titleLogoMain!: HTMLElement;
  private titleLogoYear!: HTMLElement;
  private titleHint!: HTMLElement;
  private songPicker!: HTMLElement;
  private touchBoostBtn!: HTMLElement;
  private overScore!: HTMLElement;
  private overBest!: HTMLElement;
  private nickForm!: HTMLFormElement;
  private nickInput!: HTMLInputElement;
  private startBtn!: HTMLButtonElement;
  private retryBtn!: HTMLButtonElement;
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
    this.hudMeterLabel = root.querySelector('#g-meter-label')!;
    this.hudShield = root.querySelector('#g-shield')!;
    this.hudPopup = root.querySelector('#g-popup')!;
    this.overlayTitle = root.querySelector('#g-title')!;
    this.overlayOver = root.querySelector('#g-over')!;
    this.titleSub = root.querySelector('#g-sub')!;
    this.titleLogoMain = root.querySelector('#g-logo-main')!;
    this.titleLogoYear = root.querySelector('#g-logo-year')!;
    this.titleHint = root.querySelector('#g-hint')!;
    this.songPicker = root.querySelector('#g-song-picker')!;
    this.touchBoostBtn = root.querySelector('#g-boost')!;
    this.overScore = root.querySelector('#g-over-score')!;
    this.overBest = root.querySelector('#g-over-best')!;
    this.nickForm = root.querySelector<HTMLFormElement>('#g-nick-form')!;
    this.nickInput = root.querySelector<HTMLInputElement>('#g-nick')!;
    this.startBtn = root.querySelector<HTMLButtonElement>('#g-start')!;
    this.retryBtn = root.querySelector<HTMLButtonElement>('#g-retry')!;

    if (this.playerNick) this.nickInput.value = this.playerNick;
    this.hudBest.textContent = String(this.highScores.neondrift);
    this.renderSongPicker();
    this.bindControls();
  }

  getHighScore(game: PlayableGameId = this.activeGame) { return this.highScores[game]; }
  getActiveGame() { return this.activeGame; }
  getPlayerNick() { return this.playerNick; }
  isGuitarMuted() { return this.guitarMuted; }
  setGuitarMuted(muted: boolean) {
    this.guitarMuted = muted;
    const gw = this.extraWorlds.guitar as SynthHeroWorld | undefined;
    gw?.setMuted(muted);
  }
  setLang(lang: 'pt' | 'en') {
    this.lang = lang;
    this.extraWorlds.invaders?.setLang(lang);
    this.extraWorlds.breaker?.setLang(lang);
    this.extraWorlds.guitar?.setLang(lang);
    this.renderSongPicker();
    this.syncStageChrome();
  }

  private renderSongPicker() {
    const en = this.lang === 'en';
    this.songPicker.innerHTML = GUITAR_SONGS.map((s) => {
      const sel = s.id === this.selectedSong;
      return `<button type="button" class="g-song-btn" role="radio" aria-checked="${sel}" data-song="${s.id}" style="--s-col:${s.accent}">
        <strong>${s.title}</strong>
        <small class="mono">${s.year} · ${s.bpm} BPM · ${en ? s.diffEn : s.diffPt}</small>
      </button>`;
    }).join('');
    this.songPicker.querySelectorAll<HTMLButtonElement>('.g-song-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.song);
        this.selectedSong = id === 1 ? 1 : id === 2 ? 2 : 0;
        const gw = this.extraWorlds.guitar as SynthHeroWorld | undefined;
        gw?.setSong(this.selectedSong);
        this.renderSongPicker();
      });
    });
  }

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
    this.extraWorlds.invaders?.setVapor(on);
    this.extraWorlds.breaker?.setVapor(on);
    this.extraWorlds.guitar?.setVapor(on);
    if (this.hyperPhase < 0 || HYPER_CYCLES[this.hyperPhase % HYPER_CYCLES.length].palette === null) {
      this.applyPaletteInstant(this.basePalette());
    }
  }

  private getExtraWorld(id: 'invaders' | 'breaker' | 'guitar'): ArcadeGameWorld {
    let w = this.extraWorlds[id];
    if (!w) {
      const aspect = innerWidth / Math.max(1, innerHeight);
      const cbs = {
        onSfx: (k: GameSfx) => this.cb.onSfx?.(k),
        onPopup: (txt: string) => this.popup(txt),
        onCrash: () => this.finishRun(true),
      };
      if (id === 'invaders') w = new SynthInvadersWorld(aspect, cbs);
      else if (id === 'breaker') w = new NeonBreakerWorld(aspect, cbs);
      else {
        const gw = new SynthHeroWorld(aspect, cbs);
        gw.setSong(this.selectedSong);
        gw.setMuted(this.guitarMuted);
        w = gw;
      }
      w.setVapor(this.vapor);
      w.setLang(this.lang);
      this.extraWorlds[id] = w;
    }
    return w;
  }

  private syncStageChrome() {
    const en = this.lang === 'en';
    const isGuitar = this.activeGame === 'guitar';
    this.root.classList.toggle('is-guitar', isGuitar);
    this.songPicker.hidden = !isGuitar;

    if (isGuitar) {
      this.titleSub.textContent = '◄ THREE.JS PUBLIC DOMAIN SYNTH ROCK ►';
      this.titleLogoMain.textContent = 'SYNTH HERO';
      this.titleLogoMain.dataset.text = 'SYNTH HERO';
      this.titleLogoYear.textContent = "'84";
      this.titleHint.textContent = en
        ? 'A · S · D · F  (or 1 2 3 4 / Arrows) — hit notes on the strike line!'
        : 'A · S · D · F  (ou 1 2 3 4 / Setas) — acerte as notas na linha!';
      this.hudMeterLabel.textContent = 'ROCK';
    } else if (this.activeGame === 'invaders') {
      this.titleSub.textContent = '◄ THREE.JS SYNTH WAVE BLASTER ►';
      this.titleLogoMain.textContent = 'SYNTH INVADERS';
      this.titleLogoMain.dataset.text = 'SYNTH INVADERS';
      this.titleLogoYear.textContent = "'84";
      this.titleHint.textContent = en
        ? '← → / A D fly · SPACE fire plasma · hit UFOs for bonus'
        : '← → / A D voar · ESPAÇO atirar · derrube OVNIs para bônus';
      this.hudMeterLabel.textContent = en ? 'WAVE' : 'ONDA';
      this.touchBoostBtn.textContent = en ? '⚡ FIRE' : '⚡ TIRO';
    } else if (this.activeGame === 'breaker') {
      this.titleSub.textContent = '◄ THREE.JS CYBER ARKANOID ►';
      this.titleLogoMain.textContent = 'NEON BREAKER';
      this.titleLogoMain.dataset.text = 'NEON BREAKER';
      this.titleLogoYear.textContent = "'84";
      this.titleHint.textContent = en
        ? '← → / A D paddle · SPACE launch & dash · catch power-ups'
        : '← → / A D raquete · ESPAÇO lançar & dash · pegue bônus';
      this.hudMeterLabel.textContent = en ? 'STAGE' : 'FASE';
      this.touchBoostBtn.textContent = en ? '⚡ LAUNCH' : '⚡ LANÇAR';
    } else {
      this.titleSub.textContent = '◄ THREE.JS VAPORWAVE RACER ►';
      this.titleLogoMain.textContent = 'NEON DRIFT';
      this.titleLogoMain.dataset.text = 'NEON DRIFT';
      this.titleLogoYear.textContent = "'84";
      this.titleHint.textContent = en
        ? '← → / A D steer · SPACE nitro · pass close for NEAR MISS'
        : '← → / A D dirigir · ESPAÇO nitro · passe rente para NEAR MISS';
      this.hudMeterLabel.textContent = 'NITRO';
      this.hudShield.textContent = en ? '🛡 SHIELD' : '🛡 ESCUDO';
      this.touchBoostBtn.textContent = '⚡ NITRO';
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

          vec2 g = vGrid / 2.2;
          vec2 w = fwidth(g);
          vec2 gl = abs(fract(g - 0.5) - 0.5) / max(w, 1e-4);
          float gridLine = 1.0 - min(min(gl.x, gl.y), 1.0);
          vec3 gridTint = mix(uLine1, uLine2, clamp(vH / 10.0, 0.0, 1.0));
          vec3 mCol = mix(uGround, gridTint, gridLine * 0.65);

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

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.36, 0.42, 0.62);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.applyPaletteInstant(this.basePalette());
    addEventListener('resize', this.onResize);
  }

  open(gameId: PlayableGameId = 'neondrift') {
    if (!this.initialized) this.initScene();
    this.activeGame = gameId;
    if (gameId === 'neondrift') {
      this.renderPass.scene = this.scene;
      this.renderPass.camera = this.camera;
    } else {
      const world = this.getExtraWorld(gameId);
      this.renderPass.scene = world.scene;
      this.renderPass.camera = world.camera;
    }
    this.syncStageChrome();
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
    this.touchFrets = [false, false, false, false];
    this.root.classList.remove('open');
    this.root.setAttribute('aria-hidden', 'true');
    if (this.initialized) this.renderer.setAnimationLoop(null);
    this.cb.onClose?.();
  }

  private showTitle(focusNick = false) {
    this.state = 'title';
    if (this.activeGame === 'neondrift') {
      this.clearEntities();
      this.visualCarX = 0;
      this.visualSpeed = 28;
      this.hyperPhase = -1;
      this.applyPaletteInstant(this.basePalette());
      this.car.group.position.set(0, 0, 0);
    } else {
      this.getExtraWorld(this.activeGame).clearForTitle();
    }
    this.overlayTitle.hidden = false;
    this.overlayOver.hidden = true;
    this.hudBest.textContent = String(this.highScores[this.activeGame]);
    this.hudScore.textContent = '000000';
    this.hudCombo.textContent = '×1';
    this.hudShield.hidden = true;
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

  async startRun() {
    if (this.starting) return;
    this.starting = true;
    this.startBtn.disabled = true;
    this.retryBtn.disabled = true;

    const targetGame = this.activeGame;
    let session = null;
    try {
      session = await startVerifiedRun(
        this.playerNick,
        targetGame,
        targetGame === 'guitar' ? this.selectedSong : undefined,
      );
    } finally {
      this.starting = false;
      this.startBtn.disabled = false;
      this.retryBtn.disabled = false;
    }

    if (!this.active || this.activeGame !== targetGame) return;

    const rawFallback = (crypto.getRandomValues(new Uint32Array(1))[0] || 1) >>> 0;
    const fallbackSeed = targetGame === 'guitar' ? ((rawFallback & ~3) | this.selectedSong) >>> 0 : rawFallback;
    const seed = session ? session.seed : fallbackSeed;
    this.runId = session ? session.runId : null;
    this.accumulator = 0;
    this.inputLog = [];
    this.lastInputMask = 0;
    this.untrustedInputs = 0;

    if (targetGame === 'neondrift') {
      this.clearEntities();
      this.sim = new NeonDriftSim(seed);
      this.visualCarX = 0;
      this.visualSpeed = this.sim.speed;
      this.visualTravel = 0;
      this.camZ = 8.5;
      this.shake = 0;
      this.hyperPhase = -1;
      this.applyPaletteInstant(this.basePalette());
    } else {
      this.getExtraWorld(targetGame).reset(seed);
    }

    this.state = 'playing';
    this.overlayTitle.hidden = true;
    this.overlayOver.hidden = true;
    this.clock.getDelta();
    this.cb.onSfx?.('start');
    this.popup('GO!! 🔥');
  }

  private clearEntities() {
    for (const m of this.obstacleMeshes.values()) this.scene.remove(m);
    for (const m of this.pickupMeshes.values()) this.scene.remove(m);
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
      (pt.mesh.material as THREE.Material).dispose();
    }
    this.obstacleMeshes.clear();
    this.pickupMeshes.clear();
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

  private handleSimEvents(events: SimEvent[]) {
    for (const ev of events) {
      switch (ev.type) {
        case 'nitro_start':
          this.cb.onSfx?.('nitro');
          break;
        case 'obstacle_spawn': {
          const o = ev.obstacle;
          const mesh = o.kind === 'barrier'
            ? createLaserBarrier()
            : createRivalCar(RIVAL_ACCENTS[o.accentIdx % RIVAL_ACCENTS.length]);
          mesh.position.set(o.x, 0, o.z);
          this.scene.add(mesh);
          this.obstacleMeshes.set(o.id, mesh);
          break;
        }
        case 'obstacle_remove': {
          const mesh = this.obstacleMeshes.get(ev.id);
          if (mesh) {
            this.scene.remove(mesh);
            this.obstacleMeshes.delete(ev.id);
          }
          if (ev.smashed && ev.x !== undefined && ev.z !== undefined) {
            this.spawnParticles(new THREE.Vector3(ev.x, 0.8, ev.z), '#05ffa1', 22, 14);
          }
          break;
        }
        case 'pickup_spawn': {
          const p = ev.pickup;
          const mesh = createPickupMesh(p.kind);
          mesh.position.set(p.x, 0.95, p.z);
          this.scene.add(mesh);
          this.pickupMeshes.set(p.id, mesh);
          break;
        }
        case 'pickup_remove': {
          const mesh = this.pickupMeshes.get(ev.id);
          if (mesh) {
            this.scene.remove(mesh);
            this.pickupMeshes.delete(ev.id);
          }
          if (ev.collected && ev.x !== undefined && ev.z !== undefined) {
            if (ev.kind === 'shield') {
              this.cb.onSfx?.('shield');
              this.spawnParticles(new THREE.Vector3(ev.x, 0.95, ev.z), '#05ffa1', 16, 10);
              this.popup(this.lang === 'en' ? '🛡 NEON SHIELD!' : '🛡 ESCUDO NEON!');
            } else {
              this.cb.onSfx?.('collect');
              this.spawnParticles(new THREE.Vector3(ev.x, 0.95, ev.z), '#00f0ff', 14, 9);
              this.popup(`💎 +${ev.pts ?? 100}  ×${ev.combo ?? 1}`);
            }
          }
          break;
        }
        case 'shield_break':
          this.shake = 0.85;
          this.cb.onSfx?.('shield');
          this.popup(this.lang === 'en' ? '🛡 SHIELD ACTIVATED!' : '🛡 ESCUDO ATIVADO!');
          break;
        case 'nearmiss':
          this.cb.onSfx?.('nearmiss');
          this.popup(`⚡ NEAR MISS +${ev.pts}`);
          break;
        case 'milestone':
          this.cb.onSfx?.('collect');
          this.popup(this.lang === 'en' ? `⚡ SPEED UP! ${ev.step * 25}K` : `⚡ ACELERANDO! ${ev.step * 25}K`);
          break;
        case 'hyper_phase': {
          this.hyperPhase = ev.phase;
          const cycle = HYPER_CYCLES[ev.phase % HYPER_CYCLES.length];
          this.targetPalette = cycle.palette ?? this.basePalette();
          this.cb.onSfx?.('shield');
          this.popup(this.lang === 'en' ? cycle.en : cycle.pt);
          break;
        }
        case 'crash':
          this.finishRun(true);
          break;
      }
    }
  }

  private finishRun(crashed: boolean) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    const isDrift = this.activeGame === 'neondrift';
    const extra = isDrift ? null : this.getExtraWorld(this.activeGame as 'invaders' | 'breaker' | 'guitar');

    if (crashed) {
      this.cb.onSfx?.('crash');
      if (isDrift) {
        this.shake = 1.4;
        this.spawnParticles(new THREE.Vector3(this.sim.carX, 0.7, 0), '#ff2bd6', 28, 16);
        this.spawnParticles(new THREE.Vector3(this.sim.carX, 0.7, 0), '#ffe66d', 18, 12);
      }
    }

    const finalScore = Math.floor(extra ? extra.getScore() : this.sim.score);
    const ticks = extra ? extra.getTickCount() : this.sim.tickCount;
    const curHi = this.highScores[this.activeGame];
    const isNew = finalScore > curHi;
    if (isNew) {
      this.highScores[this.activeGame] = finalScore;
      saveHi(this.activeGame, finalScore);
      this.hudBest.textContent = String(finalScore);
      this.cb.onScoreChange?.(this.activeGame, finalScore);
    }
    const bestNow = this.highScores[this.activeGame];
    this.overScore.textContent = String(finalScore);
    this.overBest.textContent = this.lang === 'en'
      ? (isNew ? `★ NEW HIGH SCORE: ${bestNow}` : `HIGH SCORE: ${bestNow}`)
      : (isNew ? `★ NOVO RECORDE: ${bestNow}` : `RECORDE: ${bestNow}`);
    this.overlayOver.hidden = false;

    const payload: RunReplayPayload = {
      game: this.activeGame,
      runId: this.runId,
      nick: this.playerNick,
      clientScore: finalScore,
      ticks,
      inputs: this.inputLog,
      untrustedInputs: this.untrustedInputs,
    };
    this.runId = null;
    this.cb.onRunEnd?.(payload);
  }

  private readInputMask(): number {
    if (this.activeGame === 'guitar') {
      let mask = 0;
      if (this.keys.has('a') || this.keys.has('1') || this.keys.has('arrowleft') || this.touchFrets[0]) mask |= 1;
      if (this.keys.has('s') || this.keys.has('2') || this.keys.has('arrowdown') || this.touchFrets[1]) mask |= 2;
      if (this.keys.has('d') || this.keys.has('3') || this.keys.has('arrowup') || this.touchFrets[2]) mask |= 4;
      if (this.keys.has('f') || this.keys.has('4') || this.keys.has('arrowright') || this.touchFrets[3]) mask |= 8;
      return mask;
    }
    let mask = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a') || this.touchSteer < 0) mask |= INPUT_LEFT;
    if (this.keys.has('arrowright') || this.keys.has('d') || this.touchSteer > 0) mask |= INPUT_RIGHT;
    if (this.keys.has(' ') || this.keys.has('arrowup') || this.keys.has('w') || this.touchNitro) mask |= INPUT_NITRO;
    return mask;
  }

  private onResize = () => {
    if (!this.initialized) return;
    const aspect = innerWidth / Math.max(1, innerHeight);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.extraWorlds.invaders?.onResize(aspect);
    this.extraWorlds.breaker?.onResize(aspect);
    this.extraWorlds.guitar?.onResize(aspect);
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
      void this.startRun();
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
      if (!e.isTrusted) {
        if (this.state === 'playing') this.untrustedInputs += 1;
        return;
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
      if ((e.key === 'Enter' || e.key === ' ') && this.state === 'title') this.nickForm.requestSubmit();
      else if ((e.key === 'Enter' || e.key === ' ') && this.state === 'over') void this.startRun();
      if (e.key.toLowerCase() === 'r' && this.state === 'over') void this.startRun();
    });
    addEventListener('keyup', (e) => {
      if (!e.isTrusted) return;
      this.keys.delete(e.key.toLowerCase());
    });

    // End run cleanly if user switches tabs (prevents pause-scumming & false slow-mo rejections)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active && this.state === 'playing') {
        this.keys.clear();
        this.touchSteer = 0;
        this.touchNitro = false;
        this.finishRun(false);
      }
    });

    this.retryBtn.addEventListener('click', () => void this.startRun());
    this.root.querySelector('#g-change-nick')?.addEventListener('click', () => this.showTitle(true));
    this.root.querySelector('#g-exit')?.addEventListener('click', () => this.close());
    this.root.querySelector('#g-exit-over')?.addEventListener('click', () => this.close());

    // Mobile / pointer touch controls
    const bindHold = (sel: string, down: () => void, up: () => void) => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        if (!e.isTrusted) {
          if (this.state === 'playing') this.untrustedInputs += 1;
          return;
        }
        e.preventDefault();
        down();
        el.classList.add('down');
      });
      const off = () => { up(); el.classList.remove('down'); };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindHold('#g-left', () => (this.touchSteer = -1), () => (this.touchSteer = 0));
    bindHold('#g-right', () => (this.touchSteer = 1), () => (this.touchSteer = 0));
    bindHold('#g-boost', () => (this.touchNitro = true), () => (this.touchNitro = false));
    for (let i = 0; i < 4; i++) {
      bindHold(`#gf-${i}`, () => (this.touchFrets[i] = true), () => (this.touchFrets[i] = false));
    }
  }

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // Delegate non-drift arcade games (Synth Invaders & Neon Breaker) to their 3D worlds
    if (this.activeGame !== 'neondrift') {
      const world = this.getExtraWorld(this.activeGame);
      if (this.state === 'playing') {
        this.accumulator += dt;
        while (this.accumulator >= FIXED_DT && this.state === 'playing') {
          const mask = this.readInputMask();
          if (mask !== this.lastInputMask) {
            this.inputLog.push([world.getTickCount(), mask]);
            this.lastInputMask = mask;
          }
          world.step(mask);
          this.accumulator -= FIXED_DT;
        }
      }

      const mask = this.state === 'playing' ? this.readInputMask() : 0;
      const rs = world.render(dt, t, mask, this.state);
      this.bloom.strength += (rs.bloomStrength - this.bloom.strength) * Math.min(1, dt * 6);
      this.bloom.threshold += (rs.bloomThreshold - this.bloom.threshold) * Math.min(1, dt * 6);

      if (this.state === 'playing') {
        this.hudScore.textContent = String(Math.floor(rs.score)).padStart(6, '0');
        this.hudSpeed.textContent = rs.hudBadge;
        this.hudCombo.textContent = `×${rs.combo}`;
        this.hudCombo.classList.toggle('hot', rs.combo >= 3);
        this.hudNitro.style.setProperty('--n', `${rs.meterPct.toFixed(1)}%`);
        this.hudNitro.classList.toggle('burning', rs.meterHot);
        this.hudNitro.classList.toggle('recharging', rs.meterWarn);
        this.hudShield.hidden = !rs.shieldText;
        if (rs.shieldText) this.hudShield.textContent = rs.shieldText;
      }

      this.composer.render();
      return;
    }

    let steerVisual = Math.sin(t * 0.6) * 0.25;
    let nitroOn = false;

    if (this.state === 'playing') {
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT && this.state === 'playing') {
        const mask = this.readInputMask();
        if (mask !== this.lastInputMask) {
          this.inputLog.push([this.sim.tickCount, mask]);
          this.lastInputMask = mask;
        }
        const events = this.sim.step(mask);
        this.handleSimEvents(events);
        this.accumulator -= FIXED_DT;
      }

      const mask = this.readInputMask();
      steerVisual = ((mask & INPUT_RIGHT) ? 1 : 0) - ((mask & INPUT_LEFT) ? 1 : 0);
      nitroOn = this.sim.nitroActive;
      this.visualCarX = this.sim.carX;
      this.visualSpeed = this.sim.speed;
      this.visualTravel = this.sim.travel;

      // Visual drift sparks (never touches sim RNG)
      this.driftSparkTimer -= dt;
      if (Math.abs(steerVisual) > 0.5 && this.driftSparkTimer <= 0) {
        this.driftSparkTimer = 0.06;
        this.spawnParticles(
          new THREE.Vector3(this.visualCarX - steerVisual * 0.7, 0.12, 1.35),
          nitroOn ? '#00f0ff' : '#ffe66d',
          2,
          3.2,
        );
      }
    } else if (this.state === 'over') {
      this.visualSpeed += (0 - this.visualSpeed) * Math.min(1, dt * 3.5);
      this.visualTravel += dt * this.visualSpeed;
      steerVisual = 0;
    } else {
      // Attract mode on title screen
      this.visualSpeed = 32;
      this.visualCarX = Math.sin(t * 0.65) * 2.2;
      this.visualTravel += dt * this.visualSpeed;
    }

    this.terrainU.uTravel.value = this.visualTravel;
    this.sunU.uTime.value = t;
    this.lerpPalette(dt);

    // Recycle palms & light gates
    for (const p of this.palms) {
      let z = (p.baseZ + this.visualTravel + 15) % 150;
      if (z < 0) z += 150;
      p.obj.position.z = z - 150 + 15;
    }
    for (const a of this.arches) {
      let z = (a.baseZ + this.visualTravel + 15) % 168;
      if (z < 0) z += 168;
      a.obj.position.z = z - 168 + 15;
    }

    // Sync Three.js meshes from deterministic sim state
    for (const o of this.sim.obstacles) {
      const m = this.obstacleMeshes.get(o.id);
      if (m) m.position.set(o.x, 0, o.z);
    }
    let idx = 0;
    for (const p of this.sim.pickups) {
      const m = this.pickupMeshes.get(p.id);
      if (m) {
        m.position.set(p.x, 0.95 + Math.sin(t * 4 + idx) * 0.16, p.z);
        m.rotation.y = t * 2.6;
      }
      idx++;
    }

    // Update visual particles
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
    this.car.group.position.x = this.visualCarX;
    this.car.group.visible = this.state !== 'playing' || this.sim.invuln <= 0 || Math.floor(t * 18) % 2 === 0;
    this.car.update(dt, steerVisual, this.visualSpeed, nitroOn, this.state === 'playing' && this.sim.shieldOn, t);

    // Higher chase camera for clear visibility of all 3 lanes ahead
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const targetFov = nitroOn ? 75 : 59 + Math.min(10, Math.max(0, this.visualSpeed - 30) * 0.1);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
    const sx = (Math.random() - 0.5) * this.shake * 0.65;
    const sy = (Math.random() - 0.5) * this.shake * 0.45;
    this.camera.position.x += (this.visualCarX * 0.55 - this.camera.position.x) * Math.min(1, dt * 7) + sx;
    this.camera.position.y = (this.state === 'title' ? 3.2 : 4.35) + sy;
    const targetCamZ = this.state === 'title' ? 7.0 + Math.sin(t * 0.5) * 0.4 : 8.5 + (nitroOn ? 0.55 : 0);
    this.camZ += (targetCamZ - this.camZ) * Math.min(1, dt * 7.5);
    this.camera.position.z = this.camZ;
    this.camera.lookAt(this.visualCarX * 0.32, 0.85, -24);
    this.camera.rotation.z = -steerVisual * 0.025;

    const isLight = Boolean(this.targetPalette.light);
    const targetBloom = isLight ? (nitroOn ? 0.3 : 0.2) : (nitroOn ? 0.52 : 0.36);
    const targetThresh = isLight ? 0.88 : 0.62;
    this.bloom.strength += (targetBloom - this.bloom.strength) * Math.min(1, dt * 5);
    this.bloom.threshold += (targetThresh - this.bloom.threshold) * Math.min(1, dt * 4);

    // HUD updates
    if (this.state === 'playing') {
      this.hudScore.textContent = String(Math.floor(this.sim.score)).padStart(6, '0');
      this.hudSpeed.textContent = `${Math.round(this.sim.speed * 3.8)} KM/H`;
      this.hudCombo.textContent = `×${this.sim.combo}`;
      this.hudCombo.classList.toggle('hot', this.sim.combo >= 3);
      this.hudNitro.style.setProperty('--n', `${this.sim.nitro.toFixed(1)}%`);
      this.hudNitro.classList.toggle('burning', nitroOn);
      this.hudNitro.classList.toggle('recharging', this.sim.nitroLocked);
      this.hudShield.hidden = !this.sim.shieldOn;
    }

    this.composer.render();
  };
}
