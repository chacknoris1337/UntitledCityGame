import * as THREE from 'three';

const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

/**
 * Проигрыватель катсцен.
 *
 * Катсцена — это массив «кадров»:
 *   { dur: 3.4, cam: [x, y, z], look: [x, y, z], speaker: 'Дэнни', line: '...' }
 *
 * Во время проигрывания игрок не управляет героем, камера ведётся по кадрам,
 * HUD прячется, сверху и снизу выезжают «шторки», внизу идут субтитры.
 * Пробел — пропустить.
 */
export class Cutscene {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.shots = [];
    this.index = -1;
    this.t = 0;
    this.onDone = null;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.fromPos = new THREE.Vector3();
    this.fromLook = new THREE.Vector3();
    this.targetPos = new THREE.Vector3();
    this.targetLook = new THREE.Vector3();
    this.el = null;
  }

  mount() {
    this.el = {
      root: document.getElementById('cine'),
      speaker: document.getElementById('cineSpeaker'),
      line: document.getElementById('cineLine'),
      hint: document.getElementById('cineHint'),
    };
  }

  get busy() {
    return this.active;
  }

  play(shots, onDone = null) {
    if (!shots || !shots.length) {
      onDone?.();
      return;
    }
    this.mount();
    this.shots = shots;
    this.index = -1;
    this.t = 0;
    this.onDone = onDone;
    this.active = true;
    this.game.cinematic = true;
    this.game.cameraCtrl.first = true;
    this.fromPos.copy(this.game.camera.position);
    const dir = new THREE.Vector3();
    this.game.camera.getWorldDirection(dir);
    this.fromLook.copy(this.game.camera.position).addScaledVector(dir, 12);
    // первый кадр всегда ставится «склейкой», а не полётом через полкарты
    this.snap = true;
    this.game.hud.show(false);
    this.el?.root?.classList.remove('hidden');
    this.el?.hint?.classList.remove('faded');
    this.nextShot();
  }

  nextShot() {
    this.index++;
    this.t = 0;
    if (this.index >= this.shots.length) {
      this.finish();
      return;
    }
    const s = this.shots[this.index];
    this.targetPos.fromArray(s.cam);
    this.targetLook.fromArray(s.look);
    // если кадр далеко от текущей камеры — режем, а не летим
    const jump = this.game.camera.position.distanceTo(this.targetPos);
    if (this.snap || s.cut || jump > 14) {
      this.fromPos.copy(this.targetPos);
      this.fromLook.copy(this.targetLook);
    }
    this.snap = false;
    if (s.from) this.fromPos.fromArray(s.from);
    if (s.fromLook) this.fromLook.fromArray(s.fromLook);
    if (this.el) {
      const fade = s.speaker || s.line;
      this.el.speaker.textContent = s.speaker ?? '';
      this.el.line.textContent = s.line ?? '';
      this.el.speaker.parentElement?.classList.toggle('empty', !fade);
    }
    if (s.onStart) s.onStart();
  }

  update(dt) {
    if (!this.active) return;
    if (this.game.input.wasPressed('Space') || this.game.input.wasPressed('Escape')) {
      this.finish();
      return;
    }
    const s = this.shots[this.index];
    if (!s) {
      this.finish();
      return;
    }
    this.t += dt;
    const dur = Math.max(0.2, s.dur ?? 3);
    const k = Math.min(1, this.t / dur);
    const e = easeInOut(k);
    this.pos.lerpVectors(this.fromPos, this.targetPos, e);
    this.look.lerpVectors(this.fromLook, this.targetLook, e);
    // лёгкое «дыхание» камеры, чтобы кадр не был мёртвым
    const t = performance.now() * 0.001;
    this.pos.y += Math.sin(t * 0.9) * 0.012;
    this.game.camera.position.copy(this.pos);
    this.game.camera.lookAt(this.look);
    if (k >= 1) this.nextShot();
  }

  finish() {
    if (!this.active) return;
    this.active = false;
    this.shots = [];
    this.game.cinematic = false;
    this.game.cameraCtrl.first = true;
    this.game.hud.show(true);
    this.el?.root?.classList.add('hidden');
    const cb = this.onDone;
    this.onDone = null;
    cb?.();
  }
}
