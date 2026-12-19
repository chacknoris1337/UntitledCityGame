import * as THREE from 'three';
import { Humanoid } from './character.js';
import { Weapon, WEAPON_DEFS, WEAPON_ORDER } from '../weapons/weapons.js';
import { clamp, damp, dampAngle, rand, resolveCircle, angleLerp } from '../core/utils.js';

/** Центр экрана для стрельбы по перекрестию. */
const SCREEN_CENTER = new THREE.Vector2(0, 0);

export class Player {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.rig = new Humanoid({
      seed: 77,
      skin: '#c08b5c',
      shirt: '#e8b71c',     // жёлтая майка
      jacket: '#a8231f',    // красная куртка
      tee: '#e8b71c',
      pants: '#1d1f24',     // чёрные брюки
      shoes: '#111214',     // чёрные туфли
      hat: 'none',
      shades: true,
      hair: '#1a1512',
      longSleeves: true,
      scale: 1.0,
    });
    this.rig.root.userData.dynamic = true;
    this.root = this.rig.root;
    game.scene.add(this.root);

    const spawn = this.world.playerSpawn;
    this.position = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.yaw = spawn.yaw;
    this.targetYaw = spawn.yaw;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    this.velocity = new THREE.Vector3();
    this.knockback = new THREE.Vector3();
    this.vy = 0;
    this.grounded = true;
    this.crouching = false;
    this.sprinting = false;
    this.aiming = false;
    this.horizontalSpeed = 0;

    this.maxHealth = 100;
    this.health = 100;
    this.stamina = 1;
    this.money = 380;
    this.wanted = 0;
    this.wantedTimer = 0;
    this.dead = false;
    this.deadTimer = 0;
    this.invuln = 0;
    this.hurtT = 0;
    this.footTimer = 0;
    this.stepCount = 0;

    this.weapons = WEAPON_ORDER.map((id) => new Weapon(id));
    // начинаем с пустыми руками: всё остальное покупается, находится или отдаётся по сюжету
    this.owned = { fists: true };
    for (const w of this.weapons) if (!this.owned[w.id]) w.group.visible = false;
    this.current = 0;
    this.knifeOut = false;
    this.rig.attachWeapon(this.weapons[0]);
    this.weapons[0].group.visible = true;
    this.meleeTimer = -1;
    this.meleeHitDone = false;
    this.recoil = 0;
    this.fireCooldown = 0;
    this.vehicle = null;
    this.lastWeapon = 0;
    this.aimBlend = 0;

    this.rig.update(0.016, {});
  }

  get weapon() { return this.weapons[this.current]; }
  get weaponDef() { return this.weapon.def; }

  addMoney(amount) {
    this.money += amount;
    this.game.hud.pulseMoney();
    return this.money;
  }

  owns(id) { return !!this.owned[id]; }

  /** Список того, что реально есть в руках и в карманах — для колеса оружия. */
  ownedList() {
    return this.weapons
      .map((w, index) => ({ weapon: w, index }))
      .filter(({ weapon }) => this.owns(weapon.id) && !(weapon.id === 'knife' && this.knifeOut));
  }

  /** Выбор k-го доступного ствола (цифры 1..9). */
  selectOwnedSlot(k) {
    const list = this.ownedList();
    const pickItem = list[k];
    if (pickItem) this.setWeapon(pickItem.index);
  }

  giveWeapon(id, ammo = 0, reserve = 0) {
    if (!WEAPON_DEFS[id]) return false;
    const first = !this.owned[id];
    this.owned[id] = true;
    const w = this.weapons.find((x) => x.id === id);
    if (!w) return false;
    if (ammo) w.ammo = Math.min(w.magSize, w.ammo + ammo);
    if (reserve) w.reserve += reserve;
    if (first && w.magSize && w.ammo === 0) w.ammo = w.magSize;
    this.game.hud.updateWeapon();
    return first;
  }

  setWeapon(index, silent = false) {
    if (index === this.current || index < 0 || index > this.weapons.length - 1) return;
    if (this.vehicle) return;
    const target = this.weapons[index];
    if (!this.owned[target.id]) {
      this.game.audio.deny();
      this.game.hud.toast(`${target.def.name} — нет в инвентаре. Купите в оружейном.`, 'bad');
      return;
    }
    if (target.id === 'knife' && this.knifeOut) {
      this.game.audio.deny();
      this.game.hud.toast('Нож метнут — подберите его (E)', 'bad');
      return;
    }
    const old = this.weapon;
    old.group.visible = false;
    this.current = index;
    const w = this.weapon;
    w.group.visible = true;
    this.rig.attachWeapon(w);
    this.meleeTimer = -1;
    this.recoil = 0.4;
    if (!silent) this.game.audio.click();
    this.game.hud.updateWeapon();
  }

  nextWeapon(dir = 1) {
    const n = this.weapons.length;
    for (let i = 1; i <= n; i++) {
      const idx = (this.current + dir * i + n * 2) % n;
      const w = this.weapons[idx];
      if (this.owned[w.id] && !(w.id === 'knife' && this.knifeOut)) {
        this.setWeapon(idx);
        return;
      }
    }
  }

  setKnifeOut(out) {
    this.knifeOut = out;
    const knife = this.weapons.find((w) => w.id === 'knife');
    if (!knife) return;
    if (out) {
      knife.group.visible = false;
      // если нож был в руках — переключаемся на что-то доступное
      if (this.weapon === knife) this.nextWeapon(1);
    } else {
      this.owned.knife = true;
      if (this.weapon === knife) knife.group.visible = true;
    }
  }

  /** Метание ножа: снаряд летит к точке прицела. */
  throwKnife(cam) {
    const knife = this.weapons.find((w) => w.id === 'knife');
    if (!knife || !this.owned.knife || this.knifeOut || this.dead || this.vehicle) return false;
    if (this.weapon !== knife) return false;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const from = new THREE.Vector3();
    knife.worldMuzzle(from);
    this.setKnifeOut(true);
    this.game.projectiles.throwKnife(from, dir, knife.def);
    this.game.audio.swing();
    this.recoil = 0.3;
    this.meleeTimer = -1;
    return true;
  }

  reload() {
    const w = this.weapon;
    if (w.isMelee) return;
    if (w.ammo >= w.magSize) return;
    if (w.reserve <= 0) {
      this.game.audio.deny();
      this.game.hud.toast('Нет патронов в запасе — купите в магазине', 'bad');
      return;
    }
    if (w.reload()) {
      this.game.audio.reload();
      this.game.hud.toast('Перезарядка…');
    }
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  takeDamage(amount, fromPos) {
    if (this.dead || this.invuln > 0) return;
    this.health -= amount;
    this.invuln = 0.12;
    this.hurtT = 0.35;
    this.game.audio.hurt();
    this.game.effects.addShake(0.42);
    this.game.hud.damageFlash(fromPos ? Math.atan2(fromPos.x - this.position.x, fromPos.z - this.position.z) : null);
    if (this.health <= 0) {
      this.health = 0;
      this.die();
    }
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.deadTimer = 0;
    this.aiming = false;
    this.game.hud.showDeath(true);
    this.game.audio.hurt();
    if (this.game.onPlayerDeath) this.game.onPlayerDeath();
  }

  respawn(x, z, yaw = 0) {
    this.dead = false;
    this.health = 65;
    this.position.set(x, 0, z);
    this.yaw = yaw;
    this.targetYaw = yaw;
    this.velocity.set(0, 0, 0);
    this.knockback.set(0, 0, 0);
    this.vy = 0;
    this.invuln = 2.5;
    this.wanted = 0;
    this.root.rotation.set(0, yaw, 0);
    this.root.position.copy(this.position);
    this.game.hud.showDeath(false);
    this.game.effects.addShake(0);
  }

  canMove() {
    return !this.dead && !this.vehicle;
  }

  update(dt, input, cam) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.recoil = damp(this.recoil, 0, 8, dt);
    this.wantedTimer = Math.max(0, this.wantedTimer - dt);
    if (this.wantedTimer <= 0 && this.wanted > 0) {
      this.wanted = Math.max(0, this.wanted - dt * 0.08);
    }

    for (const w of this.weapons) w.update(dt);

    if (this.dead) {
      this.deadTimer += dt;
      this.horizontalSpeed = damp(this.horizontalSpeed, 0, 8, dt);
      this.rig.update(dt, { speed: 0, dead: true, fallSide: this.deadFallSide ?? 1 });
      this.root.position.copy(this.position);
      return;
    }

    if (this.vehicle) {
      this.updateInVehicle(dt, input, cam);
      return;
    }

    // ---- input intent
    const f = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const r = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);
    this.aiming = input.isDown('MouseRight');
    this.crouching = input.isDown('KeyC') || input.isDown('ControlLeft') || input.isDown('ControlRight');

    const fwd = new THREE.Vector3(Math.sin(cam.yaw), 0, Math.cos(cam.yaw));
    const right = new THREE.Vector3(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
    const wish = new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(right, r);
    if (wish.lengthSq() > 0) wish.normalize();

    const wantSprint = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    this.sprinting = wantSprint && f > 0 && !this.aiming && !this.crouching && this.stamina > 0.02;

    let targetSpeed = 3.5;
    if (this.aiming) targetSpeed = 2.0;
    else if (this.crouching) targetSpeed = 1.7;
    else if (this.sprinting) targetSpeed = 6.4;

    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 0.14);
    } else {
      this.stamina = Math.min(1, this.stamina + dt * (this.crouching ? 0.16 : 0.1));
    }

    const wishSpeed = wish.lengthSq() > 0 ? targetSpeed : 0;
    const accel = this.grounded ? 13 : 3.5;
    this.velocity.x = damp(this.velocity.x, wish.x * wishSpeed, accel, dt);
    this.velocity.z = damp(this.velocity.z, wish.z * wishSpeed, accel, dt);

    const beforeX = this.position.x;
    const beforeZ = this.position.z;
    this.position.x += (this.velocity.x + this.knockback.x) * dt;
    this.position.z += (this.velocity.z + this.knockback.z) * dt;
    this.knockback.multiplyScalar(Math.exp(-5 * dt));

    resolveCircle(this.position, 0.36, this.world.colliders, this.position.y + 0.15, this.position.y + 1.75);
    this.collideVehicles();

    const moved = Math.hypot(this.position.x - beforeX, this.position.z - beforeZ);
    this.horizontalSpeed = damp(this.horizontalSpeed, moved / Math.max(dt, 0.0001), 12, dt);

    // jumping / gravity
    if (input.isDown('Space') && this.grounded) {
      this.vy = 7.1;
      this.grounded = false;
      this.game.audio.footstep(true);
    }
    this.vy -= 22 * dt;
    this.position.y += this.vy * dt;
    const groundY = this.world.groundHeightAt
      ? this.world.groundHeightAt(this.position.x, this.position.z, this.position.y)
      : 0;
    this.groundY = groundY;
    if (this.position.y <= groundY) {
      if (!this.grounded && this.vy < -5) {
        this.game.audio.footstep(true);
        this.game.effects.dust.emit(this.position, new THREE.Vector3(0, 1, 0), { life: 0.5 });
      }
      this.position.y = groundY;
      this.vy = 0;
      this.grounded = true;
    } else if (this.grounded && this.position.y - groundY < 0.06) {
      // плавный шаг на ступеньку (крыльцо, пол в доме)
      this.position.y = groundY;
      this.vy = 0;
    } else {
      this.grounded = false;
    }

    // below-ground guard
    if (this.position.y < -2) this.position.y = 0;

    // ---- facing
    if (this.aiming) {
      this.targetYaw = cam.yaw;
    } else if (wish.lengthSq() > 0.01) {
      this.targetYaw = Math.atan2(wish.x, wish.z);
    }
    this.yaw = dampAngle(this.yaw, this.targetYaw, this.aiming ? 18 : 11, dt);

    // ---- footsteps
    if (this.grounded && this.horizontalSpeed > 0.7) {
      this.footTimer -= dt * (this.horizontalSpeed / 3.2);
      if (this.footTimer <= 0) {
        this.footTimer = this.sprinting ? 0.33 : 0.48;
        this.game.audio.footstep(this.sprinting);
        if (this.sprinting && Math.random() < 0.5) {
          this.game.effects.dust.emit(new THREE.Vector3(this.position.x, 0.08, this.position.z), new THREE.Vector3(rand(-0.3, 0.3), 0.5, rand(-0.3, 0.3)), { life: 0.4, color: 0xb7a98d });
        }
      }
    }

    // ---- animation
    let meleeT = -1;
    if (this.meleeTimer >= 0) {
      this.meleeTimer += dt;
      const dur = this.weapon.def.swing ?? 0.34;
      meleeT = clamp(this.meleeTimer / dur, 0, 1);
      if (!this.meleeHitDone && meleeT > 0.38) {
        this.meleeHitDone = true;
        this.performMeleeHit();
      }
      if (this.meleeTimer >= dur + 0.1) {
        this.meleeTimer = -1;
        meleeT = -1;
      }
    }
    if (this.crouching) this.yaw = dampAngle(this.yaw, this.targetYaw, 8, dt);

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    this.rig.update(dt, {
      speed: this.horizontalSpeed,
      aiming: this.aiming && !this.weapon.isMelee,
      crouching: this.crouching,
      melee: meleeT,
      recoil: this.recoil,
      headPitch: -cam.pitch * 0.35,
      dead: false,
      airborne: !this.grounded,
      vy: this.vy,
      reloading: this.weapon.reloading > 0,
      twoHanded: this.weapon.isTwoHanded,
      hurt: this.hurtT > 0 ? 1 : 0,
    });

    // ---- shooting input
    if (input.isDown('MouseLeft')) this.tryFire(cam);
    if (input.wasPressed('KeyR')) this.reload();
    if (input.wasPressed('KeyQ')) this.throwKnife(cam);
  }

  updateInVehicle(dt, input, cam) {
    this.aiming = false;
    this.crouching = false;
    this.horizontalSpeed = 0;
    this.rig.update(dt, { speed: 0, aiming: false, crouching: true });
    this.vehicle.updateDriven(dt, input, this);
    this.position.copy(this.vehicle.position);
    this.yaw = this.vehicle.yaw;
    this.root.position.copy(this.position);
    this.root.visible = false;

    // E в кадре входа всё ещё «зажата» — иначе игрок выходит из машины мгновенно
    if (input.wasPressed('KeyE') && (this.game.interactCooldown ?? 0) <= 0) {
      this.game.exitVehicle();
      this.game.interactCooldown = 0.45;
    }
  }

  collideVehicles() {
    for (const v of this.game.vehicleManager.vehicles) {
      if (v.isTraffic) continue;
      // oriented box test
      const dx = this.position.x - v.position.x;
      const dz = this.position.z - v.position.z;
      if (dx * dx + dz * dz > 16) continue;
      const c = Math.cos(-v.yaw), s = Math.sin(-v.yaw);
      const lx = dx * c + dz * s;
      const lz = -dx * s + dz * c;
      const hw = 1.1;
      const hl = 2.35;
      if (Math.abs(lx) < hw + 0.36 && Math.abs(lz) < hl + 0.36) {
        // push out along the shallowest axis
        const ox = hw + 0.36 - Math.abs(lx);
        const oz = hl + 0.36 - Math.abs(lz);
        let nlx = lx, nlz = lz;
        if (ox < oz) nlx = Math.sign(lx || 1) * (hw + 0.36);
        else nlz = Math.sign(lz || 1) * (hl + 0.36);
        const c2 = Math.cos(v.yaw), s2 = Math.sin(v.yaw);
        this.position.x = v.position.x + nlx * c2 + nlz * s2;
        this.position.z = v.position.z - nlx * s2 + nlz * c2;
      }
    }
  }

  tryFire(cam) {
    if (this.dead || this.vehicle) return;
    const w = this.weapon;
    if (w.reloading > 0) return;

    if (w.isMelee) {
      if (w.cooldown > 0 || this.meleeTimer >= 0) return;
      w.cooldown = w.def.cooldown;
      this.meleeTimer = 0;
      this.meleeHitDone = false;
      this.game.audio.swing();
      return;
    }

    if (w.cooldown > 0) return;
    if (w.ammo <= 0) {
      this.game.audio.dryFire();
      w.cooldown = 0.35;
      this.game.hud.toast('Нет патронов — R для перезарядки', 'bad');
      return;
    }
    if (!w.fire()) return;

    this.recoil = w.def.kick;
    this.fireCooldown = w.def.rate;
    cam.pitch = clamp(cam.pitch + w.def.kick * 0.018, -1.05, 0.5);
    this.game.effects.addShake(w.def.kick * 0.35);
    this.game.audio.gunshot(w.id);
    this.game.npcManager.alert(this.position.x, this.position.z, 34);
    this.game.onGunshot(this);

    const muzzle = new THREE.Vector3();
    w.worldMuzzle(muzzle);

    const camera = this.game.camera;
    const targets = this.game.getShotTargets();
    const range = w.def.range ?? 90;
    let anyHit = false;

    // Прицеливаемся ИМЕННО лучом перекрестия: камера висит сзади и выше,
    // поэтому cam.forward() уводит пули выше/в сторону от центра экрана.
    const aimRay = (this._aimRay ??= new THREE.Raycaster());
    aimRay.camera = camera;
    aimRay.near = 0.05;
    aimRay.far = range;
    aimRay.setFromCamera(SCREEN_CENTER, camera);

    const camRay = (this._camRay ??= new THREE.Raycaster());
    camRay.camera = camera;
    const shotRay = (this._shotRay ??= new THREE.Raycaster());
    shotRay.camera = camera;

    for (let p = 0; p < (w.def.pellets ?? 1); p++) {
      const dir = aimRay.ray.direction.clone();
      const spread = w.def.spread ?? 0.004;
      dir.x += rand(-spread, spread);
      dir.y += rand(-spread, spread);
      dir.z += rand(-spread, spread);
      dir.normalize();

      // 1. куда смотрит перекрестие
      camRay.set(camera.position.clone(), dir);
      camRay.near = 0.05;
      camRay.far = range;
      const aimHits = camRay.intersectObjects(targets, true);
      const aimPoint = aimHits.length
        ? aimHits[0].point.clone()
        : camera.position.clone().addScaledVector(dir, range);

      // 2. стреляем от дула к точке прицела, чтобы стены между игроком и целью работали
      const shotDir = aimPoint.clone().sub(muzzle);
      const shotLen = shotDir.length();
      if (shotLen < 0.01) continue;
      shotDir.divideScalar(shotLen);
      shotRay.set(muzzle.clone(), shotDir);
      shotRay.near = 0.05;
      shotRay.far = shotLen + 0.8;
      const hits = shotRay.intersectObjects(targets, true);

      let end = aimPoint.clone();
      if (hits.length) {
        const h = hits[0];
        end = h.point.clone();
        const npc = findUser(h.object, 'npc');
        if (npc && npc.alive) {
          const head = findPart(h.object, 'head');
          const dist = h.distance;
          let dmg = w.def.damage;
          if (w.id === 'shotgun') dmg *= clamp(1 - dist / 55, 0.35, 1);
          const killed = npc.takeDamage(dmg, shotDir, head, this);
          this.game.effects.bloodBurst(h.point, shotDir, head ? 14 : 8);
          this.game.hud.hitmarker(killed);
          this.game.hud.hitSound(head);
          if (head) this.game.hud.toast('В голову!', 'good');
          anyHit = true;
        } else {
          const veh = findUser(h.object, 'vehicle');
          if (veh) {
            this.game.effects.impact(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0), 'metal');
            if (Math.random() < 0.35) veh.health -= 3;
          } else {
            const weak = findWeak(h.object);
            const kind = h.object === this.world.groundMesh ? 'dirt' : 'wall';
            if (weak) {
              this.game.destruction.hit(weak, w.def.damage, h.point, shotDir);
            } else {
              this.game.effects.impact(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0), kind);
              if (Math.random() < 0.7) this.game.effects.spawnDecal(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0));
              this.game.audio.impact();
            }
          }
        }
      }
      this.game.effects.tracer(muzzle, end, w.id === 'shotgun' ? 0xffbb70 : 0xffd9a0);
    }

    if (!anyHit && w.id === 'shotgun') {
      // shotgun thump
    }
    this.game.hud.flashCrosshair();
  }

  performMeleeHit() {
    const w = this.weapon;
    const range = w.def.range ?? 2.4;
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let hitAny = false;
    for (const npc of this.game.npcManager.npcs) {
      if (npc.isDead) continue;
      const dx = npc.position.x - this.position.x;
      const dz = npc.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d > range) continue;
      const dot = (dx / (d || 1)) * forward.x + (dz / (d || 1)) * forward.z;
      if (dot < 0.45) continue;
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      npc.takeDamage(w.def.damage, dir, false, this);
      npc.staggerVel.set(dir.x * 4, 0, dir.z * 4);
      this.game.effects.bloodBurst(new THREE.Vector3(npc.position.x, 1.2, npc.position.z), dir, 5);
      hitAny = true;
      this.game.hud.hitmarker(false);
    }
    // ближний бой ломает заборы, ящики, лавки
    const heavy = w.id === 'axe' ? 2.2 : w.id === 'baton' ? 1.2 : 0.7;
    const broke = this.game.destruction?.meleeSweep(this.position, this.yaw, range, w.def.damage * heavy);
    if (hitAny || broke) {
      this.game.audio.meleeHit();
      this.game.effects.addShake(0.3);
    } else {
      this.game.audio.swing();
    }
  }

  enterVehicle(vehicle) {
    if (this.vehicle || this.dead) return;
    this.vehicle = vehicle;
    vehicle.occupied = true;
    this.aiming = false;
    this.rig.root.visible = false;
    this.weapons.forEach((w) => { w.group.visible = false; });
    this.game.audio.doorOpen();
    this.game.hud.toast('Автомобиль — W/S газ, A/D руль, Пробел тормоз');
  }

  exitVehicle() {
    if (!this.vehicle) return;
    const v = this.vehicle;
    const side = new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
    const pos = { x: v.position.x + side.x * 2.2, z: v.position.z + side.z * 2.2 };
    resolveCircle(pos, 0.36, this.world.colliders, 0.1, 1.7);
    this.position.set(pos.x, 0, pos.z);
    this.yaw = v.yaw + Math.PI / 2;
    this.targetYaw = this.yaw;
    this.vehicle = null;
    v.occupied = false;
    this.rig.root.visible = true;
    this.weapon.group.visible = true;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    this.game.audio.doorOpen();
  }
}

function findUser(obj, key) {
  let o = obj;
  while (o) {
    if (o.userData && o.userData[key] !== undefined) return o.userData[key];
    o = o.parent;
  }
  return null;
}

function findWeak(obj) {
  let o = obj;
  while (o) {
    if (o.userData && o.userData.weak) return o.userData.weak;
    o = o.parent;
  }
  return null;
}

function findPart(obj, part) {
  let o = obj;
  while (o) {
    if (o.userData && o.userData.part === part) return true;
    o = o.parent;
  }
  return false;
}
