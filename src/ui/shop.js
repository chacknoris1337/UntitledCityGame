const CATALOG = [
  { id: 'axe', kind: 'weapon', price: 90, name: 'ТОПОР', sub: 'тяжёлый ближний бой · ломает заборы' },
  { id: 'pistol', kind: 'weapon', price: 320, name: 'ПИСТОЛЕТ', sub: '12 патронов · быстрый и точный' },
  { id: 'rifle', kind: 'weapon', price: 780, name: 'ОХОТНИЧЬЕ РУЖЬЁ', sub: 'оптика · 5 патронов · 180 м' },
  { id: 'smg', kind: 'weapon', price: 1150, name: 'ПИСТОЛЕТ-ПУЛЕМЁТ', sub: '30 патронов · автоматический' },
  { id: 'ammo9', kind: 'ammo', price: 25, name: 'ПАТРОНЫ 9 мм', sub: '24 патрона для пистолета и ПП', ammo: '9mm', amount: 24 },
  { id: 'ammo12', kind: 'ammo', price: 30, name: 'ПАТРОНЫ 12-ГО КАЛИБРА', sub: '12 патронов для ружья', ammo: '12g', amount: 12 },
  { id: 'ammo308', kind: 'ammo', price: 45, name: 'ПАТРОНЫ .308', sub: '10 патронов для охотничьего ружья', ammo: '308', amount: 10 },
  { id: 'ammo38', kind: 'ammo', price: 20, name: 'ПАТРОНЫ .38', sub: '18 патронов для револьвера', ammo: '38', amount: 18 },
];

export class Shop {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('shop');
    this.listEl = document.getElementById('shopList');
    this.moneyEl = document.getElementById('shopMoney');
    this.tipEl = document.getElementById('shopTip');
    this.open = false;
    this.msgTimer = null;
    document.getElementById('shopClose')?.addEventListener('click', () => this.hide());
    this.el?.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide();
    });
    this.build();
  }

  build() {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';
    this.rows = new Map();
    for (const item of CATALOG) {
      const row = document.createElement('button');
      row.className = 'shop-item';
      row.type = 'button';
      row.innerHTML = `
        <div class="shop-item-main">
          <div class="shop-item-name">${item.name}</div>
          <div class="shop-item-sub">${item.sub}</div>
        </div>
        <div class="shop-item-buy"><span class="shop-price">$${item.price}</span><span class="shop-cta">КУПИТЬ</span></div>`;
      row.addEventListener('click', () => this.buy(item));
      this.listEl.appendChild(row);
      this.rows.set(item.id, row);
    }
  }

  refresh() {
    const p = this.game.player;
    if (this.moneyEl) this.moneyEl.textContent = '$ ' + Math.round(p.money).toLocaleString('ru-RU');
    for (const item of CATALOG) {
      const row = this.rows.get(item.id);
      if (!row) continue;
      let owned = false;
      if (item.kind === 'weapon') owned = p.owns(item.id);
      const affordable = p.money >= item.price;
      row.classList.toggle('owned', owned);
      row.classList.toggle('poor', !affordable && !owned);
      row.querySelector('.shop-cta').textContent = owned ? 'КУПЛЕНО' : affordable ? 'КУПИТЬ' : 'НЕТ ДЕНЕГ';
    }
  }

  show() {
    if (this.open || !this.el) return;
    this.open = true;
    this.el.classList.remove('hidden');
    this.refresh();
    this.game.shopOpen = true;
    this.game.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.add('hidden');
    this.game.shopOpen = false;
    this.game.input.reset();
    this.game.canvas.requestPointerLock?.();
  }

  say(text, ok = true) {
    if (!this.tipEl) return;
    this.tipEl.textContent = text;
    this.tipEl.classList.toggle('bad', !ok);
    this.tipEl.classList.add('show');
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => this.tipEl.classList.remove('show'), 2400);
  }

  buy(item) {
    const game = this.game;
    const p = game.player;
    if (item.kind === 'weapon' && p.owns(item.id)) {
      this.say('Уже есть в инвентаре', false);
      return;
    }
    if (p.money < item.price) {
      game.audio.deny();
      this.say('Не хватает денег', false);
      return;
    }
    p.money -= item.price;
    game.audio.cashPickup();
    if (item.kind === 'weapon') {
      p.giveWeapon(item.id, 0, 0);
      const w = p.weapons.find((x) => x.id === item.id);
      if (w && w.magSize) {
        w.ammo = w.magSize;
        w.reserve += w.magSize * 2;
      }
      this.say(`${item.name} — в инвентаре (клавиша ${game.player.weapons.findIndex((x) => x.id === item.id) + 1})`);
      game.hud.toast(`Куплено: ${item.name}`, 'good');
    } else {
      const targets = p.weapons.filter((w) => w.def.ammo === item.ammo && p.owns(w.id));
      if (!targets.length) {
        p.money += item.price;
        game.audio.deny();
        this.say('Сначала купите оружие под этот калибр', false);
        return;
      }
      for (const w of targets) w.reserve += item.amount;
      this.say(`${item.name} +${item.amount} в запас`);
    }
    game.hud.updateWeapon();
    this.refresh();
  }
}
