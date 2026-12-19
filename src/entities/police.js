import * as THREE from 'three';
import { NPC } from './npc.js';
import { Vehicle } from './vehicle.js';
import { clamp, damp, rand } from '../core/utils.js';

/**
 * Погоня по уровню розыска.
 * 1–2 звезды — патрульная машина и двое полицейских,
 * 3 — подкрепление и пешие патрули,
 * 4 — конная полиция,
 * 5 — шерифы с ружьями.
 */
class PoliceCarAI {
  constructor(game, car) {
    this.game = game;
    this.car = car;
    this.deployed = false;
    this.deployTimer = 0;
    this.stuck = 0;
    this.siren = 0;
  }

  update(dt) {
    const game = this.game;
    const car = this.car;
    const player = game.player;
    const target = player.vehicle ? player.vehicle.position : player.position;
    const dx = target.x - car.position.x;
    const dz = target.z - car.position.z;
    const d = Math.hypot(dx, dz) || 1;
    car.policeActive = true;
    car.updateLights(dt);

    if (d < 30) {
      car.speed = damp(car.speed, 0, 3.4, dt);
      this.deployTimer += dt;
      if (!this.deployed && this.deployTimer > 0.9) this.deploy();
    } else {
      this.deployTimer = 0;
      const desiredYaw = Math.atan2(dx, dz);
      let dy = ((desiredYaw - car.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      car.yaw += clamp(dy, -1.9 * dt, 1.9 * dt);
      let want = d > 60 ? 15 : 11;
      if (Math.abs(dy) > 0.6) want = 5;
      car.speed = damp(car.speed, want, 2.4, dt);
    }

    const nx = car.position.x + Math.sin(car.yaw) * car.speed * dt;
    const nz = car.position.z + Math.cos(car.yaw) * car.speed * dt;
    const test = { x: nx, z: nz };
    const before = { x: nx, z: nz };
    car.resolveCarCollision(test, 1.7);
    if (Math.abs(test.x - before.x) > 0.001 || Math.abs(test.z - before.z) > 0.001) {
      if (car.speed > 6) {
        game.audio.crash?.();
        game.effects.addShake(Math.min(0.4, car.speed / 40));
      }
      car.speed *= -0.1;
    }
    car.position.x = test.x;
    car.position.z = test.z;
    const B = (game.world.bounds?.max ?? 150) - 4;
    car.position.x = clamp(car.position.x, -B, B);
    car.position.z = clamp(car.position.z, -B, B);
    car.group.position.set(car.position.x, 0, car.position.z);
    car.group.rotation.y = car.yaw;
    car.animateWheels(dt);
    car.engineNoise = clamp(car.speed / 15, 0, 1);

    if (car.speed > 2 && Math.random() < dt * 3) {
      game.effects.dustBurst?.(new THREE.Vector3(car.position.x, 0.2, car.position.z), 2);
    }
    if (car.speed < 0.3 && d > 34) {
      this.stuck += dt;
      if (this.stuck > 6) {
        // выбираемся: разворачиваемся и пробуем снова
        car.yaw += Math.PI * 0.5;
        car.speed = 4;
        this.stuck = 0;
      }
    } else this.stuck = 0;
  }

  deploy() {
    this.deployed = true;
    const game = this.game;
    const car = this.car;
    const active = game.npcManager.npcs.filter((n) => n.isCop && !n.isDead).length;
    if (active >= 12) return;
    for (const side of [-1, 1]) {
      const sx = car.position.x + Math.cos(car.yaw) * side * 1.7;
      const sz = car.position.z - Math.sin(car.yaw) * side * 1.7;
      const cop = game.npcManager.spawnCop({
        x: sx, z: sz,
        rank: this.rank ?? 'cop',
        mounted: false,
        seed: Math.floor(Math.random() * 1e6),
      });
      cop.lastSeen = new THREE.Vector3(game.player.position.x, 0, game.player.position.z);
      cop.searchTimer = 12;
      cop.state = 'hunt';
    }
    game.hud?.toast('Полиция на месте — разбегайтесь или стреляйте', 'bad');
  }
}

export class PoliceManager {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.cops = [];
    this.horses = [];
    this.spawnTimer = 3;
    this.calmTimer = 0;
    this.blocked = false;
    this.waveCooldown = 0;
    this.blocked = false;
  }

  get level() {
    return Math.min(5, Math.floor(this.game.player.wanted + 0.0001));
  }

  targets(level) {
    return {
      cars: level <= 0 ? 0 : level >= 3 ? 2 : 1,
      foot: level <= 0 ? 0 : level >= 5 ? 5 : level >= 3 ? 3 : 2,
      mounted: level >= 4 ? (level >= 5 ? 3 : 2) : 0,
      sheriffs: level >= 5 ? 2 : 0,
    };
  }

  allCops() {
    return this.game.npcManager.npcs.filter((n) => n.isCop && !n.isDead);
  }

  /** Точка на дороге + ориентация полосы. */
  roadSpotInfo(minDist = 45, maxDist = 90) {
    const grid = this.game.world.roadGrid;
    const p = this.game.player.position;
    const cands = [];
    for (const x of grid.verticals) {
      for (let z = grid.zMin + 10; z <= grid.zMax - 10; z += 20) cands.push({ x: x - 2, z, dir: 'v' });
    }
    for (const z of grid.horizontals) {
      for (let x = grid.xMin + 10; x <= grid.xMax - 10; x += 20) cands.push({ x, z: z - 2, dir: 'h' });
    }
    const good = cands.filter((c) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      return d > minDist && d < maxDist;
    });
    const pool = good.length ? good : cands;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** Перекрытие дороги: машина поперёк полосы и двое за ней. */
  spawnRoadblock() {
    const game = this.game;
    const spot = this.roadSpotInfo(45, 85);
    if (!spot) return;
    const playerYaw = Math.atan2(
      game.player.position.x - spot.x,
      game.player.position.z - spot.z,
    );
    const roadYaw = spot.dir === 'v' ? playerYaw + (Math.random() > 0.5 ? 0 : Math.PI) : playerYaw + Math.PI * 0.5;
    const car = new Vehicle(game, {
      x: spot.x, z: spot.z, rotY: roadYaw, type: 'sedan', color: '#e8e6e0', police: true,
    });
    car.isPolice = true;
    car.policeAI = {
      update: (dt) => { car.updateLights(dt); },
      deployed: true,
      rank: 'cop',
      roadblock: true,
    };
    car.lights = true;
    game.scene.add(car.group);
    game.vehicleManager.vehicles.push(car);
    this.cars.push(car);
    for (const side of [-1, 1]) {
      const ox = Math.cos(roadYaw) * side * 2.3;
      const oz = -Math.sin(roadYaw) * side * 2.3;
      const cop = game.npcManager.spawnCop({
        x: spot.x + ox, z: spot.z + oz, rank: 'cop', seed: Math.floor(Math.random() * 1e6),
      });
      cop.yaw = Math.atan2(game.player.position.x - cop.position.x, game.player.position.z - cop.position.z);
      cop.targetYaw = cop.yaw;
      cop.group.rotation.y = cop.yaw;
      cop.state = 'patrol';
      cop.roadblock = true;
      cop.lastSeen = new THREE.Vector3(game.player.position.x, 0, game.player.position.z);
      cop.searchTimer = 20;
    }
    game.hud?.toast('Перекрытие! Полиция перекрыла дорогу', 'bad');
  }

  /** Точка на ближайшей дороге на расстоянии от игрока. */
  roadSpot(minDist = 45, maxDist = 90) {
    const grid = this.game.world.roadGrid;
    const p = this.game.player.position;
    const cands = [];
    for (const x of grid.verticals) {
      for (let z = grid.zMin + 10; z <= grid.zMax - 10; z += 20) cands.push({ x: x - 2, z });
    }
    for (const z of grid.horizontals) {
      for (let x = grid.xMin + 10; x <= grid.xMax - 10; x += 20) cands.push({ x, z: z - 2 });
    }
    const good = cands.filter((c) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      return d > minDist && d < maxDist;
    });
    const pool = good.length ? good : cands;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  spawnCar(rank) {
    const spot = this.roadSpot(55, 105);
    if (!spot) return null;
    const car = new Vehicle(this.game, {
      x: spot.x, z: spot.z,
      rotY: Math.atan2(this.game.player.position.x - spot.x, this.game.player.position.z - spot.z),
      type: 'sedan',
      color: '#e8e6e0',
      police: true,
    });
    car.isPolice = true;
    car.policeAI = new PoliceCarAI(this.game, car);
    car.policeAI.rank = rank;
    this.game.scene.add(car.group);
    this.game.vehicleManager.vehicles.push(car);
    this.cars.push(car);
    return car;
  }

  spawnFoot(rank) {
    const spot = this.roadSpot(40, 85);
    if (!spot) return null;
    const cop = this.game.npcManager.spawnCop({
      x: spot.x, z: spot.z, rank, seed: Math.floor(Math.random() * 1e6),
    });
    if (cop) {
      cop.lastSeen = new THREE.Vector3(this.game.player.position.x, 0, this.game.player.position.z);
      cop.searchTimer = 12;
      this.cops.push(cop);
    }
    return cop;
  }

  spawnMounted(rank = 'cop') {
    const spot = this.roadSpot(50, 95);
    if (!spot) return null;
    const cop = this.game.npcManager.spawnCop({
      x: spot.x, z: spot.z, rank, mounted: true, seed: Math.floor(Math.random() * 1e6),
    });
    if (cop) {
      cop.lastSeen = new THREE.Vector3(this.game.player.position.x, 0, this.game.player.position.z);
      cop.searchTimer = 14;
      this.horses.push(cop);
    }
    return cop;
  }

  alive(list) {
    return list.filter((e) => (e.isDead !== undefined ? !e.isDead : true));
  }

  update(dt) {
    const game = this.game;
    const player = game.player;
    const level = this.level;

    // чистим мёртвых/уничтоженных
    this.cars = this.cars.filter((c) => {
      if (c.health > 0 && Math.abs(c.position.x) < 200) return true;
      game.scene.remove(c.group);
      const idx = game.vehicleManager.vehicles.indexOf(c);
      if (idx >= 0) game.vehicleManager.vehicles.splice(idx, 1);
      return false;
    });
    this.cops = this.cops.filter((c) => !c.isDead);
    this.horses = this.horses.filter((c) => !c.isDead);

    for (const c of this.allCops()) c.leaving = level <= 0;

    if (level <= 0) {
      this.calmTimer += dt;
      if (this.calmTimer > 12) this.dismiss(dt);
      else this.leavingCars(dt);
      return;
    }
    this.calmTimer = 0;

    const want = this.targets(level);
    const cops = this.allCops();
    const foot = cops.filter((c) => !c.mounted);
    const mounted = cops.filter((c) => c.mounted);
    const sheriffs = cops.filter((c) => c.rank === 'sheriff');

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = Math.max(2.2, 5.5 - level * 0.6);

    if (cops.length >= 12) return;

    if (level >= 3 && !this.blocked) {
      this.blocked = true;
      this.spawnRoadblock();
      return;
    }
    if (level < 3) this.blocked = false;

    if (this.cars.length < want.cars) {
      this.spawnCar(level >= 5 ? 'sheriff' : 'cop');
    } else if (sheriffs.length < want.sheriffs) {
      this.spawnFoot('sheriff');
    } else if (mounted.length < want.mounted) {
      this.spawnMounted('cop');
    } else if (foot.length < want.foot) {
      this.spawnFoot('cop');
    }
  }

  /** Машины уезжают сразу, как только розыск снят. */
  leavingCars(dt) {
    const game = this.game;
    const p = game.player.position;
    for (const car of this.cars) {
      car.policeAI.leaving = true;
      car.policeAI.deployed = true;
      const dx = car.position.x - p.x;
      const dz = car.position.z - p.z;
      const desiredYaw = Math.atan2(dx, dz);
      let dy = ((desiredYaw - car.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      car.yaw += clamp(dy, -1.6 * dt, 1.6 * dt);
      car.speed = damp(car.speed, 13, 2.2, dt);
      car.position.x += Math.sin(car.yaw) * car.speed * dt;
      car.position.z += Math.cos(car.yaw) * car.speed * dt;
      car.group.position.set(car.position.x, 0, car.position.z);
      car.group.rotation.y = car.yaw;
      car.animateWheels(dt);
    }
    this.cars = this.cars.filter((car) => {
      if (Math.hypot(car.position.x - p.x, car.position.z - p.z) < 95) return true;
      game.scene.remove(car.group);
      const idx = game.vehicleManager.vehicles.indexOf(car);
      if (idx >= 0) game.vehicleManager.vehicles.splice(idx, 1);
      return false;
    });
  }

  /** Игрок оторвался — полиция уезжает. */
  dismiss(dt) {
    const game = this.game;
    let removed = 0;
    for (const car of this.cars) {
      const d = Math.hypot(car.position.x - game.player.position.x, car.position.z - game.player.position.z);
      if (d > 60) {
        game.scene.remove(car.group);
        const idx = game.vehicleManager.vehicles.indexOf(car);
        if (idx >= 0) game.vehicleManager.vehicles.splice(idx, 1);
        removed++;
      }
    }
    this.cars = this.cars.filter((c) => Math.abs(c.position.x) < 200 && !c.policeAI.removed);
    this.leavingCars(dt);
    for (const cop of this.allCops()) {
      cop.leaving = true;
      const d = Math.hypot(cop.position.x - game.player.position.x, cop.position.z - game.player.position.z);
      if (d > 78) this.removeCop(cop);
    }
    this.cops = this.cops.filter((c) => !c.isDead && game.npcManager.npcs.includes(c));
    this.horses = this.horses.filter((c) => !c.isDead && game.npcManager.npcs.includes(c));
    if (removed && this.cars.length === 0) game.hud?.toast('Полиция потеряла след');
  }

  removeCop(cop) {
    const game = this.game;
    game.scene.remove(cop.group);
    if (cop.horse) game.scene.remove(cop.horse.group);
    const idx = game.npcManager.npcs.indexOf(cop);
    if (idx >= 0) game.npcManager.npcs.splice(idx, 1);
  }

  clearAll() {
    const game = this.game;
    for (const car of this.cars) {
      game.scene.remove(car.group);
      const idx = game.vehicleManager.vehicles.indexOf(car);
      if (idx >= 0) game.vehicleManager.vehicles.splice(idx, 1);
    }
    for (const cop of this.allCops()) this.removeCop(cop);
    this.cars = [];
    this.cops = [];
    this.horses = [];
    this.spawnTimer = 3;
    this.calmTimer = 0;
    this.blocked = false;
  }
}
