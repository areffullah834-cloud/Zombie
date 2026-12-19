import * as THREE from 'three';
import { DroneType, WeaponId, ZombieSkinDef, ZombieType } from '../types/game';
import {
  createContactShadowTexture,
  createHazardStripeTexture,
  getArmorTextureSet,
  getClothTextureSet,
  getZombieSkinTextureSet,
} from './textures';
import {
  getBossConduitTubeGeo,
  getContouredBootGeo,
  getCurvedHornGeo,
  getMuscleLimbGeo,
  getOrganicHeadGeo,
  getOrganicJawGeo,
  getOrganicPelvisGeo,
  getOrganicTorsoGeo,
  getTatteredClothStripGeo,
} from './zombieGeometry';
import { getWeaponById } from './weaponCatalog';
import { buildDetailedWeapon3D } from './weaponGeometry';

export interface ArticulatedZombieRig {
  root: THREE.Group;
  bodyGroup: THREE.Group; // pelvis root pivot
  spineGroup: THREE.Group; // torso/chest bend & twist
  headGroup: THREE.Group; // neck/head pivot
  jaw: THREE.Group; // articulated lower mandible pivot
  leftArm: THREE.Group; // left shoulder pivot
  rightArm: THREE.Group; // right shoulder pivot
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  leftLeg: THREE.Group; // left hip pivot
  rightLeg: THREE.Group; // right hip pivot
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  tatterMeshes: THREE.Mesh[];
  eyes: THREE.Mesh[];
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  shockwaveRing?: THREE.Mesh;
  coreMesh?: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  basePelvisY: number;
}

export interface ArticulatedDroneRig {
  root: THREE.Group;
  chassis: THREE.Group;
  rotors: THREE.Object3D[];
  strobe: THREE.Mesh;
  shieldRing?: THREE.Mesh;
  accentMat: THREE.MeshStandardMaterial;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
  isAlly: boolean;
  droneType: DroneType;
}

export interface ArenaObstacle {
  mesh: THREE.Group;
  x: number;
  z: number;
  radius: number;
  halfW: number;
  halfD: number;
  isVirtualAr?: boolean;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedHazardTex: THREE.CanvasTexture | null = null;

function getShadowTex() {
  if (!cachedShadowTex) cachedShadowTex = createContactShadowTexture();
  return cachedShadowTex;
}

function getHazardTex() {
  if (!cachedHazardTex) cachedHazardTex = createHazardStripeTexture();
  return cachedHazardTex;
}

function buildHandWithFingers(
  s: number,
  skinMat: THREE.Material,
  nailMat: THREE.Material,
  enlarged: boolean
): THREE.Group {
  const hand = new THREE.Group();
  const hScale = enlarged ? 1.42 : 1.0;

  // Rounded flattened palm
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.056 * s * hScale, 12, 10), skinMat);
  palm.scale.set(0.88, 1.2, 0.56);
  palm.position.set(0, -0.052 * s * hScale, 0);
  palm.castShadow = true;
  hand.add(palm);

  // 4 curled multi-segment claw fingers
  const fingerGeo = new THREE.CylinderGeometry(0.011 * s * hScale, 0.008 * s * hScale, 0.068 * s * hScale, 6);
  const clawGeo = new THREE.ConeGeometry(0.0085 * s * hScale, 0.036 * s * hScale, 6);
  for (let f = 0; f < 4; f++) {
    const fGroup = new THREE.Group();
    const xOff = (-0.034 + f * 0.0225) * s * hScale;
    const lenMult = f === 1 || f === 2 ? 1.12 : f === 0 ? 0.94 : 0.82;
    fGroup.position.set(xOff, -0.098 * s * hScale, 0.012 * s * hScale);
    fGroup.rotation.x = 0.42 + (f % 2) * 0.14;
    fGroup.rotation.z = (f - 1.5) * 0.12;

    const seg = new THREE.Mesh(fingerGeo, skinMat);
    seg.scale.y = lenMult;
    seg.position.y = -0.03 * s * hScale * lenMult;
    fGroup.add(seg);

    const tip = new THREE.Mesh(clawGeo, nailMat);
    tip.rotation.x = Math.PI - 0.35;
    tip.position.set(0, -0.066 * s * hScale * lenMult, 0.012 * s * hScale);
    fGroup.add(tip);

    hand.add(fGroup);
  }

  // Opposable thumb
  const thumb = new THREE.Mesh(fingerGeo, skinMat);
  thumb.scale.set(1.15, 0.72, 1.15);
  thumb.position.set(-0.048 * s * hScale, -0.046 * s * hScale, 0.024 * s * hScale);
  thumb.rotation.set(0.35, 0, -0.68);
  hand.add(thumb);

  return hand;
}

export function createZombieRig(
  type: ZombieType,
  skin: ZombieSkinDef,
  entityId: string,
  lowIntensity: boolean
): ArticulatedZombieRig {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const variant: 'standard' | 'lean' | 'brute' | 'mutant' | 'boss' =
    type === 'boss' ? 'boss' : type === 'heavy' ? 'brute' : type === 'fast' ? 'lean' : type === 'mutant' ? 'mutant' : 'standard';

  const scaleMap: Record<ZombieType, number> = {
    normal: 1.0,
    fast: 0.94,
    heavy: 1.24,
    mutant: 1.16,
    boss: 1.82,
  };
  const s = scaleMap[type];

  // Cached PBR texture sets (skin, cloth, armor) for high realism & mobile GPU efficiency
  const skinSet = getZombieSkinTextureSet(
    type === 'fast' ? '#7a756c' : type === 'mutant' ? '#5e7360' : skin.skinColor,
    skin.fleshColor,
    type === 'mutant' ? '#22c55e' : type === 'boss' ? '#f97316' : skin.veinColor,
    lowIntensity
  );
  const clothBase =
    type === 'fast'
      ? '#262930'
      : type === 'heavy'
        ? '#20262e'
        : type === 'mutant'
          ? '#1e2822'
          : type === 'boss'
            ? '#1d1b1d'
            : skin.clothColor;
  const clothSet = getClothTextureSet(clothBase, lowIntensity ? 'rgba(20,20,20,0.2)' : 'rgba(92, 34, 28, 0.35)');
  const armorSet = getArmorTextureSet(type === 'boss' ? '#363235' : skin.armorColor);

  const skinMat = new THREE.MeshStandardMaterial({
    map: skinSet.map,
    bumpMap: skinSet.bumpMap,
    bumpScale: 0.028 * s,
    roughnessMap: skinSet.roughnessMap,
    roughness: 0.84,
    metalness: 0.04,
  });
  const fleshMat = new THREE.MeshStandardMaterial({
    color: lowIntensity ? skin.skinColor : skin.fleshColor,
    bumpMap: skinSet.bumpMap,
    bumpScale: 0.032 * s,
    roughness: 0.44, // clammy wet tissue
    metalness: 0.08,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    map: clothSet.map,
    bumpMap: clothSet.bumpMap,
    bumpScale: 0.024 * s,
    roughnessMap: clothSet.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: '#1b1f26',
    bumpMap: clothSet.bumpMap,
    bumpScale: 0.02 * s,
    roughness: 0.92,
    metalness: 0.02,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    map: armorSet.map,
    bumpMap: armorSet.bumpMap,
    bumpScale: 0.03 * s,
    roughnessMap: armorSet.roughnessMap,
    roughness: 0.42,
    metalness: 0.78,
    side: THREE.DoubleSide,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    bumpMap: armorSet.bumpMap,
    bumpScale: 0.018 * s,
    roughness: 0.62,
    metalness: 0.28,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: '#d8d2c5',
    roughness: 0.6,
    metalness: 0.06,
  });
  const darkMouthMat = new THREE.MeshStandardMaterial({
    color: lowIntensity ? '#1f2328' : '#2b0d0d',
    roughness: 0.75,
  });

  const eyeColor =
    type === 'boss' ? '#ef4444' : type === 'mutant' ? '#4ade80' : type === 'fast' ? '#f59e0b' : skin.eyeColor;
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 2.3,
    roughness: 0.15,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [skinMat, fleshMat, clothMat, pantsMat, armorMat];
  const tatterMeshes: THREE.Mesh[] = [];

  // Ground contact shadow disc (sits cleanly at y=0.015)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18 * s, 1.18 * s),
    new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, depthWrite: false, opacity: 0.76 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Leg geometry lengths (hip -> knee -> ankle -> ground flush at y=0)
  const thighLen = 0.42 * s;
  const shinLen = 0.41 * s;
  const ankleHeight = 0.088 * s;
  const basePelvisY = thighLen + shinLen + ankleHeight;

  // Pelvis root pivot
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = basePelvisY;
  root.add(bodyGroup);

  const pelvisMesh = new THREE.Mesh(getOrganicPelvisGeo(variant), pantsMat);
  pelvisMesh.scale.setScalar(s);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  bodyGroup.add(pelvisMesh);

  // Leather utility belt with buckle
  const beltRadiusX = (type === 'boss' ? 0.27 : type === 'heavy' ? 0.24 : type === 'fast' ? 0.165 : 0.185) * s;
  const belt = new THREE.Mesh(new THREE.TorusGeometry(beltRadiusX, 0.022 * s, 8, 22), bootMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.72, 1);
  belt.position.set(0, 0.072 * s, -0.005 * s);
  bodyGroup.add(belt);

  // Spine group (upper body leans, twists, breathes, recoils independently of legs)
  const spineGroup = new THREE.Group();
  spineGroup.position.set(0, 0.04 * s, 0);
  bodyGroup.add(spineGroup);

  const torsoH = (type === 'boss' ? 0.84 : type === 'heavy' ? 0.72 : type === 'fast' ? 0.62 : 0.66) * s;
  const torsoMesh = new THREE.Mesh(
    getOrganicTorsoGeo(variant),
    type === 'normal' || type === 'fast' ? clothMat : skinMat
  );
  torsoMesh.scale.setScalar(s);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spineGroup.add(torsoMesh);

  // Tattered hanging coat / shirt hem strips around waist
  const tatterCount = type === 'fast' ? 5 : type === 'boss' ? 8 : 7;
  for (let i = 0; i < tatterCount; i++) {
    const a = (i / tatterCount) * Math.PI * 2;
    const strip = new THREE.Mesh(getTatteredClothStripGeo(i), clothMat);
    const rad = (type === 'boss' ? 0.26 : type === 'heavy' ? 0.22 : 0.175) * s;
    strip.position.set(Math.sin(a) * rad, 0.06 * s, Math.cos(a) * rad * 0.74);
    strip.rotation.y = a;
    strip.rotation.x = 0.08 + (i % 2) * 0.06;
    strip.scale.setScalar(s * (type === 'boss' ? 1.15 : 0.96));
    strip.castShadow = true;
    spineGroup.add(strip);
    tatterMeshes.push(strip);
  }

  // Torn collar / scarf wrap around neck base
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry((type === 'boss' ? 0.155 : type === 'heavy' ? 0.135 : 0.105) * s, 0.026 * s, 8, 18),
    clothMat
  );
  collar.rotation.x = Math.PI / 2 + 0.18;
  collar.position.set(0, torsoH - 0.04 * s, 0.025 * s);
  spineGroup.add(collar);

  // Exposed ribcage / wound gash (Normal, Fast, Mutant)
  if (type === 'normal' || type === 'fast' || type === 'mutant') {
    const wound = new THREE.Mesh(new THREE.SphereGeometry(0.105 * s, 12, 10), fleshMat);
    wound.scale.set(1.1, 1.35, 0.35);
    wound.position.set(0, torsoH * 0.56, (type === 'fast' ? 0.125 : 0.15) * s);
    spineGroup.add(wound);
    for (let r = 0; r < 4; r++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry((0.082 + (r === 1 || r === 2 ? 0.012 : 0)) * s, 0.011 * s, 6, 12, Math.PI * 0.85),
        boneMat
      );
      rib.position.set(0, torsoH * (0.44 + r * 0.085), (type === 'fast' ? 0.095 : 0.115) * s);
      rib.rotation.z = Math.PI * 0.075;
      rib.rotation.x = 0.16;
      spineGroup.add(rib);
    }
  }

  // Exposed protruding spine vertebrae along back for lean/mutant
  if (type === 'fast' || type === 'mutant') {
    for (let v = 0; v < 5; v++) {
      const vert = new THREE.Mesh(new THREE.ConeGeometry(0.022 * s, 0.075 * s, 6), boneMat);
      vert.position.set(0, torsoH * (0.24 + v * 0.14), -0.145 * s);
      vert.rotation.x = -1.25;
      spineGroup.add(vert);
    }
  }

  let coreMesh: THREE.Mesh | undefined;

  // Heavy & Boss curved sculpted riot armor, pauldrons, core reactor, and dorsal tubes
  if (type === 'heavy' || type === 'boss') {
    // In Three.js SphereGeometry, phi=PI/2 faces +Z (front) and phi=3*PI/2 faces -Z (back)
    const chestArmor = new THREE.Mesh(
      new THREE.SphereGeometry(0.265 * s, 16, 12, Math.PI * 0.12, Math.PI * 0.76, 0.42, 1.8),
      armorMat
    );
    chestArmor.scale.set(type === 'boss' ? 1.34 : 1.2, 1.22, 0.88);
    chestArmor.position.set(0, torsoH * 0.56, 0.015 * s);
    chestArmor.castShadow = true;
    spineGroup.add(chestArmor);

    const backArmor = new THREE.Mesh(
      new THREE.SphereGeometry(0.255 * s, 14, 10, Math.PI * 1.12, Math.PI * 0.76, 0.45, 1.7),
      armorMat
    );
    backArmor.scale.set(type === 'boss' ? 1.28 : 1.14, 1.2, 0.82);
    backArmor.position.set(0, torsoH * 0.56, -0.025 * s);
    backArmor.castShadow = true;
    spineGroup.add(backArmor);

    const coreColor = type === 'boss' ? '#ef4444' : '#f59e0b';
    const coreMat = new THREE.MeshStandardMaterial({
      color: coreColor,
      emissive: coreColor,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.088 * s, 1), coreMat);
    coreMesh.position.set(0, torsoH * 0.58, (type === 'boss' ? 0.26 : 0.22) * s);
    spineGroup.add(coreMesh);

    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.105 * s, 0.018 * s, 8, 18), armorMat);
    coreRing.position.copy(coreMesh.position);
    spineGroup.add(coreRing);

    // Sculpted domed shoulder pauldrons
    for (const side of [-1, 1]) {
      const pX = side * (type === 'boss' ? 0.36 : 0.3) * s;
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.15 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
        armorMat
      );
      pauldron.position.set(pX, torsoH * 0.84, 0.02 * s);
      pauldron.rotation.z = -side * 0.58;
      pauldron.castShadow = true;
      spineGroup.add(pauldron);

      if (type === 'boss') {
        const pSpike = new THREE.Mesh(getCurvedHornGeo('boss_horn'), boneMat);
        pSpike.scale.setScalar(s * 0.7);
        pSpike.position.set(pX + side * 0.06 * s, torsoH * 0.94, 0.0);
        pSpike.rotation.z = -side * 0.55;
        spineGroup.add(pSpike);
      }
    }

    if (type === 'boss') {
      // Dorsal industrial conduits curving into back core
      for (const side of [-1, 1]) {
        const tube = new THREE.Mesh(getBossConduitTubeGeo(side), armorMat);
        tube.scale.setScalar(s);
        tube.castShadow = true;
        spineGroup.add(tube);
      }
    }
  }

  // Mutant pulsing organic bio-cyst clusters
  if (type === 'mutant') {
    const cystMat = new THREE.MeshStandardMaterial({
      color: '#4ade80',
      emissive: '#16a34a',
      emissiveIntensity: 1.45,
      roughness: 0.16,
      metalness: 0.12,
    });
    const cystOffsets: Array<[number, number, number, number]> = [
      [-0.2, torsoH * 0.85, 0.03, 0.115],
      [-0.14, torsoH * 0.98, -0.05, 0.078],
      [-0.25, torsoH * 0.68, -0.05, 0.088],
      [0.14, torsoH * 0.72, -0.14, 0.07],
      [-0.08, torsoH * 0.55, -0.16, 0.092],
    ];
    for (const [cx, cy, cz, cr] of cystOffsets) {
      const cyst = new THREE.Mesh(new THREE.SphereGeometry(cr * s, 12, 10), cystMat);
      cyst.position.set(cx * s, cy, cz * s);
      cyst.scale.set(1.12, 0.92, 1.04);
      spineGroup.add(cyst);
    }
  }

  // Neck & sculpted anatomical Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, torsoH + 0.015 * s, (type === 'fast' ? 0.085 : 0.045) * s);
  spineGroup.add(headGroup);

  const neck = new THREE.Mesh(getMuscleLimbGeo('neck', 0.14 * s, 0.088 * s, 0.068 * s, 0.068 * s, 0.074 * s, 12), skinMat);
  neck.rotation.x = Math.PI; // points upward from collar into skull base
  neck.position.set(0, -0.01 * s, 0);
  neck.castShadow = true;
  headGroup.add(neck);

  // Tendon cords along neck
  for (const side of [-1, 1]) {
    const tendon = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * s, 0.016 * s, 0.12 * s, 6), skinMat);
    tendon.position.set(side * 0.046 * s, 0.055 * s, 0.036 * s);
    tendon.rotation.z = side * 0.22;
    tendon.rotation.x = -0.18;
    headGroup.add(tendon);
  }

  const cranium = new THREE.Mesh(getOrganicHeadGeo(variant), skinMat);
  cranium.scale.setScalar(s);
  cranium.position.set(0, 0.165 * s, 0.015 * s);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headGroup.add(cranium);

  // Dark inner oral cavity behind jaw/teeth
  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.068 * s, 10, 8), darkMouthMat);
  mouthCavity.scale.set(1.08, 0.72, 0.92);
  mouthCavity.position.set(0, 0.095 * s, 0.088 * s);
  headGroup.add(mouthCavity);

  // Sculpted ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032 * s, 8, 8), skinMat);
    ear.scale.set(0.38, 1.15, 0.72);
    ear.position.set(side * (type === 'heavy' || type === 'boss' ? 0.146 : 0.128) * s, 0.165 * s, 0.0);
    headGroup.add(ear);
  }

  // Upper teeth row (individual sculpted fangs protruding cleanly beneath upper lip)
  const upperTeethGroup = new THREE.Group();
  upperTeethGroup.position.set(0, 0.106 * s, 0.145 * s);
  for (let t = -3; t <= 3; t++) {
    const isCanine = Math.abs(t) === 2;
    const tooth = new THREE.Mesh(
      new THREE.ConeGeometry((isCanine ? 0.0085 : 0.007) * s, (isCanine ? 0.03 : 0.019) * s, 5),
      boneMat
    );
    tooth.rotation.x = Math.PI;
    tooth.position.set(t * 0.015 * s, 0, -Math.abs(t) * 0.008 * s);
    upperTeethGroup.add(tooth);
  }
  headGroup.add(upperTeethGroup);

  // Articulated U-shaped lower jaw mandible with lower teeth
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.108 * s, 0.038 * s);
  const jawMesh = new THREE.Mesh(getOrganicJawGeo(), skinMat);
  jawMesh.scale.setScalar(s);
  jawMesh.castShadow = true;
  jaw.add(jawMesh);
  for (let t = -2; t <= 2; t++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.007 * s, 0.02 * s, 5), boneMat);
    tooth.position.set(t * 0.0155 * s, 0.008 * s, 0.108 * s - Math.abs(t) * 0.007 * s);
    jaw.add(tooth);
  }
  headGroup.add(jaw);

  // Sunken dark orbital sockets & glowing irises
  const socketMat = new THREE.MeshBasicMaterial({ color: '#0c0d10' });
  const eyes: THREE.Mesh[] = [];
  const eyeZ = (type === 'heavy' || type === 'boss' ? 0.128 : 0.122) * s;
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.028 * s, 10, 10), socketMat);
    socket.scale.set(1.05, 0.82, 0.52);
    socket.position.set(side * 0.052 * s, 0.195 * s, eyeZ - 0.009 * s);
    headGroup.add(socket);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016 * s, 10, 10), eyeMat);
    eye.position.set(side * 0.052 * s, 0.195 * s, eyeZ);
    headGroup.add(eye);
    eyes.push(eye);
  }

  // Distinct headgear/hair silhouettes per zombie type
  if (type === 'normal') {
    // Patchy ragged hair clumps along crown/back of skull
    const hairMat = new THREE.MeshStandardMaterial({ color: '#1b1815', roughness: 0.96 });
    for (let h = 0; h < 6; h++) {
      const a = (h / 5 - 0.5) * 1.9;
      const clump = new THREE.Mesh(new THREE.SphereGeometry(0.068 * s, 8, 6), hairMat);
      clump.scale.set(1.1, 0.65, 1.25);
      clump.position.set(Math.sin(a) * 0.065 * s, 0.275 * s - Math.abs(a) * 0.02 * s, -Math.cos(a) * 0.05 * s);
      headGroup.add(clump);
    }
  } else if (type === 'heavy') {
    // Curved ballistic riot helmet with visor strap
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.168 * s, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      armorMat
    );
    helmet.position.set(0, 0.205 * s, 0.01 * s);
    helmet.rotation.x = -0.1;
    helmet.castShadow = true;
    headGroup.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155 * s, 0.152 * s, 0.055 * s, 16, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
      new THREE.MeshStandardMaterial({ color: '#0b1018', roughness: 0.14, metalness: 0.88, transparent: true, opacity: 0.78 })
    );
    visor.position.set(0, 0.195 * s, 0.028 * s);
    headGroup.add(visor);
  } else if (type === 'boss') {
    // Forged iron war-crown & massive curved twin bone horns
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.175 * s, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      armorMat
    );
    crown.position.set(0, 0.215 * s, 0.01 * s);
    crown.castShadow = true;
    headGroup.add(crown);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(getCurvedHornGeo('boss_horn'), boneMat);
      horn.scale.set(side * s * 1.15, s * 1.15, s * 1.15);
      horn.position.set(side * 0.115 * s, 0.26 * s, 0.02 * s);
      horn.castShadow = true;
      headGroup.add(horn);
    }
  }

  // Multi-jointed Arms (shoulder -> upperArm -> elbow -> forearm -> hand + 5 fingers)
  const makeArmRig = (side: -1 | 1, enlarged: boolean) => {
    const aScale = enlarged ? 1.38 : type === 'fast' ? 0.92 : type === 'heavy' ? 1.24 : 1.0;
    const upperLen = (type === 'fast' ? 0.37 : 0.34) * s;
    const foreLen = (type === 'fast' ? 0.36 : 0.32) * s;
    const shoulderOffset = (type === 'boss' ? 0.35 : type === 'heavy' ? 0.3 : type === 'fast' ? 0.19 : 0.235) * s;

    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderOffset, torsoH * 0.82, 0.015 * s);
    spineGroup.add(shoulder);

    // Sculpted deltoid cap bridging shoulder smoothly into torso
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.082 * s * aScale, 12, 10), type === 'normal' ? clothMat : skinMat);
    deltoid.scale.set(1.0, 1.1, 0.96);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(
      getMuscleLimbGeo(
        `uarm_${type}_${side}_${enlarged ? 'e' : 'n'}`,
        upperLen,
        0.072 * s * aScale,
        0.068 * s * aScale,
        0.056 * s * aScale,
        0.052 * s * aScale
      ),
      side === -1 && type === 'normal' ? clothMat : skinMat
    );
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -upperLen, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.05 * s * aScale, 10, 8), skinMat);
    elbow.add(elbowCap);

    const forearm = new THREE.Mesh(
      getMuscleLimbGeo(
        `farm_${type}_${side}_${enlarged ? 'e' : 'n'}`,
        foreLen,
        0.058 * s * aScale,
        0.062 * s * aScale,
        0.044 * s * aScale,
        0.036 * s * aScale
      ),
      skinMat
    );
    forearm.castShadow = true;
    elbow.add(forearm);

    // Heavy/Boss armored bracer
    if (type === 'heavy' || type === 'boss') {
      const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.064 * s * aScale, 0.05 * s * aScale, foreLen * 0.62, 10), armorMat);
      bracer.position.y = -foreLen * 0.56;
      elbow.add(bracer);
    }

    const hand = buildHandWithFingers(s, skinMat, boneMat, enlarged);
    hand.position.set(0, -foreLen, 0);
    elbow.add(hand);

    // Mutant grotesque bone scythe blade growing from enlarged right arm
    if (enlarged && type === 'mutant') {
      const blade = new THREE.Mesh(getCurvedHornGeo('claw_blade'), boneMat);
      blade.scale.setScalar(s * 1.15);
      blade.position.set(0, -0.06 * s, 0.04 * s);
      blade.castShadow = true;
      hand.add(blade);
    }

    return { shoulder, elbow, hand };
  };

  const leftArmRig = makeArmRig(-1, false);
  const rightArmRig = makeArmRig(1, type === 'mutant' || type === 'boss');

  // Multi-jointed Legs (hip -> thigh -> knee -> shin/calf -> contoured boot)
  const makeLegRig = (side: -1 | 1) => {
    const lScale = type === 'boss' ? 1.4 : type === 'heavy' ? 1.24 : type === 'fast' ? 0.9 : 1.0;
    const hipX = side * (type === 'boss' ? 0.165 : type === 'heavy' ? 0.145 : type === 'fast' ? 0.1 : 0.115) * s;

    const hip = new THREE.Group();
    hip.position.set(hipX, -0.02 * s, 0);
    bodyGroup.add(hip);

    const thigh = new THREE.Mesh(
      getMuscleLimbGeo(
        `thigh_${type}`,
        thighLen,
        0.095 * s * lScale,
        0.092 * s * lScale,
        0.072 * s * lScale,
        0.062 * s * lScale
      ),
      pantsMat
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -thighLen, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.062 * s * lScale, 10, 8),
      type === 'heavy' || type === 'boss' ? armorMat : pantsMat
    );
    knee.add(kneeCap);

    const shin = new THREE.Mesh(
      getMuscleLimbGeo(
        `shin_${type}`,
        shinLen,
        0.062 * s * lScale,
        0.07 * s * lScale,
        0.056 * s * lScale,
        0.044 * s * lScale
      ),
      type === 'heavy' || type === 'boss' ? armorMat : pantsMat
    );
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(getContouredBootGeo(type === 'heavy' || type === 'boss'), bootMat);
    boot.scale.setScalar(s * (type === 'boss' ? 1.18 : 1.0));
    boot.position.set(0, -shinLen, 0.015 * s);
    boot.castShadow = true;
    knee.add(boot);

    return { hip, knee };
  };

  const leftLegRig = makeLegRig(-1);
  const rightLegRig = makeLegRig(1);

  // World-space floating health bar above head
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.y = basePelvisY + torsoH + 0.56 * s;
  const barW = (type === 'boss' ? 1.25 : 0.72) * (type === 'boss' ? 1 : Math.sqrt(s));
  const hpBarBg = new THREE.Mesh(
    new THREE.PlaneGeometry(barW, 0.085),
    new THREE.MeshBasicMaterial({ color: '#090b0f', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  hpBarGroup.add(hpBarBg);
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(barW - 0.03, 0.055),
    new THREE.MeshBasicMaterial({
      color: type === 'boss' ? '#ef4444' : type === 'mutant' ? '#22c55e' : type === 'heavy' ? '#f97316' : '#f59e0b',
      side: THREE.DoubleSide,
    })
  );
  hpBarFill.position.z = 0.005;
  hpBarGroup.add(hpBarFill);
  hpBarGroup.visible = type === 'boss';
  root.add(hpBarGroup);

  // Boss shockwave ring
  let shockwaveRing: THREE.Mesh | undefined;
  if (type === 'boss') {
    shockwaveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.4, 36),
      new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    shockwaveRing.rotation.x = -Math.PI / 2;
    shockwaveRing.position.y = 0.06;
    root.add(shockwaveRing);
  }

  // Dedicated invisible hitbox proxies tuned to anatomical head & torso height
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const totalHeight = basePelvisY + torsoH + 0.36 * s;
  const bodyProxy = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * s, 0.36 * s, totalHeight * 0.78, 8), proxyMat);
  bodyProxy.position.y = totalHeight * 0.4;
  bodyProxy.userData = { entityKind: 'zombie', entityId, hitPart: 'body' };
  root.add(bodyProxy);

  const headProxy = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 10, 10), proxyMat);
  headProxy.position.set(0, basePelvisY + torsoH + 0.17 * s, 0.08 * s);
  headProxy.userData = { entityKind: 'zombie', entityId, hitPart: 'head' };
  root.add(headProxy);

  // Prevent mobile portrait frustum culling from popping animated skeletal limbs near screen edges
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.frustumCulled = false;
    }
  });

  return {
    root,
    bodyGroup,
    spineGroup,
    headGroup,
    jaw,
    leftArm: leftArmRig.shoulder,
    rightArm: rightArmRig.shoulder,
    leftElbow: leftArmRig.elbow,
    rightElbow: rightArmRig.elbow,
    leftHand: leftArmRig.hand,
    rightHand: rightArmRig.hand,
    leftLeg: leftLegRig.hip,
    rightLeg: rightLegRig.hip,
    leftKnee: leftLegRig.knee,
    rightKnee: rightLegRig.knee,
    tatterMeshes,
    eyes,
    hpBarBg,
    hpBarFill,
    hpBarGroup,
    shockwaveRing,
    coreMesh,
    hitMeshes: [headProxy, bodyProxy],
    bodyMaterials,
    basePelvisY,
  };
}

export function createDroneRig(
  entityId: string,
  isAlly: boolean,
  droneType: DroneType = 'striker'
): ArticulatedDroneRig {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const isBoss = !isAlly && droneType === 'boss_drone';
  const isHeavy = !isAlly && droneType === 'heavy';
  const isScout = !isAlly && droneType === 'scout';
  const scale = isBoss ? 2.15 : isHeavy ? 1.38 : isScout ? 0.86 : 1.05;

  const hullColor = isAlly
    ? '#164e54'
    : isBoss
      ? '#18181f'
      : isHeavy
        ? '#292226'
        : isScout
          ? '#24303c'
          : '#1e2430';
  const accentHex = isAlly
    ? '#14b8a6'
    : isBoss
      ? '#ff2a55'
      : isHeavy
        ? '#f97316'
        : isScout
          ? '#38bdf8'
          : '#ef4444';

  const hullMat = new THREE.MeshStandardMaterial({
    color: hullColor,
    roughness: 0.32,
    metalness: 0.82,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isBoss ? '#3f1d28' : isHeavy ? '#44403c' : '#475569',
    roughness: 0.28,
    metalness: 0.88,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 2.1,
    roughness: 0.16,
    metalness: 0.2,
  });

  // Sculpted aerodynamic fuselage (non-cubic dome/hex core)
  const coreGeo = isBoss
    ? new THREE.SphereGeometry(0.54, 20, 14)
    : isHeavy
      ? new THREE.CylinderGeometry(0.46, 0.56, 0.26, 6)
      : isScout
        ? new THREE.SphereGeometry(0.32, 16, 12)
        : new THREE.CylinderGeometry(0.36, 0.42, 0.22, 8);
  const core = new THREE.Mesh(coreGeo, hullMat);
  if (isBoss) {
    core.scale.set(1.22, 0.58, 1.08);
  } else if (isScout) {
    core.scale.set(1.05, 0.52, 1.32);
  }
  chassis.add(core);

  // Upper armored carapace cowl
  const cowl = new THREE.Mesh(
    new THREE.SphereGeometry(isBoss ? 0.5 : isHeavy ? 0.42 : 0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    trimMat
  );
  cowl.scale.set(isBoss ? 1.1 : 1.0, 0.52, isBoss ? 1.02 : 1.25);
  cowl.position.y = isBoss ? 0.12 : 0.06;
  chassis.add(cowl);

  // Glowing front targeting optic eye
  const eyeSocket = new THREE.Mesh(
    new THREE.TorusGeometry(isBoss ? 0.18 : 0.1, isBoss ? 0.032 : 0.018, 8, 18),
    trimMat
  );
  eyeSocket.position.set(0, isBoss ? -0.02 : 0.01, isBoss ? 0.56 : isHeavy ? 0.48 : 0.36);
  chassis.add(eyeSocket);

  const eyeCore = new THREE.Mesh(
    new THREE.SphereGeometry(isBoss ? 0.155 : 0.088, 14, 12),
    accentMat
  );
  eyeCore.position.set(0, isBoss ? -0.02 : 0.01, isBoss ? 0.55 : isHeavy ? 0.47 : 0.35);
  chassis.add(eyeCore);

  // Swept wing stabilizers / missile pods
  if (!isScout) {
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        new THREE.ConeGeometry(isBoss ? 0.28 : 0.16, isBoss ? 0.78 : 0.48, 4),
        trimMat
      );
      wing.scale.set(0.35, 1, 1.5);
      wing.rotation.z = side * (Math.PI / 2 - 0.18);
      wing.rotation.y = side * -0.18;
      wing.position.set(side * (isBoss ? 0.76 : isHeavy ? 0.58 : 0.46), 0.0, -0.04);
      chassis.add(wing);

      // Twin under-slung rotary weapon barrels
      const podX = side * (isBoss ? 0.52 : isHeavy ? 0.34 : 0.24);
      const podY = isBoss ? -0.22 : -0.14;
      const pod = new THREE.Mesh(
        new THREE.CylinderGeometry(isBoss ? 0.1 : 0.055, isBoss ? 0.085 : 0.048, isBoss ? 0.58 : 0.32, 10),
        hullMat
      );
      pod.rotation.x = Math.PI / 2;
      pod.position.set(podX, podY, isBoss ? 0.24 : 0.16);
      chassis.add(pod);

      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(isBoss ? 0.036 : 0.022, isBoss ? 0.036 : 0.022, isBoss ? 0.54 : 0.34, 8),
        trimMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(podX, podY, isBoss ? 0.54 : 0.36);
      chassis.add(barrel);
    }
  } else {
    const chinGun = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.28, 8), trimMat);
    chinGun.rotation.x = Math.PI / 2;
    chinGun.position.set(0, -0.12, 0.26);
    chassis.add(chinGun);
  }

  // Vectored ducted turbines & spinning rotor blades
  const rotors: THREE.Object3D[] = [];
  const bladeMat = new THREE.MeshBasicMaterial({
    color: isAlly ? '#5eead4' : accentHex,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });

  const rotorAngles = isBoss
    ? [0.45, 1.15, 2.0, 2.69, 3.85, 5.55]
    : isScout
      ? [Math.PI * 0.5, Math.PI * 1.18, Math.PI * 1.82]
      : [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const armDist = isBoss ? 1.02 : isHeavy ? 0.8 : isScout ? 0.56 : 0.68;

  for (const ang of rotorAngles) {
    const ax = Math.cos(ang) * armDist;
    const az = Math.sin(ang) * armDist;

    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, armDist, 8), trimMat);
    strut.rotation.z = Math.PI / 2;
    strut.rotation.y = -ang;
    strut.position.set(ax * 0.5, 0.04, az * 0.5);
    chassis.add(strut);

    const duct = new THREE.Mesh(
      new THREE.TorusGeometry(isBoss ? 0.24 : 0.19, 0.032, 8, 18),
      hullMat
    );
    duct.rotation.x = Math.PI / 2;
    duct.position.set(ax, 0.08, az);
    chassis.add(duct);

    const spinner = new THREE.Group();
    spinner.position.set(ax, 0.09, az);
    const bladeA = new THREE.Mesh(new THREE.RingGeometry(0.04, isBoss ? 0.21 : 0.16, 14), bladeMat);
    bladeA.rotation.x = -Math.PI / 2;
    spinner.add(bladeA);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, isBoss ? 0.42 : 0.31, 6), accentMat);
    bar.rotation.z = Math.PI / 2;
    spinner.add(bar);
    chassis.add(spinner);
    rotors.push(spinner);
  }

  // Boss Dreadnought orbiting energy shield ring
  let shieldRing: THREE.Mesh | undefined;
  if (isBoss) {
    shieldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.38, 0.036, 10, 42),
      new THREE.MeshBasicMaterial({ color: '#ff2a55', transparent: true, opacity: 0.7 })
    );
    shieldRing.rotation.x = Math.PI / 2;
    chassis.add(shieldRing);
  }

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(isBoss ? 0.1 : 0.055, 8, 8), accentMat);
  strobe.position.set(0, isBoss ? 0.36 : 0.2, 0);
  chassis.add(strobe);

  chassis.scale.setScalar(scale * (isBoss ? 0.92 : 1.0));

  // World-space floating HP bar
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.y = isBoss ? 1.18 : 0.62 * scale;
  const barW = isBoss ? 1.75 : isHeavy ? 0.98 : 0.76;
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(barW, isBoss ? 0.11 : 0.08),
    new THREE.MeshBasicMaterial({ color: '#090b0f', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(barW - 0.04, isBoss ? 0.075 : 0.05),
    new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide })
  );
  hpBarFill.position.z = 0.006;
  hpBarGroup.add(bg, hpBarFill);
  root.add(hpBarGroup);

  // Generous spherical hit proxy so airborne drones feel super crisp to hit on mobile & desktop
  const hitRadius = isBoss ? 1.45 : isHeavy ? 0.95 : isScout ? 0.66 : 0.78;
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(hitRadius, 12, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.userData = { entityKind: isAlly ? 'ally_drone' : 'drone', entityId, hitPart: 'body' };
  root.add(hitProxy);

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.frustumCulled = false;
    }
  });

  return {
    root,
    chassis,
    rotors,
    strobe,
    shieldRing,
    accentMat,
    hpBarGroup,
    hpBarFill,
    hitMeshes: [hitProxy],
    isAlly,
    droneType,
  };
}

export function createWeaponViewmodel(weaponId: WeaponId, _accentColor?: string): THREE.Group {
  return buildDetailedWeapon3D(getWeaponById(weaponId)).group;
}

export function createArenaObstacle(kind: 'barrier' | 'crate' | 'pillar' | 'ar_marker', x: number, z: number, rotY = 0): ArenaObstacle {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const concreteMat = new THREE.MeshStandardMaterial({ color: '#454b54', roughness: 0.9, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#2f3942', roughness: 0.45, metalness: 0.7 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardTex(), roughness: 0.65, metalness: 0.15 });

  let halfW = 1.0;
  let halfD = 0.5;
  let radius = 1.1;

  if (kind === 'barrier') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.72), concreteMat);
    base.position.y = 0.275;
    base.castShadow = true;
    base.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.52, 0.44), concreteMat);
    top.position.y = 0.8;
    top.castShadow = true;
    top.receiveShadow = true;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.16, 0.48), hazardMat);
    strip.position.y = 0.94;
    group.add(base, top, strip);
    halfW = 1.35;
    halfD = 0.5;
    radius = 1.2;
  } else if (kind === 'crate') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.15, 1.35), steelMat);
    box.position.y = 0.575;
    box.castShadow = true;
    box.receiveShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 1.42), hazardMat);
    trim.position.y = 0.95;
    group.add(box, trim);
    halfW = 0.85;
    halfD = 0.85;
    radius = 1.05;
  } else if (kind === 'pillar') {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 4.2, 10), concreteMat);
    col.position.y = 2.1;
    col.castShadow = true;
    col.receiveShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.34, 10), hazardMat);
    band.position.y = 1.0;
    group.add(col, band);
    halfW = 0.72;
    halfD = 0.72;
    radius = 0.95;
  } else {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: '#14b8a6' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.82, 1.2, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#14b8a6', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
    );
    pillar.position.y = 0.6;
    group.add(ring, pillar);
    halfW = 0.85;
    halfD = 0.85;
    radius = 1.0;
  }

  return { mesh: group, x, z, radius, halfW, halfD, isVirtualAr: kind === 'ar_marker' };
}
