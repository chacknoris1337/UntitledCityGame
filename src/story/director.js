import * as THREE from 'three';
import { MISSIONS, CAST } from './script.js';
import { NPC } from '../entities/npc.js';

/**
 * Режиссёр сюжета: ведёт миссии одну за другой, ставит сцены,
 * спавнит сюжетных персонажей и считает цели.
 *
 * Фазы: idle → intro (катсцена) → play (цели) → outro (катсцена) → next.
 */
export class Director {
  constructor(game) {
    this.game = game;
    this.index = -1;
    this.mission = null;
    this.phase = 'idle';
    this.actors = [];
    this.objIndex = 0;
    this.pendingNext = 0;
    this.markerTimer = 0;
    this.deadIds = new Set();
    this.ended = false;
    this.stats = { kills: 0, missions: 0 };
  }

  /* ------------------------------------------------------------- запуск */

  start(index = 0) {
    this.startMission(index);
  }

  startMission(i) {
    const game = this.game;
    if (i >= MISSIONS.length) {
      this.phase = 'done';
      return;
    }
    this.index = i;
    this.mission = MISSIONS[i];
    this.objIndex = 0;
    this.deadIds.clear();
    this.clearActors();
    this.spawnCast(this.mission.cast);
    if (this.mission.preCast) this.spawnCast(this.mission.preCast);
    if (this.mission.startAt) this.teleport(this.mission.startAt);
    game.hud.missionBanner(this.mission.title, this.mission.kicker ?? 'МИССИЯ', 3.8);
    game.audio.objective?.();
    game.hud.toast(`${this.mission.kicker ?? 'МИССИЯ'} · ${this.mission.title}`, 'good');
    if (this.mission.intro) {
      this.phase = 'intro';
      game.cutscene.play(this.mission.intro, () => this.beginPlay());
    } else {
      this.beginPlay();
    }
  }

  teleport(p) {
    const player = this.game.player;
    player.position.set(p.x, 0, p.z);
    player.velocity?.set(0, 0, 0);
    if (p.yaw != null) {
      player.yaw = p.yaw;
      player.targetYaw = p.yaw;
      this.game.cameraCtrl.yaw = p.yaw;
    }
    this.game.cameraCtrl.first = true;
    player.rig?.root.position.copy(player.position);
  }

  /* ------------------------------------------------------------ актёры */

  spawnCast(list) {
    if (!list || !list.length) return [];
    const created = [];
    const game = this.game;
    for (const a of list) {
      const def = CAST[a.id] ?? {};
      const hostile = (a.hostile ?? def.role === 'enemy') && !a.passive;
      const npc = new NPC(game, {
        seed: 5000 + this.actors.length * 13 + Math.floor(Math.random() * 900),
        x: a.x,
        z: a.z,
        rotY: a.rotY,
        bandit: def.role === 'enemy',
        idle: true,
        passive: a.passive ?? def.role !== 'enemy' ? true : !hostile,
        name: def.name,
        shirt: def.shirt,
        jacket: def.jacket,
        hat: def.hat ?? (def.role === 'enemy' ? 'cap' : undefined),
        hatColor: def.hatColor,
        female: def.female,
        weapon: def.weapon,
        tough: def.tough,
        scale: def.scale,
        storyTag: def.role === 'enemy' ? (this.mission?.castTag ?? null) : null,
        storyId: a.id,
      });
      npc.actorId = a.id;
      npc.idleBase = true;
      game.scene.add(npc.group);
      game.npcManager.npcs.push(npc);
      this.actors.push(npc);
      created.push(npc);
    }
    return created;
  }

  clearActors() {
    const game = this.game;
    for (const npc of this.actors) {
      game.scene.remove(npc.group);
      if (npc.horse) game.scene.remove(npc.horse.group);
      const i = game.npcManager.npcs.indexOf(npc);
      if (i >= 0) game.npcManager.npcs.splice(i, 1);
    }
    this.actors.length = 0;
  }

  aliveOfTag(tag) {
    return this.actors.filter((n) => n.storyTag === tag && n.alive);
  }

  /* ------------------------------------------------------------- цели */

  setObjective() {
    const game = this.game;
    const m = this.mission;
    if (!m) return;
    const o = m.objectives[this.objIndex];
    if (!o) {
      game.objectives = [];
      game.objectiveIndex = 0;
      game.hud.setObjective(null);
      return;
    }
    game.objectives = [o];
    game.objectiveIndex = 0;
    game.moveObjectiveMarker?.();
    game.hud.setObjective(o, this.distanceToObjective(o));
  }

  distanceToObjective(o) {
    const p = this.game.player.position;
    const t = this.markerPoint(o);
    return Math.hypot(t.x - p.x, t.z - p.z);
  }

  markerPoint(o) {
    if (o.type === 'kill') {
      const alive = this.aliveOfTag(o.target);
      if (alive.length) {
        let best = alive[0];
        let bd = Infinity;
        for (const n of alive) {
          const d = n.position.distanceTo(this.game.player.position);
          if (d < bd) { bd = d; best = n; }
        }
        return { x: best.position.x, z: best.position.z };
      }
    }
    return { x: o.x ?? 0, z: o.z ?? 0 };
  }

  beginPlay() {
    this.phase = 'play';
    this.setObjective();
    // враги «просыпаются» только когда сцена закончилась
    for (const n of this.actors) if (n.isBandit && n.passive) n.setPassive(false);
    const m = this.mission;
    if (m?.brief) this.game.hud.toast(m.brief, '');
    const o = m?.objectives[0];
    if (o) this.game.hud.setObjective(o, this.distanceToObjective(o));
  }

  update(dt) {
    const game = this.game;
    if (game.cinematic) return;
    if (this.pendingNext > 0) {
      this.pendingNext -= dt;
      if (this.pendingNext <= 0) this.startMission(this.index + 1);
      return;
    }
    if (this.phase !== 'play' || !this.mission) return;
    const o = this.mission.objectives[this.objIndex];
    if (!o) return;

    this.markerTimer -= dt;
    if (this.markerTimer <= 0) {
      this.markerTimer = 0.35;
      const t = this.markerPoint(o);
      if (o.type === 'kill' && game.objectiveMarker) {
        game.objectiveMarker.group.position.set(t.x, 0, t.z);
        game.objectiveMarker.group.visible = this.aliveOfTag(o.target).length > 0;
      }
      game.hud.setObjective(o, Math.hypot(t.x - game.player.position.x, t.z - game.player.position.z));
    }

    if (game.player.dead) return;

    if (o.type === 'reach') {
      const d = Math.hypot((o.x ?? 0) - game.player.position.x, (o.z ?? 0) - game.player.position.z);
      if (d < (o.radius ?? 3)) this.completeObjective(o);
    } else if (o.type === 'kill') {
      const alive = this.aliveOfTag(o.target);
      const killed = (o.count ?? 1) - alive.length;
      const hasRequired = !o.require || this.deadIds.has(o.require) || !alive.some((n) => n.actorId === o.require);
      if (killed >= (o.count ?? 1) && hasRequired) this.completeObjective(o);
    }
  }

  completeObjective(o) {
    const game = this.game;
    if (this.phase !== 'play') return;
    game.audio.objective?.();
    if (o.line) game.hud.say(o.line.speaker, o.line.text, 4.2);
    if (o.type === 'kill') game.hud.toast('Зачищено', 'good');
    this.objIndex++;
    const advance = () => this.afterObjective();
    if (o.onDone) this.runEvent(o.onDone, advance);
    else advance();
  }

  afterObjective() {
    if (!this.mission) return;
    if (this.objIndex >= this.mission.objectives.length) this.finishMission();
    else this.setObjective();
  }

  /* ----------------------------------------------------------- финалы */

  finishMission() {
    const game = this.game;
    const m = this.mission;
    this.phase = 'outro';
    this.stats.missions++;
    if (m.reward) {
      game.player.addMoney(m.reward);
      game.hud.toast(`Награда · +$${m.reward}`, 'good');
    }
    game.player.heal?.(30);
    this.applyEvents(m.events);
    game.objectives = [];
    game.objectiveIndex = 0;
    game.hud.setObjective(null);
    if (game.objectiveMarker) game.objectiveMarker.group.visible = false;

    if (m.outro) {
      if (m.outroCast) {
        this.clearActors();
        this.spawnCast(m.outroCast);
      }
      game.cutscene.play(m.outro, () => this.afterMission());
    } else if (m.ending) {
      this.clearActors();
      if (m.endingAt) this.teleport(m.endingAt);
      this.spawnCast(m.endingCast);
      game.cutscene.play(m.ending, () => this.endStory());
    } else {
      this.afterMission();
    }
  }

  afterMission() {
    const game = this.game;
    const m = this.mission;
    this.phase = 'idle';
    if (m.outroSay) game.hud.say(m.outroSay.speaker, m.outroSay.text, 5);
    if (this.index + 1 < MISSIONS.length) {
      this.pendingNext = 5.5;
      const next = MISSIONS[this.index + 1];
      game.hud.toast(`Дальше: ${next.title}`, '');
    } else {
      this.endStory();
    }
  }

  endStory() {
    if (this.ended) return;
    this.ended = true;
    this.phase = 'done';
    const game = this.game;
    this.clearActors();
    game.hud.missionBanner('КОНЕЦ', 'DANNY OMEN', 8);
    game.hud.say('Дэнни «Кэш»', 'Город снова просто город. Письма ждут.', 7);
    game.hud.toast('Сюжет пройден. Свободная прогулка.', 'good');
  }

  /* ------------------------------------------------------------ события */

  applyEvents(list) {
    if (!list) return;
    for (const e of list) this.runEvent(e);
  }

  runEvent(name, done) {
    const game = this.game;
    switch (name) {
      case 'betray': {
        // Кроу забирает деньги, избивает Дэнни и вешает на него чужое дело
        game.player.health = Math.max(55, game.player.health * 0.6);
        game.player.money = 0;
        game.player.giveWeapon('pistol', 8, 16);
        game.hud.toast('В кармане — чужой пистолет. Хоть что-то.', 'good');
        game.hud.money?.();
        game.player.wanted = 2;
        game.player.wantedTimer = 200;
        game.hud.toast('Вас подставили. Розыск: 2 звезды', 'bad');
        done?.();
        break;
      }
      case 'lennieChat': {
        this.spawnCast([{ id: 'lennie', x: -8.4, z: -15.2, rotY: -2.3, passive: true }]);
        this.phase = 'scene';
        game.cutscene.play(
          [
            { dur: 3.0, cam: [-4.2, 2.0, -20.4], look: [-9.4, 1.5, -15.6], speaker: '', line: '' },
            { dur: 4.2, cam: [-6.2, 1.76, -19.4], look: [-9.0, 1.5, -15.4], speaker: 'Ленни', line: 'Дэнни. Тебя искали двое в чёрных куртках. Спрашивали, кто в городе знает все дворы.' },
            { dur: 3.8, cam: [-6.6, 1.74, -13.2], look: [-8.2, 1.5, -16.0], speaker: 'Дэнни', line: 'И что ты сказал?' },
            { dur: 4.0, cam: [-6.4, 1.76, -19.0], look: [-8.9, 1.5, -15.2], speaker: 'Ленни', line: 'Что в городе все знают все дворы. Но если они предложат тебе деньги — беги, Дэнни. Просто беги.' },
          ],
          () => {
            this.phase = 'play';
            done?.();
          }
        );
        break;
      }
      case 'lennieScene': {
        const created = this.spawnCast([{ id: 'lennie', x: 28.4, z: -55.8, rotY: 2.6, passive: true }]);
        const body = created.find((n) => n.storyId === 'lennie');
        if (body) {
          body.state = 'dead';
          body.health = 0;
          body.deadT = 6;
          body.fallSide = 1;
          body.passive = true;
        }
        this.phase = 'scene';
        game.cutscene.play(
          [
            { dur: 3.2, cam: [23.0, 2.2, -60.0], look: [28.4, 1.0, -55.8], speaker: '', line: '' },
            { dur: 4.4, cam: [25.6, 1.5, -53.8], look: [28.4, 0.7, -55.8], speaker: 'Дэнни', line: 'Ленни... Ленни, вставай. Ты же говорил, что уйдёшь из почты до пенсии.' },
            { dur: 4.2, cam: [25.2, 1.6, -57.6], look: [28.6, 0.8, -55.6], speaker: 'Дэнни', line: 'Они спрашивали про меня. А ты просто сказал правду.' },
            { dur: 3.6, cam: [24.0, 2.0, -60.4], look: [28.6, 0.9, -55.4], speaker: 'Дэнни', line: 'Я заберу твою сумку. И верну её Кроу. Пустую.' },
          ],
          () => {
            this.phase = 'play';
            game.hud.toast('Ленни мёртв. Это уже не работа — это долг.', 'bad');
            done?.();
          }
        );
        break;
      }
      case 'rosieScene': {
        this.spawnCast([{ id: 'rosie', x: 9.6, z: -17.2, rotY: Math.PI / 2 }]);
        this.phase = 'scene';
        game.player.wanted = 0;
        game.player.wantedTimer = 0;
        game.cutscene.play(
          [
            { dur: 3.2, cam: [3.6, 2.2, -21.4], look: [9.4, 1.4, -18.0], speaker: '', line: '' },
            { dur: 4.4, cam: [6.6, 1.75, -13.8], look: [9.8, 1.5, -17.2], speaker: 'Рози', line: 'Дэнни. Ты выглядишь так, будто тебя протащили под грузовиком.' },
            { dur: 4.2, cam: [7.4, 1.7, -20.6], look: [10.0, 1.5, -17.4], speaker: 'Дэнни', line: 'Почти. Кроу забрал деньги и оставил мне своё дело. Копы уже едут.' },
            { dur: 4.6, cam: [6.2, 1.75, -14.6], look: [9.6, 1.5, -17.0], speaker: 'Рози', line: 'Тогда слушай: на свалке живёт Маркус. Он ходил под Кроу и ушёл. Он знает, где у них всё лежит.' },
            { dur: 3.6, cam: [7.2, 1.7, -20.2], look: [9.4, 1.5, -17.2], speaker: 'Дэнни', line: 'Маркус. Помню его. Он был единственным, кто не смеялся над формой почтальона.' },
          ],
          () => {
            this.phase = 'play';
            done?.();
          }
        );
        break;
      }
      case 'marcusScene': {
        this.spawnCast([{ id: 'marcus', x: 48.6, z: 29.4, rotY: 2.6 }]);
        this.phase = 'scene';
        game.cutscene.play(
          [
            { dur: 3.2, cam: [41.0, 2.5, 24.0], look: [48.0, 1.3, 29.5], speaker: '', line: '' },
            { dur: 4.4, cam: [44.0, 1.8, 33.0], look: [48.8, 1.5, 29.6], speaker: 'Маркус', line: 'Почтальон. Слышал, Кроу сделал из тебя мальчика для битья.' },
            { dur: 4.0, cam: [45.2, 1.7, 26.0], look: [48.4, 1.5, 29.2], speaker: 'Дэнни', line: 'Он забрал мои деньги и моё имя. Я хочу вернуть хотя бы имя.' },
            { dur: 4.6, cam: [44.4, 1.8, 32.8], look: [48.9, 1.5, 29.8], speaker: 'Маркус', line: 'Тогда начнём с Рэя. Амбар на северной дороге. Вот, держи — тут два ствола и патроны.' },
            { dur: 3.2, cam: [45.0, 1.7, 26.4], look: [48.2, 1.6, 29.0], speaker: 'Дэнни', line: 'Я двадцать лет носил чужие письма. Теперь буду носить своё.' },
          ],
          () => {
            this.phase = 'play';
            this.giveShotgun();
            done?.();
          }
        );
        break;
      }
      case 'rosieFreed': {
        game.hud.say('Рози', 'Я знала, что ты придёшь. Кроу на главном складе. И он тебя ждёт.', 5.2);
        done?.();
        break;
      }
      default:
        done?.();
    }
  }

  giveShotgun() {
    const p = this.game.player;
    const w = p.weapons?.find?.((it) => it.id === 'shotgun');
    if (w) {
      w.owned = true;
      w.reserve += 12;
      this.game.hud.updateWeapon?.();
      this.game.hud.toast('Получено: ружьё и 12 патронов', 'good');
    }
  }

  /** Хук из main.js: сюжетный персонаж убит. */
  onKill(npc) {
    if (!npc) return;
    this.stats.kills++;
    if (npc.actorId) this.deadIds.add(npc.actorId);
  }
}
