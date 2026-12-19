import * as THREE from 'three';
import { makeKnifeMesh } from '../weapons/weapons.js';

/**
 * Летающие предметы: метательный нож. Летит с лёгкой гравитацией,
 * втыкается в мир или в NPC, после чего его можно подобрать.
 */
export class ProjectileManager {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.ray = new THREE.Raycaster();
    this.ray.camera = game.camera;
  }

  throwKnife(from, dir, def) {
    const mesh = makeKnifeMesh();
    mesh.userData.dynamic = true;
    mesh.scale.setScalar(1.15);
    this.game.scene.add(mesh);
    mesh.position.copy(from);
    const look = from.clone().add(dir);
    mesh.lookAt(look);
    const item = {
      type: 'knife',
      mesh,
      dir: dir.clone().normalize(),
      vel: dir.clone().normalize().multiplyScalar(def.throwSpeed ?? 26),
      damage: def.throwDamage ?? 60,
      state: 'fly',
      life: 0,
      spin: 0,
    };
    this.items.push(item);
    return item;
  }

  update(dt) {
    if (!this.items.length) return;
    const game = this.game;
    const targets = game.getShotTargets ? game.getShotTargets() : [];
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.state !== 'fly') {
        it.life += dt;
        continue;
      }
      it.life += dt;
      it.vel.y -= 6.5 * dt;
      const step = it.vel.clone().multiplyScalar(dt);
      const len = step.length();
      const from = it.mesh.position.clone();
      const to = from.clone().add(step);
      it.spin += dt * 22;
      it.mesh.rotateZ(dt * 16);

      this.ray.set(from, step.clone().normalize());
      this.ray.near = 0;
      this.ray.far = len + 0.12;
      const hits = this.ray.intersectObjects(targets, true);
      if (hits.length) {
        const h = hits[0];
        const npc = findUser(h.object, 'npc');
        if (npc && npc.alive) {
          const killed = npc.takeDamage(it.damage, it.dir, findPart(h.object, 'head'), game.player);
          game.effects.bloodBurst(h.point, it.dir, 8);
          game.hud.hitmarker(killed);
          game.audio.fleshHit();
          this.stick(it, h.point, it.dir.clone().negate());
        } else {
          const veh = findUser(h.object, 'vehicle');
          if (veh) veh.health -= 4;
          game.effects.impact(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0), 'metal');
          game.audio.impact();
          this.stick(it, h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0));
        }
        continue;
      }

      it.mesh.position.copy(to);
      if (it.mesh.position.y <= 0.06) {
        it.mesh.position.y = 0.06;
        const flat = new THREE.Vector3(0, 1, 0);
        this.stick(it, it.mesh.position.clone(), flat);
      } else if (it.life > 4) {
        this.stick(it, it.mesh.position.clone(), new THREE.Vector3(0, 1, 0));
      }
    }
  }

  stick(it, point, normal) {
    it.state = 'stuck';
    it.life = 0;
    it.mesh.position.copy(point);
    if (normal && normal.lengthSq() > 0.01) {
      const n = normal.clone().normalize();
      const up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), n, up);
      it.mesh.quaternion.setFromRotationMatrix(m);
      it.mesh.rotateX(Math.PI / 2);
      it.mesh.position.addScaledVector(n, 0.06);
    }
  }

  /** Ближайший воткнутый нож. */
  nearestKnife(pos, maxDist = 2.2) {
    let best = null;
    let bestD = maxDist;
    for (const it of this.items) {
      if (it.state !== 'stuck') continue;
      const d = Math.hypot(it.mesh.position.x - pos.x, it.mesh.position.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  take(item) {
    const idx = this.items.indexOf(item);
    if (idx >= 0) this.items.splice(idx, 1);
    this.game.scene.remove(item.mesh);
    item.mesh.traverse?.((o) => { if (o.isMesh) o.geometry?.dispose?.(); });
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

function findPart(obj, part) {
  let o = obj;
  while (o) {
    if (o.userData && o.userData.part === part) return true;
    o = o.parent;
  }
  return false;
}
