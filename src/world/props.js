import * as THREE from 'three';
import { MATS, signTexture, sidingMaterial, shingleMaterial, stripeTexture } from './materials.js';
import { box, cyl, sphere, mesh, mat, rand, pick, makeRng, blobShadow } from '../core/utils.js';

export const PROXY_MAT = new THREE.MeshBasicMaterial({ visible: false });

/* ------------------------------------------------------------- utilities */

export function createCtx(group) {
  return {
    group,
    colliders: [],
    shootables: [],
    minimap: [],
    interactables: [],
    lights: [],
  };
}

export function toWorld(lx, lz, ox, oz, rotY) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  return { x: ox + lx * c + lz * s, z: oz - lx * s + lz * c };
}

export function addCollider(ctx, lx, lz, w, d, h, y, ox, oz, rotY, kind = 'wall') {
  const p = toWorld(lx, lz, ox, oz, rotY);
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const hw = (Math.abs(w * c) + Math.abs(d * s)) / 2;
  const hd = (Math.abs(w * s) + Math.abs(d * c)) / 2;
  const col = {
    minX: p.x - hw, maxX: p.x + hw,
    minZ: p.z - hd, maxZ: p.z + hd,
    minY: y, maxY: y + h, kind,
  };
  ctx.colliders.push(col);
  return col;
}

/** Помечает объект разрушаемым: он не мержится и реагирует на урон. */
export function markDestructible(obj, opts = {}) {
  const info = {
    hp: opts.hp ?? 70,
    kind: opts.kind ?? 'prop',
    debris: opts.debris ?? '#8a7a5a',
    pieces: opts.pieces ?? 9,
  };
  obj.userData.destructible = info;
  obj.traverse((o) => {
    if (o !== obj) o.userData.destructible = info;
    if (o.isMesh) o.userData.noMerge = true;
  });
  return obj;
}

export function addCircleCollider(ctx, x, z, r, h, y = 0, kind = 'prop') {
  const col = {
    shape: 'circle', x, z, r,
    minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r,
    minY: y, maxY: y + h, kind,
  };
  ctx.colliders.push(col);
  return col;
}

/** Точный коллайдер по мешам объекта (мировые координаты). */
export function addColliderFromMesh(ctx, obj, kind = 'wall', pad = 0.04) {
  obj.updateWorldMatrix(true, true);
  const b3 = new THREE.Box3().setFromObject(obj);
  const col = {
    minX: b3.min.x - pad, maxX: b3.max.x + pad,
    minZ: b3.min.z - pad, maxZ: b3.max.z + pad,
    minY: Math.max(0, b3.min.y), maxY: b3.max.y, kind,
  };
  ctx.colliders.push(col);
  return col;
}

export function addMinimap(ctx, lx, lz, w, d, color, ox, oz, rotY) {
  const p = toWorld(lx, lz, ox, oz, rotY);
  ctx.minimap.push({ x: p.x, z: p.z, w, d, color, rotY });
}

/** Invisible box that stops bullets and the camera. */
export function blocker(ctx, parent, w, h, d, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), PROXY_MAT);
  m.position.set(x, y, z);
  m.userData.noMerge = true;
  parent.add(m);
  ctx.shootables.push(m);
  return m;
}

function signFace(texture, w, h, opts = {}) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.72,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    side: THREE.DoubleSide,
  });
  const face = mesh(new THREE.PlaneGeometry(w, h), m, { cast: false, receive: false });
  face.position.z = 0.081;
  g.add(face);
  const back = face.clone();
  back.position.z = -0.081;
  back.rotation.y = Math.PI;
  g.add(back);
  return g;
}

export function signBoardFace(opts, w, h) {
  return signFace(signTexture(opts), w, h);
}

export function signBoard(ctx, parent, opts) {
  const { x = 0, y = 0, z = 0, w = 3.6, h = 0.9, rotY = 0, frame = '#2f2a22', texture } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const board = box(w + 0.16, h + 0.16, 0.14, mat(frame, { roughness: 0.8 }), { pos: [0, 0, 0] });
  g.add(board);
  g.add(signFace(texture, w, h, { emissive: opts.emissive, emissiveIntensity: opts.emissiveIntensity }));
  parent.add(g);
  return g;
}

function windowUnit(parent, opts) {
  const { x, y, z, w = 1.05, h = 1.25, rotY = 0, lit = false, shutters = null } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.add(box(w + 0.18, h + 0.18, 0.1, MATS.trim, { pos: [0, 0, 0] }));
  const glass = lit ? MATS.glassLit : MATS.glass;
  g.add(box(w, h, 0.05, glass, { pos: [0, 0, 0.05], cast: false }));
  g.add(box(0.035, h, 0.05, MATS.trim, { pos: [0, 0, 0.085], cast: false }));
  g.add(box(w, 0.035, 0.05, MATS.trim, { pos: [0, 0, 0.085], cast: false }));
  g.add(box(w + 0.4, 0.09, 0.22, MATS.trim, { pos: [0, -h / 2 - 0.13, 0.06] }));
  if (shutters) {
    const sm = mat(shutters, { roughness: 0.85 });
    for (const sgn of [-1, 1]) {
      const sh = box(0.3, h * 1.02, 0.05, sm, { pos: [sgn * (w / 2 + 0.26), 0, 0.055] });
      sh.rotation.y = sgn * 0.12;
      g.add(sh);
    }
  }
  parent.add(g);
  return g;
}

function doorUnit(parent, opts) {
  const { x, y = 0, z, rotY = 0, color = '#5a3d2b', glassDoor = false } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.add(box(1.34, 2.45, 0.1, MATS.trim, { pos: [0, 1.18, 0] }));
  g.add(box(1.05, 2.2, 0.1, mat(color, { roughness: 0.6 }), { pos: [0, 1.12, 0.03] }));
  if (glassDoor) {
    g.add(box(0.7, 0.9, 0.05, MATS.glassLit, { pos: [0, 1.55, 0.1], cast: false }));
  }
  g.add(box(0.28, 0.42, 0.03, mat(color, { roughness: 0.55 }), { pos: [0, 0.55, 0.09] }));
  g.add(box(0.3, 0.05, 0.05, MATS.trim, { pos: [0, 0.9, 0.09] }));
  g.add(sphere(0.055, MATS.chrome, 8, { pos: [0.36, 1.05, 0.13], cast: false }));
  g.add(box(1.5, 0.14, 0.42, MATS.concrete, { pos: [0, 0.03, 0.2] }));
  parent.add(g);
  return g;
}

/** Picket fence with a centred gate gap. Returns group in local space. */
export function picketFence(length, opts = {}) {
  const { color = '#e6ddc9', height = 0.95, gate = 2.4, gateSide = true } = opts;
  const g = new THREE.Group();
  const fm = mat(color, { roughness: 0.85 });
  const postGeo = new THREE.BoxGeometry(0.11, height + 0.2, 0.11);
  const railGeo = new THREE.BoxGeometry(length, 0.07, 0.05);
  const segments = gate > 0
    ? [[-length / 2, -gate / 2], [gate / 2, length / 2]]
    : [[-length / 2, length / 2]];
  for (const [a, b] of segments) {
    const segLen = b - a;
    if (segLen <= 0.1) continue;
    const cx = (a + b) / 2;
    for (const y of [0.42, 0.78]) {
      g.add(box(segLen, 0.075, 0.05, fm, { pos: [cx, y, 0] }));
    }
    // pickets
    const n = Math.max(2, Math.round(segLen / 0.24));
    const picketGeo = new THREE.BoxGeometry(0.075, height, 0.035);
    const inst = new THREE.InstancedMesh(picketGeo, fm, n);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const px = a + (i + 0.5) * (segLen / n);
      mtx.makeTranslation(px, height / 2, 0.012);
      inst.setMatrixAt(i, mtx);
    }
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.userData.noMerge = true; // instanced, keep as is
    g.add(inst);
  }
  // posts
  const postXs = gate > 0
    ? [-length / 2, -gate / 2, gate / 2, length / 2]
    : [-length / 2, 0, length / 2];
  for (const px of postXs) {
    g.add(box(0.14, height + 0.28, 0.14, fm, { pos: [px, (height + 0.28) / 2, 0] }));
    g.add(box(0.19, 0.07, 0.19, fm, { pos: [px, height + 0.26, 0] }));
  }
  if (gateSide) {
    // little gate leaf swung open
    const leaf = new THREE.Group();
    leaf.position.set(-gate / 2, 0, 0);
    for (let i = 0; i < 7; i++) {
      leaf.add(box(0.07, height * 0.9, 0.035, fm, { pos: [i * 0.16 + 0.06, height * 0.45, 0] }));
    }
    leaf.add(box(1.1, 0.07, 0.04, fm, { pos: [0.55, 0.3, 0] }));
    leaf.add(box(1.1, 0.07, 0.04, fm, { pos: [0.55, 0.7, 0] }));
    leaf.rotation.y = -0.9;
    g.add(leaf);
  }
  markDestructible(g, { hp: 150, kind: 'fence', debris: '#e0d6bf', pieces: 14 });
  return g;
}

/** Wire/wood pasture fence. */
export function farmFence(length, opts = {}) {
  const g = new THREE.Group();
  const wood = MATS.darkWood;
  const posts = Math.max(2, Math.round(length / 3));
  const step = length / posts;
  for (let i = 0; i <= posts; i++) {
    const px = -length / 2 + i * step;
    g.add(box(0.14, 1.25, 0.14, wood, { pos: [px, 0.62, 0] }));
    if (i < posts) {
      g.add(box(step, 0.09, 0.06, wood, { pos: [px + step / 2, 0.95, 0] }));
      g.add(box(step, 0.07, 0.05, wood, { pos: [px + step / 2, 0.55, 0] }));
    }
  }
  return g;
}

/* ------------------------------------------------------------------ house */

const HOUSE_WALLS = ['#d9cbaa', '#c9b89b', '#b9c4b0', '#c9a98f', '#a9b7bf', '#d8d3c7', '#b8a58c', '#a6b39c', '#cfc0a4'];
const HOUSE_ROOFS = ['#5b4b42', '#464b51', '#7c5143', '#3f4a42', '#6a5a4a', '#584238'];
const SHUTTERS = ['#46503f', '#6b3f33', '#3c4a55', '#5c4a30', '#3d5a4c'];

export function buildHouse(ctx, o) {
  const rng = makeRng(o.seed ?? 1);
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = o.w ?? rng.range(7.2, 9.4);
  const d = o.d ?? rng.range(7, 8.6);
  const stories = o.stories ?? (rng.chance(0.45) ? 2 : 1);
  const wall = o.wall ?? rng.pick(HOUSE_WALLS);
  const roofCol = o.roof ?? rng.pick(HOUSE_ROOFS);
  const wallH = stories * 2.55 + 0.2;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  // foundation + walls
  g.add(box(w + 0.35, 0.5, d + 0.35, MATS.concrete, { pos: [0, 0.25, 0] }));
  const siding = sidingMaterial(wall, Math.max(1, w / 2.6), Math.max(1, wallH / 2.4));
  const walls = box(w, wallH, d, siding, { pos: [0, 0.5 + wallH / 2, 0] });
  g.add(walls);
  // corner trim
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(box(0.16, wallH, 0.16, MATS.trim, { pos: [sx * (w / 2 - 0.02), 0.5 + wallH / 2, sz * (d / 2 - 0.02)] }));
  }
  g.add(box(w + 0.2, 0.2, d + 0.2, MATS.trim, { pos: [0, 0.5 + wallH + 0.02, 0] }));

  const roofY = 0.5 + wallH + 0.12;
  const roofH = Math.min(2.8, d * 0.34);
  const hd = d / 2 + 0.85;
  const slope = Math.atan2(roofH, hd);
  const slopeLen = Math.hypot(hd, roofH) + 0.15;
  const shingles = shingleMaterial(roofCol, Math.max(2, w / 2.2), Math.max(1, slopeLen / 2));
  for (const sz of [1, -1]) {
    const slab = box(w + 1.5, 0.16, slopeLen, shingles, {
      pos: [0, roofY + roofH / 2, sz * hd / 2],
      rot: [sz * slope, 0, 0],
    });
    g.add(slab);
  }
  g.add(box(w + 1.55, 0.14, 0.22, mat('#3c3a35', { roughness: 0.8 }), { pos: [0, roofY + roofH + 0.02, 0] }));
  // gable ends
  for (const sx of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2, 0);
    shape.lineTo(d / 2, 0);
    shape.lineTo(0, roofH);
    shape.closePath();
    const gm = mat(wall, { roughness: 0.9 });
    const geo = new THREE.ShapeGeometry(shape);
    const gm2 = mesh(geo, gm, { cast: true, receive: true });
    gm2.rotation.y = sx * Math.PI / 2;
    gm2.position.set(sx * w / 2, roofY, 0);
    g.add(gm2);
  }

  // chimney
  const chx = (rng.chance(0.5) ? -1 : 1) * w * 0.26;
  g.add(box(0.7, 2.4, 0.7, MATS.brick, { pos: [chx, roofY + roofH * 0.9, -d * 0.18] }));
  g.add(box(0.85, 0.16, 0.85, MATS.concrete, { pos: [chx, roofY + roofH * 0.9 + 1.2, -d * 0.18] }));

  // front door + porch
  const doorX = 0;
  doorUnit(g, { x: doorX, z: d / 2 + 0.06, color: rng.pick(['#5a3d2b', '#3d4a3a', '#6b3a2c', '#2f3d4a']), glassDoor: rng.chance(0.4) });
  const porchW = 4.6, porchD = 1.9;
  g.add(box(porchW, 0.26, porchD, MATS.concrete, { pos: [0, 0.13, d / 2 + porchD / 2 + 0.05] }));
  g.add(box(porchW + 0.2, 0.1, porchD + 0.1, MATS.trim, { pos: [0, 0.3, d / 2 + porchD / 2 + 0.05] }));
  for (let i = 0; i < 2; i++) {
    g.add(box(2.2 - i * 0.35, 0.18, 0.42, MATS.concrete, { pos: [0, 0.09 + i * 0.02, d / 2 + porchD + 0.35 + i * 0.4] }));
  }
  const postX = porchW / 2 - 0.2;
  const postZ = d / 2 + porchD;
  for (const sx of [-1, 1]) {
    g.add(box(0.16, 2.6, 0.16, MATS.trim, { pos: [sx * postX, 1.5, postZ] }));
    g.add(box(0.26, 0.12, 0.26, MATS.trim, { pos: [sx * postX, 2.78, postZ] }));
  }
  g.add(box(porchW + 0.5, 0.16, porchD + 0.7, mat(wall, { roughness: 0.9 }), { pos: [0, 2.9, d / 2 + porchD / 2 - 0.1], rot: [0.06, 0, 0] }));
  g.add(box(porchW + 0.6, 0.13, 0.16, MATS.trim, { pos: [0, 2.82, postZ + 0.25] }));
  // porch railing
  for (const sx of [-1, 1]) {
    const rx = sx * (postX - 0.1);
    g.add(box(0.9, 0.09, 0.08, MATS.trim, { pos: [sx * (porchW / 2 - 0.55), 1.0, postZ] }));
    g.add(box(0.9, 0.09, 0.08, MATS.trim, { pos: [sx * (porchW / 2 - 0.55), 0.55, postZ] }));
    for (let i = 0; i < 3; i++) {
      g.add(box(0.05, 0.5, 0.05, MATS.trim, { pos: [sx * (porchW / 2 - 0.3 - i * 0.3), 0.78, postZ], cast: false }));
    }
  }

  // windows
  const shutCol = rng.chance(0.55) ? rng.pick(SHUTTERS) : null;
  const winCount = Math.max(1, Math.floor(w / 3));
  for (let floor = 0; floor < stories; floor++) {
    const wy = 0.5 + 1.55 + floor * 2.55;
    for (let i = 0; i < winCount; i++) {
      const wx = -w / 2 + (i + 0.5) * (w / winCount);
      if (Math.abs(wx - doorX) < 1.3 && floor === 0) continue;
      windowUnit(g, { x: wx, y: wy, z: d / 2 + 0.06, w: 1.0, h: 1.3, lit: rng.chance(0.25), shutters: shutCol });
    }
    for (const sx of [-1, 1]) {
      windowUnit(g, { x: sx * (w / 2 + 0.06), y: wy, z: 0, w: 1.0, h: 1.25, rotY: sx * Math.PI / 2, lit: rng.chance(0.2), shutters: shutCol });
      windowUnit(g, { x: sx * (w / 2 + 0.06), y: wy, z: -d * 0.28, w: 0.9, h: 1.2, rotY: sx * Math.PI / 2, lit: false });
    }
    windowUnit(g, { x: 0, y: wy, z: -d / 2 - 0.06, w: 1.1, h: 1.2, rotY: Math.PI, lit: rng.chance(0.2) });
  }

  // porch lamp
  g.add(box(0.18, 0.24, 0.18, MATS.darkMetal, { pos: [doorX + 0.95, 2.5, d / 2 + 0.14] }));

  // front path
  const pathLen = 3.2;
  for (let i = 0; i < 4; i++) {
    g.add(box(1.15, 0.09, 0.62, MATS.concrete, { pos: [0, 0.045, d / 2 + porchD + 1.5 + i * 0.72], cast: false }));
  }

  // front picket fence + gate + mailbox
  const fenceZ = d / 2 + porchD + pathLen + 2.6;
  const fenceLen = Math.min(w + 5.5, 12.5);
  const fence = picketFence(fenceLen, { color: rng.pick(['#e6ddc9', '#d7cbb2', '#c9d0c3']), gate: 2.6 });
  fence.position.set(0, 0, fenceZ);
  g.add(fence);
  const gateHalf = 1.3;
  const segW = fenceLen / 2 - gateHalf;
  for (const sgn of [-1, 1]) {
    addCollider(ctx, sgn * (fenceLen / 2 + gateHalf) / 2, fenceZ, segW, 0.3, 1.05, 0, x, z, rotY, 'fence');
  }

  const mailboxX = 1.1;
  const mb = new THREE.Group();
  mb.position.set(mailboxX, 0, fenceZ - 0.2);
  mb.add(box(0.1, 1.05, 0.1, MATS.darkWood, { pos: [0, 0.52, 0] }));
  mb.add(box(0.34, 0.3, 0.55, mat('#4b5b5f', { roughness: 0.7 }), { pos: [0, 1.16, 0] }));
  mb.add(cyl(0.17, 0.17, 0.35, mat('#4b5b5f', { roughness: 0.7 }), 10, { pos: [0, 1.33, 0], rot: [Math.PI / 2, 0, 0], scale: [2, 1, 1] }));
  markDestructible(mb, { hp: 30, kind: 'mailbox', debris: '#4b5b5f', pieces: 6 });
  g.add(mb);

  // yard greenery
  const yard = new THREE.Group();
  const bushPositions = [
    [-w / 2 + 0.7, d / 2 + 0.7],
    [w / 2 - 0.7, d / 2 + 0.7],
    [w / 2 + 0.9, -d / 2 + 1.2],
  ];
  for (const [bx, bz] of bushPositions) {
    if (rng.chance(0.85)) yard.add(makeBush(rng));
  }
  yard.children.forEach((b, i) => {
    const p = bushPositions[i % bushPositions.length];
    b.position.set(p[0], 0, p[1]);
  });
  g.add(yard);
  const treeSide = rng.chance(0.5) ? -1 : 1;
  const tree = makeTree(rng, rng.chance(0.3) ? 'pine' : 'oak', rng.range(0.8, 1.2));
  tree.position.set(treeSide * (w / 2 + 2.4), 0, fenceZ + 1.2);
  g.add(tree);
  g.add(blobShadow(1.3, 0.22).translateX(treeSide * (w / 2 + 2.4)).translateZ(fenceZ + 1.2));

  // register world footprint
  addCollider(ctx, 0, 0, w + 0.1, d + 0.1, wallH + 0.5, 0, x, z, rotY, 'house');
  const p = toWorld(0, 0, x, z, rotY);
  blocker(ctx, g, w, wallH + roofH + 0.6, d, 0, (wallH + roofH + 0.6) / 2, 0);
  ctx.minimap.push({ x: p.x, z: p.z, w: w + 0.4, d: d + 0.4, color: '#8d7256', rotY });
  return g;
}

/* ------------------------------------------------------------- small props */

export function makeTree(rng = makeRng(7), type = 'oak', scale = 1) {
  const g = new THREE.Group();
  const leafMats = [MATS.leaf, MATS.leafWarm, MATS.leafDry];
  const leafMat = rng ? rng.pick(leafMats) : MATS.leaf;
  const h = (type === 'pine' ? rng.range(5.5, 8) : rng.range(4.4, 6.4)) * scale;
  const trunkH = type === 'pine' ? h * 0.5 : h * 0.62;
  const trunkR = 0.14 * scale * (type === 'pine' ? 0.9 : 1.1);
  const trunk = cyl(trunkR * 0.7, trunkR * 1.25, trunkH, MATS.bark, 7, { pos: [0, trunkH / 2, 0] });
  g.add(trunk);
  if (type === 'pine') {
    const layers = 4;
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const r = (1.9 - t * 1.25) * scale;
      const y = trunkH + t * h * 0.52;
      const cone = mesh(new THREE.ConeGeometry(r, 2.4 * scale, 8), leafMat, { pos: [0, y, 0] });
      cone.rotation.y = rng.range(0, 6.28);
      g.add(cone);
    }
  } else {
    // branching limbs
    const limbCount = 3;
    for (let i = 0; i < limbCount; i++) {
      const a = (i / limbCount) * Math.PI * 2 + rng.range(0, 1);
      const len = rng.range(1.2, 2.0) * scale;
      const limb = cyl(0.05 * scale, 0.09 * scale, len, MATS.bark, 5, {
        pos: [Math.cos(a) * len * 0.3, trunkH + len * 0.32, Math.sin(a) * len * 0.3],
        rot: [Math.cos(a) * 0.75, 0, -Math.sin(a) * 0.75],
      });
      g.add(limb);
    }
    const blobs = 4 + (rng ? rng.int(0, 2) : 1);
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * Math.PI * 2 + rng.range(0, 0.8);
      const r = rng.range(1.1, 1.75) * scale;
      const dist = rng.range(0.2, 1.25) * scale;
      const foli = mesh(new THREE.IcosahedronGeometry(r, 0), leafMat, {
        pos: [Math.cos(a) * dist, trunkH + rng.range(0.5, 1.9) * scale, Math.sin(a) * dist],
      });
      foli.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
      foli.scale.y = rng.range(0.75, 1.05);
      g.add(foli);
    }
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.solid = { circle: true, r: trunkR * 1.45 + 0.05, h: trunkH };
  return g;
}

export function makeBush(rng = makeRng(3), scale = 1) {
  const g = new THREE.Group();
  const leafMat = rng.pick([MATS.leaf, MATS.leafWarm, MATS.leafDry]);
  const n = 2 + rng.int(0, 2);
  for (let i = 0; i < n; i++) {
    const r = rng.range(0.3, 0.55) * scale;
    const b = mesh(new THREE.IcosahedronGeometry(r, 0), leafMat, {
      pos: [rng.range(-0.4, 0.4) * scale, r * 0.85, rng.range(-0.4, 0.4) * scale],
    });
    g.add(b);
  }
  return g;
}

export function makeRock(rng, scale = 1) {
  const r = rng.range(0.3, 0.8) * scale;
  const rock = mesh(new THREE.DodecahedronGeometry(r, 0), mat(rng.pick(['#8b8578', '#77736a', '#9a9284']), { roughness: 1, flatShading: true }), {
    pos: [0, r * 0.55, 0],
  });
  rock.rotation.set(rng.range(0, 3), rng.range(0, 6), rng.range(0, 3));
  rock.scale.y = rng.range(0.55, 0.85);
  const g = new THREE.Group();
  g.add(rock);
  g.userData.solid = { circle: true, r: r * 0.95, h: r * 1.3 };
  return g;
}

export function buildHayBale(rng, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const bale = cyl(0.66, 0.66, 1.3, MATS.hay, 12, { pos: [0, 0.66, 0], rot: [0, 0, Math.PI / 2] });
  g.add(bale);
  for (const sx of [-0.55, 0.55]) {
    const ring = mesh(new THREE.TorusGeometry(0.67, 0.025, 4, 12), mat('#8a6c35'), { pos: [sx, 0.66, 0] });
    ring.rotation.y = Math.PI / 2;
    g.add(ring);
  }
  g.userData.solid = { circle: true, r: 0.72, h: 1.35 };
  markDestructible(g, { hp: 45, kind: 'hay', debris: '#c7a75a', pieces: 9 });
  return g;
}

export function makeBarrel(color = '#7a4a33', fire = false) {
  const g = new THREE.Group();
  g.userData.solid = { circle: true, r: 0.38, h: 1.15 };
  markDestructible(g, { hp: 60, kind: 'barrel', debris: color, pieces: 8 });
  const b = cyl(0.32, 0.32, 0.9, mat(color, { roughness: 0.8, metalness: 0.25 }), 12, { pos: [0, 0.45, 0] });
  g.add(b);
  for (const y of [0.18, 0.72]) {
    g.add(cyl(0.335, 0.335, 0.06, MATS.rust, 12, { pos: [0, y, 0] }));
  }
  if (fire) {
    const flame = mesh(new THREE.ConeGeometry(0.26, 0.7, 6), new THREE.MeshBasicMaterial({ color: 0xffa23c, transparent: true, opacity: 0.85 }), {
      pos: [0, 1.1, 0], cast: false, receive: false,
    });
    g.add(flame);
    const light = new THREE.PointLight(0xff8a3c, 4, 7, 2);
    light.position.set(0, 1.4, 0);
    g.add(light);
    g.userData.flame = flame;
  }
  return g;
}

export function buildBarrel(ctx, x, z, color = '#7a4a33', rotY = 0, fire = false) {
  const g = makeBarrel(color, fire);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  return g;
}

export function buildBench(x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const wood = MATS.wood;
  g.add(box(1.9, 0.09, 0.5, wood, { pos: [0, 0.48, 0] }));
  g.add(box(1.9, 0.09, 0.42, wood, { pos: [0, 0.95, -0.26], rot: [-0.18, 0, 0] }));
  for (const sx of [-0.8, 0.8]) {
    g.add(box(0.08, 0.48, 0.08, MATS.darkMetal, { pos: [sx, 0.24, 0.18] }));
    g.add(box(0.08, 0.48, 0.08, MATS.darkMetal, { pos: [sx, 0.24, -0.18] }));
    g.add(box(0.08, 0.55, 0.08, MATS.darkMetal, { pos: [sx, 0.72, -0.24] }));
  }
  g.userData.solid = { box: true, h: 0.95 };
  markDestructible(g, { hp: 95, kind: 'bench', debris: '#8a6a44', pieces: 10 });
  return g;
}

export function buildTrashBin(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.add(cyl(0.28, 0.24, 0.85, mat('#44524a', { roughness: 0.85 }), 10, { pos: [0, 0.43, 0] }));
  g.add(cyl(0.3, 0.3, 0.07, MATS.darkMetal, 10, { pos: [0, 0.88, 0] }));
  g.userData.solid = { circle: true, r: 0.32, h: 0.95 };
  markDestructible(g, { hp: 55, kind: 'bin', debris: '#44524a', pieces: 7 });
  return g;
}

/* ------------------------------------------------------------------ store */

export function buildStore(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 14, d = 9.5, h = 4.4;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  g.add(box(w + 0.5, 0.4, d + 0.5, MATS.concrete, { pos: [0, 0.2, 0] }));
  g.add(box(w, h, d, sidingMaterial('#cfc3a8', 5, 2), { pos: [0, 0.4 + h / 2, 0] }));
  // parapet
  g.add(box(w + 0.4, 0.7, 0.4, MATS.brick, { pos: [0, 0.4 + h + 0.2, d / 2 + 0.05] }));
  g.add(box(w + 0.4, 0.5, 0.35, MATS.brick, { pos: [0, 0.4 + h + 0.1, -d / 2 - 0.05] }));
  g.add(box(0.4, 0.5, d + 0.4, MATS.brick, { pos: [w / 2 + 0.05, 0.4 + h + 0.1, 0] }));
  g.add(box(0.4, 0.5, d + 0.4, MATS.brick, { pos: [-w / 2 - 0.05, 0.4 + h + 0.1, 0] }));
  g.add(box(w, 0.25, d, mat('#5a5851'), { pos: [0, 0.4 + h + 0.1, 0] }));

  // storefront glazing
  for (const sx of [-1, 1]) {
    const paneW = 4.6;
    g.add(box(paneW, 2.1, 0.12, MATS.trim, { pos: [sx * 3.7, 1.95, d / 2 + 0.02] }));
    g.add(box(paneW - 0.24, 1.9, 0.08, MATS.glass, { pos: [sx * 3.7, 1.95, d / 2 + 0.06], cast: false }));
    g.add(box(0.06, 1.9, 0.1, MATS.trim, { pos: [sx * 3.7, 1.95, d / 2 + 0.12], cast: false }));
  }
  // double doors
  for (const sx of [-1, 1]) {
    g.add(box(0.08, 2.2, 0.12, MATS.trim, { pos: [sx * 0.55, 1.5, d / 2 + 0.02] }));
    g.add(box(1.0, 2.0, 0.06, MATS.glass, { pos: [sx * 0.05, 1.45, d / 2 + 0.07], cast: false }));
  }
  g.add(box(2.4, 0.2, 0.2, MATS.trim, { pos: [0, 2.8, d / 2 + 0.05] }));

  // striped awning across the front
  const st = stripeTexture('#a8402f', '#efe5cf');
  const awMat = new THREE.MeshStandardMaterial({ map: st, roughness: 0.9, side: THREE.DoubleSide });
  const awning = box(w - 0.6, 0.12, 2.1, awMat, { pos: [0, 3.25, d / 2 + 1.0], rot: [0.22, 0, 0] });
  g.add(awning);
  for (const sx of [-1, 1]) {
    g.add(cyl(0.05, 0.05, 2.3, MATS.darkMetal, 6, { pos: [sx * (w / 2 - 0.7), 2.2, d / 2 + 1.8], rot: [0.2, 0, 0] }));
  }

  // sign
  const sign = signBoard(ctx, g, {
    y: 3.9, z: d / 2 + 0.12, w: 8.4, h: 1.0,
    texture: signTexture({ text: "MARLOW'S GENERAL STORE", sub: 'ТОВАРЫ · ПАТРОНЫ · ЛЁД · ПОЧТА', bg: '#25342c', fg: '#f0e6cd', accent: '#d9a33f', key: 'store' }),
    emissive: 0x1a1408, emissiveIntensity: 0.4,
  });
  sign.position.y = 3.75;

  // exterior clutter
  for (let i = 0; i < 3; i++) {
    const crate = new THREE.Group();
    crate.position.set(-w / 2 + 1.1 + i * 0.75, 0.7, d / 2 + 1.6);
    crate.add(box(0.7, 0.6, 0.7, MATS.wood, { pos: [0, 0, 0] }));
    crate.add(box(0.72, 0.07, 0.72, MATS.darkWood, { pos: [0, 0.2, 0] }));
    markDestructible(crate, { hp: 40, kind: 'crate', debris: '#8a6a44', pieces: 7 });
    g.add(crate);
  }
  const storeBarrel = makeBarrel('#6c5136');
  storeBarrel.position.set(-w / 2 + 0.9, 0, d / 2 + 2.7);
  g.add(storeBarrel);
  // produce stand
  const stand = new THREE.Group();
  stand.position.set(w / 2 - 2.2, 0, d / 2 + 1.9);
  stand.add(box(2.2, 0.12, 1.0, MATS.wood, { pos: [0, 0.85, 0], rot: [-0.15, 0, 0] }));
  for (const sx of [-0.95, 0.95]) stand.add(box(0.1, 0.85, 0.1, MATS.darkWood, { pos: [sx, 0.42, 0] }));
  for (let i = 0; i < 9; i++) {
    const c = ['#c4562e', '#8fa33f', '#d4a13a', '#a8402f'][i % 4];
    stand.add(sphere(0.11, mat(c, { roughness: 0.65 }), 8, { pos: [-0.9 + (i % 5) * 0.42, 1.0, -0.25 + Math.floor(i / 5) * 0.4] }));
  }
  g.add(stand);
  // ice chest
  g.add(box(1.6, 0.9, 0.8, mat('#c9ccc4', { roughness: 0.5, metalness: 0.2 }), { pos: [w / 2 - 3.6, 0.45, d / 2 + 2.2] }));
  g.add(box(1.62, 0.1, 0.82, MATS.darkMetal, { pos: [w / 2 - 3.6, 0.92, d / 2 + 2.2] }));

  // back door + vents
  g.add(box(1.2, 2.2, 0.1, MATS.darkMetal, { pos: [w / 2 - 1.6, 1.3, -d / 2 - 0.06] }));
  for (let i = 0; i < 2; i++) {
    g.add(box(0.8, 0.8, 0.5, MATS.metal, { pos: [-w / 2 + 2.2 + i * 2.4, h + 0.1, -2.2] }));
  }

  addCollider(ctx, 0, 0, w + 0.12, d + 0.12, h + 0.8, 0, x, z, rotY, 'store');
  blocker(ctx, g, w + 0.4, h + 0.8, d + 0.4, 0, (h + 0.8) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.5, d + 0.5, '#a0573a', x, z, rotY);
  const door = toWorld(0, d / 2 + 1.4, x, z, rotY);
  ctx.interactables.push({ type: 'store', x: door.x, z: door.z, radius: 2.6, label: 'Магазин Марлоу' });
  // parking lot slab in front
  const lot = box(w + 2, 0.07, 10, new THREE.MeshStandardMaterial({ map: MATS.road.map, roughness: 0.95, color: 0xa8a8a8 }), { pos: [0, 0.035, d / 2 + 6.4], cast: false });
  g.add(lot);
  return g;
}

/* ------------------------------------------------------------------ diner */

export function buildDiner(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 12, d = 8, h = 3.6;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  g.add(box(w + 0.5, 0.35, d + 0.5, MATS.concrete, { pos: [0, 0.17, 0] }));
  g.add(box(w, 1.1, d, mat('#2f4a46', { roughness: 0.5, metalness: 0.25 }), { pos: [0, 0.85, 0] }));
  g.add(box(w, h - 1.1, d, mat('#e4dcc7', { roughness: 0.7 }), { pos: [0, 0.35 + (h - 1.1) / 2 + 0.5, 0] }));
  g.add(box(w + 0.5, 0.5, d + 0.5, mat('#9e3f31', { roughness: 0.75 }), { pos: [0, 0.35 + h + 0.15, 0] }));
  // rounded diner roof highlight
  g.add(box(w + 0.2, 0.16, d + 1.2, MATS.chrome, { pos: [0, h + 1.35, 0.3] }));

  // wrap-around windows
  for (let i = 0; i < 4; i++) {
    g.add(box(2.3, 1.6, 0.1, MATS.trim, { pos: [-4.2 + i * 2.8, 2.0, d / 2 + 0.03], cast: false }));
    g.add(box(2.1, 1.45, 0.06, MATS.glassLit, { pos: [-4.2 + i * 2.8, 2.0, d / 2 + 0.08], cast: false }));
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      g.add(box(0.1, 1.5, 2.0, MATS.trim, { pos: [sx * (w / 2 + 0.02), 2.0, -2 + i * 3], cast: false }));
      g.add(box(0.06, 1.35, 1.85, MATS.glassLit, { pos: [sx * (w / 2 + 0.06), 2.0, -2 + i * 3], cast: false }));
    }
  }
  // door
  doorUnit(g, { x: 2.6, z: d / 2 + 0.07, color: '#31504b', glassDoor: true });
  // entrance canopy + neon
  g.add(box(4.2, 0.15, 2.0, mat('#9e3f31', { roughness: 0.8 }), { pos: [2.2, 3.2, d / 2 + 1.0], rot: [0.12, 0, 0] }));
  const neonMat = new THREE.MeshBasicMaterial({ color: 0xff6b4a });
  g.add(mesh(new THREE.BoxGeometry(3.4, 0.08, 0.08), neonMat, { pos: [2.2, 3.05, d / 2 + 1.95], cast: false }));
  const neonSign = signBoard(ctx, g, {
    y: 4.6, z: d / 2 + 0.15, w: 6.2, h: 1.1,
    texture: signTexture({ text: "ROSIE'S DINER", sub: 'КОФЕ · ПИРОГ · ОТКРЫТО ДО 22:00', bg: '#8f2f28', fg: '#ffe9c9', accent: '#ffd075', key: 'diner' }),
    emissive: 0x552211, emissiveIntensity: 0.9,
  });
  // roof sign posts
  for (const sx of [-1, 1]) {
    g.add(cyl(0.06, 0.06, 1.4, MATS.darkMetal, 6, { pos: [sx * 2.8, 4.1, d / 2 + 0.3] }));
  }

  // outdoor seating
  for (let i = 0; i < 2; i++) {
    const px = -3.4 + i * 3.0;
    const t = new THREE.Group();
    t.position.set(px, 0, d / 2 + 3.2);
    t.add(cyl(0.06, 0.06, 0.72, MATS.darkMetal, 8, { pos: [0, 0.36, 0] }));
    t.add(cyl(0.65, 0.65, 0.07, mat('#b64a38'), 16, { pos: [0, 0.74, 0] }));
    for (const a of [0, 2.1, 4.2]) {
      const c = new THREE.Group();
      c.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
      c.add(box(0.42, 0.06, 0.42, mat('#b64a38'), { pos: [0, 0.45, 0] }));
      c.add(box(0.42, 0.5, 0.06, mat('#b64a38'), { pos: [0, 0.7, -0.2] }));
      c.rotation.y = -a + Math.PI / 2;
      t.add(c);
    }
    g.add(t);
  }
  // string lights
  for (let i = 0; i < 7; i++) {
    g.add(sphere(0.06, new THREE.MeshBasicMaterial({ color: 0xffdca0 }), 6, { pos: [-4 + i * 1.35, 3.35, d / 2 + 2.2], cast: false }));
  }

  addCollider(ctx, 0, 0, w + 0.12, d + 0.12, h + 1, 0, x, z, rotY, 'diner');
  blocker(ctx, g, w + 0.4, h + 1.2, d + 0.4, 0, (h + 1.2) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.5, d + 0.5, '#b4552f', x, z, rotY);
  const door = toWorld(2.6, d / 2 + 1.3, x, z, rotY);
  ctx.interactables.push({ type: 'diner', x: door.x, z: door.z, radius: 2.4, label: 'Закусочная Рози' });
  return g;
}

/* ----------------------------------------------------------- gas station */

export function buildGasStation(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  // concrete pad
  g.add(box(20, 0.12, 15, MATS.concrete, { pos: [0, 0.06, 0], cast: false }));
  // kiosk
  const kx = -6.5, kz = -3.4, kw = 6.4, kd = 5.0, kh = 3.2;
  g.add(box(kw, kh, kd, sidingMaterial('#ddd3bb', 3, 2), { pos: [kx, kh / 2, kz] }));
  g.add(box(kw + 0.6, 0.3, kd + 0.6, mat('#2f4a46', { roughness: 0.8 }), { pos: [kx, kh + 0.12, kz] }));
  g.add(box(3.4, 1.7, 0.08, MATS.glass, { pos: [kx, 1.9, kz + kd / 2 + 0.03], cast: false }));
  g.add(box(1.0, 2.1, 0.1, MATS.glass, { pos: [kx + 2.2, 1.25, kz + kd / 2 + 0.03], cast: false }));
  g.add(box(3.6, 0.16, 0.5, MATS.trim, { pos: [kx, 2.85, kz + kd / 2 + 0.2] }));
  signBoard(ctx, g, {
    x: kx, y: 3.6, z: kz + kd / 2 + 0.05, w: 4.6, h: 0.8,
    texture: signTexture({ text: 'HOLLOW CREEK FUEL', sub: 'SAVE · 24/7', bg: '#243a3b', fg: '#f4ecd9', accent: '#e0a93c', key: 'gas' }),
  });
  // canopy
  const canopyY = 4.6;
  g.add(box(13, 0.45, 9, mat('#e8e1ce', { roughness: 0.7 }), { pos: [2.5, canopyY, 0] }));
  g.add(box(13.4, 0.3, 9.4, mat('#a8402f', { roughness: 0.75 }), { pos: [2.5, canopyY - 0.35, 0] }));
  g.add(box(13, 0.12, 0.3, new THREE.MeshBasicMaterial({ color: 0xffe9bf }), { pos: [2.5, canopyY - 0.55, 0], cast: false }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(box(0.4, canopyY, 0.4, MATS.metal, { pos: [2.5 + sx * 5.6, canopyY / 2, sz * 3.4] }));
  }
  // pumps
  for (const pz of [-2.0, 2.0]) {
    g.add(box(3.6, 0.2, 1.6, MATS.concrete, { pos: [3.2, 0.2, pz] }));
    for (const px of [2.4, 4.0]) {
      const pump = new THREE.Group();
      pump.position.set(px, 0.3, pz);
      pump.add(box(0.7, 1.5, 0.5, mat('#c9c4b6', { roughness: 0.5 }), { pos: [0, 0.75, 0] }));
      pump.add(box(0.62, 0.5, 0.04, mat('#26332f'), { pos: [0, 1.15, 0.26], cast: false }));
      pump.add(box(0.5, 0.1, 0.04, new THREE.MeshBasicMaterial({ color: 0xffcf80 }), { pos: [0, 1.15, 0.29], cast: false }));
      pump.add(cyl(0.05, 0.05, 0.32, MATS.rubber, 6, { pos: [0.4, 0.95, 0], rot: [0, 0, 0.3] }));
      g.add(pump);
    }
  }
  // price sign by the road
  const priceTex = signTexture({
    text: '2.89 · 3.15', sub: 'REGULAR · DIESEL', bg: '#1f2c2b', fg: '#ffd166', accent: '#eee4cc', key: 'price', h: 384, size: 0.22,
  });
  const pyl = new THREE.Group();
  pyl.position.set(8.2, 0, 5.6);
  pyl.add(box(0.24, 7.2, 0.24, MATS.darkMetal, { pos: [-1.5, 3.6, 0] }));
  pyl.add(box(0.24, 7.2, 0.24, MATS.darkMetal, { pos: [1.5, 3.6, 0] }));
  pyl.add(box(4.4, 2.4, 0.35, mat('#22302e'), { pos: [0, 5.6, 0] }));
  const pf = signFace(priceTex, 4.1, 2.1);
  pf.position.set(0, 5.6, 0.2);
  pyl.add(pf);
  g.add(pyl);
  // oil stains
  const stainMat = new THREE.MeshBasicMaterial({ color: 0x24231f, transparent: true, opacity: 0.35 });
  for (let i = 0; i < 5; i++) {
    const s = mesh(new THREE.CircleGeometry(rand(0.5, 1.3), 12), stainMat, { pos: [rand(0, 6), 0.13, rand(-3, 3)], rot: [-Math.PI / 2, 0, 0], cast: false });
    s.scale.set(1, rand(0.6, 1.2), 1);
    g.add(s);
  }
  // air pump + bin
  g.add(box(0.6, 1.4, 0.5, mat('#a8402f'), { pos: [-2.2, 0.7, 3.2] }));
  g.add(cyl(0.3, 0.26, 0.9, mat('#44524a'), 10, { pos: [-3.4, 0.45, 3.2] }));

  addCollider(ctx, kx, kz, kw + 0.12, kd + 0.12, kh + 0.5, 0, x, z, rotY, 'kiosk');
  addCollider(ctx, 2.5, 0, 13.2, 9.2, 0.4, 4.2, x, z, rotY, 'canopy');
  blocker(ctx, g, 13.2, 0.5, 9.4, 2.5, canopyY, 0);
  blocker(ctx, g, kw + 0.3, kh + 0.6, kd + 0.3, kx, (kh + 0.6) / 2, kz);
  addMinimap(ctx, 2, 0, 20, 15, '#6d6a5f', x, z, rotY);
  const door = toWorld(kx + 2.2, kz + kd / 2 + 1.2, x, z, rotY);
  ctx.interactables.push({ type: 'gas', x: door.x, z: door.z, radius: 2.4, label: 'Заправка' });
  return g;
}

/* ----------------------------------------------------------------- clinic */

export function buildClinic(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 10, d = 8, h = 4.0;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  g.add(box(w + 0.3, 0.9, d + 0.3, MATS.brick, { pos: [0, 0.45, 0] }));
  g.add(box(w, h, d, MATS.brick, { pos: [0, 0.4 + h / 2, 0] }));
  g.add(box(w + 0.6, 0.35, d + 0.6, MATS.trim, { pos: [0, 0.4 + h + 0.1, 0] }));
  // entrance portico
  g.add(box(4.6, 0.25, 2.6, MATS.trim, { pos: [0, 3.3, d / 2 + 1.2] }));
  for (const sx of [-1, 1]) {
    g.add(cyl(0.14, 0.14, 3.2, MATS.trim, 8, { pos: [sx * 2.0, 1.6, d / 2 + 2.2] }));
  }
  doorUnit(g, { x: 0, z: d / 2 + 0.07, color: '#3b5a63', glassDoor: true });
  for (const sx of [-1, 1]) {
    windowUnit(g, { x: sx * 3.2, y: 2.1, z: d / 2 + 0.06, w: 1.3, h: 1.4, lit: true });
  }
  for (const sx of [-1, 1]) {
    windowUnit(g, { x: sx * (w / 2 + 0.06), y: 2.2, z: 0, w: 1.2, h: 1.4, rotY: sx * Math.PI / 2 });
  }
  // cross sign
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xd8503a });
  const cross = new THREE.Group();
  cross.position.set(0, 3.5, d / 2 + 2.45);
  cross.add(box(0.5, 1.5, 0.12, crossMat, { cast: false }));
  cross.add(box(1.5, 0.5, 0.12, crossMat, { cast: false }));
  g.add(cross);
  signBoard(ctx, g, {
    y: 4.55, z: d / 2 + 0.1, w: 6.4, h: 0.7,
    texture: signTexture({ text: 'ОКРУЖНАЯ КЛИНИКА', sub: 'КРУГЛОСУТОЧНО', bg: '#d8d2c2', fg: '#32433f', accent: '#b34a30', key: 'clinic' }),
  });
  // ambulance bay
  g.add(box(4, 0.12, 5.2, MATS.concrete, { pos: [-w / 2 - 2.6, 0.06, d / 2 - 1], cast: false }));
  // planters
  for (const sx of [-1, 1]) {
    const planter = box(1.0, 0.6, 1.0, MATS.concrete, { pos: [sx * 3.4, 0.3, d / 2 + 2.4] });
    g.add(planter);
    const b = makeBush(makeRng(sx + 4), 0.9);
    b.position.set(sx * 3.4, 0.55, d / 2 + 2.4);
    g.add(b);
  }
  addCollider(ctx, 0, 0, w + 0.1, d + 0.1, h + 0.5, 0, x, z, rotY, 'clinic');
  blocker(ctx, g, w + 0.3, h + 0.6, d + 0.3, 0, (h + 0.6) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.4, d + 0.4, '#b8a78d', x, z, rotY);
  const door = toWorld(0, d / 2 + 1.4, x, z, rotY);
  ctx.interactables.push({ type: 'clinic', x: door.x, z: door.z, radius: 2.5, label: 'Клиника' });
  return g;
}

/* ---------------------------------------------------------------- church */

export function buildChurch(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 8.5, d = 13, h = 5.2;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  g.add(box(w + 0.4, 0.5, d + 0.4, MATS.concrete, { pos: [0, 0.25, 0] }));
  g.add(box(w, h, d, sidingMaterial('#efe9da', 3, 2), { pos: [0, 0.5 + h / 2, 0] }));
  // roof
  const roofH = 3.2, hd = d / 2 + 0.5;
  const slope = Math.atan2(roofH, hd);
  const sh = shingleMaterial('#4a4a4a', 3, 4);
  for (const sz of [1, -1]) {
    g.add(box(w + 0.9, 0.16, Math.hypot(hd, roofH), sh, { pos: [0, 0.5 + h + roofH / 2, sz * hd / 2], rot: [sz * slope, 0, 0] }));
  }
  // steeple
  const st = new THREE.Group();
  st.position.set(0, 0.5 + h + roofH * 0.35, d / 2 - 1.6);
  st.add(box(2.6, 3.4, 2.6, sidingMaterial('#efe9da', 2, 1), { pos: [0, 1.7, 0] }));
  st.add(box(2.9, 0.25, 2.9, MATS.trim, { pos: [0, 3.5, 0] }));
  st.add(box(2.1, 1.6, 0.1, MATS.trim, { pos: [0, 2.3, 1.31], cast: false }));
  st.add(box(1.9, 1.4, 0.06, MATS.glassLit, { pos: [0, 2.3, 1.36], cast: false }));
  const spire = mesh(new THREE.ConeGeometry(1.5, 3.6, 4), MATS.roofMetal, { pos: [0, 5.4, 0], rot: [0, Math.PI / 4, 0] });
  st.add(spire);
  st.add(box(0.1, 0.9, 0.1, MATS.metal, { pos: [0, 7.5, 0] }));
  st.add(box(0.06, 0.55, 0.06, MATS.metal, { pos: [0, 7.85, 0] }));
  st.add(box(0.62, 0.09, 0.09, MATS.metal, { pos: [0, 7.85, 0] }));
  g.add(st);
  // bell
  g.add(cyl(0.35, 0.5, 0.6, MATS.metal, 10, { pos: [0, 0.5 + h + roofH * 0.35 + 3.9, d / 2 - 1.6] }));
  // entrance
  doorUnit(g, { x: 0, z: d / 2 + 0.07, color: '#5a3a26', glassDoor: true });
  g.add(box(4.4, 0.2, 3.2, MATS.concrete, { pos: [0, 0.11, d / 2 + 1.6] }));
  for (const sx of [-1, 1]) {
    g.add(box(0.3, 2.6, 0.3, MATS.trim, { pos: [sx * 2.5, 1.4, d / 2 + 2.9] }));
    g.add(box(0.3, 2.6, 0.3, MATS.trim, { pos: [sx * 2.5, 1.4, d / 2 + 0.4] }));
  }
  g.add(box(5.2, 0.22, 3.4, MATS.trim, { pos: [0, 2.85, d / 2 + 1.6], rot: [0.12, 0, 0] }));
  for (let i = 0; i < 4; i++) {
    for (const sx of [-1, 1]) {
      windowUnit(g, { x: sx * (w / 2 + 0.06), y: 2.8, z: -3.4 + i * 2.6, w: 0.9, h: 2.0, rotY: sx * Math.PI / 2, lit: false });
    }
  }
  // graveyard
  const graves = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const gx = -w / 2 - 3.4 - (i % 2) * 2.4;
    const gz = -d / 2 + 1.5 + Math.floor(i / 2) * 1.9;
    const stone = new THREE.Group();
    stone.position.set(gx, 0, gz);
    const sm = mat(pick(['#9a988f', '#8a887f', '#adaba1']), { roughness: 0.95 });
    stone.add(box(0.75, 0.95, 0.16, sm, { pos: [0, 0.48, 0] }));
    stone.add(cyl(0.375, 0.375, 0.16, sm, 12, { pos: [0, 0.95, 0], rot: [Math.PI / 2, 0, 0] }));
    stone.rotation.y = rand(-0.14, 0.14);
    graves.add(stone);
  }
  g.add(graves);
  addCollider(ctx, 0, 0, w + 0.1, d + 0.1, h + 4, 0, x, z, rotY, 'church');
  blocker(ctx, g, w + 0.4, h + 6, d + 0.4, 0, (h + 6) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.4, d + 0.4, '#c8c0ae', x, z, rotY);
  return g;
}

/* ------------------------------------------------------------------ barn */

export function buildBarn(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 13, d = 17, h = 6.4;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  const barnMat = mat('#8f3f2c', { roughness: 0.95 });
  g.add(box(w + 0.4, 0.4, d + 0.4, MATS.concrete, { pos: [0, 0.2, 0] }));
  g.add(box(w, h, d, barnMat, { pos: [0, 0.4 + h / 2, 0] }));
  // gambrel-ish roof: two slopes per side
  const roofBase = 0.4 + h;
  const rh1 = 2.2, rh2 = 1.9;
  for (const sz of [1, -1]) {
    const outD = d / 2 + 0.7;
    const angle1 = Math.atan2(rh1, outD * 0.62);
    g.add(box(w + 1.2, 0.18, Math.hypot(outD * 0.62, rh1), MATS.roofMetal, {
      pos: [0, roofBase + rh1 / 2, sz * outD * 0.32], rot: [sz * angle1, 0, 0],
    }));
    const angle2 = Math.atan2(rh2, outD * 0.42);
    g.add(box(w + 1.2, 0.18, Math.hypot(outD * 0.42, rh2), MATS.roofMetal, {
      pos: [0, roofBase + rh1 + rh2 / 2, sz * outD * 0.78], rot: [sz * (angle2 + 0.75), 0, 0],
    }));
  }
  g.add(box(w + 1.3, 0.16, 0.3, MATS.darkMetal, { pos: [0, roofBase + rh1 + rh2, 0] }));
  // gable ends
  for (const sx of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2, 0);
    shape.lineTo(d / 2, 0);
    shape.lineTo(d * 0.2, rh1 + rh2);
    shape.lineTo(-d * 0.2, rh1 + rh2);
    shape.closePath();
    const gm = mesh(new THREE.ShapeGeometry(shape), barnMat, {});
    gm.rotation.y = sx * Math.PI / 2;
    gm.position.set(sx * w / 2, roofBase, 0);
    g.add(gm);
  }
  // giant front doors
  for (const sx of [-1, 1]) {
    g.add(box(3.0, 4.6, 0.12, mat('#7a3225', { roughness: 0.95 }), { pos: [sx * 1.55, 2.7, d / 2 + 0.02] }));
    g.add(box(2.7, 4.3, 0.1, MATS.darkWood, { pos: [sx * 1.55, 2.7, d / 2 + 0.1] }));
    // white X braces
    const trim = mat('#e5dfcb', { roughness: 0.85 });
    const brace1 = box(3.9, 0.18, 0.08, trim, { pos: [sx * 1.55, 2.7, d / 2 + 0.18], rot: [0, 0, sx * 0.55] });
    const brace2 = box(3.9, 0.18, 0.08, trim, { pos: [sx * 1.55, 2.7, d / 2 + 0.18], rot: [0, 0, -sx * 0.55] });
    g.add(brace1, brace2);
  }
  g.add(box(0.3, 4.9, 0.2, MATS.darkWood, { pos: [0, 2.75, d / 2 + 0.14] }));
  // hay loft door
  g.add(box(2.2, 2.0, 0.1, MATS.darkWood, { pos: [0, roofBase + 0.6, d / 2 - 1.2] }));
  // weathervane
  g.add(cyl(0.05, 0.05, 1.4, MATS.metal, 6, { pos: [0, roofBase + rh1 + rh2 + 0.7, 0] }));
  g.add(box(0.9, 0.06, 0.06, MATS.metal, { pos: [0.2, roofBase + rh1 + rh2 + 1.3, 0] }));
  // silo
  const silo = new THREE.Group();
  silo.position.set(w / 2 + 3.6, 0, -2);
  silo.add(cyl(2.1, 2.1, 11, MATS.concrete, 18, { pos: [0, 5.5, 0] }));
  for (let i = 1; i < 6; i++) {
    silo.add(cyl(2.14, 2.14, 0.08, MATS.metal, 18, { pos: [0, i * 1.9, 0] }));
  }
  silo.add(cyl(0.5, 0.5, 2.4, MATS.metal, 10, { pos: [0, 12.2, 0] }));
  silo.add(mesh(new THREE.SphereGeometry(2.25, 18, 8, 0, 6.3, 0, Math.PI / 2), MATS.metal, { pos: [0, 11, 0] }));
  // ladder
  for (const sx of [-0.3, 0.3]) {
    for (let i = 0; i < 10; i++) {
      silo.add(box(0.05, 0.05, 0.05, MATS.metal, { pos: [sx, i * 1.05 + 0.5, 2.2], cast: false }));
    }
  }
  g.add(silo);
  // hay bales + tractor-ish
  for (let i = 0; i < 4; i++) {
    const b = buildHayBale(makeRng(i + 2), 0, 0, rand(0, 3));
    b.position.set(-w / 2 + 1.5 + i * 1.6, 0, d / 2 + 2.2 + (i % 2) * 1.4);
    g.add(b);
  }
  addCollider(ctx, 0, 0, w + 0.1, d + 0.1, h + 4, 0, x, z, rotY, 'barn');
  addCollider(ctx, w / 2 + 3.6, -2, 4.4, 4.4, 12, 0, x, z, rotY, 'silo');
  blocker(ctx, g, w + 0.4, h + 4.5, d + 0.4, 0, (h + 4.5) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.5, d + 0.5, '#8c3a2a', x, z, rotY);
  return g;
}

/* --------------------------------------------------------- trailers & camp */

export function buildTrailer(ctx, x, z, rotY, color = '#cfcabc') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  g.add(box(3.6, 0.5, 9.2, MATS.concrete, { pos: [0, 0.25, 0] }));
  g.add(box(3.3, 2.5, 8.6, mat(color, { roughness: 0.7, metalness: 0.2 }), { pos: [0, 1.75, 0] }));
  g.add(box(3.45, 0.15, 8.75, MATS.metal, { pos: [0, 3.02, 0] }));
  g.add(box(3.4, 0.2, 8.7, MATS.rust, { pos: [0, 0.6, 0] }));
  // windows + door
  for (let i = 0; i < 3; i++) {
    windowUnit(g, { x: 1.68, y: 2.0, z: -2.6 + i * 2.6, w: 1.0, h: 0.85, rotY: Math.PI / 2, lit: i === 1 });
    windowUnit(g, { x: -1.68, y: 2.0, z: -2.6 + i * 2.6, w: 1.0, h: 0.85, rotY: -Math.PI / 2, lit: false });
  }
  doorUnit(g, { x: 0.9, z: 4.32, color: '#4b5a55', glassDoor: false });
  // steps + awning
  g.add(box(1.6, 0.16, 1.0, MATS.concrete, { pos: [0.9, 0.08, 4.9] }));
  g.add(box(2.2, 0.12, 1.4, mat('#37593f'), { pos: [0.9, 2.75, 4.7], rot: [0.18, 0, 0] }));
  // propane tank
  g.add(cyl(0.4, 0.4, 1.5, mat('#d8d3c4', { roughness: 0.6 }), 12, { pos: [-2.3, 0.6, -1.5], rot: [0, 0, Math.PI / 2] }));
  // junk
  g.add(box(0.9, 0.7, 0.6, MATS.rust, { pos: [-2.4, 0.35, 3.4], rot: [0, 0.4, 0] }));
  g.add(cyl(0.3, 0.3, 0.8, mat('#44524a'), 10, { pos: [2.3, 0.4, 2.6] }));
  // cinder blocks as supports
  for (const sz of [-3, 3]) {
    g.add(box(0.4, 0.4, 0.4, MATS.concrete, { pos: [-1.2, 0.2, sz] }));
    g.add(box(0.4, 0.4, 0.4, MATS.concrete, { pos: [1.2, 0.2, sz] }));
  }
  addCollider(ctx, 0, 0, 3.4, 7.6, 3.2, 0, x, z, rotY, 'trailer');
  blocker(ctx, g, 3.5, 3.2, 9.0, 0, 1.6, 0);
  addMinimap(ctx, 0, 0, 3.6, 9.2, '#b0aa98', x, z, rotY);
  return g;
}

export function buildScrapyard(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  // dirt lot
  g.add(mesh(new THREE.PlaneGeometry(34, 30), MATS.dirt, { pos: [0, 0.02, 0], rot: [-Math.PI / 2, 0, 0], cast: false }));
  // corrugated fence
  const fenceMat = mat('#8b8578', { roughness: 0.85, metalness: 0.35 });
  for (let i = 0; i < 26; i++) {
    g.add(box(0.12, 2.4, 1.15, fenceMat, { pos: [-16.5, 1.2, -14 + i * 1.14] }));
  }
  for (let i = 0; i < 26; i++) {
    g.add(box(1.3, 2.4, 0.12, fenceMat, { pos: [-15 + i * 1.2, 1.2, -14.5] }));
  }
  // shed
  const sg = new THREE.Group();
  sg.position.set(7, 0, -6);
  sg.add(box(7, 3.2, 6, mat('#6d6355', { roughness: 0.9, metalness: 0.2 }), { pos: [0, 1.6, 0] }));
  sg.add(box(7.6, 0.2, 6.6, MATS.roofMetal, { pos: [0, 3.25, 0], rot: [0.05, 0, 0] }));
  sg.add(box(2.6, 2.4, 0.12, MATS.darkMetal, { pos: [0.4, 1.2, 3.06] }));
  g.add(sg);
  addCollider(ctx, 7, -6, 7.2, 6.2, 3.4, 0, x, z, rotY, 'shed');
  blocker(ctx, g, 7.4, 3.5, 6.4, 7, 1.75, -6);
  // stacked wrecks
  for (let i = 0; i < 3; i++) {
    const wreck = new THREE.Group();
    wreck.position.set(-11 + i * 4.6, 0, 4 + (i % 2) * 3.5);
    wreck.rotation.y = rand(-0.4, 0.4);
    wreck.add(box(4.2, 1.1, 1.9, MATS.rust, { pos: [0, 0.75, 0] }));
    wreck.add(box(2.2, 0.9, 1.8, mat('#5f4a3c', { roughness: 0.95 }), { pos: [-0.3, 1.6, 0] }));
    wreck.add(box(2.0, 0.55, 1.7, MATS.darkMetal, { pos: [-0.3, 1.75, 0] }));
    for (const sx of [-1.3, 1.3]) for (const sz of [-0.85, 0.85]) {
      wreck.add(cyl(0.3, 0.3, 0.24, MATS.rubber, 10, { pos: [sx, 0.3, sz], rot: [Math.PI / 2, 0, 0] }));
    }
    g.add(wreck);
    if (i === 0) {
      const s2 = wreck.clone();
      s2.position.y = 1.1;
      s2.rotation.y += 0.3;
      g.add(s2);
    }
  }
  // tire piles
  for (let p = 0; p < 3; p++) {
    const px = -4 + p * 5.5, pz = -8 + p * 1.5;
    for (let i = 0; i < 5; i++) {
      const t = mesh(new THREE.TorusGeometry(0.45, 0.18, 6, 12), MATS.rubber, { pos: [px + rand(-0.1, 0.1), 0.2 + i * 0.36, pz], rot: [Math.PI / 2, 0, 0] });
      g.add(t);
    }
  }
  // barrels + crates
  buildBarrel(ctx, x + 2, z + 1, '#6b4a33');
  g.add(box(1.0, 0.9, 1.0, MATS.wood, { pos: [3, 0.45, 6] }));
  g.add(box(1.0, 0.9, 1.0, MATS.wood, { pos: [3.2, 1.35, 5.9], rot: [0, 0.3, 0] }));
  addCollider(ctx, -16.5, 0, 0.4, 29, 2.5, 0, x, z, rotY, 'scrapfence');
  addCollider(ctx, 0, -14.5, 33, 0.4, 2.5, 0, x, z, rotY, 'scrapfence');
  // забор должен останавливать пули, а не только ноги
  blocker(ctx, g, 0.42, 2.5, 29, -16.5, 1.25, 0);
  blocker(ctx, g, 33, 2.5, 0.42, 0, 1.25, -14.5);
  addMinimap(ctx, 0, 0, 33, 29, '#7a6b4f', x, z, rotY);
  return g;
}

/* -------------------------------------------------------------- bus stop */

export function buildBusStop(ctx, x, z, rotY = 0, label = 'BUS 4') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  // shelter pad
  g.add(box(4.8, 0.1, 1.9, MATS.sidewalk, { pos: [0, 0.05, 0], cast: false }));
  // back glass
  for (let i = 0; i < 2; i++) {
    g.add(box(2.2, 2.1, 0.06, MATS.glass, { pos: [-1.2 + i * 2.4, 1.3, -0.85], cast: false }));
    g.add(box(2.3, 0.08, 0.1, MATS.metal, { pos: [-1.2 + i * 2.4, 0.35, -0.85] }));
    g.add(box(2.3, 0.08, 0.1, MATS.metal, { pos: [-1.2 + i * 2.4, 2.32, -0.85] }));
  }
  // side panels
  for (const sx of [-1, 1]) {
    g.add(box(0.06, 2.1, 1.6, MATS.glass, { pos: [sx * 2.4, 1.3, 0], cast: false }));
    g.add(box(0.16, 2.5, 0.16, MATS.darkMetal, { pos: [sx * 2.4, 1.25, 0.78] }));
    g.add(box(0.16, 2.5, 0.16, MATS.darkMetal, { pos: [sx * 2.4, 1.25, -0.8] }));
  }
  // roof
  g.add(box(5.3, 0.14, 2.3, mat('#40514a', { roughness: 0.7, metalness: 0.3 }), { pos: [0, 2.62, 0] }));
  g.add(box(5.3, 0.08, 0.18, MATS.metal, { pos: [0, 2.52, 1.14] }));
  // bench
  const bench = buildBench(0, 0, 0);
  bench.position.set(0, 0, -0.45);
  g.add(bench);
  // sign post
  const sign = new THREE.Group();
  sign.position.set(2.9, 0, 0.9);
  sign.add(cyl(0.05, 0.05, 2.9, MATS.metal, 8, { pos: [0, 1.45, 0] }));
  signBoard(ctx, sign, {
    y: 2.75, z: 0, w: 0.95, h: 1.05,
    texture: signTexture({ text: 'BUS', sub: label, bg: '#e9e2cf', fg: '#243a3b', accent: '#a8402f', key: 'bus' + label, w: 384, h: 384, size: 0.3 }),
  });
  g.add(sign);
  // timetable
  g.add(box(1.5, 0.9, 0.06, mat('#e4dcc7'), { pos: [-1.4, 1.55, 0.95] }));
  addCollider(ctx, 0, 0, 4.4, 1.7, 2.8, 0, x, z, rotY, 'busstop');
  addMinimap(ctx, 0, 0, 5, 2, '#3d5a6b', x, z, rotY);
  return g;
}

/* -------------------------------------------------------------- streetlights */

export function buildStreetlight(ctx, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  g.add(cyl(0.09, 0.13, 6.4, MATS.darkMetal, 8, { pos: [0, 3.2, 0] }));
  g.add(cyl(0.22, 0.3, 0.6, MATS.concrete, 10, { pos: [0, 0.3, 0] }));
  g.userData.solid = { circle: true, r: 0.2, h: 6.5 };
  const arm = cyl(0.07, 0.07, 1.9, MATS.darkMetal, 6, { pos: [0.85, 6.45, 0], rot: [0, 0, Math.PI / 2] });
  g.add(arm);
  const head = new THREE.Group();
  head.position.set(1.85, 6.4, 0);
  head.add(box(0.7, 0.16, 0.34, MATS.darkMetal, { pos: [0, 0, 0] }));
  head.add(box(0.56, 0.05, 0.26, new THREE.MeshBasicMaterial({ color: 0xffe6b0 }), { pos: [0, -0.1, 0], cast: false }));
  g.add(head);
  return g;
}

export function buildPowerPole(ctx, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.userData.solid = { circle: true, r: 0.22, h: 8 };
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  g.add(cyl(0.13, 0.18, 8.5, MATS.darkWood, 8, { pos: [0, 4.25, 0] }));
  g.add(box(2.4, 0.13, 0.13, MATS.darkWood, { pos: [0, 7.5, 0] }));
  g.add(box(1.8, 0.11, 0.11, MATS.darkWood, { pos: [0, 6.7, 0] }));
  for (const sx of [-1.1, -0.55, 0.55, 1.1]) {
    g.add(cyl(0.05, 0.06, 0.14, mat('#7d8a7e'), 6, { pos: [sx, 7.62, 0] }));
  }
  return g;
}

/* ------------------------------------------------------------ water tower */

export function buildWaterTower(ctx, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  ctx.group.add(g);
  const legMat = MATS.metal;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(0.13, 0.19, 15, legMat, 6, { pos: [sx * 2.6, 7.5, sz * 2.6] });
    leg.rotation.z = -sx * 0.06;
    leg.rotation.x = sz * 0.06;
    g.add(leg);
  }
  // bracing
  for (let i = 0; i < 4; i++) {
    const y = 2.5 + i * 3.4;
    const s = 2.7 - i * 0.08;
    for (const sz of [-1, 1]) g.add(box(s * 2, 0.07, 0.07, legMat, { pos: [0, y, sz * s] }));
    for (const sx of [-1, 1]) g.add(box(0.07, 0.07, s * 2, legMat, { pos: [sx * s, y, 0] }));
  }
  g.add(cyl(0.09, 0.09, 15, legMat, 6, { pos: [0, 7.5, -1.4], rot: [0.3, 0, 0] }));
  // tank
  const tankTex = signTexture({
    text: 'HOLLOW CREEK', sub: '', bg: '#b9b3a4', fg: '#3d4a46', accent: '#8d8676', border: false, key: 'tower', w: 1024, h: 256, size: 0.36,
  });
  tankTex.wrapS = THREE.RepeatWrapping;
  tankTex.repeat.set(2, 1);
  const tankMat = new THREE.MeshStandardMaterial({ map: tankTex, roughness: 0.7, metalness: 0.2 });
  g.add(cyl(4.4, 4.4, 5.6, tankMat, 28, { pos: [0, 16.2, 0] }));
  g.add(cyl(4.55, 4.55, 0.25, MATS.metal, 28, { pos: [0, 13.5, 0] }));
  g.add(cyl(4.55, 4.55, 0.25, MATS.metal, 28, { pos: [0, 18.9, 0] }));
  g.add(mesh(new THREE.SphereGeometry(4.42, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), MATS.metal, { pos: [0, 19, 0] }));
  g.add(cyl(0.2, 0.4, 2.4, MATS.metal, 8, { pos: [0, 20.4, 0] }));
  // ladder
  for (let i = 0; i < 16; i++) {
    g.add(box(0.5, 0.05, 0.06, MATS.metal, { pos: [0, 1 + i * 1.0, 2.7], cast: false }));
  }
  addCollider(ctx, 0, 0, 5.6, 5.6, 15, 0, x, z, 0, 'tower');
  blocker(ctx, g, 8.9, 5.6, 8.9, 0, 16.2, 0);
  addMinimap(ctx, 0, 0, 9, 9, '#8fa1a5', x, z, 0);
  return g;
}

/* --------------------------------------------------------------- billboard */

export function buildBillboard(ctx, x, z, rotY, text, sub) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  for (const sx of [-2.4, 2.4]) {
    g.add(cyl(0.16, 0.2, 7, MATS.darkWood, 8, { pos: [sx, 3.5, 0] }));
  }
  g.add(box(8.8, 4.4, 0.25, mat('#2b2a24'), { pos: [0, 7.4, 0] }));
  const tex = signTexture({ text, sub, bg: '#e6dcc4', fg: '#2f3a34', accent: '#a8402f', key: 'bb' + text, w: 1024, h: 512, size: 0.2, border: true });
  const face = signFace(tex, 8.4, 4.0);
  face.position.set(0, 7.4, 0.16);
  g.add(face);
  const back = signFace(tex, 8.4, 4.0);
  back.position.set(0, 7.4, -0.16);
  back.rotation.y = Math.PI;
  g.add(back);
  // catwalk
  g.add(box(8.8, 0.1, 0.6, MATS.darkMetal, { pos: [0, 5.1, 0.4] }));
  addCollider(ctx, 0, 0, 5.2, 0.5, 7.2, 0, x, z, rotY, 'billboard');
  return g;
}

/* ------------------------------------------------------------------- park */

export function buildPark(ctx, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  ctx.group.add(g);
  g.add(mesh(new THREE.PlaneGeometry(22, 20), MATS.grass, { pos: [0, 0.03, 0], rot: [-Math.PI / 2, 0, 0], cast: false }));
  // paths
  g.add(box(18, 0.07, 2.2, MATS.sidewalk, { pos: [0, 0.04, 0], cast: false }));
  g.add(box(2.0, 0.07, 14, MATS.sidewalk, { pos: [0, 0.04, 0], cast: false }));
  // fountain-ish planter
  g.add(cyl(2.6, 2.7, 0.6, MATS.concrete, 20, { pos: [0, 0.3, 0] }));
  g.add(cyl(2.35, 2.35, 0.1, mat('#3d5a6b'), 20, { pos: [0, 0.52, 0] }));
  g.add(cyl(0.3, 0.4, 1.6, MATS.concrete, 10, { pos: [0, 1.0, 0] }));
  g.add(mesh(new THREE.SphereGeometry(0.65, 12, 8), mat('#7d9aa0', { roughness: 0.25, metalness: 0.4 }), { pos: [0, 1.7, 0] }));
  // benches
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const b = buildBench(Math.cos(a) * 5, Math.sin(a) * 5, -a + Math.PI / 2);
    g.add(b);
  }
  for (let i = 0; i < 4; i++) {
    g.add(buildTrashBin(Math.cos(i * 1.57 + 0.4) * 6.5, Math.sin(i * 1.57 + 0.4) * 6.5));
  }
  // trees
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.283;
    const r = 8 + (i % 2) * 2.2;
    const t = makeTree(makeRng(30 + i), i % 3 === 0 ? 'pine' : 'oak', 0.9);
    t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.85);
    g.add(t);
  }
  // swing set
  const sw = new THREE.Group();
  sw.position.set(6, 0, -6.5);
  for (const sx of [-1.6, 1.6]) {
    sw.add(cyl(0.07, 0.07, 2.8, MATS.metal, 8, { pos: [sx, 1.4, 0], rot: [0, 0, sx * 0.1] }));
    sw.add(cyl(0.06, 0.06, 1.6, MATS.metal, 8, { pos: [sx, 2.6, 0], rot: [Math.PI / 2, 0, 0] }));
  }
  sw.add(cyl(0.06, 0.06, 3.4, MATS.metal, 8, { pos: [0, 2.8, 0], rot: [0, 0, Math.PI / 2] }));
  for (const sx of [-0.6, 0.6]) {
    sw.add(cyl(0.015, 0.015, 1.6, MATS.darkMetal, 4, { pos: [sx, 1.9, 0] }));
    sw.add(box(0.5, 0.05, 0.22, MATS.darkMetal, { pos: [sx, 1.1, 0] }));
  }
  g.add(sw);
  // picnic table
  const pt = new THREE.Group();
  pt.position.set(-6.5, 0, -4);
  pt.add(box(2.4, 0.1, 1.0, MATS.wood, { pos: [0, 0.8, 0] }));
  pt.add(box(0.15, 0.75, 0.9, MATS.wood, { pos: [-1, 0.4, 0] }));
  pt.add(box(0.15, 0.75, 0.9, MATS.wood, { pos: [1, 0.4, 0] }));
  for (const sz of [-1, 1]) pt.add(box(2.4, 0.08, 0.35, MATS.wood, { pos: [0, 0.45, sz * 0.8] }));
  markDestructible(pt, { hp: 110, kind: 'table', debris: '#8a6a44', pieces: 12 });
  g.add(pt);
  // low fence along road edge
  g.add(box(20, 0.5, 0.1, MATS.darkWood, { pos: [0, 0.25, 9.8] }));
  addCollider(ctx, 0, 9.8, 20, 0.3, 0.6, 0, x, z, 0, 'parkfence');
  addMinimap(ctx, 0, 0, 22, 20, '#5f7a4a', x, z, 0);
  return g;
}

/* ------------------------------------------------------------------- misc */

export function buildCratesAndJunk(ctx, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  ctx.group.add(g);
  return g;
}

/* ------------------------------------------------------------ gun shop */

export function buildGunShop(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 10.5, d = 8, h = 3.9;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  g.add(box(w + 0.6, 0.36, d + 0.6, MATS.concrete, { pos: [0, 0.18, 0] }));
  g.add(box(w, h, d, MATS.brick, { pos: [0, 0.36 + h / 2, 0] }));
  // parapet + flat roof
  g.add(box(w + 0.5, 0.55, d + 0.5, mat('#6f6154', { roughness: 0.9 }), { pos: [0, 0.36 + h + 0.2, 0] }));
  g.add(box(w - 1.2, 0.9, d - 1.2, MATS.darkMetal, { pos: [0, 0.36 + h + 0.7, 0] }));
  // barred display windows
  for (const sx of [-1, 1]) {
    g.add(box(3.1, 1.9, 0.14, MATS.trim, { pos: [sx * 2.9, 1.9, d / 2 + 0.02] }));
    g.add(box(2.8, 1.65, 0.08, MATS.glassLit, { pos: [sx * 2.9, 1.9, d / 2 + 0.07], cast: false }));
    for (let i = 0; i < 5; i++) {
      g.add(box(0.06, 1.7, 0.06, MATS.darkMetal, { pos: [sx * 2.9 - 1.25 + i * 0.62, 1.9, d / 2 + 0.13], cast: false }));
    }
    // rifle silhouettes in the window
    for (let i = 0; i < 2; i++) {
      const rifle = new THREE.Group();
      rifle.position.set(sx * 2.9 - 0.55 + i * 1.1, 1.95, d / 2 + 0.1);
      rifle.add(box(0.05, 0.05, 0.9, mat('#20242a', { roughness: 0.6 }), { pos: [0, 0, 0], cast: false }));
      rifle.add(box(0.16, 0.16, 0.32, MATS.wood, { pos: [0, -0.02, 0.36], cast: false }));
      rifle.rotation.y = Math.PI / 2;
      rifle.rotation.z = 0.3 - i * 0.6;
      g.add(rifle);
    }
  }
  // door
  g.add(box(1.5, 2.4, 0.16, MATS.darkWood, { pos: [0, 1.5, d / 2 + 0.02] }));
  g.add(box(0.9, 1.0, 0.08, MATS.glass, { pos: [0, 2.0, d / 2 + 0.11], cast: false }));
  g.add(box(0.1, 0.1, 0.16, MATS.chrome, { pos: [0.55, 1.2, d / 2 + 0.13], cast: false }));

  // big sign
  const sign = signBoard(ctx, g, {
    y: 3.35, z: d / 2 + 0.16, w: 7.6, h: 1.15,
    texture: signTexture({
      text: 'HOLLOW CREEK GUNS', sub: 'ОРУЖИЕ · ПАТРОНЫ · ЛИЦЕНЗИИ', bg: '#221f1b', fg: '#e8dcc0', accent: '#c8532f', key: 'gunshop',
    }),
    emissive: 0x2a1208, emissiveIntensity: 0.5,
  });
  sign.position.y = 3.4;
  // neon strip over the door
  g.add(box(2.0, 0.12, 0.1, new THREE.MeshStandardMaterial({ color: 0xd9603a, emissive: 0x8a2a10, emissiveIntensity: 1.4 }), { pos: [0, 2.95, d / 2 + 0.2], cast: false }));

  // awning
  g.add(box(w - 0.8, 0.12, 1.7, mat('#3a3a34', { roughness: 0.9 }), { pos: [0, 2.85, d / 2 + 0.85], rot: [0.16, 0, 0] }));

  // outdoor clutter: sandbags, crates
  for (let i = 0; i < 4; i++) {
    g.add(box(0.55, 0.28, 0.42, mat('#a89a76', { roughness: 0.95 }), { pos: [-w / 2 + 1.2 + i * 0.6, 0.5 + (i % 2) * 0.26, d / 2 + 1.5] }));
  }
  const crate = box(0.9, 0.8, 0.9, MATS.wood, { pos: [w / 2 - 1.2, 0.4, d / 2 + 1.4] });
  g.add(crate);

  addCollider(ctx, 0, 0, w + 0.12, d + 0.12, h + 0.9, 0, x, z, rotY, 'gunshop');
  blocker(ctx, g, w + 0.4, h + 0.9, d + 0.4, 0, (h + 0.9) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.5, d + 0.5, '#7a3a2a', x, z, rotY);
  const door = toWorld(0, d / 2 + 1.5, x, z, rotY);
  ctx.interactables.push({ type: 'gunshop', x: door.x, z: door.z, radius: 2.8, label: 'Оружейный магазин' });
  return g;
}

/* ------------------------------------------------------- police station */

export function buildPoliceStation(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = 14, d = 10, h = 4.3;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  g.add(box(w + 0.8, 0.4, d + 0.8, MATS.concrete, { pos: [0, 0.2, 0] }));
  g.add(box(w, h, d, sidingMaterial('#cfc6b2', 6, 2), { pos: [0, 0.4 + h / 2, 0] }));
  // roof with gable
  g.add(box(w + 1.0, 0.35, d + 1.0, mat('#4c5157', { roughness: 0.85 }), { pos: [0, 0.4 + h + 0.15, 0] }));
  const roof = mesh(new THREE.CylinderGeometry(0.01, (d + 1.0) * 0.72, 2.2, 4, 1), mat('#3f4a52', { roughness: 0.8 }), {
    pos: [0, 0.4 + h + 1.25, 0], rot: [0, Math.PI / 4, 0],
  });
  roof.scale.x = (w + 1.4) / (d + 1.0);
  g.add(roof);

  // windows
  for (let i = 0; i < 3; i++) {
    for (const yy of [1.9, 3.4]) {
      g.add(box(1.35, 1.1, 0.12, MATS.trim, { pos: [-4.2 + i * 4.2, yy, d / 2 + 0.02] }));
      g.add(box(1.15, 0.9, 0.07, MATS.glass, { pos: [-4.2 + i * 4.2, yy, d / 2 + 0.08], cast: false }));
    }
  }
  // entrance with steps and columns
  g.add(box(2.6, 2.4, 0.18, MATS.darkWood, { pos: [0, 1.6, d / 2 + 0.02] }));
  g.add(box(1.9, 1.0, 0.08, MATS.glassLit, { pos: [0, 2.1, d / 2 + 0.12], cast: false }));
  for (const sx of [-1, 1]) {
    g.add(cyl(0.16, 0.16, 3.3, MATS.trim, 10, { pos: [sx * 2.1, 1.85, d / 2 + 0.9] }));
  }
  g.add(box(5.2, 0.32, 2.2, MATS.trim, { pos: [0, 3.6, d / 2 + 0.8] }));
  g.add(box(2.2, 0.18, 0.18, MATS.trim, { pos: [0, 0.19, d / 2 + 1.6] }));
  g.add(box(2.6, 0.18, 0.18, MATS.trim, { pos: [0, 0.09, d / 2 + 2.0] }));

  // sign
  const sign = signBoard(ctx, g, {
    y: 4.15, z: d / 2 + 0.16, w: 6.4, h: 0.95,
    texture: signTexture({
      text: 'HOLLOW CREEK SHERIFF', sub: 'ПОЛИЦИЯ · ОКРУГ МЭЙСОН', bg: '#1f2c3a', fg: '#e8eef2', accent: '#c9a151', key: 'police',
    }),
    emissive: 0x0e1620, emissiveIntensity: 0.5,
  });
  sign.position.y = 4.2;

  // flag pole
  const pole = new THREE.Group();
  pole.position.set(w / 2 - 1.4, 0, d / 2 + 2.2);
  pole.add(cyl(0.06, 0.07, 6.2, MATS.chrome, 8, { pos: [0, 3.1, 0] }));
  const flag = box(1.6, 1.0, 0.04, mat('#2f4a6b', { roughness: 0.9 }), { pos: [0.8, 5.5, 0], cast: false });
  pole.add(flag);
  for (let i = 0; i < 3; i++) {
    pole.add(box(0.9, 0.09, 0.05, MATS.trim, { pos: [0.7, 5.8 - i * 0.25, 0.01], cast: false }));
  }
  g.add(pole);

  // parking lot
  g.add(box(w + 4, 0.07, 9, new THREE.MeshStandardMaterial({ map: MATS.road.map, roughness: 0.95, color: 0xa4a4a0 }), {
    pos: [0, 0.035, d / 2 + 6.4], cast: false,
  }));
  for (let i = 0; i < 3; i++) {
    g.add(box(0.12, 0.02, 4.6, mat('#e6e1d2', { roughness: 0.8 }), { pos: [-4 + i * 4, 0.075, d / 2 + 6.4], cast: false }));
  }

  addCollider(ctx, 0, 0, w + 0.12, d + 0.12, h + 1.2, 0, x, z, rotY, 'police');
  blocker(ctx, g, w + 0.6, h + 1.2, d + 0.6, 0, (h + 1.2) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.7, d + 0.7, '#3d5a7a', x, z, rotY);
  ctx.shootingRange = { x, z };
  return g;
}

/* ----------------------------------------------------------- warehouse */

export function buildWarehouse(ctx, o) {
  const x = o.x, z = o.z, rotY = o.rotY ?? 0;
  const w = o.w ?? 18, d = o.d ?? 13, h = o.h ?? 6.2;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);

  const wallMat = mat(o.color ?? '#8d9296', { roughness: 0.7, metalness: 0.35 });
  const ribMat = mat('#6f7478', { roughness: 0.7, metalness: 0.4 });
  g.add(box(w + 0.8, 0.35, d + 0.8, MATS.concrete, { pos: [0, 0.17, 0] }));
  g.add(box(w, h, d, wallMat, { pos: [0, 0.35 + h / 2, 0] }));
  // corrugated ribs
  const ribs = Math.floor(w / 1.1);
  for (let i = 0; i < ribs; i++) {
    g.add(box(0.12, h, 0.1, ribMat, { pos: [-w / 2 + 0.6 + i * 1.1, 0.35 + h / 2, d / 2 + 0.03], cast: false }));
    g.add(box(0.12, h, 0.1, ribMat, { pos: [-w / 2 + 0.6 + i * 1.1, 0.35 + h / 2, -d / 2 - 0.03], cast: false }));
  }
  // roof
  g.add(box(w + 1.2, 0.3, d + 1.2, MATS.roofMetal, { pos: [0, 0.35 + h + 0.15, 0] }));
  // roller door
  g.add(box(w * 0.42, h * 0.72, 0.2, mat('#5a5f63', { roughness: 0.6, metalness: 0.5 }), { pos: [-w * 0.18, 0.35 + h * 0.36, d / 2 + 0.12] }));
  for (let i = 0; i < 8; i++) {
    g.add(box(w * 0.42, 0.06, 0.06, ribMat, { pos: [-w * 0.18, 0.6 + i * 0.55, d / 2 + 0.24], cast: false }));
  }
  // man door + windows
  g.add(box(1.1, 2.2, 0.16, MATS.darkMetal, { pos: [w * 0.28, 1.45, d / 2 + 0.1] }));
  for (let i = 0; i < 3; i++) {
    g.add(box(1.6, 0.8, 0.12, MATS.glass, { pos: [-w * 0.34 + i * 2.4, h - 0.6, d / 2 + 0.08], cast: false }));
  }
  // side vents + pipes
  for (let i = 0; i < 3; i++) {
    g.add(cyl(0.22, 0.22, 0.5, MATS.darkMetal, 8, { pos: [w / 2 + 0.1, h - 0.9, -d / 3 + i * 3.2], rot: [0, 0, Math.PI / 2] }));
  }
  g.add(cyl(0.14, 0.14, h * 0.8, MATS.darkMetal, 8, { pos: [-w / 2 - 0.16, h * 0.42, -d / 2 + 0.6] }));

  addCollider(ctx, 0, 0, w + 0.12, d + 0.12, h + 0.6, 0, x, z, rotY, 'warehouse');
  blocker(ctx, g, w + 0.6, h + 0.6, d + 0.6, 0, (h + 0.6) / 2, 0);
  addMinimap(ctx, 0, 0, w + 0.7, d + 0.7, '#6b7076', x, z, rotY);
  return g;
}

/* ---------------------------------------------------------------- pond */

export function buildPond(ctx, x, z, r = 24) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  ctx.group.add(g);

  const sand = mesh(new THREE.CircleGeometry(r * 1.16, 28), mat('#c8b48a', { roughness: 0.95 }), {
    pos: [0, 0.02, 0], rot: [-Math.PI / 2, 0, 0], cast: false,
  });
  g.add(sand);
  const water = mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({
    color: 0x4a7a86, roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.9,
  }), { pos: [0, 0.055, 0], rot: [-Math.PI / 2, 0, 0], cast: false });
  g.add(water);
  g.userData.water = water;

  // reeds around the edge
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rand(-0.1, 0.1);
    const rr = r * rand(1.02, 1.12);
    const reed = new THREE.Group();
    reed.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    for (let k = 0; k < 4; k++) {
      reed.add(box(0.05, rand(0.7, 1.3), 0.05, mat('#7d8a4a', { roughness: 1 }), {
        pos: [rand(-0.3, 0.3), 0.5, rand(-0.3, 0.3)], rot: [rand(-0.15, 0.15), 0, rand(-0.15, 0.15)], cast: false,
      }));
    }
    g.add(reed);
  }
  // dock
  const dock = new THREE.Group();
  dock.position.set(r * 0.75, 0, -r * 0.2);
  dock.rotation.y = 0.6;
  for (let i = 0; i < 7; i++) {
    dock.add(box(2.4, 0.1, 0.34, MATS.wood, { pos: [0, 0.32, -2.2 + i * 0.62] }));
  }
  for (const sz of [-2.2, -0.4, 1.4]) {
    for (const sx of [-1.1, 1.1]) {
      dock.add(cyl(0.09, 0.09, 1.4, MATS.darkWood, 6, { pos: [sx, 0.05, sz] }));
    }
  }
  g.add(dock);

  addMinimap(ctx, 0, 0, r * 2.3, r * 2.3, '#3f6a76', x, z, 0);
  return g;
}

/* -------------------------------------------------------------- mailbox */

export function buildMailbox(ctx, x, z, rotY = 0, color = '#c8c9c4') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  ctx.group.add(g);
  g.add(cyl(0.055, 0.06, 1.05, MATS.darkWood, 8, { pos: [0, 0.52, 0] }));
  const body = mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.5, 12, 1, false, 0, Math.PI), mat(color, { roughness: 0.5, metalness: 0.35 }), {
    pos: [0, 1.16, 0], rot: [Math.PI / 2, 0, Math.PI / 2],
  });
  g.add(body);
  g.add(box(0.38, 0.02, 0.5, mat(color, { roughness: 0.5, metalness: 0.35 }), { pos: [0, 1.04, 0] }));
  g.add(box(0.06, 0.16, 0.02, mat('#b03a2c', { roughness: 0.7 }), { pos: [0.13, 1.24, 0.26] }));
  g.userData.solid = { circle: true, r: 0.26, h: 1.35 };
  markDestructible(g, { hp: 30, kind: 'mailbox', debris: color, pieces: 6 });
  return g;
}
