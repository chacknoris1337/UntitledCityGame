import { NPC } from './npc.js';

/**
 * Торговцы и завсегдатаи внутри заведений.
 *
 * Каждый стоит на своём месте за прилавком (или у стойки), лицом ко входу,
 * и рядом с ним появляется подсказка «E — поговорить». Ассортимент лежит
 * в src/ui/catalogs.js, экран покупки — тот же, что у оружейного.
 */
const VENDORS = [
  {
    id: 'marlowe', name: 'Марлоу', catalog: 'store', label: 'магазин Марлоу',
    x: -20.2, z: -19.6, rotY: Math.PI / 2, y: 0.4,
    look: { shirt: '#c2b49a', jacket: '#6f7d55', pants: '#3d4a5c', hat: 'cap', hatColor: '#3f4a3a' },
  },
  {
    id: 'rosie', name: 'Рози', catalog: 'diner', label: 'закусочная Рози',
    x: 17.6, z: -19.2, rotY: -Math.PI / 2, y: 0.35,
    look: { shirt: '#8d5f4a', jacket: '#463a2e', female: true, hat: 'none' },
  },
  {
    id: 'sukie', name: 'Сьюки', catalog: 'clinic', label: 'клиника округа',
    x: -18.4, z: 16.6, rotY: Math.PI / 2, y: 0.4,
    look: { shirt: '#e6e2d6', jacket: '#d8d2c2', female: true, hat: 'none' },
  },
  {
    id: 'lennie', name: 'Ленни Бейтс', catalog: 'guns', label: 'оружейный магазин',
    x: -19.0, z: -57.0, rotY: Math.PI / 2, y: 0.36,
    look: { shirt: '#4a3a2a', jacket: '#2a2420', hat: 'cowboy', hatColor: '#2a2018' },
  },
];

/** Просто люди, которые сидят в заведениях и создают жизнь. */
const PATRONS = [
  { x: -16.4, z: -21.0, rotY: 0.6, y: 0.4, look: { shirt: '#8e4a3a' } },
  { x: -20.6, z: -21.2, rotY: -1.2, y: 0.4, look: { shirt: '#4b5c6b', female: true } },
  { x: 15.4, z: -19.2, rotY: 2.2, y: 0.35, look: { shirt: '#6f7d55' } },
  { x: 18.8, z: -19.6, rotY: -2.4, y: 0.35, look: { shirt: '#c2b49a', female: true } },
  { x: -15.4, z: 17.4, rotY: 1.4, y: 0.4, look: { shirt: '#7a5a3a' } },
];

export class VendorManager {
  constructor(game) {
    this.game = game;
    this.vendors = [];
    this.patrons = [];
  }

  spawnAll() {
    const game = this.game;
    const world = game.world;
    for (const v of VENDORS) {
      const npc = new NPC(game, {
        seed: 700 + this.vendors.length * 31,
        x: v.x, z: v.z, rotY: v.rotY, y: v.y ?? 0,
        idle: true,
        passive: true,
        name: v.name,
        ...v.look,
      });
      npc.vendorId = v.id;
      npc.idleBase = true;
      npc.walkSpeed = 0;
      game.scene.add(npc.group);
      game.npcManager.npcs.push(npc);
      this.vendors.push(npc);
      // точка разговора: чуть ближе ко входу, чтобы не залезать в прилавок
      world.interactables.push({
        type: 'vendor',
        vendorId: v.id,
        catalog: v.catalog,
        name: v.name,
        label: v.label,
        x: v.x + Math.sin(v.rotY) * 1.2,
        z: v.z + Math.cos(v.rotY) * 1.2,
        radius: 2.1,
      });
    }
    for (const p of PATRONS) {
      const npc = new NPC(game, {
        seed: 900 + this.patrons.length * 17,
        x: p.x, z: p.z, rotY: p.rotY, y: p.y ?? 0,
        idle: true,
        passive: true,
        ...p.look,
      });
      npc.idleBase = true;
      npc.walkSpeed = 0;
      game.scene.add(npc.group);
      game.npcManager.npcs.push(npc);
      this.patrons.push(npc);
    }
    return this.vendors;
  }

  /** Торговец, который стоит ближе всех (для подсказки на HUD). */
  nearest(pos, maxDist = 3.0) {
    let best = null;
    let bestD = maxDist;
    for (const it of this.game.world.interactables) {
      if (it.type !== 'vendor') continue;
      const d = Math.hypot(it.x - pos.x, it.z - pos.z);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }
}
