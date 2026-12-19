import { CATALOGS } from './catalogs.js';

/**
 * Витрина торговца. Один и тот же экран открывают разные NPC за прилавками:
 * оружейник, Марлоу в магазине, Рози в закусочной, медсестра в клинике.
 */
export class Shop {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('shop');
    this.listEl = document.getElementById('shopList');
    this.moneyEl = document.getElementById('shopMoney');
    this.tipEl = document.getElementById('shopTip');
    this.titleEl = document.getElementById('shopTitle');
    this.kickerEl = document.getElementById('shopKicker');
    this.vendorEl = document.getElementById('shopVendor');
    this.catalogId = 'guns';
    this.catalog = CATALOGS.guns;
    this.open = false;
    this.msgTimer = null;
    document.getElementById('shopClose')?.addEventListener('click', () => this.hide());
    this.el?.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide();
    });
    this.build();
  }

  setCatalog(id) {
    const next = CATALOGS[id] ? id : 'guns';
    if (this.catalogId === next && this.rows) return;
    this.catalogId = next;
    this.catalog = CATALOGS[next];
    if (this.titleEl) this.titleEl.textContent = this.catalog.title;
    if (this.kickerEl) this.kickerEl.textContent = this.catalog.kicker;
    if (this.vendorEl) this.vendorEl.textContent = this.catalog.vendor ?? '';
    this.build();
  }

  build() {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';
    this.rows = new Map();
    for (const item of this.catalog.items) {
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
    for (const item of this.catalog.items) {
      const row = this.rows?.get(item.id);
      if (!row) continue;
      let owned = false;
      if (item.kind === 'weapon') owned = p.owns(item.id);
      const affordable = p.money >= item.price;
      row.classList.toggle('owned', owned);
      row.classList.toggle('poor', !affordable && !owned);
      row.querySelector('.shop-cta').textContent = owned ? 'КУПЛЕНО' : affordable ? 'КУПИТЬ' : 'НЕТ ДЕНЕГ';
    }
  }

  show(catalogId = 'guns') {
    if (!this.el) return;
    this.setCatalog(catalogId);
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
    if (item.kind === 'heal' && p.health >= p.maxHealth && item.amount < 100) {
      this.say('Сейчас это не нужно', false);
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
      const slot = p.ownedList().findIndex((it) => it.weapon.id === item.id) + 1;
      this.say(`${item.name} — в инвентаре (слот ${slot} на колесе F)`);
      game.hud.toast(`Куплено: ${item.name}`, 'good');
      game.hud.refreshWeapons();
    } else if (item.kind === 'ammo') {
      const targets = p.weapons.filter((w) => w.def.ammo === item.ammo && p.owns(w.id));
      if (!targets.length) {
        p.money += item.price;
        game.audio.deny();
        this.say('Сначала купите оружие под этот калибр', false);
        return;
      }
      for (const w of targets) w.reserve += item.amount;
      this.say(`${item.name} +${item.amount} в запас`);
    } else if (item.kind === 'heal') {
      p.heal(item.amount);
      this.say(`${item.name} · +${item.amount} здоровья`);
    } else if (item.kind === 'health') {
      p.maxHealth += 15;
      p.heal(15);
      this.say(`${item.name} · максимум здоровья +15`);
    } else if (item.kind === 'info') {
      const hints = [
        'Рози: «Кроу не любит свет. Днём его люди спят, ночью — злые».',
        'Рози: «На складе у восточной дороги всегда кто-то есть. Всегда».',
        'Рози: «Рэй пьёт в амбаре на северной дороге. И не один».',
        'Рози: «Шериф Хейз честный. Его помощник — нет».',
        'Рози: «Если что — задняя дверь у меня всегда открыта».',
      ];
      game.hud.say('Рози', hints[Math.floor(Math.random() * hints.length)].replace('Рози: «', '').replace('»', ''), 5);
      this.say('Слух записан');
    }
    game.hud.updateWeapon();
    this.refresh();
  }
}
