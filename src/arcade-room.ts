import * as THREE from 'three';
import { CABINETS, type CabinetId, type CabinetMeta } from './arcade-catalog';

type CabinetRig = {
  meta: CabinetMeta;
  group: THREE.Group;
  hitBox: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  screenCanvas: HTMLCanvasElement;
  screenCtx: CanvasRenderingContext2D;
  screenTex: THREE.CanvasTexture;
  marqueeMat: THREE.MeshBasicMaterial;
  spot: THREE.PointLight;
  baseX: number;
  baseZ: number;
  baseRotY: number;
};

export type ArcadeRoomCallbacks = {
  onSelect: (id: CabinetId) => void;
  onLaunch: (id: CabinetId) => void;
};

function makeMarqueeTexture(meta: CabinetMeta): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 512, 160);
  bg.addColorStop(0, '#120228');
  bg.addColorStop(0.5, '#25074a');
  bg.addColorStop(1, '#120228');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);

  // Inner neon frame
  ctx.strokeStyle = meta.accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.strokeStyle = meta.accent2;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, 480, 128);

  // Cabinet number tag
  ctx.fillStyle = meta.accent2;
  ctx.font = '700 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`CABINET ${meta.num}  ·  ${meta.jp}`, 256, 48);

  // Main chrome/neon title
  ctx.save();
  ctx.shadowColor = meta.accent;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 italic 44px sans-serif';
  ctx.fillText(meta.title, 256, 108);
  ctx.restore();

  // Status micro line
  ctx.fillStyle = meta.playable ? '#05ffa1' : '#ffb800';
  ctx.font = '700 18px monospace';
  ctx.fillText(meta.playable ? '● INSERT COIN ●' : '▲ COMING SOON ▲', 256, 138);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOverheadSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 160);

  ctx.fillStyle = 'rgba(10, 2, 24, 0.88)';
  ctx.fillRect(8, 12, 1008, 136);
  ctx.strokeStyle = '#ff2bd6';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 14, 1004, 132);
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 22, 988, 116);

  ctx.textAlign = 'center';
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 italic 56px sans-serif';
  ctx.fillText("GJ ARCADE '84", 512, 86);

  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#00f0ff';
  ctx.font = '700 24px monospace';
  ctx.fillText('ゲームセンター  ·  THREE.JS GAME HALL  ·  GLOBAL RANK', 512, 124);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Draws live animated attract-mode mini gameplay onto each cabinet's 3D CRT screen */
function drawCabinetScreen(rig: CabinetRig, t: number, selected: boolean) {
  const ctx = rig.screenCtx;
  const w = 256;
  const h = 192;
  const id = rig.meta.id;

  ctx.fillStyle = '#070114';
  ctx.fillRect(0, 0, w, h);

  if (id === 'neondrift') {
    // Sunset sky + horizon
    const sky = ctx.createLinearGradient(0, 0, 0, 104);
    sky.addColorStop(0, '#09001c');
    sky.addColorStop(0.6, '#2a0554');
    sky.addColorStop(1, '#ff2d95');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, 104);

    // Sliced sun
    ctx.save();
    ctx.beginPath();
    ctx.arc(128, 72, 34, 0, Math.PI * 2);
    const sg = ctx.createLinearGradient(0, 38, 0, 106);
    sg.addColorStop(0, '#ffe66d');
    sg.addColorStop(1, '#ff2b8a');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.fillStyle = '#2a0554';
    for (let s = 0; s < 5; s++) {
      ctx.fillRect(90, 74 + s * 6 + ((t * 14) % 6), 76, 2 + s * 0.4);
    }
    ctx.restore();

    // Moving perspective highway
    ctx.fillStyle = '#0c021d';
    ctx.fillRect(0, 104, w, 88);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(116, 104); ctx.lineTo(18, 192);
    ctx.moveTo(140, 104); ctx.lineTo(238, 192);
    ctx.stroke();

    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const p = ((i / 6 + t * 0.9) % 1);
      const y = 104 + p * p * 88;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Mini synth car drifting
    const cx = 128 + Math.sin(t * 2.2) * 38;
    ctx.fillStyle = '#ff2bd6';
    ctx.fillRect(cx - 18, 152, 36, 14);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(cx - 14, 146, 28, 8);
    ctx.fillStyle = '#ffe66d';
    ctx.fillRect(cx - 14, 162, 10, 4);
    ctx.fillRect(cx + 4, 162, 10, 4);
  } else if (id === 'invaders') {
    // Deep synth space + starfield
    ctx.fillStyle = '#040111';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    for (let i = 0; i < 20; i++) {
      const sx = (i * 53) % w;
      const sy = (i * 37 + t * 28) % h;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Marching neon invaders
    const dx = Math.sin(t * 1.8) * 26;
    const colors = ['#ffe66d', '#ff2bd6', '#05ffa1'];
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = colors[r];
      for (let c = 0; c < 6; c++) {
        const ix = 44 + c * 32 + dx;
        const iy = 34 + r * 26 + Math.sin(t * 5 + c) * 2;
        ctx.fillRect(ix - 8, iy - 5, 16, 10);
        ctx.fillRect(ix - 11, iy - 1, 22, 4);
      }
    }

    // Player fighter + laser bolt
    const px = 128 + Math.sin(t * 2.5) * 62;
    const ly = 152 - ((t * 180) % 120);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(px - 2, ly, 4, 14);
    ctx.fillStyle = '#05ffa1';
    ctx.beginPath();
    ctx.moveTo(px, 156);
    ctx.lineTo(px - 14, 174);
    ctx.lineTo(px + 14, 174);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'breaker') {
    // Neon arena frame
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, w - 28, h - 22);

    // Colorful bricks
    const rowCols = ['#ff2bd6', '#ffe66d', '#00f0ff', '#05ffa1'];
    for (let r = 0; r < 4; r++) {
      ctx.fillStyle = rowCols[r];
      for (let c = 0; c < 7; c++) {
        if ((r + c + Math.floor(t * 0.7)) % 9 === 0) continue;
        ctx.fillRect(26 + c * 30, 26 + r * 16, 25, 11);
      }
    }

    // Bouncing glowing ball + paddle tracking it
    const bx = 128 + Math.sin(t * 2.7) * 76;
    const by = 102 + Math.abs(Math.cos(t * 3.1)) * 54;
    ctx.fillStyle = '#ffe66d';
    ctx.beginPath();
    ctx.arc(bx, by, 6, 0, Math.PI * 2);
    ctx.fill();

    const px = Math.max(44, Math.min(w - 44, bx));
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(px - 28, 166, 56, 8);
  } else if (id === 'guitar') {
    // Cabinet 4: SYNTH HERO '84 animated 4-lane Guitar Hero fretboard preview
    ctx.fillStyle = '#090612';
    ctx.fillRect(0, 0, w, h);

    // Perspective fretboard trapezoid
    ctx.fillStyle = '#151026';
    ctx.beginPath();
    ctx.moveTo(92, 16);
    ctx.lineTo(164, 16);
    ctx.lineTo(228, 178);
    ctx.lineTo(28, 178);
    ctx.closePath();
    ctx.fill();

    // Fret bars scrolling down
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const p = (i / 6 + t * 0.85) % 1;
      const y = 16 + p * p * 162;
      const lx = 92 - p * p * 64;
      const rx = 164 + p * p * 64;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(rx, y);
      ctx.stroke();
    }

    // 4 colored gems gliding down + receptors at bottom
    const laneCols = ['#22c55e', '#f43f5e', '#f59e0b', '#38bdf8'];
    for (let l = 0; l < 4; l++) {
      const rx = 56 + l * 48;
      ctx.strokeStyle = laneCols[l];
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(rx, 158, 11, 0, Math.PI * 2);
      ctx.stroke();

      const p = ((t * 0.9 + l * 0.27) % 1);
      const gy = 20 + p * p * 140;
      const gx = 104 + l * 16 + (rx - (104 + l * 16)) * (p * p);
      ctx.fillStyle = laneCols[l];
      ctx.beginPath();
      ctx.arc(gx, gy, 5 + p * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(gx, gy, 2 + p * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Cabinet 5: CYBER FIGHTER '84 live 2-fighter Street Fighter duel preview
    ctx.fillStyle = '#0f0a1f';
    ctx.fillRect(0, 0, w, h);

    // Distant twilight skyline
    ctx.fillStyle = '#1d1638';
    for (let i = 0; i < 7; i++) {
      const bh = 44 + ((i * 23) % 42);
      ctx.fillRect(10 + i * 36, 128 - bh, 28, bh);
    }

    // Fighting floor
    ctx.fillStyle = '#232038';
    ctx.fillRect(0, 128, w, 64);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(w, 128); ctx.stroke();

    // Street Fighter mirrored health bars at top
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 14, 96, 11);
    ctx.fillRect(146, 14, 96, 11);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(16, 16, 78, 7);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(164, 16, 76, 7);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VS', 128, 24);

    // P1 & P2 silhouettes + energy Hadouken flying across!
    const bob = Math.sin(t * 6) * 3;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(58, 86 + bob, 18, 42);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(56, 84 + bob, 22, 5);
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(180, 86 - bob, 18, 42);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(178, 84 - bob, 22, 5);

    const fx = 84 + ((t * 110) % 92);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(fx, 102, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(fx, 102, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // CRT scanline overlay & subtle highlight when selected
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);

  if (selected && rig.meta.playable) {
    ctx.fillStyle = Math.sin(t * 5) > 0 ? 'rgba(5, 255, 161, 0.92)' : 'rgba(255, 255, 255, 0.85)';
    ctx.font = '700 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('▶ PRESS TO PLAY ◀', 128, 184);
  }

  rig.screenTex.needsUpdate = true;
}

function buildArcadeCabinet(meta: CabinetMeta, x: number, z: number, rotY: number): CabinetRig {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: meta.playable ? '#15082b' : '#11071f',
    metalness: 0.35,
    roughness: 0.45,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#080212',
    metalness: 0.25,
    roughness: 0.65,
  });
  const neonMat = new THREE.MeshBasicMaterial({ color: meta.accent });
  const neon2Mat = new THREE.MeshBasicMaterial({ color: meta.accent2 });

  // Sculpted 80s upright cabinet silhouette (side profile extruded along X)
  const profile = new THREE.Shape();
  profile.moveTo(-0.56, 0);
  profile.lineTo(0.56, 0);
  profile.lineTo(0.56, 0.94);     // Lower front up to coin door
  profile.lineTo(0.76, 1.06);     // Control panel lip jutting out
  profile.lineTo(0.76, 1.18);     // Control deck front edge
  profile.lineTo(0.38, 1.24);     // Control deck back to screen bottom
  profile.lineTo(0.28, 1.88);     // Slanted CRT bezel
  profile.lineTo(0.62, 1.98);     // Marquee overhang underside
  profile.lineTo(0.62, 2.34);     // Marquee front face
  profile.lineTo(-0.42, 2.42);    // Roof slope
  profile.lineTo(-0.56, 2.28);    // Back top corner
  profile.closePath();

  const cabGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.38,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  // Center along X (extrusion depth -> width along X) and orient front facing +Z
  cabGeo.translate(0, 0, -0.69);
  cabGeo.rotateY(-Math.PI / 2);
  const cabMesh = new THREE.Mesh(cabGeo, bodyMat);
  group.add(cabMesh);

  // Neon T-molding trim outline along both side panels
  const trimPts = profile.getPoints(24).map((p) => new THREE.Vector3(0, p.y, p.x));
  trimPts.push(trimPts[0].clone());
  const trimGeo = new THREE.BufferGeometry().setFromPoints(trimPts);
  for (const sx of [-0.715, 0.715]) {
    const line = new THREE.Line(trimGeo, new THREE.LineBasicMaterial({ color: meta.accent }));
    line.position.x = sx;
    group.add(line);
  }

  // Side accent stripe decals
  for (const sx of [-0.718, 0.718]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.08, 0.9), neon2Mat);
    stripe.position.set(sx, 0.72, 0.02);
    stripe.rotation.x = -0.35;
    group.add(stripe);
  }

  // Top glowing Marquee Lightbox
  const marqueeMat = new THREE.MeshBasicMaterial({ map: makeMarqueeTexture(meta) });
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.34), marqueeMat);
  marquee.position.set(0, 2.16, 0.648);
  group.add(marquee);

  // Recessed CRT Screen with live animated CanvasTexture
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256;
  screenCanvas.height = 192;
  const screenCtx = screenCanvas.getContext('2d')!;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.68, 0.06), darkMat);
  bezel.position.set(0, 1.56, 0.36);
  bezel.rotation.x = -0.16;
  group.add(bezel);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 0.56),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  );
  screen.position.set(0, 1.56, 0.395);
  screen.rotation.x = -0.16;
  group.add(screen);

  // Control deck surface + 3D joystick + 3 glowing buttons
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.38), darkMat);
  deck.position.set(0, 1.21, 0.58);
  deck.rotation.x = 0.14;
  group.add(deck);

  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.13, 8), new THREE.MeshBasicMaterial({ color: '#d8e6ff' }));
  stickShaft.position.set(-0.34, 1.28, 0.62);
  group.add(stickShaft);
  const stickBall = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), neonMat);
  stickBall.position.set(-0.34, 1.36, 0.62);
  group.add(stickBall);

  const btnColors = [meta.accent2, '#ffe66d', meta.accent];
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.03, 12),
      new THREE.MeshBasicMaterial({ color: btnColors[i] }),
    );
    btn.position.set(0.08 + i * 0.14, 1.235, 0.63 - (i % 2) * 0.04);
    group.add(btn);
  }

  // Front coin door + glowing red coin-return slots
  const coinDoor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.04), darkMat);
  coinDoor.position.set(0, 0.52, 0.575);
  group.add(coinDoor);
  const coinMat = new THREE.MeshBasicMaterial({ color: meta.playable ? '#ff2b55' : '#ff9e00' });
  for (const cx of [-0.11, 0.11]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.02), coinMat);
    slot.position.set(cx, 0.55, 0.6);
    group.add(slot);
  }

  // Floor neon selection ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: meta.accent,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.08, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.015, 0.08);
  group.add(ring);

  // Overhead dedicated neon point light
  const spot = new THREE.PointLight(meta.accent, 1.2, 6.5);
  spot.position.set(0, 3.0, 1.2);
  group.add(spot);

  // Invisible generous raycast hitbox for effortless clicking
  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 2.55, 1.55),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitBox.position.set(0, 1.28, 0.1);
  hitBox.userData.cabinetId = meta.id;
  group.add(hitBox);

  const rig: CabinetRig = {
    meta,
    group,
    hitBox,
    ringMat,
    screenCanvas,
    screenCtx,
    screenTex,
    marqueeMat,
    spot,
    baseX: x,
    baseZ: z,
    baseRotY: rotY,
  };
  drawCabinetScreen(rig, 0, false);
  return rig;
}

export class ArcadeRoomScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-9, -9);

  private rigs: CabinetRig[] = [];
  private floorU: Record<string, THREE.IUniform>;
  private selectedId: CabinetId = 'neondrift';
  private hoveredId: CabinetId | null = null;

  private camTargetX = -3.3;
  private camLookX = -3.3;
  private mouseX = 0;
  private mouseY = 0;
  private visible = true;
  private paused = false;
  private screenTimer = 0;
  private ro: ResizeObserver;
  private io: IntersectionObserver;

  constructor(private canvas: HTMLCanvasElement, private cb: ArcadeRoomCallbacks) {
    const mobile = matchMedia('(max-width: 760px)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.75));

    const w = canvas.clientWidth || 960;
    const h = canvas.clientHeight || 360;
    this.renderer.setSize(w, h, false);

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);
    this.camera.position.set(-1.8, 2.15, 6.2);

    this.scene.background = new THREE.Color('#070114');
    this.scene.fog = new THREE.Fog('#070114', 10, 26);

    // Ambient + rim arcade hall lighting
    this.scene.add(new THREE.AmbientLight('#7a4dff', 1.4));
    const frontFill = new THREE.DirectionalLight('#00f0ff', 0.9);
    frontFill.position.set(3, 6, 8);
    this.scene.add(frontFill);
    const pinkRim = new THREE.DirectionalLight('#ff2bd6', 0.85);
    pinkRim.position.set(-5, 5, 4);
    this.scene.add(pinkRim);

    // Vaporwave arcade neon grid floor
    this.floorU = {
      uLine1: { value: new THREE.Color('#ff2bd6') },
      uLine2: { value: new THREE.Color('#00f0ff') },
      uBase: { value: new THREE.Color('#090218') },
    };
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 24),
      new THREE.ShaderMaterial({
        uniforms: this.floorU,
        vertexShader: `varying vec2 vPos; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vPos = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: `uniform vec3 uLine1, uLine2, uBase; varying vec2 vPos;
          void main(){
            vec2 g = vPos * 1.15;
            vec2 w = fwidth(g);
            vec2 l = abs(fract(g - 0.5) - 0.5) / max(w, 1e-4);
            float line = 1.0 - min(min(l.x, l.y), 1.0);
            float check = mod(floor(g.x) + floor(g.y), 2.0) * 0.04;
            float fade = 1.0 - smoothstep(4.5, 13.5, length(vPos));
            vec3 tint = mix(uLine1, uLine2, smoothstep(-6.0, 6.0, vPos.x));
            vec3 c = uBase + vec3(check) + tint * line * 0.55 * fade;
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Back arcade hall wall + glowing neon horizontal rail strips
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 9),
      new THREE.MeshStandardMaterial({ color: '#0c031e', roughness: 0.85 }),
    );
    backWall.position.set(0, 4.5, -2.5);
    this.scene.add(backWall);

    const railColors = ['#ff2bd6', '#00f0ff'];
    for (let i = 0; i < 2; i++) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(16, 0.05, 0.06),
        new THREE.MeshBasicMaterial({ color: railColors[i] }),
      );
      rail.position.set(0, 0.22 + i * 3.18, -2.44);
      this.scene.add(rail);
    }

    // Overhead glowing "GJ ARCADE '84" sign
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 0.88),
      new THREE.MeshBasicMaterial({ map: makeOverheadSignTexture(), transparent: true }),
    );
    sign.position.set(0, 3.68, -2.35);
    this.scene.add(sign);

    // Build all 5 sculpted 3D Arcade Cabinets arranged in a welcoming arc
    const placements: [number, number, number][] = [
      [-4.2, -0.18, 0.28],
      [-2.1, -0.68, 0.14],
      [0.0, -0.88, 0.0],
      [2.1, -0.68, -0.14],
      [4.2, -0.18, -0.28],
    ];
    CABINETS.forEach((meta, i) => {
      const [px, pz, ry] = placements[i];
      const rig = buildArcadeCabinet(meta, px, pz, ry);
      this.scene.add(rig.group);
      this.rigs.push(rig);
    });

    this.select('neondrift');
    this.bindInput();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);

    this.io = new IntersectionObserver(
      (entries) => {
        this.visible = entries[0]?.isIntersecting ?? true;
        this.syncLoop();
      },
      { threshold: 0.05 },
    );
    this.io.observe(canvas);
    this.syncLoop();
  }

  select(id: CabinetId) {
    this.selectedId = id;
    const rig = this.rigs.find((r) => r.meta.id === id);
    if (rig) {
      this.camTargetX = rig.baseX * 0.56;
      this.camLookX = rig.baseX * 0.72;
    }
  }

  setVapor(on: boolean) {
    if (on) {
      this.scene.background = new THREE.Color('#16082e');
      (this.scene.fog as THREE.Fog).color.set('#16082e');
      this.floorU.uLine1.value.set('#ff9de2');
      this.floorU.uLine2.value.set('#7afcff');
      this.floorU.uBase.value.set('#1a0a36');
    } else {
      this.scene.background = new THREE.Color('#070114');
      (this.scene.fog as THREE.Fog).color.set('#070114');
      this.floorU.uLine1.value.set('#ff2bd6');
      this.floorU.uLine2.value.set('#00f0ff');
      this.floorU.uBase.value.set('#090218');
    }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.syncLoop();
  }

  private syncLoop() {
    if (this.visible && !this.paused) {
      this.clock.getDelta();
      this.renderer.setAnimationLoop(this.tick);
    } else {
      this.renderer.setAnimationLoop(null);
    }
  }

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private pickCabinet(clientX: number, clientY: number): CabinetId | null {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.rigs.map((r) => r.hitBox), false);
    if (!hits.length) return null;
    return (hits[0].object.userData.cabinetId as CabinetId) || null;
  }

  private bindInput() {
    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      this.mouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      const hit = this.pickCabinet(e.clientX, e.clientY);
      this.hoveredId = hit;
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.hoveredId = null;
      this.mouseX = 0;
      this.mouseY = 0;
      this.canvas.style.cursor = 'default';
    });

    this.canvas.addEventListener('click', (e) => {
      const hit = this.pickCabinet(e.clientX, e.clientY);
      if (!hit) return;
      if (hit === this.selectedId) {
        const meta = CABINETS.find((c) => c.id === hit);
        if (meta?.playable) this.cb.onLaunch(hit);
      } else {
        this.select(hit);
        this.cb.onSelect(hit);
      }
    });
  }

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // Responsive camera distance so all 5 cabinets frame nicely on desktop & mobile
    const aspect = this.camera.aspect || 2.2;
    const baseDist = aspect < 1.35 ? 6.8 : aspect < 1.85 ? 6.1 : 5.75;
    const targetX = this.camTargetX + this.mouseX * 0.38;
    const targetY = 2.08 - this.mouseY * 0.14;

    this.camera.position.x += (targetX - this.camera.position.x) * Math.min(1, dt * 4.5);
    this.camera.position.y += (targetY - this.camera.position.y) * Math.min(1, dt * 4.5);
    this.camera.position.z += (baseDist - this.camera.position.z) * Math.min(1, dt * 4.5);
    this.camera.lookAt(this.camLookX * 0.82, 1.52, -0.45);

    // Animate cabinet highlights, spotlights & gentle hover bounce
    for (const rig of this.rigs) {
      const isSel = rig.meta.id === this.selectedId;
      const isHov = rig.meta.id === this.hoveredId;
      const targetZ = rig.baseZ + (isSel ? 0.32 : isHov ? 0.14 : 0);
      rig.group.position.z += (targetZ - rig.group.position.z) * Math.min(1, dt * 6);
      rig.ringMat.opacity = isSel ? 0.65 + Math.sin(t * 4) * 0.2 : isHov ? 0.42 : 0.14;
      rig.spot.intensity = isSel ? 2.6 + Math.sin(t * 3) * 0.35 : isHov ? 1.8 : 0.75;
    }

    // Update live CRT attract-mode screens at ~15 fps (super light on CPU/GPU)
    this.screenTimer += dt;
    if (this.screenTimer >= 0.066) {
      this.screenTimer = 0;
      for (const rig of this.rigs) {
        drawCabinetScreen(rig, t, rig.meta.id === this.selectedId);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.ro.disconnect();
    this.io.disconnect();
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
