/**
 * Headless smoke test: builds the whole world and simulates gameplay ticks
 * with a stubbed canvas/DOM so logic errors surface without a browser.
 * Run: node scripts/smoke.mjs
 */
import * as THREE from 'three';

const noop = () => {};
function makeCtx() {
  const grad = { addColorStop: noop };
  const base = {
    canvas: null, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', globalAlpha: 1,
    textAlign: '', textBaseline: '', shadowBlur: 0, shadowColor: '', lineCap: '', lineJoin: '',
    fillRect: noop, strokeRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
    fill: noop, arc: noop, closePath: noop, save: noop, restore: noop, translate: noop,
    rotate: noop, scale: noop, clearRect: noop, setLineDash: noop, fillText: noop,
    createRadialGradient: () => grad, createLinearGradient: () => grad,
    measureText: () => ({ width: 10 }), drawImage: noop, ellipse: noop, quadraticCurveTo: noop,
  };
  return new Proxy(base, {
    get(t, k) { return k in t ? t[k] : noop; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function fakeCanvas() {
  const ctx = makeCtx();
  const c = {
    width: 512, height: 512, style: {},
    getContext: () => ctx,
    addEventListener: noop, removeEventListener: noop,
    getBoundingClientRect: () => ({ width: 512, height: 512, left: 0, top: 0 }),
  };
  ctx.canvas = c;
  return c;
}

globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? fakeCanvas() : { style: {}, appendChild: noop, classList: { add: noop, remove: noop, toggle: noop } }),
  createElementNS: () => fakeCanvas(),
  getElementById: () => null,
  addEventListener: noop,
  removeEventListener: noop,
  pointerLockElement: null,
  body: { appendChild: noop },
};
globalThis.window = {
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  addEventListener: noop, removeEventListener: noop,
  requestAnimationFrame: (cb) => setTimeout(() => cb(0), 0),
  AudioContext: undefined,
};
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(0), 0);
globalThis.self = globalThis.window;

const { World } = await import('../src/world/world.js');
const { Player } = await import('../src/entities/player.js');
const { NPCManager } = await import('../src/entities/npc.js');
const { VehicleManager } = await import('../src/entities/vehicle.js');
const { Effects } = await import('../src/systems/effects.js');
const { Humanoid } = await import('../src/entities/character.js');

const scene = new THREE.Scene();
console.log('• building world…');
const t0 = Date.now();
const world = new World(scene);
console.log(`  world built in ${Date.now() - t0} ms`);
console.log(`  colliders: ${world.colliders.length}, shootables: ${world.shootables.length}, minimap: ${world.minimapBuildings.length}`);

const effects = new Effects(scene);
const audio = new Proxy({}, { get: () => noop });
const hud = new Proxy({}, { get: () => noop });
const game = {
  scene, world, effects, audio, hud,
  elapsed: 0,
  camera: new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 500),
  cameraCtrl: { yaw: 0, pitch: -0.1, first: true, forward: (v) => v.set(0, 0, 1) },
  getShotTargets: () => [],
  onGunshot: noop, onNpcKilled: noop, onNpcHurt: noop, onPlayerDeath: noop,
};
game.camera.position.set(5, 1.6, -33);

const player = new Player(game);
game.player = player;
const npcs = new NPCManager(game);
npcs.spawnAll();
game.npcManager = npcs;
const vehicles = new VehicleManager(game);
vehicles.spawnAll();
game.vehicleManager = vehicles;
game.getShotTargets = () => {
  const out = [...world.shootables];
  for (const n of npcs.npcs) out.push(n.group);
  for (const v of vehicles.vehicles) out.push(v.group);
  return out;
};
console.log(`  npcs: ${npcs.npcs.length}, vehicles: ${vehicles.vehicles.length}`);

// humanoid standalone check
const h = new Humanoid({ seed: 5, hat: 'cowboy' });
h.update(0.016, { speed: 3, aiming: true });
console.log(`  humanoid meshes: ${(() => { let c = 0; h.root.traverse((o) => { if (o.isMesh) c++; }); return c; })()}`);

const input = {
  down: new Set(),
  pressed: new Set(),
  isDown(code) { return this.down.has(code); },
  wasPressed(code) { return this.pressed.has(code); },
};

function tick(frames, dt = 1 / 60) {
  for (let i = 0; i < frames; i++) {
    game.elapsed += dt;
    player.update(dt, input, game.cameraCtrl);
    npcs.update(dt, player);
    vehicles.update(dt, player);
    effects.update(dt);
    input.pressed.clear();
  }
}

console.log('• simulating walk / run / jump / crouch…');
input.down.add('KeyW');
tick(240);
input.down.add('ShiftLeft');
tick(120);
input.down.add('Space');
tick(60);
input.down.clear();
input.down.add('KeyC');
tick(60);
input.down.clear();
tick(120);
console.log(`  player at ${player.position.x.toFixed(2)}, ${player.position.y.toFixed(2)}, ${player.position.z.toFixed(2)}, hp ${player.health}`);

console.log('• shooting revolver + shotgun…');
player.setWeapon(1);
for (let i = 0; i < 8; i++) {
  game.cameraCtrl.forward = (v) => v.set(0, 0, 1);
  player.tryFire(game.cameraCtrl);
  tick(30);
}
console.log(`  revolver ammo ${player.weapon.ammo}/${player.weapon.reserve}`);
player.reload();
tick(130);
console.log(`  after reload ${player.weapon.ammo}/${player.weapon.reserve}`);
player.setWeapon(2);
player.tryFire(game.cameraCtrl);
tick(80);

console.log('• melee…');
player.setWeapon(0);
player.tryFire(game.cameraCtrl);
tick(40);

console.log('• vehicle enter / drive / exit…');
const car = vehicles.vehicles[0];
player.enterVehicle(car);
input.down.add('KeyW');
input.down.add('KeyA');
tick(180);
input.down.clear();
console.log(`  car at ${car.position.x.toFixed(2)}, ${car.position.z.toFixed(2)}, speed ${car.speed.toFixed(2)}`);
player.exitVehicle();
tick(30);

console.log('• npc damage / kill / panic…');
const victim = npcs.npcs.find((n) => !n.isBandit);
victim.takeDamage(20, new THREE.Vector3(0, 0, 1), false, player);
victim.takeDamage(200, new THREE.Vector3(0, 0, 1), true, player);
tick(60);
const bandit = npcs.npcs.find((n) => n.isBandit);
bandit.takeDamage(300, new THREE.Vector3(0, 0, 1), false, player);
tick(90);
console.log(`  victim dead: ${victim.isDead}, bandit dead: ${bandit.isDead}`);

console.log('• stress 600 ticks…');
tick(600);
let meshes = 0;
scene.traverse((o) => { if (o.isMesh) meshes++; });
console.log(`  total meshes in scene: ${meshes}`);

console.log('✓ smoke test passed');
