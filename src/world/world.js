import * as THREE from 'three';
import {
  createCtx, buildHouse, buildStore, buildDiner, buildGasStation, buildClinic, buildChurch,
  buildBarn, buildTrailer, buildScrapyard, buildBusStop, buildStreetlight, buildPowerPole,
  buildWaterTower, buildBillboard, buildPark, buildBench, buildTrashBin, buildHayBale,
  buildGunShop, buildPoliceStation, buildWarehouse, buildPond, buildMailbox,
  makeTree, makeBush, makeRock, addCollider, addCircleCollider, addMinimap, blocker, toWorld, signBoard, signBoardFace,
} from './props.js';
import { MATS, signTexture, softDotTexture, grassTuftTexture } from './materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from '../core/merge.js';
import { rand, randInt, pick, makeRng, box, mesh, cyl, mat, blobShadow } from '../core/utils.js';

const ROAD_HALF = 4.5;
const SIDEWALK_IN = 4.5;
const SIDEWALK_OUT = 6.7;
const MAIN_LEN = 300;
const CROSS_LEN = 300;
const MAP_HALF = 210;

function surfaceMaterial(base, rx, ry, color) {
  const m = base.clone();
  if (base.map) {
    m.map = base.map.clone();
    m.map.needsUpdate = true;
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
    m.map.repeat.set(rx, ry);
  }
  if (color !== undefined) m.color.set(color);
  return m;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'world';
    scene.add(this.root);
    this.ctx = createCtx(this.root);
    this.ctx.root = this.root;

    this.minimapRoads = [];
    this.carSpawns = [];
    this.npcRoutes = [];
    this.idleSpots = [];
    this.banditSpots = [];
    this.pickupSpots = [];
    this.bounds = { min: -MAP_HALF, max: MAP_HALF };
    // Районы города: по ним HUD показывает, где сейчас герой.
    this.districts = [
      { id: 'downtown', name: 'ГЛАВНАЯ УЛИЦА', sub: 'центр Холлоу-Крик', minX: -60, maxX: 60, minZ: -110, maxZ: 110 },
      { id: 'north', name: 'СЕВЕРНЫЙ ПРИГОРОД', sub: 'спальные кварталы', minX: -110, maxX: 110, minZ: -215, maxZ: -110 },
      { id: 'industry', name: 'ПРОМЗОНА', sub: 'склады и контейнеры', minX: 95, maxX: 215, minZ: -215, maxZ: 120 },
      { id: 'trailers', name: 'ТРЕЙЛЕРНЫЙ ПАРК', sub: 'западная окраина', minX: -215, maxX: -110, minZ: -120, maxZ: 120 },
      { id: 'farms', name: 'ФЕРМЫ', sub: 'поля и амбары', minX: -215, maxX: 215, minZ: 110, maxZ: 215 },
      { id: 'outskirts', name: 'ОКРАИНЫ ОКРУГА МЭЙСОН', sub: 'пустошь', minX: -215, maxX: 215, minZ: -215, maxZ: 215 },
    ];

    // Сетка дорог: три вертикали и три горизонтали. Всё, что ездит и ходит,
    // опирается на этот граф (трафик, полиция, маршруты NPC).
    this.roadGrid = {
      verticals: [-105, 0, 105],
      horizontals: [-125, 0, 125],
      half: ROAD_HALF,
      lane: 2.3,
      zMin: -MAP_HALF,
      zMax: MAP_HALF,
      xMin: -MAP_HALF,
      xMax: MAP_HALF,
      walkOut: SIDEWALK_OUT,
    };

    this.buildSky();
    this.buildGround();
    this.buildRoads();
    this.buildTrafficLoops();
    this.buildTown();
    this.buildCountryside();
    this.buildDistricts();
    this.buildStreetDetails();
    this.buildGrassAndFlowers();
    this.buildSkyClouds();
    this.finalize();

    this.playerSpawn = { x: 5.2, z: -33, yaw: 0 };
    this.setupRoutes();
  }

  /* ------------------------------------------------------------------ sky */

  buildSky() {
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#5f8fbe') },
        midColor: { value: new THREE.Color('#a9c2cf') },
        botColor: { value: new THREE.Color('#f0dabb') },
      },
      vertexShader: /* glsl */`
        varying vec3 vWorld;
        void main() {
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 topColor; uniform vec3 midColor; uniform vec3 botColor;
        varying vec3 vWorld;
        void main() {
          float h = normalize(vWorld).y;
          vec3 c = mix(botColor, midColor, smoothstep(-0.08, 0.22, h));
          c = mix(c, topColor, smoothstep(0.16, 0.72, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(620, 32, 18), skyMat);
    sky.frustumCulled = false;
    this.root.add(sky);

    // sun disc + glow
    const sunDir = new THREE.Vector3(0.55, 0.62, 0.32).normalize();
    this.sunDir = sunDir;
    const spriteMat = new THREE.SpriteMaterial({
      map: softDotTexture(), color: 0xfff2cf, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const sun = new THREE.Sprite(spriteMat);
    sun.raycast = () => {};
    sun.position.copy(sunDir).multiplyScalar(330);
    sun.scale.setScalar(90);
    this.root.add(sun);

    // lighting
    this.hemi = new THREE.HemisphereLight(0xd6e4ee, 0x9a917a, 1.05);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xbfc8cc, 0.22);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.55);
    this.sun.position.copy(sunDir).multiplyScalar(90);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.near = 1;
    sc.far = 260;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0x9db6cc, 0.42);
    fill.position.set(-50, 40, -60);
    this.scene.add(fill);

    this.scene.fog = new THREE.FogExp2(0xd9d0b8, 0.0038);
    this.scene.background = new THREE.Color('#a9c2cf');
  }

  /* --------------------------------------------------------------- ground */

  buildGround() {
    const gm = surfaceMaterial(MATS.grass, 110, 110);
    const ground = mesh(new THREE.PlaneGeometry(880, 880), gm, {
      rot: [-Math.PI / 2, 0, 0], cast: false, receive: true,
    });
    ground.position.y = 0;
    this.root.add(ground);
    this.groundMesh = ground;
    this.ctx.shootables.push(ground);

    // dirt patches / worn areas
    const rng = makeRng(91);
    for (let i = 0; i < 26; i++) {
      const r = rng.range(3, 11);
      const p = new THREE.Mesh(
        new THREE.CircleGeometry(r, 14),
        surfaceMaterial(MATS.dirt, r * 0.2, r * 0.2, 0xa8997c)
      );
      p.rotation.x = -Math.PI / 2;
      const x = rng.range(-100, 100);
      const z = rng.range(-100, 100);
      if (Math.abs(x) < 10 || Math.abs(z) < 10) continue;
      p.position.set(x, 0.015, z);
      p.receiveShadow = true;
      this.root.add(p);
    }
  }

  /* ---------------------------------------------------------------- roads */

  /** Кольцевые трафик-маршруты вокруг кварталов (правая полоса). */
  buildTrafficLoops() {
    const g = this.roadGrid;
    const lane = 1.75;
    const loops = [];
    for (let i = 0; i < g.verticals.length - 1; i++) {
      for (let j = 0; j < g.horizontals.length - 1; j++) {
        const x1 = g.verticals[i], x2 = g.verticals[i + 1];
        const z1 = g.horizontals[j], z2 = g.horizontals[j + 1];
        loops.push([
          [x1 + lane, z1 + lane], [x2 - lane, z1 + lane],
          [x2 - lane, z2 - lane], [x1 + lane, z2 - lane],
        ]);
      }
    }
    this.trafficLoops = loops;
    return loops;
  }

  buildRoads() {
    const grid = this.roadGrid;
    const roadMat = surfaceMaterial(MATS.road, 3, 70, 0xa6a6a6);
    const crossRoadMat = surfaceMaterial(MATS.road, 70, 3, 0xa6a6a6);
    const walkMat = surfaceMaterial(MATS.sidewalk, 2, 70);
    const crossWalkMat = surfaceMaterial(MATS.sidewalk, 70, 2);
    const curbMat = mat('#b9b4a8', { roughness: 0.9 });
    const yellow = mat('#d9ae44', { roughness: 0.8 });
    const white = mat('#e6e1d2', { roughness: 0.8 });
    const walkW = SIDEWALK_OUT - SIDEWALK_IN;
    const gap = SIDEWALK_OUT + 0.2;

    // куски между перекрёстками
    const pieces = (a, b, gaps) => {
      const out = [];
      let cur = a;
      const sorted = gaps.slice().sort((p, q) => p[0] - q[0]);
      for (const [g0, g1] of sorted) {
        if (g1 <= cur || g0 >= b) continue;
        if (g0 > cur) out.push([cur, Math.min(g0, b)]);
        cur = Math.max(cur, g1);
      }
      if (cur < b) out.push([cur, b]);
      return out;
    };

    const vGaps = grid.horizontals.map((z) => [z - gap, z + gap]);
    const hGaps = grid.verticals.map((x) => [x - gap, x + gap]);

    // ---- вертикальные улицы
    for (const x of grid.verticals) {
      const road = box(ROAD_HALF * 2, 0.08, grid.zMax - grid.zMin, roadMat, {
        pos: [x, 0.04, 0], cast: false,
      });
      this.root.add(road);
      this.ctx.shootables.push(road);

      for (const sx of [-1, 1]) {
        const wx = x + sx * (SIDEWALK_IN + walkW / 2);
        for (const [z0, z1] of pieces(grid.zMin, grid.zMax, vGaps)) {
          this.root.add(box(walkW, 0.12, z1 - z0, walkMat, { pos: [wx, 0.06, (z0 + z1) / 2], cast: false }));
          this.root.add(box(0.22, 0.18, z1 - z0, curbMat, { pos: [x + sx * (SIDEWALK_IN + 0.02), 0.09, (z0 + z1) / 2], cast: false }));
        }
      }
      // разметка
      for (let z = grid.zMin + 3; z <= grid.zMax - 3; z += 7.5) {
        if (grid.horizontals.some((hz) => Math.abs(z - hz) < 8)) continue;
        this.root.add(box(0.16, 0.03, 3.4, yellow, { pos: [x, 0.095, z], cast: false }));
      }
      for (const sx of [-1, 1]) {
        for (const [z0, z1] of pieces(grid.zMin + 2, grid.zMax - 2, vGaps)) {
          this.root.add(box(0.12, 0.03, z1 - z0, white, { pos: [x + sx * 4.15, 0.095, (z0 + z1) / 2], cast: false }));
        }
      }
      this.minimapRoads.push({ x, z: 0, w: 9, d: grid.zMax - grid.zMin });
    }

    // ---- горизонтальные улицы
    for (const z of grid.horizontals) {
      const road = box(grid.xMax - grid.xMin, 0.08, 8, crossRoadMat, { pos: [0, 0.046, z], cast: false });
      this.root.add(road);

      for (const sz of [-1, 1]) {
        const wz = z + sz * (SIDEWALK_IN + walkW / 2);
        for (const [x0, x1] of pieces(grid.xMin, grid.xMax, hGaps)) {
          this.root.add(box(x1 - x0, 0.12, walkW, crossWalkMat, { pos: [(x0 + x1) / 2, 0.06, wz], cast: false }));
          this.root.add(box(x1 - x0, 0.18, 0.22, curbMat, { pos: [(x0 + x1) / 2, 0.09, z + sz * (SIDEWALK_IN + 0.02)], cast: false }));
        }
      }
      for (let x = grid.xMin + 3; x <= grid.xMax - 3; x += 7.5) {
        if (grid.verticals.some((vx) => Math.abs(x - vx) < 8)) continue;
        this.root.add(box(3.2, 0.03, 0.14, white, { pos: [x, 0.096, z], cast: false }));
      }
      for (const sz of [-1, 1]) {
        for (const [x0, x1] of pieces(grid.xMin + 2, grid.xMax - 2, hGaps)) {
          this.root.add(box(x1 - x0, 0.03, 0.12, white, { pos: [(x0 + x1) / 2, 0.096, z + sz * 3.35], cast: false }));
        }
      }
      this.minimapRoads.push({ x: 0, z, w: grid.xMax - grid.xMin, d: 8 });
    }

    // ---- угловые площадки на перекрёстках
    for (const x of grid.verticals) {
      for (const z of grid.horizontals) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          this.root.add(box(walkW, 0.12, walkW, walkMat, { pos: [x + sx * 5.6, 0.06, z + sz * 5.6], cast: false }));
        }
      }
    }

    // ---- зебры и стоп-линии на центральном перекрёстке
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        this.root.add(box(0.62, 0.03, 2.6, white, { pos: [-3.9 + i * 1.3, 0.098, sz * 5.2], cast: false }));
      }
      this.root.add(box(8.4, 0.03, 0.3, white, { pos: [0, 0.097, sz * 7.4], cast: false }));
    }
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        this.root.add(box(2.6, 0.03, 0.62, white, { pos: [sx * 5.6, 0.098, -3.4 + i * 1.36], cast: false }));
      }
      this.root.add(box(0.3, 0.03, 8.4, white, { pos: [sx * 7.4, 0.097, 0], cast: false }));
    }

    // ---- подъездные площадки у магазинов
    const drive = surfaceMaterial(MATS.concrete, 4, 6);
    this.root.add(box(9, 0.1, 6.5, drive, { pos: [8.4, 0.05, 20], cast: false }));
    this.root.add(box(9, 0.1, 7.0, drive, { pos: [-8.4, 0.05, -18], cast: false }));
    this.root.add(box(8, 0.1, 5.0, drive, { pos: [9, 0.05, -18], cast: false }));
    this.root.add(box(10, 0.1, 6.0, drive, { pos: [-8.8, 0.05, -57], cast: false }));
  }

  /* ----------------------------------------------------------------- town */

  buildTown() {
    const ctx = this.ctx;

    // store, left side, z = -18
    buildStore(ctx, { x: 17.5 * -1, z: -18, rotY: Math.PI / 2 });
    // diner, right side
    buildDiner(ctx, { x: 16.7, z: -18, rotY: -Math.PI / 2 });
    // clinic left
    buildClinic(ctx, { x: 16.7 * -1, z: 17, rotY: Math.PI / 2 });
    // gas station right
    buildGasStation(ctx, { x: 20, z: 20, rotY: -Math.PI / 2 });

    // houses
    const leftHouses = [-96, -70, -44, 72, 98];
    const rightHouses = [-96, -70, -44, 48, 76, 102];
    const rng = makeRng(1337);
    leftHouses.forEach((z, i) => {
      buildHouse(ctx, {
        x: -16.5, z, rotY: Math.PI / 2,
        w: rng.range(7.4, 9.6), d: rng.range(7.2, 8.6),
        stories: i % 2 === 0 ? 2 : 1,
        seed: 100 + i,
      });
    });
    rightHouses.forEach((z, i) => {
      buildHouse(ctx, {
        x: 16.5, z, rotY: -Math.PI / 2,
        w: rng.range(7.4, 9.6), d: rng.range(7.2, 8.6),
        stories: i % 3 === 0 ? 2 : 1,
        seed: 200 + i,
      });
    });

    // church on the north-west lot
    buildChurch(ctx, { x: -19, z: 45, rotY: Math.PI / 2 });

    // park
    buildPark(ctx, -36, -30);

    // water tower
    buildWaterTower(ctx, -40, -62);

    // trailer park
    buildTrailer(ctx, -45, 20, 0.35, '#cfcabc');
    buildTrailer(ctx, -46, 33, -0.2, '#c2c8c4');
    buildTrailer(ctx, -52, 44, 0.75, '#d3c5ac');

    // scrapyard east
    buildScrapyard(ctx, { x: 52, z: 32, rotY: -0.15 });

    // barn + farm
    buildBarn(ctx, { x: 42, z: -62, rotY: 0.25 });

    // оружейный магазин на главной (левая сторона, южнее перекрёстка)
    buildGunShop(ctx, { x: -16.5, z: -57, rotY: Math.PI / 2 });
    // полицейский участок у перекрёстка, западнее главной
    buildPoliceStation(ctx, { x: -32, z: 14, rotY: Math.PI });

    // дома на новых улицах — северная и южная объездные
    const beltHouses = [
      { x: -62, z: -134, rotY: 0, seed: 301, stories: 1 },
      { x: -32, z: -134, rotY: 0, seed: 302, stories: 2 },
      { x: 30, z: -134, rotY: 0, seed: 303, stories: 1 },
      { x: 62, z: -134, rotY: 0, seed: 304, stories: 2 },
      { x: -46, z: -115, rotY: Math.PI, seed: 305, stories: 1 },
      { x: 46, z: -115, rotY: Math.PI, seed: 306, stories: 1 },
      { x: -58, z: 134, rotY: Math.PI, seed: 307, stories: 2 },
      { x: -24, z: 134, rotY: Math.PI, seed: 308, stories: 1 },
      { x: 36, z: 134, rotY: Math.PI, seed: 309, stories: 1 },
      { x: 66, z: 134, rotY: Math.PI, seed: 310, stories: 2 },
      { x: -40, z: 116, rotY: 0, seed: 311, stories: 1 },
      { x: 30, z: 116, rotY: 0, seed: 312, stories: 1 },
      { x: 94, z: -60, rotY: Math.PI / 2, seed: 313, stories: 2 },
      { x: 116, z: 40, rotY: -Math.PI / 2, seed: 314, stories: 1 },
      { x: -116, z: -40, rotY: Math.PI / 2, seed: 315, stories: 2 },
      { x: -116, z: 30, rotY: Math.PI / 2, seed: 316, stories: 1 },
    ];
    for (const h of beltHouses) {
      buildHouse(ctx, {
        x: h.x, z: h.z, rotY: h.rotY,
        w: rng.range(7.4, 9.4), d: rng.range(7.0, 8.4),
        stories: h.stories, seed: h.seed,
      });
    }

    // промышленная зона у восточной объездной
    buildWarehouse(ctx, { x: 86, z: -34, rotY: -Math.PI / 2, w: 20, d: 14, h: 6.4, color: '#8d9296' });
    buildWarehouse(ctx, { x: 86, z: -62, rotY: -Math.PI / 2, w: 16, d: 12, h: 5.4, color: '#9a8f86' });
    buildWarehouse(ctx, { x: 86, z: 58, rotY: -Math.PI / 2, w: 22, d: 15, h: 6.8, color: '#7f8a90' });

    // пруд на юго-западе
    buildPond(ctx, -78, 96, 26);

    // почтовые ящики у домов на главной
    for (const [mx, mz, mr] of [[-9.8, -70, 0], [-9.8, -96, 0], [9.8, -70, Math.PI], [9.8, 48, Math.PI], [-9.8, 72, 0], [9.8, 102, Math.PI]]) {
      this.root.add(buildMailbox(ctx, mx, mz, mr));
    }

    // billboards
    buildBillboard(ctx, -26, 70, Math.PI / 2, 'ЯРМАРКА ОКРУГА МЭЙСОН', 'СУББОТА · 9:00 · ГЛАВНАЯ УЛИЦА');
    buildBillboard(ctx, 26, -88, -Math.PI / 2, 'СВЕЖАЯ КУКУРУЗА', 'ФЕРМА ДОЙЛА · 2 МИЛИ');

    // bus stops
    this.busStops = [
      { x: 8.1, z: -30, rotY: -Math.PI / 2, label: '4 · ЦЕНТР' },
      { x: -8.1, z: 26, rotY: Math.PI / 2, label: '4 · ВОКЗАЛ' },
      { x: 8.1, z: 66, rotY: -Math.PI / 2, label: '7 · ФЕРМА' },
    ];
    for (const b of this.busStops) buildBusStop(ctx, b.x, b.z, b.rotY, b.label);

    // welcome sign
    const ws = new THREE.Group();
    ws.position.set(-9.5, 0, -108);
    ws.rotation.y = 0.08;
    ws.add(box(0.3, 4.4, 0.3, MATS.darkWood, { pos: [-2.3, 2.2, 0] }));
    ws.add(box(0.3, 4.4, 0.3, MATS.darkWood, { pos: [2.3, 2.2, 0] }));
    ws.add(box(6.2, 2.6, 0.25, MATS.darkWood, { pos: [0, 3.4, 0] }));
    const wsFace = signBoardFace({
      text: 'HOLLOW CREEK', sub: 'НАСЕЛЕНИЕ 1 204 · ОКРУГ МЭЙСОН', bg: '#3c4a3c', fg: '#efe4ca', accent: '#d9ae44', key: 'welcome', w: 1024, h: 420, size: 0.3,
    }, 5.9, 2.3);
    wsFace.position.set(0, 3.4, 0.16);
    ws.add(wsFace);
    this.root.add(ws);
    addCollider(ctx, -9.5, -108, 6.2, 0.4, 4.5, 0, 0, 0, 0, 'sign');

    this.minimapBuildings = ctx.minimap;

    // car spawns
    this.carSpawns = [
      { x: -3.3, z: -33, rotY: Math.PI, type: 'pickup', color: '#7a4a35' },
      { x: 3.4, z: 12, rotY: 0, type: 'sedan', color: '#42586b' },
      { x: 3.3, z: 40, rotY: Math.PI, type: 'sedan', color: '#8a7a4a' },
      { x: -3.4, z: 58, rotY: 0, type: 'pickup', color: '#4a5f4a' },
      { x: -9.7, z: -31.5, rotY: Math.PI / 2, type: 'sedan', color: '#8b3a2f' },
      { x: -9.7, z: -5.5, rotY: Math.PI / 2, type: 'pickup', color: '#5b6b70' },
      { x: 15.2, z: 14.5, rotY: -Math.PI / 2, type: 'sedan', color: '#c2b39a' },
      { x: 11.5, z: -22, rotY: 0, type: 'van', color: '#7d8570' },
      { x: 86, z: -26, rotY: Math.PI / 2, type: 'van', color: '#8a8f7a' },
      { x: 86, z: 16, rotY: -Math.PI / 2, type: 'pickup', color: '#5a6a72' },
      { x: -30, z: 22, rotY: 0, type: 'sedan', color: '#2f3d4a' },
      { x: 3.3, z: 88, rotY: 0, type: 'sedan', color: '#7a4a35' },
    ];
  }

  /* ---------------------------------------------------------- countryside */

  buildCountryside() {
    const ctx = this.ctx;
    const rng = makeRng(4242);

    // pastures & farm fences
    const fenceRuns = [
      { x: 30, z: -18, len: 46, rotY: Math.PI / 2 },
      { x: 64, z: -18, len: 46, rotY: Math.PI / 2 },
      { x: 47, z: 5, len: 34, rotY: 0 },
      { x: 47, z: -41, len: 34, rotY: 0 },
    ];
    for (const f of fenceRuns) {
      const fg = makeFarmFence(f.len);
      fg.position.set(f.x, 0, f.z);
      fg.rotation.y = f.rotY;
      this.root.add(fg);
    }

    // corn field (instanced)
    const cornGeo = new THREE.ConeGeometry(0.28, 1.7, 5);
    const cornMat = mat('#7d8f45', { roughness: 1, flatShading: true });
    const corn = new THREE.InstancedMesh(cornGeo, cornMat, 1500);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    let ci = 0;
    for (let x = 26; x < 62 && ci < 1500; x += 1.6) {
      for (let z = -37; z < -6 && ci < 1500; z += 2.4) {
        if (rng.chance(0.12)) continue;
        pos.set(x + rng.range(-0.3, 0.3), 0.85, z + rng.range(-0.3, 0.3));
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, 6.28));
        sc.set(rng.range(0.85, 1.15), rng.range(0.8, 1.3), rng.range(0.85, 1.15));
        m.compose(pos, q, sc);
        corn.setMatrixAt(ci++, m);
      }
    }
    corn.count = ci;
    corn.castShadow = false;
    corn.receiveShadow = true;
    corn.userData.noMerge = true;
    this.root.add(corn);

    // hay bales in the pasture
    for (let i = 0; i < 6; i++) {
      const b = buildHayBale(rng, 33 + (i % 3) * 3.2, 2 + Math.floor(i / 3) * 3.2, rng.range(0, 3));
      this.root.add(b);
    }

    // scattered trees
    const treeSpots = [];
    const avoid = (x, z) => {
      if (Math.abs(x) < 8.4 || Math.abs(z) < 8.4) return true;
      for (const c of ctx.colliders) {
        if (x > c.minX - 2 && x < c.maxX + 2 && z > c.minZ - 2 && z < c.maxZ + 2) return true;
      }
      for (const t of treeSpots) {
        if ((x - t[0]) ** 2 + (z - t[1]) ** 2 < 16) return true;
      }
      return false;
    };
    const R = MAP_HALF - 8;
    let guard = 0;
    while (treeSpots.length < 150 && guard++ < 9000) {
      const x = rng.range(-R, R);
      const z = rng.range(-R, R);
      if (avoid(x, z)) continue;
      // keep the town core sparse
      if (Math.abs(x) < 26 && Math.abs(z) < 60 && rng.chance(0.75)) continue;
      treeSpots.push([x, z]);
    }
    for (let i = 0; i < treeSpots.length; i++) {
      const [x, z] = treeSpots[i];
      const kind = rng.chance(0.42) ? 'pine' : 'oak';
      const t = makeTree(rng, kind, rng.range(0.8, 1.45));
      t.position.set(x, 0, z);
      this.root.add(t);
      blocker(this.ctx, t, 0.9, 2.8, 0.9, 0, 1.4, 0);
      this.root.add(blobShadow(kind === 'pine' ? 1.5 : 1.8, 0.2).translateX(x).translateZ(z));
    }

    // rocks and bushes in the outskirts
    for (let i = 0; i < 60; i++) {
      const x = rng.range(-R, R);
      const z = rng.range(-R, R);
      if (Math.abs(x) < 9 || Math.abs(z) < 9) continue;
      if (rng.chance(0.5)) {
        const r = makeRock(rng, rng.range(0.7, 1.6));
        r.position.set(x, 0, z);
        this.root.add(r);
      } else {
        const b = makeBush(rng, rng.range(1, 1.9));
        b.position.set(x, 0, z);
        this.root.add(b);
      }
    }

    // distant hills
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x71875a, roughness: 1, flatShading: true });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const dist = rng.range(268, 360);
      const hill = mesh(new THREE.IcosahedronGeometry(rng.range(26, 52), 1), hillMat, {
        pos: [Math.cos(a) * dist, rng.range(-16, -6), Math.sin(a) * dist],
        cast: false, receive: false,
      });
      hill.scale.set(rng.range(1.8, 2.8), rng.range(0.5, 0.95), rng.range(1.8, 2.8));
      hill.rotation.y = rng.range(0, 6);
      this.root.add(hill);
    }

    // boundary colliders (invisible walls)
    const B = this.bounds.max;
    const BL = MAP_HALF * 2 + 4;
    for (const [x, z, w, d] of [[0, B, BL, 2], [0, -B, BL, 2], [B, 0, 2, BL], [-B, 0, 2, BL]]) {
      this.ctx.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: -2, maxY: 30, kind: 'bounds' });
    }
  }

  /* --------------------------------------------------------- small details */

  buildStreetDetails() {
    const ctx = this.ctx;
    const rng = makeRng(808);

    // streetlights along the main road
    const lightZs = [-92, -66, -40, -14, 12, 38, 64, 90];
    for (const z of lightZs) {
      this.root.add(buildStreetlight(ctx, -7.6, z, 0));
      this.root.add(buildStreetlight(ctx, 7.6, z + 12, Math.PI));
    }

    // power poles + wires
    const poleZs = [];
    for (let z = -104; z <= 104; z += 26) {
      poleZs.push(z);
      this.root.add(buildPowerPole(ctx, -11.5, z, 0));
    }
    const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2a26, transparent: true, opacity: 0.75 });
    for (let i = 0; i < poleZs.length - 1; i++) {
      for (const off of [-1.1, -0.55, 0.55, 1.1]) {
        const pts = [];
        const z0 = poleZs[i], z1 = poleZs[i + 1];
        for (let s = 0; s <= 8; s++) {
          const t = s / 8;
          const sag = Math.sin(t * Math.PI) * 0.9;
          pts.push(new THREE.Vector3(-11.5 + off, 7.62 - sag, z0 + (z1 - z0) * t));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        this.root.add(new THREE.Line(geo, wireMat));
      }
    }

    // hydrant
    const hyd = new THREE.Group();
    hyd.position.set(8.2, 0, -8.5);
    hyd.add(cyl(0.16, 0.2, 0.75, mat('#b8402f', { roughness: 0.6 }), 10, { pos: [0, 0.38, 0] }));
    hyd.add(mesh(new THREE.SphereGeometry(0.17, 10, 8), mat('#b8402f', { roughness: 0.6 }), { pos: [0, 0.78, 0] }));
    hyd.add(cyl(0.07, 0.07, 0.4, mat('#b8402f'), 8, { pos: [0, 0.55, 0], rot: [0, 0, Math.PI / 2] }));
    this.root.add(hyd);

    // stop signs
    const stopMat = mat('#a83a2c', { roughness: 0.7 });
    for (const [x, z, ry] of [[8.0, 7.0, 0], [-8.0, -7.0, Math.PI]]) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      g.add(cyl(0.05, 0.05, 2.4, MATS.metal, 6, { pos: [0, 1.2, 0] }));
      const oct = cyl(0.42, 0.42, 0.05, stopMat, 8, { pos: [0, 2.4, 0], rot: [Math.PI / 2, 0, 0] });
      g.add(oct);
      const face = signBoardFace({ text: 'STOP', sub: '', bg: '#a83a2c', fg: '#f4ecd9', accent: '#a83a2c', border: false, key: 'stop', w: 256, h: 256, size: 0.28 }, 0.6, 0.6);
      face.position.set(0, 2.4, 0.04);
      g.add(face);
      this.root.add(g);
    }

    // speed limit sign
    const sp = new THREE.Group();
    sp.position.set(-8.0, 0, -52);
    sp.rotation.y = Math.PI / 2;
    sp.add(cyl(0.05, 0.05, 2.6, MATS.metal, 6, { pos: [0, 1.3, 0] }));
    sp.add(box(0.9, 1.15, 0.05, MATS.white, { pos: [0, 2.5, 0] }));
    const spFace = signBoardFace({ text: '45', sub: 'СПИД-ЛИМИТ', bg: '#f0eadb', fg: '#26241f', accent: '#26241f', key: 'speed', w: 256, h: 320, size: 0.36 }, 0.82, 1.05);
    spFace.position.set(0, 2.5, 0.04);
    sp.add(spFace);
    this.root.add(sp);

    // benches / bins near the shops
    this.root.add(buildBench(-7.4, -24.5, Math.PI / 2));
    this.root.add(buildBench(-7.4, -11.5, Math.PI / 2));
    this.root.add(buildBench(7.4, 34, -Math.PI / 2));
    this.root.add(buildBench(-7.4, 36, Math.PI / 2));
    this.root.add(buildTrashBin(-7.2, -26));
    this.root.add(buildTrashBin(7.2, -12.5));
    this.root.add(buildTrashBin(-7.2, 12));
    this.root.add(buildTrashBin(7.2, 45));

    // phone booth by the store
    const booth = new THREE.Group();
    booth.position.set(-7.9, 0, -9.2);
    booth.add(box(1.0, 2.3, 1.0, MATS.darkMetal, { pos: [0, 1.15, 0] }));
    booth.add(box(0.8, 1.6, 0.06, MATS.glass, { pos: [0, 1.5, 0.5], cast: false }));
    booth.add(box(1.1, 0.14, 1.1, mat('#a83a2c'), { pos: [0, 2.36, 0] }));
    this.root.add(booth);
    addCollider(ctx, 0, 0, 1.1, 1.1, 2.4, 0, -7.9, -9.2, 0, 'booth');

    // pallets & crates in a few back lots
    for (let i = 0; i < 8; i++) {
      const x = rng.range(-90, 90);
      const z = rng.range(-90, 90);
      if (Math.abs(x) < 10 || Math.abs(z) < 10) continue;
      const c = box(rng.range(0.6, 1.1), rng.range(0.5, 0.9), rng.range(0.6, 1.1), MATS.wood, {
        pos: [x, 0.4, z], rot: [0, rng.range(0, 3), 0],
      });
      this.root.add(c);
    }

    // mailboxes / fence posts along the road for a lived-in feel
    for (let i = 0; i < 10; i++) {
      const z = -100 + i * 21;
      const side = i % 2 ? 1 : -1;
      const mg = new THREE.Group();
      mg.position.set(side * 7.1, 0, z);
      mg.add(box(0.09, 1.0, 0.09, MATS.darkWood, { pos: [0, 0.5, 0] }));
      mg.add(box(0.3, 0.26, 0.5, mat('#5a6a6c', { roughness: 0.7 }), { pos: [0, 1.1, 0] }));
      this.root.add(mg);
    }

    // outdoor picnic tables near the diner
    for (let i = 0; i < 2; i++) {
      const t = new THREE.Group();
      t.position.set(10.5, 0, -9 - i * 4.5);
      t.add(box(2.2, 0.1, 0.9, MATS.wood, { pos: [0, 0.78, 0] }));
      for (const sx of [-0.9, 0.9]) t.add(box(0.12, 0.74, 0.8, MATS.wood, { pos: [sx, 0.39, 0] }));
      for (const sz of [-1, 1]) t.add(box(2.2, 0.08, 0.32, MATS.wood, { pos: [0, 0.44, sz * 0.7] }));
      this.root.add(t);
    }

    // tractor in the field
    const tractor = new THREE.Group();
    tractor.position.set(26, 0, -45);
    tractor.rotation.y = -0.7;
    tractor.add(box(1.4, 1.0, 2.2, mat('#4b6b3f', { roughness: 0.7 }), { pos: [0, 0.95, 0] }));
    tractor.add(box(1.0, 0.7, 0.9, mat('#3f5a36', { roughness: 0.7 }), { pos: [0, 1.75, -0.35] }));
    tractor.add(box(1.06, 0.55, 0.12, MATS.glass, { pos: [0, 1.8, 0.12], cast: false }));
    tractor.add(cyl(0.28, 0.28, 0.16, MATS.darkMetal, 10, { pos: [0, 2.15, -0.9], rot: [Math.PI / 2, 0, 0] }));
    for (const sx of [-0.85, 0.85]) {
      tractor.add(cyl(0.72, 0.72, 0.34, MATS.rubber, 14, { pos: [sx, 0.72, -0.55], rot: [0, 0, Math.PI / 2] }));
      tractor.add(cyl(0.72, 0.72, 0.36, mat('#8a7a4a', { roughness: 0.9 }), 12, { pos: [sx, 0.72, -0.55], rot: [0, 0, Math.PI / 2] }));
      tractor.add(cyl(0.38, 0.38, 0.26, MATS.rubber, 12, { pos: [sx * 0.9, 0.38, 0.95], rot: [0, 0, Math.PI / 2] }));
    }
    this.root.add(tractor);

    // a couple of picket-fenced empty lots
    for (const [x, z, len, ry] of [[-24, -88, 12, 0], [26, 92, 14, 0]]) {
      const f = makeFence(len);
      f.position.set(x, 0, z);
      f.rotation.y = ry;
      this.root.add(f);
    }

    // puddles
    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x4b5a5e, roughness: 0.12, metalness: 0.5, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 5; i++) {
      const p = mesh(new THREE.CircleGeometry(rand(0.8, 2.2), 14), puddleMat, {
        pos: [rand(-30, 30), 0.1, rand(-60, 60)], rot: [-Math.PI / 2, 0, 0], cast: false,
      });
      p.scale.set(1, rand(0.5, 0.9), 1);
      this.root.add(p);
    }
  }


  /* -------------------------------------------------------------- районы */

  /**
   * Внешние районы за старым кольцом: промзона на востоке, фермы на юге,
   * северный пригород и трейлерный парк на западе. Плюс указатели районов.
   */
  buildDistricts() {
    const ctx = this.ctx;
    const rng = makeRng(90210);

    /* ---------------- промзона: восточный пояс (x 110..200) ---------- */
    buildWarehouse(ctx, { x: 140, z: -70, rotY: -Math.PI / 2, w: 18, d: 13, h: 6.2, color: '#8b8f92' });
    buildWarehouse(ctx, { x: 140, z: -18, rotY: -Math.PI / 2, w: 22, d: 15, h: 7.0, color: '#9a948a' });
    buildWarehouse(ctx, { x: 140, z: 34, rotY: -Math.PI / 2, w: 16, d: 12, h: 5.6, color: '#828b8d' });
    buildWarehouse(ctx, { x: 186, z: 78, rotY: -Math.PI / 2, w: 26, d: 18, h: 8.2, color: '#7d8489' });

    // контейнерная площадка
    const containerColors = ['#a8562f', '#2f5a6a', '#7a6a2f', '#5a6a4a', '#8a3a2f', '#3f4a5a'];
    const yardX = 168;
    const yardZ = -6;
    this.root.add(box(46, 0.1, 40, surfaceMaterial(MATS.concrete, 8, 8), { pos: [yardX, 0.05, yardZ], cast: false }));
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        const cx = yardX - 18 + col * 6.4 + rng.range(-0.3, 0.3);
        const cz = yardZ - 12 + row * 9 + rng.range(-0.4, 0.4);
        const stack = rng.int(0, 2);
        for (let k = 0; k <= stack; k++) {
          const matC = mat(containerColors[(row + col + k) % containerColors.length], { roughness: 0.82 });
          this.root.add(box(6.0, 2.5, 2.6, matC, { pos: [cx, 1.25 + k * 2.52, cz], rot: [0, rng.range(-0.03, 0.03), 0] }));
        }
        addCollider(ctx, 0, 0, 6.2, 2.8, 2.5 * (stack + 1), 0, cx, cz, 0, 0, 'container');
      }
    }

    // силосы и эстакада
    for (let i = 0; i < 3; i++) {
      const sx = 126 + i * 5.4;
      const sz = 92;
      this.root.add(cyl(2.2, 2.2, 12, MATS.metal, 16, { pos: [sx, 6, sz] }));
      this.root.add(cyl(0.4, 2.3, 2.4, MATS.darkMetal, 16, { pos: [sx, 13.2, sz] }));
      addCircleCollider(ctx, sx, sz, 2.3, 12, 0);
    }

    // фонари и разметка
    for (let i = 0; i < 6; i++) {
      this.root.add(buildStreetlight(ctx, 112.5, -92 + i * 34, Math.PI / 2));
      this.root.add(buildStreetlight(ctx, 148.5, -76 + i * 34, -Math.PI / 2));
    }
    // сетчатый забор вокруг площадки
    for (const [fx, fz, len, ry] of [[yardX, yardZ - 21, 46, 0], [yardX, yardZ + 21, 46, 0], [yardX - 23, yardZ, 42, Math.PI / 2], [yardX + 23, yardZ, 42, Math.PI / 2]]) {
      const f = makeFarmFence(len);
      f.position.set(fx, 0, fz);
      f.rotation.y = ry;
      this.root.add(f);
    }

    /* ---------------- северный пригород (z -150..-205) --------------- */
    const northHouses = [
      { x: -74, z: -170, rotY: 0 }, { x: -40, z: -174, rotY: 0 }, { x: -6, z: -170, rotY: 0 },
      { x: 30, z: -174, rotY: 0 }, { x: 64, z: -170, rotY: 0 },
      { x: -56, z: -196, rotY: Math.PI }, { x: 20, z: -196, rotY: Math.PI }, { x: 66, z: -196, rotY: Math.PI },
    ];
    northHouses.forEach((h, i) => {
      buildHouse(ctx, {
        x: h.x, z: h.z, rotY: h.rotY,
        w: rng.range(7.4, 9.4), d: rng.range(7.0, 8.4),
        stories: i % 3 === 0 ? 2 : 1, seed: 900 + i,
      });
    });
    for (let i = 0; i < 5; i++) this.root.add(buildStreetlight(ctx, 7.6, -150 - i * 26, Math.PI));

    /* ---------------- фермы на юге (z 120..205) --------------------- */
    buildBarn(ctx, { x: 62, z: 168, rotY: 0.42 });
    buildBarn(ctx, { x: -58, z: 176, rotY: -0.3 });
    for (let i = 0; i < 2; i++) {
      const sx = 30 + i * 5.2;
      this.root.add(cyl(2.0, 2.0, 11, MATS.metal, 14, { pos: [sx, 5.5, 152] }));
      this.root.add(cyl(0.35, 2.1, 2.2, MATS.darkMetal, 14, { pos: [sx, 12.1, 152] }));
      addCircleCollider(ctx, sx, 152, 2.1, 11, 0);
    }
    for (let i = 0; i < 10; i++) {
      this.root.add(buildHayBale(rng, rng.range(-90, 90), rng.range(130, 200), rng.range(0, 3)));
    }
    // кукурузное поле
    const cornGeo = new THREE.ConeGeometry(0.3, 1.8, 5);
    const cornMat = mat('#7f9147', { roughness: 1, flatShading: true });
    const corn = new THREE.InstancedMesh(cornGeo, cornMat, 1400);
    const mtx = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const pnt = new THREE.Vector3();
    let ci = 0;
    for (let x = -20; x < 24 && ci < 1400; x += 1.7) {
      for (let z = 132; z < 158 && ci < 1400; z += 2.3) {
        if (rng.chance(0.14)) continue;
        pnt.set(x + rng.range(-0.3, 0.3), 0.9, z + rng.range(-0.3, 0.3));
        quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, 6.28));
        scl.set(rng.range(0.85, 1.15), rng.range(0.8, 1.3), rng.range(0.85, 1.15));
        mtx.compose(pnt, quat, scl);
        corn.setMatrixAt(ci++, mtx);
      }
    }
    corn.count = ci;
    corn.castShadow = false;
    corn.receiveShadow = true;
    corn.userData.noMerge = true;
    this.root.add(corn);

    /* ---------------- трейлерный парк на западе --------------------- */
    const trailerColors = ['#cfcabc', '#c2c8c4', '#d3c5ac', '#bdb4a4', '#c8c0b0', '#b0b8bc'];
    for (let i = 0; i < 6; i++) {
      buildTrailer(ctx, -150 - (i % 3) * 11, -40 + Math.floor(i / 3) * 34 + i * 4, rng.range(-0.5, 0.5), trailerColors[i]);
    }
    for (let i = 0; i < 4; i++) {
      buildTrailer(ctx, -186 - (i % 2) * 9, 20 + i * 15, rng.range(-0.6, 0.6), trailerColors[(i + 3) % trailerColors.length]);
    }
    // фонарный столб и общая сушилка
    this.root.add(buildStreetlight(ctx, -141, 12, -Math.PI / 2));
    this.root.add(buildStreetlight(ctx, -141, -34, -Math.PI / 2));

    /* ---------------- указатели районов ----------------------------- */
    const signs = [
      { x: 96, z: -3.6, rotY: Math.PI / 2, name: 'ПРОМЗОНА', sub: 'СКЛАДЫ · ТОЛЬКО ДЛЯ СВОИХ' },
      { x: -96, z: -3.6, rotY: -Math.PI / 2, name: 'ТРЕЙЛЕРНЫЙ ПАРК', sub: 'ТИШЕ, ЧЕМ КАЖЕТСЯ' },
      { x: 3.6, z: 118, rotY: Math.PI, name: 'ФЕРМЫ', sub: 'ОКРУГ МЭЙСОН · ДОЙЛ И КО' },
      { x: -3.6, z: -140, rotY: 0, name: 'СЕВЕРНЫЙ ПРИГОРОД', sub: 'СПАЛЬНЫЙ РАЙОН' },
    ];
    for (const sg of signs) {
      const g = new THREE.Group();
      g.position.set(sg.x, 0, sg.z);
      g.rotation.y = sg.rotY;
      g.add(box(0.22, 3.2, 0.22, MATS.darkWood, { pos: [-1.7, 1.6, 0] }));
      g.add(box(0.22, 3.2, 0.22, MATS.darkWood, { pos: [1.7, 1.6, 0] }));
      g.add(box(4.4, 1.5, 0.18, MATS.darkWood, { pos: [0, 3.0, 0] }));
      const face = signBoardFace({
        text: sg.name, sub: sg.sub, bg: '#2f3a34', fg: '#efe4ca', accent: '#d9ae44',
        key: 'dist-' + sg.name, w: 1024, h: 340, size: 0.34,
      }, 4.2, 1.3);
      face.position.set(0, 3.0, 0.12);
      g.add(face);
      this.root.add(g);
      addCollider(ctx, 0, 0, 4.6, 0.3, 3.6, 0, sg.x, sg.z, sg.rotY, 'sign');
    }

    /* ---------------- жизнь на новых улицах ------------------------- */
    for (const [x, z, ry] of [[-70, -168, 0], [-34, -172, 0], [3, -168, 0], [36, -172, 0], [-150, -36, Math.PI / 2], [136, -60, Math.PI], [60, 164, 1.6], [-54, 172, -0.4]]) {
      this.idleSpots.push({ x, z, rotY: ry });
    }
    // машины в новых районах
    this.carSpawns.push(
      { x: 122, z: -44, rotY: Math.PI / 2, type: 'van', color: '#8a8f7a' },
      { x: 160, z: 30, rotY: -Math.PI / 2, type: 'pickup', color: '#5a6a72' },
      { x: -148, z: -20, rotY: Math.PI / 2, type: 'sedan', color: '#7a4a35' },
      { x: -172, z: 42, rotY: -Math.PI / 2, type: 'pickup', color: '#4a5f4a' },
      { x: 40, z: 150, rotY: Math.PI, type: 'pickup', color: '#6a5a3a' },
      { x: -40, z: -160, rotY: 0, type: 'sedan', color: '#42586b' }
    );
  }

  /* --------------------------------------------------------------- scatter */

  buildGrassAndFlowers() {
    const rng = makeRng(777);
    const planes = [];
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PlaneGeometry(0.62, 0.54, 1, 1);
      pl.translate(0, 0.27, 0);
      pl.rotateY((i / 3) * Math.PI);
      planes.push(pl);
    }
    const tuftGeo = mergeGeometries(planes, false);
    const tuftMat = new THREE.MeshStandardMaterial({
      map: grassTuftTexture(), alphaTest: 0.42, side: THREE.DoubleSide,
      roughness: 0.95, color: 0xd8e0c4,
    });
    // keep tufts off the paved lots around buildings
    const lots = (this.ctx.minimap ?? []).map((b) => ({
      x0: b.x - b.w / 2 - 4.5, x1: b.x + b.w / 2 + 4.5,
      z0: b.z - b.d / 2 - 4.5, z1: b.z + b.d / 2 + 4.5,
    }));
    const onLot = (x, z) => lots.some((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1);
    const count = 3200;
    const grass = new THREE.InstancedMesh(tuftGeo, tuftMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    while (n < count) {
      const x = rng.range(-98, 98);
      const z = rng.range(-98, 98);
      if (Math.abs(x) < 11.5 || Math.abs(z) < 11.5) continue;
      if (x > 24 && x < 64 && z > -40 && z < -4) continue;
      if (x > 8 && x < 24 && z > 12 && z < 26) continue;
      if (onLot(x, z)) continue;
      pos.set(x, 0, z);
      q.setFromAxisAngle(up, rng.range(0, 6.28));
      const s = rng.range(0.75, 1.5);
      scl.set(s * rng.range(0.85, 1.15), s * rng.range(0.8, 1.3), s);
      m.compose(pos, q, scl);
      grass.setMatrixAt(n++, m);
    }
    grass.castShadow = false;
    grass.receiveShadow = true;
    grass.userData.noMerge = true;
    this.root.add(grass);

    // flowers
    const flowerGeo = new THREE.SphereGeometry(0.06, 5, 4);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, 420);
    const col = new THREE.Color();
    let fi = 0;
    while (fi < 420) {
      const x = rng.range(-85, 85);
      const z = rng.range(-85, 85);
      if (Math.abs(x) < 7.5 || Math.abs(z) < 7.5) continue;
      pos.set(x, 0.22, z);
      q.identity();
      scl.setScalar(rng.range(0.7, 1.3));
      m.compose(pos, q, scl);
      flowers.setMatrixAt(fi, m);
      col.set(pick(['#e8d98a', '#e6e2d6', '#d98c8c', '#c8a6d8', '#f0c070']));
      flowers.setColorAt(fi, col);
      fi++;
    }
    flowers.instanceColor.needsUpdate = true;
    flowers.castShadow = false;
    flowers.userData.noMerge = true;
    this.root.add(flowers);
  }

  buildSkyClouds() {
    const rng = makeRng(31);
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xfdf6e6, transparent: true, opacity: 0.82, fog: false });
    for (let i = 0; i < 11; i++) {
      const c = new THREE.Group();
      const a = rng.range(0, 6.28);
      const dist = rng.range(120, 320);
      c.position.set(Math.cos(a) * dist, rng.range(65, 115), Math.sin(a) * dist);
      const puffs = rng.int(3, 5);
      for (let p = 0; p < puffs; p++) {
        const s = rng.range(8, 20);
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), cloudMat);
        puff.position.set(rng.range(-18, 18), rng.range(-4, 4), rng.range(-10, 10));
        puff.scale.y = rng.range(0.35, 0.55);
        c.add(puff);
      }
      c.rotation.y = rng.range(0, 3);
      this.root.add(c);
    }
  }

  /* -------------------------------------------------------------- finalize */

  /** Коллайдеры для мелких пропсов (лавки, урны, бочки, ящики, деревья…). */
  collectPropColliders() {
    const tmp = new THREE.Box3();
    const found = [];
    this.root.traverse((o) => {
      if (!o.userData?.solid) return;
      if (o.parent?.userData?.solid) return;
      found.push(o);
    });
    for (const o of found) {
      const solid = o.userData.solid;
      o.updateWorldMatrix(true, true);
      tmp.setFromObject(o);
      if (!Number.isFinite(tmp.min.x)) continue;
      const cx = (tmp.min.x + tmp.max.x) / 2;
      const cz = (tmp.min.z + tmp.max.z) / 2;
      if (solid.circle) {
        const r = Math.max(0.16, solid.r);
        this.ctx.colliders.push({
          shape: 'circle', x: cx, z: cz, r,
          minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r,
          minY: 0, maxY: Math.max(0.5, solid.h ?? 1), kind: 'prop',
        });
      } else {
        const pad = 0.04;
        this.ctx.colliders.push({
          minX: tmp.min.x - pad, maxX: tmp.max.x + pad,
          minZ: tmp.min.z - pad, maxZ: tmp.max.z + pad,
          minY: 0, maxY: Math.max(0.5, solid.h ?? tmp.max.y), kind: 'prop',
        });
      }
    }
  }

  /** Разрушаемые объекты: HP, коллайдеры, попадание пуль. */
  collectDestructibles() {
    const entries = [];
    const hasFlaggedAncestor = (o) => {
      let p = o.parent;
      while (p && p !== this.root) {
        if (p.userData?.destructible) return true;
        p = p.parent;
      }
      return false;
    };
    this.root.traverse((o) => {
      if (!o.userData?.destructible) return;
      if (hasFlaggedAncestor(o)) return;
      o.updateWorldMatrix(true, true);
      const b3 = new THREE.Box3().setFromObject(o);
      if (!Number.isFinite(b3.min.x)) return;
      entries.push({
        info: o.userData.destructible,
        obj: o,
        box: b3,
        hp: o.userData.destructible.hp,
        maxHp: o.userData.destructible.hp,
        broken: false,
        colliders: [],
      });
    });
    for (const e of entries) {
      e.obj.traverse((m) => {
        if (m.isMesh) {
          m.userData.weak = e;
          this.ctx.shootables.push(m);
        }
      });
    }
    // связываем коллайдеры с объектами по центру и размеру
    for (const e of entries) {
      const b = e.box;
      const cw = b.max.x - b.min.x;
      const cd = b.max.z - b.min.z;
      for (const c of this.ctx.colliders) {
        if (c.kind === 'bounds' || c.kind === 'house' || c.kind === 'store' || c.kind === 'diner') continue;
        const ccx = c.shape === 'circle' ? c.x : (c.minX + c.maxX) / 2;
        const ccz = c.shape === 'circle' ? c.z : (c.minZ + c.maxZ) / 2;
        if (ccx < b.min.x - 0.6 || ccx > b.max.x + 0.6) continue;
        if (ccz < b.min.z - 0.6 || ccz > b.max.z + 0.6) continue;
        if (c.maxY > b.max.y + 0.7) continue;
        if (c.maxX - c.minX > cw + 1.5 || c.maxZ - c.minZ > cd + 1.5) continue;
        c.weak = e;
        e.colliders.push(c);
      }
    }
    this.destructibles = entries;
    return entries;
  }

  finalize() {
    this.root.updateMatrixWorld(true);
    this.collectPropColliders();
    this.collectDestructibles();
    // collect colliders / shootables / minimap from ctx
    this.colliders = this.ctx.colliders;
    this.shootables = this.ctx.shootables;
    this.interactables = this.ctx.interactables;
    this.platforms = this.ctx.platforms ?? [];

    // register blockers in a fast top-level list too
    this.blockers = this.ctx.shootables.slice();

    if (!globalThis.__NO_MERGE) mergeStatic(this.root);
    this.root.updateMatrixWorld(true);

    // spawn points for pickups and NPCs
    this.pickupSpots = [
      { type: 'medkit', x: -7.6, z: 15.4 },
      { type: 'medkit', x: 11.2, z: -10.2 },
      { type: 'ammo', x: -7.4, z: -20.6 },
      { type: 'ammo', x: 13.2, z: -21.6 },
      { type: 'cash', x: -6.4, z: -35.5 },
      { type: 'cash', x: 6.4, z: 30.5 },
      { type: 'medkit', x: -8.2, z: -57.6 },
      { type: 'ammo', x: -31.5, z: 22.5 },
      { type: 'cash', x: 86.5, z: -44 },
      { type: 'ammo', x: 5.4, z: 120 },
      { type: 'medkit', x: -74, z: 88 },
    ];

    this.idleSpots = [
      { x: 6.3, z: -30.6, rotY: -Math.PI / 2 },
      { x: -6.4, z: 25.1, rotY: Math.PI / 2 },
      { x: -7.3, z: -23.2, rotY: Math.PI / 2 },
      { x: 7.6, z: 34.4, rotY: -Math.PI / 2 },
      { x: -36, z: -25, rotY: 0 },
      { x: -32, z: -34, rotY: 0 },
      { x: 7.4, z: -60, rotY: -Math.PI / 2 },
      { x: -8.4, z: -55, rotY: Math.PI / 2 },
      { x: -9.8, z: 120, rotY: 0 },
      { x: 100.6, z: -20, rotY: -Math.PI / 2 },
      { x: -74, z: 90, rotY: 1.2 },
    ];

    this.banditSpots = [
      { x: 42, z: 26, rotY: 0.4 },
      { x: 55, z: 34, rotY: -0.6 },
      { x: 48, z: 18, rotY: 2.4 },
      { x: 38, z: 39, rotY: 1.2 },
    ];

    this.npcRoutes = [
      { points: [[-5.6, -140], [-5.6, -66], [-5.6, -28], [-5.6, -7], [-5.6, 14], [-5.6, 50], [-5.6, 138]], loop: false },
      { points: [[5.6, -140], [5.6, -62], [5.6, -26], [5.6, -7], [5.6, 18], [5.6, 54], [5.6, 138]], loop: false },
      { points: [[-140, -5.2], [-60, -5.2], [-22, -5.2], [-7.6, -5.2], [7.6, -5.2], [26, -5.2], [64, -5.2], [140, -5.2]], loop: false },
      { points: [[-140, 5.2], [-54, 5.2], [-18, 5.2], [-7.6, 5.2], [7.6, 5.2], [30, 5.2], [68, 5.2], [140, 5.2]], loop: false },
      { points: [[-5.6, -7], [5.6, -7], [5.6, 7], [-5.6, 7]], loop: true },
      { points: [[-5.6, 20], [-5.6, 60], [-5.6, 20], [5.6, 20]], loop: true },
      // новые улицы: северная и южная объездные, восточная и западная
      { points: [[-120, -119.4], [-60, -119.4], [-10, -119.4], [40, -119.4], [120, -119.4]], loop: false },
      { points: [[-120, -130.6], [-50, -130.6], [20, -130.6], [110, -130.6]], loop: false },
      { points: [[-110, 119.4], [-40, 119.4], [20, 119.4], [110, 119.4]], loop: false },
      { points: [[-110, 130.6], [-30, 130.6], [50, 130.6], [120, 130.6]], loop: false },
      { points: [[99.4, -110], [99.4, -50], [99.4, 0], [99.4, 60], [99.4, 110]], loop: false },
      { points: [[110.6, -100], [110.6, -20], [110.6, 40], [110.6, 110]], loop: false },
      { points: [[-110.6, -100], [-110.6, -20], [-110.6, 40], [-110.6, 110]], loop: false },
      { points: [[-99.4, -90], [-99.4, -10], [-99.4, 50], [-99.4, 120]], loop: false },
      // кольцо вокруг центрального квартала
      { points: [[-5.6, -14], [-5.6, -7], [5.6, -7], [5.6, 14], [-5.6, 14]], loop: true },
    ];
  }

  /** Какой район под точкой (x, z). */
  districtAt(x, z) {
    for (const d of this.districts) {
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) return d;
    }
    return this.districts[this.districts.length - 1];
  }

  setupRoutes() {
    // convenience: nothing dynamic here, NPCs read world.npcRoutes
  }

  /** Keep sun shadows following the action. */
  updateSun(target) {
    this.sun.position.set(target.x + this.sunDir.x * 80, this.sunDir.y * 80, target.z + this.sunDir.z * 80);
    this.sun.target.position.set(target.x, 0, target.z);
    this.sun.target.updateMatrixWorld();
  }

  /**
   * Проверка линии видимости по коллайдерам (стены, заборы, дома).
   * Дешевле, чем рейкаст по мешам: используется бандитами перед выстрелом.
   */
  /** Высота пола под точкой (крыльцо, пол внутри здания). */
  groundHeightAt(x, z, currentY = 0, step = 0.62) {
    let best = 0;
    const plats = this.platforms;
    if (!plats) return 0;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      if (p.y > best && p.y <= currentY + step + 0.05) best = p.y;
    }
    return best;
  }

  /** Дистанция до ближайшего препятствия вдоль луча (для пуль и трассеров). */
  raycastColliders(origin, dir, maxDist = 120, pad = 0.05) {
    const cols = this.colliders ?? [];
    let best = maxDist;
    let hit = false;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || c.maxY < 0.6) continue;
      if (c.shape === 'circle') {
        const ox = origin.x - c.x;
        const oz = origin.z - c.z;
        const a = dir.x * dir.x + dir.z * dir.z;
        if (a < 1e-8) continue;
        const b = 2 * (ox * dir.x + oz * dir.z);
        const r = c.r + pad;
        const cc = ox * ox + oz * oz - r * r;
        const disc = b * b - 4 * a * cc;
        if (disc < 0) continue;
        const t = (-b - Math.sqrt(disc)) / (2 * a);
        if (t <= 0 || t >= best) continue;
        const y = origin.y + dir.y * t;
        if (y < c.minY - pad || y > c.maxY + pad) continue;
        best = t;
        hit = true;
        continue;
      }
      let t0 = 0;
      let t1 = best;
      let ok = true;
      // x
      if (Math.abs(dir.x) < 1e-8) {
        if (origin.x < c.minX - pad || origin.x > c.maxX + pad) ok = false;
      } else {
        let ta = (c.minX - pad - origin.x) / dir.x;
        let tb = (c.maxX + pad - origin.x) / dir.x;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) ok = false;
      }
      // y
      if (ok) {
        if (Math.abs(dir.y) < 1e-8) {
          if (origin.y < c.minY - pad || origin.y > c.maxY + pad) ok = false;
        } else {
          let ta = (c.minY - pad - origin.y) / dir.y;
          let tb = (c.maxY + pad - origin.y) / dir.y;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
          if (ta > t0) t0 = ta;
          if (tb < t1) t1 = tb;
          if (t0 > t1) ok = false;
        }
      }
      // z
      if (ok) {
        if (Math.abs(dir.z) < 1e-8) {
          if (origin.z < c.minZ - pad || origin.z > c.maxZ + pad) ok = false;
        } else {
          let ta = (c.minZ - pad - origin.z) / dir.z;
          let tb = (c.maxZ + pad - origin.z) / dir.z;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
          if (ta > t0) t0 = ta;
          if (tb < t1) t1 = tb;
          if (t0 > t1) ok = false;
        }
      }
      if (!ok) continue;
      if (t0 > 0 && t0 < best) {
        best = t0;
        hit = true;
      }
    }
    return hit ? best : null;
  }

  segmentBlocked(a, b, pad = 0.1) {
    const colliders = this.colliders ?? [];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.disabled) continue;
      if (c.maxY < 0.6) continue;   // бордюры и газоны пули не держат
      if (c.shape === 'circle') {
        const dx2 = b.x - a.x, dz2 = b.z - a.z;
        const dd = dx2 * dx2 + dz2 * dz2;
        if (dd < 1e-9) continue;
        let t = ((c.x - a.x) * dx2 + (c.z - a.z) * dz2) / dd;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = a.x + dx2 * t - c.x;
        const pz = a.z + dz2 * t - c.z;
        const rr = c.r + pad;
        if (px * px + pz * pz > rr * rr) continue;
        const y = a.y + (b.y - a.y) * t;
        if (y < c.minY - pad || y > c.maxY + pad) continue;
        return true;
      }
      let t0 = 0, t1 = 1, ok = true;
      // x
      if (Math.abs(dx) < 1e-6) {
        if (a.x < c.minX - pad || a.x > c.maxX + pad) ok = false;
      } else {
        let ta = (c.minX - pad - a.x) / dx, tb = (c.maxX + pad - a.x) / dx;
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) ok = false;
      }
      // y
      if (ok) {
        if (Math.abs(dy) < 1e-6) {
          if (a.y < c.minY - pad || a.y > c.maxY + pad) ok = false;
        } else {
          let ta = (c.minY - pad - a.y) / dy, tb = (c.maxY + pad - a.y) / dy;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) ok = false;
        }
      }
      // z
      if (ok) {
        if (Math.abs(dz) < 1e-6) {
          if (a.z < c.minZ - pad || a.z > c.maxZ + pad) ok = false;
        } else {
          let ta = (c.minZ - pad - a.z) / dz, tb = (c.maxZ + pad - a.z) / dz;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) ok = false;
        }
      }
      if (ok && t1 > 0.02 && t0 < 0.98) return true;
    }
    return false;
  }

  cameraBlockers() {
    return this.blockers;
  }
}

/* local helpers */
function makeFence(length) {
  const g = new THREE.Group();
  const wood = MATS.darkWood;
  const posts = Math.max(2, Math.round(length / 2.6));
  const step = length / posts;
  for (let i = 0; i <= posts; i++) {
    g.add(box(0.12, 1.1, 0.12, wood, { pos: [-length / 2 + i * step, 0.55, 0] }));
    if (i < posts) {
      g.add(box(step, 0.08, 0.05, wood, { pos: [-length / 2 + (i + 0.5) * step, 0.85, 0] }));
      g.add(box(step, 0.06, 0.05, wood, { pos: [-length / 2 + (i + 0.5) * step, 0.45, 0] }));
    }
  }
  return g;
}

function makeFarmFence(length) {
  const g = new THREE.Group();
  const wood = MATS.darkWood;
  const posts = Math.max(2, Math.round(length / 4));
  const step = length / posts;
  for (let i = 0; i <= posts; i++) {
    g.add(box(0.14, 1.2, 0.14, wood, { pos: [-length / 2 + i * step, 0.6, 0] }));
    if (i < posts) {
      g.add(box(step, 0.08, 0.05, wood, { pos: [-length / 2 + (i + 0.5) * step, 0.95, 0] }));
      g.add(box(step, 0.06, 0.05, wood, { pos: [-length / 2 + (i + 0.5) * step, 0.55, 0] }));
    }
  }
  return g;
}
