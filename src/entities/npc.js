import * as THREE from 'three';
import { Humanoid } from './character.js';
import { Weapon } from '../weapons/weapons.js';
import { buildHorse } from './horse.js';
import { clamp, damp, dampAngle, rand, randInt, pick, resolveCircle, lerp } from '../core/utils.js';

export class NPC {
  constructor(game, opts = {}) {
    this.game = game;
    this.world = game.world;
    const seed = opts.seed ?? Math.floor(Math.random() * 1e6);
    this.isCop = !!(opts.police || opts.rank === 'cop' || opts.rank === 'sheriff');
    this.rank = opts.rank ?? (this.isCop ? 'cop' : opts.bandit ? 'bandit' : 'civilian');
    this.mounted = !!opts.mounted;
    let rigOpts;
    if (this.isCop) {
      const sheriff = this.rank === 'sheriff';
      rigOpts = {
        seed,
        shirt: sheriff ? '#c9bda0' : '#2b3d55',
        jacket: sheriff ? '#5a4632' : '#1d2a3a',
        pants: '#1b2027',
        shoes: '#141312',
        hat: sheriff ? 'cowboy' : 'cap',
        hatColor: sheriff ? '#4a3b2a' : '#16202e',
        female: Math.random() < 0.25,
        beard: sheriff && Math.random() < 0.5,
        longSleeves: true,
        backpack: false,
      };
    } else {
      rigOpts = {
        seed,
        bandit: opts.bandit,
        shirt: opts.shirt ?? (opts.bandit ? pick(['#6b4a35', '#4a3a2a', '#5a4a3a']) : undefined),
        jacket: opts.jacket,
        pants: opts.pants ?? (opts.bandit ? '#3a3428' : undefined),
        hat: opts.hat && opts.hat !== 'none' ? opts.hat : undefined,
        hatColor: opts.hatColor,
        female: opts.female,
        longSleeves: opts.longSleeves,
        scale: opts.scale,
      };
    }
    this.rig = new Humanoid(rigOpts);
    this.group = this.rig.root;
    this.group.userData.npc = this;
    this.group.userData.dynamic = true;
    this.rig.head.traverse((o) => { if (o.isMesh) o.userData.part = 'head'; });
    this.group.traverse((o) => { if (o.isMesh) o.userData.npc = this; });

    /** Уровень пола: внутри зданий NPC стоит на приподнятом полу, а не в земле. */
    this.baseY = opts.y ?? 0;
    this.position = new THREE.Vector3(opts.x ?? 0, this.baseY, opts.z ?? 0);
    this.group.position.copy(this.position);
    this.yaw = opts.rotY ?? rand(0, Math.PI * 2);
    this.targetYaw = this.yaw;
    this.group.rotation.y = this.yaw;

    this.isBandit = !!opts.bandit && !this.isCop;
    this.health = this.isCop ? (this.rank === 'sheriff' ? 145 : 120) : this.isBandit ? 85 : 100;
    if (opts.tough) this.health = Math.round(this.health * opts.tough);
    this.maxHealth = this.health;
    /** Имя для сюжетных персонажей; обычные прохожие безымянные. */
    this.name = opts.name ?? null;
    /** Сюжетный тег: по нему режиссёр считает, кого уже убили. */
    this.storyTag = opts.storyTag ?? null;
    this.storyId = opts.storyId ?? null;
    /** passive — стоит в кадре катсцены и не стреляет, пока сцена не кончится. */
    this.passive = !!opts.passive;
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
    this.fovCos = this.isCop ? -0.2 : this.isBandit ? 0.05 : 0.35;
    this.sightRange = this.isCop ? 42 : this.isBandit ? 32 : 24;
    this.shootRange = this.isCop ? 30 : this.isBandit ? 26 : 0;
    this.route = null;
    this.routeIndex = 0;
    this.routeDir = 1;

    if (this.isBandit) {
      this.weapon = new Weapon(opts.weapon ?? 'revolver');
      this.weapon.reserve = 9999;
      this.rig.attachWeapon(this.weapon);
      this.weapon.group.visible = true;
    } else if (this.isCop) {
      this.weapon = new Weapon(this.rank === 'sheriff' ? 'shotgun' : this.mounted ? 'rifle' : 'pistol');
      // у полиции патроны не кончаются
      this.weapon.reserve = 9999;
      this.rig.attachWeapon(this.weapon);
      this.weapon.group.visible = true;
      this.state = 'hunt';
      this.lastSeen = new THREE.Vector3(this.position.x, 0, this.position.z);
      this.searchTimer = 0;
      this.aiming = false;
      this.fovCos = -0.2;
      this.sightRange = this.rank === 'sheriff' ? 38 : this.mounted ? 46 : 42;
      this.shootRange = this.rank === 'sheriff' ? 26 : this.mounted ? 34 : 30;
      this.seedPhase = rand(0, 6.28);
      this.reloadTimer = 0;
    }
    if (this.isCop && this.mounted) {
      this.horse = buildHorse(pick(['#5a3d2b', '#3f2d1f', '#6b4a33', '#2f2822']));
      this.horse.group.userData.dynamic = true;
      this.game.scene.add(this.horse.group);
      this.horse.group.add(this.rig.root);
      this.rig.root.position.set(0, 0.95, -0.08);
      this.rig.root.rotation.y = 0;
      this.horse.group.traverse((o) => { if (o.isMesh) o.userData.npc = this; });
      this.walkSpeed = 4.2;
      this.radius = 0.55;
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

  /** Разбудить сюжетного врага: с этого момента он видит и стреляет. */
  setPassive(v) {
    this.passive = !!v;
    if (!this.passive) {
      this.fovCos = -0.3;
      this.state = 'guard';
      this.aiming = true;
    }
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
    if (this.isCop) {
      this.state = 'hunt';
      this.aiming = true;
      this.leaving = false;
      if (source?.position) this.lastSeen.set(source.position.x, 0, source.position.z);
      this.searchTimer = 20;
    } else if (this.isBandit) {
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
    if (this.horse) {
      // всадник падает с лошади
      const hg = this.horse.group;
      const sx = Math.cos(hg.rotation.y) * 0.85;
      const sz = -Math.sin(hg.rotation.y) * 0.85;
      game.scene.add(this.group);
      this.group.position.set(hg.position.x + sx, 0, hg.position.z + sz);
      this.group.rotation.y = this.yaw;
      this.position.set(hg.position.x + sx, 0, hg.position.z + sz);
      this.horseFreed = true;
      this.mounted = false;
    }
    if (game.onNpcKilled) game.onNpcKilled(this, source);
    // panic everyone nearby
    game.npcManager?.alert(this.position.x, this.position.z, 26, this);
  }

  /** Восприятие: видит ли NPC игрока (конус + линия видимости). */
  perceive(player) {
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > this.sightRange) return { dist, see: false };
    if (player.dead) return { dist, see: false };
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const dot = dist < 3.5 ? 1 : (dx * fx + dz * fz) / (dist || 1);
    if (dot < this.fovCos) return { dist, see: false };
    return { dist, see: this.canSee(player) };
  }

  /** Ближайшее укрытие (за коллайдером от угрозы). */
  findCover(threatX, threatZ, maxDist = 16) {
    let best = null;
    let bestScore = Infinity;
    for (const c of this.world.colliders) {
      if (c.disabled || c.kind === 'bounds' || c.kind === 'road') continue;
      if (c.maxY - c.minY < 1.1) continue;
      const cx = (c.minX + c.maxX) / 2;
      const cz = (c.minZ + c.maxZ) / 2;
      const d = Math.hypot(cx - this.position.x, cz - this.position.z);
      if (d > maxDist || d < 1.2) continue;
      const half = Math.max(c.maxX - c.minX, c.maxZ - c.minZ) * 0.5 + 0.7;
      const ax = cx - threatX;
      const az = cz - threatZ;
      const al = Math.hypot(ax, az) || 1;
      const px = cx + (ax / al) * half;
      const pz = cz + (az / al) * half;
      // точка должна быть ближе к нам, чем опасность
      const toMe = Math.hypot(px - this.position.x, pz - this.position.z);
      const score = toMe + d * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = { x: px, z: pz, col: c };
      }
    }
    return best;
  }

  /** Двигаться к укрытию; true, если ещё не дошли. */
  moveToCover(dt, speed = 3.2) {
    const c = this.cover;
    if (!c) return false;
    const dx = c.x - this.position.x;
    const dz = c.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.6) {
      this.speed = damp(this.speed, 0, 8, dt);
      this.state = 'cover';
      return true;
    }
    this.targetYaw = Math.atan2(dx, dz);
    this.speed = damp(this.speed, speed, 6, dt);
    this.position.x += (dx / d) * this.speed * dt;
    this.position.z += (dz / d) * this.speed * dt;
    this.state = 'cover';
    return true;
  }

  update(dt, player) {
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.panicCooldown = Math.max(0, this.panicCooldown - dt);

    if (this.state === 'dead') {
      this.deadT += dt;
      this.speed = damp(this.speed, 0, 6, dt);
      this.rig.update(dt, { speed: 0, dead: true, fallSide: this.fallSide });
      if (this.horse) this.syncHorse(dt);
      return;
    }

    const toPlayerX = player.position.x - this.position.x;
    const toPlayerZ = player.position.z - this.position.z;
    const distPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const playerAlive = player.health > 0 && !player.vehicle;
    const p = this.perceive(player);

    if (this.isCop) {
      this.updateCop(dt, player, p);
    } else if (this.isBandit && !this.passive) {
      this.updateBandit(dt, player, distPlayer, playerAlive, p);
    } else {
      this.updateCivilian(dt, player, distPlayer, p);
    }

    // толчок от урона
    if (this.staggerVel.lengthSq() > 0.01) {
      this.position.x += this.staggerVel.x * dt;
      this.position.z += this.staggerVel.z * dt;
      this.staggerVel.multiplyScalar(Math.exp(-8 * dt));
    }

    // мир
    resolveCircle(this.position, this.radius, this.world.colliders, 0.05, 1.7);

    // мягкое столкновение с игроком
    if (distPlayer < 0.62 && distPlayer > 0.001 && playerAlive) {
      const push = 0.62 - distPlayer;
      this.position.x -= (toPlayerX / distPlayer) * push * 0.6;
      this.position.z -= (toPlayerZ / distPlayer) * push * 0.6;
    }

    this.yaw = dampAngle(this.yaw, this.targetYaw, this.state === 'flee' ? 10 : 6, dt);

    // голова: смотрит на игрока вблизи
    this.headTimer -= dt;
    if (this.headTimer <= 0) {
      this.headTimer = rand(1.4, 4.2);
      this.headYawTarget = rand(-0.55, 0.55);
    }
    this.headYaw = damp(this.headYaw, this.headYawTarget, 3, dt);

    this.rig.update(dt, {
      speed: this.mounted ? 0 : this.speed,
      mounted: this.mounted,
      aiming: this.aiming,
      dead: false,
      headYaw: this.headYaw,
      recoil: 0,
      fallSide: this.fallSide,
      crouching: false,
      reloading: !!this.weapon && this.weapon.reloading > 0,
      twoHanded: !!this.weapon && this.weapon.isTwoHanded,
      hurt: this.hurtT > 0 ? 1 : 0,
    });

    if (this.horse) this.syncHorse(dt);
    else {
      this.group.position.set(this.position.x, this.baseY, this.position.z);
      this.group.rotation.y = this.yaw;
    }

    if (this.weapon) this.weapon.update(dt);
  }

  syncHorse(dt) {
    const h = this.horse;
    h.group.position.set(this.position.x, 0, this.position.z);
    h.group.rotation.y = this.yaw;
    h.animate(this.game.elapsed ?? 0, Math.min(1.4, this.speed / 3), dt);
    this.aiming = true;
  }

  /* ------------------------------------------------------------ гражданские */

  /** Дорога: гражданские уступают машинам. */
  dodgeTraffic(dt) {
    const vm = this.game.vehicleManager;
    if (!vm) return false;
    for (const v of vm.vehicles) {
      if (v === this.game.player.vehicle) continue;
      const dx = this.position.x - v.position.x;
      const dz = this.position.z - v.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 7 || d < 0.4) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const toward = (dx * fx + dz * fz);
      if (toward > -0.5 || Math.abs(v.speed) < 1.5) continue;
      // отходим в сторону от траектории
      const side = dx * fz - dz * fx;
      const sgn = side >= 0 ? 1 : -1;
      this.position.x += fz * sgn * 2.6 * dt;
      this.position.z += -fx * sgn * 2.6 * dt;
      this.targetYaw = Math.atan2(fz * sgn, -fx * sgn);
      return true;
    }
    return false;
  }

  updateCivilian(dt, player, distPlayer, perception) {
    const dodge = this.dodgeTraffic(dt);
    // реакция на трупы рядом
    if (this.state !== 'flee' && this.panicCooldown <= 0) {
      for (const n of this.game.npcManager.npcs) {
        if (n === this || !n.isDead) continue;
        const d = Math.hypot(n.position.x - this.position.x, n.position.z - this.position.z);
        if (d < 7) {
          this.fleeFrom(n.position.x, n.position.z, 5);
          this.panicCooldown = 4;
          break;
        }
      }
    }

    if (this.state === 'flee') {
      this.fleeTimer -= dt;
      const dx = this.position.x - this.threat.x;
      const dz = this.position.z - this.threat.z;
      const d = Math.hypot(dx, dz) || 1;
      let dirX = dx / d;
      let dirZ = dz / d;
      // обходим препятствия: если впереди стена — уводим в сторону
      const probe = new THREE.Vector3(this.position.x + dirX * 2.6, 0, this.position.z + dirZ * 2.6);
      resolveCircle(probe, this.radius, this.world.colliders, 0.05, 1.7);
      const blocked = Math.hypot(probe.x - (this.position.x + dirX * 2.6), probe.z - (this.position.z + dirZ * 2.6)) > 0.15;
      if (blocked) {
        const side = this.seedPhase > 3 ? 1 : -1;
        const nx = dirX * 0.35 + -dirZ * side * 0.95;
        const nz = dirZ * 0.35 + dirX * side * 0.95;
        const nl = Math.hypot(nx, nz) || 1;
        dirX = nx / nl;
        dirZ = nz / nl;
      }
      this.targetYaw = Math.atan2(dirX, dirZ);
      this.speed = damp(this.speed, 4.8, 6, dt);
      this.position.x += dirX * this.speed * dt;
      this.position.z += dirZ * this.speed * dt;
      if (this.fleeTimer <= 0) {
        this.state = this.route ? 'walk' : 'idle';
        this.idleTimer = rand(0.5, 1.5);
        this.speed = 0;
      }
      this.headYawTarget = rand(-0.6, 0.6);
      return;
    }

    // пугается, если игрок близко наставил оружие
    if (perception.see && distPlayer < 7 && !player.weapon.isMelee && player.aiming) {
      this.fleeFrom(player.position.x, player.position.z, 6);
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
      if (perception.see && distPlayer < 6) {
        this.targetYaw = Math.atan2(player.position.x - this.position.x, player.position.z - this.position.z);
      }
      return;
    }

    if (!this.route) {
      this.speed = damp(this.speed, 0, 6, dt);
      return;
    }
    if (dodge) {
      this.speed = damp(this.speed, 2.6, 6, dt);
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

  /* ---------------------------------------------------------------- бандиты */

  updateBandit(dt, player, distPlayer, playerAlive, perception) {
    const aggro = perception.see && distPlayer < 34 && playerAlive;
    if (aggro) {
      this.state = 'hostile';
      this.aiming = true;
      this.lastSeen = this.lastSeen ?? new THREE.Vector3();
      this.lastSeen.copy(player.position);
      const dx = player.position.x - this.position.x;
      const dz = player.position.z - this.position.z;
      const d = Math.hypot(dx, dz) || 1;
      this.targetYaw = Math.atan2(dx, dz);
      this.headYawTarget = 0;

      const hurt = this.health < this.maxHealth * 0.4;
      const desired = hurt ? 14 : 8.5;
      const want = clamp((d - desired) / 6, -1, 1);
      this.speed = damp(this.speed, Math.abs(want) * (hurt ? 3.4 : 1.9), 5, dt);
      this.position.x += (dx / d) * want * (hurt ? 3.4 : 1.9) * dt;
      this.position.z += (dz / d) * want * (hurt ? 3.4 : 1.9) * dt;
      // смещение по фронту, чтобы не стояли в линию
      const strafe = Math.sin((this.game.elapsed ?? 0) * 0.8 + this.yaw) * 0.55;
      this.position.x += (-dz / d) * strafe * dt;
      this.position.z += (dx / d) * strafe * dt;

      // раненые ищут укрытие, пока перезаряжаются
      const needsCover = (this.weapon && this.weapon.ammo <= 0) || this.health < this.maxHealth * 0.45;
      if (needsCover) {
        if (!this.cover || Math.random() < dt * 0.6) {
          this.cover = this.findCover(player.position.x, player.position.z);
          this.coverTimer = 4;
        }
        if (this.cover && this.moveToCover(dt, 3.6)) {
          if (this.weapon && this.weapon.ammo <= 0 && !this.weapon.reloading) this.weapon.reload();
          if (this.coverTimer > 0) this.coverTimer -= dt;
          if (this.coverTimer <= 0) this.cover = null;
          return;
        }
      } else if (this.cover && this.state === 'cover') {
        this.cover = null;
      }

      this.shootTimer -= dt;
      if (this.shootTimer <= 0 && this.weapon) {
        if (this.weapon.ammo <= 0) {
          this.reloadTimer -= dt;
          if (this.reloadTimer <= 0) {
            this.weapon.ammo = this.weapon.magSize;
            this.reloadTimer = 0;
          }
        } else {
          this.shootTimer = rand(0.9, 2.1);
          this.shootAt(player);
        }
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
      // если недавно видел игрока — идёт к последней точке
      if (this.lastSeen && this.searchTimer > 0) {
        this.searchTimer -= dt;
        const tx = this.lastSeen.x - this.position.x;
        const tz = this.lastSeen.z - this.position.z;
        const td = Math.hypot(tx, tz);
        if (td > 2.5) {
          this.targetYaw = Math.atan2(tx, tz);
          this.speed = damp(this.speed, 1.8, 4, dt);
          this.position.x += (tx / td) * this.speed * dt;
          this.position.z += (tz / td) * this.speed * dt;
        }
      }
    }
  }

  /* ---------------------------------------------------------------- копы */

  updateCop(dt, player, perception) {
    if (this.leaving) {
      // розыск снят — копы уходят
      const awayX = this.position.x - player.position.x;
      const awayZ = this.position.z - player.position.z;
      const ad = Math.hypot(awayX, awayZ) || 1;
      this.targetYaw = Math.atan2(awayX, awayZ);
      this.speed = damp(this.speed, this.mounted ? 4.4 : 3.2, 4, dt);
      this.position.x += (awayX / ad) * this.speed * dt;
      this.position.z += (awayZ / ad) * this.speed * dt;
      this.aiming = false;
      this.state = 'patrol';
      this.headYawTarget = rand(-0.3, 0.3);
      return;
    }
    const inCar = !!player.vehicle;
    if (this.roadblock) {
      const bx = (inCar ? player.vehicle.position.x : player.position.x) - this.position.x;
      const bz = (inCar ? player.vehicle.position.z : player.position.z) - this.position.z;
      const bd = Math.hypot(bx, bz) || 1;
      if (bd > 26) {
        // держит пост на перекрытии
        this.targetYaw = Math.atan2(bx, bz);
        this.speed = damp(this.speed, 0, 6, dt);
        this.aiming = false;
        this.state = 'patrol';
        return;
      }
      this.roadblock = false;
    }
    const tx = inCar ? player.vehicle.position.x : player.position.x;
    const tz = inCar ? player.vehicle.position.z : player.position.z;
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    const d = Math.hypot(dx, dz) || 1;

    if (perception.see || d < 6) {
      this.state = 'hunt';
      if (perception.see) {
        this.lastSeen.set(tx, 0, tz);
        this.searchTimer = 9;
      }
      this.targetYaw = Math.atan2(dx, dz);
      const desired = this.mounted ? 13 : this.rank === 'sheriff' ? 9 : 7;
      const want = clamp((d - desired) / 7, -1, 1);
      const speedMax = this.mounted ? 6.4 : 3.9;
      this.speed = damp(this.speed, Math.abs(want) * speedMax, 6, dt);
      this.position.x += (dx / d) * want * speedMax * dt;
      this.position.z += (dz / d) * want * speedMax * dt;
      if (!this.mounted) {
        const strafe = Math.sin((this.game.elapsed ?? 0) * 0.9 + this.seedPhase) * 0.6;
        this.position.x += (-dz / d) * strafe * dt;
        this.position.z += (dx / d) * strafe * dt;
      }
      this.aiming = true;
      if (this.weapon && this.weapon.ammo <= 0 && !this.weapon.reloading) this.weapon.reload();
      this.shootTimer -= dt;
      if (this.shootTimer <= 0) {
        this.shootTimer = rand(0.7, 1.7);
        this.shootAtPlayer(player);
      }
      // пока копы рядом, розыск не спадает
      player.wantedTimer = Math.max(player.wantedTimer, 6);
    } else if (this.searchTimer > 0) {
      this.searchTimer -= dt;
      const sx = this.lastSeen.x - this.position.x;
      const sz = this.lastSeen.z - this.position.z;
      const sd = Math.hypot(sx, sz);
      this.aiming = false;
      if (sd > 2.5) {
        this.targetYaw = Math.atan2(sx, sz);
        this.speed = damp(this.speed, this.mounted ? 4.2 : 3.4, 5, dt);
        this.position.x += (sx / sd) * this.speed * dt;
        this.position.z += (sz / sd) * this.speed * dt;
      } else {
        this.speed = damp(this.speed, 0, 6, dt);
        this.targetYaw += dt * 1.7;
      }
    } else {
      this.state = 'patrol';
      this.speed = damp(this.speed, 0, 6, dt);
      this.aiming = false;
    }
  }

  canSee(player) {
    if (!this.world?.segmentBlocked) return true;
    const eye = this.position.clone();
    eye.y = this.mounted ? 2.7 : 1.55;
    const target = player.vehicle ? player.vehicle.position : player.position;
    const chest = target.clone();
    chest.y = player.vehicle ? 1.2 : player.crouching ? 1.0 : 1.3;
    return !this.world.segmentBlocked(eye, chest, 0.05);
  }

  shootAtPlayer(player) {
    const w = this.weapon;
    if (!w) return;
    if (w.ammo <= 0 || w.reloading > 0) {
      if (!w.reloading) w.reload();
      this.shootTimer = 0.8;
      if (!w.reloading && w.ammo <= 0) {
        w.ammo = w.magSize;
        this.shootTimer = 0.6;
      }
      return;
    }
    const game = this.game;
    const inCar = !!player.vehicle;
    const targetPos = inCar ? player.vehicle.position : player.position;
    const dist = Math.hypot(targetPos.x - this.position.x, targetPos.z - this.position.z);
    // дальше своей дистанции огня не бьём вообще
    if (dist > this.shootRange) {
      this.shootTimer = rand(0.35, 0.8);
      return;
    }
    if (!this.canSee(player)) {
      this.shootTimer = rand(0.4, 0.9);
      return;
    }
    w.ammo--;
    w.flashTime = 0.05;
    w.cooldown = w.def.rate;
    this.rig.setRecoil?.(1);
    const from = new THREE.Vector3();
    w.worldMuzzle(from);
    const target = targetPos.clone();
    target.y = inCar ? 1.0 : player.crouching ? 1.0 : 1.35;
    const spread = this.mounted ? 0.55 : this.rank === 'sheriff' ? 0.5 : 0.35;
    target.x += rand(-spread, spread);
    target.y += rand(-spread * 0.6, spread * 0.6);
    target.z += rand(-spread, spread);
    const dir = target.clone().sub(from).normalize();

    // стены и укрытия: сначала физика коллайдеров, потом меши
    const wallDist = game.world.raycastColliders?.(from, dir, this.shootRange + 6) ?? null;
    const ray = new THREE.Raycaster(from, dir, 0.2, this.shootRange + 6);
    ray.camera = game.camera;
    const hits = ray.intersectObjects([...game.world.shootables, player.rig.root, ...(inCar ? [player.vehicle.group] : [])], true);

    let end = from.clone().addScaledVector(dir, this.shootRange + 2);
    let blockedByWall = false;
    if (wallDist !== null && wallDist < from.distanceTo(end)) {
      end = from.clone().addScaledVector(dir, Math.max(0.2, wallDist - 0.05));
      blockedByWall = true;
    }
    if (hits.length) {
      const h = hits[0];
      const hitDist = from.distanceTo(h.point);
      if (blockedByWall && wallDist < hitDist - 0.05) {
        // пуля ушла в стену — урона нет
        game.effects.impact(end, dir.clone().negate(), 'stone');
      } else {
        end = h.point.clone();
        if (this.isPlayerHit(h.object, player)) {
          const dmg = (this.rank === 'sheriff' ? rand(9, 15) : rand(5, 10)) * (this.mounted ? 1.15 : 1);
          player.takeDamage(dmg, this.position);
          game.effects.bloodBurst(h.point, dir, 5);
        } else if (inCar && findUserChain(h.object, 'vehicle') === player.vehicle) {
          player.takeDamage(rand(2, 5), this.position);
          game.effects.impact(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0), 'metal');
        } else {
          game.effects.impact(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0));
          const weak = h.object.userData?.weak;
          if (weak) game.destruction.hit(weak, 10, h.point, dir);
        }
      }
    } else if (blockedByWall) {
      game.effects.impact(end, dir.clone().negate(), 'stone');
    }
    game.effects.tracer(from, end, 0x9fd2ff);
    game.audio.gunshot(w.id);
  }


  shootAt(player) {
    this.shootAtPlayer(player);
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

function findUserChain(obj, key) {
  let o = obj;
  while (o) {
    if (o.userData && o.userData[key] !== undefined) return o.userData[key];
    o = o.parent;
  }
  return null;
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

  spawnCop(opts = {}) {
    const npc = new NPC(this.game, {
      seed: opts.seed ?? Math.floor(Math.random() * 1e6),
      x: opts.x, z: opts.z,
      police: true,
      rank: opts.rank ?? 'cop',
      mounted: !!opts.mounted,
    });
    if (npc.horse) {
      // лошадь уже в сцене, всадник — её ребёнок
      npc.horse.group.position.set(opts.x, 0, opts.z);
      npc.horse.group.rotation.y = npc.yaw;
    } else {
      this.game.scene.add(npc.group);
    }
    this.npcs.push(npc);
    return npc;
  }

  alert(x, z, radius, source) {
    for (const n of this.npcs) {
      if (n === source || n.isDead) continue;
      const d = Math.hypot(n.position.x - x, n.position.z - z);
      if (n.isCop) {
        // копы бегут на звук выстрела
        if (d < radius * 1.6 && d > 4) {
          n.lastSeen?.set(x, 0, z);
          n.searchTimer = Math.max(n.searchTimer ?? 0, 12);
          n.targetYaw = Math.atan2(x - n.position.x, z - n.position.z);
        }
        continue;
      }
      if (n.isBandit) {
        if (d < radius) {
          n.lastSeen = n.lastSeen ?? new THREE.Vector3();
          n.lastSeen.set(x, 0, z);
          n.searchTimer = 8;
          n.fovCos = -0.3;
        }
        continue;
      }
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
      if (d > (n.isCop ? 220 : 150)) continue;
      n.update(dt, player);
    }
  }
}
