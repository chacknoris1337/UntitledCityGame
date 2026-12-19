import { clamp } from '../core/utils.js';
import { WEAPON_ORDER, WEAPON_DEFS } from '../weapons/weapons.js';

const SLOT_DATA = WEAPON_ORDER.map((id, i) => ({
  key: String(i + 1),
  name: WEAPON_DEFS[id].name,
  weapon: id,
}));


export class HUD {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: document.getElementById('hud'),
      money: document.getElementById('money'),
      wanted: document.getElementById('wanted'),
      clock: document.getElementById('clock'),
      objective: document.getElementById('objective'),
      district: document.getElementById('district'),
      subtitle: document.getElementById('subtitle'),
      subSpeaker: document.getElementById('subtitleSpeaker'),
      subText: document.getElementById('subtitleText'),
      banner: document.getElementById('mission-banner'),
      bannerTitle: document.getElementById('mbTitle'),
      bannerKicker: document.getElementById('mbKicker'),
      crosshair: document.getElementById('crosshair'),
      hitmarker: document.getElementById('hitmarker'),
      hpfill: document.getElementById('hpfill'),
      hpnum: document.getElementById('hpnum'),
      staminafill: document.getElementById('staminafill'),
      weapons: document.getElementById('weapons'),
      ammo: document.getElementById('ammo'),
      ammoName: document.getElementById('ammoName'),
      ammoMag: document.getElementById('ammoMag'),
      ammoRes: document.getElementById('ammoRes'),
      prompt: document.getElementById('prompt'),
      toasts: document.getElementById('toast-wrap'),
      vignette: document.getElementById('vignette'),
      damageDir: document.getElementById('damage-dir'),
      death: document.getElementById('death'),
      deathText: document.getElementById('deathText'),
    };
    this.slots = [];
    this.lastAmmoText = [];
    this.lastWanted = -1;
    this.promptText = '';
    this.objectiveKey = '';
    this.districtName = '';
    this.subTimer = 0;
    this.bannerTimer = 0;
    this.hitTimer = null;
    this.vignetteTimer = null;
    this.buildWeapons();
    this.buildWanted();
  }

  /** Панель оружия показывает только то, что реально есть у героя. */
  buildWeapons() {
    if (!this.el.weapons) return;
    this.el.weapons.innerHTML = '';
    this.slots = [];
    this.lastAmmoText = [];
    const p = this.game.player;
    if (!p) return;
    const list = p.ownedList ? p.ownedList() : p.weapons.map((w, index) => ({ weapon: w, index }));
    this.ownedSig = list.map((it) => it.weapon.id).join(',');
    list.forEach((it, k) => {
      const slot = document.createElement('div');
      slot.className = 'wslot';
      slot.innerHTML = `<span class="wkey">${k + 1}</span><span class="wname">${it.weapon.def.name}</span><span class="wammo">—</span>`;
      this.el.weapons.appendChild(slot);
      this.slots.push({ el: slot, ammo: slot.querySelector('.wammo'), index: it.index, weapon: it.weapon });
      this.lastAmmoText.push('');
    });
  }

  refreshWeapons() {
    this.buildWeapons();
  }

  buildWanted() {
    this.el.wanted.innerHTML = '';
    this.stars = [];
    for (let i = 0; i < 5; i++) {
      const s = document.createElement('i');
      this.el.wanted.appendChild(s);
      this.stars.push(s);
    }
  }

  /** Название района в левом верхнем углу. */
  setDistrict(name, sub = '') {
    if (!this.el.district || this.districtName === name) return;
    this.districtName = name;
    this.el.district.classList.remove('show');
    // небольшая перерисовка «карточки района»
    requestAnimationFrame(() => {
      this.el.district.innerHTML = sub
        ? `<b>${name}</b><span>${sub}</span>`
        : `<b>${name}</b>`;
      this.el.district.classList.add('show');
    });
  }

  setPrompt(text) {
    if (text === this.promptText) return;
    this.promptText = text;
    if (text) {
      this.el.prompt.innerHTML = text;
      this.el.prompt.classList.add('show');
    } else {
      this.el.prompt.classList.remove('show');
    }
  }

  toast(msg, type = '') {
    const d = document.createElement('div');
    d.className = 'toast ' + type;
    d.textContent = msg;
    this.el.toasts.appendChild(d);
    while (this.el.toasts.children.length > 4) this.el.toasts.removeChild(this.el.toasts.firstChild);
    setTimeout(() => {
      d.style.transition = 'opacity .4s ease';
      d.style.opacity = '0';
      setTimeout(() => d.remove(), 420);
    }, 2600);
  }

  /** Короткая реплика поверх игры (радио, окрик, мысль героя). */
  say(speaker, text, time = 3.6) {
    this.el.subSpeaker.textContent = speaker ?? '';
    this.el.subText.textContent = text ?? '';
    this.el.subtitle.classList.add('show');
    this.subTimer = time;
  }

  clearSay() {
    this.subTimer = 0;
    this.el.subtitle.classList.remove('show');
  }

  /** Баннер с названием миссии. */
  missionBanner(title, kicker = 'МИССИЯ', time = 3.4) {
    this.el.bannerTitle.textContent = title ?? '';
    this.el.bannerKicker.textContent = kicker;
    this.el.banner.classList.add('show');
    this.bannerTimer = time;
  }

  setObjective(obj, distance) {
    const key = obj ? obj.id + '|' + Math.round(distance ?? 0) : 'free';
    if (key === this.objectiveKey) return;
    this.objectiveKey = key;
    if (!obj) {
      this.el.objective.classList.remove('show');
      return;
    }
    this.el.objective.classList.add('show');
    const dist = distance != null ? `${Math.round(distance)} м` : '';
    this.el.objective.innerHTML = `
      <div class="obj-kicker">ЗАДАНИЕ</div>
      <div class="obj-text">${obj.text}</div>
      <div class="obj-dist">${dist}${obj.hint ? ' · ' + obj.hint : ''}</div>`;
  }

  update(dt) {
    if (this.subTimer > 0) {
      this.subTimer -= dt;
      if (this.subTimer <= 0) this.el.subtitle.classList.remove('show');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.el.banner.classList.remove('show');
    }
    const p = this.game.player;
    const hpPct = clamp(p.health / p.maxHealth, 0, 1) * 100;
    this.el.hpfill.style.width = hpPct + '%';
    this.el.hpfill.classList.toggle('low', hpPct < 35);
    this.el.hpnum.textContent = Math.ceil(p.health);
    this.el.staminafill.style.width = `${Math.round(p.stamina * 100)}%`;

    const money = Math.round(p.money).toLocaleString('ru-RU');
    if (this.el.money.dataset.v !== money) {
      this.el.money.dataset.v = money;
      this.el.money.textContent = '$ ' + money;
    }

    const w = Math.round(p.wanted);
    if (w !== this.lastWanted) {
      this.lastWanted = w;
      this.stars.forEach((s, i) => s.classList.toggle('on', i < w));
    }

    // clock
    const minutes = Math.floor(this.game.worldMinutes) % (24 * 60);
    const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
    const mm = String(minutes % 60).padStart(2, '0');
    const clockText = `${hh}:${mm}`;
    if (this.el.clock.textContent !== clockText) this.el.clock.textContent = clockText;

    // weapons — состав меняется покупками и находками, поэтому сверяем подпись
    const sig = p.ownedList ? p.ownedList().map((it) => it.weapon.id).join(',') : '';
    if (sig !== this.ownedSig) this.buildWeapons();
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const active = s.index === p.current;
      s.el.classList.toggle('active', active);
      const weapon = s.weapon;
      let text = '—';
      if (!weapon.isMelee) {
        text = weapon.reloading > 0 ? '…' : `${weapon.ammo} · ${weapon.reserve}`;
      }
      if (text !== this.lastAmmoText[i]) {
        this.lastAmmoText[i] = text;
        s.ammo.textContent = text;
        const dry = !weapon.isMelee && weapon.ammo === 0 && weapon.reloading <= 0;
        s.ammo.classList.toggle('dry', dry);
      }
    }

    // крупный счётчик патронов под перекрестием
    const gun = p.weapon;
    if (this.el.ammo) {
      const showAmmo = !p.dead && !p.vehicle && !gun.isMelee;
      this.el.ammo.classList.toggle('show', showAmmo);
      if (showAmmo) {
        const mag = String(gun.ammo);
        const res = String(gun.reserve);
        const name = SLOT_DATA.find((d) => d.weapon === gun.id)?.name ?? '';
        if (this.el.ammoMag.textContent !== mag) this.el.ammoMag.textContent = mag;
        if (this.el.ammoRes.textContent !== res) this.el.ammoRes.textContent = res;
        if (this.el.ammoName.textContent !== name) this.el.ammoName.textContent = name;
        this.el.ammo.classList.toggle('dry', gun.ammo === 0 && gun.reloading <= 0);
        this.el.ammo.classList.toggle('reloading', gun.reloading > 0);
      }
    }

    // crosshair
    const showCross = !p.vehicle && !p.dead && (p.aiming || !p.weapon.isMelee);
    this.el.crosshair.classList.toggle('show', showCross);
    this.el.crosshair.style.transform = `translate(-50%, -50%) scale(${p.aiming ? 0.82 : 1})`;
  }

  updateWeapon() {
    this.lastAmmoText = this.lastAmmoText.map(() => '');
  }

  pulseMoney() {
    this.el.money.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }],
      { duration: 280, easing: 'ease-out' }
    );
  }

  hitmarker(kill) {
    const el = this.el.hitmarker;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    el.querySelectorAll('i').forEach((i) => {
      i.style.background = kill ? '#ff6a3a' : '#ffffff';
    });
  }

  hitSound(head) {
    this.game.audio.tone(head ? 1500 : 900, 0.045, 'square', 0.05, head ? 1100 : 700);
  }

  flashCrosshair() {
    this.el.crosshair.animate(
      [{ transform: 'translate(-50%,-50%) scale(1.4)' }, { transform: 'translate(-50%,-50%) scale(1)' }],
      { duration: 150, easing: 'ease-out' }
    );
  }

  damageFlash(angle) {
    this.el.vignette.classList.add('show');
    clearTimeout(this.vignetteTimer);
    this.vignetteTimer = setTimeout(() => this.el.vignette.classList.remove('show'), 380);
    if (angle != null) {
      const rel = (angle - this.game.cameraCtrl.yaw) * (180 / Math.PI);
      this.el.damageDir.style.transform = `translate(-50%,-50%) rotate(${rel}deg)`;
      this.el.damageDir.classList.add('show');
      setTimeout(() => this.el.damageDir.classList.remove('show'), 420);
    }
  }

  showDeath(show) {
    this.el.death.classList.toggle('hidden', !show);
  }

  show(show) {
    this.el.hud.classList.toggle('hidden', !show);
  }
}
