import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MATS, softDotTexture, woodGrainTexture } from '../world/materials.js';
import { box, cyl, sphere, mesh, mat, clamp, damp } from '../core/utils.js';

export const WEAPON_DEFS = {
  fists: {
    id: 'fists', name: 'КУЛАКИ', slot: 0, melee: true,
    damage: 12, range: 1.7, cooldown: 0.45,
  },
  baton: {
    id: 'baton', name: 'БИТА', slot: 1, melee: true,
    damage: 38, range: 2.5, cooldown: 0.62, swing: 0.34,
  },
  revolver: {
    id: 'revolver', name: 'РЕВОЛЬВЕР', slot: 2, melee: false,
    damage: 42, headshot: 2.3, rate: 0.4, mag: 6, reload: 1.9,
    spread: 0.005, pellets: 1, kick: 1.0, range: 90,
  },
  shotgun: {
    id: 'shotgun', name: 'РУЖЬЁ', slot: 3, melee: false,
    damage: 15, headshot: 2.0, rate: 0.95, mag: 2, reload: 2.4,
    spread: 0.055, pellets: 9, kick: 1.9, range: 42,
  },
};

const GUNMETAL = new THREE.MeshStandardMaterial({ color: 0x2c3033, roughness: 0.34, metalness: 0.92 });
const DARKSTEEL = new THREE.MeshStandardMaterial({ color: 0x1c1f21, roughness: 0.42, metalness: 0.85 });
const BRASS = new THREE.MeshStandardMaterial({ color: 0xc09a52, roughness: 0.28, metalness: 0.95 });
const WALNUT = new THREE.MeshStandardMaterial({ map: woodGrainTexture('#5d3a22'), roughness: 0.52, color: 0xb08a63 });
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 });
const BATTON_STEEL = new THREE.MeshStandardMaterial({ color: 0x767c80, roughness: 0.28, metalness: 1 });
const RED_SHELL = new THREE.MeshStandardMaterial({ color: 0x9a3428, roughness: 0.6 });
const SHELL_BRASS = new THREE.MeshStandardMaterial({ color: 0xc9a151, roughness: 0.3, metalness: 0.9 });

function rb(w, h, d, r = 0.01) {
  return new RoundedBoxGeometry(w, h, d, 2, r);
}

function muzzleFlash(parent, z, scale = 0.37) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDotTexture(), color: 0xffcf7a, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  sprite.position.set(0, 0, z);
  sprite.scale.setScalar(scale);
  sprite.visible = false;
  sprite.raycast = () => {};
  parent.add(sprite);
  const core = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDotTexture(), color: 0xfff6de, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  core.position.set(0, 0, z - 0.02);
  core.scale.setScalar(scale * 0.55);
  core.visible = false;
  core.raycast = () => {};
  parent.add(core);
  return { sprite, core };
}

function buildBaton() {
  const g = new THREE.Group();
  const grip = cyl(0.025, 0.028, 0.15, RUBBER, 12, { pos: [0, 0, 0.02], rot: [Math.PI / 2, 0, 0] });
  g.add(grip);
  for (let i = 0; i < 5; i++) {
    g.add(cyl(0.0295, 0.0295, 0.012, DARKSTEEL, 12, { pos: [0, 0, 0.085 - i * 0.032], rot: [Math.PI / 2, 0, 0], cast: false }));
  }
  // steel shaft
  const shaft = cyl(0.023, 0.026, 0.4, BATTON_STEEL, 12, { pos: [0, 0, -0.22], rot: [Math.PI / 2, 0, 0] });
  g.add(shaft);
  g.add(cyl(0.031, 0.031, 0.03, DARKSTEEL, 12, { pos: [0, 0, -0.06], rot: [Math.PI / 2, 0, 0] }));
  g.add(sphere(0.028, BATTON_STEEL, 10, { pos: [0, 0, -0.43] }));
  g.add(cyl(0.029, 0.029, 0.02, DARKSTEEL, 12, { pos: [0, 0, 0.1], rot: [Math.PI / 2, 0, 0] }));
  // wrist strap
  const strap = mesh(new THREE.TorusGeometry(0.036, 0.007, 4, 10), new THREE.MeshStandardMaterial({ color: 0x3a332a, roughness: 0.9 }), {
    pos: [0, 0, 0.09], rot: [0, Math.PI / 2, 0], cast: false,
  });
  g.add(strap);
  return { group: g, muzzle: null };
}

function buildRevolver() {
  const g = new THREE.Group();
  // frame
  g.add(mesh(rb(0.052, 0.1, 0.15, 0.012), GUNMETAL, { pos: [0, 0.005, 0.025] }));
  // top strap
  g.add(box(0.044, 0.016, 0.16, GUNMETAL, { pos: [0, 0.058, -0.012] }));
  // barrel
  const barrel = cyl(0.016, 0.017, 0.22, GUNMETAL, 14, { pos: [0, 0.022, -0.17], rot: [Math.PI / 2, 0, 0] });
  g.add(barrel);
  // barrel rib
  g.add(box(0.026, 0.014, 0.22, DARKSTEEL, { pos: [0, 0.048, -0.17] }));
  // ejector rod housing
  g.add(cyl(0.011, 0.011, 0.17, DARKSTEEL, 10, { pos: [0, -0.005, -0.16], rot: [Math.PI / 2, 0, 0] }));
  // muzzle ring + front sight
  g.add(cyl(0.019, 0.019, 0.018, DARKSTEEL, 14, { pos: [0, 0.022, -0.278], rot: [Math.PI / 2, 0, 0] }));
  g.add(box(0.008, 0.022, 0.012, DARKSTEEL, { pos: [0, 0.062, -0.26] }));
  // rear sight
  g.add(box(0.036, 0.014, 0.012, DARKSTEEL, { pos: [0, 0.068, 0.03] }));

  // cylinder
  const cylGroup = new THREE.Group();
  cylGroup.position.set(0, 0.018, -0.055);
  const drum = cyl(0.036, 0.036, 0.08, GUNMETAL, 14, { pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0] });
  cylGroup.add(drum);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const chamber = cyl(0.008, 0.008, 0.086, DARKSTEEL, 7, {
      pos: [Math.cos(a) * 0.023, Math.sin(a) * 0.023, 0], rot: [Math.PI / 2, 0, 0], cast: false,
    });
    cylGroup.add(chamber);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    const flute = box(0.007, 0.03, 0.07, DARKSTEEL, {
      pos: [Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0], cast: false,
    });
    flute.rotation.z = a;
    cylGroup.add(flute);
  }
  g.add(cylGroup);
  // crane / axle
  g.add(cyl(0.008, 0.008, 0.12, BRASS, 8, { pos: [0, 0.018, -0.055], rot: [Math.PI / 2, 0, 0], cast: false }));

  // hammer
  const hammer = new THREE.Group();
  hammer.position.set(0, 0.045, 0.1);
  hammer.add(box(0.02, 0.055, 0.03, DARKSTEEL, { pos: [0, 0.01, 0] }));
  hammer.add(box(0.03, 0.014, 0.03, DARKSTEEL, { pos: [0, 0.04, -0.012] }));
  hammer.rotation.x = -0.25;
  g.add(hammer);

  // trigger guard
  const guard = mesh(new THREE.TorusGeometry(0.035, 0.007, 4, 12, Math.PI * 1.25), GUNMETAL, {
    pos: [0, -0.045, 0.02], rot: [0, Math.PI / 2, Math.PI * 0.15],
  });
  g.add(guard);
  const trigger = box(0.012, 0.04, 0.012, BRASS, { pos: [0, -0.035, 0.02], rot: [0.2, 0, 0], cast: false });
  g.add(trigger);

  // wooden grip
  const grip = new THREE.Group();
  grip.position.set(0, -0.045, 0.085);
  grip.rotation.x = -0.42;
  const gripBody = mesh(rb(0.048, 0.15, 0.062, 0.018), WALNUT, { pos: [0, -0.055, 0.005] });
  grip.add(gripBody);
  const gripCap = mesh(rb(0.05, 0.02, 0.064, 0.008), DARKSTEEL, { pos: [0, -0.132, 0.005] });
  grip.add(gripCap);
  grip.add(cyl(0.01, 0.01, 0.05, BRASS, 8, { pos: [0.0, -0.06, 0.04], rot: [0, 0, 0], cast: false }));
  g.add(grip);

  // cylinder release
  g.add(box(0.02, 0.012, 0.035, BRASS, { pos: [0.03, 0.03, 0.055], cast: false }));
  // lanyard ring
  const ring = mesh(new THREE.TorusGeometry(0.016, 0.004, 4, 10), BRASS, { pos: [0, -0.11, 0.19], cast: false });
  g.add(ring);

  const flash = muzzleFlash(g, -0.3);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.022, -0.3);
  g.add(muzzle);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, muzzle, flash, cylinder: cylGroup, hammer };
}

function buildShotgun() {
  const g = new THREE.Group();
  // barrels
  for (const sx of [-0.021, 0.021]) {
    g.add(cyl(0.019, 0.019, 0.66, DARKSTEEL, 14, { pos: [sx, 0.025, -0.38], rot: [Math.PI / 2, 0, 0] }));
    g.add(cyl(0.022, 0.022, 0.035, GUNMETAL, 14, { pos: [sx, 0.025, -0.71], rot: [Math.PI / 2, 0, 0] }));
  }
  // top rib + mid bead
  g.add(box(0.014, 0.01, 0.62, DARKSTEEL, { pos: [0, 0.048, -0.38] }));
  g.add(box(0.006, 0.012, 0.012, BRASS, { pos: [0, 0.058, -0.63] }));
  // receiver
  g.add(mesh(rb(0.082, 0.105, 0.21, 0.014), GUNMETAL, { pos: [0, 0.015, 0.0] }));
  g.add(box(0.086, 0.02, 0.17, DARKSTEEL, { pos: [0, 0.068, -0.005] }));
  // break-action hinge + release lever
  g.add(cyl(0.022, 0.022, 0.09, DARKSTEEL, 10, { pos: [0, 0.0, -0.11], rot: [0, 0, Math.PI / 2] }));
  g.add(box(0.02, 0.014, 0.06, BRASS, { pos: [0.035, 0.062, 0.03], cast: false }));
  // hammers / top lever
  g.add(box(0.028, 0.028, 0.05, DARKSTEEL, { pos: [0, 0.07, 0.06] }));

  // trigger guard
  const guard = mesh(new THREE.TorusGeometry(0.042, 0.008, 4, 12, Math.PI * 1.2), GUNMETAL, {
    pos: [0, -0.045, 0.02], rot: [0, Math.PI / 2, Math.PI * 0.1],
  });
  g.add(guard);
  g.add(box(0.014, 0.045, 0.012, BRASS, { pos: [0, -0.045, 0.025], rot: [0.25, 0, 0], cast: false }));

  // wooden stock
  const stock = new THREE.Group();
  stock.position.set(0, -0.015, 0.09);
  stock.rotation.x = -0.16;
  const comb = mesh(rb(0.058, 0.105, 0.3, 0.02), WALNUT, { pos: [0, -0.02, 0.15] });
  stock.add(comb);
  const wrist = mesh(rb(0.052, 0.08, 0.12, 0.02), WALNUT, { pos: [0, 0.0, 0.01] });
  wrist.rotation.x = 0.4;
  stock.add(wrist);
  const butt = mesh(rb(0.062, 0.155, 0.04, 0.014), WALNUT, { pos: [0, -0.04, 0.31] });
  butt.rotation.x = 0.16;
  stock.add(butt);
  stock.add(mesh(rb(0.064, 0.16, 0.016, 0.006), RUBBER, { pos: [0, -0.045, 0.332], cast: false }));
  g.add(stock);

  // forend
  const forend = new THREE.Group();
  forend.position.set(0, 0.0, -0.25);
  const foreBody = mesh(rb(0.072, 0.065, 0.24, 0.022), WALNUT, { pos: [0, 0, 0] });
  forend.add(foreBody);
  for (let i = 0; i < 6; i++) {
    forend.add(box(0.074, 0.006, 0.006, DARKSTEEL, { pos: [0, 0.035, -0.09 + i * 0.032], cast: false }));
  }
  g.add(forend);

  // side saddle shells
  for (let i = 0; i < 3; i++) {
    g.add(cyl(0.011, 0.011, 0.055, RED_SHELL, 8, {
      pos: [0.048, 0.02, 0.02 + i * 0.03], rot: [0, 0, Math.PI / 2.3], cast: false,
    }));
    g.add(cyl(0.012, 0.012, 0.014, SHELL_BRASS, 8, {
      pos: [0.06, -0.002, 0.02 + i * 0.03], rot: [0, 0, Math.PI / 2.3], cast: false,
    }));
  }

  const flash = muzzleFlash(g, -0.73, 0.55);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.025, -0.73);
  g.add(muzzle);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, muzzle, flash, forend };
}

export class Weapon {
  constructor(id) {
    this.id = id;
    this.def = WEAPON_DEFS[id];
    this.ammo = this.def.mag ?? 0;
    this.reserve = id === 'revolver' ? 18 : id === 'shotgun' ? 6 : 0;
    this.cooldown = 0;
    this.reloading = 0;
    this.flashTime = 0;
    this.cylSpin = 0;
    this.pumpT = 0;

    let built;
    if (id === 'baton') built = buildBaton();
    else if (id === 'revolver') built = buildRevolver();
    else if (id === 'shotgun') built = buildShotgun();
    else built = { group: new THREE.Group(), muzzle: null };

    this.group = built.group;
    this.muzzleObj = built.muzzle;
    this.flash = built.flash;
    this.refs = built;
    this.group.visible = false;
  }

  get isMelee() { return !!this.def.melee; }
  get magSize() { return this.def.mag ?? 0; }

  reload() {
    if (this.isMelee) return false;
    if (this.reloading > 0) return false;
    if (this.ammo >= this.magSize) return false;
    if (this.reserve <= 0) return false;
    this.reloading = this.def.reload;
    return true;
  }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.reloading = 0;
        const need = this.magSize - this.ammo;
        const take = Math.min(need, this.reserve);
        this.ammo += take;
        this.reserve -= take;
      }
    }
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      const on = this.flashTime > 0;
      if (this.flash) {
        this.flash.sprite.visible = on;
        this.flash.core.visible = on;
        if (on) {
          const k = 0.75 + Math.random() * 0.6;
          this.flash.sprite.scale.setScalar(0.37 * k);
          this.flash.core.scale.setScalar(0.2 * k);
        }
      }
    }
    if (this.refs.cylinder) {
      this.cylSpin = damp(this.cylSpin, 0, 8, dt);
      this.refs.cylinder.rotation.z = this.cylSpin;
    }
    if (this.refs.forend) {
      this.pumpT = Math.max(0, this.pumpT - dt * 3.4);
      const pump = Math.sin(clamp(this.pumpT, 0, 1) * Math.PI) * 0.06;
      this.refs.forend.position.z = -0.25 + pump;
    }
    // reload pose
    if (this.reloading > 0 && this.id === 'revolver') {
      this.refs.cylinder.rotation.y = Math.sin(performance.now() * 0.02) * 0.5 + 0.6;
    } else if (this.refs.cylinder) {
      this.refs.cylinder.rotation.y = damp(this.refs.cylinder.rotation.y, 0, 10, dt);
    }
  }

  fire() {
    if (this.cooldown > 0 || this.reloading > 0) return false;
    if (!this.isMelee) {
      if (this.ammo <= 0) return false;
      this.ammo--;
      this.flashTime = 0.06;
      if (this.refs.cylinder) this.cylSpin = 1.05;
      if (this.refs.forend) this.pumpT = 1;
    }
    this.cooldown = this.isMelee ? this.def.swing ?? this.def.cooldown : this.def.rate;
    return true;
  }

  worldMuzzle(out = new THREE.Vector3()) {
    if (this.muzzleObj) {
      this.muzzleObj.getWorldPosition(out);
    } else {
      this.group.getWorldPosition(out);
    }
    return out;
  }
}
