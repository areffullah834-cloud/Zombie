import * as THREE from 'three';
import { WeaponDef } from '../types/game';
import { getWeaponMaterials, WeaponMaterialSet } from './weaponTextures';

export interface BuiltWeapon3D {
  group: THREE.Group;
  muzzleOffset: THREE.Vector3; // local tip in weapon group coordinates (barrel aims along -Z)
  slideGroup?: THREE.Group; // recoils backward (+Z) on fire
  magGroup?: THREE.Group; // drops slightly during reload
  spinGroup?: THREE.Group; // rotates continuously (revolver/energy core/plasma coils)
}

/**
 * Helper: Extrudes a 2D side-profile shape drawn in (x=forward toward -Z? We map shape X -> -Z forward!)
 * Convention for profiles:
 *   shape x > 0 = forward toward muzzle (-Z)
 *   shape x < 0 = backward toward buttstock (+Z)
 *   shape y > 0 = up (+Y)
 * After rotating Y by +PI/2: local +X maps to -Z! Wait: let's verify Three.js rotateY(+PI/2):
 *   x' = x*cos(+90) + z*sin(+90) = +z
 *   z' = -x*sin(+90) + z*cos(+90) = -x
 * So shape +X maps EXACTLY to -Z (forward barrel direction), and shape thickness Z maps cleanly along X centered at 0!
 */
function extrudeSideProfile(
  pts: Array<[number, number]>,
  width: number,
  bevel: number,
  mat: THREE.Material,
  bevelSegs = 2
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: 8,
  });
  geo.translate(0, 0, -(width - bevel * 2) * 0.5);
  geo.rotateY(Math.PI / 2); // +shapeX -> -Z forward!
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Rounded contoured curved grip extending downward-backward from (0,0) */
function makeErgonomicGrip(
  topZ: number,
  topY: number,
  height: number,
  depth: number,
  width: number,
  rake: number,
  mat: THREE.Material,
  bevel = 0.007
): THREE.Mesh {
  const b = depth * 0.5;
  const dx = rake * height;
  const pts: Array<[number, number]> = [
    [-b * 0.85, 0],
    [b * 0.85, 0],
    [b * 0.65 - dx * 0.35, -height * 0.32],
    [b * 0.72 - dx * 0.65, -height * 0.55],
    [b * 0.58 - dx * 0.92, -height * 0.86],
    [b * 0.35 - dx, -height],
    [-b * 1.18 - dx, -height],
    [-b * 1.0 - dx * 0.68, -height * 0.68],
    [-b * 1.05 - dx * 0.32, -height * 0.32],
  ];
  const m = extrudeSideProfile(pts, width, bevel, mat, 3);
  m.position.set(0, topY, topZ);
  return m;
}

/** Curved trigger guard loop + contoured trigger blade */
function makeTriggerAssembly(zFront: number, yTop: number, length: number, mat: THREE.Material, trigMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, yTop, -zFront),
    new THREE.Vector3(0, yTop - 0.044, -zFront + length * 0.14),
    new THREE.Vector3(0, yTop - 0.046, -zFront + length * 0.82),
    new THREE.Vector3(0, yTop, -zFront + length),
  ]);
  const guard = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0055, 8, false), mat);
  g.add(guard);

  const trigCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, yTop - 0.002, -zFront + length * 0.58),
    new THREE.Vector3(0, yTop - 0.018, -zFront + length * 0.44),
    new THREE.Vector3(0, yTop - 0.032, -zFront + length * 0.56),
  ]);
  const trigger = new THREE.Mesh(new THREE.TubeGeometry(trigCurve, 8, 0.0038, 6, false), trigMat);
  g.add(trigger);
  return g;
}

/** Turned stepped LatheGeometry barrel aligned along -Z starting at z=0 and ending at z=-length */
function makeLathedBarrel(
  length: number,
  radiusBase: number,
  radiusTip: number,
  mat: THREE.Material,
  muzzleStyle: 'plain' | 'brake' | 'suppressor' | 'flash_hider' | 'heavy_brake' | 'flare' | 'crown' = 'plain',
  fluted = false,
  accentMat?: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(radiusBase * 1.25, 0),
    new THREE.Vector2(radiusBase * 1.18, length * 0.16),
    new THREE.Vector2(radiusBase, length * 0.2),
    new THREE.Vector2(radiusTip * 1.04, length * 0.86),
    new THREE.Vector2(radiusTip, length),
    new THREE.Vector2(radiusTip * 0.58, length), // recessed hollow bore!
    new THREE.Vector2(radiusTip * 0.52, length * 0.9),
    new THREE.Vector2(0.001, length * 0.9),
  ];
  const barrelGeo = new THREE.LatheGeometry(pts, fluted ? 12 : 16);
  barrelGeo.rotateX(-Math.PI / 2); // Lathe +Y -> -Z forward!
  const barrel = new THREE.Mesh(barrelGeo, mat);
  barrel.castShadow = true;
  g.add(barrel);

  // Subtle fluted grooves along sniper/marksman barrels
  if (fluted) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(radiusTip * 0.18, radiusTip * 0.18, length * 0.68, 6), mat);
      rib.rotation.x = Math.PI / 2;
      rib.position.set(Math.cos(a) * radiusBase * 0.86, Math.sin(a) * radiusBase * 0.86, -length * 0.52);
      g.add(rib);
    }
  }

  if (muzzleStyle === 'suppressor') {
    const supPts: THREE.Vector2[] = [
      new THREE.Vector2(radiusTip * 0.6, length - 0.025),
      new THREE.Vector2(radiusTip * 1.75, length - 0.02),
      new THREE.Vector2(radiusTip * 1.82, length + 0.14),
      new THREE.Vector2(radiusTip * 1.7, length + 0.165),
      new THREE.Vector2(radiusTip * 0.72, length + 0.165),
      new THREE.Vector2(radiusTip * 0.62, length + 0.12),
    ];
    const sg = new THREE.LatheGeometry(supPts, 18);
    sg.rotateX(-Math.PI / 2);
    const sup = new THREE.Mesh(sg, mat);
    sup.castShadow = true;
    g.add(sup);
    // Machined knurl rings on suppressor
    for (const rOff of [0.02, 0.08, 0.13]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radiusTip * 1.82, 0.0022, 6, 18), mat);
      ring.position.z = -(length + rOff);
      g.add(ring);
    }
  } else if (muzzleStyle === 'brake' || muzzleStyle === 'heavy_brake') {
    const bw = muzzleStyle === 'heavy_brake' ? radiusTip * 2.5 : radiusTip * 1.75;
    const bl = muzzleStyle === 'heavy_brake' ? 0.105 : 0.062;
    const brakePts: Array<[number, number]> = [
      [0, -bw * 0.42],
      [bl, -bw * 0.42],
      [bl, bw * 0.42],
      [0, bw * 0.42],
    ];
    const brake = extrudeSideProfile(brakePts, bw * 1.35, 0.004, mat);
    brake.position.z = -(length + bl * 0.1);
    g.add(brake);
    // Side compensator ports
    const portMat = new THREE.MeshBasicMaterial({ color: '#090b0f' });
    for (const side of [-1, 1]) {
      for (let p = 0; p < (muzzleStyle === 'heavy_brake' ? 2 : 1); p++) {
        const port = new THREE.Mesh(new THREE.CylinderGeometry(bw * 0.18, bw * 0.18, bw * 0.4, 8), portMat);
        port.rotation.z = Math.PI / 2;
        port.position.set(side * bw * 0.55, 0, -(length + 0.022 + p * 0.04));
        g.add(port);
      }
    }
  } else if (muzzleStyle === 'flash_hider') {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(radiusTip * 0.22, radiusTip * 0.28, 0.046, 6), mat);
      prong.rotation.x = Math.PI / 2;
      prong.position.set(Math.cos(a) * radiusTip * 0.95, Math.sin(a) * radiusTip * 0.95, -(length + 0.015));
      g.add(prong);
    }
  } else if (muzzleStyle === 'flare') {
    const flPts: THREE.Vector2[] = [
      new THREE.Vector2(radiusTip * 0.7, length - 0.01),
      new THREE.Vector2(radiusTip * 1.4, length),
      new THREE.Vector2(radiusTip * 2.25, length + 0.068),
      new THREE.Vector2(radiusTip * 1.85, length + 0.072),
      new THREE.Vector2(radiusTip * 0.9, length + 0.02),
    ];
    const fg = new THREE.LatheGeometry(flPts, 18);
    fg.rotateX(-Math.PI / 2);
    g.add(new THREE.Mesh(fg, mat));
    if (accentMat) {
      const glow = new THREE.Mesh(new THREE.TorusGeometry(radiusTip * 1.85, 0.004, 8, 18), accentMat);
      glow.position.z = -(length + 0.066);
      g.add(glow);
    }
  } else if (muzzleStyle === 'crown' && accentMat) {
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radiusTip * (1.28 + i * 0.08), 0.004, 8, 18), accentMat);
      ring.position.z = -(length - 0.03 + i * 0.028);
      g.add(ring);
    }
  }

  return g;
}

/** Machined Picatinny rail strip along top (-Z) */
function makePicatinnyRail(zStart: number, length: number, y: number, width: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = extrudeSideProfile(
    [
      [0, 0],
      [length, 0],
      [length, 0.008],
      [0, 0.008],
    ],
    width,
    0.0018,
    mat,
    1
  );
  base.position.set(0, y, -zStart);
  g.add(base);

  const teeth = Math.max(3, Math.floor(length / 0.026));
  const toothGeo = new THREE.CylinderGeometry(0.0035, 0.0045, width * 0.96, 4);
  toothGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < teeth; i++) {
    const t = new THREE.Mesh(toothGeo, mat);
    t.position.set(0, y + 0.01, -(zStart + 0.014 + i * (length / teeth)));
    g.add(t);
  }
  return g;
}

/** Detailed optic scope (sniper, red-dot reflex, holographic, or integrated bullpup optic) */
function makeOptic(kind: 'none' | 'reflex' | 'holo' | 'acog' | 'scope' | 'heavy_scope', mats: WeaponMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'none') return g;

  if (kind === 'reflex') {
    const base = extrudeSideProfile(
      [
        [-0.03, 0],
        [0.032, 0],
        [0.032, 0.014],
        [-0.03, 0.014],
      ],
      0.034,
      0.003,
      mats.metal
    );
    g.add(base);
    const hoodCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.018, 0.012, 0),
      new THREE.Vector3(-0.019, 0.044, 0),
      new THREE.Vector3(0, 0.048, 0),
      new THREE.Vector3(0.019, 0.044, 0),
      new THREE.Vector3(0.018, 0.012, 0),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(hoodCurve, 12, 0.0032, 6, false), mats.metal));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.03), mats.lens);
    glass.position.set(0, 0.03, 0);
    g.add(glass);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 6), mats.accent);
    dot.position.set(0, 0.03, 0.002);
    g.add(dot);
    return g;
  }

  if (kind === 'holo') {
    const frame = extrudeSideProfile(
      [
        [-0.042, 0],
        [0.042, 0],
        [0.038, 0.046],
        [-0.032, 0.046],
      ],
      0.044,
      0.004,
      mats.metal
    );
    g.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.028), mats.lens);
    glass.position.set(0, 0.028, -0.028);
    g.add(glass);
    const ret = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.001, 6, 12), mats.accent);
    ret.position.set(0, 0.028, -0.026);
    g.add(ret);
    return g;
  }

  // Turned scope bodies (acog, scope, heavy_scope)
  const len = kind === 'heavy_scope' ? 0.34 : kind === 'scope' ? 0.27 : 0.14;
  const rRear = kind === 'acog' ? 0.02 : 0.021;
  const rMid = kind === 'acog' ? 0.017 : 0.016;
  const rFront = kind === 'heavy_scope' ? 0.034 : kind === 'scope' ? 0.028 : 0.022;

  const sPts: THREE.Vector2[] = [
    new THREE.Vector2(rRear * 0.65, -len * 0.45),
    new THREE.Vector2(rRear, -len * 0.45),
    new THREE.Vector2(rRear, -len * 0.25),
    new THREE.Vector2(rMid, -len * 0.18),
    new THREE.Vector2(rMid, len * 0.2),
    new THREE.Vector2(rFront, len * 0.35),
    new THREE.Vector2(rFront, len * 0.55),
    new THREE.Vector2(rFront * 0.72, len * 0.55),
    new THREE.Vector2(rFront * 0.72, len * 0.45),
  ];
  const sg = new THREE.LatheGeometry(sPts, 18);
  sg.rotateX(-Math.PI / 2);
  const scopeBody = new THREE.Mesh(sg, mats.metal);
  scopeBody.position.y = 0.044;
  scopeBody.castShadow = true;
  g.add(scopeBody);

  // Tinted glass objective & ocular lenses
  const fLens = new THREE.Mesh(new THREE.CircleGeometry(rFront * 0.76, 16), mats.lens);
  fLens.position.set(0, 0.044, -len * 0.5);
  fLens.rotation.y = Math.PI;
  g.add(fLens);
  const rLens = new THREE.Mesh(new THREE.CircleGeometry(rRear * 0.7, 16), mats.lens);
  rLens.position.set(0, 0.044, len * 0.43);
  g.add(rLens);

  // Scope mount rings & elevation/windage turrets
  for (const rz of [-len * 0.16, len * 0.18]) {
    const mount = extrudeSideProfile(
      [
        [-0.015, 0],
        [0.015, 0],
        [0.012, 0.042],
        [-0.012, 0.042],
      ],
      0.032,
      0.003,
      mats.rubber
    );
    mount.position.z = rz;
    g.add(mount);
  }
  const topTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.022, 12), mats.polymer);
  topTurret.position.set(0, 0.068, 0);
  g.add(topTurret);
  const sideTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.02, 12), mats.polymer);
  sideTurret.rotation.z = Math.PI / 2;
  sideTurret.position.set(0.024, 0.044, 0);
  g.add(sideTurret);

  return g;
}

/** Curved banana, straight box, extended SMG, or drum magazine */
function makeMagazine(kind: 'curved' | 'straight' | 'drum' | 'heavy_box' | 'dual_drum' | 'tube_cell', mats: WeaponMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'curved') {
    const pts: Array<[number, number]> = [
      [-0.036, 0.01],
      [0.032, 0.01],
      [0.056, -0.09],
      [0.095, -0.195],
      [0.032, -0.215],
      [-0.006, -0.1],
    ];
    g.add(extrudeSideProfile(pts, 0.03, 0.004, mats.metal, 2));
  } else if (kind === 'straight') {
    const pts: Array<[number, number]> = [
      [-0.024, 0.01],
      [0.024, 0.01],
      [0.036, -0.165],
      [-0.012, -0.17],
    ];
    g.add(extrudeSideProfile(pts, 0.026, 0.0035, mats.metal, 2));
  } else if (kind === 'heavy_box') {
    const pts: Array<[number, number]> = [
      [-0.052, 0.01],
      [0.056, 0.01],
      [0.052, -0.155],
      [-0.048, -0.155],
    ];
    g.add(extrudeSideProfile(pts, 0.09, 0.008, mats.polymer, 2));
    // Visible brass ammo belt feeding up into receiver
    for (let i = 0; i < 4; i++) {
      const round = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.0055, 0.046, 8), mats.brass);
      round.rotation.x = Math.PI / 2;
      round.position.set(-0.048, 0.01 + i * 0.013, 0);
      g.add(round);
    }
  } else if (kind === 'drum' || kind === 'dual_drum') {
    const sides = kind === 'dual_drum' ? [-0.068, 0.068] : [0];
    for (const sx of sides) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.062, 20), mats.polymer);
      drum.rotation.x = Math.PI / 2;
      drum.position.set(sx, -0.095, 0);
      drum.castShadow = true;
      g.add(drum);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.068, 12), mats.metal);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(sx, -0.095, 0);
      g.add(hub);
    }
    const neck = extrudeSideProfile(
      [
        [-0.028, 0.015],
        [0.028, 0.015],
        [0.026, -0.045],
        [-0.026, -0.045],
      ],
      0.036,
      0.004,
      mats.metal
    );
    g.add(neck);
  } else if (kind === 'tube_cell') {
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.145, 16), mats.accent);
    cell.position.set(0, -0.075, 0);
    g.add(cell);
    for (const ry of [-0.02, -0.075, -0.13]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 16), mats.metal);
      band.rotation.x = Math.PI / 2;
      band.position.y = ry;
      g.add(band);
    }
  }
  return g;
}

/** Realistic rifle buttstock profiles (extending +Z backward from zStart) */
function makeStock(kind: 'tactical' | 'wood' | 'skeleton' | 'collapsible' | 'heavy_sniper' | 'bullpup_butt', zStart: number, mats: WeaponMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'wood') {
    const pts: Array<[number, number]> = [
      [0, 0.015],
      [-0.02, -0.042],
      [-0.25, -0.105],
      [-0.265, -0.088],
      [-0.255, 0.018],
      [-0.14, 0.018],
    ];
    const s = extrudeSideProfile(pts, 0.038, 0.007, mats.wood, 3);
    s.position.z = zStart;
    g.add(s);
    const pad = extrudeSideProfile(
      [
        [-0.255, -0.105],
        [-0.275, -0.105],
        [-0.278, 0.018],
        [-0.255, 0.018],
      ],
      0.04,
      0.004,
      mats.rubber
    );
    pad.position.z = zStart;
    g.add(pad);
  } else if (kind === 'tactical' || kind === 'heavy_sniper') {
    const bufLen = kind === 'heavy_sniper' ? 0.27 : 0.23;
    const pts: Array<[number, number]> = [
      [0, 0.016],
      [-0.055, -0.012],
      [-bufLen, -0.015],
      [-bufLen - 0.018, -0.125],
      [-bufLen + 0.032, -0.125],
      [-bufLen + 0.055, -0.048],
      [-0.085, -0.025],
      [0, -0.028],
    ];
    const stock = extrudeSideProfile(pts, kind === 'heavy_sniper' ? 0.046 : 0.038, 0.006, kind === 'heavy_sniper' ? mats.primary : mats.polymer, 2);
    stock.position.z = zStart;
    g.add(stock);
    // Adjustable cheek rest
    const cheek = extrudeSideProfile(
      [
        [-0.06, 0.018],
        [-bufLen + 0.02, 0.018],
        [-bufLen + 0.02, 0.042],
        [-0.075, 0.034],
      ],
      0.042,
      0.005,
      mats.rubber
    );
    cheek.position.z = zStart;
    g.add(cheek);
  } else if (kind === 'skeleton' || kind === 'collapsible') {
    const len = kind === 'collapsible' ? 0.19 : 0.22;
    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, len, 10), mats.metal);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(0, 0.004, zStart + len * 0.5);
    g.add(topRail);
    const botRail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len * 0.9, 8), mats.metal);
    botRail.rotation.x = Math.PI / 2;
    botRail.rotation.x += 0.22;
    botRail.position.set(0, -0.048, zStart + len * 0.45);
    g.add(botRail);
    const pad = extrudeSideProfile(
      [
        [-len, -0.105],
        [-len - 0.022, -0.105],
        [-len - 0.022, 0.016],
        [-len, 0.016],
      ],
      0.038,
      0.005,
      mats.rubber
    );
    pad.position.z = zStart;
    g.add(pad);
  } else {
    const pad = extrudeSideProfile(
      [
        [0, -0.115],
        [-0.026, -0.11],
        [-0.026, 0.026],
        [0, 0.028],
      ],
      0.044,
      0.006,
      mats.rubber
    );
    pad.position.z = zStart;
    g.add(pad);
  }
  return g;
}

/** Build a realistic Pistol / Hand Cannon / Revolver */
function buildPistol(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const isDeagle = def.archetype === 'deagle';
  const isRevolver = def.archetype === 'revolver';
  const isSuppressed = def.archetype === 'tac_pistol';
  const isBurst = def.archetype === 'burst_pistol';

  if (isRevolver) {
    // Classic contoured frame + walnut grip + long vented-rib barrel + spinning 6-chamber cylinder
    const framePts: Array<[number, number]> = [
      [-0.06, -0.025],
      [0.085, -0.025],
      [0.085, 0.056],
      [-0.052, 0.056],
      [-0.072, 0.03],
    ];
    group.add(extrudeSideProfile(framePts, 0.034, 0.005, mats.primary));
    // Swept walnut revolver grip
    group.add(makeErgonomicGrip(0.058, -0.012, 0.135, 0.052, 0.034, 0.42, mats.wood, 0.008));
    group.add(makeTriggerAssembly(0.015, -0.024, 0.062, mats.primary, mats.metal));

    // Exposed hammer spur
    const hammerPts: Array<[number, number]> = [
      [-0.06, 0.02],
      [-0.088, 0.066],
      [-0.072, 0.072],
      [-0.042, 0.042],
    ];
    group.add(extrudeSideProfile(hammerPts, 0.009, 0.002, mats.metal));

    // Revolving 6-chamber fluted cylinder
    const spinGroup = new THREE.Group();
    spinGroup.position.set(0, 0.016, -0.028);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.062, 18), mats.primary);
    cyl.rotation.x = Math.PI / 2;
    spinGroup.add(cyl);
    const boreMat = new THREE.MeshBasicMaterial({ color: '#08090c' });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.065, 10), boreMat);
      chamber.rotation.x = Math.PI / 2;
      chamber.position.set(Math.cos(a) * 0.017, Math.sin(a) * 0.017, 0);
      spinGroup.add(chamber);
    }
    group.add(spinGroup);

    // Long vented-rib barrel + under-barrel ejector shroud
    const barrelLen = 0.28;
    const bMesh = makeLathedBarrel(barrelLen, 0.016, 0.014, mats.primary, 'brake');
    bMesh.position.set(0, 0.036, -0.078);
    group.add(bMesh);
    const underlug = extrudeSideProfile(
      [
        [0, 0.0],
        [barrelLen - 0.02, 0.0],
        [barrelLen - 0.028, 0.024],
        [0, 0.024],
      ],
      0.02,
      0.004,
      mats.primary
    );
    underlug.position.set(0, 0.006, -0.078);
    group.add(underlug);
    // Top vented barrel rib
    const rib = extrudeSideProfile(
      [
        [0, 0.052],
        [barrelLen + 0.01, 0.052],
        [barrelLen + 0.01, 0.064],
        [0, 0.064],
      ],
      0.016,
      0.003,
      mats.primary
    );
    rib.position.set(0, 0, -0.078);
    group.add(rib);

    return { group, muzzleOffset: new THREE.Vector3(0, 0.036, -0.39), spinGroup };
  }

  // Semi-auto / Heavy / Auto Pistol
  const len = isDeagle ? 0.31 : isBurst ? 0.25 : 0.22;
  const slideW = isDeagle ? 0.044 : 0.033;
  const slideH = isDeagle ? 0.052 : 0.038;

  // Lower sculpted frame with integrated Picatinny dust cover
  const framePts: Array<[number, number]> = [
    [-0.088, -0.018],
    [len * 0.88, -0.018],
    [len * 0.88, 0.014],
    [-0.082, 0.014],
    [-0.1, -0.006],
  ];
  group.add(extrudeSideProfile(framePts, slideW * 0.9, 0.004, isDeagle ? mats.primary : mats.polymer));
  group.add(makeErgonomicGrip(0.055, -0.01, isDeagle ? 0.145 : 0.125, isDeagle ? 0.058 : 0.048, slideW * 0.92, 0.28, isDeagle ? mats.rubber : mats.polymer));
  group.add(makeTriggerAssembly(0.025, -0.018, 0.068, mats.polymer, mats.metal));

  // Magazine (extended on Burst pistol)
  const magGroup = makeMagazine(isBurst ? 'straight' : 'straight', mats);
  magGroup.scale.set(0.88, isBurst ? 1.15 : 0.68, 0.88);
  magGroup.position.set(0, -0.015, 0.072);
  group.add(magGroup);

  // Reciprocating Slide (animates backward on shot!)
  const slideGroup = new THREE.Group();
  const slidePts: Array<[number, number]> = isDeagle
    ? [
        [-0.092, 0.012],
        [len, 0.012],
        [len, 0.012 + slideH],
        [len - 0.018, 0.012 + slideH + 0.008],
        [-0.085, 0.012 + slideH + 0.008],
        [-0.098, 0.032],
      ]
    : [
        [-0.088, 0.012],
        [len * 0.92, 0.012],
        [len * 0.92, 0.012 + slideH * 0.82],
        [len * 0.86, 0.012 + slideH],
        [-0.082, 0.012 + slideH],
        [-0.094, 0.028],
      ];
  slideGroup.add(extrudeSideProfile(slidePts, slideW, 0.005, mats.primary));
  // Slide cocking serrations
  for (let i = 0; i < 6; i++) {
    const ser = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, slideH * 0.68, 6), mats.rubber);
    ser.position.set(slideW * 0.5, 0.012 + slideH * 0.5, 0.06 - i * 0.011);
    slideGroup.add(ser);
    const serL = ser.clone();
    serL.position.x = -slideW * 0.5;
    slideGroup.add(serL);
  }
  // Glowing iron sights
  const rearSight = extrudeSideProfile(
    [
      [-0.01, 0],
      [0.012, 0],
      [0.012, 0.012],
      [-0.01, 0.012],
    ],
    slideW * 0.72,
    0.002,
    mats.metal
  );
  rearSight.position.set(0, 0.012 + slideH, 0.066);
  slideGroup.add(rearSight);
  const frontDot = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 6, 6), mats.accent);
  frontDot.position.set(0, 0.018 + slideH, -len * 0.86);
  slideGroup.add(frontDot);
  group.add(slideGroup);

  // Barrel & muzzle / suppressor
  const barrel = makeLathedBarrel(
    isDeagle ? 0.14 : 0.1,
    isDeagle ? 0.014 : 0.01,
    isDeagle ? 0.013 : 0.0095,
    mats.barrel,
    isSuppressed ? 'suppressor' : isDeagle ? 'brake' : 'plain'
  );
  barrel.position.set(0, 0.012 + slideH * 0.52, -len * 0.58);
  group.add(barrel);

  // Tactical pistol extras: mini reflex optic & under-barrel laser module
  if (isSuppressed) {
    const optic = makeOptic('reflex', mats);
    optic.scale.setScalar(0.75);
    optic.position.set(0, 0.012 + slideH, 0.015);
    slideGroup.add(optic);
    const laser = extrudeSideProfile(
      [
        [0, 0],
        [0.075, 0],
        [0.075, 0.022],
        [0, 0.022],
      ],
      0.024,
      0.003,
      mats.metal
    );
    laser.position.set(0, -0.036, -0.082);
    group.add(laser);
  }
  // Burst pistol folding front foregrip
  if (isBurst) {
    const fGrip = makeErgonomicGrip(-0.145, -0.012, 0.075, 0.026, 0.024, -0.18, mats.polymer, 0.004);
    group.add(fGrip);
  }

  const tipZ = -(len * 0.58 + (isDeagle ? 0.2 : isSuppressed ? 0.27 : 0.11));
  return { group, muzzleOffset: new THREE.Vector3(0, 0.012 + slideH * 0.52, tipZ), slideGroup, magGroup };
}

/** Build detailed SMG (Vector, MP5, UZI, P90, Compact SMG) */
function buildSMG(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const isVector = def.archetype === 'vector';
  const isP90 = def.archetype === 'p90';
  const isUzi = def.archetype === 'uzi';
  const isMp5 = def.archetype === 'mp5';

  if (isP90) {
    // Sleek futuristic thumbhole bullpup chassis + iconic horizontal 50-rd top magazine!
    const bodyPts: Array<[number, number]> = [
      [-0.24, -0.095],
      [-0.25, 0.025],
      [-0.12, 0.055],
      [0.24, 0.055],
      [0.32, 0.03],
      [0.32, -0.04],
      [0.14, -0.052],
      [0.08, -0.105],
      [-0.02, -0.105],
      [-0.05, -0.045],
      [-0.15, -0.045],
      [-0.18, -0.095],
    ];
    group.add(extrudeSideProfile(bodyPts, 0.056, 0.009, mats.polymer, 3));
    const magGroup = extrudeSideProfile(
      [
        [-0.08, 0.052],
        [0.2, 0.052],
        [0.2, 0.078],
        [-0.08, 0.078],
      ],
      0.048,
      0.006,
      mats.lens
    );
    const magWrap = new THREE.Group();
    magWrap.add(magGroup);
    group.add(magWrap);
    const barrel = makeLathedBarrel(0.14, 0.011, 0.01, mats.barrel, 'flash_hider');
    barrel.position.set(0, 0.01, -0.25);
    group.add(barrel);
    const optic = makeOptic('reflex', mats);
    optic.position.set(0, 0.078, -0.06);
    group.add(optic);
    return { group, muzzleOffset: new THREE.Vector3(0, 0.01, -0.42), magGroup: magWrap };
  }

  // Standard/Tactical SMG silhouettes
  const recPts: Array<[number, number]> = isVector
    ? [
        [-0.14, -0.015],
        [0.06, -0.015],
        [0.16, -0.105],
        [0.25, -0.105],
        [0.28, -0.02],
        [0.28, 0.068],
        [-0.14, 0.068],
      ]
    : isUzi
      ? [
          [-0.14, -0.015],
          [0.18, -0.015],
          [0.18, 0.058],
          [-0.14, 0.058],
        ]
      : [
          [-0.15, -0.018],
          [0.26, -0.018],
          [0.26, 0.062],
          [-0.15, 0.062],
        ];
  group.add(extrudeSideProfile(recPts, isVector ? 0.05 : 0.042, 0.006, mats.primary));
  group.add(makePicatinnyRail(0.06, 0.24, 0.062, 0.032, mats.metal));
  group.add(makeErgonomicGrip(0.07, -0.015, 0.135, 0.048, 0.034, isUzi ? 0.08 : 0.26, mats.rubber));
  group.add(makeTriggerAssembly(0.01, -0.018, 0.072, mats.metal, mats.metal));

  // Magazine
  const magGroup = makeMagazine(isMp5 ? 'curved' : 'straight', mats);
  magGroup.position.set(0, isVector ? -0.065 : -0.018, isUzi ? 0.07 : isVector ? -0.19 : -0.125);
  magGroup.rotation.x = isVector ? -0.16 : 0;
  group.add(magGroup);

  // Stock
  group.add(makeStock(isVector ? 'tactical' : 'collapsible', 0.15, mats));

  // Barrel & suppressor
  const barrelLen = isVector ? 0.16 : isMp5 ? 0.18 : 0.14;
  const barrel = makeLathedBarrel(barrelLen, 0.013, 0.011, mats.barrel, isMp5 || isVector ? 'suppressor' : 'flash_hider');
  barrel.position.set(0, 0.025, isUzi ? -0.16 : -0.22);
  group.add(barrel);

  // Foregrip on Vector/MP5/Compact SMG
  if (!isUzi) {
    const fGrip = makeErgonomicGrip(-0.24, -0.02, 0.095, 0.032, 0.028, 0.08, mats.polymer, 0.005);
    group.add(fGrip);
  }

  // Optic
  if (!isUzi) {
    const optic = makeOptic(isVector ? 'holo' : 'reflex', mats);
    optic.position.set(0, 0.074, 0.0);
    group.add(optic);
  }

  // Reciprocating charging handle
  const slideGroup = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.04, 8), mats.metal);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(-0.03, 0.048, -0.14);
  slideGroup.add(handle);
  group.add(slideGroup);

  const tipZ = -((isUzi ? 0.16 : 0.22) + barrelLen + (isMp5 || isVector ? 0.17 : 0.05));
  return { group, muzzleOffset: new THREE.Vector3(0, 0.025, tipZ), slideGroup, magGroup };
}

/** Build detailed Assault Rifles (AK-47, M4A1, SCAR-H, AUG, FAMAS, Advanced Tactical Rifle) */
function buildAssaultRifle(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const isAk = def.archetype === 'ak47';
  const isBullpup = def.archetype === 'aug' || def.archetype === 'famas';
  const isScar = def.archetype === 'scar';
  const isAdv = def.archetype === 'adv_rifle';

  // Sculpted upper & lower receiver profile
  const recPts: Array<[number, number]> = isBullpup
    ? [
        [-0.28, -0.045],
        [0.24, -0.045],
        [0.34, -0.02],
        [0.34, 0.068],
        [-0.28, 0.068],
      ]
    : [
        [-0.18, -0.022],
        [0.36, -0.022],
        [0.42, 0.005],
        [0.42, 0.07],
        [-0.18, 0.07],
      ];
  group.add(extrudeSideProfile(recPts, isScar ? 0.054 : 0.046, 0.007, isAk ? mats.metal : mats.primary));

  // Handguard / Forend
  if (isAk) {
    const handPts: Array<[number, number]> = [
      [0.14, -0.02],
      [0.42, -0.02],
      [0.41, 0.055],
      [0.14, 0.055],
    ];
    group.add(extrudeSideProfile(handPts, 0.052, 0.008, mats.wood));
    // Signature curved AK gas tube above barrel
    const gasCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.062, -0.16),
      new THREE.Vector3(0, 0.062, -0.44),
      new THREE.Vector3(0, 0.032, -0.52),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(gasCurve, 12, 0.011, 8, false), mats.metal));
  } else {
    group.add(makePicatinnyRail(-0.08, isBullpup ? 0.36 : 0.48, 0.07, 0.034, mats.metal));
    // Side ventilated handguard rails
    const sideRailGeo = makePicatinnyRail(0.18, 0.22, 0, 0.016, mats.metal);
    sideRailGeo.rotation.z = Math.PI / 2;
    sideRailGeo.position.set(0.028, 0.028, 0);
    group.add(sideRailGeo);
    const sideRailL = sideRailGeo.clone();
    sideRailL.rotation.z = -Math.PI / 2;
    sideRailL.position.x = -0.028;
    group.add(sideRailL);
  }

  // Ergonomic grip & trigger guard
  group.add(makeErgonomicGrip(isBullpup ? -0.08 : 0.11, -0.02, 0.14, 0.048, 0.036, 0.28, isAk ? mats.wood : mats.rubber));
  group.add(makeTriggerAssembly(isBullpup ? 0.14 : -0.04, -0.022, 0.082, mats.metal, mats.metal));

  // Angled foregrip
  if (!isAk) {
    const fg = makeErgonomicGrip(isBullpup ? -0.22 : -0.28, -0.028, 0.1, 0.036, 0.028, 0.16, mats.polymer, 0.005);
    group.add(fg);
  }

  // Magazine
  const magGroup = makeMagazine(isAk || def.archetype === 'famas' || isAdv ? 'curved' : 'straight', mats);
  magGroup.position.set(0, isBullpup ? -0.045 : -0.02, isBullpup ? 0.18 : -0.115);
  group.add(magGroup);

  // Stock
  group.add(
    makeStock(
      isAk ? 'wood' : isBullpup ? 'bullpup_butt' : isScar ? 'heavy_sniper' : 'tactical',
      isBullpup ? 0.28 : 0.18,
      mats
    )
  );

  // FAMAS signature raised carry handle
  if (def.archetype === 'famas') {
    const handlePts: Array<[number, number]> = [
      [-0.18, 0.068],
      [-0.14, 0.135],
      [0.24, 0.135],
      [0.28, 0.068],
      [0.22, 0.068],
      [0.19, 0.112],
      [-0.1, 0.112],
      [-0.12, 0.068],
    ];
    group.add(extrudeSideProfile(handlePts, 0.028, 0.005, mats.polymer));
  }

  // Optic
  if (def.archetype === 'aug') {
    const opt = makeOptic('acog', mats);
    opt.position.set(0, 0.078, -0.06);
    group.add(opt);
  } else if (isScar || isAdv) {
    const opt = makeOptic(isScar ? 'acog' : 'holo', mats);
    opt.position.set(0, 0.082, 0.01);
    group.add(opt);
  } else if (def.archetype === 'm4a1') {
    const opt = makeOptic('reflex', mats);
    opt.position.set(0, 0.082, 0.02);
    group.add(opt);
  } else if (isAk) {
    // Classic triangular AK front sight post
    const post = extrudeSideProfile(
      [
        [0, 0],
        [0.03, 0],
        [0.022, 0.056],
        [0.008, 0.056],
      ],
      0.016,
      0.002,
      mats.metal
    );
    post.position.set(0, 0.025, -0.58);
    group.add(post);
  }

  // Barrel & muzzle device
  const bLen = isAk ? 0.34 : isAdv ? 0.3 : 0.32;
  const barrel = makeLathedBarrel(
    bLen,
    0.014,
    0.012,
    mats.barrel,
    isAdv ? 'suppressor' : isScar ? 'brake' : 'flash_hider',
    isScar
  );
  barrel.position.set(0, 0.032, isBullpup ? -0.28 : -0.36);
  group.add(barrel);

  // Reciprocating bolt carrier handle
  const slideGroup = new THREE.Group();
  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.042, 8), mats.metal);
  bolt.rotation.z = Math.PI / 2;
  bolt.position.set(0.032, 0.048, -0.06);
  slideGroup.add(bolt);
  group.add(slideGroup);

  const tipZ = -((isBullpup ? 0.28 : 0.36) + bLen + (isAdv ? 0.17 : 0.06));
  return { group, muzzleOffset: new THREE.Vector3(0, 0.032, tipZ), slideGroup, magGroup };
}

/** Build detailed Shotguns (Pump, Double Barrel, Tactical, Combat, Heavy AA-12) */
function buildShotgun(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const isDouble = def.archetype === 'double_barrel';
  const isHeavy = def.archetype === 'heavy_shotgun';
  const isCombat = def.archetype === 'combat_shotgun';

  if (isDouble) {
    // Side-by-side twin barrels + sculpted walnut coach stock + break-action receiver
    const recPts: Array<[number, number]> = [
      [-0.08, -0.025],
      [0.12, -0.025],
      [0.12, 0.052],
      [-0.08, 0.052],
    ];
    group.add(extrudeSideProfile(recPts, 0.056, 0.007, mats.metal));
    group.add(makeStock('wood', 0.08, mats));
    group.add(makeTriggerAssembly(-0.02, -0.025, 0.072, mats.metal, mats.brass));
    // Sculpted walnut forend
    const fore = extrudeSideProfile(
      [
        [0.12, -0.02],
        [0.36, -0.015],
        [0.35, 0.018],
        [0.12, 0.018],
      ],
      0.056,
      0.008,
      mats.wood
    );
    group.add(fore);

    for (const side of [-0.016, 0.016]) {
      const b = makeLathedBarrel(0.46, 0.016, 0.015, mats.barrel, 'plain');
      b.position.set(side, 0.032, -0.11);
      group.add(b);
    }
    const brassBead = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), mats.brass);
    brassBead.position.set(0, 0.05, -0.56);
    group.add(brassBead);
    return { group, muzzleOffset: new THREE.Vector3(0, 0.032, -0.58) };
  }

  // Heavy AA-12 drum shotgun vs Pump/Tac/Combat
  const recPts: Array<[number, number]> = isHeavy
    ? [
        [-0.26, -0.035],
        [0.32, -0.035],
        [0.36, 0.005],
        [0.36, 0.076],
        [-0.26, 0.076],
      ]
    : [
        [-0.12, -0.022],
        [0.18, -0.022],
        [0.18, 0.062],
        [-0.12, 0.062],
      ];
  group.add(extrudeSideProfile(recPts, isHeavy ? 0.056 : 0.048, 0.007, mats.primary));
  group.add(makeErgonomicGrip(isHeavy ? 0.04 : 0.12, -0.02, 0.135, 0.048, 0.036, 0.28, isHeavy ? mats.polymer : def.finish === 'walnut' ? mats.wood : mats.rubber));
  group.add(makeTriggerAssembly(-0.02, -0.022, 0.072, mats.metal, mats.metal));

  if (!isHeavy) {
    group.add(makeStock(def.finish === 'walnut' ? 'wood' : 'tactical', 0.12, mats));
  } else {
    group.add(makeStock('bullpup_butt', 0.26, mats));
    const magGroup = makeMagazine('drum', mats);
    magGroup.position.set(0, -0.035, -0.14);
    group.add(magGroup);
  }

  // Thick shotgun barrel + magazine tube underneath
  const bLen = isHeavy ? 0.34 : 0.48;
  const barrel = makeLathedBarrel(bLen, 0.02, 0.018, mats.barrel, isCombat ? 'brake' : 'plain');
  barrel.position.set(0, 0.038, isHeavy ? -0.3 : -0.16);
  group.add(barrel);

  // Sliding pump forend (animates backward on shot!)
  const slideGroup = new THREE.Group();
  if (!isHeavy) {
    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, bLen * 0.88, 12), mats.metal);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, 0.0, -(0.16 + bLen * 0.44));
    group.add(magTube);

    const pump = extrudeSideProfile(
      [
        [0.24, -0.025],
        [0.44, -0.025],
        [0.44, 0.015],
        [0.24, 0.015],
      ],
      0.056,
      0.008,
      def.finish === 'walnut' ? mats.wood : mats.rubber,
      3
    );
    slideGroup.add(pump);
  }
  group.add(slideGroup);

  // Combat heat shield / folding over-stock rail
  if (isCombat || isHeavy) {
    group.add(makePicatinnyRail(-0.04, 0.32, 0.072, 0.034, mats.metal));
    const opt = makeOptic('reflex', mats);
    opt.position.set(0, 0.082, 0.0);
    group.add(opt);
  }

  const tipZ = -((isHeavy ? 0.3 : 0.16) + bLen + (isCombat ? 0.07 : 0.02));
  return { group, muzzleOffset: new THREE.Vector3(0, 0.038, tipZ), slideGroup };
}

/** Build detailed Sniper Rifles (Bolt Action, Tactical DMR, Heavy .50 BMG, Precision Rifle) */
function buildSniper(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const isHeavy = def.archetype === 'heavy_sniper';
  const isBolt = def.archetype === 'bolt_sniper';

  const recPts: Array<[number, number]> = [
    [-0.22, -0.025],
    [0.36, -0.025],
    [0.38, 0.005],
    [0.38, 0.068],
    [-0.22, 0.068],
  ];
  group.add(extrudeSideProfile(recPts, isHeavy ? 0.058 : 0.048, 0.007, mats.primary));
  group.add(makePicatinnyRail(-0.1, 0.48, 0.068, 0.034, mats.metal));
  group.add(makeErgonomicGrip(0.14, -0.022, 0.145, 0.05, 0.038, 0.25, mats.rubber));
  group.add(makeTriggerAssembly(-0.02, -0.024, 0.082, mats.metal, mats.metal));
  group.add(makeStock(isHeavy ? 'heavy_sniper' : 'tactical', 0.21, mats));

  // Heavy magazine
  const magGroup = makeMagazine('straight', mats);
  magGroup.scale.set(isHeavy ? 1.25 : 1.0, isHeavy ? 0.85 : 0.92, isHeavy ? 1.45 : 1.0);
  magGroup.position.set(0, -0.024, -0.1);
  group.add(magGroup);

  // Fluted long precision barrel + massive dual-baffle brake or suppressor
  const bLen = isHeavy ? 0.68 : 0.56;
  const barrel = makeLathedBarrel(
    bLen,
    isHeavy ? 0.022 : 0.016,
    isHeavy ? 0.018 : 0.013,
    mats.barrel,
    isHeavy ? 'heavy_brake' : def.archetype === 'tac_sniper' ? 'suppressor' : 'brake',
    true
  );
  barrel.position.set(0, 0.034, -0.34);
  group.add(barrel);

  // High-magnification optical scope
  const optic = makeOptic(isHeavy ? 'heavy_scope' : 'scope', mats);
  optic.position.set(0, 0.072, -0.04);
  group.add(optic);

  // Folded tactical bipod legs under forend
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.2, 8), mats.metal);
    leg.rotation.x = Math.PI / 2 - 0.12;
    leg.position.set(side * 0.036, -0.045, -0.44);
    group.add(leg);
  }

  // Bolt handle (slides back on fire)
  const slideGroup = new THREE.Group();
  if (isBolt || isHeavy) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.048, 8), mats.metal);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.038, 0.042, 0.06);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), mats.rubber);
    knob.position.set(0.064, 0.042, 0.06);
    slideGroup.add(arm, knob);
  }
  group.add(slideGroup);

  const tipZ = -(0.34 + bLen + (isHeavy ? 0.12 : def.archetype === 'tac_sniper' ? 0.17 : 0.07));
  return { group, muzzleOffset: new THREE.Vector3(0, 0.034, tipZ), slideGroup, magGroup };
}

/** Build detailed Machine Guns (LMG M249, HMG MG-42, Compact LMG) */
function buildLMG(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const isHeavy = def.archetype === 'hmg';
  const isCompact = def.archetype === 'compact_lmg';

  const recPts: Array<[number, number]> = [
    [-0.18, -0.032],
    [0.36, -0.032],
    [0.38, 0.01],
    [0.38, 0.088],
    [-0.18, 0.088],
  ];
  group.add(extrudeSideProfile(recPts, isHeavy ? 0.078 : 0.064, 0.008, mats.primary));
  group.add(makePicatinnyRail(-0.08, 0.36, 0.088, 0.04, mats.metal));
  group.add(makeErgonomicGrip(0.14, -0.025, 0.14, 0.052, 0.038, 0.25, mats.rubber));
  group.add(makeTriggerAssembly(-0.02, -0.03, 0.08, mats.metal, mats.metal));
  group.add(makeStock(isCompact ? 'skeleton' : 'heavy_sniper', 0.18, mats));

  // Heavy belt-fed ammo box / drum
  const magGroup = makeMagazine(isCompact ? 'drum' : 'heavy_box', mats);
  magGroup.position.set(0, -0.032, -0.14);
  group.add(magGroup);

  // Heavy perforated barrel jacket + carry handle
  const bLen = isHeavy ? 0.56 : isCompact ? 0.36 : 0.48;
  const barrel = makeLathedBarrel(bLen, 0.022, 0.019, mats.barrel, isHeavy ? 'heavy_brake' : 'flash_hider', isHeavy);
  barrel.position.set(0, 0.038, -0.34);
  group.add(barrel);

  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, bLen * 0.65, 14), mats.metal);
  shroud.rotation.x = Math.PI / 2;
  shroud.position.set(0, 0.038, -(0.34 + bLen * 0.32));
  group.add(shroud);

  // Carry handle arched over receiver
  const chCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.075, -0.18),
    new THREE.Vector3(0.05, 0.125, -0.22),
    new THREE.Vector3(0.05, 0.125, -0.32),
    new THREE.Vector3(0.02, 0.075, -0.35),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(chCurve, 12, 0.009, 8, false), mats.polymer));

  const opt = makeOptic('holo', mats);
  opt.position.set(0, 0.098, 0.02);
  group.add(opt);

  const tipZ = -(0.34 + bLen + (isHeavy ? 0.12 : 0.06));
  return { group, muzzleOffset: new THREE.Vector3(0, 0.038, tipZ), magGroup };
}

/** Build detailed Sci-Fi & Special Weapons (Laser, Plasma, Energy Cannon, Tesla, Cryo, Fire, Photon, Helios, Flame, Freeze, Alien, Experimental) */
function buildSciFiOrSpecial(def: WeaponDef, mats: WeaponMaterialSet): BuiltWeapon3D {
  const group = new THREE.Group();
  const a = def.archetype;
  const isHeavyCannon = a === 'energy_cannon' || a === 'helios_rifle' || a === 'experimental_rifle';
  const isFlame = a === 'flame_blaster' || a === 'freeze_gun';
  const isAlien = a === 'alien_blaster';
  const isTesla = a === 'electric_rifle';
  const isSplitRail = a === 'helios_rifle' || a === 'rail_carbine' || a === 'photon_gun' || a === 'experimental_rifle';

  // Sculpted organic / angled sci-fi chassis
  const recPts: Array<[number, number]> = isAlien
    ? [
        [-0.24, -0.055],
        [-0.14, 0.065],
        [0.08, 0.088],
        [0.32, 0.058],
        [0.44, 0.025],
        [0.38, -0.03],
        [0.14, -0.055],
        [-0.08, -0.035],
      ]
    : [
        [-0.22, -0.03],
        [0.24, -0.03],
        [0.36, 0.0],
        [0.32, 0.078],
        [0.05, 0.092],
        [-0.2, 0.072],
      ];
  group.add(extrudeSideProfile(recPts, isHeavyCannon ? 0.078 : 0.058, 0.01, isAlien ? mats.polymer : mats.primary, 3));
  group.add(makeErgonomicGrip(0.11, -0.025, 0.14, 0.05, 0.038, 0.28, mats.rubber));
  group.add(makeTriggerAssembly(-0.02, -0.028, 0.076, mats.metal, mats.accent));
  group.add(makeStock(isHeavyCannon ? 'heavy_sniper' : 'bullpup_butt', 0.2, mats));

  // Magazine / glowing energy cell
  const magGroup = makeMagazine(isFlame ? 'dual_drum' : 'tube_cell', mats);
  magGroup.position.set(0, -0.035, -0.14);
  group.add(magGroup);

  const spinGroup = new THREE.Group();
  spinGroup.position.set(0, 0.036, -0.34);

  if (isFlame) {
    // Twin pressurized side canisters + braided fuel hoses + flared nozzle cone
    for (const side of [-0.072, 0.072]) {
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.2, 10, 14), a === 'flame_blaster' ? mats.primary : mats.barrel);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(side, -0.018, -0.16);
      group.add(tank);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.004, 8, 16), mats.accent);
      band.position.set(side, -0.018, -0.16);
      group.add(band);

      const hose = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side, -0.018, -0.28),
        new THREE.Vector3(side * 1.15, 0.025, -0.38),
        new THREE.Vector3(side * 0.45, 0.036, -0.48),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(hose, 12, 0.008, 8, false), mats.rubber));
    }
    const nozzle = makeLathedBarrel(0.32, 0.028, 0.026, mats.metal, 'flare', false, mats.accent);
    nozzle.position.set(0, 0.036, -0.26);
    group.add(nozzle);

    // Igniter / cryo crystal tip glow
    const tipCore = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), mats.accent);
    tipCore.position.set(0, 0.036, -0.62);
    group.add(tipCore);

    return { group, muzzleOffset: new THREE.Vector3(0, 0.036, -0.66), magGroup };
  }

  if (isSplitRail) {
    // Twin parallel electromagnetic rails with glowing central accelerator core!
    const railLen = isHeavyCannon ? 0.54 : 0.44;
    for (const ry of [0.014, 0.062]) {
      const railPts: Array<[number, number]> = [
        [0, 0],
        [railLen, 0.006],
        [railLen + 0.03, 0.016],
        [0, 0.022],
      ];
      const r = extrudeSideProfile(railPts, 0.044, 0.006, mats.metal);
      r.position.set(0, ry - 0.01, -0.24);
      group.add(r);
    }
    const coreBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, railLen + 0.02, 12), mats.accent);
    coreBeam.rotation.x = Math.PI / 2;
    coreBeam.position.set(0, 0.036, -(0.24 + railLen * 0.5));
    group.add(coreBeam);

    // Glowing accelerator rings orbiting down the barrel
    for (let i = 0; i < (isHeavyCannon ? 4 : 3); i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0045, 8, 18), mats.accent);
      ring.position.set(0, 0.036, -(0.32 + i * 0.1));
      group.add(ring);
    }
    // Spinning energy gyroscope core
    const gyro = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), mats.accent);
    spinGroup.add(gyro);
    group.add(spinGroup);

    const opt = makeOptic(isHeavyCannon ? 'acog' : 'holo', mats);
    opt.position.set(0, 0.095, -0.02);
    group.add(opt);

    return { group, muzzleOffset: new THREE.Vector3(0, 0.036, -(0.28 + railLen)), spinGroup, magGroup };
  }

  if (isAlien) {
    // Organic ribbed bio-mechanical emitter with glowing emerald singularity core
    for (let i = 0; i < 4; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.048 - i * 0.005, 0.009, 8, 16), mats.primary);
      arch.position.set(0, 0.032, -(0.28 + i * 0.09));
      group.add(arch);
    }
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.036, 1), mats.accent);
    spinGroup.add(orb);
    group.add(spinGroup);
    // Curved xenotech mandibles framing muzzle
    for (const side of [-1, 1]) {
      const tendril = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.035, 0.03, -0.32),
        new THREE.Vector3(side * 0.068, 0.042, -0.48),
        new THREE.Vector3(side * 0.024, 0.035, -0.62),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(tendril, 12, 0.011, 8, false), mats.metal));
    }
    return { group, muzzleOffset: new THREE.Vector3(0, 0.035, -0.65), spinGroup, magGroup };
  }

  // Laser, Plasma, Energy Cannon, Tesla, Ice, Fire Blaster
  const bLen = a === 'energy_cannon' ? 0.46 : 0.36;
  const barrel = makeLathedBarrel(
    bLen,
    a === 'energy_cannon' ? 0.038 : 0.022,
    a === 'energy_cannon' ? 0.032 : 0.018,
    mats.barrel,
    a === 'energy_cannon' ? 'flare' : 'crown',
    isTesla,
    mats.accent
  );
  barrel.position.set(0, 0.038, -0.26);
  group.add(barrel);

  // Glowing containment chamber / cooling fins
  const coilCount = a === 'energy_cannon' ? 5 : isTesla ? 6 : 4;
  for (let i = 0; i < coilCount; i++) {
    const r = a === 'energy_cannon' ? 0.056 : 0.036;
    const coil = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0055, 8, 18), i % 2 === 0 ? mats.accent : mats.brass);
    coil.position.set(0, 0.038, -(0.28 + i * (bLen / coilCount)));
    group.add(coil);
  }
  const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 14), mats.accent);
  spinGroup.position.set(0, 0.04, -0.14);
  spinGroup.add(coreOrb);
  group.add(spinGroup);

  const opt = makeOptic('holo', mats);
  opt.position.set(0, 0.095, -0.02);
  group.add(opt);

  return { group, muzzleOffset: new THREE.Vector3(0, 0.038, -(0.26 + bLen + 0.08)), spinGroup, magGroup };
}

/** Main factory producing a unique, detailed, non-cubic 3D weapon model for any of the 42 weapons */
export function buildDetailedWeapon3D(def: WeaponDef): BuiltWeapon3D {
  const mats = getWeaponMaterials(def.finish, def.accentColor);
  let built: BuiltWeapon3D;
  switch (def.category) {
    case 'pistols':
      built = buildPistol(def, mats);
      break;
    case 'smg':
      built = buildSMG(def, mats);
      break;
    case 'assault_rifles':
      built = buildAssaultRifle(def, mats);
      break;
    case 'shotguns':
      built = buildShotgun(def, mats);
      break;
    case 'snipers':
      built = buildSniper(def, mats);
      break;
    case 'machine_guns':
      built = buildLMG(def, mats);
      break;
    case 'sci_fi':
    case 'special':
    default:
      built = buildSciFiOrSpecial(def, mats);
      break;
  }
  built.group.userData = { weaponId: def.id, category: def.category };
  return built;
}
