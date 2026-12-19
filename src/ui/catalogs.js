/**
 * Ассортимент торговцев Холлоу-Крик.
 *
 * kind: weapon — оружие в инвентарь, ammo — патроны в запас,
 *       heal — мгновенное лечение, health — поднять максимум здоровья.
 */
export const CATALOGS = {
  guns: {
    title: 'ОРУЖЕЙНЫЙ МАГАЗИН',
    kicker: 'HOLLOW CREEK GUNS · ЛИЦЕНЗИЯ ОКРУГА МЭЙСОН',
    vendor: 'Ленни Бейтс за прилавком',
    items: [
      { id: 'axe', kind: 'weapon', price: 90, name: 'ТОПОР', sub: 'тяжёлый ближний бой · ломает заборы' },
      { id: 'pistol', kind: 'weapon', price: 320, name: 'ПИСТОЛЕТ', sub: '12 патронов · быстрый и точный' },
      { id: 'rifle', kind: 'weapon', price: 780, name: 'ОХОТНИЧЬЕ РУЖЬЁ', sub: 'оптика · 5 патронов · 180 м' },
      { id: 'smg', kind: 'weapon', price: 1150, name: 'ПИСТОЛЕТ-ПУЛЕМЁТ', sub: '30 патронов · автоматический' },
      { id: 'ammo9', kind: 'ammo', price: 25, name: 'ПАТРОНЫ 9 мм', sub: '24 патрона для пистолета и ПП', ammo: '9mm', amount: 24 },
      { id: 'ammo12', kind: 'ammo', price: 30, name: 'ПАТРОНЫ 12-ГО КАЛИБРА', sub: '12 патронов для ружья', ammo: '12g', amount: 12 },
      { id: 'ammo308', kind: 'ammo', price: 45, name: 'ПАТРОНЫ .308', sub: '10 патронов для охотничьего ружья', ammo: '308', amount: 10 },
      { id: 'ammo38', kind: 'ammo', price: 20, name: 'ПАТРОНЫ .38', sub: '18 патронов для револьвера', ammo: '38', amount: 18 },
    ],
  },
  store: {
    title: 'МАГАЗИН МАРЛОУ',
    kicker: 'GENERAL STORE · ВСЁ ДЛЯ ДОМА И ДОРОГИ',
    vendor: 'Марлоу за кассой',
    items: [
      { id: 'baton', kind: 'weapon', price: 45, name: 'БИТА', sub: 'деревянная · выручает в переулке' },
      { id: 'knife', kind: 'weapon', price: 60, name: 'НОЖ', sub: 'можно метнуть на Q' },
      { id: 'medkit', kind: 'heal', price: 35, amount: 40, name: 'АПТЕЧКА', sub: '+40 здоровья сразу' },
      { id: 'food', kind: 'heal', price: 12, amount: 20, name: 'КОНСЕРВЫ И КОЛА', sub: '+20 здоровья' },
      { id: 'ammo38', kind: 'ammo', price: 20, name: 'ПАТРОНЫ .38', sub: '18 патронов для револьвера', ammo: '38', amount: 18 },
      { id: 'ammo9', kind: 'ammo', price: 25, name: 'ПАТРОНЫ 9 мм', sub: '24 патрона для пистолета и ПП', ammo: '9mm', amount: 24 },
    ],
  },
  diner: {
    title: 'ЗАКУСОЧНАЯ РОЗИ',
    kicker: "ROSIE'S DINER · КОФЕ, ПИРОГ, РАЗГОВОРЫ",
    vendor: 'Рози у стойки',
    items: [
      { id: 'coffee', kind: 'heal', price: 8, amount: 15, name: 'КОФЕ', sub: '+15 здоровья · за счёт заведения по будням' },
      { id: 'pie', kind: 'heal', price: 18, amount: 35, name: 'ВИШНЁВЫЙ ПИРОГ', sub: '+35 здоровья' },
      { id: 'breakfast', kind: 'heal', price: 40, amount: 100, name: 'ПОЛНЫЙ ЗАВТРАК', sub: 'здоровье до максимума' },
      { id: 'gossip', kind: 'info', price: 25, name: 'СЛУХИ', sub: 'Рози знает, кто где стоит и чем дышит' },
    ],
  },
  clinic: {
    title: 'КЛИНИКА ОКРУГА',
    kicker: 'ОКРУГ МЭЙСОН · ПРИЁМ БЕЗ ЗАПИСИ',
    vendor: 'Сьюки, медсестра',
    items: [
      { id: 'bandage', kind: 'heal', price: 25, amount: 40, name: 'ПЕРЕВЯЗКА', sub: '+40 здоровья' },
      { id: 'treatment', kind: 'heal', price: 70, amount: 100, name: 'ПОЛНЫЙ КУРС', sub: 'здоровье до максимума' },
      { id: 'tonic', kind: 'health', price: 150, name: 'ВИТАМИНЫ', sub: '+15 к максимуму здоровья (навсегда)' },
    ],
  },
};
