import * as THREE from 'three';

/**
 * Cached organic humanoid geometry builders for realistic 3D zombies.
 * Uses lofted anatomical cross-sections, vertex-sculpted skulls & mandibles,
 * LatheGeometry muscular limbs, curved TubeGeometry claws/horns, and
 * contoured ExtrudeGeometry boots — zero BoxGeometry on any character part.
 */

const geoCache = new Map<string, THREE.BufferGeometry>();

function cached(key: string, builder: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = builder();
    geoCache.set(key, g);
  }
  return g;
}

/**
 * Builds a smooth lofted organic torso from bottom (y=0, waist/hip) to top (y=height, collar/trapezius).
 * Includes pectoral swell, concave waist taper, ribcage curves, back shoulder blades, and spine groove.
 */
export function getOrganicTorsoGeo(variant: 'standard' | 'lean' | 'brute' | 'mutant' | 'boss'): THREE.BufferGeometry {
  return cached(`torso_${variant}`, () => {
    const height = variant === 'boss' ? 0.84 : variant === 'brute' ? 0.72 : variant === 'lean' ? 0.62 : 0.66;
    const widthScale =
      variant === 'boss' ? 1.48 : variant === 'brute' ? 1.32 : variant === 'lean' ? 0.86 : variant === 'mutant' ? 1.12 : 1.0;
    const depthScale =
      variant === 'boss' ? 1.42 : variant === 'brute' ? 1.28 : variant === 'lean' ? 0.82 : variant === 'mutant' ? 1.15 : 1.0;

    // Cross-section rings: [t (0..1), rx, rz, zOffset]
    const rings: Array<[number, number, number, number]> = [
      [0.0, 0.165, 0.115, -0.01], // lower abdomen/hip
      [0.18, 0.148, 0.108, 0.0], // narrow waist
      [0.36, 0.168, 0.122, 0.012], // lower ribcage
      [0.56, 0.212, 0.142, 0.024], // broad chest/sternum
      [0.74, 0.242, 0.148, 0.018], // pectoral & deltoid flare
      [0.88, 0.218, 0.124, -0.004], // clavicle/shoulder ridge
      [1.0, 0.095, 0.088, -0.01], // trapezius base of neck
    ];

    const radialSegs = 20;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let r = 0; r < rings.length; r++) {
      const [t, baseRx, baseRz, zOff] = rings[r];
      const y = t * height;
      for (let i = 0; i <= radialSegs; i++) {
        const u = i / radialSegs;
        const theta = u * Math.PI * 2;
        const sinT = Math.sin(theta); // +X right, -X left
        const cosT = Math.cos(theta); // +Z front, -Z back

        let rx = baseRx * widthScale;
        let rz = baseRz * depthScale;

        // Subtle anatomical pectoral fullness on upper front
        if (cosT > 0.2 && t > 0.5 && t < 0.82) {
          const pecBump = Math.sin(Math.abs(sinT) * Math.PI) * 0.024 * depthScale;
          const vEnv = Math.sin(((t - 0.5) / 0.32) * Math.PI);
          rz += pecBump * vEnv;
        }
        // Subtle sternum hollow down dead center of chest
        if (cosT > 0.85 && t > 0.45 && t < 0.82) {
          rz -= 0.012 * depthScale;
        }
        // Pronounced spine ridge / hunched dorsal curve on back
        if (cosT < -0.75 && t > 0.2 && t < 0.9) {
          const ridge = Math.pow(Math.abs(cosT), 6) * (variant === 'lean' || variant === 'mutant' ? 0.032 : 0.016);
          rz += ridge * depthScale;
        }
        // Asymmetrical hunched swelling on mutant left upper back
        if (variant === 'mutant' && sinT < -0.3 && cosT < 0.3 && t > 0.55) {
          rx += 0.055;
          rz += 0.04;
        }

        const x = sinT * rx;
        const z = cosT * rz + zOff + (variant === 'lean' ? Math.pow(t, 1.8) * 0.08 : t * 0.035);
        positions.push(x, y, z);
        uvs.push(u, t);
      }
    }

    const row = radialSegs + 1;
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < radialSegs; i++) {
        const a = r * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        // Outward CCW winding when theta increases from +Z toward +X
        indices.push(a, b, c, b, d, c);
      }
    }

    // Bottom cap center (normal -Y)
    const botCenterIdx = positions.length / 3;
    positions.push(0, 0, -0.01);
    uvs.push(0.5, 0);
    for (let i = 0; i < radialSegs; i++) {
      indices.push(botCenterIdx, i + 1, i);
    }

    // Top cap center (normal +Y)
    const topRingStart = (rings.length - 1) * row;
    const topCenterIdx = positions.length / 3;
    positions.push(0, height, 0.025);
    uvs.push(0.5, 1);
    for (let i = 0; i < radialSegs; i++) {
      indices.push(topCenterIdx, topRingStart + i, topRingStart + i + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Contoured anatomical pelvis bridging abdomen to upper thigh sockets.
 */
export function getOrganicPelvisGeo(variant: 'standard' | 'lean' | 'brute' | 'mutant' | 'boss'): THREE.BufferGeometry {
  return cached(`pelvis_${variant}`, () => {
    const sx = variant === 'boss' ? 1.46 : variant === 'brute' ? 1.28 : variant === 'lean' ? 0.85 : 1.0;
    const sz = variant === 'boss' ? 1.32 : variant === 'brute' ? 1.2 : variant === 'lean' ? 0.82 : 1.0;
    const geo = new THREE.SphereGeometry(0.18, 16, 12);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * sx * 1.1;
      let y = pos.getY(i) * 0.72;
      let z = pos.getZ(i) * sz * 0.84;
      // Flatten underside slightly where legs attach
      if (y < -0.05) {
        y *= 0.82;
        x *= 1.08;
      }
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Vertex-sculpted realistic human skull/head with deep eye sockets, fierce brow ridge,
 * gaunt hollow cheeks, prominent cheekbones, sculpted nasal bridge, and cranium dome.
 */
export function getOrganicHeadGeo(variant: 'standard' | 'lean' | 'brute' | 'mutant' | 'boss'): THREE.BufferGeometry {
  return cached(`head_${variant}`, () => {
    const geo = new THREE.SphereGeometry(0.145, 24, 20);
    const pos = geo.attributes.position;
    const isMutant = variant === 'mutant';
    const isBoss = variant === 'boss';
    const isBrute = variant === 'brute';

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Human skull elongation: taller, slightly narrower temples, deeper front-to-back occiput
      y *= 1.22;
      x *= isBrute || isBoss ? 1.02 : 0.87;
      z *= 1.06;

      // Taper jaw/face area toward chin
      if (y < 0 && z > 0) {
        const t = Math.min(1, Math.abs(y) / 0.16);
        x *= 1 - t * 0.34;
        z *= 1 - t * 0.08;
      }

      // Rear occipital cranium bulge
      if (z < -0.03 && y > -0.02) {
        z -= 0.024 * Math.sin(Math.max(0, Math.min(1, (y + 0.02) / 0.18)) * Math.PI);
      }

      // Front facial sculpture (+Z)
      if (z > 0.03) {
        const absX = Math.abs(x);

        // Deep sunken orbital eye sockets
        const eyeDistL = Math.hypot(x + 0.052, y - 0.028);
        const eyeDistR = Math.hypot(x - 0.052, y - 0.028);
        const eyeDist = Math.min(eyeDistL, eyeDistR);
        if (eyeDist < 0.044) {
          const depth = Math.pow(1 - eyeDist / 0.044, 1.5);
          z -= depth * 0.052;
        }

        // Menacing supraorbital brow ridge
        if (y > 0.05 && y < 0.088 && absX < 0.095) {
          const browArch = Math.sin(((y - 0.05) / 0.038) * Math.PI);
          const furrow = Math.max(0.25, 1 - absX / 0.095);
          z += browArch * furrow * (isBoss ? 0.038 : 0.026);
        }

        // Prominent cheekbones (zygomatic arches)
        if (y > -0.025 && y < 0.015 && absX > 0.05 && absX < 0.115) {
          const ck = Math.sin(((absX - 0.05) / 0.065) * Math.PI);
          const cy = Math.sin(((y + 0.025) / 0.04) * Math.PI);
          x += Math.sign(x) * ck * cy * 0.016;
          z += ck * cy * 0.018;
        }

        // Gaunt hollow sunken cheeks
        if (y > -0.095 && y < -0.018 && absX > 0.048 && absX < 0.105) {
          const h = Math.sin(((absX - 0.048) / 0.057) * Math.PI) * Math.sin(((y + 0.095) / 0.077) * Math.PI);
          x -= Math.sign(x) * h * 0.022;
          z -= h * 0.016;
        }

        // Sculpted nasal bridge tapering down to hollow nostrils
        if (absX < 0.026 && y > -0.035 && y < 0.048) {
          const nw = 1 - absX / 0.026;
          if (y > -0.018) {
            const nh = 1 - Math.abs(y - 0.008) / 0.04;
            z += nw * Math.max(0, nh) * 0.038;
          } else {
            // Sunken dark nasal cavity tip
            z -= nw * 0.015;
          }
        }

        // Upper maxilla lip ridge for snarling upper teeth
        if (y > -0.068 && y < -0.032 && absX < 0.062) {
          const mw = Math.cos((absX / 0.062) * (Math.PI / 2));
          z += mw * 0.016;
        }

        // Recess lower anterior face below upper lip so oral cavity, fangs & hinged mandible show clearly
        if (y <= -0.06 && absX < 0.085) {
          const tMouth = Math.min(1, (-0.06 - y) / 0.09);
          const xEnv = Math.cos(Math.min(1, absX / 0.085) * (Math.PI / 2));
          z -= tMouth * xEnv * 0.072;
          y += tMouth * xEnv * 0.018;
        }
      }

      // Mutant asymmetrical cranial warp
      if (isMutant && x < -0.02 && y > 0.04) {
        y += 0.025 * Math.abs(x / 0.14);
        x -= 0.02;
      }
      // Boss brutal brow crest
      if (isBoss && y > 0.09 && Math.abs(x) < 0.035) {
        y += 0.022;
      }

      pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Curved U-shaped lower mandible/jaw with prominent chin.
 */
export function getOrganicJawGeo(): THREE.BufferGeometry {
  return cached('organic_jaw', () => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.088, 0.024, -0.02),
      new THREE.Vector3(-0.072, -0.032, 0.058),
      new THREE.Vector3(0, -0.044, 0.118),
      new THREE.Vector3(0.072, -0.032, 0.058),
      new THREE.Vector3(0.088, 0.024, -0.02),
    ]);
    const geo = new THREE.TubeGeometry(curve, 16, 0.032, 10, false);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // Slightly flatten top edge and sharpen chin tip
      const z = pos.getZ(i);
      const y = pos.getY(i);
      if (z > 0.08) {
        pos.setY(i, y * 1.15);
      }
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * LatheGeometry muscular limb segment anchored at top joint (y = 0) extending downward to (y = -length).
 */
export function getMuscleLimbGeo(
  key: string,
  length: number,
  rTop: number,
  rUpperMid: number,
  rLowerMid: number,
  rBot: number,
  segments = 14
): THREE.BufferGeometry {
  return cached(`limb_${key}`, () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.004, 0.015), // cap slightly inside socket for seamless joint overlap
      new THREE.Vector2(rTop * 0.92, 0.0),
      new THREE.Vector2(rTop, -length * 0.12),
      new THREE.Vector2(rUpperMid, -length * 0.34),
      new THREE.Vector2(rLowerMid, -length * 0.66),
      new THREE.Vector2(rBot, -length * 0.92),
      new THREE.Vector2(rBot * 0.78, -length),
      new THREE.Vector2(0.004, -length - 0.012),
    ];
    const geo = new THREE.LatheGeometry(pts, segments);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Contoured combat boot / ragged foot built from beveled ExtrudeGeometry side profile.
 * Bottom sole sits flush at y = -0.095 so ankle pivots cleanly at y = 0.
 */
export function getContouredBootGeo(heavy: boolean): THREE.BufferGeometry {
  return cached(`boot_${heavy ? 'h' : 's'}`, () => {
    const shape = new THREE.Shape();
    const len = heavy ? 0.27 : 0.24;
    const h = heavy ? 0.11 : 0.09;
    // Side profile in (z, y) extruded along X then rotated so toe points +Z
    shape.moveTo(-0.07, 0.0);
    shape.lineTo(-0.075, h * 0.85);
    shape.quadraticCurveTo(-0.01, h * 1.15, 0.06, h * 0.8);
    shape.quadraticCurveTo(len * 0.52, h * 0.65, len * 0.78, h * 0.36);
    shape.quadraticCurveTo(len * 0.86, h * 0.15, len * 0.74, 0.0);
    shape.lineTo(-0.07, 0.0);

    const width = heavy ? 0.115 : 0.094;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 3,
      curveSegments: 8,
    });
    geo.translate(0, -h * 0.8, -width / 2);
    // Rotate so profile +X toe becomes +Z forward
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Curved hanging tattered garment strip (jacket hem / frayed coat tail) for organic silhouettes.
 */
export function getTatteredClothStripGeo(idx: number): THREE.BufferGeometry {
  return cached(`tatter_${idx}`, () => {
    const w = 0.095 + (idx % 3) * 0.025;
    const h = 0.24 + (idx % 4) * 0.06;
    const geo = new THREE.PlaneGeometry(w, h, 3, 6);
    geo.translate(0, -h / 2, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.abs(y) / h;
      // Taper raggedly toward bottom edge + subtle wave curl
      const taper = 1 - t * (0.45 + (idx % 2) * 0.25);
      const wave = Math.sin(t * Math.PI * 1.6 + idx) * 0.022;
      pos.setXYZ(i, x * taper + Math.sin(t * 3 + idx) * 0.012, y, wave);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Curved organic horn / bone scythe blade via TubeGeometry with tapered radius.
 */
export function getCurvedHornGeo(variant: 'boss_horn' | 'claw_blade'): THREE.BufferGeometry {
  return cached(`horn_${variant}`, () => {
    const curve =
      variant === 'boss_horn'
        ? new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.06, 0.08, 0.02),
            new THREE.Vector3(0.11, 0.19, 0.09),
            new THREE.Vector3(0.06, 0.31, 0.17),
          ])
        : new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, -0.14, 0.05),
            new THREE.Vector3(0, -0.29, 0.14),
            new THREE.Vector3(0, -0.42, 0.2),
          ]);
    const tubularSegs = 12;
    const radialSegs = 8;
    const baseRadius = variant === 'boss_horn' ? 0.04 : 0.036;
    const geo = new THREE.TubeGeometry(curve, tubularSegs, baseRadius, radialSegs, false);

    // Taper radius along tube length to a sharp organic tip
    const pos = geo.attributes.position;
    const ringCount = tubularSegs + 1;
    const vertsPerRing = radialSegs + 1;
    const center = new THREE.Vector3();
    for (let r = 0; r < ringCount; r++) {
      const t = r / tubularSegs;
      curve.getPointAt(t, center);
      const scale = Math.max(0.06, 1 - Math.pow(t, 0.85) * 0.94);
      for (let v = 0; v < vertsPerRing; v++) {
        const idx = r * vertsPerRing + v;
        pos.setXYZ(
          idx,
          center.x + (pos.getX(idx) - center.x) * scale,
          center.y + (pos.getY(idx) - center.y) * scale,
          center.z + (pos.getZ(idx) - center.z) * scale
        );
      }
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Curved dorsal industrial/organic tube for the Boss Siege Colossus.
 */
export function getBossConduitTubeGeo(side: number): THREE.BufferGeometry {
  return cached(`boss_tube_${side}`, () => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.16, 0.62, -0.12),
      new THREE.Vector3(side * 0.28, 0.72, -0.26),
      new THREE.Vector3(side * 0.22, 0.42, -0.32),
      new THREE.Vector3(side * 0.12, 0.18, -0.16),
    ]);
    return new THREE.TubeGeometry(curve, 14, 0.032, 8, false);
  });
}
