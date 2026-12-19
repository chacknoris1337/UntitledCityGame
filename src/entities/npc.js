import * as THREE from 'three';
import { Humanoid } from './character.js';
import { Weapon } from '../weapons/weapons.js';
import { clamp, damp, dampAngle, rand, randInt, pick, resolveCircle, lerp } from '../core/utils.js';

export class NPC {
  constructor(game, opts = {}) {
    this.game = game;
    this.world = game.world;
    const seed = opts.seed ?? Math.floor(Math.random() * 1e6);
    this.rig = new Humanoid({
      seed,
      bandit: opts.bandit,
      shirt: opts.bandit ? pick(['#6b4a35', '#4a3a2a', '#5a4a3a']) : undefined,
      pants: opts.bandit ? '#3a3428' : undefined,
    });
    this.group = this.rig.root;
    this.group.userData.npc = this;
    this.group.userData.dynamic = true;
    this.rig.head.traverse((o) => { if (o.isMesh) o.userData.part = 'head'; });
    this.group.traverse((o) => { if (o.isMesh) o.userData.npc = this; });

    this.position = new THREE.Vector3(opts.x ?? 0, 0, opts.z ?? 0);
    this.group.position.copy(this.position);
    this.yaw = opts.rotY ?? rand(0, Math.PI * 2);
    this.targetYaw = this.yaw;
    this.group.rotation.y = this.yaw;

    this.isBandit = !!opts.bandit;
    this.health = this.isBandit ? 85 : 100;
    this.maxHealth = this.health;
    this.state = this.isBandit ? 'guard' : 'walk';
    this.deadT = 0;
    this.fallSide = Math.random() > 0.5 ? 1 : -1;
    this.speed = 0;
    this.walkSpeed = rand(1.05, 1.6);
    this.baseSpeed = this.walkSpeed;
    this.idleTimer = 0;
    this.idleLook = 0;
    this.headYaw = 0;
    this.headYawTarget = 0;
    this.headTimer = rand(1, 4);
    this.fleeTimer = 0;
    this.threat = new THREE.Vector3();
    this.hurtT = 0;
    this.aiming = false;
    this.shootTimer = rand(0.8, 2.2);
    this.staggerVel = new THREE.Vector3();
    this.radius = 0.36;
    this.panicCooldown = 0;
    this.route = null;
    this.routeIndex = 0;
    this.routeDir = 1;

    if (this.isBandit) {
      this.weapon = new Weapon('revolver');
      this.rig.attachWeapon(this.weapon);
      this.weapon.group.visible = true;
    }

    if (opts.route) {
      this.route = opts.route;
      this.routeIndex = opts.routeIndex ?? 0;
      this.routeDir = opts.routeDir ?? 1;
      const p = this.route.points[this.routeIndex];
      this.position.set(p[0], 0, p[1]);
      this.group.position.copy(this.position);
      const np = this.route.points[(this.routeIndex + this.routeDir + this.route.points.length) % this.route.points.length];
      this.yaw = Math.atan2(np[0] - p[0], np[1] - p[1]);
      this.targetYaw = this.yaw;
      this.group.rotation.y = this.yaw;
    }
    if (opts.idle || this.isBandit) {
      this.state = this.isBandit ? 'guard' : 'idle';
      this.idleTimer = rand(2, 7);
      this.walkSpeed = rand(1.0, 1.5);
    }
    this.rng = () => Math.random();
  }

  get alive() { return this.state !== 'dead' && this.health > 0; }
  get isDead() { return this.state === 'dead'; }

  setRoute(route, index = 0, dir = 1) {
    this.route = route;
    this.routeIndex = index;
    this.routeDir = dir;
  }

  lookAtPoint(x, z) {
    this.targetYaw = Math.atan2(x - this.position.x, z - this.position.z);
  }

  advanceRoute() {
    if (!this.route) return;
    const n = this.route.points.length;
    if (this.route.loop) {
      this.routeIndex = (this.routeIndex + this.routeDir + n) % n;
    } else {
      let next = this.routeIndex + this.routeDir;
      if (next >= n || next < 0) {
        this.routeDir *= -1;
        next = this.routeIndex + this.routeDir;
      }
      this.routeIndex = clamp(next, 0, n - 1);
    }
    if (Math.random() < 0.14) {
      this.state = 'idle';
      this.idleTimer = rand(1.5, 4.5);
      this.idleLook = rand(-1, 1);
    }
  }

  fleeFrom(x, z, duration = 7) {
    if (!this.alive) return;
    if (this.isBandit) return;
    this.state = 'flee';
    this.fleeTimer = duration;
    this.threat.set(x, 0, z);
    this.idleTimer = 0;
    if (this.panicCooldown <= 0) {
      this.panicCooldown = 2.2;
    }
  }

  takeDamage(amount, dir = null, headshot = false, source = null) {
    if (!this.alive) return false;
    this.health -= amount * (headshot ? 1.6 : 1);
    this.hurtT = 0.25;
    if (dir) {
      this.staggerVel.set(dir.x, 0, dir.z).normalize().multiplyScalar(headshot ? 4.2 : 2.6);
    }
    const game = this.game;
    if (headshot) game.effects.addShake(0.25);
    game.audio.fleshHit();
    if (this.health <= 0) {
      this.die(dir, source);
      return true;
    }
    if (this.isBandit) {
      this.state = 'hostile';
      this.aiming = true;
    } else if (Math.random() < 0.75) {
      this.fleeFrom(source?.position?.x ?? this.position.x, source?.position?.z ?? this.position.z, 9);
    }
    if (game.onNpcHurt) game.onNpcHurt(this);
    return false;
  }

  die(dir, source) {
    this.state = 'dead';
    this.health = 0;
    this.deadT = 0;
    this.aiming = false;
    this.fallSide = dir ? Math.sign(dir.x * Math.cos(this.yaw) + dir.z * Math.sin(this.yaw)) || 1 : (Math.random() > 0.5 ? 1 : -1);
    if (this.weapon) this.weapon.group.visible = true;
    const game = this.game;
    if (game.onNpcKilled) game.onNpcKilled(this, source);
    // panic everyone nearby
    game.npcManager?.alert(this.position.x, this.position.z, 26, this);
  }

  update(dt, player) {
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.panicCooldown = Math.max(0, this.panicCooldown - dt);

    if (this.state === 'dead') {
      this.deadT += dt;
      this.speed = damp(this.speed, 0, 6, dt);
      this.rig.update(dt, { speed: 0, dead: true, fallSide: this.fallSide });
      // settle: the body tips over and stays
      return;
    }

    const toPlayerX = player.position.x - this.position.x;
    const toPlayerZ = player.position.z - this.position.z;
    const distPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const playerAlive = player.health > 0 && !player.vehicle;

    if (this.isBandit) {
      this.updateBandit(dt, player, distPlayer, playerAlive);
    } else {
      this.updateCivilian(dt, player, distPlayer);
    }

    // stagger impulse
    if (this.staggerVel.lengthSq() > 0.01) {
      this.position.x += this.staggerVel.x * dt;
      this.position.z += this.staggerVel.z * dt;
      this.staggerVel.multiplyScalar(Math.exp(-8 * dt));
    }

    // world collisions
    resolveCircle(this.position, this.radius, this.world.colliders, 0.05, 1.7);

    // player soft collision
    if (distPlayer < 0.62 && distPlayer > 0.001 && playerAlive) {
      const push = (0.62 - distPlayer);
      this.position.x -= (toPlayerX / distPlayer) * push * 0.6;
      this.position.z -= (toPlayerZ / distPlayer) * push * 0.6;
    }

    this.group.position.set(this.position.x, 0, this.position.z);
    this.targetYaw = this.targetYaw + (this.headYaw * 0);
    this.yaw = dampAngle(this.yaw, this.targetYaw, this.state === 'flee' ? 10 : 6, dt);
    this.group.rotation.y = this.yaw;

    // head look-at behaviour
    this.headTimer -= dt;
    if (this.headTimer <= 0) {
      this.headTimer = rand(1.4, 4.2);
      this.headYawTarget = rand(-0.55, 0.55);
    }
    this.headYaw = damp(this.headYaw, this.headYawTarget, 3, dt);

    const moving = this.speed > 0.2;
    this.rig.update(dt, {
      speed: this.speed,
      aiming: this.aiming,
      dead: false,
      headYaw: this.headYaw,
      recoil: 0,
      fallSide: this.fallSide,
    });

    if (this.weapon) this.weapon.update(dt);
  }

  updateCivilian(dt, player, distPlayer) {
    if (this.state === 'flee') {
      this.fleeTimer -= dt;
      const dx = this.position.x - this.threat.x;
      const dz = this.position.z - this.threat.z;
      const d = Math.hypot(dx, dz) || 1;
      const targetX = this.position.x + (dx / d) * 6;
      const targetZ = this.position.z + (dz / d) * 6;
      this.targetYaw = Math.atan2(targetX - this.position.x, targetZ - this.position.z);
      this.speed = damp(this.speed, 4.6, 6, dt);
      this.position.x += Math.sin(this.targetYaw) * this.speed * dt;
      this.position.z += Math.cos(this.targetYaw) * this.speed * dt;
      if (this.fleeTimer <= 0) {
        this.state = this.route ? 'walk' : 'idle';
        this.speed = 0;
      }
      this.headYawTarget = rand(-0.6, 0.6);
      return;
    }

    if (this.state === 'idle') {
      this.speed = damp(this.speed, 0, 8, dt);
      this.idleTimer -= dt;
      if (this.idleTimer <= 0) {
        if (this.route) {
          this.state = 'walk';
          this.routeIndex = (this.routeIndex + this.routeDir + this.route.points.length) % this.route.points.length;
        } else {
          this.idleTimer = rand(3, 7);
          this.headYawTarget = rand(-0.8, 0.8);
        }
      }
      return;
    }

    // walking the route
    if (!this.route) {
      this.speed = damp(this.speed, 0, 6, dt);
      return;
    }
    const pts = this.route.points;
    const target = pts[this.routeIndex];
    const dx = target[0] - this.position.x;
    const dz = target[1] - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.7) {
      this.advanceRoute();
      return;
    }
    this.targetYaw = Math.atan2(dx, dz);
    this.speed = damp(this.speed, this.walkSpeed, 4, dt);
    this.position.x += (dx / dist) * this.speed * dt;
    this.position.z += (dz / dist) * this.speed * dt;
  }

  canSee(player) {
    if (!this.world?.segmentBlocked) return true;
    const eye = this.position.clone();
    eye.y = 1.55;
    const chest = player.position.clone();
    chest.y = player.crouching ? 1.0 : 1.3;
    return !this.world.segmentBlocked(eye, chest, 0.05);
  }

  updateBandit(dt, player, distPlayer, playerAlive) {
    const aggro = distPlayer < 30 && playerAlive && this.canSee(player);
    if (aggro) {
      this.state = 'hostile';
      this.aiming = true;
      const dx = player.position.x - this.position.x;
      const dz = player.position.z - this.position.z;
      const d = Math.hypot(dx, dz) || 1;
      this.targetYaw = Math.atan2(dx, dz);
      this.headYawTarget = 0;
      // keep some distance
      const desired = 8.5;
      const want = clamp((d - desired) / 6, -1, 1);
      this.speed = damp(this.speed, Math.abs(want) * 1.9, 5, dt);
      this.position.x += (dx / d) * want * 1.9 * dt;
      this.position.z += (dz / d) * want * 1.9 * dt;
      // strafe slowly
      this.position.x += (-dz / d) * Math.sin(this.game.elapsed * 0.8 + this.yaw) * 0.55 * dt;
      this.position.z += (dx / d) * Math.sin(this.game.elapsed * 0.8 + this.yaw) * 0.55 * dt;

      this.shootTimer -= dt;
      if (this.shootTimer <= 0 && this.weapon) {
        this.shootTimer = rand(1.3, 2.4);
        this.shootAt(player);
      }
    } else {
      this.state = 'guard';
      this.aiming = false;
      this.speed = damp(this.speed, 0, 6, dt);
      this.headTimer -= dt;
      if (this.headTimer <= 0) {
        this.headTimer = rand(2, 5);
        this.headYawTarget = rand(-0.9, 0.9);
      }
    }
  }

  shootAt(player) {
    const game = this.game;
    if (!this.canSee(player)) {
      this.shootTimer = rand(0.4, 0.9);
      return;
    }
    if (this.weapon.ammo <= 0) {
      this.weapon.ammo = this.weapon.magSize;
    }
    this.weapon.ammo--;
    this.weapon.flashTime = 0.05;
    this.weapon.cooldown = this.weapon.def.rate;
    this.rig.setRecoil?.(1);
    const from = new THREE.Vector3();
    this.weapon.worldMuzzle(from);
    const target = player.position.clone();
    target.y = player.crouching ? 1.0 : 1.35;
    target.x += rand(-0.35, 0.35);
    target.y += rand(-0.25, 0.25);
    target.z += rand(-0.35, 0.35);
    const dir = target.clone().sub(from).normalize();
    const ray = new THREE.Raycaster(from, dir, 0.2, 70);
    ray.camera = game.camera;
    const hits = ray.intersectObjects([...game.world.shootables, player.rig.root], true);
    let end = from.clone().addScaledVector(dir, 60);
    if (hits.length) {
      const h = hits[0];
      end = h.point.clone();
      if (this.isPlayerHit(h.object, player)) {
        player.takeDamage(rand(6, 11), this.position);
        game.effects.bloodBurst(h.point, dir, 5);
      } else {
        game.effects.impact(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0));
      }
    }
    game.effects.tracer(from, end, 0xffb060);
    game.audio.gunshot('revolver');
    game.effects.addShake(0.08);
  }

  isPlayerHit(obj, player) {
    let o = obj;
    while (o) {
      if (o === player.rig.root) return true;
      o = o.parent;
    }
    return false;
  }
}

export class NPCManager {
  constructor(game) {
    this.game = game;
    this.npcs = [];
  }

  spawnAll() {
    const world = this.game.world;
    const routes = world.npcRoutes;
    let seed = 1;
    // walkers
    const walkerCount = 22;
    for (let i = 0; i < walkerCount; i++) {
      const route = routes[i % routes.length];
      const routeIndex = randInt(0, route.points.length - 1);
      const npc = new NPC(this.game, {
        seed: seed++ * 37,
        route, routeIndex,
        routeDir: Math.random() > 0.5 ? 1 : -1,
      });
      this.npcs.push(npc);
    }
    // idle people at stops / benches / park
    for (const spot of world.idleSpots) {
      const npc = new NPC(this.game, {
        seed: seed++ * 91,
        x: spot.x, z: spot.z, rotY: spot.rotY, idle: true,
      });
      npc.route = null;
      this.npcs.push(npc);
    }
    // bandits at the scrapyard
    for (const spot of world.banditSpots) {
      const npc = new NPC(this.game, {
        seed: seed++ * 53,
        x: spot.x, z: spot.z, rotY: spot.rotY, bandit: true, idle: true,
      });
      this.npcs.push(npc);
    }
    for (const n of this.npcs) this.game.scene.add(n.group);
    return this.npcs;
  }

  alert(x, z, radius, source) {
    for (const n of this.npcs) {
      if (n === source || n.isDead) continue;
      if (n.isBandit) continue;
      const d = Math.hypot(n.position.x - x, n.position.z - z);
      if (d < radius) n.fleeFrom(x, z, rand(6, 10));
    }
  }

  aliveCount() {
    let c = 0;
    for (const n of this.npcs) if (!n.isDead && n.isBandit) c++;
    return c;
  }

  update(dt, player) {
    for (const n of this.npcs) {
      const d = Math.hypot(n.position.x - player.position.x, n.position.z - player.position.z);
      if (d > 140) continue;
      n.update(dt, player);
    }
  }
}
