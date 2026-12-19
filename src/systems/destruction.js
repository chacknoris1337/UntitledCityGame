import * as THREE from 'three';
import { rand } from '../core/utils.js';

const DEBRIS_GEO = new THREE.BoxGeometry(1, 1, 1);

/**
 * Разрушаемость мира: заборы, почтовые ящики, лавки, урны, бочки, ящики.
 * Каждый объект держит HP, при нуле разлетается обломками и перестаёт
 * быть препятствием (коллайдеры отключаются).
 */
export class Destruction {
  constructor(game) {
    this.game = game;
    this.debris = [];
    this.maxDebris = 140;
    this.mats = new Map();
    this.pool = [];
    this.scene = game.scene;
  }

  mat(color) {
    if (!this.mats.has(color)) {
      this.mats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.1 }));
    }
    return this.mats.get(color);
  }

  get list() { return this.game.world.destructibles ?? []; }

  hit(entry, amount, point, dir) {
    if (!entry || entry.broken) return false;
    const real = amount * (entry.info.kind === 'fence' ? 0.8 : 1);
    entry.hp -= real;
    const game = this.game;
    if (point) {
      const n = dir ? dir.clone().negate() : new THREE.Vector3(0, 1, 0);
      game.effects.impact(point, n, entry.info.kind === 'fence' ? 'wood' : 'wall');
      this.splinter(point, entry.info.debris, 2);
    }
    if (entry.hp <= 0) {
      this.break(entry, point, dir);
      return true;
    }
    return false;
  }

  break(entry, point, dir) {
    const game = this.game;
    entry.broken = true;
    entry.hp = 0;
    for (const c of entry.colliders) {
      c.disabled = true;
      c.maxY = -60;
      c.minY = -60;
    }
    entry.obj.visible = false;
    const b = entry.box;
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const cy = Math.min(1.2, (b.min.y + b.max.y) / 2);
    this.explode(new THREE.Vector3(cx, cy, cz), entry.info);
    game.audio.crash?.();
    game.effects.addShake(0.18);
    if (entry.info.kind === 'fence') game.hud?.toast('Забор разлетелся в щепки');
    else if (entry.info.kind === 'mailbox') game.hud?.toast('Почтовый ящик вдребезги');
  }

  splinter(point, color, count = 3) {
    for (let i = 0; i < count; i++) {
      this.spawn(new THREE.Vector3(point.x, point.y, point.z), color, rand(0.03, 0.07), rand(2.5, 5));
    }
  }

  explode(pos, info) {
    const count = info.pieces ?? 10;
    for (let i = 0; i < count; i++) {
      const p = pos.clone();
      p.x += rand(-0.5, 0.5);
      p.y += rand(0, 1.1);
      p.z += rand(-0.5, 0.5);
      this.spawn(p, info.debris, rand(0.09, 0.26), rand(2.2, 6.5));
    }
    // пыль
    this.game.effects.dustBurst?.(pos, 10);
  }

  spawn(pos, color, size, speed) {
    if (this.debris.length >= this.maxDebris) {
      const oldest = this.debris.shift();
      if (oldest) {
        oldest.mesh.visible = false;
        this.pool.push(oldest.mesh);
      }
    }
    let mesh = this.pool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(DEBRIS_GEO, this.mat(color));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    } else {
      mesh.material = this.mat(color);
    }
    mesh.visible = true;
    mesh.scale.set(size, size * rand(0.4, 1), size);
    mesh.position.copy(pos);
    mesh.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    const a = rand(0, Math.PI * 2);
    this.debris.push({
      mesh,
      vx: Math.cos(a) * speed * rand(0.4, 1),
      vy: rand(1.5, 5.2),
      vz: Math.sin(a) * speed * rand(0.4, 1),
      spin: rand(-9, 9),
      life: rand(4.5, 8),
      grounded: false,
    });
  }

  update(dt) {
    if (!this.debris.length) return;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        d.mesh.visible = false;
        this.pool.push(d.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      if (!d.grounded) {
        d.vy -= 15 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += d.spin * dt;
        d.mesh.rotation.z += d.spin * 0.7 * dt;
        if (d.mesh.position.y < 0.05) {
          d.mesh.position.y = 0.05;
          d.grounded = true;
          d.vx *= 0.3;
          d.vz *= 0.3;
        }
      } else if (d.mesh.position.y > 0.06) {
        d.mesh.position.y = 0.05;
      }
      if (d.life < 1.2) {
        const s = d.mesh.scale.x * (1 - dt * 0.6);
        d.mesh.scale.setScalar(Math.max(0.01, s));
      }
    }
  }

  /** Урон по разрушаемым объектам вокруг точки (удар битой/топором). */
  meleeSweep(pos, yaw, range, damage) {
    let hits = 0;
    for (const e of this.list) {
      if (e.broken) continue;
      const b = e.box;
      const cx = (b.min.x + b.max.x) / 2;
      const cz = (b.min.z + b.max.z) / 2;
      const dx = cx - pos.x;
      const dz = cz - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range + Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2) continue;
      const dot = d < 0.01 ? 1 : (dx / d) * Math.sin(yaw) + (dz / d) * Math.cos(yaw);
      if (dot < 0.2) continue;
      const point = new THREE.Vector3(pos.x + (dx || 0.3), 1.0, pos.z + (dz || 0.3));
      this.hit(e, damage, point, new THREE.Vector3(dx, 0, dz).normalize());
      hits++;
      if (hits >= 3) break;
    }
    return hits;
  }
}
