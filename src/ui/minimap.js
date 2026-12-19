export class Minimap {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.size = 240;
    this.view = 120; // meters across
    this.scale = this.size / this.view; // px per meter
    this.base = document.createElement('canvas');
    this.baseScale = 2; // px per meter on the baked map
    this.extent = 190;
    this.base.width = this.base.height = this.extent * 2 * this.baseScale;
    this.bake();
  }

  bake() {
    const b = this.base;
    const c = b.getContext('2d');
    const S = this.baseScale;
    const O = b.width / 2;
    const toX = (x) => O + x * S;
    const toY = (z) => O + z * S;

    c.fillStyle = '#4b5b3d';
    c.fillRect(0, 0, b.width, b.height);

    // fields / districts
    c.fillStyle = '#5e6d42';
    c.fillRect(toX(24), toY(-38), 40 * S, 33 * S);
    c.fillStyle = '#6b5f47';
    c.fillRect(toX(34), toY(16), 36 * S, 32 * S);
    c.fillStyle = '#6e7f4d';
    c.fillRect(toX(-49), toY(-41), 26 * S, 23 * S);

    // roads
    c.fillStyle = '#8d8d86';
    c.fillRect(toX(-4.5), toY(-125), 9 * S, 250 * S);
    c.fillRect(toX(-125), toY(-4), 250 * S, 8 * S);
    // asphalt center line
    c.strokeStyle = 'rgba(240,220,150,.5)';
    c.lineWidth = 1;
    c.setLineDash([5, 6]);
    c.beginPath();
    c.moveTo(toX(0), toY(-125));
    c.lineTo(toX(0), toY(125));
    c.stroke();
    c.beginPath();
    c.moveTo(toX(-125), toY(0));
    c.lineTo(toX(125), toY(0));
    c.stroke();
    c.setLineDash([]);

    // buildings
    for (const bld of this.world.minimapBuildings ?? []) {
      c.save();
      c.translate(toX(bld.x), toY(bld.z));
      c.rotate(-(bld.rotY ?? 0));
      c.fillStyle = bld.color || '#7b6a55';
      c.fillRect((-bld.w / 2) * S, (-bld.d / 2) * S, bld.w * S, bld.d * S);
      c.strokeStyle = 'rgba(20,18,14,.5)';
      c.lineWidth = 1;
      c.strokeRect((-bld.w / 2) * S, (-bld.d / 2) * S, bld.w * S, bld.d * S);
      c.restore();
    }

    // landmarks
    const dot = (x, z, r, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(toX(x), toY(z), r, 0, 6.283);
      c.fill();
    };
    dot(-40, -62, 4, '#9fb3b6'); // water tower
    dot(42, -62, 4, '#8c3a2a'); // barn
    dot(8.1, -30, 2.5, '#3d5a6b');
    dot(-8.1, 26, 2.5, '#3d5a6b');

    // trees / green noise
    c.fillStyle = 'rgba(38,52,30,.35)';
    for (let i = 0; i < 240; i++) {
      const x = (Math.random() * 2 - 1) * 140;
      const z = (Math.random() * 2 - 1) * 140;
      if (Math.abs(x) < 10 || Math.abs(z) < 10) continue;
      c.beginPath();
      c.arc(toX(x), toY(z), 1.6 + Math.random() * 2, 0, 6.283);
      c.fill();
    }

    // subtle vignette inside the map
    const g = c.createRadialGradient(O, O, 40, O, O, b.width * 0.52);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(10,12,8,.5)');
    c.fillStyle = g;
    c.fillRect(0, 0, b.width, b.height);
  }

  render(player, npcs, vehicles, objective, yaw = 0) {
    this.lastYaw = yaw;
    const c = this.ctx;
    const size = this.size;
    const S = this.scale;
    const cx = size / 2;
    const cy = size / 2;

    c.clearRect(0, 0, size, size);
    c.save();
    c.beginPath();
    c.arc(cx, cy, size / 2 - 2, 0, 6.283);
    c.clip();
    c.fillStyle = '#3d4a33';
    c.fillRect(0, 0, size, size);

    const px = player.position.x;
    const pz = player.position.z;
    const sx = (this.base.width / 2 + px * this.baseScale) - this.view / 2 * this.baseScale;
    const sy = (this.base.height / 2 + pz * this.baseScale) - this.view / 2 * this.baseScale;
    c.drawImage(
      this.base,
      sx, sy, this.view * this.baseScale, this.view * this.baseScale,
      0, 0, size, size
    );

    const toMap = (x, z) => [cx + (x - px) * S, cy + (z - pz) * S];

    // view cone (camera)
    c.save();
    c.translate(cx, cy);
    c.rotate(Math.PI - yaw);
    const cone = c.createLinearGradient(0, 0, 0, -60);
    cone.addColorStop(0, 'rgba(255,236,190,.22)');
    cone.addColorStop(1, 'rgba(255,236,190,0)');
    c.fillStyle = cone;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 58, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    c.closePath();
    c.fill();
    c.restore();

    // vehicles
    for (const v of vehicles) {
      if (v.isTraffic) continue;
      const [mx, my] = toMap(v.position.x, v.position.z);
      if ((mx - cx) ** 2 + (my - cy) ** 2 > (size / 2) ** 2) continue;
      c.save();
      c.translate(mx, my);
      c.rotate(-(v.yaw ?? 0));
      c.fillStyle = v.police ? 'rgba(90,170,230,.9)' : 'rgba(200,210,220,.75)';
      c.fillRect(-2.4, -5.2, 4.8, 10.4);
      c.restore();
    }

    // npcs
    for (const n of npcs) {
      const [mx, my] = toMap(n.position.x, n.position.z);
      if ((mx - cx) ** 2 + (my - cy) ** 2 > (size / 2 - 4) ** 2) continue;
      if (n.isDead) {
        c.fillStyle = 'rgba(60,50,45,.7)';
        c.fillRect(mx - 1.5, my - 1.5, 3, 3);
      } else if (n.isCop) {
        c.fillStyle = '#4a9ad8';
        c.beginPath();
        c.arc(mx, my, 2.8, 0, 6.283);
        c.fill();
        c.strokeStyle = 'rgba(16,24,34,.8)';
        c.lineWidth = 1;
        c.stroke();
      } else if (n.isBandit) {
        c.fillStyle = '#e0593a';
        c.beginPath();
        c.arc(mx, my, 2.7, 0, 6.283);
        c.fill();
      } else {
        c.fillStyle = 'rgba(240,232,210,.9)';
        c.beginPath();
        c.arc(mx, my, 1.9, 0, 6.283);
        c.fill();
      }
    }

    // objective
    if (objective) {
      let [mx, my] = toMap(objective.x, objective.z);
      const dx = mx - cx;
      const dy = my - cy;
      const d = Math.hypot(dx, dy);
      const maxR = size / 2 - 14;
      let clamped = false;
      if (d > maxR) {
        mx = cx + (dx / d) * maxR;
        my = cy + (dy / d) * maxR;
        clamped = true;
      }
      c.save();
      c.translate(mx, my);
      c.rotate(Math.PI / 4);
      c.fillStyle = clamped ? 'rgba(242,181,60,.85)' : '#f2b53c';
      c.fillRect(-4.5, -4.5, 9, 9);
      c.strokeStyle = 'rgba(30,25,15,.8)';
      c.lineWidth = 1.2;
      c.strokeRect(-4.5, -4.5, 9, 9);
      c.restore();
    }

    // player arrow
    c.save();
    c.translate(cx, cy);
    c.rotate(Math.PI - (player.yaw ?? 0));
    c.fillStyle = '#f7efd9';
    c.strokeStyle = 'rgba(20,20,16,.9)';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, -8);
    c.lineTo(5.5, 6);
    c.lineTo(0, 3);
    c.lineTo(-5.5, 6);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    c.restore();
  }
}
