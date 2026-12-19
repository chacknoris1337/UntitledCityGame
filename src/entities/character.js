import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, damp, lerp, mat, rand, pick, makeRng } from '../core/utils.js';

const SKIN_TONES = ['#e8b98e', '#d9a273', '#c08b5c', '#a06b45', '#7d4f31', '#5a3624', '#eec9a6', '#b97e55'];
const HAIR_COLORS = ['#2b2119', '#4a3524', '#6a4b2c', '#a87c46', '#d6c09a', '#8a8a86', '#3a2a1e', '#1c1a18'];
const SHIRT_COLORS = ['#8e4a3a', '#4b5c6b', '#6f7d55', '#c2b49a', '#8f8577', '#3f5348', '#a83f3a', '#d8cfb8', '#5c4a6b', '#7a5a3a', '#2f3d4a'];
const PANTS_COLORS = ['#3d4a5c', '#5a4632', '#2f3a2c', '#6b6152', '#39414a', '#7a6a4a', '#4a3c2e'];
const SHOE_COLORS = ['#2a241d', '#3c2c20', '#463a2a', '#242422', '#6a5a44'];
const HAT_TYPES = ['cap', 'cowboy', 'beanie', 'none', 'none', 'cap'];
const HAT_COLORS = ['#7a3a2f', '#3f4a3a', '#2d3a4a', '#6b5a3a', '#c4b89e', '#33322c'];

function roundedBox(w, h, d, r = 0.06, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, r);
}

export class Humanoid {
  constructor(cfg = {}) {
    const rng = makeRng(cfg.seed ?? Math.floor(Math.random() * 1e6));
    this.cfg = cfg;
    this.skin = cfg.skin ?? rng.pick(SKIN_TONES);
    this.shirt = cfg.shirt ?? rng.pick(SHIRT_COLORS);
    this.pants = cfg.pants ?? rng.pick(PANTS_COLORS);
    this.shoes = cfg.shoes ?? rng.pick(SHOE_COLORS);
    this.hair = cfg.hair ?? rng.pick(HAIR_COLORS);
    this.female = cfg.female ?? rng.chance(0.42);
    this.hat = cfg.hat ?? (cfg.bandit ? rng.pick(['cowboy', 'beanie', 'cap']) : rng.pick(HAT_TYPES));
    this.hatColor = cfg.hatColor ?? rng.pick(HAT_COLORS);
    this.beard = cfg.beard ?? (!this.female && rng.chance(0.22));
    this.longSleeves = cfg.longSleeves ?? rng.chance(0.6);
    this.backpack = cfg.backpack ?? rng.chance(0.18);
    this.scale = cfg.scale ?? rng.range(0.92, 1.06);
    this.bandit = !!cfg.bandit;
    this.jacket = cfg.jacket ?? null;
    this.tee = cfg.tee ?? null;
    this.shades = !!cfg.shades;

    const skinMat = mat(this.skin, { roughness: 0.72 });
    const shirtMat = mat(this.shirt, { roughness: 0.88 });
    const pantsMat = mat(this.pants, { roughness: 0.9 });
    const shoeMat = mat(this.shoes, { roughness: 0.7 });
    const hairMat = mat(this.hair, { roughness: 0.85 });
    const hatMat = mat(this.hatColor, { roughness: 0.82 });
    const jacketMat = this.jacket ? mat(this.jacket, { roughness: 0.82 }) : shirtMat;
    const teeMat = this.tee ? mat(this.tee, { roughness: 0.9 }) : shirtMat;
    this.outerMat = jacketMat;

    this.root = new THREE.Group();          // feet at origin, faces +Z
    this.body = new THREE.Group();          // used for falling / lean
    this.root.add(this.body);

    const hips = new THREE.Group();
    hips.position.y = 0.9;
    this.body.add(hips);
    this.hips = hips;
    this.scaleRoot = new THREE.Group();
    this.scaleRoot.scale.setScalar(this.scale);
    this.body.remove(hips);
    this.scaleRoot.add(hips);
    this.body.add(this.scaleRoot);

    // pelvis & belt
    const pelvis = new THREE.Mesh(roundedBox(this.female ? 0.34 : 0.37, 0.26, 0.27, 0.06), pantsMat);
    pelvis.position.y = 0.02;
    pelvis.castShadow = true;
    pelvis.receiveShadow = true;
    hips.add(pelvis);
    const belt = new THREE.Mesh(roundedBox(this.female ? 0.35 : 0.385, 0.07, 0.285, 0.02), mat('#3a2c20', { roughness: 0.7 }));
    belt.position.y = 0.12;
    belt.castShadow = false;
    hips.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.02), mat('#b99a5a', { metalness: 0.7, roughness: 0.35 }));
    buckle.position.set(0, 0.12, 0.145);
    hips.add(buckle);

    // torso
    const torso = new THREE.Group();
    torso.position.y = 0.1;
    hips.add(torso);
    this.torso = torso;
    const chest = new THREE.Mesh(
      roundedBox(this.female ? 0.4 : 0.45, 0.58, this.female ? 0.26 : 0.3, 0.09, 3),
      jacketMat
    );
    chest.position.y = 0.3;
    chest.castShadow = true;
    chest.receiveShadow = true;
    torso.add(chest);
    // футболка под курткой: видна на груди и полоской снизу
    if (this.tee && this.jacket) {
      // майка видна только в вырезе куртки
      // вырез куртки: майка видна трапецией — шире у ворота, уже к поясу
      const panelGeo = new THREE.CylinderGeometry(0.088, 0.05, 0.42, 4, 1);
      panelGeo.rotateY(Math.PI / 4);
      const panel = new THREE.Mesh(panelGeo, teeMat);
      panel.scale.z = 0.42;
      panel.position.set(0, 0.4, 0.142);
      panel.castShadow = false;
      torso.add(panel);
      const neckTee = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.104, 0.045, 12), teeMat);
      neckTee.position.y = 0.628;
      neckTee.castShadow = false;
      torso.add(neckTee);
      for (const sx of [-1, 1]) {
        const lapel = new THREE.Mesh(roundedBox(0.115, 0.44, 0.045, 0.018), jacketMat);
        lapel.position.set(sx * 0.145, 0.36, 0.128);
        lapel.rotation.z = sx * 0.16;
        lapel.castShadow = false;
        torso.add(lapel);
      }
      // воротник куртки
      const jCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.135, 0.06, 12), jacketMat);
      jCollar.position.y = 0.6;
      jCollar.castShadow = false;
      torso.add(jCollar);
    }
    // shirt hem
    const hem = new THREE.Mesh(roundedBox(this.female ? 0.41 : 0.46, 0.12, this.female ? 0.27 : 0.31, 0.05), this.jacket ? jacketMat : teeMat);
    hem.position.y = 0.04;
    hem.castShadow = false;
    torso.add(hem);
    // collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.07, 10), this.jacket ? jacketMat : teeMat);
    collar.position.y = 0.62;
    collar.castShadow = false;
    torso.add(collar);
    if (this.bandit) {
      // chest strap for a bandit look
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.02), mat('#4a3a2a', { roughness: 0.9 }));
      strap.position.set(-0.02, 0.3, 0.155);
      strap.rotation.z = 0.28;
      torso.add(strap);
    }
    if (this.backpack) {
      const pack = new THREE.Mesh(roundedBox(0.32, 0.4, 0.2, 0.06), mat(pick(['#4b5a3f', '#6b4a35', '#3d4a55']), { roughness: 0.95 }));
      pack.position.set(0, 0.34, -0.2);
      pack.castShadow = true;
      torso.add(pack);
      for (const sx of [-0.13, 0.13]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.5, 0.02), mat('#2f2a22'));
        strap.position.set(sx, 0.36, 0.16);
        torso.add(strap);
      }
    }

    // neck + head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 10), skinMat);
    neck.position.y = 0.64;
    neck.castShadow = true;
    torso.add(neck);
    const head = new THREE.Group();
    head.position.y = 0.73;
    torso.add(head);
    this.head = head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 14), skinMat);
    skull.scale.set(0.92, 1.08, 1.0);
    skull.castShadow = true;
    skull.receiveShadow = true;
    head.add(skull);
    // jaw / chin
    const jaw = new THREE.Mesh(roundedBox(0.15, 0.1, 0.17, 0.045), skinMat);
    jaw.position.set(0, -0.075, 0.015);
    head.add(jaw);
    // nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.075, 6), skinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, -0.01, 0.125);
    nose.castShadow = false;
    head.add(nose);
    // ears
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.033, 8, 6), skinMat);
      ear.position.set(sx * 0.115, 0.01, 0);
      ear.scale.set(0.6, 1, 0.8);
      head.add(ear);
    }
    // eyes
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), mat('#22201c', { roughness: 0.3 }));
      eye.position.set(sx * 0.043, 0.025, 0.105);
      head.add(eye);
    }
    // солнцезащитные очки
    if (this.shades) {
      const lensMat = mat('#14171b', { roughness: 0.16, metalness: 0.55 });
      const lens = new THREE.Mesh(roundedBox(0.175, 0.05, 0.026, 0.012), lensMat);
      lens.position.set(0, 0.026, 0.114);
      lens.castShadow = false;
      head.add(lens);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.01, 0.01), lensMat);
      bridge.position.set(0, 0.05, 0.108);
      head.add(bridge);
      for (const sx of [-1, 1]) {
        const temple = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.01, 0.1), lensMat);
        temple.position.set(sx * 0.1, 0.032, 0.06);
        head.add(temple);
      }
    }

    // brows
    for (const sx of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.015), hairMat);
      brow.position.set(sx * 0.045, 0.062, 0.108);
      head.add(brow);
    }
    if (this.beard) {
      const beard = new THREE.Mesh(roundedBox(0.16, 0.1, 0.13, 0.04), hairMat);
      beard.position.set(0, -0.095, 0.05);
      head.add(beard);
    }
    // hair
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.131, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.36), hairMat);
    hairCap.scale.set(0.99, 1.02, 1.03);
    hairCap.position.y = 0.016;
    hairCap.rotation.y = 0.3;
    hairCap.castShadow = false;
    head.add(hairCap);
    // затылок
    const nape = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
    nape.scale.set(0.99, 1.03, 1.0);
    nape.rotation.x = 0.5;
    nape.position.set(0, -0.012, -0.03);
    nape.castShadow = false;
    head.add(nape);
    // виски
    for (const sx of [-1, 1]) {
      const templeHair = new THREE.Mesh(roundedBox(0.03, 0.09, 0.1, 0.012), hairMat);
      templeHair.position.set(sx * 0.108, 0.02, -0.015);
      templeHair.castShadow = false;
      head.add(templeHair);
    }
    if (this.female) {
      const backHair = new THREE.Mesh(roundedBox(0.2, 0.3, 0.12, 0.06), hairMat);
      backHair.position.set(0, -0.12, -0.09);
      head.add(backHair);
      const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 4, 8), hairMat);
      pony.position.set(0, -0.28, -0.13);
      pony.rotation.x = -0.25;
      head.add(pony);
    }
    // hat
    if (this.hat !== 'none') {
      if (this.hat === 'cap') {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
        cap.position.y = 0.03;
        cap.scale.set(0.98, 0.82, 1.0);
        cap.castShadow = true;
        head.add(cap);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.13), hatMat);
        brim.position.set(0, 0.048, 0.135);
        head.add(brim);
      } else if (this.hat === 'cowboy') {
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.15, 12), hatMat);
        crown.position.y = 0.13;
        crown.castShadow = true;
        head.add(crown);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.02, 12), hatMat);
        top.position.y = 0.21;
        head.add(top);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.018, 18), hatMat);
        brim.position.y = 0.06;
        brim.castShadow = true;
        head.add(brim);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.121, 0.121, 0.035, 12), mat('#3a2c20'));
        band.position.y = 0.09;
        head.add(band);
      } else if (this.hat === 'beanie') {
        const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.134, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hatMat);
        beanie.position.y = 0.02;
        head.add(beanie);
        const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.05, 14), hatMat);
        fold.position.y = 0.045;
        head.add(fold);
      }
    }

    // arms
    this.shoulderL = this.makeArm(-1, skinMat, shirtMat, rng);
    this.shoulderR = this.makeArm(1, skinMat, shirtMat, rng);

    // legs
    this.hipL = this.makeLeg(-1, skinMat, pantsMat, shoeMat);
    this.hipR = this.makeLeg(1, skinMat, pantsMat, shoeMat);

    // weapon mount on the right hand
    this.weaponMount = new THREE.Group();
    this.weaponMount.quaternion.setFromAxisAngle(
      new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2), Math.PI
    );
    this.handR.add(this.weaponMount);

    // animation state
    this.phase = Math.random() * 6.28;
    this.time = Math.random() * 10;
    this.aimBlend = 0;
    this.crouchBlend = 0;
    this.moveBlend = 0;
    this.deadBlend = 0;
    this.meleeT = -1;
    this.recoil = 0;
    this.hitT = 0;
    this.weapon = null;
  }

  makeArm(side, skinMat, shirtMat, rng) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (this.female ? 0.235 : 0.265), 0.54, 0);
    this.torso.add(shoulder);
    const outer = this.outerMat ?? shirtMat;
    const sleeveMat = this.longSleeves ? outer : skinMat;
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 4, 8), sleeveMat);
    upper.position.y = -0.13;
    upper.castShadow = true;
    shoulder.add(upper);
    // shoulder cap for a tailored look
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), outer);
    cap.position.y = -0.02;
    cap.scale.set(1, 0.9, 1);
    cap.castShadow = false;
    shoulder.add(cap);
    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.053, 0.17, 4, 8), sleeveMat);
    fore.position.y = -0.115;
    fore.castShadow = true;
    elbow.add(fore);
    const hand = new THREE.Group();
    hand.position.y = -0.24;
    elbow.add(hand);
    const palm = new THREE.Mesh(roundedBox(0.075, 0.1, 0.06, 0.025), skinMat);
    palm.position.y = -0.025;
    palm.castShadow = false;
    hand.add(palm);
    if (side === 1) this.handR = hand;
    else this.handL = hand;
    return { shoulder, elbow, hand };
  }

  makeLeg(side, skinMat, pantsMat, shoeMat) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, 0, 0);
    this.hips.add(hip);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.083, 0.24, 4, 8), pantsMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.4;
    hip.add(knee);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.22, 4, 8), pantsMat);
    shin.position.y = -0.18;
    shin.castShadow = true;
    knee.add(shin);
    const ankle = new THREE.Group();
    ankle.position.y = -0.37;
    knee.add(ankle);
    const boot = new THREE.Mesh(roundedBox(0.135, 0.11, 0.28, 0.04), shoeMat);
    boot.position.set(0, -0.055, 0.055);
    boot.castShadow = true;
    ankle.add(boot);
    const toe = new THREE.Mesh(roundedBox(0.125, 0.075, 0.12, 0.03), shoeMat);
    toe.position.set(0, -0.07, 0.17);
    ankle.add(toe);
    return { hip, knee, ankle };
  }

  attachWeapon(weapon) {
    if (this.weapon) this.weaponMount.remove(this.weapon.group);
    this.weapon = weapon;
    if (weapon) {
      weapon.group.scale.setScalar(1.16);
      this.weaponMount.add(weapon.group);
    }
  }

  setDead(dead) {
    this.dead = dead;
  }

  update(dt, s = {}) {
    const mountPose = !!s.mounted;
    this.time += dt;
    this.phase0 = this.phase;
    const speed = s.speed ?? 0;
    const aiming = !!s.aiming;
    const crouch = !!s.crouching;
    const deadTarget = s.dead ? 1 : 0;

    this.aimBlend = damp(this.aimBlend, aiming ? 1 : 0, 12, dt);
    this.crouchBlend = damp(this.crouchBlend, crouch ? 1 : 0, 10, dt);
    this.moveBlend = damp(this.moveBlend, clamp(speed / 4.2, 0, 1), 7, dt);
    this.deadBlend = damp(this.deadBlend, deadTarget, 5.5, dt);
    this.meleeT = s.melee ?? -1;
    this.recoil = damp(this.recoil, 0, 9, dt);

    if (this.deadBlend > 0.985 && s.dead) {
      // settled ragdoll-ish pose
      this.body.rotation.z = damp(this.body.rotation.z, (s.fallSide ?? 1) * 1.45, 4, dt);
      this.body.rotation.x = damp(this.body.rotation.x, 0.12, 4, dt);
      this.body.position.y = damp(this.body.position.y, 0.12, 4, dt);
      this.hips.position.y = damp(this.hips.position.y, 0.86, 4, dt);
      this.torso.rotation.x = 0.05;
      this.shoulderL.shoulder.rotation.z = damp(this.shoulderL.shoulder.rotation.z, -1.3, 4, dt);
      this.shoulderR.shoulder.rotation.z = damp(this.shoulderR.shoulder.rotation.z, 1.2, 4, dt);
      return;
    }

    const movement = this.moveBlend;
    const run = clamp((speed - 3.4) / 3.2, 0, 1);
    const crouchAmt = this.crouchBlend;
    const aim = this.aimBlend;

    if (speed > 0.15) this.phase += dt * (3.0 + speed * 1.45);
    else this.phase += dt * 0.8;

    const swingAmp = (0.22 + 0.5 * movement) * (1 - 0.5 * crouchAmt);
    const legL = Math.sin(this.phase) * swingAmp;
    const legR = Math.sin(this.phase + Math.PI) * swingAmp;

    // --- hips / torso ---
    const targetHipY = 0.9 - 0.25 * crouchAmt + Math.abs(Math.sin(this.phase)) * 0.035 * movement;
    this.hips.position.y = damp(this.hips.position.y, targetHipY, 14, dt);
    this.hips.rotation.y = damp(this.hips.rotation.y, Math.sin(this.phase) * 0.09 * movement, 12, dt);

    let torsoX = 0.04 + 0.1 * movement * run + 0.2 * crouchAmt + Math.sin(this.time * 1.8) * 0.012;
    torsoX -= this.recoil * 0.08;
    if (s.dead) torsoX += 0.4 * this.deadBlend;
    this.torso.rotation.x = damp(this.torso.rotation.x, torsoX, 12, dt);
    const torsoTwist = Math.sin(this.phase) * 0.12 * movement * (1 - aim * 0.7);
    this.torso.rotation.y = damp(this.torso.rotation.y, torsoTwist - (s.melee !== undefined && s.melee >= 0 ? 0.3 : 0), 14, dt);

    // --- legs ---
    const kneeLift = 0.75 + 0.35 * crouchAmt;
    this.hipL.hip.rotation.x = damp(this.hipL.hip.rotation.x, -legL + crouchAmt * 0.55, 16, dt);
    this.hipR.hip.rotation.x = damp(this.hipR.hip.rotation.x, -legR + crouchAmt * 0.55, 16, dt);
    if (mountPose) {
      // посадка верхом: колени вперёд и в стороны
      this.hips.position.y = 0.9;
      for (const [leg, side] of [[this.hipL, -1], [this.hipR, 1]]) {
        leg.hip.rotation.x = damp(leg.hip.rotation.x, -1.32, 14, dt);
        leg.hip.rotation.z = damp(leg.hip.rotation.z, side * 0.48, 14, dt);
        leg.knee.rotation.x = damp(leg.knee.rotation.x, 1.5, 14, dt);
      }
      this.head.rotation.x = damp(this.head.rotation.x, 0.05, 8, dt);
    }
    this.hipL.knee.rotation.x = damp(
      this.hipL.knee.rotation.x,
      Math.max(0, Math.sin(this.phase + 0.9)) * swingAmp * kneeLift * 1.8 + crouchAmt * 1.0,
      16, dt
    );
    this.hipR.knee.rotation.x = damp(
      this.hipR.knee.rotation.x,
      Math.max(0, Math.sin(this.phase + 0.9 + Math.PI)) * swingAmp * kneeLift * 1.8 + crouchAmt * 1.0,
      16, dt
    );
    this.hipL.ankle.rotation.x = damp(this.hipL.ankle.rotation.x, -Math.max(-0.25, legL) * 0.6, 14, dt);
    this.hipR.ankle.rotation.x = damp(this.hipR.ankle.rotation.x, -Math.max(-0.25, legR) * 0.6, 14, dt);

    // --- arms ---
    const swing = Math.sin(this.phase) * 0.45 * movement;
    const shLRestX = swing + 0.02;
    const shRRestX = -swing * 0.4 - 0.3;
    const shLRestZ = 0.06;
    const shRRestZ = -0.07;
    const elbowRestL = -0.16 - 0.25 * movement * run;
    const elbowRestR = -0.85;

    // aim pose targets
    let shLX = lerp(shLRestX, -1.15, aim);
    let shLZ = lerp(shLRestZ, 0.32, aim);
    let elLX = lerp(elbowRestL, -1.0, aim);
    let shRX = lerp(shRRestX, -1.48, aim);
    let shRZ = lerp(shRRestZ, -0.16, aim);
    let elRX = lerp(elbowRestR, -0.2, aim);

    // melee overrides the right arm
    if (this.meleeT >= 0) {
      const t = clamp(this.meleeT, 0, 1);
      const wind = clamp(t / 0.32, 0, 1);
      const strike = clamp((t - 0.32) / 0.4, 0, 1);
      const e = strike * strike;
      shRX = -0.4 - 2.2 * wind + 2.55 * e;
      shRZ = -0.2 - 0.55 * wind + 1.35 * e;
      elRX = -0.2 - 0.8 * wind + 0.55 * e;
      shLX = lerp(shLX, -0.5, 0.5);
    }

    shRX -= this.recoil * 0.28;
    elRX -= this.recoil * 0.1;

    this.shoulderL.shoulder.rotation.x = damp(this.shoulderL.shoulder.rotation.x, shLX, 18, dt);
    this.shoulderL.shoulder.rotation.z = damp(this.shoulderL.shoulder.rotation.z, shLZ, 18, dt);
    this.shoulderL.elbow.rotation.x = damp(this.shoulderL.elbow.rotation.x, elLX, 18, dt);
    this.shoulderR.shoulder.rotation.x = damp(this.shoulderR.shoulder.rotation.x, shRX, this.meleeT >= 0 ? 32 : 18, dt);
    this.shoulderR.shoulder.rotation.z = damp(this.shoulderR.shoulder.rotation.z, shRZ, this.meleeT >= 0 ? 32 : 18, dt);
    this.shoulderR.elbow.rotation.x = damp(this.shoulderR.elbow.rotation.x, elRX, this.meleeT >= 0 ? 32 : 18, dt);

    // --- head ---
    const headYaw = (s.headYaw ?? 0) * (1 - aim * 0.8);
    const headPitch = (s.headPitch ?? 0) - aim * 0.05 + (s.dead ? -0.3 : 0);
    this.head.rotation.y = damp(this.head.rotation.y, clamp(headYaw, -0.8, 0.8), 8, dt);
    this.head.rotation.x = damp(this.head.rotation.x, clamp(headPitch, -0.5, 0.45), 8, dt);

    // death fall
    if (s.dead) {
      this.body.rotation.z = damp(this.body.rotation.z, (s.fallSide ?? 1) * 1.5 * this.deadBlend, 5, dt);
      this.body.position.y = damp(this.body.position.y, -0.02, 5, dt);
    } else {
      this.body.rotation.z = damp(this.body.rotation.z, 0, 8, dt);
      this.body.position.y = damp(this.body.position.y, 0, 8, dt);
    }
  }
}

export function createWeaponMount() {
  return new THREE.Group();
}
