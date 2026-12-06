import * as THREE from 'three';

export type PlayerCarRig = {
  group: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  flames: THREE.Mesh[];
  shield: THREE.Mesh;
  underglow: THREE.Mesh;
  taillightMat: THREE.MeshBasicMaterial;
  update: (dt: number, steer: number, speed: number, nitro: boolean, shieldOn: boolean, t: number) => void;
};

/** Sculpted 1980s wedge supercar (DeLorean / Countach / Testarossa hybrid) */
export function createPlayerCar(): PlayerCarRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  // Materials (balanced roughness so chase camera never gets a blinding specular hotspot)
  const paintMat = new THREE.MeshStandardMaterial({
    color: '#1b1130',
    metalness: 0.65,
    roughness: 0.42,
    emissive: '#110524',
    emissiveIntensity: 0.3,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#090412',
    metalness: 0.45,
    roughness: 0.6,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#081830',
    metalness: 0.5,
    roughness: 0.38,
    emissive: '#002c40',
    emissiveIntensity: 0.35,
  });
  const cyanNeon = new THREE.MeshBasicMaterial({ color: '#00d8e8' });
  const pinkNeon = new THREE.MeshBasicMaterial({ color: '#e626be' });
  const headlightMat = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
  const taillightMat = new THREE.MeshBasicMaterial({ color: '#ff2468' });

  // 1. Sculpted wedge lower chassis (extruded side profile -> centered on X)
  // Coordinates in side profile: X = along length (-Z forward), Y = height
  const chassisShape = new THREE.Shape();
  chassisShape.moveTo(-2.15, 0.28); // nose tip
  chassisShape.lineTo(-1.85, 0.56); // front hood lip
  chassisShape.lineTo(-0.75, 0.72); // hood base of windshield
  chassisShape.lineTo(1.85, 0.78);  // rear deck
  chassisShape.lineTo(2.08, 0.72);  // tail top
  chassisShape.lineTo(2.12, 0.30);  // rear bumper bottom
  chassisShape.lineTo(1.65, 0.22);  // diffuser underbody
  chassisShape.lineTo(-1.75, 0.22); // front splitter
  chassisShape.closePath();

  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  chassisGeo.translate(0, 0, -0.88);
  // Rotate so -X (nose) points along -Z (forward)
  chassisGeo.rotateY(-Math.PI / 2);
  const chassis = new THREE.Mesh(chassisGeo, paintMat);
  body.add(chassis);

  // Subtle cyan wireframe accent along chassis silhouette
  const chassisEdge = new THREE.LineSegments(
    new THREE.EdgesGeometry(chassisGeo, 28),
    new THREE.LineBasicMaterial({ color: '#ff2bd6', transparent: true, opacity: 0.42 }),
  );
  body.add(chassisEdge);

  // 2. Sculpted tapered greenhouse / cabin canopy
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.85, 0.70);
  cabinShape.lineTo(-0.12, 1.16);
  cabinShape.lineTo(0.88, 1.14);
  cabinShape.lineTo(1.78, 0.76);
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.32,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  cabinGeo.translate(0, 0, -0.66);
  cabinGeo.rotateY(-Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  body.add(cabin);

  const cabinEdge = new THREE.LineSegments(
    new THREE.EdgesGeometry(cabinGeo, 24),
    new THREE.LineBasicMaterial({ color: '#00f0ff', transparent: true, opacity: 0.65 }),
  );
  body.add(cabinEdge);

  // 3. Iconic DeLorean / Countach rear window louvers
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const louver = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.035, 0.14), darkTrimMat);
    louver.position.set(0, 1.11 - t * 0.30, 0.92 + t * 0.78);
    louver.rotation.x = 0.24;
    body.add(louver);
  }

  // 4. Wide Countach-style rear spoiler + neon endplates
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.065, 0.38), paintMat);
  wing.position.set(0, 1.18, 1.88);
  wing.rotation.x = 0.08;
  body.add(wing);

  const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.025, 0.03), cyanNeon);
  wingEdge.position.set(0, 1.21, 2.06);
  body.add(wingEdge);

  for (const sx of [-0.66, 0.66]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.22), darkTrimMat);
    strut.position.set(sx, 0.96, 1.84);
    body.add(strut);
  }
  for (const sx of [-1.03, 1.03]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.44), darkTrimMat);
    plate.position.set(sx, 1.16, 1.88);
    body.add(plate);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.42), pinkNeon);
    trim.position.set(sx, 1.26, 1.88);
    body.add(trim);
  }

  // 5. Testarossa side neon strakes
  for (const sx of [-0.95, 0.95]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 2.35), cyanNeon);
    skirt.position.set(sx, 0.27, 0.02);
    body.add(skirt);
    for (let i = 0; i < 3; i++) {
      const strake = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.028, 0.85), darkTrimMat);
      strake.position.set(sx, 0.44 + i * 0.075, 0.65);
      body.add(strake);
    }
  }

  // 6. Full-width retro segmented neon taillight bar (signature view from behind!)
  const tailBacking = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 0.08), darkTrimMat);
  tailBacking.position.set(0, 0.56, 2.13);
  body.add(tailBacking);

  const mainTailBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.075, 0.05), taillightMat);
  mainTailBar.position.set(0, 0.60, 2.16);
  body.add(mainTailBar);

  const lowerTailBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.035, 0.05), pinkNeon);
  lowerTailBar.position.set(0, 0.50, 2.16);
  body.add(lowerTailBar);

  // Rear glowing license plate ("GJ-84")
  const plateGlow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.04), cyanNeon);
  plateGlow.position.set(0, 0.36, 2.15);
  body.add(plateGlow);

  // 7. Front headlights & splitter glow
  for (const sx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.08), headlightMat);
    hl.position.set(sx, 0.51, -2.14);
    body.add(hl);
  }
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.03, 0.06), cyanNeon);
  frontLip.position.set(0, 0.24, -2.16);
  body.add(frontLip);

  // 8. Dual exhausts + animated nitro afterburner flames
  const flames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.11, 0.85, 8);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.42);
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#00f0ff',
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (const sx of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 10), darkTrimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx, 0.29, 2.12);
    body.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(sx, 0.29, 2.22);
    flame.scale.set(0.7, 0.7, 0.35);
    body.add(flame);
    flames.push(flame);
  }

  // 9. Four spinning 80s deep-dish wheels with glowing cyan rims
  const wheels: THREE.Object3D[] = [];
  const tireGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.32, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.TorusGeometry(0.22, 0.03, 8, 18);
  rimGeo.rotateY(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.33, 6);
  hubGeo.rotateZ(Math.PI / 2);

  const wheelPositions: [number, number, number][] = [
    [-0.95, 0.35, -1.28],
    [0.95, 0.35, -1.28],
    [-0.98, 0.37, 1.24],
    [0.98, 0.37, 1.24],
  ];
  for (const [wx, wy, wz] of wheelPositions) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(tireGeo, darkTrimMat);
    const hub = new THREE.Mesh(hubGeo, paintMat);
    const rim = new THREE.Mesh(rimGeo, cyanNeon);
    rim.position.x = wx < 0 ? -0.16 : 0.16;
    wGroup.add(tire, hub, rim);
    group.add(wGroup);
    wheels.push(wGroup);
  }

  // 10. Cyan neon underglow pool on the road
  const underglowGeo = new THREE.PlaneGeometry(2.8, 5.2);
  underglowGeo.rotateX(-Math.PI / 2);
  const underglow = new THREE.Mesh(
    underglowGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color('#00f0ff') } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying vec2 vUv;
        void main(){
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p * vec2(1.0, 0.9));
          float g = pow(max(0.0, 1.0 - d), 2.8) * 0.38;
          gl_FragColor = vec4(uColor * g, g);
        }`,
    }),
  );
  underglow.position.y = 0.04;
  group.add(underglow);

  // 11. Energy shield bubble (shown when shield power-up is active)
  const shield = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.55, 1),
    new THREE.MeshBasicMaterial({
      color: '#05ffa1',
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
    }),
  );
  shield.scale.set(0.65, 0.48, 1.08);
  shield.position.y = 0.72;
  shield.visible = false;
  group.add(shield);

  let nitroBlend = 0;
  const colNormal = new THREE.Color('#ff2bd6');
  const colNitro = new THREE.Color('#00f0ff');
  const colBlend = new THREE.Color();

  return {
    group,
    body,
    wheels,
    flames,
    shield,
    underglow,
    taillightMat,
    update(dt, steer, speed, nitro, shieldOn, t) {
      // Smoothly blend nitro visual intensity so exhaust/hover/underglow never flicker
      nitroBlend += ((nitro ? 1 : 0) - nitroBlend) * Math.min(1, dt * 10);

      // Body roll, yaw, and subtle engine hover bounce
      body.rotation.z += (-steer * 0.14 - body.rotation.z) * Math.min(1, dt * 11);
      body.rotation.y += (-steer * 0.11 - body.rotation.y) * Math.min(1, dt * 10);
      body.position.y = Math.sin(t * 28) * 0.008 + nitroBlend * 0.03;
      body.rotation.x += (nitroBlend * 0.045 - body.rotation.x) * Math.min(1, dt * 8);

      // Spin wheels
      const spin = dt * speed * 0.45;
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].rotation.x -= spin;
        if (i < 2) wheels[i].rotation.y = -steer * 0.25;
      }

      // Afterburner flames
      const flicker = 0.88 + Math.sin(t * 52) * 0.18;
      const baseLen = 0.35 + Math.min(0.4, speed * 0.006);
      const fLen = (baseLen + (1.85 - baseLen) * nitroBlend) * flicker;
      const fRad = 0.65 + 0.6 * nitroBlend;
      colBlend.copy(colNormal).lerp(colNitro, nitroBlend);
      for (const f of flames) {
        f.scale.set(fRad, fRad, fLen);
        (f.material as THREE.MeshBasicMaterial).color.copy(colBlend);
      }
      (underglow.material as THREE.ShaderMaterial).uniforms.uColor.value.copy(colBlend);

      shield.visible = shieldOn;
      if (shieldOn) {
        shield.rotation.y = t * 1.1;
        shield.rotation.x = Math.sin(t * 2) * 0.15;
      }
    },
  };
}

/** Rival 80s retro cruiser obstacle (high-contrast silhouette for crisp readability) */
export function createRivalCar(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({
    color: '#1e1038',
    metalness: 0.45,
    roughness: 0.5,
    emissive: '#100622',
    emissiveIntensity: 0.4,
  });
  const accent = new THREE.MeshBasicMaterial({ color: accentHex });
  const tail = new THREE.MeshBasicMaterial({ color: '#ff2855' });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 3.85), dark);
  base.position.y = 0.52;
  g.add(base);

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.46, 2.0), dark);
  top.position.set(0, 1.02, 0.15);
  g.add(top);

  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.80, 0.64, 3.88)),
    new THREE.LineBasicMaterial({ color: accentHex }),
  );
  edge.position.y = 0.52;
  g.add(edge);

  const topEdge = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.44, 0.48, 2.02)),
    new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 }),
  );
  topEdge.position.set(0, 1.02, 0.15);
  g.add(topEdge);

  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 0.08), tail);
  tailBar.position.set(0, 0.58, 1.96);
  g.add(tailBar);

  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.09, 0.12), accent);
  roofStripe.position.set(0, 1.26, 1.08);
  g.add(roofStripe);

  // Ground lane warning shadow/glow for instant lane recognition
  const padGeo = new THREE.PlaneGeometry(2.15, 4.3);
  padGeo.rotateX(-Math.PI / 2);
  const pad = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.16, depthWrite: false }));
  pad.position.y = 0.03;
  g.add(pad);

  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  wGeo.rotateZ(Math.PI / 2);
  const wMat = new THREE.MeshBasicMaterial({ color: '#06020d' });
  for (const [x, z] of [[-0.88, -1.15], [0.88, -1.15], [-0.88, 1.15], [0.88, 1.15]]) {
    const w = new THREE.Mesh(wGeo, wMat);
    w.position.set(x, 0.32, z);
    g.add(w);
  }
  return g;
}

/** Laser barrier gate obstacle */
export function createLaserBarrier(): THREE.Group {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: '#221040', metalness: 0.5, roughness: 0.45 });
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ff2b7a' });
  const warnMat = new THREE.MeshBasicMaterial({ color: '#ffe66d' });

  for (const sx of [-1.25, 1.25]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.75, 0.24), postMat);
    post.position.set(sx, 0.88, 0);
    g.add(post);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.32), warnMat);
    cap.position.set(sx, 1.80, 0);
    g.add(cap);
  }
  for (const y of [0.46, 0.96, 1.46]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.12, 0.12), beamMat);
    beam.position.set(0, y, 0);
    g.add(beam);
  }
  const warnGeo = new THREE.PlaneGeometry(2.55, 1.2);
  warnGeo.rotateX(-Math.PI / 2);
  const warnPad = new THREE.Mesh(warnGeo, new THREE.MeshBasicMaterial({ color: '#ff2b7a', transparent: true, opacity: 0.22, depthWrite: false }));
  warnPad.position.y = 0.03;
  g.add(warnPad);
  return g;
}
