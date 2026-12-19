import * as THREE from 'three';
import { EnvironmentId } from '../types/game';

export interface FloorTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const skinSetCache = new Map<string, PBRTextureSet>();
const clothSetCache = new Map<string, PBRTextureSet>();
const armorSetCache = new Map<string, PBRTextureSet>();

export function createFloorTextureSet(envId: EnvironmentId, maxAnisotropy: number): FloorTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  if (envId === 'biohazard_lab') {
    ctx.fillStyle = '#182428';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#555555';
    rctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#0f181b';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      const p = (size / 4) * i;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(20, 184, 166, 0.24)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, size - 36, size - 36);
  } else if (envId === 'warehouse') {
    ctx.fillStyle = '#201c1a';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#808080';
    rctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#2f2926';
    ctx.lineWidth = 3;
    for (let y = 0; y < size; y += 32) {
      for (let x = 0; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x + 8, y + 8);
        ctx.lineTo(x + 24, y + 24);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 24, y + 8);
        ctx.lineTo(x + 8, y + 24);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.fillRect(0, 0, size, 12);
    ctx.fillRect(0, size - 12, size, 12);
  } else if (envId === 'night_street') {
    ctx.fillStyle = '#1b1f27';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#686868';
    rctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 650; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const a = 0.05 + Math.random() * 0.12;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(148,163,184,${a})` : `rgba(15,23,42,${a})`;
      ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
    }
    ctx.strokeStyle = 'rgba(245,158,11,0.16)';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, size / 2 - 3, size, 6);
  } else {
    ctx.fillStyle = '#1c2026';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#888888';
    rctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#111419';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 2; i++) {
      const p = (size / 2) * i;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 24; i++) {
    const cx = Math.random() * size;
    const cy = Math.random() * size;
    const rad = 24 + Math.random() * 68;
    const grad = rctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    grad.addColorStop(0, 'rgba(30,30,30,0.45)');
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    rctx.fillStyle = grad;
    rctx.beginPath();
    rctx.arc(cx, cy, rad, 0, Math.PI * 2);
    rctx.fill();

    const cgrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    cgrad.addColorStop(0, 'rgba(8,10,14,0.22)');
    cgrad.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = cgrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.4;
  for (let c = 0; c < 14; c++) {
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 44;
      y += (Math.random() - 0.5) * 44;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 9);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap };
}

export function getZombieSkinTextureSet(
  baseHex: string,
  fleshHex: string,
  veinHex: string,
  lowIntensity: boolean
): PBRTextureSet {
  const key = `${baseHex}_${fleshHex}_${veinHex}_${lowIntensity ? 1 : 0}`;
  const existing = skinSetCache.get(key);
  if (existing) return existing;

  const rand = seededRand(hashString(key));
  const size = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#bcbcbc';
  rctx.fillRect(0, 0, size, size);

  // Subtle subcutaneous mottling, bruising, and necrotic patches
  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const kind = i % 5;
    if (kind === 0 && !lowIntensity) {
      g.addColorStop(0, fleshHex);
    } else if (kind === 1) {
      g.addColorStop(0, 'rgba(34, 28, 38, 0.34)'); // bruised purple-grey
    } else if (kind === 2) {
      g.addColorStop(0, 'rgba(18, 22, 16, 0.3)'); // deep necrotic hollow
    } else {
      g.addColorStop(0, 'rgba(165, 170, 152, 0.16)'); // pale dead highlight
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Matching bump depression or clammy roughness patch
    const bg = bctx.createRadialGradient(x, y, 1, x, y, r * 0.7);
    bg.addColorStop(0, kind === 0 ? '#505050' : '#969696');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bctx.fillStyle = bg;
    bctx.beginPath();
    bctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bctx.fill();

    if (kind === 0 && !lowIntensity) {
      const rg = rctx.createRadialGradient(x, y, 2, x, y, r * 0.65);
      rg.addColorStop(0, '#444444'); // wet wound specular sheen
      rg.addColorStop(1, 'rgba(188,188,188,0)');
      rctx.fillStyle = rg;
      rctx.beginPath();
      rctx.arc(x, y, r * 0.65, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  // Organic skin pores & fine cellular noise
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 0.8 + rand() * 1.4;
    bctx.fillStyle = rand() > 0.5 ? 'rgba(65,65,65,0.45)' : 'rgba(175,175,175,0.3)';
    bctx.fillRect(x, y, rad, rad);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(12,14,12,0.14)' : 'rgba(205,210,195,0.08)';
    ctx.fillRect(x, y, rad, rad);
  }

  // Wrinkle creases / tendon striation lines
  bctx.strokeStyle = 'rgba(55,55,55,0.42)';
  bctx.lineWidth = 1.2;
  for (let w = 0; w < 22; w++) {
    const y = rand() * size;
    bctx.beginPath();
    bctx.moveTo(rand() * size * 0.4, y);
    bctx.quadraticCurveTo(size * 0.5, y + (rand() - 0.5) * 18, size * (0.6 + rand() * 0.4), y + (rand() - 0.5) * 10);
    bctx.stroke();
  }

  // Branching infected capillary veins (color + raised bump)
  for (let v = 0; v < 18; v++) {
    let x = rand() * size;
    let y = rand() * size;
    const drawBranch = (ox: number, oy: number, steps: number, width: number, alpha: number) => {
      let cx = ox;
      let cy = oy;
      ctx.strokeStyle = veinHex;
      ctx.globalAlpha = lowIntensity ? alpha * 0.4 : alpha;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      bctx.strokeStyle = 'rgba(215,215,215,0.48)';
      bctx.lineWidth = width * 1.2;
      bctx.beginPath();
      bctx.moveTo(cx, cy);
      for (let s = 0; s < steps; s++) {
        cx += (rand() - 0.5) * 28;
        cy += (rand() - 0.5) * 28;
        ctx.lineTo(cx, cy);
        bctx.lineTo(cx, cy);
      }
      ctx.stroke();
      bctx.stroke();
    };
    drawBranch(x, y, 6, 1.5, 0.34);
    drawBranch(x + (rand() - 0.5) * 20, y + (rand() - 0.5) * 20, 4, 0.9, 0.24);
  }
  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const set = { map, bumpMap, roughnessMap };
  skinSetCache.set(key, set);
  return set;
}

export function getClothTextureSet(baseHex: string, grimeHex: string): PBRTextureSet {
  const key = `${baseHex}_${grimeHex}`;
  const existing = clothSetCache.get(key);
  if (existing) return existing;

  const rand = seededRand(hashString(key));
  const size = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#dadada';
  rctx.fillRect(0, 0, size, size);

  // Woven fabric cross-hatch grain
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  bctx.strokeStyle = 'rgba(110,110,110,0.45)';
  ctx.lineWidth = 1;
  bctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(i, 0);
    bctx.lineTo(i, size);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, i);
    bctx.lineTo(size, i);
    bctx.stroke();
  }

  // Drapery fold shadows & highlights
  for (let f = 0; f < 8; f++) {
    const x = rand() * size;
    const w = 14 + rand() * 28;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, size);

    const bg = bctx.createLinearGradient(x, 0, x + w, 0);
    bg.addColorStop(0, 'rgba(128,128,128,0)');
    bg.addColorStop(0.5, 'rgba(40,40,40,0.65)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bctx.fillStyle = bg;
    bctx.fillRect(x, 0, w, size);
  }

  // Mud, soot, and dried stain weathering
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 12 + rand() * 40;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, i % 3 === 0 ? grimeHex : 'rgba(14, 12, 10, 0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Seam stitch lines
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(200,200,190,0.18)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();
  ctx.setLineDash([]);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const set = { map, bumpMap, roughnessMap };
  clothSetCache.set(key, set);
  return set;
}

export function getArmorTextureSet(baseHex: string): PBRTextureSet {
  const existing = armorSetCache.get(baseHex);
  if (existing) return existing;

  const rand = seededRand(hashString(baseHex));
  const size = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#707070';
  rctx.fillRect(0, 0, size, size);

  // Scratches & battle scrapes
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 38;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.35 ? 'rgba(180,190,200,0.34)' : 'rgba(92,46,28,0.38)';
    ctx.lineWidth = 0.8 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    bctx.strokeStyle = 'rgba(200,200,200,0.5)';
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bctx.stroke();

    rctx.strokeStyle = '#2d2d2d';
    rctx.beginPath();
    rctx.moveTo(x, y);
    rctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rctx.stroke();
  }

  // Rivet dots around perimeter
  for (let i = 16; i < size; i += 32) {
    for (const y of [12, size - 12]) {
      bctx.fillStyle = '#e5e5e5';
      bctx.beginPath();
      bctx.arc(i, y, 3.2, 0, Math.PI * 2);
      bctx.fill();
      ctx.fillStyle = 'rgba(25,25,25,0.45)';
      ctx.beginPath();
      ctx.arc(i, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const set = { map, bumpMap, roughnessMap };
  armorSetCache.set(baseHex, set);
  return set;
}

export function createZombieSkinTexture(baseHex: string, fleshHex: string, veinHex: string): THREE.CanvasTexture {
  return getZombieSkinTextureSet(baseHex, fleshHex, veinHex, false).map;
}

export function createHazardStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#26292e';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#d97706';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 22, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 26, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
