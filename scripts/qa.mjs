import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'fs';

mkdirSync('shots', { recursive: true });
const exe = await chromium.executablePath();
const browser = await pw.launch({
  executablePath: exe,
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/browserlibs' },
});
const page = await browser.newPage({ viewport: { width: 1152, height: 648 } });
const cdp = await page.context().newCDPSession(page);
const snap = async (path) => {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(path, Buffer.from(data, 'base64'));
};
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.log('PAGE console error:', m.text());
});

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.state !== 'loading', null, { timeout: 120000 });
await page.waitForTimeout(1200);
await snap('shots/01-menu.png');

await page.evaluate(() => {
  const g = window.__game;
  document.getElementById('startBtn').click();
  g.state = 'playing';
  g.hud.show(true);
  document.getElementById('menu').classList.add('hidden');
  window.__set = (o) => {
    g.state = 'playing';
    const p = g.player;
    p.dead = false;
    g.hud.showDeath(false);
    p.deathTimer = 0;
    p.position.set(o.x, o.y ?? 0, o.z);
    p.velocity.set(0, 0, 0);
    p.knockback.set(0, 0, 0);
    p.yaw = o.yaw;
    p.targetYaw = o.yaw;
    p.root.position.copy(p.position);
    p.root.rotation.y = o.yaw;
    g.cameraCtrl.yaw = o.yaw;
    g.cameraCtrl.pitch = o.pitch ?? -0.1;
    g.cameraCtrl.first = true;
    g.cameraCtrl.fov = 62;
  };
  window.__aim = (on) => {
    window.dispatchEvent(new MouseEvent(on ? 'mousedown' : 'mouseup', { button: 2 }));
  };
  window.__shoot = () => {
    window.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    setTimeout(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 0 })), 120);
  };
});
await page.waitForTimeout(600);

const shots = [
  { name: '02-spawn', x: 5.2, z: -33, yaw: 0, pitch: -0.12 },
  { name: '03-street', x: 5.6, z: -4, yaw: 0.05, pitch: -0.08 },
  { name: '04-store', x: -9.6, z: -18, yaw: -Math.PI / 2, pitch: -0.04 },
  { name: '05-diner', x: 9.2, z: -16, yaw: Math.PI / 2, pitch: -0.02 },
  { name: '06-gas', x: 9.5, z: 19, yaw: Math.PI / 2, pitch: -0.02 },
  { name: '07-houses', x: 5.6, z: -86, yaw: -0.25, pitch: -0.05 },
  { name: '08-car', x: -0.6, z: -36.2, yaw: -0.9, pitch: -0.02 },
  { name: '09-scrapyard', x: 36, z: 24, yaw: 1.25, pitch: -0.06 },
  { name: '10-barn', x: 33, z: -50, yaw: 2.7, pitch: -0.02 },
  { name: '11-tower', x: -31, z: -54, yaw: -2.0, pitch: -0.05 },
  { name: '12-park', x: -30, z: -24, yaw: -2.3, pitch: -0.08 },
  { name: '13-busstop', x: 5.4, z: -35, yaw: 0.45, pitch: -0.08 },
];

async function still(name, setup) {
  await page.evaluate((o) => {
    const g = window.__game;
    window.__set(o);
    g.player.update(0.016, g.input, g.cameraCtrl);
    g.cameraCtrl.update(0.016, g.player, g.effects);
    g.renderer.render(g.scene, g.camera);
    g.state = 'paused';
  }, setup);
  await snap(`shots/${name}.png`);
  console.log('shot', name);
}

const only = process.env.QA_ONLY?.split(',');
for (const s of shots) {
  if (only && !only.some((o) => s.name.includes(o))) continue;
  await still(s.name, s);
}

// aiming / shooting: run real frames so poses animate, then freeze and render
async function live(name, setup, waitMs = 1400) {
  await page.evaluate((o) => { window.__set(o); window.__game.state = 'playing'; }, setup);
  await page.waitForTimeout(waitMs);
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.render(g.scene, g.camera);
    g.state = 'paused';
  });
  await snap(`shots/${name}.png`);
  console.log('shot', name);
}

await page.evaluate(() => {
  window.__game.player.setWeapon(1);
  window.__aim(true);
});
if (!only || only.some((o) => '14'.includes(o) || 'aim'.includes(o)))
await live('14-aim-revolver', { x: 5.6, z: -10, yaw: Math.PI, pitch: -0.05 });

await page.evaluate(() => { window.__game.player.setWeapon(2); });
if (!only || only.some((o) => '16'.includes(o) || 'aim'.includes(o)))
await live('16-aim-shotgun', { x: 5.6, z: -10, yaw: Math.PI, pitch: -0.05 }, 900);

// close-up of an npc
const npcSpot = await page.evaluate(() => {
  const g = window.__game;
  const npc = g.npcManager.npcs.find((n) => !n.isBandit && !n.dead);
  window.__aim(false);
  g.player.setWeapon(0);
  return { x: npc.position.x - 2.8, z: npc.position.z - 0.3, yaw: Math.PI / 2, pitch: -0.05 };
});
if (!only || only.some((o) => '17'.includes(o) || 'npc'.includes(o))) await still('17-npc', npcSpot);

// vehicle view: hop into the nearest car and let the camera settle
await page.evaluate(() => {
  const g = window.__game;
  const v = g.vehicleManager.vehicles[0];
  g.player.position.set(v.group.position.x, 0, v.group.position.z);
  g.enterVehicle(v);
  g.state = 'playing';
  g.cameraCtrl.distance = 7.4;
  g.cameraCtrl.currentDistance = 7.4;
});
await page.waitForTimeout(5000);
await page.evaluate(() => {
  const g = window.__game;
  g.renderer.render(g.scene, g.camera);
  g.state = 'paused';
});
await snap('shots/19-car-view.png');
console.log('shot 19-car-view');
await page.evaluate(() => window.__game.exitVehicle());

// menu fly-through frame
await page.evaluate(() => { window.__game.state = 'menu'; });
await page.waitForTimeout(1400);
await page.evaluate(() => {
  const g = window.__game;
  g.renderer.render(g.scene, g.camera);
  g.state = 'paused';
});
await snap('shots/18-overview.png');

const stats = await page.evaluate(() => {
  const g = window.__game;
  const r = g.renderer.info;
  return {
    calls: r.render.calls, tris: r.render.triangles, geometries: r.memory.geometries,
    textures: r.memory.textures, state: g.state,
  };
});
console.log('render stats:', stats);
await browser.close();
