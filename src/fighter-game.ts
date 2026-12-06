import * as THREE from 'three';
import {
  CyberFighterSim,
  FIGHTERS,
  FIGHT_DT,
  F_CROUCH,
  F_JUMP,
  F_KICK,
  F_LEFT,
  F_PUNCH,
  F_RIGHT,
  F_SPECIAL,
  STAGES,
  computeCpuInput,
  getFighterSpec,
  type FightEvent,
  type FightSnapshot,
  type FighterId,
  type StageId,
} from '../shared/fighter-sim';
import { createFighterRig, createProjectileMesh, type FighterRig } from './fighter-models';
import { buildFightStage, type StageRig } from './fighter-stages';
import { getStoredNick, isValidNick, sanitizeNick, setStoredNick } from './leaderboard';
import type { GameSfx } from './game';

export type FightCallbacks = {
  onSfx?: (kind: GameSfx) => void;
  onToast?: (msg: string) => void;
  onClose?: () => void;
};

type Spark = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeRoomCode(): string {
  const arr = new Uint8Array(4);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_CHARS[arr[i] % CODE_CHARS.length];
  return out;
}

export class CyberFighterGame {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();

  private initialized = false;
  private active = false;
  private lang: 'pt' | 'en' = 'pt';

  // Selections
  private myNick = getStoredNick() || 'PLAYER1';
  private myFighter: FighterId = 'ryuji';
  private stageId: StageId = 'rooftop';
  private mySlot: 0 | 1 = 0;

  // Local CPU sim OR Online WebSocket snapshot
  private localSim: CyberFighterSim | null = null;
  private accumulator = 0;
  private snapshot: FightSnapshot | null = null;
  private ws: WebSocket | null = null;
  private roomCode = '';
  private lastSentMask = -1;
  private pingTimer: number | null = null;
  private pingMs = 0;

  // 3D Scene objects
  private stageRig: StageRig | null = null;
  private loadedStageId: StageId | null = null;
  private fighterRigs: [FighterRig | null, FighterRig | null] = [null, null];
  private loadedFighters: [FighterId | null, FighterId | null] = [null, null];
  private projMeshes = new Map<number, THREE.Group>();
  private sparks: Spark[] = [];
  private sparkGeo = new THREE.OctahedronGeometry(0.12, 0);

  // Visual state
  private shake = 0;
  private hpTrail: [number, number] = [100, 100];
  private announceTimer = 0;
  private keys = new Set<string>();
  private touchMask = 0;

  // DOM refs
  private hudWrap!: HTMLElement;
  private lobbyEl!: HTMLElement;
  private overEl!: HTMLElement;
  private announceEl!: HTMLElement;
  private p1NameEl!: HTMLElement;
  private p2NameEl!: HTMLElement;
  private p1HpEl!: HTMLElement;
  private p1TrailEl!: HTMLElement;
  private p2HpEl!: HTMLElement;
  private p2TrailEl!: HTMLElement;
  private p1SuperEl!: HTMLElement;
  private p2SuperEl!: HTMLElement;
  private p1RoundsEl!: HTMLElement;
  private p2RoundsEl!: HTMLElement;
  private p1ComboEl!: HTMLElement;
  private p2ComboEl!: HTMLElement;
  private timerEl!: HTMLElement;
  private roundEl!: HTMLElement;
  private pingEl!: HTMLElement;

  // Lobby DOM refs
  private nickInput!: HTMLInputElement;
  private fighterGrid!: HTMLElement;
  private stageGrid!: HTMLElement;
  private cpuPanel!: HTMLElement;
  private onlinePanel!: HTMLElement;
  private roomCodeInput!: HTMLInputElement;
  private roomWaitingEl!: HTMLElement;
  private roomCodeDisplay!: HTMLElement;
  private onlineStatusEl!: HTMLElement;
  private overTitleEl!: HTMLElement;
  private overSubEl!: HTMLElement;
  private rematchBtn!: HTMLButtonElement;

  constructor(private root: HTMLElement, private cb: FightCallbacks = {}) {
    this.canvas = root.querySelector<HTMLCanvasElement>('#fight-canvas')!;
    this.hudWrap = root.querySelector('#f-hud')!;
    this.lobbyEl = root.querySelector('#f-lobby')!;
    this.overEl = root.querySelector('#f-over')!;
    this.announceEl = root.querySelector('#f-announce')!;
    this.p1NameEl = root.querySelector('#f-p1-name')!;
    this.p2NameEl = root.querySelector('#f-p2-name')!;
    this.p1HpEl = root.querySelector('#f-p1-hp')!;
    this.p1TrailEl = root.querySelector('#f-p1-trail')!;
    this.p2HpEl = root.querySelector('#f-p2-hp')!;
    this.p2TrailEl = root.querySelector('#f-p2-trail')!;
    this.p1SuperEl = root.querySelector('#f-p1-super')!;
    this.p2SuperEl = root.querySelector('#f-p2-super')!;
    this.p1RoundsEl = root.querySelector('#f-p1-rounds')!;
    this.p2RoundsEl = root.querySelector('#f-p2-rounds')!;
    this.p1ComboEl = root.querySelector('#f-p1-combo')!;
    this.p2ComboEl = root.querySelector('#f-p2-combo')!;
    this.timerEl = root.querySelector('#f-timer')!;
    this.roundEl = root.querySelector('#f-round')!;
    this.pingEl = root.querySelector('#f-ping')!;

    this.nickInput = root.querySelector<HTMLInputElement>('#f-nick')!;
    this.fighterGrid = root.querySelector('#f-fighters')!;
    this.stageGrid = root.querySelector('#f-stages')!;
    this.cpuPanel = root.querySelector('#f-panel-cpu')!;
    this.onlinePanel = root.querySelector('#f-panel-online')!;
    this.roomCodeInput = root.querySelector<HTMLInputElement>('#f-room-in')!;
    this.roomWaitingEl = root.querySelector('#f-room-wait')!;
    this.roomCodeDisplay = root.querySelector('#f-room-code')!;
    this.onlineStatusEl = root.querySelector('#f-online-status')!;
    this.overTitleEl = root.querySelector('#f-over-title')!;
    this.overSubEl = root.querySelector('#f-over-sub')!;
    this.rematchBtn = root.querySelector<HTMLButtonElement>('#f-rematch')!;

    this.nickInput.value = getStoredNick() || '';
    this.renderSelectors();
    this.bindUI();
  }

  setLang(lang: 'pt' | 'en') {
    this.lang = lang;
    this.renderSelectors();
    this.syncCopy();
  }

  private syncCopy() {
    const en = this.lang === 'en';
    const set = (sel: string, txt: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = txt;
    };
    set('#f-tab-cpu', en ? '🤖 SOLO vs CPU' : '🤖 SOLO vs CPU');
    set('#f-tab-online', en ? '🌐 ONLINE 1v1 (CODE)' : '🌐 ONLINE 1v1 (CÓDIGO)');
    set('#f-start-cpu', en ? '▶ FIGHT CPU' : '▶ LUTAR CONTRA CPU');
    set('#f-create-room', en ? '+ CREATE ROOM CODE' : '+ CRIAR SALA COM CÓDIGO');
    set('#f-join-room', en ? '▶ JOIN ROOM' : '▶ ENTRAR NA SALA');
    set('#f-copy-code', en ? '📋 COPY CODE' : '📋 COPIAR CÓDIGO');
    set('#f-copy-link', en ? '🔗 COPY INVITE LINK' : '🔗 COPIAR LINK');
    set('#f-cancel-room', en ? '✕ CANCEL' : '✕ CANCELAR');
    set('#f-back-lobby', en ? '↺ CHARACTER SELECT' : '↺ TROCAR LUTADOR');
    set('#f-exit', en ? '✕ EXIT' : '✕ SAIR');
    set('#f-exit-over', en ? '⏏ BACK TO ARCADE' : '⏏ VOLTAR AO FLIPERAMA');
    set(
      '#f-controls-tip',
      en
        ? 'A D move · W jump · S block · J punch · K kick · L / SPACE special'
        : 'A D mover · W pular · S defender · J soco · K chute · L / ESPAÇO especial',
    );
    this.rematchBtn.textContent = en ? '↻ REMATCH' : '↻ REVANCHE';
  }

  private initScene() {
    this.initialized = true;
    const mobile = matchMedia('(max-width: 760px)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.75));
    this.renderer.setSize(innerWidth, innerHeight);

    this.camera = new THREE.PerspectiveCamera(42, innerWidth / Math.max(1, innerHeight), 0.1, 120);
    this.camera.position.set(0, 3.0, 10.6);

    // Clean, comfortable 3-point stage lighting (zero blinding neon glare)
    this.scene.add(new THREE.AmbientLight('#b8b4d8', 1.45));
    const key = new THREE.DirectionalLight('#fff5e4', 1.2);
    key.position.set(6, 12, 9);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#60a5fa', 0.65);
    rim.position.set(-8, 7, -6);
    this.scene.add(rim);

    this.ensureStage(this.stageId);
    addEventListener('resize', this.onResize);
  }

  private ensureStage(id: StageId) {
    if (this.loadedStageId === id && this.stageRig) return;
    if (this.stageRig) this.scene.remove(this.stageRig.group);
    this.stageRig = buildFightStage(id);
    this.loadedStageId = id;
    this.scene.background = new THREE.Color(this.stageRig.bgColor);
    this.scene.fog = new THREE.Fog(this.stageRig.fogColor, 18, 42);
    this.scene.add(this.stageRig.group);
  }

  private ensureFighters(id0: FighterId, id1: FighterId) {
    const ids: [FighterId, FighterId] = [id0, id1];
    for (let i = 0; i < 2; i++) {
      if (this.loadedFighters[i] === ids[i] && this.fighterRigs[i]) continue;
      if (this.fighterRigs[i]) {
        this.scene.remove(this.fighterRigs[i]!.root);
        this.fighterRigs[i]!.dispose();
      }
      const altTint = i === 1 && ids[0] === ids[1];
      const rig = createFighterRig(ids[i], altTint);
      this.scene.add(rig.root);
      this.fighterRigs[i] = rig;
      this.loadedFighters[i] = ids[i];
    }
  }

  private clearProjectilesAndSparks() {
    for (const m of this.projMeshes.values()) this.scene.remove(m);
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.projMeshes.clear();
    this.sparks = [];
  }

  private spawnSparks(x: number, y: number, color: string, count = 12) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat.clone());
      m.position.set(x, y, 0.25);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        1.5 + Math.random() * 6,
        (Math.random() - 0.5) * 4,
      );
      this.scene.add(m);
      this.sparks.push({ mesh: m, vel, life: 0.36, maxLife: 0.36 });
    }
  }

  private announce(text: string, duration = 1.15) {
    this.announceEl.textContent = text;
    this.announceEl.classList.remove('pop');
    void this.announceEl.offsetWidth;
    this.announceEl.classList.add('pop');
    clearTimeout(this.announceTimer);
    this.announceTimer = window.setTimeout(() => this.announceEl.classList.remove('pop'), duration * 1000);
  }

  private renderSelectors() {
    const en = this.lang === 'en';
    this.fighterGrid.innerHTML = FIGHTERS.map((f) => {
      const sel = f.id === this.myFighter;
      return `<button type="button" class="f-pick-card" aria-pressed="${sel}" data-fighter="${f.id}" style="--fa:${f.accent};--fb:${f.accent2}">
        <span class="f-pick-jp">${f.jp}</span>
        <strong>${f.name}</strong>
        <small class="mono">${en ? f.titleEn : f.titlePt}</small>
        <em class="pixel">⚡ ${f.specialName}</em>
      </button>`;
    }).join('');
    this.fighterGrid.querySelectorAll<HTMLButtonElement>('.f-pick-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.myFighter = btn.dataset.fighter as FighterId;
        this.cb.onSfx?.('collect');
        this.renderSelectors();
        this.syncPreviewModels();
        if (this.ws && this.ws.readyState === 1) {
          this.ws.send(JSON.stringify({ type: 'config', fighter: this.myFighter }));
        }
      });
    });

    this.stageGrid.innerHTML = STAGES.map((s) => {
      const sel = s.id === this.stageId;
      return `<button type="button" class="f-stage-btn" aria-pressed="${sel}" data-stage="${s.id}" style="--sa:${s.accent}">
        ${en ? s.nameEn : s.namePt}
      </button>`;
    }).join('');
    this.stageGrid.querySelectorAll<HTMLButtonElement>('.f-stage-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stageId = btn.dataset.stage as StageId;
        this.cb.onSfx?.('collect');
        this.renderSelectors();
        if (this.initialized) this.ensureStage(this.stageId);
        if (this.ws && this.ws.readyState === 1) {
          this.ws.send(JSON.stringify({ type: 'config', stage: this.stageId }));
        }
      });
    });
  }

  private syncPreviewModels() {
    if (!this.initialized || this.snapshot) return;
    const rival = FIGHTERS.find((f) => f.id !== this.myFighter)?.id ?? 'kira';
    this.ensureFighters(this.myFighter, rival);
  }

  open(inviteRoomCode?: string) {
    if (!this.initialized) this.initScene();
    this.active = true;
    this.root.classList.add('open');
    this.root.setAttribute('aria-hidden', 'false');
    const saved = getStoredNick();
    if (saved) {
      this.myNick = saved;
      this.nickInput.value = saved;
    }
    this.syncCopy();
    this.onResize();
    this.showLobby();

    if (inviteRoomCode) {
      this.setMode('online');
      this.roomCodeInput.value = inviteRoomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    }

    this.clock.getDelta();
    this.renderer.setAnimationLoop(this.tick);
  }

  close() {
    this.disconnectOnline();
    this.active = false;
    this.localSim = null;
    this.snapshot = null;
    this.keys.clear();
    this.touchMask = 0;
    this.root.classList.remove('open');
    this.root.setAttribute('aria-hidden', 'true');
    if (this.initialized) this.renderer.setAnimationLoop(null);
    this.cb.onClose?.();
  }

  private showLobby() {
    this.disconnectOnline();
    this.localSim = null;
    this.snapshot = null;
    this.clearProjectilesAndSparks();
    this.hudWrap.hidden = true;
    this.overEl.hidden = true;
    this.lobbyEl.hidden = false;
    this.roomWaitingEl.hidden = true;
    this.onlineStatusEl.textContent = '';
    this.pingEl.hidden = true;
    this.ensureStage(this.stageId);
    this.syncPreviewModels();
  }

  private setMode(next: 'cpu' | 'online') {
    this.root.querySelector('#f-tab-cpu')?.setAttribute('aria-selected', String(next === 'cpu'));
    this.root.querySelector('#f-tab-online')?.setAttribute('aria-selected', String(next === 'online'));
    this.cpuPanel.hidden = next !== 'cpu';
    this.onlinePanel.hidden = next !== 'online';
    if (next === 'cpu') this.disconnectOnline();
  }

  private commitNick(): string {
    const clean = sanitizeNick(this.nickInput.value);
    if (isValidNick(clean)) {
      this.myNick = setStoredNick(clean) || clean;
      return this.myNick;
    }
    this.myNick = 'PLAYER1';
    return this.myNick;
  }

  private startCpuMatch() {
    this.disconnectOnline();
    const nick = this.commitNick();
    const others = FIGHTERS.filter((f) => f.id !== this.myFighter);
    const cpuFighter = others[Math.floor(Math.random() * others.length)].id;
    const cpuSpec = getFighterSpec(cpuFighter);

    this.mySlot = 0;
    this.localSim = new CyberFighterSim(
      { nick, fighterId: this.myFighter },
      { nick: `CPU · ${cpuSpec.name}`, fighterId: cpuFighter },
      this.stageId,
    );
    this.accumulator = 0;
    this.clearProjectilesAndSparks();
    this.ensureStage(this.stageId);
    this.ensureFighters(this.myFighter, cpuFighter);
    this.snapshot = this.localSim.getSnapshot();
    this.hpTrail = [100, 100];
    this.lobbyEl.hidden = true;
    this.overEl.hidden = true;
    this.hudWrap.hidden = false;
    this.pingEl.hidden = true;
    this.cb.onSfx?.('start');
    this.announce('ROUND 1', 1.1);
  }

  private connectOnlineRoom(code: string) {
    this.disconnectOnline();
    const nick = this.commitNick();
    const cleanCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (cleanCode.length < 4) {
      this.onlineStatusEl.textContent =
        this.lang === 'en' ? 'Enter a 4-character room code.' : 'Digite um código de 4 caracteres.';
      return;
    }

    this.roomCode = cleanCode;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}/api/fight/ws?room=${encodeURIComponent(cleanCode)}&nick=${encodeURIComponent(nick)}&fighter=${this.myFighter}&stage=${this.stageId}`;

    this.onlineStatusEl.textContent =
      this.lang === 'en' ? 'Connecting to arena...' : 'Conectando à arena...';

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      this.onlineStatusEl.textContent =
        this.lang === 'en' ? 'Online mode requires gabrieljcodes.online.' : 'Modo online disponível em gabrieljcodes.online.';
      return;
    }
    this.ws = ws;
    this.lastSentMask = -1;

    ws.addEventListener('open', () => {
      this.roomCodeDisplay.textContent = cleanCode;
      this.roomWaitingEl.hidden = false;
      this.onlineStatusEl.textContent =
        this.lang === 'en'
          ? 'Share this code — match starts as soon as P2 joins!'
          : 'Mande esse código — a luta começa assim que o P2 entrar!';
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
      }, 2500);
    });

    ws.addEventListener('message', (ev) => {
      let msg: {
        type?: string;
        slot?: 0 | 1;
        room?: string;
        stage?: StageId;
        code?: string;
        t?: number;
        snap?: FightSnapshot;
        events?: FightEvent[];
        players?: ({ slot: 0 | 1; nick: string; fighterId: FighterId; rematch?: boolean } | null)[];
      };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }

      if (msg.type === 'pong' && typeof msg.t === 'number') {
        this.pingMs = Math.max(1, Math.round(performance.now() - msg.t));
        this.pingEl.textContent = `${this.pingMs} ms · ${this.roomCode}`;
        this.pingEl.hidden = false;
      } else if (msg.type === 'error') {
        this.onlineStatusEl.textContent =
          msg.code === 'room_full'
            ? (this.lang === 'en' ? 'This room already has 2 players.' : 'Esta sala já está cheia (2 jogadores).')
            : (this.lang === 'en' ? 'Connection rejected.' : 'Conexão recusada.');
        this.roomWaitingEl.hidden = true;
      } else if (msg.type === 'welcome' && msg.slot !== undefined) {
        this.mySlot = msg.slot;
        if (msg.stage) {
          this.stageId = msg.stage;
          this.ensureStage(msg.stage);
        }
      } else if (msg.type === 'match_start' && msg.snap) {
        this.localSim = null;
        this.clearProjectilesAndSparks();
        this.snapshot = msg.snap;
        this.stageId = msg.snap.stage;
        this.ensureStage(msg.snap.stage);
        this.ensureFighters(msg.snap.fighters[0].fighterId, msg.snap.fighters[1].fighterId);
        this.hpTrail = [100, 100];
        this.lobbyEl.hidden = true;
        this.overEl.hidden = true;
        this.hudWrap.hidden = false;
        this.rematchBtn.disabled = false;
        this.rematchBtn.textContent = this.lang === 'en' ? '↻ REMATCH' : '↻ REVANCHE';
        this.cb.onSfx?.('start');
        this.announce('ROUND 1', 1.1);
      } else if (msg.type === 'state' && msg.snap) {
        this.snapshot = msg.snap;
        if (Array.isArray(msg.events)) this.handleFightEvents(msg.events);
      } else if (msg.type === 'opponent_left') {
        this.cb.onToast?.(this.lang === 'en' ? 'Opponent disconnected.' : 'Oponente desconectou da sala.');
        this.snapshot = null;
        this.hudWrap.hidden = true;
        this.overEl.hidden = true;
        this.lobbyEl.hidden = false;
        this.roomWaitingEl.hidden = false;
        this.onlineStatusEl.textContent =
          this.lang === 'en' ? 'Opponent left — waiting for a new challenger...' : 'Oponente saiu — aguardando novo desafiante...';
      } else if (msg.type === 'lobby' && msg.players && this.snapshot?.phase === 'match_over') {
        const opp = msg.players[1 - this.mySlot];
        if (opp?.rematch) {
          this.overSubEl.textContent =
            this.lang === 'en'
              ? `${opp.nick} wants a rematch!`
              : `${opp.nick} pediu revanche!`;
        }
      }
    });

    ws.addEventListener('error', () => {
      this.onlineStatusEl.textContent =
        this.lang === 'en'
          ? 'Could not connect — Online 1v1 runs live on gabrieljcodes.online.'
          : 'Não foi possível conectar — o Online 1v1 roda ao vivo em gabrieljcodes.online.';
      this.roomWaitingEl.hidden = true;
    });

    ws.addEventListener('close', () => {
      if (this.pingTimer !== null) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    });
  }

  private disconnectOnline() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
  }

  private handleFightEvents(events: FightEvent[]) {
    for (const ev of events) {
      if (ev.type === 'round_start') {
        this.announce(`ROUND ${ev.round}`, 1.0);
      } else if (ev.type === 'fight_go') {
        this.cb.onSfx?.('start');
        this.announce('FIGHT!!', 0.9);
      } else if (ev.type === 'attack') {
        this.cb.onSfx?.(ev.kind === 'super' || ev.kind === 'special' ? 'nitro' : 'collect');
      } else if (ev.type === 'hit') {
        this.cb.onSfx?.(ev.blocked ? 'shield' : ev.heavy ? 'crash' : 'nearmiss');
        this.spawnSparks(ev.x, ev.y, ev.blocked ? '#38bdf8' : ev.heavy ? '#f43f5e' : '#fbbf24', ev.heavy ? 18 : 10);
        if (!ev.blocked) this.shake = Math.max(this.shake, ev.heavy ? 0.85 : 0.35);
      } else if (ev.type === 'ko') {
        this.shake = 1.4;
        this.cb.onSfx?.('crash');
        this.announce(ev.perfect ? 'PERFECT K.O.!!' : 'K.O.!!', 1.6);
      } else if (ev.type === 'match_over' && this.snapshot) {
        const winF = this.snapshot.fighters[ev.winner];
        const iWon = ev.winner === this.mySlot;
        this.overTitleEl.textContent = `${winF.nick} WINS!`;
        this.overSubEl.textContent =
          this.lang === 'en'
            ? (iWon ? '🏆 VICTORY — YOU RULE THE ARENA!' : 'DEFEAT — RUN IT BACK?')
            : (iWon ? '🏆 VITÓRIA — VOCÊ DOMINOU A ARENA!' : 'DERROTA — BORA UMA REVANCHE?');
        this.overEl.hidden = false;
      }
    }
  }

  private readLocalInput(): number {
    let m = this.touchMask;
    if (this.keys.has('a') || this.keys.has('arrowleft')) m |= F_LEFT;
    if (this.keys.has('d') || this.keys.has('arrowright')) m |= F_RIGHT;
    if (this.keys.has('w') || this.keys.has('arrowup')) m |= F_JUMP;
    if (this.keys.has('s') || this.keys.has('arrowdown')) m |= F_CROUCH;
    if (this.keys.has('j') || this.keys.has('z') || this.keys.has('f')) m |= F_PUNCH;
    if (this.keys.has('k') || this.keys.has('x') || this.keys.has('g')) m |= F_KICK;
    if (this.keys.has('l') || this.keys.has('c') || this.keys.has('h') || this.keys.has(' ')) m |= F_SPECIAL;
    return m;
  }

  private onResize = () => {
    if (!this.initialized) return;
    this.camera.aspect = innerWidth / Math.max(1, innerHeight);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  };

  private bindUI() {
    this.root.querySelector('#f-tab-cpu')?.addEventListener('click', () => this.setMode('cpu'));
    this.root.querySelector('#f-tab-online')?.addEventListener('click', () => this.setMode('online'));
    this.root.querySelector('#f-start-cpu')?.addEventListener('click', () => this.startCpuMatch());
    this.root.querySelector('#f-create-room')?.addEventListener('click', () => this.connectOnlineRoom(makeRoomCode()));
    this.root.querySelector('#f-join-room')?.addEventListener('click', () => this.connectOnlineRoom(this.roomCodeInput.value));
    this.root.querySelector('#f-cancel-room')?.addEventListener('click', () => this.showLobby());
    this.root.querySelector('#f-copy-code')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(this.roomCode).then(() => {
        this.cb.onToast?.(this.lang === 'en' ? `📋 Code copied: ${this.roomCode}` : `📋 Código copiado: ${this.roomCode}`);
      }).catch(() => {});
    });
    this.root.querySelector('#f-copy-link')?.addEventListener('click', () => {
      const inviteUrl = `${location.origin}${location.pathname}?fight=${this.roomCode}`;
      navigator.clipboard?.writeText(inviteUrl).then(() => {
        this.cb.onToast?.(this.lang === 'en' ? '🔗 Invite link copied!' : '🔗 Link de convite copiado!');
      }).catch(() => {});
    });
    this.rematchBtn.addEventListener('click', () => {
      if (this.ws && this.ws.readyState === 1) {
        this.ws.send(JSON.stringify({ type: 'rematch' }));
        this.rematchBtn.disabled = true;
        this.rematchBtn.textContent = this.lang === 'en' ? '⏳ WAITING P2...' : '⏳ AGUARDANDO...';
      } else {
        this.startCpuMatch();
      }
    });
    this.root.querySelector('#f-back-lobby')?.addEventListener('click', () => this.showLobby());
    this.root.querySelector('#f-exit')?.addEventListener('click', () => this.close());
    this.root.querySelector('#f-exit-over')?.addEventListener('click', () => this.close());

    addEventListener('keydown', (e) => {
      if (!this.active) return;
      const target = e.target as HTMLElement | null;
      const isTyping = !!(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'));
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isTyping) target.blur();
        else this.close();
        return;
      }
      if (isTyping) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));

    // Mobile/touch fight pad
    const bindTouch = (sel: string, bit: number) => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.touchMask |= bit;
        el.classList.add('down');
      });
      const off = () => {
        this.touchMask &= ~bit;
        el.classList.remove('down');
      };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindTouch('#ft-left', F_LEFT);
    bindTouch('#ft-right', F_RIGHT);
    bindTouch('#ft-jump', F_JUMP);
    bindTouch('#ft-crouch', F_CROUCH);
    bindTouch('#ft-punch', F_PUNCH);
    bindTouch('#ft-kick', F_KICK);
    bindTouch('#ft-special', F_SPECIAL);
  }

  private updateHud(snap: FightSnapshot, dt: number) {
    const [p1, p2] = snap.fighters;
    const p1Pct = Math.max(0, (p1.hp / p1.maxHp) * 100);
    const p2Pct = Math.max(0, (p2.hp / p2.maxHp) * 100);
    this.hpTrail[0] += (p1Pct - this.hpTrail[0]) * Math.min(1, dt * 4.2);
    this.hpTrail[1] += (p2Pct - this.hpTrail[1]) * Math.min(1, dt * 4.2);

    this.p1NameEl.textContent = `${p1.nick} · ${getFighterSpec(p1.fighterId).name}`;
    this.p2NameEl.textContent = `${getFighterSpec(p2.fighterId).name} · ${p2.nick}`;
    this.p1HpEl.style.width = `${p1Pct.toFixed(1)}%`;
    this.p1TrailEl.style.width = `${Math.max(p1Pct, this.hpTrail[0]).toFixed(1)}%`;
    this.p2HpEl.style.width = `${p2Pct.toFixed(1)}%`;
    this.p2TrailEl.style.width = `${Math.max(p2Pct, this.hpTrail[1]).toFixed(1)}%`;

    this.p1SuperEl.style.width = `${p1.superMeter.toFixed(1)}%`;
    this.p1SuperEl.classList.toggle('ready', p1.superMeter >= 100);
    this.p2SuperEl.style.width = `${p2.superMeter.toFixed(1)}%`;
    this.p2SuperEl.classList.toggle('ready', p2.superMeter >= 100);

    this.p1RoundsEl.textContent = '●'.repeat(p1.roundsWon) + '○'.repeat(Math.max(0, 2 - p1.roundsWon));
    this.p2RoundsEl.textContent = '○'.repeat(Math.max(0, 2 - p2.roundsWon)) + '●'.repeat(p2.roundsWon);
    this.timerEl.textContent = String(snap.timerSec).padStart(2, '0');
    this.roundEl.textContent = `ROUND ${snap.round}`;

    this.p1ComboEl.textContent = p1.comboCount >= 2 ? `${p1.comboCount} HITS!` : '';
    this.p2ComboEl.textContent = p2.comboCount >= 2 ? `${p2.comboCount} HITS!` : '';
  }

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    const myMask = this.readLocalInput();

    // Online: stream local input transitions to authoritative FightRoomDO
    if (this.ws && this.ws.readyState === 1 && myMask !== this.lastSentMask) {
      this.lastSentMask = myMask;
      this.ws.send(JSON.stringify({ type: 'in', m: myMask }));
    }

    // Local CPU simulation step
    const sim = this.localSim;
    if (sim && sim.phase !== 'match_over') {
      this.accumulator += dt;
      while (this.accumulator >= FIGHT_DT) {
        const cpuMask = computeCpuInput(sim, 1);
        const evs = sim.step(myMask, cpuMask);
        this.snapshot = sim.getSnapshot();
        if (evs.length) this.handleFightEvents(evs);
        this.accumulator -= FIGHT_DT;
        if (this.snapshot.phase === 'match_over') break;
      }
    }

    // Update 3D stage atmosphere
    this.stageRig?.update(t);

    // Sync fighter models & projectiles
    if (this.snapshot) {
      this.updateHud(this.snapshot, dt);
      for (let i = 0; i < 2; i++) {
        this.fighterRigs[i]?.applyState(this.snapshot.fighters[i], t, dt);
      }

      const activeProj = new Set<number>();
      for (const p of this.snapshot.projectiles) {
        activeProj.add(p.id);
        let m = this.projMeshes.get(p.id);
        if (!m) {
          m = createProjectileMesh(p.fighterId, p.isSuper);
          this.scene.add(m);
          this.projMeshes.set(p.id, m);
        }
        m.position.set(p.x, p.y, 0);
        m.rotation.z = t * (p.vx >= 0 ? -12 : 12);
      }
      for (const [id, m] of this.projMeshes) {
        if (!activeProj.has(id)) {
          this.scene.remove(m);
          this.projMeshes.delete(id);
        }
      }

      // Dynamic Street Fighter framing camera
      const midX = (this.snapshot.fighters[0].x + this.snapshot.fighters[1].x) * 0.5;
      const dist = Math.abs(this.snapshot.fighters[1].x - this.snapshot.fighters[0].x);
      const aspect = this.camera.aspect || 1.77;
      const mobileZoom = aspect < 1 ? 3.2 : 0;
      const targetZ = Math.min(14.5, 8.2 + dist * 0.36 + mobileZoom);
      this.shake = Math.max(0, this.shake - dt * 3.4);
      const sx = (Math.random() - 0.5) * this.shake * 0.45;
      const sy = (Math.random() - 0.5) * this.shake * 0.35;

      this.camera.position.x += (midX * 0.65 - this.camera.position.x) * Math.min(1, dt * 6) + sx;
      this.camera.position.y += (2.55 - this.camera.position.y) * Math.min(1, dt * 6) + sy;
      this.camera.position.z += (targetZ - this.camera.position.z) * Math.min(1, dt * 5);
      this.camera.lookAt(midX * 0.5, 1.45, 0);
    } else {
      // Lobby preview pose!
      const dummy0 = {
        slot: 0 as const, nick: '', fighterId: this.myFighter,
        x: -2.6, y: 0, vx: 0, vy: 0, facing: 1 as const,
        hp: 100, maxHp: 100, superMeter: 30, action: 'idle' as const,
        actionTick: 0, actionDur: 0, hitDidConnect: false, isSuperSpecial: false,
        blocking: false, comboCount: 0, comboTimer: 0, roundsWon: 0, prevMask: 0,
      };
      const dummy1 = { ...dummy0, slot: 1 as const, x: 2.6, facing: -1 as const };
      this.fighterRigs[0]?.applyState(dummy0, t, dt);
      this.fighterRigs[1]?.applyState(dummy1, t, dt);
      this.camera.position.set(Math.sin(t * 0.35) * 0.8, 2.7, 9.6);
      this.camera.lookAt(0, 1.45, 0);
    }

    // Update hit sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      sp.vel.y -= dt * 16;
      const frac = Math.max(0, sp.life / sp.maxLife);
      sp.mesh.scale.setScalar(frac);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };
}
