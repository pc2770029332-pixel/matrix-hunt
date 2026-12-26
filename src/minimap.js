import { ARENA, ZONES, ROUTES } from './config.js';

/**
 * 绘制 2D 小地图 / 全图。
 * 数据统一由 world 坐标（x 向东、z 向南）映射到画布；不依赖 Three.js。
 * @param {HTMLCanvasElement} canvas 目标画布
 * @param {{player: object, enemies: object[], crates: object[]}} data
 * @param {boolean} big 是否绘制全图（显示完整区域名与路线名）
 */
export function drawMap(canvas, data, big = false) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const pad = W * 0.045;
  const size = W - pad * 2;
  const worldHalf = ARENA.halfSize + 6;
  const worldSpan = worldHalf * 2;
  const k = size / worldSpan;

  const tx = (x) => pad + (x + worldHalf) * k;
  const ty = (z) => pad + (z + worldHalf) * k;
  const font = (px) => `600 ${Math.round(px)}px "Microsoft YaHei", "PingFang SC", sans-serif`;

  ctx.clearRect(0, 0, W, W);

  // 画布底板与地图底色
  ctx.fillStyle = 'rgba(3,10,18,0.96)';
  ctx.fillRect(0, 0, W, W);
  ctx.fillStyle = '#061320';
  ctx.fillRect(pad, pad, size, size);

  // 20 格网格
  ctx.strokeStyle = 'rgba(87,199,255,0.10)';
  ctx.lineWidth = Math.max(1, W * 0.0015);
  for (let v = -ARENA.halfSize; v <= ARENA.halfSize; v += 20) {
    ctx.beginPath();
    ctx.moveTo(tx(v), ty(-ARENA.halfSize));
    ctx.lineTo(tx(v), ty(ARENA.halfSize));
    ctx.moveTo(tx(-ARENA.halfSize), ty(v));
    ctx.lineTo(tx(ARENA.halfSize), ty(v));
    ctx.stroke();
  }

  // 区域
  for (const zone of Object.values(ZONES)) {
    const cx = tx(zone.x);
    const cy = ty(zone.z);
    const r = zone.r * k;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = zone.color;
    ctx.globalAlpha = 0.12;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = zone.color;
    ctx.lineWidth = Math.max(1.2, W * 0.003);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const label = big ? zone.label : zone.short;
    ctx.font = font(W * (big ? 0.024 : 0.042));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, W * 0.006);
    ctx.strokeStyle = 'rgba(2,8,14,0.85)';
    ctx.strokeText(label, cx, cy - r * 0.18);
    ctx.fillStyle = zone.color;
    ctx.fillText(label, cx, cy - r * 0.18);
  }

  // 路线
  ctx.setLineDash([W * 0.012, W * 0.008]);
  ctx.lineWidth = Math.max(1.5, W * 0.004);
  for (const route of ROUTES) {
    ctx.strokeStyle = route.color;
    ctx.beginPath();
    route.points.forEach(([x, z], i) => {
      if (i === 0) ctx.moveTo(tx(x), ty(z));
      else ctx.lineTo(tx(x), ty(z));
    });
    ctx.stroke();
  }
  ctx.setLineDash([]);

  if (big) {
    // 全图时写路线名称
    ctx.font = font(W * 0.02);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const route of ROUTES) {
      const [x, z] = route.points[route.points.length - 1];
      ctx.fillStyle = route.color;
      ctx.fillText(route.name, tx(x) + W * 0.01, ty(z) + W * 0.018);
    }
  }

  // 补给箱（未开启）
  for (const c of data.crates) {
    if (c.opened) continue;
    const s = big ? Math.max(4, k * 1.8) : Math.max(4.5, k * 2.2);
    ctx.fillStyle = c.airdrop ? '#ffd166' : '#7fe9ff';
    ctx.strokeStyle = 'rgba(3,10,18,0.9)';
    ctx.lineWidth = Math.max(1, W * 0.002);
    ctx.fillRect(tx(c.x) - s / 2, ty(c.z) - s / 2, s, s);
    ctx.strokeRect(tx(c.x) - s / 2, ty(c.z) - s / 2, s, s);
  }

  // 刷怪笼（小怪区紫色 / 精英区橙色）
  if (data.spawners) {
    for (const cage of data.spawners) {
      const cx = tx(cage.x);
      const cy = ty(cage.z);
      const s = big ? Math.max(5, k * 2.0) : Math.max(5.5, k * 2.4);
      ctx.fillStyle = cage.area === 'elite' ? '#ff8a3d' : '#9d86ff';
      ctx.strokeStyle = 'rgba(3,10,18,0.9)';
      ctx.lineWidth = Math.max(1, W * 0.002);
      ctx.beginPath();
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx + s, cy);
      ctx.lineTo(cx, cy + s);
      ctx.lineTo(cx - s, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (big) {
        ctx.font = font(W * 0.014);
        ctx.fillStyle = cage.area === 'elite' ? '#ffd4b0' : '#d9d0ff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('笼', cx, cy + s + 2);
      }
    }
  }

  // 敌人
  for (const e of data.enemies) {
    if (!e.alive) continue;
    const cx = tx(e.pos.x);
    const cy = ty(e.pos.z);
    const r = e.isBoss
      ? Math.max(big ? 4.5 : 5.5, k * 3.0)
      : e.elite
        ? Math.max(big ? 3.5 : 4.2, k * 2.1)
        : Math.max(big ? 2.2 : 3.0, k * 1.4);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = e.isBoss ? '#ff5c6c' : e.elite ? '#ffd166' : '#ff8a8a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,10,18,0.9)';
    ctx.lineWidth = Math.max(1, W * 0.002);
    ctx.stroke();
  }

  // 玩家（视野扇形 + 朝向三角）
  if (data.player) {
    const p = data.player;
    const cx = tx(p.pos.x);
    const cy = ty(p.pos.z);
    const r = big ? Math.max(5, k * 2.0) : Math.max(6, k * 2.6);
    const fx = p.facing.x;
    const fz = p.facing.z;
    const px = -fz;
    const pz = fx;

    // 视野扇形（越肩 TPS 时更直观辨别当前镜头朝向）
    const viewAngle = Math.atan2(fz, fx);
    const coneR = r * 4.2;
    const fovHalf = 0.52;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, coneR);
    grad.addColorStop(0, 'rgba(125, 255, 178, 0.34)');
    grad.addColorStop(1, 'rgba(87, 199, 255, 0.0)');
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, coneR, viewAngle - fovHalf, viewAngle + fovHalf);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + fx * r * 1.35, cy + fz * r * 1.35);
    ctx.lineTo(cx - fx * r * 0.75 + px * r * 0.85, cy - fz * r * 0.75 + pz * r * 0.85);
    ctx.lineTo(cx - fx * r * 0.75 - px * r * 0.85, cy - fz * r * 0.75 - pz * r * 0.85);
    ctx.closePath();
    ctx.fillStyle = '#7dffb2';
    ctx.fill();
    ctx.strokeStyle = '#e8fff2';
    ctx.lineWidth = Math.max(1.2, W * 0.0025);
    ctx.stroke();
  }

  // 地图边框与北向标识
  ctx.strokeStyle = 'rgba(87,199,255,0.55)';
  ctx.lineWidth = Math.max(2, W * 0.004);
  ctx.strokeRect(pad, pad, size, size);

  ctx.font = font(W * (big ? 0.022 : 0.032));
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(190,225,245,0.85)';
  ctx.fillText('N ↑', pad + size - W * 0.012, pad + W * 0.01);
}
