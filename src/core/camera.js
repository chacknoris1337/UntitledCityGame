import * as THREE from 'three';
import { clamp, damp, lerp } from './utils.js';

export class ThirdPersonCamera {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.yaw = 0;
    this.pitch = -0.16;
    this.sensitivity = 0.0023;
    this.distance = 4.6;
    this.currentDistance = 4.6;
    this.shoulder = 0.62;
    this.focus = new THREE.Vector3();
    this.smoothFocus = new THREE.Vector3();
    this.first = true;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 30;
    this.tmpDir = new THREE.Vector3();
    this.tmpPos = new THREE.Vector3();
    this.aiming = false;
    this.vehicle = false;
    this.shakeOffset = new THREE.Vector3();
    this.fov = 62;
    this.bobPhase = 0;
  }

  addLook(dx, dy) {
    this.yaw -= dx * this.sensitivity;
    this.pitch = clamp(this.pitch - dy * this.sensitivity, this.vehicle ? -0.55 : -1.05, this.vehicle ? 0.35 : 0.5);
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  forward(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  right(out = new THREE.Vector3()) {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  update(dt, player, effects) {
    const vehicle = player.vehicle;
    this.vehicle = !!vehicle;
    this.aiming = !!player.aiming;

    const speed = player.horizontalSpeed ?? 0;
    this.bobPhase += dt * (speed * 1.5);
    const bobAmt = clamp(speed / 6.5, 0, 1) * 0.035;

    let height = 1.5;
    let shoulder = this.shoulder;
    let dist = 4.45;
    if (this.aiming) {
      height = 1.55;
      shoulder = 0.93;
      dist = 2.3;
    }
    if (player.crouching) height -= 0.26;
    if (vehicle) {
      height = 2.05;
      shoulder = 0.2;
      dist = 7.4;
    }
    this.distance = damp(this.distance, dist, 8, dt);

    const fwd = this.forward(this.tmpDir);
    const right = this.right(new THREE.Vector3());

    const focus = this.focus;
    if (vehicle) {
      focus.copy(vehicle.group.position);
      focus.y = 1.5;
      focus.addScaledVector(fwd, 2.2);
    } else {
      focus.copy(player.position);
      focus.y += height + Math.sin(this.bobPhase * 2) * bobAmt;
      focus.addScaledVector(right, shoulder);
    }

    if (this.first) {
      this.smoothFocus.copy(focus);
      this.first = false;
    } else {
      const k = vehicle ? 7 : 16;
      this.smoothFocus.x = damp(this.smoothFocus.x, focus.x, k, dt);
      this.smoothFocus.y = damp(this.smoothFocus.y, focus.y, k, dt);
      this.smoothFocus.z = damp(this.smoothFocus.z, focus.z, k, dt);
    }

    // desired camera position behind the smoothed focus
    const camPos = this.tmpPos.copy(this.smoothFocus).addScaledVector(fwd, -this.distance);
    camPos.y += this.aiming ? 0.12 : 0.28;

    // collide with world geometry
    let allowed = this.distance;
    if (this.world) {
      const blockers = this.world.cameraBlockers();
      const origin = this.smoothFocus.clone();
      const dir = camPos.clone().sub(origin);
      const len = dir.length();
      if (len > 0.001) {
        dir.normalize();
        this.raycaster.set(origin, dir);
        this.raycaster.far = len + 0.3;
        const hits = this.raycaster.intersectObjects(blockers, false);
        if (hits.length) {
          const d = hits[0].distance - 0.28;
          allowed = Math.min(allowed, Math.max(0.65, d));
        }
      }
    }
    this.currentDistance = damp(this.currentDistance, allowed, 18, dt);
    camPos.copy(this.smoothFocus).addScaledVector(fwd, -this.currentDistance);
    camPos.y += this.aiming ? 0.1 : 0.26;
    camPos.addScaledVector(right, this.aiming ? 0.34 : 0.12);
    if (camPos.y < 0.45) camPos.y = 0.45;

    // shake
    if (effects && effects.shake > 0) {
      const s = effects.shake;
      this.shakeOffset.set(
        (Math.random() - 0.5) * s * 0.14,
        (Math.random() - 0.5) * s * 0.14,
        (Math.random() - 0.5) * s * 0.14
      );
      camPos.add(this.shakeOffset);
    }

    this.camera.position.copy(camPos);
    const look = this.smoothFocus.clone().addScaledVector(fwd, 3);
    if (effects && effects.shake > 0) {
      look.x += (Math.random() - 0.5) * effects.shake * 0.06;
      look.y += (Math.random() - 0.5) * effects.shake * 0.06;
    }
    this.camera.lookAt(look);
    this.camera.rotation.z += Math.sin(this.bobPhase) * 0.004 * clamp(speed / 6, 0, 1);

    const targetFov = vehicle ? 66 : this.aiming ? 52 : 62;
    this.fov = damp(this.fov, targetFov, 8, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
