import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mat } from '../core/utils.js';

const HOOF = new THREE.MeshStandardMaterial({ color: 0x24211c, roughness: 0.9 });
const MANE = new THREE.MeshStandardMaterial({ color: 0x2b221a, roughness: 0.95 });
const SADDLE = new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.75 });
const BLANKET = new THREE.MeshStandardMaterial({ color: 0x2f4a6b, roughness: 0.9 });

function rb(w, h, d, r = 0.04) {
  return new RoundedBoxGeometry(w, h, d, 2, r);
}

/**
 * Лошадь с всадником-полицейским: тело, голова, грива, седло,
 * четыре ноги с анимацией шага. Всадник добавляется снаружи
 * (в точку saddle), чтобы использовать обычный NPC-риг.
 */
export function buildHorse(color = '#5a3d2b') {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const coatDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.8), roughness: 0.75 });

  // корпус
  const body = new THREE.Mesh(rb(0.72, 0.86, 1.85, 0.22), coat);
  body.position.set(0, 1.32, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // грудь и круп
  const chest = new THREE.Mesh(rb(0.74, 0.78, 0.6, 0.2), coat);
  chest.position.set(0, 1.36, 0.86);
  chest.castShadow = true;
  g.add(chest);
  const rump = new THREE.Mesh(rb(0.76, 0.8, 0.62, 0.22), coat);
  rump.position.set(0, 1.36, -0.8);
  rump.castShadow = true;
  g.add(rump);

  // шея
  const neck = new THREE.Group();
  neck.position.set(0, 1.62, 0.98);
  neck.rotation.x = -0.52;
  const neckMesh = new THREE.Mesh(rb(0.34, 0.72, 0.4, 0.14), coat);
  neckMesh.position.y = 0.3;
  neckMesh.castShadow = true;
  neck.add(neckMesh);
  // грива
  for (let i = 0; i < 6; i++) {
    const hair = new THREE.Mesh(rb(0.1, 0.16, 0.3, 0.04), MANE);
    hair.position.set(0, 0.1 + i * 0.13, -0.16);
    neck.add(hair);
  }
  // голова
  const headG = new THREE.Group();
  headG.position.set(0, 0.66, 0.04);
  headG.rotation.x = 0.55;
  const head = new THREE.Mesh(rb(0.26, 0.32, 0.62, 0.12), coat);
  head.position.z = 0.18;
  head.castShadow = true;
  headG.add(head);
  const muzzle = new THREE.Mesh(rb(0.2, 0.22, 0.24, 0.08), coatDark);
  muzzle.position.set(0, -0.04, 0.52);
  headG.add(muzzle);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 5), coat);
    ear.position.set(sx * 0.09, 0.18, 0.02);
    ear.castShadow = false;
    headG.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), HOOF);
    eye.position.set(sx * 0.12, 0.05, 0.16);
    headG.add(eye);
  }
  // уздечка
  headG.add(new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 4, 10), SADDLE));
  headG.children[headG.children.length - 1].position.set(0, 0.02, 0.3);
  headG.children[headG.children.length - 1].rotation.x = Math.PI / 2;
  neck.add(headG);
  g.add(neck);

  // седло + попона
  const saddle = new THREE.Group();
  saddle.position.set(0, 1.78, -0.05);
  const blanket = new THREE.Mesh(rb(0.8, 0.06, 0.9, 0.04), BLANKET);
  blanket.receiveShadow = true;
  saddle.add(blanket);
  const seat = new THREE.Mesh(rb(0.5, 0.18, 0.62, 0.1), SADDLE);
  seat.position.y = 0.12;
  seat.castShadow = true;
  saddle.add(seat);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.16, 8), SADDLE);
  horn.position.set(0, 0.24, 0.28);
  saddle.add(horn);
  for (const sx of [-1, 1]) {
    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 4, 8), HOOF);
    stirrup.position.set(sx * 0.4, -0.18, 0.02);
    stirrup.rotation.y = Math.PI / 2;
    saddle.add(stirrup);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.05), SADDLE);
    strap.position.set(sx * 0.36, -0.02, 0.02);
    saddle.add(strap);
  }
  g.add(saddle);

  // хвост
  const tail = new THREE.Group();
  tail.position.set(0, 1.62, -1.08);
  tail.rotation.x = 0.4;
  for (let i = 0; i < 5; i++) {
    const hair = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.34, 3, 6), MANE);
    hair.position.set((i - 2) * 0.045, -0.16 - i * 0.04, -0.03);
    hair.rotation.x = 0.12 * (i - 2);
    hair.castShadow = true;
    tail.add(hair);
  }
  g.add(tail);

  // ноги
  const legs = [];
  const legDefs = [
    [-0.28, 0.72, 1], [0.28, 0.72, -1],
    [-0.28, -0.78, 1], [0.28, -0.78, -1],
  ];
  for (const [lx, lz, phase] of legDefs) {
    const hip = new THREE.Group();
    hip.position.set(lx, 1.16, lz);
    const upper = new THREE.Mesh(rb(0.19, 0.66, 0.24, 0.08), coat);
    upper.position.y = -0.28;
    upper.castShadow = true;
    hip.add(upper);
    const knee = new THREE.Group();
    knee.position.y = -0.58;
    const lower = new THREE.Mesh(rb(0.13, 0.56, 0.16, 0.06), coatDark);
    lower.position.y = -0.26;
    lower.castShadow = true;
    knee.add(lower);
    const hoof = new THREE.Mesh(rb(0.16, 0.12, 0.22, 0.04), HOOF);
    hoof.position.set(0, -0.56, 0.02);
    knee.add(hoof);
    hip.add(knee);
    g.add(hip);
    legs.push({ hip, knee, phase });
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  return {
    group: g,
    legs,
    neck,
    tail,
    saddleMount: saddle,
    /** Анимация: speed 0..1, phase — накопленное время. */
    animate(t, speed, dt) {
      const amp = Math.min(1, speed) * 0.5;
      for (const l of legs) {
        const ph = t * 7 + (l.phase > 0 ? 0 : Math.PI) + (l.phase > 0 ? 0 : 0);
        l.hip.rotation.x = Math.sin(ph) * amp;
        l.knee.rotation.x = Math.max(0, Math.cos(ph)) * amp * 0.9;
      }
      neck.rotation.x = -0.52 + Math.sin(t * 5) * 0.05 * Math.min(1, speed);
      tail.rotation.z = Math.sin(t * 2.4) * 0.12;
    },
  };
}
