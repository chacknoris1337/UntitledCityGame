import * as THREE from 'three';
import { box, cyl, sphere, mesh, mat, makeRng } from '../core/utils.js';

/**
 * Интерьеры зданий. Всё строится прямо в мире: это те же группы, что и фасады,
 * никакой отдельной сцены и подгрузки — просто пустая коробка с мебелью внутри.
 */

const WALL_T = 0.22;

function pushCollider(ctx, lx, lz, w, d, h, y, ox, oz, rotY, kind = 'wall') {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const px = ox + lx * c + lz * s;
  const pz = oz - lx * s + lz * c;
  const hw = (Math.abs(w * c) + Math.abs(d * s)) / 2;
  const hd = (Math.abs(w * s) + Math.abs(d * c)) / 2;
  ctx.colliders.push({ minX: px - hw, maxX: px + hw, minZ: pz - hd, maxZ: pz + hd, minY: y, maxY: y + h, kind });
}

function addMinimap(ctx, lx, lz, w, d, color, ox, oz, rotY) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  ctx.minimap.push({ x: ox + lx * c + lz * s, z: oz - lx * s + lz * c, w, d, color, rotY });
}

/** Пол, потолок, плинтусы и лампы. */
function furnishShell(g, ctx, o) {
  const { w, d, h } = o;
  const y0 = o.y0 ?? 0;
  const floorMat = o.floorMat ?? mat('#8a6a48', { roughness: 0.85 });
  const ceilMat = o.ceilMat ?? mat('#d9d2c2', { roughness: 0.95 });
  g.add(box(w - WALL_T, 0.06, d - WALL_T, floorMat, { pos: [0, y0 + 0.03, 0], cast: false }));
  g.add(box(w - WALL_T, 0.12, d - WALL_T, ceilMat, { pos: [0, y0 + h - 0.06, 0], cast: false }));
  // плинтус
  const skirt = mat('#3a332b', { roughness: 0.8 });
  g.add(box(w - WALL_T, 0.12, 0.06, skirt, { pos: [0, y0 + 0.12, d / 2 - WALL_T / 2], cast: false }));
  g.add(box(w - WALL_T, 0.12, 0.06, skirt, { pos: [0, y0 + 0.12, -d / 2 + WALL_T / 2], cast: false }));
  g.add(box(0.06, 0.12, d - WALL_T, skirt, { pos: [w / 2 - WALL_T / 2, y0 + 0.12, 0], cast: false }));
  g.add(box(0.06, 0.12, d - WALL_T, skirt, { pos: [-w / 2 + WALL_T / 2, y0 + 0.12, 0], cast: false }));

  // вагонка по низу стен + картина и часы: комнаты перестают быть коробкой
  if (o.kind !== 'warehouse' && o.decor !== false) {
    const panel = mat(o.wainscot ?? '#7d6a52', { roughness: 0.85 });
    const bandH = 0.98;
    const by = y0 + bandH / 2 + 0.08;
    g.add(box(w - WALL_T - 0.05, bandH, 0.05, panel, { pos: [0, by, -d / 2 + WALL_T + 0.03], cast: false }));
    for (const sx of [-1, 1]) {
      g.add(box(0.05, bandH, d - WALL_T - 0.05, panel, { pos: [sx * (w / 2 - WALL_T - 0.03), by, 0], cast: false }));
    }
    // картина на задней стене
    const frameMat = mat('#2b241c', { roughness: 0.7 });
    const canvasColors = ['#6f7d55', '#4b5c6b', '#8e4a3a', '#a8996f'];
    const cw = Math.min(0.78, w * 0.16);
    if (w > 4.2) {
      const px = -w * 0.22;
      g.add(box(cw + 0.09, cw * 0.72 + 0.09, 0.05, frameMat, { pos: [px, y0 + 1.86, -d / 2 + WALL_T + 0.05], cast: false }));
      g.add(box(cw, cw * 0.72, 0.03, mat(canvasColors[Math.abs(Math.round(w + d)) % 4], { roughness: 0.9 }), { pos: [px, y0 + 1.86, -d / 2 + WALL_T + 0.08], cast: false }));
    }
    // часы на боковой стене
    const clockFace = new THREE.MeshBasicMaterial({ color: 0xefe6ce });
    const clockRim = mat('#2b241c', { roughness: 0.6 });
    const clock = new THREE.Group();
    clock.add(cyl(0.24, 0.24, 0.05, clockRim, 18, { pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0] }));
    clock.add(cyl(0.2, 0.2, 0.03, clockFace, 18, { pos: [0, 0, 0.03], rot: [Math.PI / 2, 0, 0], cast: false }));
    clock.position.set(w / 2 - WALL_T - 0.06, y0 + 2.05, -d * 0.2);
    clock.rotation.y = -Math.PI / 2;
    g.add(clock);
  }

  // лампы на потолке
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4dc });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x6f6a60, roughness: 0.6 });
  const lamps = o.lamps ?? Math.max(1, Math.round(w / 6));
  for (let i = 0; i < lamps; i++) {
    const lx = lamps === 1 ? 0 : -w / 2 + (i + 0.5) * (w / lamps);
    g.add(box(0.86, 0.07, 0.3, housingMat, { pos: [lx, y0 + h - 0.05, 0], cast: false }));
    g.add(box(0.74, 0.04, 0.22, lampMat, { pos: [lx, y0 + h - 0.1, 0], cast: false }));
  }
  if (o.light !== false) {
    const pl = new THREE.PointLight(0xffd7a8, o.lightIntensity ?? 6, Math.max(w, d) * 0.95, 2);
    pl.position.set(0, y0 + h * 0.62, 0);
    g.add(pl);
  }
  ctx.interiors = ctx.interiors ?? [];
  ctx.interiors.push({ type: o.kind ?? 'house', w, d });
}

/**
 * Пустая коробка: четыре стены (передняя с проёмом), пол и потолок.
 * Возвращает границы проёма, чтобы снаружи повесить дверь.
 */
export function hollowRoom(g, ctx, o) {
  const { w, d, h } = o;
  const ox = o.x, oz = o.z, rotY = o.rotY ?? 0;
  const y0 = o.y0 ?? 0;
  const wallMat = o.wallMat;
  const doorX = o.doorX ?? 0;
  const doorW = o.doorW ?? 1.85;
  const doorH = o.doorH ?? 2.35;
  const t = WALL_T;
  const left = doorX - doorW / 2;
  const right = doorX + doorW / 2;
  const wallH = y0 + h;
  const wallY = wallH / 2;
  const doorTop = y0 + doorH;

  // передняя стена (z = +d/2)
  const frontZ = d / 2 - t / 2;
  const leftW = left + w / 2;
  if (leftW > 0.02) {
    g.add(box(leftW, wallH, t, wallMat, { pos: [-w / 2 + leftW / 2, wallY, frontZ] }));
    pushCollider(ctx, -w / 2 + leftW / 2, frontZ, leftW, t, wallH, 0, ox, oz, rotY, o.kind ?? 'wall');
  }
  const rightW = w / 2 - right;
  if (rightW > 0.02) {
    g.add(box(rightW, wallH, t, wallMat, { pos: [w / 2 - rightW / 2, wallY, frontZ] }));
    pushCollider(ctx, w / 2 - rightW / 2, frontZ, rightW, t, wallH, 0, ox, oz, rotY, o.kind ?? 'wall');
  }
  // перемычка над дверью
  g.add(box(doorW + 0.04, wallH - doorTop, t, wallMat, { pos: [doorX, doorTop + (wallH - doorTop) / 2, frontZ] }));

  // задняя и боковые стены
  g.add(box(w, wallH, t, wallMat, { pos: [0, wallY, -d / 2 + t / 2] }));
  pushCollider(ctx, 0, -d / 2 + t / 2, w, t, wallH, 0, ox, oz, rotY, o.kind ?? 'wall');
  for (const sx of [-1, 1]) {
    g.add(box(t, wallH, d, wallMat, { pos: [sx * (w / 2 - t / 2), wallY, 0] }));
    pushCollider(ctx, sx * (w / 2 - t / 2), 0, t, d, wallH, 0, ox, oz, rotY, o.kind ?? 'wall');
  }

  furnishShell(g, ctx, { ...o, w, d, h });
  return { doorX, doorW, doorH, left, right };
}

/** Площадка (крыльцо, пол) — по ней игрок шагает вверх. */
export function addPlatform(ctx, ox, oz, rotY, lx, lz, w, d, y) {
  const c = Math.cos(rotY), sn = Math.sin(rotY);
  const px = ox + lx * c + lz * sn;
  const pz = oz - lx * sn + lz * c;
  ctx.platforms = ctx.platforms ?? [];
  ctx.platforms.push({
    x: px, z: pz, w, d, rotY, y,
    minX: px - (Math.abs(w * c) + Math.abs(d * sn)) / 2,
    maxX: px + (Math.abs(w * c) + Math.abs(d * sn)) / 2,
    minZ: pz - (Math.abs(w * sn) + Math.abs(d * c)) / 2,
    maxZ: pz + (Math.abs(w * sn) + Math.abs(d * c)) / 2,
  });
}

/** Открытый дверной проём: наличник и распахнутая створка. */
export function openDoorway(g, o = {}) {
  const x = o.x ?? 0;
  const z = o.z ?? 0;
  const w = o.w ?? 1.85;
  const h = o.h ?? 2.35;
  const frameMat = MATS_FRAME;
  g.add(box(0.12, h + 0.1, 0.2, frameMat, { pos: [x - w / 2 - 0.02, (h + 0.1) / 2, z] }));
  g.add(box(0.12, h + 0.1, 0.2, frameMat, { pos: [x + w / 2 + 0.02, (h + 0.1) / 2, z] }));
  g.add(box(w + 0.28, 0.14, 0.22, frameMat, { pos: [x, h + 0.12, z] }));
  // распахнутая створка внутрь
  const leafW = w * 0.5;
  const leaf = new THREE.Group();
  leaf.position.set(x - w / 2 + 0.04, 0, z - 0.05);
  leaf.rotation.y = -1.15;
  leaf.add(box(leafW, h - 0.12, 0.07, o.color ? mat(o.color, { roughness: 0.8 }) : MATS_FRAME, { pos: [leafW / 2, (h - 0.12) / 2 + 0.02, 0] }));
  if (o.glass) leaf.add(box(leafW - 0.2, h * 0.45, 0.03, MATS_GLASS, { pos: [leafW / 2, h * 0.6, 0.05], cast: false }));
  leaf.add(sphere(0.05, MATS_CHROME, 8, { pos: [leafW - 0.12, 1.05, 0.09], cast: false }));
  g.add(leaf);
  // тёплый свет из проёма
  g.add(box(w - 0.1, 0.03, 0.5, mat('#f0dfb4', { roughness: 0.9, emissive: 0x3a2c14, emissiveIntensity: 0.6 }), { pos: [x, 0.02, z - 0.3], cast: false }));
  return leaf;
}

const MATS_FRAME = mat('#4a3a2a', { roughness: 0.8 });
const MATS_GLASS = new THREE.MeshStandardMaterial({ color: 0x9fc0c8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 });
const MATS_CHROME = new THREE.MeshStandardMaterial({ color: 0xd8dee0, roughness: 0.15, metalness: 1 });

/* --------------------------------------------------------------- мебель */

function colliderFor(ctx, o, lx, lz, w, d, h) {
  pushCollider(ctx, lx, lz, w, d, h, o.y0 ?? 0, o.ox, o.oz, o.rotY, 'furniture');
}

function sofa(g, ctx, o, x, z, rotY, color = '#5b6b7a') {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  const m = mat(color, { roughness: 0.95 });
  grp.add(box(2.2, 0.4, 0.9, m, { pos: [0, 0.3, 0] }));
  grp.add(box(2.24, 0.62, 0.24, m, { pos: [0, 0.6, -0.36] }));
  for (const sx of [-1, 1]) grp.add(box(0.22, 0.5, 0.9, m, { pos: [sx * 1.02, 0.55, 0] }));
  for (const sx of [-1, 1]) grp.add(box(0.9, 0.16, 0.78, mat('#7a8695', { roughness: 0.95 }), { pos: [sx * 0.5, 0.55, 0.04] }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) grp.add(box(0.1, 0.12, 0.1, MATS_DARKWOOD, { pos: [sx * 0.95, 0.06, sz * 0.35], cast: false }));
  g.add(grp);
  colliderFor(ctx, o, x, z, 2.3, 1.0, 0.8);
}

function table(g, ctx, o, x, z, rotY = 0, w = 1.3, d = 0.8, h = 0.75, color = '#6b4a2f') {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  grp.add(box(w, 0.08, d, mat(color, { roughness: 0.8 }), { pos: [0, h, 0] }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    grp.add(box(0.07, h, 0.07, MATS_DARKWOOD, { pos: [sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1)] }));
  }
  g.add(grp);
  colliderFor(ctx, o, x, z, w, d, h);
}

function chair(g, ctx, o, x, z, rotY, color = '#4a3a2a') {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  const m = mat(color, { roughness: 0.9 });
  grp.add(box(0.46, 0.06, 0.46, m, { pos: [0, 0.45, 0] }));
  grp.add(box(0.46, 0.5, 0.06, m, { pos: [0, 0.72, -0.2] }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    grp.add(box(0.05, 0.44, 0.05, m, { pos: [sx * 0.18, 0.22, sz * 0.18] }));
  }
  g.add(grp);
  colliderFor(ctx, o, x, z, 0.5, 0.5, 0.9);
}

function counter(g, ctx, o, x, z, w, d, color = '#7a5a3a') {
  g.add(box(w, 0.95, d, mat(color, { roughness: 0.75 }), { pos: [x, 0.475, z] }));
  g.add(box(w + 0.12, 0.08, d + 0.12, mat('#d8d2c2', { roughness: 0.5 }), { pos: [x, 0.98, z] }));
  colliderFor(ctx, o, x, z, w, d, 1.0);
}

function shelf(g, ctx, o, x, z, rotY, w = 1.6, h = 1.9, color = '#7d6144') {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  const m = mat(color, { roughness: 0.85 });
  grp.add(box(w, 0.06, 0.42, m, { pos: [0, 0.05, 0] }));
  grp.add(box(0.06, h, 0.42, m, { pos: [-w / 2, h / 2, 0] }));
  grp.add(box(0.06, h, 0.42, m, { pos: [w / 2, h / 2, 0] }));
  for (let i = 0; i < 4; i++) {
    grp.add(box(w - 0.1, 0.05, 0.4, m, { pos: [0, 0.45 + i * 0.45, 0] }));
    // товары на полке
    for (let k = 0; k < 5; k++) {
      if (Math.random() < 0.25) continue;
      const c = ['#c4562e', '#8fa33f', '#d4a13a', '#a8402f', '#7a8ea0'][(i * 5 + k) % 5];
      grp.add(box(0.18, 0.24, 0.24, mat(c, { roughness: 0.8 }), { pos: [-w / 2 + 0.25 + k * (w - 0.5) / 5, 0.45 + i * 0.45 + 0.15, 0] }));
    }
  }
  g.add(grp);
  colliderFor(ctx, o, x, z, w, 0.45, h);
}

function bed(g, ctx, o, x, z, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  grp.add(box(1.5, 0.3, 2.0, MATS_DARKWOOD, { pos: [0, 0.2, 0] }));
  grp.add(box(1.42, 0.2, 1.9, mat('#e8e2d6', { roughness: 0.95 }), { pos: [0, 0.42, 0] }));
  grp.add(box(1.45, 0.12, 1.15, mat('#7d8fa0', { roughness: 0.95 }), { pos: [0, 0.5, 0.35] }));
  grp.add(box(0.7, 0.14, 0.34, mat('#f3efe4', { roughness: 0.95 }), { pos: [0, 0.55, -0.72] }));
  grp.add(box(1.5, 0.7, 0.1, MATS_DARKWOOD, { pos: [0, 0.45, -1.0] }));
  g.add(grp);
  colliderFor(ctx, o, x, z, 1.6, 2.1, 0.7);
}

const MATS_DARKWOOD = mat('#4a3220', { roughness: 0.8 });

function cabinet(g, ctx, o, x, z, rotY = 0, w = 0.9, h = 1.6, d = 0.45, color = '#6d6152') {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  const m = mat(color, { roughness: 0.8 });
  grp.add(box(w, h, d, m, { pos: [0, h / 2, 0] }));
  for (let i = 0; i < 3; i++) {
    grp.add(box(w - 0.1, 0.02, 0.03, MATS_DARKWOOD, { pos: [0, 0.45 + i * 0.45, d / 2 + 0.01], cast: false }));
    grp.add(sphere(0.03, MATS_CHROME, 6, { pos: [w * 0.25, 0.62 + i * 0.45, d / 2 + 0.03], cast: false }));
  }
  g.add(grp);
  colliderFor(ctx, o, x, z, w, d, h);
}

function rug(g, o, x, z, w, d, color = '#7a4a3a') {
  g.add(box(w, 0.02, d, mat(color, { roughness: 1 }), { pos: [x, 0.07, z], cast: false }));
}

function tvUnit(g, ctx, o, x, z, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  grp.add(box(1.4, 0.5, 0.42, MATS_DARKWOOD, { pos: [0, 0.25, 0] }));
  const screen = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.25, metalness: 0.2, emissive: 0x1d3a55, emissiveIntensity: 0.75 });
  grp.add(box(1.05, 0.62, 0.07, MATS_DARKWOOD, { pos: [0, 0.92, -0.1] }));
  grp.add(box(0.96, 0.54, 0.03, screen, { pos: [0, 0.92, -0.06], cast: false }));
  g.add(grp);
  colliderFor(ctx, o, x, z, 1.5, 0.5, 1.3);
}

function kitchen(g, ctx, o, x, z, w = 2.6) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.add(box(w, 0.9, 0.6, mat('#cfc6ae', { roughness: 0.6 }), { pos: [0, 0.45, 0] }));
  grp.add(box(w + 0.1, 0.06, 0.66, mat('#e8e2d6', { roughness: 0.35 }), { pos: [0, 0.94, 0] }));
  grp.add(box(0.5, 0.05, 0.36, MATS_CHROME, { pos: [-w * 0.25, 0.92, 0.06], cast: false }));
  grp.add(box(w * 0.8, 0.7, 0.34, mat('#cfc6ae', { roughness: 0.6 }), { pos: [0, 1.85, -0.1] }));
  grp.add(box(0.72, 1.75, 0.68, mat('#e6e6e0', { roughness: 0.45, metalness: 0.25 }), { pos: [w / 2 + 0.6, 0.88, 0] }));
  grp.add(box(0.68, 0.06, 0.64, MATS_CHROME, { pos: [w / 2 + 0.6, 1.78, 0], cast: false }));
  g.add(grp);
  colliderFor(ctx, o, x, z, w, 0.65, 1.0);
  colliderFor(ctx, o, x + w / 2 + 0.6, z, 0.75, 0.7, 1.8);
}

function plant(g, ctx, o, x, z) {
  g.add(cyl(0.22, 0.18, 0.36, mat('#8a5a3a', { roughness: 0.9 }), 8, { pos: [x, 0.18, z] }));
  const leaf = mat('#4f7a3a', { roughness: 1, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(box(0.06, 0.5, 0.16, leaf, { pos: [x + Math.cos(a) * 0.12, 0.6, z + Math.sin(a) * 0.12], rot: [0, a, 0.3] }));
  }
  colliderFor(ctx, o, x, z, 0.5, 0.5, 1.0);
}

function crates(g, ctx, o, x, z, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  for (let i = 0; i < 3; i++) {
    const y = 0.35 + i * 0.62;
    grp.add(box(0.85, 0.6, 0.85, mat('#8a6a44', { roughness: 0.85 }), { pos: [i * 0.1, y, i * 0.08] }));
  }
  g.add(grp);
  colliderFor(ctx, o, x, z, 1.0, 1.0, 1.8);
}

function picture(g, x, y, z, rotY, color = '#8a6a3a') {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.y = rotY;
  grp.add(box(0.7, 0.52, 0.05, MATS_DARKWOOD, { pos: [0, 0, 0], cast: false }));
  grp.add(box(0.6, 0.42, 0.02, mat(color, { roughness: 0.9 }), { pos: [0, 0, 0.04], cast: false }));
  g.add(grp);
}

/** Мебель под тип заведения. */
export function furnish(g, ctx, kind, o) {
  const rng = makeRng(o.seed ?? 7);
  const { w, d, h } = o;
  const ctxO = { ox: o.x, oz: o.z, rotY: o.rotY ?? 0, y0: o.y0 ?? 0 };
  const inner = new THREE.Group();
  inner.position.y = o.y0 ?? 0;
  g.add(inner);
  const base = g;
  g = inner;
  const doorX = o.doorX ?? 0;
  const back = -d / 2 + 0.8;
  const halfW = w / 2 - 0.8;

  if (kind === 'house') {
    rug(g, o, 0, 0.4, 2.6, 2.0, rng.pick(['#7a4a3a', '#3f5a6a', '#6a5a3a']));
    sofa(g, ctx, ctxO, -halfW + 1.2, 0.2, Math.PI / 2, rng.pick(['#5b6b7a', '#6b5a4a', '#4a5a4a']));
    table(g, ctx, ctxO, -0.2, 0.4, 0, 1.3, 0.75, 0.45);
    tvUnit(g, ctx, ctxO, halfW - 0.4, 0.2, -Math.PI / 2);
    kitchen(g, ctx, ctxO, -1.2, back, 2.4);
    bed(g, ctx, ctxO, halfW - 1.5, -d / 2 + 2.0, Math.PI / 2);
    cabinet(g, ctx, ctxO, doorX + 2.2, -d / 2 + 0.5, 0, 1.1, 1.9, 0.5);
    plant(g, ctx, ctxO, -halfW + 0.6, -d / 2 + 1.0);
    picture(g, 0, 1.75, -d / 2 + 0.16, 0, rng.pick(['#8a6a3a', '#4a6a8a', '#7a5a4a']));
    picture(g, -w / 2 + 0.16, 1.7, 1.0, Math.PI / 2);
    return;
  }

  if (kind === 'store') {
    // прилавок справа от входа
    counter(g, ctx, ctxO, halfW - 1.4, 1.4, 3.4, 0.9, '#6d5236');
    g.add(box(0.5, 0.32, 0.36, mat('#c9c2b2', { roughness: 0.5 }), { pos: [halfW - 1.4, 1.16, 1.4], cast: false }));
    g.add(box(0.22, 0.3, 0.5, mat('#3a3a34', { roughness: 0.5 }), { pos: [halfW - 2.4, 1.18, 1.4], cast: false }));
    // стеллажи в два ряда
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 2; i++) {
        shelf(g, ctx, ctxO, -halfW + 1.2 + i * 3.4, -1.4 + row * 2.6, 0);
      }
    }
    // холодильники у задней стены
    for (let i = 0; i < 3; i++) {
      const x = -halfW + 1.0 + i * 1.3;
      g.add(box(1.15, 2.1, 0.8, mat('#d8dcd8', { roughness: 0.4, metalness: 0.2 }), { pos: [x, 1.05, back] }));
      g.add(box(0.95, 1.5, 0.04, MATS_GLASS, { pos: [x, 1.2, back + 0.42], cast: false }));
      colliderFor(ctx, ctxO, x, back, 1.2, 0.85, 2.1);
    }
    crates(g, ctx, ctxO, halfW - 1.0, -d / 2 + 1.3, 0.4);
    plant(g, ctx, ctxO, -halfW + 0.6, 2.0);
    return;
  }

  if (kind === 'diner') {
    // барная стойка вдоль левой стены
    counter(g, ctx, ctxO, -halfW + 1.2, 0.6, 0.9, 5.0, '#31504b');
    for (let i = 0; i < 5; i++) {
      const z = 0.6 - 2.0 + i * 1.0;
      g.add(cyl(0.2, 0.2, 0.62, MATS_CHROME, 10, { pos: [-halfW + 2.3, 0.31, z] }));
      g.add(cyl(0.24, 0.24, 0.08, mat('#a83f3a', { roughness: 0.8 }), 10, { pos: [-halfW + 2.3, 0.66, z] }));
      colliderFor(ctx, ctxO, -halfW + 2.3, z, 0.5, 0.5, 0.7);
    }
    // кабинки справа
    for (let i = 0; i < 3; i++) {
      const z = -2.0 + i * 2.1;
      table(g, ctx, ctxO, halfW - 2.0, z, 0, 1.1, 0.8, 0.75, '#8a4a3a');
      for (const sx of [-1, 1]) {
        g.add(box(0.5, 0.45, 1.3, mat('#a83f3a', { roughness: 0.9 }), { pos: [halfW - 2.0 + sx * 1.0, 0.28, z] }));
        g.add(box(0.5, 0.55, 1.3, mat('#a83f3a', { roughness: 0.9 }), { pos: [halfW - 2.0 + sx * 1.0, 0.5, z + 0.38] }));
        colliderFor(ctx, ctxO, halfW - 2.0 + sx * 1.0, z, 0.55, 1.35, 0.8);
      }
    }
    // кухонная раздача
    g.add(box(2.4, 0.35, 0.7, MATS_CHROME, { pos: [0, 1.0, back] }));
    g.add(box(2.4, 1.0, 0.7, mat('#9e3f31', { roughness: 0.8 }), { pos: [0, 0.5, back] }));
    // музыкальный автомат
    const juke = new THREE.Group();
    juke.position.set(doorX - 2.6, 0, d / 2 - 1.0);
    juke.add(box(0.9, 1.0, 0.5, mat('#a8402f', { roughness: 0.6 }), { pos: [0, 0.5, 0] }));
    juke.add(sphere(0.45, mat('#a8402f', { roughness: 0.6 }), 12, { pos: [0, 1.05, 0], cast: false }));
    juke.add(box(0.6, 0.45, 0.06, new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), { pos: [0, 1.05, 0.34], cast: false }));
    for (const sx of [-1, 1]) juke.add(box(0.12, 0.5, 0.42, MATS_CHROME, { pos: [sx * 0.4, 0.35, 0] }));
    juke.add(box(0.7, 0.12, 0.4, MATS_DARKWOOD, { pos: [0, 0.12, 0] }));
    g.add(juke);
    colliderFor(ctx, ctxO, doorX - 2.6, d / 2 - 1.0, 1.0, 0.6, 1.6);
    return;
  }

  if (kind === 'clinic') {
    // стойка регистратуры
    counter(g, ctx, ctxO, 0, back + 0.4, 3.0, 0.8, '#5f7a86');
    // койки
    for (let i = 0; i < 2; i++) {
      bed(g, ctx, ctxO, -halfW + 1.4, -1.6 + i * 3.2, 0);
      g.add(box(0.06, 1.9, 2.4, mat('#cfe0e4', { roughness: 0.7 }), { pos: [-halfW + 2.5, 0.95, -1.6 + i * 3.2] }));
      colliderFor(ctx, ctxO, -halfW + 2.5, -1.6 + i * 3.2, 0.1, 2.4, 1.9);
    }
    cabinet(g, ctx, ctxO, halfW - 0.8, -1.0, -Math.PI / 2, 1.2, 1.8, 0.5, '#d8dcd8');
    cabinet(g, ctx, ctxO, halfW - 0.8, 1.6, -Math.PI / 2, 1.2, 1.8, 0.5, '#d8dcd8');
    for (let i = 0; i < 2; i++) chair(g, ctx, ctxO, -0.8 + i * 1.2, 0.4, Math.PI, '#4a6a7a');
    plant(g, ctx, ctxO, doorX - 2.4, d / 2 - 1.1);
    return;
  }

  if (kind === 'gunshop') {
    counter(g, ctx, ctxO, 0, 1.6, 4.2, 0.9, '#4a3a2a');
    // витрина
    g.add(box(3.6, 0.16, 0.8, MATS_CHROME, { pos: [0, 1.02, 1.6], cast: false }));
    for (let i = 0; i < 5; i++) {
      g.add(box(0.16, 0.14, 0.5, mat('#2a2c28', { roughness: 0.5 }), { pos: [-1.6 + i * 0.8, 1.15, 1.6], rot: [0, 0.2, 0], cast: false }));
    }
    // стеллаж с оружием на задней стене
    g.add(box(6.0, 2.2, 0.3, mat('#5a4632', { roughness: 0.85 }), { pos: [0, 1.2, back - 0.1] }));
    for (let i = 0; i < 7; i++) {
      g.add(box(0.1, 0.9, 0.12, mat('#33352f', { roughness: 0.5, metalness: 0.4 }), { pos: [-2.4 + i * 0.8, 1.3, back + 0.1], rot: [0, 0, 0.12], cast: false }));
    }
    colliderFor(ctx, ctxO, 0, back - 0.1, 6.2, 0.5, 2.3);
    shelf(g, ctx, ctxO, -halfW + 1.0, 0.4, Math.PI / 2, 1.4, 1.8, '#5a4632');
    shelf(g, ctx, ctxO, halfW - 1.0, 0.4, -Math.PI / 2, 1.4, 1.8, '#5a4632');
    crates(g, ctx, ctxO, halfW - 1.2, -d / 2 + 1.4, 0.5);
    return;
  }

  if (kind === 'police') {
    // два рабочих стола
    for (let i = 0; i < 2; i++) {
      const x = -2.6 + i * 3.2;
      table(g, ctx, ctxO, x, -0.6, 0, 1.8, 0.9, 0.75, '#5a4a3a');
      chair(g, ctx, ctxO, x, 0.4, Math.PI, '#3a3a34');
      g.add(box(0.42, 0.3, 0.05, mat('#1b2430', { roughness: 0.3, emissive: 0x1d3a55, emissiveIntensity: 0.6 }), { pos: [x + 0.5, 0.95, -0.9], rot: [0, 0, 0], cast: false }));
      g.add(box(0.3, 0.2, 0.4, mat('#c9c2b2', { roughness: 0.9 }), { pos: [x - 0.5, 0.9, -0.5], cast: false }));
    }
    cabinet(g, ctx, ctxO, halfW - 0.7, -2.6, -Math.PI / 2, 1.0, 1.7, 0.5, '#5a6066');
    cabinet(g, ctx, ctxO, halfW - 0.7, 2.2, -Math.PI / 2, 1.0, 1.7, 0.5, '#5a6066');
    // камера в углу
    const cellX = -halfW + 2.0;
    const cellZ = -d / 2 + 2.2;
    for (let i = 0; i < 6; i++) {
      g.add(cyl(0.035, 0.035, 2.3, MATS_CHROME, 6, { pos: [cellX - 1.4 + i * 0.55, 1.15, cellZ + 1.3] }));
    }
    g.add(box(3.3, 0.1, 0.1, MATS_CHROME, { pos: [cellX, 2.3, cellZ + 1.3] }));
    g.add(box(3.3, 0.1, 0.1, MATS_CHROME, { pos: [cellX, 0.6, cellZ + 1.3] }));
    colliderFor(ctx, ctxO, cellX, cellZ + 1.3, 3.4, 0.16, 2.4);
    // койка в камере
    g.add(box(1.0, 0.35, 2.0, mat('#7a7f82', { roughness: 0.8 }), { pos: [cellX - 0.9, 0.35, cellZ] }));
    colliderFor(ctx, ctxO, cellX - 0.9, cellZ, 1.1, 2.1, 0.6);
    // доска розыска
    g.add(box(3.0, 1.4, 0.08, mat('#8a6a44', { roughness: 0.9 }), { pos: [0, 1.9, back + 0.05] }));
    for (let i = 0; i < 4; i++) {
      g.add(box(0.42, 0.52, 0.02, mat('#e6ddc9', { roughness: 0.9 }), { pos: [-1.1 + i * 0.75, 1.95, back + 0.11], cast: false }));
    }
    return;
  }

  if (kind === 'warehouse') {
    for (let i = 0; i < 6; i++) {
      crates(g, ctx, ctxO, -halfW + 1.2 + (i % 3) * 2.6, -d / 2 + 1.6 + Math.floor(i / 3) * 3.0, rng.range(-0.4, 0.4));
    }
    // стол с картой
    table(g, ctx, ctxO, 1.0, 1.0, 0, 3.2, 1.6, 0.85, '#5a4632');
    g.add(box(2.4, 0.02, 1.1, mat('#e8e0c8', { roughness: 0.95 }), { pos: [1.0, 0.88, 1.0], cast: false }));
    for (let i = 0; i < 4; i++) chair(g, ctx, ctxO, -0.2 + i * 1.0, 2.2, Math.PI, '#3a3a34');
    // бочки и поддоны
    for (let i = 0; i < 4; i++) {
      const x = halfW - 1.0 - (i % 2) * 1.4;
      const z = -d / 2 + 2.0 + Math.floor(i / 2) * 2.2;
      g.add(cyl(0.34, 0.34, 0.95, mat(i % 2 ? '#6c5136' : '#7a4a33', { roughness: 0.8 }), 12, { pos: [x, 0.475, z] }));
      colliderFor(ctx, ctxO, x, z, 0.7, 0.7, 1.0);
    }
    g.add(box(2.4, 0.14, 1.6, mat('#8a6a44', { roughness: 0.9 }), { pos: [-2.0, 0.1, 1.6], cast: false }));
    return;
  }

  // по умолчанию — пусто
}

/** Собрать интерьер целиком: коробка + дверь + мебель. Возвращает проём. */
export function buildInterior(g, ctx, o) {
  const y0 = o.y0 ?? 0;
  const room = hollowRoom(g, ctx, o);
  const doorZ = o.d / 2 - 0.1;
  const door = new THREE.Group();
  door.position.y = y0;
  g.add(door);
  openDoorway(door, { x: room.doorX, z: doorZ, w: room.doorW, h: room.doorH, glass: o.glassDoor, color: o.doorColor });
  furnish(g, ctx, o.kind, { ...o, y0 });
  // площадка пола для шага вверх
  ctx.platforms = ctx.platforms ?? [];
  const c = Math.cos(o.rotY ?? 0), sn = Math.sin(o.rotY ?? 0);
  ctx.platforms.push({
    x: o.x, z: o.z, w: o.w, d: o.d, rotY: o.rotY ?? 0, y: y0,
    minX: o.x - (Math.abs(o.w * c) + Math.abs(o.d * sn)) / 2,
    maxX: o.x + (Math.abs(o.w * c) + Math.abs(o.d * sn)) / 2,
    minZ: o.z - (Math.abs(o.w * sn) + Math.abs(o.d * c)) / 2,
    maxZ: o.z + (Math.abs(o.w * sn) + Math.abs(o.d * c)) / 2,
  });
  ctx.interactables = ctx.interactables ?? [];
  return room;
}
