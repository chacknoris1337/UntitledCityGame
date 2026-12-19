import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MATS } from '../world/materials.js';
import { box, cyl, mesh, mat, clamp, damp, rand, pick } from '../core/utils.js';

const GLASS = new THREE.MeshStandardMaterial({ color: 0x2b3740, roughness: 0.08, metalness: 0.75 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xc6ccce, roughness: 0.16, metalness: 1 });
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.95 });
const RIM = new THREE.MeshStandardMaterial({ color: 0x9aa0a2, roughness: 0.28, metalness: 0.95 });
const HEADLIGHT = new THREE.MeshStandardMaterial({ color: 0xf6eed2, roughness: 0.15, emissive: 0x33301f, emissiveIntensity: 0.4 });
const TAILLIGHT = new THREE.MeshStandardMaterial({ color: 0x8e2218, roughness: 0.35, emissive: 0x4a0d08, emissiveIntensity: 0.7 });
const TRIM = new THREE.MeshStandardMaterial({ color: 0x2c2c2a, roughness: 0.8 });

function rb(w, h, d, r = 0.08) {
  return new RoundedBoxGeometry(w, h, d, 3, r);
}

function buildWheel(x, z, radius = 0.36, width = 0.24) {
  const g = new THREE.Group();
  g.position.set(x, radius, z);
  const tire = cyl(radius, radius, width, RUBBER, 16, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2] });
  g.add(tire);
  const rim = cyl(radius * 0.58, radius * 0.58, width + 0.02, RIM, 12, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2] });
  g.add(rim);
  const hub = cyl(radius * 0.22, radius * 0.22, width + 0.06, CHROME, 10, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2] });
  g.add(hub);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(box(0.05, radius * 0.9, 0.05, TRIM, {
      pos: [width / 2 + 0.01, Math.cos(a) * radius * 0.34, Math.sin(a) * radius * 0.34],
      rot: [a, 0, 0], cast: false,
    }));
  }
  return g;
}

function buildCarModel(type, color, opts = {}) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.35 });
  const paintDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.72), roughness: 0.5, metalness: 0.3 });
  const wheels = [];

  if (type === 'pickup') {
    // chassis + bed
    g.add(mesh(rb(1.86, 0.5, 4.7, 0.1), paint, { pos: [0, 0.72, 0] }));
    g.add(mesh(rb(1.9, 0.28, 1.9, 0.08), paint, { pos: [0, 0.98, -1.25] }));
    g.add(box(1.5, 0.32, 1.85, TRIM, { pos: [0, 1.06, -1.2] }));
    g.add(box(0.08, 0.5, 1.9, paint, { pos: [0.89, 1.02, -1.25] }));
    g.add(box(0.08, 0.5, 1.9, paint, { pos: [-0.89, 1.02, -1.25] }));
    g.add(box(1.86, 0.5, 0.08, paintDark, { pos: [0, 1.02, -2.2] }));
    // cabin
    g.add(mesh(rb(1.72, 0.72, 1.75, 0.1), paint, { pos: [0, 1.18, 0.75] }));
    g.add(mesh(rb(1.58, 0.55, 1.2, 0.07), GLASS, { pos: [0, 1.42, 0.72], cast: false }));
    g.add(mesh(rb(1.7, 0.12, 1.6, 0.05), paint, { pos: [0, 1.72, 0.72] }));
    // windshield
    const wshield = box(1.5, 0.62, 0.06, GLASS, { pos: [0, 1.38, 1.6], rot: [-0.32, 0, 0], cast: false });
    g.add(wshield);
    g.add(box(1.56, 0.08, 0.12, paint, { pos: [0, 0.98, 2.28] }));
    // lights + bumpers
    for (const sx of [-1, 1]) {
      g.add(box(0.34, 0.18, 0.08, HEADLIGHT, { pos: [sx * 0.66, 0.8, 2.34], cast: false }));
      g.add(box(0.3, 0.16, 0.08, TAILLIGHT, { pos: [sx * 0.72, 0.86, -2.32], cast: false }));
    }
    g.add(box(1.8, 0.15, 0.18, CHROME, { pos: [0, 0.56, 2.36] }));
    g.add(box(1.8, 0.15, 0.18, CHROME, { pos: [0, 0.56, -2.36] }));
    g.add(box(1.1, 0.2, 0.06, TRIM, { pos: [0, 0.83, 2.36] }));
    g.add(box(0.28, 0.1, 0.04, MATS.white, { pos: [0, 0.65, 2.42], cast: false }));
    // mirrors
    for (const sx of [-1, 1]) {
      g.add(box(0.16, 0.1, 0.24, paintDark, { pos: [sx * 0.94, 1.3, 1.52] }));
    }
    // roll bar
    g.add(cyl(0.04, 0.04, 1.7, CHROME, 6, { pos: [0, 1.55, -0.35], rot: [0, 0, Math.PI / 2] }));
    g.add(cyl(0.04, 0.04, 0.6, CHROME, 6, { pos: [0.82, 1.3, -0.35] }));
    g.add(cyl(0.04, 0.04, 0.6, CHROME, 6, { pos: [-0.82, 1.3, -0.35] }));
    wheels.push(buildWheel(-0.93, 1.5, 0.38, 0.26), buildWheel(0.93, 1.5, 0.38, 0.26));
    wheels.push(buildWheel(-0.93, -1.5, 0.38, 0.26), buildWheel(0.93, -1.5, 0.38, 0.26));
    // cargo in bed
    g.add(box(0.7, 0.5, 0.6, MATS.wood, { pos: [-0.2, 1.28, -1.4] }));
    g.add(box(0.5, 0.35, 0.45, mat('#4b5a3f', { roughness: 0.95 }), { pos: [0.4, 1.24, -0.9] }));
  } else if (type === 'van') {
    g.add(mesh(rb(2.0, 1.6, 4.9, 0.12), paint, { pos: [0, 1.25, 0] }));
    g.add(mesh(rb(1.9, 0.6, 3.2, 0.08), GLASS, { pos: [0, 1.72, -0.4], cast: false }));
    g.add(box(1.92, 0.7, 0.06, GLASS, { pos: [0, 1.7, 2.4], rot: [-0.12, 0, 0], cast: false }));
    g.add(box(1.94, 0.6, 0.06, GLASS, { pos: [0, 1.7, -2.4], cast: false }));
    g.add(box(2.04, 0.16, 0.3, paintDark, { pos: [0, 0.5, 2.4] }));
    g.add(box(2.04, 0.16, 0.3, paintDark, { pos: [0, 0.5, -2.4] }));
    for (const sx of [-1, 1]) {
      g.add(box(0.3, 0.2, 0.08, HEADLIGHT, { pos: [sx * 0.7, 0.9, 2.46], cast: false }));
      g.add(box(0.24, 0.34, 0.08, TAILLIGHT, { pos: [sx * 0.82, 1.1, -2.46], cast: false }));
      g.add(box(0.14, 0.09, 0.22, paintDark, { pos: [sx * 1.02, 1.6, 2.0] }));
    }
    g.add(box(1.6, 0.08, 0.06, TRIM, { pos: [0, 1.55, 2.48] }));
    wheels.push(buildWheel(-1.0, 1.55, 0.38, 0.26), buildWheel(1.0, 1.55, 0.38, 0.26));
    wheels.push(buildWheel(-1.0, -1.55, 0.38, 0.26), buildWheel(1.0, -1.55, 0.38, 0.26));
  } else {
    // sedan
    g.add(mesh(rb(1.84, 0.58, 4.3, 0.16), paint, { pos: [0, 0.68, 0] }));
    g.add(mesh(rb(1.88, 0.22, 4.35, 0.08), paintDark, { pos: [0, 0.42, 0] }));
    // hood & trunk slope
    g.add(mesh(rb(1.7, 0.16, 1.3, 0.07), paint, { pos: [0, 0.94, 1.5] }));
    g.add(mesh(rb(1.7, 0.16, 1.0, 0.07), paint, { pos: [0, 0.94, -1.62] }));
    // cabin
    g.add(mesh(rb(1.66, 0.66, 2.2, 0.12), paint, { pos: [0, 1.22, -0.1] }));
    g.add(mesh(rb(1.5, 0.46, 1.62, 0.06), GLASS, { pos: [0, 1.36, -0.1], cast: false }));
    g.add(mesh(rb(1.58, 0.1, 2.0, 0.04), paint, { pos: [0, 1.55, -0.15] }));
    g.add(box(1.44, 0.58, 0.06, GLASS, { pos: [0, 1.3, 1.02], rot: [-0.5, 0, 0], cast: false }));
    g.add(box(1.4, 0.5, 0.06, GLASS, { pos: [0, 1.32, -1.15], rot: [0.55, 0, 0], cast: false }));
    g.add(box(1.5, 0.06, 0.08, CHROME, { pos: [0, 0.92, 1.14] }));
    // lights
    for (const sx of [-1, 1]) {
      g.add(box(0.36, 0.16, 0.07, HEADLIGHT, { pos: [sx * 0.64, 0.78, 2.16], cast: false }));
      g.add(box(0.32, 0.14, 0.07, TAILLIGHT, { pos: [sx * 0.68, 0.82, -2.14], cast: false }));
      g.add(box(0.14, 0.09, 0.2, paintDark, { pos: [sx * 0.95, 1.28, 0.72] }));
    }
    g.add(box(1.82, 0.16, 0.2, CHROME, { pos: [0, 0.56, 2.2] }));
    g.add(box(1.82, 0.16, 0.2, CHROME, { pos: [0, 0.56, -2.18] }));
    g.add(box(1.0, 0.18, 0.06, TRIM, { pos: [0, 0.8, 2.2] }));
    for (let i = 0; i < 4; i++) {
      g.add(box(0.75, 0.025, 0.02, CHROME, { pos: [0, 0.73 + i * 0.045, 2.235], cast: false }));
    }
    g.add(box(0.3, 0.1, 0.03, MATS.white, { pos: [0, 0.6, 2.28], cast: false }));
    // exhaust
    g.add(cyl(0.055, 0.055, 0.3, TRIM, 8, { pos: [0.55, 0.34, -2.2], rot: [Math.PI / 2, 0, 0] }));
    wheels.push(buildWheel(-0.9, 1.38, 0.35, 0.24), buildWheel(0.9, 1.38, 0.35, 0.24));
    wheels.push(buildWheel(-0.9, -1.38, 0.35, 0.24), buildWheel(0.9, -1.38, 0.35, 0.24));
    // roof rack
    if (Math.random() < 0.4) {
      g.add(box(1.2, 0.06, 0.08, TRIM, { pos: [0, 1.64, 0.3] }));
      g.add(box(1.2, 0.06, 0.08, TRIM, { pos: [0, 1.64, -0.7] }));
    }
  }

  if (opts.police) {
    // «панда»: белый кузов, чёрные двери, мигалка и решётка
    const black = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.5, metalness: 0.3 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.45, metalness: 0.2 });
    const badge = new THREE.MeshStandardMaterial({ color: 0xd7b25a, roughness: 0.3, metalness: 0.9 });
    for (const sx of [-1, 1]) {
      // чёрная дверь
      g.add(box(0.055, 0.56, 1.62, black, { pos: [sx * 0.94, 0.86, -0.15], cast: false }));
      // «POLICE» — три белые плашки
      for (let i = 0; i < 3; i++) {
        g.add(box(0.02, 0.1, 0.42 - i * 0.06, white, { pos: [sx * 0.975, 0.98, -0.02 - i * 0.02], cast: false }));
      }
      // звезда на двери
      g.add(cyl(0.065, 0.065, 0.02, badge, 8, { pos: [sx * 0.975, 0.82, 0.52], rot: [0, 0, Math.PI / 2], cast: false }));
      // чёрное крыло сзади
      g.add(box(0.045, 0.3, 0.7, black, { pos: [sx * 0.945, 0.72, -1.55], cast: false }));
    }
    // чёрный капот и багажник
    g.add(box(1.72, 0.03, 1.0, black, { pos: [0, 1.02, 1.72], cast: false }));
    g.add(box(1.72, 0.03, 0.8, black, { pos: [0, 1.02, -1.95], cast: false }));
    // световая балка
    g.add(box(1.15, 0.08, 0.24, black, { pos: [0, 1.62, 0.36] }));
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd83a2a, emissive: 0xa01a10, emissiveIntensity: 1.6, roughness: 0.4 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2f6ad8, emissive: 0x1030a0, emissiveIntensity: 1.8, roughness: 0.4 });
    const lamps = [
      box(0.44, 0.15, 0.22, redMat, { pos: [-0.28, 1.7, 0.36], cast: false }),
      box(0.44, 0.15, 0.22, blueMat, { pos: [0.28, 1.7, 0.36], cast: false }),
    ];
    for (const l of lamps) g.add(l);
    g.userData.lightbar = { red: lamps[0], blue: lamps[1], redMat, blueMat };
    // решётка и «клыки»
    g.add(box(1.24, 0.3, 0.09, black, { pos: [0, 0.86, 2.28], cast: false }));
    for (const sx of [-1, 1]) g.add(box(0.5, 0.12, 0.06, black, { pos: [sx * 0.42, 0.6, 2.3], cast: false }));
  }
  for (const w of wheels) g.add(w);
  // interior hints: seats + driver silhouette
  if (type !== 'van') {
    const seatMat = mat('#2f2a24', { roughness: 0.9 });
    g.add(box(0.5, 0.35, 0.3, seatMat, { pos: [-0.42, 1.06, -0.1], cast: false }));
    g.add(box(0.5, 0.35, 0.3, seatMat, { pos: [0.42, 1.06, -0.1], cast: false }));
    g.add(box(0.45, 0.45, 0.12, seatMat, { pos: [-0.42, 1.25, -0.35], rot: [0.15, 0, 0], cast: false }));
    g.add(box(0.45, 0.45, 0.12, seatMat, { pos: [0.42, 1.25, -0.35], rot: [0.15, 0, 0], cast: false }));
    const wheelSteer = mesh(new THREE.TorusGeometry(0.16, 0.025, 4, 12), TRIM, { pos: [-0.42, 1.18, 0.62], rot: [-0.3, 0, 0], cast: false });
    g.add(wheelSteer);
  }

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.wheels = wheels;
  return g;
}

/**
 * Уличное движение по кольцевым маршрутам вокруг кварталов.
 * Маршрут — прямоугольник внутри квартала, смещённый на полосу,
 * поэтому машина всегда едет по правой стороне и никогда не уезжает
 * с асфальта. Повороты плавные, перед людьми и машинами тормозит.
 */
class TrafficAI {
  constructor(game, v) {
    this.game = game;
    this.v = v;
    this.lane = 1.75;
    this.speedCap = rand(6.5, 9.5);
    this.loops = game.world.trafficLoops ?? [];
    this.loop = null;
    this.wp = 0;
    this.stuck = 0;
    this.honkCooldown = rand(0, 4);
    this.spawn();
  }

  spawn() {
    const v = this.v;
    if (!this.loops.length) return;
    // выбираем место подальше от игрока
    let loop = this.loops[0];
    let best = 0;
    let bestScore = -1;
    for (let tries = 0; tries < 8; tries++) {
      const l = pick(this.loops);
      const k = Math.floor(rand(0, l.length));
      const p = l[k];
      const d = this.game.player
        ? Math.hypot(p[0] - this.game.player.position.x, p[1] - this.game.player.position.z)
        : 100;
      const score = d;
      if (score > bestScore) { bestScore = score; loop = l; best = k; }
      if (d > 45) break;
    }
    this.loop = loop;
    this.wp = (best + 1) % loop.length;
    const start = loop[best];
    // ставим между углами, чтобы не спавниться ровно на перекрёстке
    const next = loop[this.wp];
    const t = 0.5;
    v.position.set(start[0] + (next[0] - start[0]) * t, 0, start[1] + (next[1] - start[1]) * t);
    v.yaw = Math.atan2(next[0] - start[0], next[1] - start[1]);
    v.speed = rand(2, 5);
    v.group.position.set(v.position.x, 0, v.position.z);
    v.group.rotation.y = v.yaw;
    this.stuck = 0;
    this.wp = loop.indexOf(next);
  }

  clearance() {
    const v = this.v;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let minD = 30;
    let kind = 'none';
    const check = (p, k, extra = 0) => {
      if (!p) return;
      const dx = p.x - v.position.x;
      const dz = p.z - v.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 22 || dist < 0.001) return;
      const ahead = (dx * fx + dz * fz) / dist;
      if (ahead < 0.55) return;
      const lateral = Math.abs(dx * fz - dz * fx);
      if (lateral > 2.2 + extra) return;
      if (dist < minD) { minD = dist; kind = k; }
    };
    for (const o of this.game.vehicleManager.vehicles) if (o !== v) check(o.position, 'vehicle', 0.5);
    for (const n of this.game.npcManager.npcs) if (!n.isDead) check(n.position, 'npc');
    const p = this.game.player;
    if (p && !p.vehicle && !p.dead) check(p.position, 'player');
    this.clearKind = kind;
    return minD;
  }

  update(dt) {
    const v = this.v;
    if (!this.loop || !this.loop.length) return;

    let wp = this.loop[this.wp];
    let dx = wp[0] - v.position.x;
    let dz = wp[1] - v.position.z;
    let dist = Math.hypot(dx, dz);
    // дошли до точки — берём следующую (иногда пропускаем, чтобы срезать угол помягче)
    let guard = 0;
    while (dist < 5.5 && guard++ < 4) {
      this.wp = (this.wp + 1) % this.loop.length;
      wp = this.loop[this.wp];
      dx = wp[0] - v.position.x;
      dz = wp[1] - v.position.z;
      dist = Math.hypot(dx, dz);
    }

    const desiredYaw = Math.atan2(dx, dz);
    let dy = ((desiredYaw - v.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const maxTurn = (1.4 + Math.abs(v.speed) * 0.14) * dt;
    v.yaw += clamp(dy, -maxTurn, maxTurn);

    let want = this.speedCap;
    if (Math.abs(dy) > 0.35) want *= 0.5;
    else if (Math.abs(dy) > 0.12) want *= 0.8;

    const clear = this.clearance();
    const isNpc = this.clearKind === 'npc';
    if (clear < 14) {
      const floor = isNpc ? 2.4 : 0;
      want = Math.min(want, Math.max(floor, (clear - (isNpc ? 2.0 : 3.8)) * 1.3));
      if (clear < 7 && v.speed < (isNpc ? 3.2 : 1.4)) {
        this.honkCooldown -= dt;
        if (this.honkCooldown <= 0) {
          this.honkCooldown = rand(3, 6);
          this.game.audio.horn?.();
        }
      }
    }

    v.speed = damp(v.speed, want, 3.6, dt);
    if (v.speed < 0.06 && want < 0.06) v.speed = 0;
    v.position.x += Math.sin(v.yaw) * v.speed * dt;
    v.position.z += Math.cos(v.yaw) * v.speed * dt;
    v.group.position.set(v.position.x, 0, v.position.z);
    v.group.rotation.y = v.yaw;
    v.animateWheels(dt);
    v.engineNoise = clamp(v.speed / 9, 0, 1);

    if (v.speed < 0.4) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 6) this.spawn();
  }
}

export class Vehicle {
  constructor(game, opts) {
    this.game = game;
    this.type = opts.type ?? 'sedan';
    this.color = opts.color ?? '#7a4a35';
    this.group = buildCarModel(this.type, this.color, { police: !!opts.police });
    this.group.userData.vehicle = this;
    this.group.userData.dynamic = true;
    this.group.traverse((o) => { if (o.isMesh) o.userData.vehicle = this; });
    this.position = new THREE.Vector3(opts.x, 0, opts.z);
    this.yaw = opts.rotY ?? 0;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    this.speed = 0;
    this.steer = 0;
    this.health = 100;
    this.occupied = false;
    this.isTraffic = !!opts.traffic;
    this.wheelSpin = 0;
    this.horn = 0;
    this.wheels = this.group.wheels;
    this.trafficAI = null;
    this.engineNoise = 0;
    this.police = opts.police ?? false;
    this.lights = 0;
    this.honkTimer = 0;
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  get speedAbs() { return Math.abs(this.speed); }

  animateWheels(dt) {
    this.wheelSpin += this.speed * dt * 2.4;
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      w.rotation.x = this.wheelSpin;
      if (i < 2) w.rotation.y = this.steer * 0.5;
    }
  }

  updateDriven(dt, input, player) {
    const throttle = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const steerInput = (input.isDown('KeyA') ? 1 : 0) - (input.isDown('KeyD') ? 1 : 0);
    const handbrake = input.isDown('Space');

    const maxForward = 19;
    const maxReverse = 7.5;
    let accel = 0;
    if (throttle > 0) accel = this.speed < 0 ? 16 : 8.5;
    else if (throttle < 0) accel = this.speed > 0 ? -16 : -6.5;
    if (handbrake) accel += -Math.sign(this.speed) * 18;
    accel -= this.speed * 0.26;
    this.speed += accel * dt;
    this.speed = clamp(this.speed, -maxReverse, maxForward);
    if (Math.abs(this.speed) < 0.04 && throttle === 0) this.speed = 0;

    const steerTarget = steerInput * 0.55;
    this.steer = damp(this.steer, steerTarget, 6, dt);
    if (Math.abs(this.speed) > 0.2) {
      const grip = clamp(Math.abs(this.speed) / 6, 0, 1);
      this.yaw += (this.speed / 2.7) * Math.tan(this.steer) * dt * (0.55 + grip * 0.45);
    }

    let nx = this.position.x + Math.sin(this.yaw) * this.speed * dt;
    let nz = this.position.z + Math.cos(this.yaw) * this.speed * dt;

    // collide against world
    const radius = 1.55;
    const test = { x: nx, z: nz };
    const before = { x: test.x, z: test.z };
    this.hitWeak = [];
    this.resolveCarCollision(test, radius);
    if (this.hitWeak.length && Math.abs(this.speed) > 6) {
      for (const w of this.hitWeak) {
        this.game.destruction?.hit(w, Math.abs(this.speed) * 6, new THREE.Vector3(test.x, 0.7, test.z), this.forward.clone());
      }
    }
    if (Math.abs(test.x - before.x) > 0.001 || Math.abs(test.z - before.z) > 0.001) {
      if (Math.abs(this.speed) > 6) {
        this.game.audio.crash();
        this.game.effects.impact(new THREE.Vector3(test.x, 0.8, test.z), new THREE.Vector3(0, 1, 0));
        this.game.effects.addShake(Math.min(0.6, Math.abs(this.speed) / 30));
      }
      this.speed *= -0.18;
    }
    this.position.x = test.x;
    this.position.z = test.z;

    // world bounds
    const B = (this.game.world.bounds?.max ?? 150) - 3;
    this.position.x = clamp(this.position.x, -B, B);
    this.position.z = clamp(this.position.z, -B, B);

    // run over / push the player is handled by the caller while inside; push NPCs
    for (const npc of this.game.npcManager.npcs) {
      if (npc.isDead) continue;
      const dx = npc.position.x - this.position.x;
      const dz = npc.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.2 && Math.abs(this.speed) > 2.5) {
        const dir = new THREE.Vector3(dx, 0, dz).normalize();
        npc.takeDamage(Math.abs(this.speed) * 3.2, dir, false, player);
        npc.staggerVel.set(dir.x * 6, 0, dir.z * 6);
        this.speed *= 0.92;
        this.game.effects.bloodBurst(new THREE.Vector3(npc.position.x, 1.2, npc.position.z), dir, 6);
      } else if (d < 1.8) {
        ncPush(npc, this.position, 1.8);
      }
    }

    this.group.position.set(this.position.x, 0, this.position.z);
    this.group.rotation.y = this.yaw;
    this.animateWheels(dt);
    this.engineNoise = clamp(Math.abs(this.speed) / maxForward, 0, 1);
  }

  resolveCarCollision(test, radius) {
    for (const b of this.game.world.colliders) {
      if (b.disabled) continue;
      if (b.minY > 1.6 || b.maxY < 0.2) continue;
      if (b.shape === 'circle') {
        const dxc = test.x - b.x;
        const dzc = test.z - b.z;
        const dc = Math.hypot(dxc, dzc);
        const rr = radius + b.r;
        if (dc >= rr) continue;
        if (b.weak && this.hitWeak && !this.hitWeak.includes(b.weak)) this.hitWeak.push(b.weak);
        if (dc > 1e-4) {
          test.x = b.x + (dxc / dc) * rr;
          test.z = b.z + (dzc / dc) * rr;
        } else {
          test.x = b.x + rr;
        }
        continue;
      }
      const cx = clamp(test.x, b.minX, b.maxX);
      const cz = clamp(test.z, b.minZ, b.maxZ);
      const dx = test.x - cx;
      const dz = test.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > radius * radius) continue;
      if (b.weak && this.hitWeak && !this.hitWeak.includes(b.weak)) this.hitWeak.push(b.weak);
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        test.x = cx + (dx / d) * radius;
        test.z = cz + (dz / d) * radius;
      } else {
        test.x = b.minX - radius;
      }
    }
  }

  update(dt) {
    if (this.trafficAI) this.trafficAI.update(dt);
    this.updateLights(dt);
  }

  updateLights(dt) {
    const lb = this.group.userData.lightbar;
    if (!lb) return;
    this.lights += dt;
    const on = this.policeActive !== false;
    const phase = Math.sin(this.lights * 9);
    lb.redMat.emissiveIntensity = on && phase > 0 ? 2.6 : 0.25;
    lb.blueMat.emissiveIntensity = on && phase <= 0 ? 2.8 : 0.25;
  }
}

function ncPush(npc, carPos, dist) {
  const dx = npc.position.x - carPos.x;
  const dz = npc.position.z - carPos.z;
  const d = Math.hypot(dx, dz) || 1;
  npc.position.x = carPos.x + (dx / d) * dist;
  npc.position.z = carPos.z + (dz / d) * dist;
}

export class VehicleManager {
  constructor(game) {
    this.game = game;
    this.vehicles = [];
    this.traffic = [];
  }

  spawnAll() {
    for (const s of this.game.world.carSpawns) {
      const v = new Vehicle(this.game, s);
      this.vehicles.push(v);
      this.game.scene.add(v.group);
    }
    // поток машин по сетке улиц
    this.trafficCount = 14;
    for (let i = 0; i < this.trafficCount; i++) {
      const v = new Vehicle(this.game, {
        x: 0, z: 0, rotY: 0,
        type: pick(['sedan', 'sedan', 'pickup', 'van']),
        color: pick(['#5b6b70', '#8a7a4a', '#7d8570', '#42586b', '#7a4a35', '#9a8f7a', '#3f5348', '#8b3a2f']),
        traffic: true,
      });
      v.isTraffic = true;
      v.trafficAI = new TrafficAI(this.game, v);
      this.traffic.push(v);
      this.vehicles.push(v);
      this.game.scene.add(v.group);
    }
    return this.vehicles;
  }

  update(dt, player) {
    for (const v of this.vehicles) {
      if (v === player.vehicle) continue;
      if (v.policeAI) v.policeAI.update(dt);
      else if (v.trafficAI) v.trafficAI.update(dt);
    }
    // машина могла наехать на игрока
    for (const v of this.traffic) {
      if (player.vehicle === v || player.health <= 0) continue;
      const dx = player.position.x - v.position.x;
      const dz = player.position.z - v.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.9 && Math.abs(v.speed) > 3.2) {
        player.takeDamage(14 * Math.min(1, Math.abs(v.speed) / 8), v.position);
        player.knockback.set(dx / (d || 1), 0, dz / (d || 1)).multiplyScalar(5);
        this.game.effects.addShake(0.45);
        v.speed *= 0.5;
      }
    }
  }

  nearest(pos, maxDist = 3.6) {
    let best = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (v.isTraffic) continue;
      const d = Math.hypot(v.position.x - pos.x, v.position.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }
}
