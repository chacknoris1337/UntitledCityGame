import * as THREE from 'three';
import { softDotTexture, bulletHoleTexture } from '../world/materials.js';
import { rand } from '../core/utils.js';

class PointPool {
  constructor(scene, opts) {
    this.max = opts.max ?? 400;
    this.items = [];
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: opts.size ?? 0.14,
      map: softDotTexture(),
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      sizeAttenuation: true,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      opacity: opts.opacity ?? 0.95,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
    this.gravity = opts.gravity ?? -9;
    this.drag = opts.drag ?? 1.6;
    this.baseColor = new THREE.Color(opts.color ?? 0xffffff);
  }

  emit(pos, vel, opts = {}) {
    if (this.items.length >= this.max) this.items.shift();
    const c = new THREE.Color(opts.color ?? this.baseColor);
    this.items.push({
      x: pos.x, y: pos.y, z: pos.z,
      vx: vel.x, vy: vel.y, vz: vel.z,
      life: opts.life ?? 0.8,
      maxLife: opts.life ?? 0.8,
      r: c.r, g: c.g, b: c.b,
      size: opts.size ?? 1,
    });
  }

  update(dt) {
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      p.vy += this.gravity * dt;
      const d = Math.exp(-this.drag * dt);
      p.vx *= d; p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.03) {
        p.y = 0.03;
        p.vy *= -0.25;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const fade = Math.min(1, p.life / (p.maxLife * 0.6));
      this.positions[n * 3] = p.x;
      this.positions[n * 3 + 1] = p.y;
      this.positions[n * 3 + 2] = p.z;
      this.colors[n * 3] = p.r * fade;
      this.colors[n * 3 + 1] = p.g * fade;
      this.colors[n * 3 + 2] = p.b * fade;
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.blood = new PointPool(scene, { max: 260, color: 0x8a1c14, size: 0.13, gravity: -13, drag: 1.2, opacity: 0.95 });
    this.sparks = new PointPool(scene, { max: 220, color: 0xffcf80, size: 0.07, gravity: -11, drag: 0.6, additive: true });
    this.dust = new PointPool(scene, { max: 240, color: 0xb7a98d, size: 0.16, gravity: -4, drag: 2.2, opacity: 0.55 });

    // tracers
    this.tracers = [];
    const tGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 5, 1, true);
    const tMat = new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(tGeo, tMat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }
    this.tracerCursor = 0;

    // bullet decals
    this.decalMat = new THREE.MeshBasicMaterial({
      map: bulletHoleTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4,
    });
    this.decals = [];
    this.decalGeo = new THREE.PlaneGeometry(0.26, 0.26);
    this.decalCursor = 0;
    for (let i = 0; i < 48; i++) {
      const d = new THREE.Mesh(this.decalGeo, this.decalMat);
      d.visible = false;
      d.renderOrder = 2;
      scene.add(d);
      this.decals.push(d);
    }

    // muzzle smoke ring? keep simple
    this.shake = 0;
  }

  addShake(amount) {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  bloodBurst(pos, dir, amount = 10) {
    for (let i = 0; i < amount; i++) {
      const v = new THREE.Vector3(
        dir.x * rand(0.4, 2.4) + rand(-1.4, 1.4),
        rand(0.2, 2.6),
        dir.z * rand(0.4, 2.4) + rand(-1.4, 1.4)
      );
      this.blood.emit(pos, v, { life: rand(0.35, 0.9), color: i % 3 === 0 ? 0x5c0f0a : 0x8f1d12 });
    }
  }

  impact(pos, normal, kind = 'wall') {
    if (kind === 'flesh') return;
    const sparks = kind === 'metal' ? 9 : 3;
    for (let i = 0; i < sparks; i++) {
      const v = new THREE.Vector3(normal.x * rand(0.6, 3), normal.y * rand(0.6, 3) + rand(0.3, 2.2), normal.z * rand(0.6, 3));
      this.sparks.emit(pos, v, { life: rand(0.12, 0.4), color: 0xffd48a });
    }
    for (let i = 0; i < 6; i++) {
      const v = new THREE.Vector3(normal.x * rand(0.2, 1.4) + rand(-0.5, 0.5), rand(0.2, 1.4), normal.z * rand(0.2, 1.4) + rand(-0.5, 0.5));
      this.dust.emit(pos, v, { life: rand(0.4, 1.1), color: 0xb9ab90 });
    }
    // scorch ring on the surface
    for (let i = 0; i < 4; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.1, 1), rand(-1, 1));
      this.sparks.emit(pos, v, { life: rand(0.06, 0.2), color: 0xfff0c0 });
    }
  }

  spawnDecal(point, normal) {
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    d.visible = true;
    d.position.copy(point).addScaledVector(normal, 0.01);
    const look = point.clone().add(normal);
    d.lookAt(look);
    d.rotateZ(rand(0, 6.28));
    const s = rand(0.6, 1.25);
    d.scale.set(s, s, s);
    d.userData.life = 40;
  }

  tracer(from, to, color = 0xffd9a0) {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.1) return;
    t.mesh.visible = true;
    t.mesh.position.copy(from).addScaledVector(dir, 0.5);
    t.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    t.mesh.scale.set(1, len, 1);
    t.mesh.material = t.mesh.material.clone();
    t.mesh.material.color.set(color);
    t.mesh.material.opacity = 0.9;
    t.life = 0.07;
  }

  update(dt) {
    this.blood.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    for (const t of this.tracers) {
      if (!t.mesh.visible) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
      } else {
        t.mesh.material.opacity = Math.max(0, t.life / 0.07) * 0.9;
      }
    }
    for (const d of this.decals) {
      if (!d.visible) continue;
      d.userData.life -= dt;
      if (d.userData.life <= 0) d.visible = false;
    }
    this.shake = Math.max(0, this.shake - dt * 3.2);
  }
}
