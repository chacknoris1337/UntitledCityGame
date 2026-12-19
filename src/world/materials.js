import * as THREE from 'three';
import { rand } from '../core/utils.js';

const texCache = new Map();

function canvasTexture(key, w, h, draw, opts = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  texCache.set(key, t);
  return t;
}

function noise(ctx, w, h, amount, alpha) {
  for (let i = 0; i < amount; i++) {
    const g = Math.random();
    ctx.fillStyle = `rgba(${g > 0.5 ? 255 : 0},${g > 0.5 ? 255 : 0},${g > 0.5 ? 255 : 0},${alpha})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

/* ------------------------------------------------------------- surfaces */

export function sidingTexture(color) {
  return canvasTexture('siding' + color, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 26) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(0, y + 2, w, 2);
    }
    noise(ctx, w, h, 500, 0.035);
  });
}

export function shingleTexture(color) {
  return canvasTexture('shingle' + color, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    const rowH = 22;
    for (let y = 0, r = 0; y < h + rowH; y += rowH, r++) {
      for (let x = -20; x < w + 20; x += 40) {
        const ox = (r % 2) * 20;
        ctx.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.09})`;
        ctx.fillRect(x + ox + 1, y + 1, 38, rowH - 3);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(x + ox, y + rowH - 3, 40, 2);
      }
    }
    noise(ctx, w, h, 700, 0.05);
  });
}

export function brickTexture(color = '#8d4b3b') {
  return canvasTexture('brick' + color, 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c9bba8';
    ctx.fillRect(0, 0, w, h);
    const bw = 32, bh = 16;
    for (let y = 0, r = 0; y < h; y += bh, r++) {
      for (let x = -bw; x < w + bw; x += bw) {
        const ox = (r % 2) * (bw / 2);
        ctx.fillStyle = shade(color, (Math.random() - 0.5) * 0.09);
        ctx.fillRect(x + ox + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
    noise(ctx, w, h, 400, 0.05);
  });
}

export function plankTexture(color = '#7a5a3c', vertical = true) {
  return canvasTexture('plank' + color + vertical, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    const pw = 26;
    for (let i = 0; i < (vertical ? w : h); i += pw) {
      const dark = 0.06 + Math.random() * 0.12;
      if (vertical) {
        ctx.fillStyle = `rgba(0,0,0,${dark})`;
        ctx.fillRect(i, 0, 1.5, h);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(i + 2, 0, 1, h);
      } else {
        ctx.fillStyle = `rgba(0,0,0,${dark})`;
        ctx.fillRect(0, i, w, 1.5);
      }
    }
    // wood grain
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = Math.random() > 0.5 ? '#000' : '#fff';
      ctx.beginPath();
      const x = Math.random() * w;
      ctx.moveTo(x, 0);
      for (let y = 0; y < h; y += 16) ctx.lineTo(x + Math.sin(y * 0.06 + i) * 3, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    noise(ctx, w, h, 350, 0.05);
  });
}

export function asphaltTexture() {
  return canvasTexture('asphalt', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#57585a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = Math.random();
      ctx.fillStyle = `rgba(${v > 0.5 ? 200 : 30},${v > 0.5 ? 200 : 30},${v > 0.5 ? 200 : 30},0.09)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    ctx.strokeStyle = 'rgba(20,20,20,0.25)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      let x = Math.random() * w, y = Math.random() * h;
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += rand(-30, 30);
        y += rand(-30, 30);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

export function concreteTexture() {
  return canvasTexture('concrete', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#a9a294';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3500; i++) {
      const v = Math.random();
      ctx.fillStyle = `rgba(${v > 0.5 ? 240 : 40},${v > 0.5 ? 240 : 40},${v > 0.5 ? 240 : 40},0.05)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    ctx.strokeStyle = 'rgba(60,55,45,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  });
}

export function grassTexture() {
  return canvasTexture('grass', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6f8752';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const g = Math.random();
      ctx.strokeStyle = g > 0.6 ? 'rgba(150,170,105,0.4)' : 'rgba(60,80,45,0.35)';
      ctx.lineWidth = 1;
      const x = Math.random() * w, y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rand(-1.5, 1.5), y - rand(2, 5));
      ctx.stroke();
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${rand(110, 150)},${rand(120, 150)},${rand(70, 90)},0.12)`;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, rand(8, 26), 0, 6.3);
      ctx.fill();
    }
  });
}

/** Billboard-style grass tuft with transparent background (instanced). */
export function grassTuftTexture() {
  return canvasTexture('grasstuft', 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x0 = 6 + Math.random() * (w - 12);
      const top = 4 + Math.random() * 34;
      const bend = rand(-18, 18);
      const g = 92 + Math.random() * 66;
      ctx.strokeStyle = `rgba(${Math.round(g * 0.58)},${Math.round(g)},${Math.round(g * 0.42)},${(0.78 + Math.random() * 0.22).toFixed(2)})`;
      ctx.lineWidth = rand(2.4, 4.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, h + 2);
      ctx.quadraticCurveTo(x0 + bend * 0.4, h * 0.55, x0 + bend, top);
      ctx.stroke();
    }
  });
}

/** Equirectangular sky gradient used as the scene environment (IBL). */
export function skyEnvTexture() {
  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#6d9cc9');
  grad.addColorStop(0.42, '#a9c2cf');
  grad.addColorStop(0.52, '#f0dabb');
  grad.addColorStop(0.56, '#8d8467');
  grad.addColorStop(1, '#5f5a48');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const sun = ctx.createRadialGradient(w * 0.62, h * 0.26, 2, w * 0.62, h * 0.26, 46);
  sun.addColorStop(0, 'rgba(255,246,214,1)');
  sun.addColorStop(0.35, 'rgba(255,238,198,0.55)');
  sun.addColorStop(1, 'rgba(255,238,198,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

export function dirtTexture() {
  return canvasTexture('dirt', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b7654';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      const v = Math.random();
      ctx.fillStyle = `rgba(${v > 0.5 ? 180 : 70},${v > 0.5 ? 160 : 60},${v > 0.5 ? 120 : 45},0.11)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
  });
}

/** Text sign as a texture (shop signs, bus stops, billboards). */
export function signTexture(opts) {
  const {
    text = 'HOLLOW CREEK',
    sub = '',
    bg = '#1d2a24',
    fg = '#f4ecd9',
    accent = '#d79a33',
    border = true,
    w = 1024,
    h = 256,
    font = '800',
    size = 0.44,
    align = 'center',
    key = null,
  } = opts;
  const cacheKey = 'sign|' + (key || JSON.stringify(opts));
  return canvasTexture(cacheKey, w, h, (ctx, cw, ch) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    // subtle weathered grain
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
      ctx.fillRect(Math.random() * cw, Math.random() * ch, 2, 1);
    }
    if (border) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(3, ch * 0.022);
      ctx.strokeRect(ch * 0.05, ch * 0.06, cw - ch * 0.1, ch - ch * 0.12);
    }
    const px = Math.floor(ch * size);
    ctx.font = `${font} ${px}px "Bahnschrift", "Arial Narrow", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    const cx = align === 'center' ? cw / 2 : cw * 0.08;
    if (sub) {
      ctx.fillText(text, cx, ch * 0.44);
      ctx.font = `600 ${Math.floor(px * 0.34)}px "Bahnschrift", Arial, sans-serif`;
      ctx.fillStyle = accent;
      ctx.fillText(sub, cx, ch * 0.74);
    } else {
      ctx.fillText(text, cx, ch * 0.53);
    }
  }, { clamp: true });
}

/** Radial gradient used for particles, glows and bullet decals. */
export function softDotTexture() {
  return canvasTexture('softdot', 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { clamp: true });
}

export function bulletHoleTexture() {
  return canvasTexture('bullethole', 64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 22);
    g.addColorStop(0, 'rgba(12,10,8,0.95)');
    g.addColorStop(0.45, 'rgba(22,18,14,0.75)');
    g.addColorStop(1, 'rgba(30,26,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.beginPath();
    ctx.arc(32, 32, 4, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,180,160,0.28)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.3;
      ctx.beginPath();
      ctx.moveTo(32, 32);
      ctx.lineTo(32 + Math.cos(a) * rand(6, 16), 32 + Math.sin(a) * rand(6, 16));
      ctx.stroke();
    }
  }, { clamp: true });
}

export function stripeTexture(a = '#a8402f', b = '#efe5cf') {
  return canvasTexture('stripe' + a + b, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = a;
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 16, h);
    noise(ctx, w, h, 300, 0.04);
  });
}

export function woodGrainTexture(color = '#5c3f28') {
  return canvasTexture('woodgrain' + color, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      ctx.strokeStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
      ctx.beginPath();
      const y = Math.random() * h;
      ctx.moveTo(0, y);
      for (let x = 0; x < w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.1 + i) * 1.6);
      ctx.stroke();
    }
  });
}

/** Standard materials used across the world. */
export const MATS = {
  road: new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.96, color: 0xb9b9b9 }),
  sidewalk: new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.92, color: 0xd8d2c4 }),
  grass: new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1, color: 0xdfe0cf }),
  dirt: new THREE.MeshStandardMaterial({ map: dirtTexture(), roughness: 1 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x7e97a3, roughness: 0.08, metalness: 0.35, emissive: 0x1b2a33, emissiveIntensity: 0.35 }),
  glassLit: new THREE.MeshStandardMaterial({ color: 0x8a7448, roughness: 0.2, metalness: 0.25, emissive: 0x3b2c14, emissiveIntensity: 0.7 }),
  trim: new THREE.MeshStandardMaterial({ color: 0xeee6d4, roughness: 0.6 }),
  darkTrim: new THREE.MeshStandardMaterial({ color: 0x36352f, roughness: 0.7 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9aa0a2, roughness: 0.35, metalness: 0.85 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 0.45, metalness: 0.75 }),
  rust: new THREE.MeshStandardMaterial({ color: 0x8b4b2c, roughness: 0.95, metalness: 0.15 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xd8dee0, roughness: 0.12, metalness: 1 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.95 }),
  brick: new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.95 }),
  roofMetal: new THREE.MeshStandardMaterial({ color: 0x6b7476, roughness: 0.55, metalness: 0.5 }),
  wood: new THREE.MeshStandardMaterial({ map: woodGrainTexture('#6d4a2f'), roughness: 0.82 }),
  darkWood: new THREE.MeshStandardMaterial({ map: woodGrainTexture('#4a3220'), roughness: 0.8 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x4f3c2c, roughness: 1 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x587a3f, roughness: 0.95, flatShading: true }),
  leafWarm: new THREE.MeshStandardMaterial({ color: 0x6e8541, roughness: 0.95, flatShading: true }),
  leafDry: new THREE.MeshStandardMaterial({ color: 0x8a7a44, roughness: 0.95, flatShading: true }),
  awningRed: new THREE.MeshStandardMaterial({ color: 0x9e3f31, roughness: 0.9, side: THREE.DoubleSide }),
  awningGreen: new THREE.MeshStandardMaterial({ color: 0x37593f, roughness: 0.9, side: THREE.DoubleSide }),
  white: new THREE.MeshStandardMaterial({ color: 0xe8e2d3, roughness: 0.8 }),
  concrete: new THREE.MeshStandardMaterial({ map: concreteTexture(), color: 0xcfc9bb, roughness: 0.95 }),
  hay: new THREE.MeshStandardMaterial({ color: 0xc8a55a, roughness: 1 }),
};

const sidingMatCache = new Map();
export function sidingMaterial(color, rx = 3, ry = 2) {
  const key = color + rx + '|' + ry;
  if (sidingMatCache.has(key)) return sidingMatCache.get(key);
  const map = sidingTexture(color).clone();
  map.needsUpdate = true;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.88 });
  sidingMatCache.set(key, m);
  return m;
}

const shingleMatCache = new Map();
export function shingleMaterial(color, rx = 4, ry = 3) {
  const key = color + rx + '|' + ry;
  if (shingleMatCache.has(key)) return shingleMatCache.get(key);
  const map = shingleTexture(color).clone();
  map.needsUpdate = true;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.92 });
  shingleMatCache.set(key, m);
  return m;
}
