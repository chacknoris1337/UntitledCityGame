import * as THREE from 'three';
import { skyEnvTexture } from './world/materials.js';
import { World } from './world/world.js';
import { Player } from './entities/player.js';
import { NPCManager } from './entities/npc.js';
import { VehicleManager } from './entities/vehicle.js';
import { ThirdPersonCamera } from './core/camera.js';
import { Input } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { Effects } from './systems/effects.js';
import { HUD } from './ui/hud.js';
import { Minimap } from './ui/minimap.js';
import { ProjectileManager } from './systems/projectiles.js';
import { Shop } from './ui/shop.js';
import { WeaponWheel } from './ui/weaponWheel.js';
import { VendorManager } from './entities/vendors.js';
import { PoliceManager } from './entities/police.js';
import { Destruction } from './systems/destruction.js';
import { Cutscene } from './systems/cutscene.js';
import { Director } from './story/director.js';
import { rand } from './core/utils.js';

const OBJECTIVE_DEFS = [
  { id: 'store', text: 'Дойдите до магазина Марлоу', hint: 'левая сторона улицы', radius: 3.6, reward: 150, spot: 'store' },
  { id: 'diner', text: 'Загляните в закусочную Рози', hint: 'напротив магазина', radius: 3.6, reward: 120, heal: 25, spot: 'diner' },
  { id: 'tower', text: 'Осмотрите водонапорную башню', hint: 'юго-запад от города', x: -33, z: -60, radius: 4.5, reward: 250 },
  { id: 'scrapyard', text: 'Проверьте свалку на востоке', hint: 'там кто-то есть', x: 42, z: 27, radius: 6.5, reward: 400 },
];

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 700);
    this.camera.position.set(24, 10, -42);
    this.camera.lookAt(0, 2, -18);

    this.input = new Input();
    this.input.attach();
    this.audio = new AudioEngine();
    this.clock = {
      last: typeof performance !== 'undefined' ? performance.now() : 0,
      getDelta() {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const d = Math.max(0, (now - this.last) / 1000);
        this.last = now;
        return d;
      },
      start() { this.last = typeof performance !== 'undefined' ? performance.now() : Date.now(); },
    };
    this.elapsed = 0;
    this.worldMinutes = 16 * 60 + 20;
    this.state = 'loading';
    this.deathTimer = 0;
    this.interactCooldown = 0;
    this.minimapTimer = 0;
    this.menuTime = 0;
    this.shotTargets = [];
    this.objectiveIndex = 0;
    this.nearCar = null;
    this.nearInteractable = null;

    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('pointerlockchange', () => this.onPointerLockChange());
    this.bindUI();
    this.boot();
  }

  bindUI() {
    document.getElementById('startBtn').addEventListener('click', () => this.startGame());
    document.getElementById('resumeBtn').addEventListener('click', () => this.resumeGame());
    document.getElementById('quitBtn').addEventListener('click', () => this.quitToMenu());
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.shopOpen && !document.pointerLockElement) {
        this.canvas.requestPointerLock?.();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.wheelOpen) { this.wheel.close(); return; }
      if (e.code === 'Escape' && this.shopOpen) { this.shop.hide(); return; }
      if (e.code === 'Escape' && this.state === 'playing') this.pauseGame();
    });
  }

  setLoading(pct, text) {
    const fill = document.getElementById('loadingFill');
    const t = document.getElementById('loadingText');
    if (fill) fill.style.width = pct + '%';
    if (t && text) t.textContent = text;
  }

  async boot() {
    this.setLoading(12, 'ставим небо и солнце…');
    await nextFrame();
    this.setLoading(34, 'прокладываем главную улицу…');
    await nextFrame();
    this.world = new World(this.scene);
    this.destruction = new Destruction(this);
    this.setupEnvironment();
    this.setLoading(62, 'заселяем дома и магазины…');
    await nextFrame();
    this.effects = new Effects(this.scene);
    this.hud = new HUD(this);
    this.setLoading(74, 'будим жителей…');
    await nextFrame();
    this.player = new Player(this);
    this.wheelOpen = false;
    this.wheel = new WeaponWheel(this);
    this.projectiles = new ProjectileManager(this);
    this.npcManager = new NPCManager(this);
    this.npcManager.spawnAll();
    this.vendors = new VendorManager(this);
    this.vendors.spawnAll();
    this.vehicleManager = new VehicleManager(this);
    this.vehicleManager.spawnAll();
    this.police = new PoliceManager(this);
    this.cameraCtrl = new ThirdPersonCamera(this.camera, this.world);
    this.cameraCtrl.yaw = 0;
    this.setLoading(88, 'развешиваем указатели…');
    await nextFrame();
    this.objectives = [];
    this.objectiveIndex = 0;
    this.setupPickups();
    this.setupObjectiveMarker();
    this.minimap = new Minimap(document.getElementById('minimap'), this.world);
    this.shop = new Shop(this);
    this.cinematic = false;
    this.cutscene = new Cutscene(this);
    this.director = new Director(this);
    this.setLoading(100, 'готово');
    await nextFrame();
    document.getElementById('loading').classList.add('done');
    setTimeout(() => document.getElementById('loading').classList.add('hidden'), 700);
    this.state = 'menu';
    this.clock.start();
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    window.__game = this;
    this.renderer.setAnimationLoop(() => this.loop());
  }

  setupEnvironment() {
    const equirect = skyEnvTexture();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const env = pmrem.fromEquirectangular(equirect).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.72;
    pmrem.dispose();
    equirect.dispose();
  }

  setupObjectives() {
    this.objectives = OBJECTIVE_DEFS.map((o) => ({ ...o }));
    for (const o of this.objectives) {
      if (o.spot) {
        const target = this.world.interactables.find((i) => i.type === o.spot);
        if (target) {
          o.x = target.x + (o.spot === 'store' ? 1.2 : -1.2);
          o.z = target.z;
        }
      }
    }
  }

  setupPickups() {
    this.pickups = [];
    const group = new THREE.Group();
    group.userData.dynamic = true;
    this.scene.add(group);
    for (const spot of this.world.pickupSpots) {
      const mesh = this.buildPickupMesh(spot.type);
      mesh.position.set(spot.x, 0, spot.z);
      mesh.userData.dynamic = true;
      group.add(mesh);
      this.pickups.push({ type: spot.type, x: spot.x, z: spot.z, mesh, active: true, timer: 0 });
    }
  }

  buildPickupMesh(type) {
    const g = new THREE.Group();
    if (type === 'medkit') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.36), new THREE.MeshStandardMaterial({ color: 0xe8e2d3, roughness: 0.5 }));
      body.castShadow = true;
      g.add(body);
      const red = new THREE.MeshStandardMaterial({ color: 0xb8402f, roughness: 0.5, emissive: 0x2a0806, emissiveIntensity: 0.6 });
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.02), red);
      a.position.z = 0.19;
      g.add(a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.02), red);
      b.position.z = 0.19;
      g.add(b);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.02), red);
      c.position.z = -0.19;
      g.add(c);
    } else if (type === 'ammo') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.32), new THREE.MeshStandardMaterial({ color: 0x4a5a3d, roughness: 0.7 }));
      box.castShadow = true;
      g.add(box);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.34), new THREE.MeshStandardMaterial({ color: 0x2f3a28, roughness: 0.7 }));
      lid.position.y = 0.16;
      g.add(lid);
      for (let i = 0; i < 3; i++) {
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xc9a151, metalness: 0.8, roughness: 0.3 }));
        shell.position.set(-0.1 + i * 0.1, 0.2, 0);
        g.add(shell);
      }
    } else {
      const wad = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a7a4a, roughness: 0.6 }));
      wad.castShadow = true;
      g.add(wad);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.32), new THREE.MeshStandardMaterial({ color: 0x2f4a2a, roughness: 0.6 }));
      g.add(band);
      for (let i = 0; i < 3; i++) {
        const bill = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.26), new THREE.MeshStandardMaterial({ color: 0x9fb583, roughness: 0.7 }));
        bill.position.y = 0.09 + i * 0.022;
        bill.rotation.y = rand(-0.1, 0.1);
        g.add(bill);
      }
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 24),
      new THREE.MeshBasicMaterial({
        color: type === 'medkit' ? 0xd8553a : type === 'ammo' ? 0xd9ae44 : 0x9fc46a,
        transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.32;
    g.add(ring);
    return g;
  }

  setupObjectiveMarker() {
    const g = new THREE.Group();
    g.userData.dynamic = true;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 9, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf2b53c, transparent: true, opacity: 0.12, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending,
      })
    );
    beam.position.y = 4.5;
    g.add(beam);
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshBasicMaterial({ color: 0xffd070 }));
    diamond.position.y = 2.4;
    g.add(diamond);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.5, 36),
      new THREE.MeshBasicMaterial({ color: 0xf2b53c, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);
    this.scene.add(g);
    this.objectiveMarker = { group: g, diamond, ring };
    this.moveObjectiveMarker();
  }

  moveObjectiveMarker() {
    const o = this.objectives[this.objectiveIndex];
    if (!o) {
      this.objectiveMarker.group.visible = false;
      return;
    }
    this.objectiveMarker.group.visible = true;
    this.objectiveMarker.group.position.set(o.x ?? 0, 0, o.z ?? 0);
  }

  getObjective() {
    return this.objectives[this.objectiveIndex] ?? null;
  }

  startGame() {
    this.audio.init();
    this.state = 'playing';
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('pause').classList.add('hidden');
    this.hud.show(true);
    this.hud.updateWeapon();
    this.hud.toast('Добро пожаловать в Холлоу-Крик');
    const startDistrict = this.world.districtAt(this.player.position.x, this.player.position.z);
    if (startDistrict) this.hud.setDistrict(startDistrict.name, startDistrict.sub);
    this.cameraCtrl.first = true;
    this.cameraCtrl.yaw = this.player.yaw;
    this.cameraCtrl.pitch = -0.16;
    this.hud.setObjective(this.getObjective(), 0);
    this.director?.start(0);
    this.canvas.requestPointerLock?.();
    this.input.enabled = true;
    this.clock.getDelta();
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    document.getElementById('pause').classList.remove('hidden');
    this.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.audio.init();
    document.getElementById('pause').classList.add('hidden');
    this.state = 'playing';
    this.input.reset();
    this.canvas.requestPointerLock?.();
  }

  quitToMenu() {
    this.state = 'menu';
    document.getElementById('pause').classList.add('hidden');
    document.getElementById('menu').classList.remove('hidden');
    this.hud.show(false);
    this.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onPointerLockChange() {
    if (!document.pointerLockElement && this.state === 'playing' && !this.shopOpen) {
      this.pauseGame();
    }
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }

  /* -------------------------------------------------------------- gameplay */

  getShotTargets() {
    const targets = this.shotTargets;
    targets.length = 0;
    for (const m of this.world.shootables) targets.push(m);
    for (const n of this.npcManager.npcs) targets.push(n.group);
    for (const v of this.vehicleManager.vehicles) targets.push(v.group);
    return targets;
  }

  onGunshot(player) {
    player.wanted = Math.min(5, player.wanted + 0.05);
    player.wantedTimer = 45;
    const w = player.weapon;
    if (!w.isMelee) {
      const pos = new THREE.Vector3();
      w.group.getWorldPosition(pos);
      pos.y += 1.1;
      this.effects.sparks.emit(pos, new THREE.Vector3(rand(-1.4, 1.4), rand(1.2, 2.4), rand(-1.4, 1.4)), { life: 0.5, color: 0xd8b26a });
    }
  }

  onNpcHurt() {}

  onNpcKilled(npc) {
    this.director?.onKill(npc);
    if (npc.storyTag) {
      // сюжетные враги: деньги не капают, чтобы не сбивать ритм сцен
      this.audio.cashPickup();
      return;
    }
    if (npc.isBandit) {
      this.player.addMoney(60);
      this.hud.toast('+$60 · головорез', 'good');
      this.audio.cashPickup();
      if (this.npcManager.aliveCount() === 0) {
        this.player.addMoney(150);
        this.hud.toast('Свалка зачищена. +$150', 'good');
      }
    } else if (npc.isCop) {
      this.player.wanted = Math.min(5, this.player.wanted + 1.6);
      this.player.wantedTimer = 90;
      this.hud.toast('Убит полицейский. Погоня усиливается.', 'bad');
    } else {
      this.player.wanted = Math.min(5, this.player.wanted + 1.25);
      this.player.wantedTimer = 60;
      this.hud.toast('Убийство. Жители в панике.', 'bad');
    }
  }

  onPlayerDeath() {
    this.deathTimer = 0;
    this.player.deadFallSide = Math.random() > 0.5 ? 1 : -1;
    if (this.player.vehicle) this.player.exitVehicle();
    document.getElementById('deathText').textContent = [
      'Тихий пригород оказался не таким уж тихим.',
      'Местные говорят, что вы сами напросились.',
      'В Hollow Creek такое не прощают.',
    ][Math.floor(Math.random() * 3)];
  }

  respawnPlayer() {
    const clinic = this.world.interactables.find((i) => i.type === 'clinic');
    const x = clinic ? clinic.x + 2.4 : -8.5;
    const z = clinic ? clinic.z : 17;
    this.player.respawn(x, z, Math.PI / 2);
    this.player.money = Math.max(0, this.player.money - 150);
    this.hud.showDeath(false);
    this.hud.toast('Вас подлатали в клинике · −$150', 'bad');
    this.deathTimer = 0;
    this.cameraCtrl.first = true;
  }

  updateObjectives(dt) {
    const o = this.getObjective();
    if (!o) {
      if (this.objectiveMarker) this.objectiveMarker.group.visible = false;
      this.hud.setObjective(null);
      return;
    }
    const p = this.player.position;
    const d = Math.hypot((o.x ?? 0) - p.x, (o.z ?? 0) - p.z);
    this.hud.setObjective(o, d);
    const t = this.elapsed;
    this.objectiveMarker.diamond.rotation.y = t * 1.6;
    this.objectiveMarker.diamond.position.y = 2.4 + Math.sin(t * 2) * 0.16;
    this.objectiveMarker.ring.scale.setScalar(1 + Math.sin(t * 2) * 0.07);
    if (d < o.radius && !this.player.dead) this.completeObjective(o);
  }

  completeObjective(o) {
    const p = this.player;
    p.addMoney(o.reward ?? 100);
    if (o.heal) p.heal(o.heal);
    this.audio.objective();
    this.hud.toast(`Задание выполнено · +$${o.reward ?? 100}`, 'good');
    this.objectiveIndex++;
    if (this.objectiveIndex >= this.objectives.length) {
      this.objectiveMarker.group.visible = false;
      this.hud.setObjective(null);
      this.hud.toast('Свободная прогулка. Город ваш — насколько это возможно.');
      this.objectivesDone = true;
    } else {
      this.moveObjectiveMarker();
      this.hud.setObjective(this.getObjective(), 0);
    }
  }

  updatePickups(dt) {
    for (const pk of this.pickups) {
      if (!pk.active) {
        pk.timer -= dt;
        if (pk.timer <= 0) {
          pk.active = true;
          pk.mesh.visible = true;
        }
        continue;
      }
      pk.mesh.rotation.y += dt * 2;
      pk.mesh.position.y = 0.42 + Math.sin(this.elapsed * 2 + pk.x) * 0.07;
      const d = Math.hypot(pk.x - this.player.position.x, pk.z - this.player.position.z);
      if (d < 1.6 && !this.player.dead) this.collectPickup(pk);
    }
  }

  collectPickup(pk) {
    const p = this.player;
    if (pk.type === 'medkit') {
      p.heal(35);
      this.audio.pickup();
      this.hud.toast('Аптечка · +35 здоровья', 'good');
    } else if (pk.type === 'ammo') {
      const w = p.weapon.isMelee ? p.weapons[1] : p.weapon;
      w.reserve += w.id === 'shotgun' ? 4 : 8;
      this.audio.pickup();
      this.hud.toast(`Патроны · ${w.def.name} +${w.id === 'shotgun' ? 4 : 8}`, 'good');
    } else {
      p.addMoney(80);
      this.audio.cashPickup();
      this.hud.toast('+$80', 'good');
    }
    pk.active = false;
    pk.mesh.visible = false;
    pk.timer = 45;
    this.hud.updateWeapon();
  }

  updateInteractions() {
    if (this.player.dead) {
      this.hud.setPrompt('');
      return;
    }
    if (this.player.vehicle) {
      this.hud.setPrompt('<b>E</b> выйти из машины');
      return;
    }
    const knife = this.projectiles.nearestKnife(this.player.position, 2.4);
    if (knife && this.player.knifeOut) {
      this.nearKnife = knife;
      this.nearCar = null;
      this.nearInteractable = null;
      this.hud.setPrompt('<b>E</b> подобрать нож');
      return;
    }
    this.nearKnife = null;
    const car = this.vehicleManager.nearest(this.player.position, 4.0);
    this.nearCar = car;
    if (car) {
      this.hud.setPrompt('<b>E</b> сесть в машину');
      return;
    }
    let best = null;
    let bestD = Infinity;
    for (const it of this.world.interactables) {
      const d = Math.hypot(it.x - this.player.position.x, it.z - this.player.position.z);
      if (d < it.radius + 0.4 && d < bestD) {
        best = it;
        bestD = d;
      }
    }
    this.nearInteractable = best;
    if (best) {
      const labels = {
        store: '<b>E</b> магазин Марлоу',
        diner: '<b>E</b> закусочная Рози',
        clinic: '<b>E</b> клиника округа',
        gas: '<b>E</b> патроны для ружья · $20',
        gunshop: '<b>E</b> оружейный магазин',
      };
      if (best.type === 'vendor') this.hud.setPrompt(`<b>E</b> поговорить · ${best.name}`);
      else this.hud.setPrompt(labels[best.type] ?? `<b>E</b> ${best.label}`);
    } else {
      this.hud.setPrompt('');
    }
  }

  handleInteract() {
    if (this.player.dead || this.interactCooldown > 0) return;
    if (this.player.vehicle) {
      this.player.exitVehicle();
      this.cameraCtrl.first = true;
      this.interactCooldown = 0.45;
      return;
    }
    if (this.nearCar) {
      this.player.enterVehicle(this.nearCar);
      this.cameraCtrl.first = true;
      this.interactCooldown = 0.5;
      return;
    }
    if (this.nearKnife) {
      const knife = this.nearKnife;
      this.projectiles.take(knife);
      this.player.setKnifeOut(false);
      this.audio.pickup();
      this.hud.toast('Нож снова в руке', 'good');
      this.nearKnife = null;
      this.interactCooldown = 0.4;
      return;
    }
    const it = this.nearInteractable;
    if (!it) return;
    this.interactCooldown = 0.6;
    const p = this.player;
    if (it.type === 'vendor') {
      this.shop.show(it.catalog);
      return;
    }
    if (it.type === 'gunshop') {
      this.shop.show('guns');
      return;
    }
    if (it.type === 'store') {
      if (p.money < 25) {
        this.audio.deny();
        this.hud.toast('Не хватает денег — нужно $25', 'bad');
        return;
      }
      p.money -= 25;
      p.weapons[1].reserve += 12;
      p.weapons[2].reserve += 4;
      this.audio.pickup();
      this.hud.toast('Куплено: 12 патронов · 4 патрона для ружья', 'good');
      this.hud.updateWeapon();
    } else if (it.type === 'diner') {
      if (p.health >= p.maxHealth) {
        this.hud.toast('Вы уже сыты');
        return;
      }
      if (p.money < 15) {
        this.audio.deny();
        this.hud.toast('Не хватает денег — нужно $15', 'bad');
        return;
      }
      p.money -= 15;
      p.heal(35);
      this.audio.pickup();
      this.hud.toast('Кофе и вишнёвый пирог · +35 здоровья', 'good');
    } else if (it.type === 'clinic') {
      if (p.health >= p.maxHealth) {
        this.hud.toast('Врач говорит, что вы здоровы');
        return;
      }
      if (p.money < 40) {
        this.audio.deny();
        this.hud.toast('Не хватает денег — нужно $40', 'bad');
        return;
      }
      p.money -= 40;
      p.heal(999);
      this.audio.pickup();
      this.hud.toast('Полное лечение', 'good');
    } else if (it.type === 'gas') {
      if (p.money < 20) {
        this.audio.deny();
        this.hud.toast('Не хватает денег — нужно $20', 'bad');
        return;
      }
      p.money -= 20;
      p.weapons[2].reserve += 6;
      this.audio.pickup();
      this.hud.toast('Куплено: 6 патронов для ружья', 'good');
      this.hud.updateWeapon();
    }
  }

  enterVehicle(v) {
    this.player.enterVehicle(v);
    this.cameraCtrl.first = true;
  }

  exitVehicle() {
    this.player.exitVehicle();
    this.cameraCtrl.first = true;
  }

  /* ------------------------------------------------------------------ loop */

  loop() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.shopOpen) {
      // мир живёт, но игрок не управляет персонажем
      this.elapsed += dt;
      this.worldMinutes += dt * 0.7;
      this.player.update(dt, NULL_INPUT, this.cameraCtrl);
      this.npcManager.update(dt, this.player);
      this.vehicleManager.update(dt, this.player);
      this.police.update(dt);
      this.cameraCtrl.update(dt, this.player, this.effects);
      this.projectiles.update(dt);
      this.destruction.update(dt);
      this.effects.update(dt);
      this.world.updateSun(this.player.position);
      this.hud.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }
    if (this.cinematic && this.state === 'playing') {
      // катсцена: мир живёт, но герой не слушается клавиш
      this.elapsed += dt;
      this.worldMinutes += dt * 0.7;
      this.cutscene.update(dt);
      this.player.update(dt, NULL_INPUT, this.cameraCtrl);
      this.npcManager.update(dt, this.player);
      this.vehicleManager.update(dt, this.player);
      this.police.update(dt);
      this.projectiles.update(dt);
      this.destruction.update(dt);
      this.effects.update(dt);
      this.world.updateSun(this.player.position);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }
    if (this.state === 'menu') {
      this.updateMenu(dt);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }
    if (this.state !== 'playing') {
      this.input.endFrame();
      return;
    }

    this.elapsed += dt;
    this.worldMinutes += dt * 0.7;
    this.interactCooldown = Math.max(0, this.interactCooldown - dt);

    // колесо оружия: пока открыто — мир замедлен, герой не управляется
    if (this.input.wasPressed('KeyF') && !this.player.dead && !this.player.vehicle) this.wheel.toggle();
    if (this.wheelOpen) {
      this.wheel.update(dt);
      const slow = dt * 0.15;
      this.player.update(slow, NULL_INPUT, this.cameraCtrl);
      this.npcManager.update(slow, this.player);
      this.vehicleManager.update(slow, this.player);
      this.police.update(slow);
      this.cameraCtrl.update(dt, this.player, this.effects);
      this.projectiles.update(slow);
      this.destruction.update(slow);
      this.effects.update(slow);
      this.hud.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    const mouse = this.input.consumeMouse();
    if (document.pointerLockElement && !this.player.dead) {
      this.cameraCtrl.addLook(mouse.dx, mouse.dy);
    }
    const wheel = this.input.consumeWheel();
    if (wheel !== 0 && !this.player.dead && !this.player.vehicle) {
      this.player.nextWeapon(wheel > 0 ? 1 : -1);
    }
    for (let i = 0; i < 9; i++) {
      if (this.input.wasPressed('Digit' + (i + 1)) && !this.player.dead) this.player.selectOwnedSlot(i);
    }
    if (this.input.wasPressed('KeyM')) {
      const muted = this.audio.toggleMute();
      this.hud.toast(muted ? 'Звук выключен' : 'Звук включён');
    }
    if (this.input.wasPressed('KeyE')) this.handleInteract();

    this.player.update(dt, this.input, this.cameraCtrl);
    this.npcManager.update(dt, this.player);
    this.vehicleManager.update(dt, this.player);
    this.police.update(dt);
    this.cameraCtrl.update(dt, this.player, this.effects);

    this.districtTimer = (this.districtTimer ?? 0) - dt;
    if (this.districtTimer <= 0) {
      this.districtTimer = 0.6;
      const d = this.world.districtAt(this.player.position.x, this.player.position.z);
      if (d) this.hud.setDistrict(d.name, d.sub);
    }
    this.director.update(dt);
    this.updatePickups(dt);
    this.updateInteractions();
    this.projectiles.update(dt);
    this.destruction.update(dt);
    this.effects.update(dt);
    this.world.updateSun(this.player.position);

    const veh = this.player.vehicle;
    this.audio.update(dt, {
      driving: !!veh,
      rpm: veh ? veh.engineNoise : 0,
      throttle: veh ? Math.min(1, Math.abs(veh.speed) / 14) : 0,
    });

    if (this.player.dead) {
      this.deathTimer += dt;
      if (this.deathTimer > 4.2) this.respawnPlayer();
    }

    this.hud.update(dt);
    this.minimapTimer -= dt;
    if (this.minimapTimer <= 0) {
      this.minimapTimer = 0.06;
      this.minimap.render(
        this.player, this.npcManager.npcs, this.vehicleManager.vehicles,
        this.getObjective(), this.cameraCtrl.yaw
      );
    }

    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  updateMenu(dt) {
    this.menuTime += dt;
    const t = this.menuTime * 0.07;
    const radius = 34;
    this.camera.position.set(Math.cos(t) * radius + 2, 11 + Math.sin(t * 1.6) * 1.6, Math.sin(t) * radius - 22);
    this.camera.lookAt(Math.sin(t) * 4, 2.4, -18);
    if (this.camera.fov !== 55) {
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
    }
    if (this.objectiveMarker) {
      this.objectiveMarker.diamond.rotation.y += dt * 0.8;
      this.objectiveMarker.diamond.position.y = 2.4 + Math.sin(this.menuTime * 2) * 0.16;
    }
    for (const pk of this.pickups ?? []) {
      if (!pk.active) continue;
      pk.mesh.rotation.y += dt * 1.4;
      pk.mesh.position.y = 0.42 + Math.sin(this.menuTime * 1.6 + pk.x) * 0.07;
    }
    this.effects?.update(dt);
  }
}

const NULL_INPUT = {
  isDown: () => false,
  wasPressed: () => false,
  consumeMouse: () => ({ dx: 0, dy: 0 }),
  consumeWheel: () => 0,
};

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

new Game();
