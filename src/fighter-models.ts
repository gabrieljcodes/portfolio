import * as THREE from 'three';
import { getFighterSpec, type FighterId, type FighterState } from '../shared/fighter-sim';

export type FighterRig = {
  root: THREE.Group;
  applyState: (state: FighterState, t: number, dt: number) => void;
  dispose: () => void;
};

type PaletteSet = {
  suit: string;
  trim: string;
  skin: string;
  glove: string;
  accent: string;
  pants: string;
  scaleX: number;
  scaleY: number;
};

function getFighterLook(id: FighterId, altTint: boolean): PaletteSet {
  if (id === 'ryuji') {
    return {
      suit: altTint ? '#1e293b' : '#e2e8f0',
      trim: altTint ? '#38bdf8' : '#e11d48',
      skin: '#e7b999',
      glove: altTint ? '#0284c7' : '#dc2626',
      accent: altTint ? '#38bdf8' : '#f43f5e',
      pants: altTint ? '#0f172a' : '#cbd5e1',
      scaleX: 1.0,
      scaleY: 1.0,
    };
  }
  if (id === 'kira') {
    return {
      suit: altTint ? '#172554' : '#311b52',
      trim: altTint ? '#22d3ee' : '#e879f9',
      skin: '#e9c2a6',
      glove: altTint ? '#06b6d4' : '#c026d3',
      accent: altTint ? '#22d3ee' : '#e879f9',
      pants: '#110a24',
      scaleX: 0.9,
      scaleY: 0.96,
    };
  }
  if (id === 'titan') {
    return {
      suit: altTint ? '#334155' : '#422006',
      trim: altTint ? '#38bdf8' : '#f59e0b',
      skin: '#78716c',
      glove: altTint ? '#0284c7' : '#d97706',
      accent: altTint ? '#38bdf8' : '#f59e0b',
      pants: '#1c1917',
      scaleX: 1.24,
      scaleY: 1.12,
    };
  }
  // zerok (Shadow Ronin)
  return {
    suit: altTint ? '#1e1b4b' : '#18181b',
    trim: altTint ? '#fbbf24' : '#f43f5e',
    skin: '#d6b296',
    glove: altTint ? '#d97706' : '#be123c',
    accent: altTint ? '#fbbf24' : '#f43f5e',
    pants: '#09090b',
    scaleX: 0.98,
    scaleY: 1.04,
  };
}

export function createFighterRig(fighterId: FighterId, altTint = false): FighterRig {
  const look = getFighterLook(fighterId, altTint);
  const root = new THREE.Group();
  const bodyRoot = new THREE.Group();
  bodyRoot.scale.set(look.scaleX, look.scaleY, look.scaleX);
  root.add(bodyRoot);

  const suitMat = new THREE.MeshStandardMaterial({ color: look.suit, roughness: 0.55, metalness: 0.18 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: look.pants, roughness: 0.62, metalness: 0.12 });
  const skinMat = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.6 });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: look.glove,
    emissive: look.glove,
    emissiveIntensity: 0.18,
    roughness: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: look.trim,
    emissive: look.trim,
    emissiveIntensity: 0.32,
    roughness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5 });

  // Ground shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.68, 20),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.42 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Super-ready floor ring
  const superRingMat = new THREE.MeshBasicMaterial({
    color: look.accent,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const superRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.88, 28), superRingMat);
  superRing.rotation.x = -Math.PI / 2;
  superRing.position.y = 0.03;
  root.add(superRing);

  // Hips (pelvis center at y = 0.92)
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  bodyRoot.add(hips);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.32), pantsMat);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.36), trimMat);
  belt.position.y = 0.08;
  hips.add(pelvis, belt);

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.34), suitMat);
  chest.position.y = 0.28;
  torso.add(chest);

  // Distinct chest/shoulder details per fighter
  if (fighterId === 'titan') {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), trimMat);
    core.rotation.z = Math.PI / 2;
    core.position.set(0.28, 0.34, 0);
    torso.add(core);
    for (const sz of [-0.34, 0.34]) {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.24), trimMat);
      pauldron.position.set(0, 0.5, sz);
      torso.add(pauldron);
    }
  } else if (fighterId === 'ryuji') {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.14), trimMat);
    lapel.position.set(0.27, 0.28, 0);
    torso.add(lapel);
  } else if (fighterId === 'zerok') {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.14, 8), trimMat);
    collar.position.y = 0.56;
    torso.add(collar);
  }

  // Head + Fighter Signature Headgear
  const head = new THREE.Group();
  head.position.y = 0.64;
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.3), fighterId === 'titan' ? suitMat : skinMat);
  skull.position.y = 0.14;
  head.add(skull);

  const clothTail = new THREE.Group();
  clothTail.position.set(-0.18, 0.22, 0);
  head.add(clothTail);

  if (fighterId === 'ryuji') {
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.32), darkMat);
    hair.position.y = 0.32;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.075, 0.33), trimMat);
    band.position.y = 0.23;
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.08), trimMat);
    ribbon.position.set(-0.22, -0.02, 0);
    clothTail.add(ribbon);
    head.add(hair, band);
  } else if (fighterId === 'kira') {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.28), trimMat);
    visor.position.set(0.14, 0.18, 0);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.14, 0.33), darkMat);
    hair.position.y = 0.3;
    const scarf1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.07, 0.07), trimMat);
    scarf1.position.set(-0.28, -0.14, 0.07);
    const scarf2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.07), trimMat);
    scarf2.position.set(-0.24, -0.18, -0.07);
    clothTail.add(scarf1, scarf2);
    head.add(visor, hair);
  } else if (fighterId === 'titan') {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.26), trimMat);
    visor.position.set(0.14, 0.16, 0);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.1), trimMat);
    crest.position.y = 0.34;
    head.add(visor, crest);
  } else {
    // Zero-K conical ronin kasa hat + glowing eye slit
    const kasa = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.22, 12), darkMat);
    kasa.position.y = 0.36;
    const kasaRim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.024, 8, 20), trimMat);
    kasaRim.rotation.x = Math.PI / 2;
    kasaRim.position.y = 0.26;
    const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.2), trimMat);
    eyeSlit.position.set(0.15, 0.16, 0);
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, 0.42), darkMat);
    cape.position.set(-0.24, -0.45, 0);
    clothTail.add(cape);
    head.add(kasa, kasaRim, eyeSlit);
  }

  // Helper to construct articulated arm (front/back along Z)
  const makeArm = (zOff: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.48, zOff);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.34, 0.17), fighterId === 'ryuji' ? skinMat : suitMat);
    upper.position.y = -0.15;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.15), fighterId === 'ryuji' ? skinMat : suitMat);
    fore.position.y = -0.14;
    const glove = new THREE.Mesh(
      new THREE.BoxGeometry(fighterId === 'titan' ? 0.26 : 0.2, 0.2, fighterId === 'titan' ? 0.24 : 0.19),
      gloveMat,
    );
    glove.position.y = -0.32;
    elbow.add(fore, glove);
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow, glove };
  };

  // Helper to construct articulated leg
  const makeLeg = (zOff: number) => {
    const hipJ = new THREE.Group();
    hipJ.position.set(0, -0.06, zOff);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.2), pantsMat);
    thigh.position.y = -0.22;
    hipJ.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.18), pantsMat);
    shin.position.y = -0.21;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), darkMat);
    boot.position.set(0.06, -0.44, 0);
    knee.add(shin, boot);
    hipJ.add(knee);
    hips.add(hipJ);
    return { hipJ, knee };
  };

  const armFront = makeArm(0.24);  // Lead arm (closer to camera when facing right)
  const armBack = makeArm(-0.24);
  const legFront = makeLeg(0.14);
  const legBack = makeLeg(-0.14);

  // Translucent blue guard shield shown when blocking
  const guardMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const guardShield = new THREE.Mesh(new THREE.CircleGeometry(0.82, 6), guardMat);
  guardShield.rotation.y = Math.PI / 2;
  guardShield.position.set(0.68, 1.15, 0);
  bodyRoot.add(guardShield);

  let smoothX = 0;
  let smoothY = 0;
  let firstSync = true;

  const applyState = (state: FighterState, t: number, dt: number) => {
    if (firstSync) {
      smoothX = state.x;
      smoothY = state.y;
      firstSync = false;
    } else {
      const k = Math.min(1, dt * 22);
      smoothX += (state.x - smoothX) * k;
      smoothY += (state.y - smoothY) * k;
    }

    root.position.set(smoothX, smoothY, 0);
    // Keep shadow planted on the floor even during jumps!
    shadow.position.y = 0.02 - smoothY;
    shadow.scale.setScalar(Math.max(0.45, 1 - smoothY * 0.12));
    superRing.position.y = 0.03 - smoothY;
    superRingMat.opacity = state.superMeter >= 100 ? 0.35 + Math.sin(t * 7) * 0.18 : 0;

    // Face right (+X) when facing === 1, left (-X) when facing === -1
    bodyRoot.rotation.y = state.facing === 1 ? 0 : Math.PI;
    bodyRoot.rotation.z = 0;

    // Flutter headband / scarf / cape
    clothTail.rotation.z = Math.sin(t * 9 + state.slot * 2) * 0.18 - Math.abs(state.vx) * 0.03;

    // Reset neutral base
    hips.position.y = 0.92;
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    armFront.shoulder.rotation.set(0, 0, 0);
    armFront.elbow.rotation.set(0, 0, 0);
    armBack.shoulder.rotation.set(0, 0, 0);
    armBack.elbow.rotation.set(0, 0, 0);
    legFront.hipJ.rotation.set(0, 0, 0);
    legFront.knee.rotation.set(0, 0, 0);
    legBack.hipJ.rotation.set(0, 0, 0);
    legBack.knee.rotation.set(0, 0, 0);

    const p = state.actionDur > 0 ? Math.min(1, state.actionTick / state.actionDur) : 0;
    const hitFlash = state.action === 'hitstun' && state.actionTick < 6;
    suitMat.emissive.set(hitFlash ? '#f43f5e' : '#000000');
    suitMat.emissiveIntensity = hitFlash ? 0.55 : 0;

    guardMat.opacity = state.action === 'blockstun' ? 0.52 : state.blocking ? 0.14 : 0;

    switch (state.action) {
      case 'idle': {
        const b = Math.sin(t * 6.5 + state.slot) * 0.035;
        hips.position.y = 0.89 + b;
        torso.rotation.z = -0.08;
        armFront.shoulder.rotation.z = 0.72;
        armFront.elbow.rotation.z = 1.45;
        armBack.shoulder.rotation.z = 0.45;
        armBack.elbow.rotation.z = 1.65;
        legFront.hipJ.rotation.z = 0.25;
        legFront.knee.rotation.z = -0.35;
        legBack.hipJ.rotation.z = -0.28;
        legBack.knee.rotation.z = -0.25;
        break;
      }
      case 'walk': {
        const cyc = Math.sin(t * 14);
        hips.position.y = 0.88 + Math.abs(cyc) * 0.05;
        torso.rotation.z = -0.14;
        legFront.hipJ.rotation.z = cyc * 0.55;
        legFront.knee.rotation.z = -Math.max(0, -cyc * 0.6) - 0.18;
        legBack.hipJ.rotation.z = -cyc * 0.55;
        legBack.knee.rotation.z = -Math.max(0, cyc * 0.6) - 0.18;
        armFront.shoulder.rotation.z = 0.75 - cyc * 0.25;
        armFront.elbow.rotation.z = 1.45;
        armBack.shoulder.rotation.z = 0.45 + cyc * 0.25;
        armBack.elbow.rotation.z = 1.55;
        break;
      }
      case 'crouch': {
        hips.position.y = 0.58;
        torso.rotation.z = -0.24;
        armFront.shoulder.rotation.z = 1.05;
        armFront.elbow.rotation.z = 1.75;
        armBack.shoulder.rotation.z = 0.85;
        armBack.elbow.rotation.z = 1.8;
        legFront.hipJ.rotation.z = 0.95;
        legFront.knee.rotation.z = -1.45;
        legBack.hipJ.rotation.z = 0.7;
        legBack.knee.rotation.z = -1.45;
        break;
      }
      case 'jump': {
        hips.position.y = 0.96;
        torso.rotation.z = -0.18;
        armFront.shoulder.rotation.z = 1.1;
        armFront.elbow.rotation.z = 1.2;
        armBack.shoulder.rotation.z = -0.4;
        armBack.elbow.rotation.z = 1.2;
        legFront.hipJ.rotation.z = 0.85;
        legFront.knee.rotation.z = -1.2;
        legBack.hipJ.rotation.z = -0.35;
        legBack.knee.rotation.z = -0.7;
        break;
      }
      case 'punch': {
        const snap = p < 0.35 ? p / 0.35 : p < 0.62 ? 1 : (1 - p) / 0.38;
        hips.position.y = 0.88;
        torso.rotation.y = -snap * 0.45;
        torso.rotation.z = -0.16 * snap;
        armFront.shoulder.rotation.z = 0.65 + snap * 0.95;
        armFront.elbow.rotation.z = 1.45 * (1 - snap * 0.92);
        armBack.shoulder.rotation.z = 0.3 - snap * 0.55;
        armBack.elbow.rotation.z = 1.65;
        legFront.hipJ.rotation.z = 0.38;
        legFront.knee.rotation.z = -0.42;
        legBack.hipJ.rotation.z = -0.45;
        break;
      }
      case 'kick': {
        const snap = p < 0.32 ? p / 0.32 : p < 0.58 ? 1 : (1 - p) / 0.42;
        hips.position.y = 0.93;
        torso.rotation.z = 0.36 * snap;
        torso.rotation.y = 0.35 * snap;
        legFront.hipJ.rotation.z = 0.25 + snap * 1.45;
        legFront.knee.rotation.z = -0.35 * (1 - snap);
        legBack.hipJ.rotation.z = -0.2;
        armFront.shoulder.rotation.z = 0.4 - snap * 0.6;
        armFront.elbow.rotation.z = 1.2;
        armBack.shoulder.rotation.z = 0.9;
        armBack.elbow.rotation.z = 1.4;
        break;
      }
      case 'special': {
        // Iconic two-handed Hadouken charge -> forward thrust!
        const thrust = p < 0.36 ? 0 : p < 0.72 ? 1 : (1 - p) / 0.28;
        hips.position.y = 0.84;
        torso.rotation.z = thrust > 0 ? -0.25 : 0.14;
        armFront.shoulder.rotation.z = thrust > 0 ? 1.58 : -0.35;
        armFront.elbow.rotation.z = thrust > 0 ? 0.1 : 1.5;
        armBack.shoulder.rotation.z = thrust > 0 ? 1.55 : -0.42;
        armBack.elbow.rotation.z = thrust > 0 ? 0.12 : 1.5;
        legFront.hipJ.rotation.z = 0.48;
        legFront.knee.rotation.z = -0.58;
        legBack.hipJ.rotation.z = -0.52;
        break;
      }
      case 'blockstun': {
        hips.position.y = 0.82;
        torso.rotation.z = 0.16;
        armFront.shoulder.rotation.z = 1.15;
        armFront.elbow.rotation.z = 1.7;
        armBack.shoulder.rotation.z = 1.05;
        armBack.elbow.rotation.z = 1.75;
        legFront.hipJ.rotation.z = 0.35;
        legBack.hipJ.rotation.z = -0.35;
        break;
      }
      case 'hitstun': {
        hips.position.y = 0.88;
        torso.rotation.z = 0.42;
        head.rotation.z = 0.28;
        armFront.shoulder.rotation.z = -0.45;
        armBack.shoulder.rotation.z = -0.65;
        legFront.hipJ.rotation.z = -0.2;
        break;
      }
      case 'ko': {
        hips.position.y = 0.26;
        bodyRoot.rotation.z = Math.PI * 0.48;
        armFront.shoulder.rotation.z = -0.3;
        armBack.shoulder.rotation.z = 0.4;
        break;
      }
      case 'win': {
        hips.position.y = 0.94 + Math.sin(t * 5) * 0.04;
        armFront.shoulder.rotation.z = 2.65;
        armFront.elbow.rotation.z = 0.25;
        armBack.shoulder.rotation.z = 0.5;
        armBack.elbow.rotation.z = 1.4;
        break;
      }
    }
  };

  return {
    root,
    applyState,
    dispose: () => {
      suitMat.dispose();
      pantsMat.dispose();
      skinMat.dispose();
      gloveMat.dispose();
      trimMat.dispose();
      darkMat.dispose();
      guardMat.dispose();
      superRingMat.dispose();
    },
  };
}

/** Sculpted 3D signature projectile for each fighter */
export function createProjectileMesh(fighterId: FighterId, isSuper: boolean): THREE.Group {
  const spec = getFighterSpec(fighterId);
  const g = new THREE.Group();
  const s = isSuper ? 1.55 : 1.0;

  const coreMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const outerMat = new THREE.MeshBasicMaterial({
    color: spec.accent,
    transparent: true,
    opacity: 0.82,
  });

  if (fighterId === 'kira') {
    // Spinning 4-blade neon shuriken
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.16 * s, 0.12 * s), outerMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.16 * s, 0.95 * s, 0.12 * s), outerMat);
    const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * s, 0), coreMat);
    g.add(b1, b2, hub);
  } else if (fighterId === 'zerok') {
    // Sweeping crescent energy wave
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.5 * s, 0.12 * s, 8, 16, Math.PI * 1.15), outerMat);
    arc.rotation.z = -Math.PI * 0.57;
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.06 * s, 8, 16, Math.PI), coreMat);
    inner.rotation.z = -Math.PI * 0.5;
    g.add(arc, inner);
  } else {
    // Ryuji Hadou Wave / Titan Seismic Orb
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.28 * s, 14, 10), coreMat);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.46 * s, 14, 10), outerMat);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.55 * s, 0.055 * s, 8, 20),
      new THREE.MeshBasicMaterial({ color: spec.accent2, transparent: true, opacity: 0.8 }),
    );
    ring.rotation.y = Math.PI / 2;
    g.add(core, halo, ring);
  }

  return g;
}
