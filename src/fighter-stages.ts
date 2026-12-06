import * as THREE from 'three';
import type { StageId } from '../shared/fighter-sim';

export type StageRig = {
  group: THREE.Group;
  bgColor: string;
  fogColor: string;
  update: (t: number) => void;
};

function makeBillboardTexture(title: string, jp: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0e0a1d';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = '700 28px monospace';
  ctx.fillText(jp, 256, 56);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 italic 48px sans-serif';
  ctx.fillText(title, 256, 118);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildFightStage(stageId: StageId): StageRig {
  const group = new THREE.Group();
  let updater: (t: number) => void = () => {};

  if (stageId === 'dojo') {
    // ================= STAGE 2: SUNSET DOJO '84 =================
    const bgColor = '#1c0f24';
    const fogColor = '#25132d';

    // Polished dark cedar dojo floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.5, 6.5),
      new THREE.MeshStandardMaterial({ color: '#2b1815', roughness: 0.45, metalness: 0.12 }),
    );
    floor.position.set(0, -0.25, 0);
    group.add(floor);

    // Subtle wooden plank lines + golden fighting line
    const plankMat = new THREE.MeshBasicMaterial({ color: '#45241e' });
    for (let x = -9; x <= 9; x += 1.5) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 6.4), plankMat);
      p.position.set(x, 0.01, 0);
      group.add(p);
    }
    const edgeTrim = new THREE.Mesh(
      new THREE.BoxGeometry(16.2, 0.05, 0.08),
      new THREE.MeshBasicMaterial({ color: '#d97706' }),
    );
    edgeTrim.position.set(0, 0.01, 1.9);
    group.add(edgeTrim);

    // Warm sunset sun disc (soft, non-blinding)
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(4.8, 32),
      new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.72 }),
    );
    sun.position.set(0, 5.2, -16);
    group.add(sun);

    // Distant misty mountains
    const mMat = new THREE.MeshBasicMaterial({ color: '#1b0d24' });
    for (const [mx, mh, mw] of [[-8, 5, 11], [0, 3.8, 12], [8.5, 5.4, 11]]) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(mw * 0.5, mh, 4), mMat);
      m.position.set(mx, mh * 0.4, -12.5);
      m.rotation.y = Math.PI * 0.25;
      group.add(m);
    }

    // Iconic 3D Crimson Torii Gate behind the fighting deck
    const toriiMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.5 });
    const darkCapMat = new THREE.MeshStandardMaterial({ color: '#1e1b24', roughness: 0.6 });
    for (const sx of [-3.4, 3.4]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 6.2, 12), toriiMat);
      col.position.set(sx, 3.1, -4.4);
      group.add(col);
    }
    const beamLow = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.32, 0.32), toriiMat);
    beamLow.position.set(0, 5.0, -4.4);
    const beamTop = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.42, 0.46), toriiMat);
    beamTop.position.set(0, 6.1, -4.4);
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.16, 0.54), darkCapMat);
    capTop.position.set(0, 6.38, -4.4);
    group.add(beamLow, beamTop, capTop);

    // Swaying warm paper lanterns
    const lanterns: THREE.Group[] = [];
    const lantMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
    for (const lx of [-5.8, -2.0, 2.0, 5.8]) {
      const lg = new THREE.Group();
      lg.position.set(lx, 4.9, -3.5);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), lantMat);
      bulb.scale.set(0.85, 1.25, 0.85);
      bulb.position.y = -0.5;
      lg.add(bulb);
      group.add(lg);
      lanterns.push(lg);
    }

    updater = (t) => {
      lanterns.forEach((l, i) => {
        l.rotation.z = Math.sin(t * 2.1 + i * 1.4) * 0.1;
      });
    };
    return { group, bgColor, fogColor, update: updater };
  }

  if (stageId === 'orbital') {
    // ================= STAGE 3: ORBITAL ARENA =================
    const bgColor = '#070814';
    const fogColor = '#0a0b1d';

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(19.5, 0.55, 6.2),
      new THREE.MeshStandardMaterial({ color: '#181d33', roughness: 0.38, metalness: 0.55 }),
    );
    deck.position.set(0, -0.28, 0);
    group.add(deck);

    const stripMat = new THREE.MeshBasicMaterial({ color: '#8b5cf6', transparent: true, opacity: 0.65 });
    for (const sz of [-2.4, 2.2]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.04, 0.08), stripMat);
      strip.position.set(0, 0.01, sz);
      group.add(strip);
    }

    // Starfield
    const sPos = new Float32Array(220 * 3);
    for (let i = 0; i < 220; i++) {
      sPos[i * 3] = (Math.random() - 0.5) * 44;
      sPos[i * 3 + 1] = -2 + Math.random() * 20;
      sPos[i * 3 + 2] = -14 - Math.random() * 14;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    group.add(new THREE.Points(sGeo, new THREE.PointsMaterial({ color: '#cbd5e1', size: 0.14 })));

    // Curved alien planet rising behind the orbital ring
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(7.5, 28, 20),
      new THREE.MeshStandardMaterial({ color: '#2e1065', emissive: '#4c1d95', emissiveIntensity: 0.35, roughness: 0.7 }),
    );
    planet.position.set(0, -2.6, -15.5);
    group.add(planet);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(9.6, 0.14, 10, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45 }),
    );
    ring.position.set(0, -1.5, -15.5);
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.25;
    group.add(ring);

    updater = (t) => {
      planet.rotation.y = t * 0.05;
      ring.rotation.z = t * 0.08;
    };
    return { group, bgColor, fogColor, update: updater };
  }

  // ================= STAGE 1: NEO-TOKYO ROOFTOP =================
  const bgColor = '#0c0a1d';
  const fogColor = '#120e29';

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(20, 0.6, 6.8),
    new THREE.MeshStandardMaterial({ color: '#1b1e30', roughness: 0.55, metalness: 0.3 }),
  );
  roof.position.set(0, -0.3, 0);
  group.add(roof);

  // Subtle floor fighting grid & boundary markings
  const lineMat = new THREE.MeshBasicMaterial({ color: '#334155', transparent: true, opacity: 0.6 });
  for (let x = -8; x <= 8; x += 2) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 5.4), lineMat);
    l.position.set(x, 0.01, 0);
    group.add(l);
  }
  const boundMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.65 });
  for (const bx of [-7.6, 7.6]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 5.2), boundMat);
    b.position.set(bx, 0.015, 0);
    group.add(b);
  }

  // Rooftop safety railing behind fighters
  const railMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.4 });
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.07, 0.07), railMat);
  topRail.position.set(0, 1.05, -2.6);
  group.add(topRail);
  for (let x = -8; x <= 8; x += 2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.05, 0.07), railMat);
    post.position.set(x, 0.52, -2.6);
    group.add(post);
  }

  // Layered cyberpunk skyline skyscrapers with subtle lit windows
  const bldgMat = new THREE.MeshStandardMaterial({ color: '#101226', roughness: 0.8 });
  const winColors = ['#38bdf8', '#f43f5e', '#f59e0b', '#a855f7'];
  const towers: [number, number, number, number][] = [
    [-12, 9.5, 2.8, -10], [-8.5, 12.5, 2.6, -11.5], [-5.2, 8.2, 2.4, -9.5],
    [-1.8, 13.5, 3.0, -13], [2.2, 10.5, 2.6, -11], [5.8, 14.0, 2.8, -12.5],
    [9.4, 9.0, 2.6, -10], [12.6, 11.5, 2.8, -11.5],
  ];
  towers.forEach(([tx, th, tw, tz], idx) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th, 2.4), bldgMat);
    b.position.set(tx, th * 0.5 - 2.2, tz);
    group.add(b);
    const wMat = new THREE.MeshBasicMaterial({ color: winColors[idx % winColors.length], transparent: true, opacity: 0.55 });
    for (let r = 0; r < 4; r++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.72, 0.14, 0.04), wMat);
      strip.position.set(tx, 1.8 + r * 1.45, tz + 1.22);
      group.add(strip);
    }
  });

  // Glowing skyline billboard
  const billboard = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.6),
    new THREE.MeshBasicMaterial({ map: makeBillboardTexture("CYBER FIGHTER '84", 'ネオ東京 · 格闘', '#38bdf8') }),
  );
  billboard.position.set(0, 5.2, -8.5);
  group.add(billboard);

  // Sweeping twilight searchlight beam
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(1.6, 14, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.08, side: THREE.DoubleSide }),
  );
  beam.position.set(-4, 6, -9);
  group.add(beam);

  updater = (t) => {
    beam.rotation.z = Math.sin(t * 0.55) * 0.42;
  };

  return { group, bgColor, fogColor, update: updater };
}
