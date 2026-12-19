/**
 * Колесо оружия в духе GTA V.
 *
 * Открывается на F, время вокруг замедляется, в колесе только то, что реально
 * есть у героя. Мышь ведёт выделение по кругу, ЛКМ или F — взять, Esc или ПКМ —
 * закрыть. Цифры 1..9 продолжают работать как быстрый выбор.
 */
export class WeaponWheel {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('wheel');
    this.itemsEl = document.getElementById('wheelItems');
    this.nameEl = document.getElementById('wheelName');
    this.ammoEl = document.getElementById('wheelAmmo');
    this.open = false;
    this.sel = 0;
    this.angle = -Math.PI / 2;
    this.vx = 0;
    this.vy = -1;
    this.nodes = [];
    this.openT = 0;
  }

  get items() {
    return this.game.player?.ownedList?.() ?? [];
  }

  toggle() {
    if (this.open) this.confirm();
    else this.show();
  }

  show() {
    const items = this.items;
    if (!items.length || !this.el) return;
    this.open = true;
    this.openT = 0;
    this.game.wheelOpen = true;
    this.el.classList.remove('hidden');
    this.el.classList.remove('in');
    document.body.classList.add('wheel-open');
    requestAnimationFrame(() => this.el?.classList.add('in'));
    this.build();
    const idx = items.findIndex((it) => it.index === this.game.player.current);
    this.sel = idx >= 0 ? idx : 0;
    const step = (Math.PI * 2) / items.length;
    this.angle = -Math.PI / 2 + this.sel * step;
    this.vx = Math.cos(this.angle) * 200;
    this.vy = Math.sin(this.angle) * 200;
    this.game.input.reset();
    this.render();
  }

  build() {
    if (!this.itemsEl) return;
    this.itemsEl.innerHTML = '';
    this.nodes = [];
    const items = this.items;
    const step = (Math.PI * 2) / items.length;
    const R = 33;
    items.forEach((it, i) => {
      const a = -Math.PI / 2 + i * step;
      const node = document.createElement('div');
      node.className = 'wheel-item';
      node.style.left = `${50 + Math.cos(a) * R}%`;
      node.style.top = `${50 + Math.sin(a) * R}%`;
      node.innerHTML = `<span class="wi-key">${i + 1}</span><span class="wi-name">${it.weapon.def.name}</span><span class="wi-ammo"></span>`;
      this.itemsEl.appendChild(node);
      this.nodes.push({ node, ammo: node.querySelector('.wi-ammo') });
    });
  }

  update(dt) {
    if (!this.open) return;
    this.openT += dt;
    const m = this.game.input.consumeMouse();
    if (m.dx || m.dy) {
      this.vx += m.dx * 2.6;
      this.vy += m.dy * 2.6;
      const len = Math.hypot(this.vx, this.vy);
      if (len > 260) {
        this.vx = (this.vx / len) * 260;
        this.vy = (this.vy / len) * 260;
      }
      this.angle = Math.atan2(this.vy, this.vx);
      const n = this.items.length;
      if (n) {
        const step = (Math.PI * 2) / n;
        let k = Math.round((this.angle + Math.PI / 2) / step);
        this.sel = ((k % n) + n) % n;
      }
      this.render();
    }
    const input = this.game.input;
    if (input.wasPressed('Escape')) {
      this.close();
      return;
    }
    if (input.wasPressed('KeyF') || input.wasPressed('MouseLeft')) {
      if (this.openT > 0.08) this.confirm();
    }
  }

  render() {
    const items = this.items;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (!n) continue;
      n.node.classList.toggle('sel', i === this.sel);
      const it = items[i];
      if (!it) continue;
      const w = it.weapon;
      let text = w.isMelee ? (w.id === 'fists' ? 'руки' : `${w.def.damage} урона`) : `${w.ammo} / ${w.reserve}`;
      if (w.id === 'fists') text = 'без оружия';
      if (n.ammo.textContent !== text) n.ammo.textContent = text;
    }
    const cur = items[this.sel];
    if (cur && this.nameEl) {
      this.nameEl.textContent = cur.weapon.def.name;
      const w = cur.weapon;
      this.ammoEl.textContent = w.isMelee
        ? (w.id === 'fists' ? 'удар кулаком' : `урон ${w.def.damage}`)
        : `${w.ammo} / ${w.reserve}`;
    }
  }

  confirm() {
    const items = this.items;
    const item = items[this.sel];
    this.close();
    if (!item) return;
    this.game.player.setWeapon(item.index);
    this.game.audio.click?.();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.game.wheelOpen = false;
    this.el?.classList.add('hidden');
    this.el?.classList.remove('in');
    document.body.classList.remove('wheel-open');
    this.game.input.reset();
  }
}
