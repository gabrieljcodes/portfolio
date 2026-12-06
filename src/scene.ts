import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

type Palette = Record<'line1' | 'line2' | 'ground' | 'sunTop' | 'sunBot' | 'skyTop' | 'skyMid' | 'horizon', string>;

const PALETTES: Record<'synth' | 'vapor', Palette> = {
  synth: { line1: '#ff2bd6', line2: '#00f0ff', ground: '#07000f', sunTop: '#ffe66d', sunBot: '#ff2b8a', skyTop: '#030008', skyMid: '#1e0638', horizon: '#ff2d95' },
  vapor: { line1: '#ff9de2', line2: '#7afcff', ground: '#140726', sunTop: '#fffb96', sunBot: '#ff71ce', skyTop: '#1a0b3a', skyMid: '#6b3fa0', horizon: '#ffb3e6' },
};

const NOISE = /* glsl */ `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

function createPalmTree(rimColor: string): THREE.Group {
  const tree = new THREE.Group();
  const darkMat = new THREE.MeshBasicMaterial({ color: '#090016' });
  const rimMat = new THREE.LineBasicMaterial({ color: rimColor, transparent: true, opacity: 0.42 });

  // Segmented slightly curved trunk
  const segs = 7;
  let x = 0, y = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const h = 0.68;
    const rBot = 0.16 * (1 - t * 0.48);
    const rTop = 0.16 * (1 - (t + 1 / segs) * 0.48);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 6), darkMat);
    const lean = t * 0.24;
    seg.position.set(x, y + h * 0.5, 0);
    seg.rotation.z = -lean;
    tree.add(seg);
    x += Math.sin(lean) * h * 0.92;
    y += Math.cos(lean) * h * 0.92;
  }

  // Crown of arched fronds
  const crown = new THREE.Group();
  crown.position.set(x, y, 0);
  const frondShape = new THREE.Shape();
  frondShape.moveTo(0, 0);
  frondShape.quadraticCurveTo(0.85, 0.42, 1.95, -0.35);
  frondShape.quadraticCurveTo(0.95, 0.05, 0, -0.08);
  const frondGeo = new THREE.ShapeGeometry(frondShape, 6);
  const frondEdges = new THREE.EdgesGeometry(frondGeo);

  const fronds = 7;
  for (let i = 0; i < fronds; i++) {
    const holder = new THREE.Group();
    const angle = (i / fronds) * Math.PI * 2 + (i % 2) * 0.2;
    holder.rotation.y = angle;
    holder.rotation.z = -0.1 + (i % 3) * 0.12;
    const mesh = new THREE.Mesh(frondGeo, darkMat);
    mesh.material.side = THREE.DoubleSide;
    const edge = new THREE.LineSegments(frondEdges, rimMat);
    holder.add(mesh, edge);
    crown.add(holder);
  }
  tree.add(crown);
  return tree;
}

export class RetroScene {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private terrainU: Record<string, THREE.IUniform>;
  private sunU: Record<string, THREE.IUniform>;
  private skyU: Record<string, THREE.IUniform>;
  private sun: THREE.Mesh;
  private glow: THREE.Mesh;
  private stars: THREE.Points;
  private shapes: THREE.Object3D[] = [];
  private palms: { obj: THREE.Group; baseZ: number }[] = [];
  private target: Record<keyof Palette, THREE.Color>;
  private mouse = new THREE.Vector2();
  private smooth = new THREE.Vector2();
  private scroll = 0;
  private travel = 0;
  private speed = 7;
  private boost = 0;
  private overdrive = false;
  level = 0; // audio level 0..1, set externally
  frozen = false;

  constructor(canvas: HTMLCanvasElement) {
    const mobile = matchMedia('(max-width: 760px)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.5));
    this.renderer.setSize(innerWidth, innerHeight);

    this.camera = new THREE.PerspectiveCamera(mobile ? 75 : 62, innerWidth / innerHeight, 0.1, 1000);
    this.camera.position.set(0, 1.6, 8);

    const p = PALETTES.synth;
    const col = (k: keyof Palette) => new THREE.Color(p[k]);
    this.target = Object.fromEntries(Object.keys(p).map((k) => [k, col(k as keyof Palette)])) as Record<keyof Palette, THREE.Color>;

    /* ---------- SKY ---------- */
    this.skyU = { uTop: { value: col('skyTop') }, uMid: { value: col('skyMid') }, uHorizon: { value: col('horizon') }, uGround: { value: col('ground') } };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(500, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 uTop, uMid, uHorizon, uGround; varying vec3 vDir;
          void main(){ float y = vDir.y;
            vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.14, y));
            c = mix(c, uTop, smoothstep(0.12, 0.55, y));
            c = mix(uGround, c, smoothstep(-0.02, 0.005, y));
            gl_FragColor = vec4(c, 1.0); }`,
      }),
    );
    this.scene.add(sky);

    /* ---------- STARS ---------- */
    const n = 1400, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.45;
      const r = 420;
      pos.set([Math.cos(th) * Math.cos(ph) * r, Math.sin(ph) * r + 10, Math.sin(th) * Math.cos(ph) * r], i * 3);
      seed[i] = Math.random();
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.stars = new THREE.Points(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPx: { value: this.renderer.getPixelRatio() } },
      vertexShader: `attribute float seed; uniform float uTime, uPx; varying float vA;
        void main(){ vA = 0.35 + 0.65 * abs(sin(uTime * (0.6 + seed * 2.0) + seed * 40.0));
          vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (1.0 + seed * 2.2) * uPx; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0, 0.85, 1.0), vA * smoothstep(0.5, 0.0, d)); }`,
    }));
    this.scene.add(this.stars);

    /* ---------- SUN ---------- */
    this.sunU = { uTime: { value: 0 }, uTop: { value: col('sunTop') }, uBot: { value: col('sunBot') }, uLevel: { value: 0 } };
    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: this.sunU,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime, uLevel; uniform vec3 uTop, uBot; varying vec2 vUv;
          void main(){
            vec2 p = vUv * 2.0 - 1.0; float d = length(p);
            float a = smoothstep(1.0, 0.985, d);
            float y = vUv.y;
            vec3 c = mix(uBot, uTop, smoothstep(0.15, 0.85, y));
            float lim = 0.58;
            if (y < lim) {
              float s = fract(y * 11.0 + uTime * 0.35);
              float th = mix(0.62, 0.06, y / lim);
              a *= smoothstep(th - 0.03, th + 0.03, s);
            }
            gl_FragColor = vec4(c * (1.25 + uLevel * 0.6), a);
          }`,
      }),
    );
    this.sun.scale.setScalar(52);
    this.sun.position.set(0, 9, -150);
    this.scene.add(this.sun);

    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCol: this.sunU.uBot },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 uCol; varying vec2 vUv; void main(){ float d = length(vUv * 2.0 - 1.0); float g = pow(max(0.0, 1.0 - d), 2.6); gl_FragColor = vec4(uCol * g * 0.9, 1.0); }`,
      }),
    );
    this.glow.scale.setScalar(150);
    this.glow.position.set(0, 9, -155);
    this.scene.add(this.glow);

    /* ---------- TERRAIN ---------- */
    this.terrainU = {
      uTravel: { value: 0 }, uLine1: { value: col('line1') }, uLine2: { value: col('line2') }, uGround: { value: col('ground') },
      uHorizon: { value: col('horizon') }, uSunTop: { value: col('sunTop') }, uLevel: { value: 0 }, uTime: { value: 0 },
    };
    const geo = new THREE.PlaneGeometry(110, 170, mobile ? 110 : 180, mobile ? 170 : 280);
    geo.rotateX(-Math.PI / 2);
    const terrain = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.terrainU,
      vertexShader: `${NOISE}
        uniform float uTravel; varying vec2 vGrid; varying float vH; varying float vDist;
        float height(vec2 q){
          float side = smoothstep(3.2, 11.5, abs(q.x));
          float m = fbm(vec2(q.x * 0.11, q.y * 0.11));
          float ridge = 1.0 - abs(noise(vec2(q.x * 0.05 + 7.0, q.y * 0.05)) * 2.0 - 1.0);
          return side * (m * 7.5 + ridge * ridge * 5.0) * (0.6 + 0.4 * smoothstep(8.0, 30.0, abs(q.x)));
        }
        void main(){
          vec3 p = position;
          vec2 q = vec2(p.x, p.z - uTravel);
          float h = height(q);
          p.y += h;
          vGrid = q; vH = h;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uLine1, uLine2, uGround, uHorizon, uSunTop; uniform float uLevel, uTime;
        varying vec2 vGrid; varying float vH; varying float vDist;
        void main(){
          vec2 g = vGrid / 1.6;
          vec2 w = fwidth(g);
          vec2 gl = abs(fract(g - 0.5) - 0.5) / max(w, 1e-4);
          float line = 1.0 - min(min(gl.x, gl.y), 1.0);
          float t = clamp(vH / 9.0, 0.0, 1.0);
          vec3 lc = mix(uLine1, uLine2, t);
          float road = 1.0 - smoothstep(0.0, 3.0, abs(vGrid.x));
          float edgeGlow = smoothstep(2.9, 2.55, abs(vGrid.x)) * smoothstep(2.1, 2.55, abs(vGrid.x));
          float shimmer = (0.55 + 0.45 * sin(vGrid.y * 2.2 + uTime * 3.0)) * smoothstep(1.6, 0.0, abs(vGrid.x));
          vec3 base = uGround + uLine1 * 0.05 * t + uLine1 * 0.07 * road + uSunTop * shimmer * 0.14 * (1.0 + uLevel * 0.8);
          float pulse = 1.0 + uLevel * 1.4;
          vec3 c = base + lc * line * (1.25 * pulse) + uLine2 * edgeGlow * (0.75 * pulse);
          float fog = smoothstep(18.0, 150.0, vDist);
          c = mix(c, uHorizon * 0.55, fog * 0.92);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    terrain.position.z = -76;
    this.scene.add(terrain);

    /* ---------- PALM TREES FLANKING THE HIGHWAY ---------- */
    const palmCount = mobile ? 8 : 14;
    for (let i = 0; i < palmCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const palm = createPalmTree(side < 0 ? '#ff2bd6' : '#00f0ff');
      const z = -12 - i * (115 / palmCount);
      palm.position.set(side * (4.1 + (i % 3) * 0.55), -0.1, z);
      palm.scale.setScalar(0.85 + (i % 3) * 0.18);
      if (side < 0) palm.scale.x *= -1;
      palm.rotation.y = (i * 0.9) % (Math.PI * 2);
      this.scene.add(palm);
      this.palms.push({ obj: palm, baseZ: z });
    }

    /* ---------- FLOATING WIREFRAMES (vapor relics) ---------- */
    const mk = (g: THREE.BufferGeometry, c: string, x: number, y: number, z: number, s: number) => {
      const m = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.55 }));
      m.position.set(x, y, z); m.scale.setScalar(s); m.userData.base = y;
      this.scene.add(m); this.shapes.push(m);
    };
    mk(new THREE.IcosahedronGeometry(1, 0), '#00f0ff', -26, 22, -80, 3.2);
    mk(new THREE.TorusGeometry(1, 0.35, 8, 18), '#ff2bd6', 30, 26, -95, 3.6);
    mk(new THREE.OctahedronGeometry(1, 0), '#ffe66d', 14, 34, -120, 2.4);

    /* ---------- POST ---------- */
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.12);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    addEventListener('resize', this.onResize);
    addEventListener('pointermove', (e) => {
      this.mouse.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    });
    this.renderer.setAnimationLoop(this.tick);
  }

  setScroll(v: number) { this.scroll = v; }
  kick(amount = 1) { this.boost = Math.min(this.boost + amount, 3.5); }
  setOverdrive(on: boolean) { this.overdrive = on; if (on) this.kick(3); }
  setPaused(paused: boolean) {
    if (paused) this.renderer.setAnimationLoop(null);
    else { this.clock.getDelta(); this.renderer.setAnimationLoop(this.tick); }
  }
  getSpeed() { return this.speed * (this.overdrive ? 2.1 : 1) * (1 + this.boost); }

  setPalette(name: 'synth' | 'vapor') {
    const p = PALETTES[name];
    (Object.keys(p) as (keyof Palette)[]).forEach((k) => this.target[k].set(p[k]));
  }

  private onResize = () => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
  };

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    if (!this.frozen) this.travel += dt * this.getSpeed();
    this.boost += (0 - this.boost) * Math.min(1, dt * 0.9);

    // palette easing (+ rainbow hue shift in overdrive mode)
    const k = Math.min(1, dt * 2.2);
    const lerp = (c: THREE.Color, key: keyof Palette) => c.lerp(this.target[key], k);
    lerp(this.terrainU.uLine1.value, 'line1'); lerp(this.terrainU.uLine2.value, 'line2');
    lerp(this.terrainU.uGround.value, 'ground'); lerp(this.terrainU.uHorizon.value, 'horizon');
    lerp(this.terrainU.uSunTop.value, 'sunTop');
    lerp(this.sunU.uTop.value, 'sunTop'); lerp(this.sunU.uBot.value, 'sunBot');
    lerp(this.skyU.uTop.value, 'skyTop'); lerp(this.skyU.uMid.value, 'skyMid');
    lerp(this.skyU.uHorizon.value, 'horizon'); lerp(this.skyU.uGround.value, 'ground');
    if (this.overdrive) {
      this.terrainU.uLine1.value.setHSL((t * 0.25) % 1, 1, 0.58);
      this.terrainU.uLine2.value.setHSL((t * 0.25 + 0.45) % 1, 1, 0.55);
    }

    this.terrainU.uTravel.value = this.travel;
    this.terrainU.uLevel.value = this.level;
    this.terrainU.uTime.value = t;
    this.sunU.uTime.value = this.frozen ? 0 : t;
    this.sunU.uLevel.value = this.level;
    (this.stars.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

    // recycle palm trees along the highway
    const span = 115;
    for (const p of this.palms) {
      let z = ((p.baseZ + this.travel + 12) % span);
      if (z < 0) z += span;
      p.obj.position.z = z - span + 12;
    }

    // camera: mouse parallax + scroll (sunset as you go down)
    this.smooth.lerp(this.mouse, Math.min(1, dt * 2.5));
    const s = this.scroll;
    this.camera.position.x = this.smooth.x * 1.4;
    this.camera.position.y = 1.6 + s * 2.4 - this.smooth.y * 0.35;
    this.camera.lookAt(this.smooth.x * 3, 4.2 + s * 3.5 - this.smooth.y * 1.2, -60);
    this.camera.rotation.z = -this.smooth.x * 0.03;

    const sunY = 9 - s * 15;
    this.sun.position.y = sunY;
    this.glow.position.y = sunY;
    this.sun.scale.setScalar(52 * (1 + this.level * 0.04));
    this.bloom.strength = (this.overdrive ? 1.15 : 0.8) + this.level * 0.5;

    this.shapes.forEach((m, i) => {
      m.rotation.x = t * (0.1 + i * 0.05) * (this.overdrive ? 2.5 : 1);
      m.rotation.y = t * (0.15 + i * 0.04) * (this.overdrive ? 2.5 : 1);
      m.position.y = m.userData.base + Math.sin(t * 0.5 + i * 2) * 1.5;
    });

    this.composer.render();
  };
}
