import * as THREE from 'three';

export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export function angleLerp(a, b, t) {
  return a + wrapAngle(b - a) * t;
}
export const dampAngle = (a, b, lambda, dt) => angleLerp(a, b, 1 - Math.exp(-lambda * dt));

const matCache = new Map();
/** Cached PBR material. */
export function mat(color, opts = {}) {
  const key = color + '|' + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0.0,
    ...opts,
  });
  matCache.set(key, m);
  return m;
}

export function basicMat(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

/** Mesh shortcut with shadows. */
export function mesh(geo, material, opts = {}) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
  if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
  if (opts.scale) m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
  return m;
}

export function box(w, h, d, material, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  return mesh(geo, material, opts);
}

export function cyl(rTop, rBot, h, material, seg = 12, opts = {}) {
  return mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material, opts);
}

export function sphere(r, material, seg = 16, opts = {}) {
  return mesh(new THREE.SphereGeometry(r, seg, Math.max(8, Math.floor(seg * 0.75))), material, opts);
}

export function group(x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  return g;
}

/* ------------------------------------------------------------- collisions */

/**
 * Resolve a circle (entity footprint) against axis aligned boxes.
 * Boxes: { minX, maxX, minZ, maxZ, minY, maxY }.
 * Mutates pos {x,z}.
 */
export function resolveCircle(pos, radius, boxes, bodyMinY = 0, bodyMaxY = 1.8) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.disabled) continue;
    if (bodyMaxY <= b.minY + 0.02 || bodyMinY >= b.maxY - 0.02) continue;
    if (b.shape === 'circle') {
      const dxc = pos.x - b.x;
      const dzc = pos.z - b.z;
      const dc = Math.hypot(dxc, dzc);
      const rr = radius + b.r;
      if (dc > rr) continue;
      if (dc > 1e-5) {
        pos.x = b.x + (dxc / dc) * rr;
        pos.z = b.z + (dzc / dc) * rr;
      } else {
        pos.x = b.x + rr;
      }
      continue;
    }
    const cx = clamp(pos.x, b.minX, b.maxX);
    const cz = clamp(pos.z, b.minZ, b.maxZ);
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > radius * radius) continue;
    if (d2 > 1e-7) {
      const d = Math.sqrt(d2);
      pos.x = cx + (dx / d) * radius;
      pos.z = cz + (dz / d) * radius;
    } else {
      const pxMin = pos.x - b.minX;
      const pxMax = b.maxX - pos.x;
      const pzMin = pos.z - b.minZ;
      const pzMax = b.maxZ - pos.z;
      const m = Math.min(pxMin, pxMax, pzMin, pzMax);
      if (m === pxMin) pos.x = b.minX - radius;
      else if (m === pxMax) pos.x = b.maxX + radius;
      else if (m === pzMin) pos.z = b.minZ - radius;
      else pos.z = b.maxZ + radius;
    }
  }
  return pos;
}

/** Returns true when a point lies inside any box (2D check). */
export function pointInBoxes(x, z, boxes, pad = 0) {
  for (const b of boxes) {
    if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) return true;
  }
  return false;
}

/** Small deterministic PRNG for repeatable layouts. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const r = mulberry32(seed);
  return {
    next: r,
    range: (a, b) => a + r() * (b - a),
    int: (a, b) => Math.floor(a + r() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    chance: (p) => r() < p,
  };
}

/** Apply a soft contact shadow to any object (cheap blob). */
export function blobShadow(radius, opacity = 0.32) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, `rgba(0,0,0,${opacity})`);
  g.addColorStop(0.55, `rgba(0,0,0,${opacity * 0.45})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.renderOrder = 1;
  return m;
}
