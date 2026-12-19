import * as THREE from 'three';
import { WeaponFinish } from '../types/game';

export interface WeaponMaterialSet {
  primary: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  barrel: THREE.MeshStandardMaterial;
  lens: THREE.MeshPhysicalMaterial;
  rubber: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
}

interface TexTriple {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const finishTexCache = new Map<WeaponFinish, TexTriple>();
const baseMatCache = new Map<string, THREE.MeshStandardMaterial>();

function seeded(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(canvas: HTMLCanvasElement, isColor: boolean, repeat = 2): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildFinishTextures(finish: WeaponFinish): TexTriple {
  const existing = finishTexCache.get(finish);
  if (existing) return existing;

  const size = 256;
  const [albedoC, a] = makeCanvas(size);
  const [bumpC, b] = makeCanvas(size);
  const [roughC, r] = makeCanvas(size);

  const rand = seeded(
    finish.split('').reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 17), 1337)
  );

  // Palette definitions for each authentic finish
  const palettes: Record<WeaponFinish, { base: string; grain: string; highlight: string; rBase: number }> = {
    gunmetal: { base: '#2b3038', grain: '#1a1e24', highlight: '#4b5563', rBase: 92 },
    polymer: { base: '#1e2127', grain: '#111318', highlight: '#323741', rBase: 195 },
    tan_fde: { base: '#8c7654', grain: '#6a583d', highlight: '#ad9771', rBase: 162 },
    walnut: { base: '#5a361e', grain: '#311b0d', highlight: '#85532f', rBase: 145 },
    carbon: { base: '#1b1f26', grain: '#0f1115', highlight: '#3a424f', rBase: 112 },
    chrome: { base: '#b8c0cc', grain: '#8d96a6', highlight: '#e5ebf2', rBase: 48 },
    titanium: { base: '#6f7c8c', grain: '#4c5766', highlight: '#9fb0c4', rBase: 76 },
    olive: { base: '#4a5340', grain: '#333a2c', highlight: '#67735a', rBase: 175 },
    crimson: { base: '#3d1921', grain: '#210c11', highlight: '#7a2c38', rBase: 110 },
    sci_fi: { base: '#1f2836', grain: '#0e141d', highlight: '#3d516b', rBase: 78 },
  };
  const pal = palettes[finish];

  a.fillStyle = pal.base;
  a.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  const rv = pal.rBase;
  r.fillStyle = `rgb(${rv},${rv},${rv})`;
  r.fillRect(0, 0, size, size);

  if (finish === 'carbon') {
    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const checker = ((x / cell + y / cell) & 1) === 0;
        a.fillStyle = checker ? pal.grain : pal.highlight;
        a.globalAlpha = checker ? 0.55 : 0.25;
        a.fillRect(x, y, cell, cell);
        b.fillStyle = checker ? '#666666' : '#a8a8a8';
        b.globalAlpha = 0.7;
        b.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        r.fillStyle = checker ? '#606060' : '#969696';
        r.globalAlpha = 0.65;
        r.fillRect(x, y, cell, cell);
      }
    }
    a.globalAlpha = 1;
    b.globalAlpha = 1;
    r.globalAlpha = 1;
  } else if (finish === 'walnut') {
    for (let i = 0; i < 90; i++) {
      const y = rand() * size;
      a.strokeStyle = rand() > 0.35 ? pal.grain : pal.highlight;
      a.globalAlpha = 0.16 + rand() * 0.25;
      a.lineWidth = 1 + rand() * 3.5;
      a.beginPath();
      a.moveTo(0, y);
      for (let x = 0; x <= size; x += 32) {
        a.lineTo(x, y + Math.sin(x * 0.04 + i) * (2 + rand() * 5));
      }
      a.stroke();

      b.strokeStyle = rand() > 0.5 ? '#5c5c5c' : '#9c9c9c';
      b.globalAlpha = 0.35;
      b.lineWidth = 1.5;
      b.stroke();
    }
    a.globalAlpha = 1;
    b.globalAlpha = 1;
  } else if (finish === 'polymer') {
    // Crisp tactile stippling / checkering micro-dimples
    for (let i = 0; i < 2400; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const sz = 1 + rand() * 1.8;
      a.fillStyle = rand() > 0.5 ? pal.grain : pal.highlight;
      a.globalAlpha = 0.22;
      a.fillRect(x, y, sz, sz);
      b.fillStyle = rand() > 0.45 ? '#555555' : '#b2b2b2';
      b.globalAlpha = 0.55;
      b.fillRect(x, y, sz, sz);
    }
    a.globalAlpha = 1;
    b.globalAlpha = 1;
  } else if (finish === 'sci_fi') {
    // Brushed alloy with precision CNC panel seams
    for (let i = 0; i < 160; i++) {
      const y = rand() * size;
      a.fillStyle = rand() > 0.5 ? pal.highlight : pal.grain;
      a.globalAlpha = 0.08 + rand() * 0.08;
      a.fillRect(0, y, size, 1);
    }
    a.globalAlpha = 0.6;
    a.strokeStyle = pal.grain;
    a.lineWidth = 2;
    b.strokeStyle = '#383838';
    b.lineWidth = 3;
    for (let g = 64; g < size; g += 64) {
      a.beginPath();
      a.moveTo(0, g);
      a.lineTo(size, g);
      a.stroke();
      b.beginPath();
      b.moveTo(0, g);
      b.lineTo(size, g);
      b.stroke();
    }
    a.beginPath();
    a.moveTo(128, 0);
    a.lineTo(128, size);
    a.stroke();
    b.beginPath();
    b.moveTo(128, 0);
    b.lineTo(128, size);
    b.stroke();
    // Subtle corner rivets
    a.fillStyle = pal.highlight;
    for (const [rx, ry] of [
      [16, 16],
      [112, 16],
      [144, 16],
      [240, 16],
      [16, 112],
      [240, 112],
      [16, 144],
      [240, 144],
    ]) {
      a.beginPath();
      a.arc(rx, ry, 2.5, 0, Math.PI * 2);
      a.fill();
    }
    a.globalAlpha = 1;
  } else {
    // Brushed machined metal / Cerakote / brushed steel streaks + micro edge wear
    for (let i = 0; i < 320; i++) {
      const y = rand() * size;
      a.fillStyle = rand() > 0.45 ? pal.highlight : pal.grain;
      a.globalAlpha = 0.06 + rand() * 0.1;
      a.fillRect(0, y, size, 1 + rand() * 0.8);

      b.fillStyle = rand() > 0.5 ? '#969696' : '#6c6c6c';
      b.globalAlpha = 0.28;
      b.fillRect(0, y, size, 1);

      r.fillStyle = rand() > 0.5 ? '#555555' : '#aaaaaa';
      r.globalAlpha = 0.18;
      r.fillRect(0, y, size, 1.5);
    }
    // Fine metallic scratches
    for (let i = 0; i < 24; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 10 + rand() * 34;
      const ang = (rand() - 0.5) * 0.6;
      a.strokeStyle = pal.highlight;
      a.globalAlpha = 0.24;
      a.lineWidth = 0.8;
      a.beginPath();
      a.moveTo(x, y);
      a.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      a.stroke();
    }
    a.globalAlpha = 1;
    b.globalAlpha = 1;
    r.globalAlpha = 1;
  }

  const triple: TexTriple = {
    map: configureTex(albedoC, true, finish === 'carbon' ? 3 : 2),
    bumpMap: configureTex(bumpC, false, finish === 'carbon' ? 3 : 2),
    roughnessMap: configureTex(roughC, false, finish === 'carbon' ? 3 : 2),
  };
  finishTexCache.set(finish, triple);
  return triple;
}

function getCachedFinishMat(
  finish: WeaponFinish,
  roughness: number,
  metalness: number,
  bumpScale: number,
  tintHex?: string
): THREE.MeshStandardMaterial {
  const key = `${finish}_${roughness}_${metalness}_${bumpScale}_${tintHex ?? ''}`;
  let m = baseMatCache.get(key);
  if (!m) {
    const tex = buildFinishTextures(finish);
    m = new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale,
      roughnessMap: tex.roughnessMap,
      roughness,
      metalness,
      color: tintHex ? new THREE.Color(tintHex) : new THREE.Color('#ffffff'),
    });
    baseMatCache.set(key, m);
  }
  return m;
}

export function getWeaponMaterials(finish: WeaponFinish, accentColor: string): WeaponMaterialSet {
  const primaryMetalness =
    finish === 'polymer' || finish === 'walnut' || finish === 'olive' || finish === 'tan_fde'
      ? finish === 'olive' || finish === 'tan_fde'
        ? 0.28
        : 0.08
      : finish === 'chrome'
        ? 0.96
        : finish === 'titanium'
          ? 0.88
          : 0.78;
  const primaryRoughness =
    finish === 'chrome'
      ? 0.16
      : finish === 'titanium'
        ? 0.26
        : finish === 'gunmetal' || finish === 'sci_fi'
          ? 0.32
          : finish === 'walnut'
            ? 0.56
            : finish === 'polymer'
              ? 0.78
              : 0.48;

  const primary = getCachedFinishMat(finish, primaryRoughness, primaryMetalness, 0.008);
  const metal = getCachedFinishMat('gunmetal', 0.3, 0.88, 0.006);
  const barrel = getCachedFinishMat(finish === 'chrome' ? 'chrome' : 'titanium', 0.24, 0.92, 0.005, '#8f99a8');
  const polymer = getCachedFinishMat('polymer', 0.82, 0.06, 0.011);
  const rubber = getCachedFinishMat('polymer', 0.94, 0.02, 0.012, '#14161a');
  const wood = getCachedFinishMat('walnut', 0.58, 0.04, 0.012);
  const brass = getCachedFinishMat('chrome', 0.28, 0.92, 0.004, '#c7a454');

  // Accent emissive material is unique per weapon accent hex so plasma/laser/ice/fire pop vividly
  const accentKey = `accent_${accentColor}`;
  let accent = baseMatCache.get(accentKey);
  if (!accent) {
    accent = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.25,
    });
    baseMatCache.set(accentKey, accent);
  }

  const lens = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.55,
    roughness: 0.06,
    metalness: 0.1,
    transmission: 0.55,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
  });

  return { primary, metal, polymer, accent, barrel, lens, rubber, brass, wood };
}
