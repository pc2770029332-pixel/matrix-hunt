import * as THREE from 'three';

/** 数值夹取 */
export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/** 俯视平面上的距离（只看 X/Z） */
export function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * 伤害公式：伤害 = 攻击 × 10 / (10 + 防御)，至少 1 点。
 * 规则集中在函数里，便于在报告里说明与测试。
 */
export function damageAfterDefense(atk, def) {
  return Math.max(1, Math.round((atk * 10) / (10 + Math.max(0, def))));
}

/**
 * 圆形角色与 AABB 障碍物的碰撞解算（两轮迭代消除转角与夹缝穿模）。
 * pos 会被原地修改，bounds 为场地半边长。
 */
export function resolveCircleCollisions(pos, radius, colliders, bounds) {
  for (let iter = 0; iter < 2; iter += 1) {
    let pushed = false;
    for (const b of colliders) {
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;

      pushed = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = radius - d + 0.002;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        // 圆心已经落在盒子里：沿最近的一条边推出去
        const left = pos.x - b.minX;
        const right = b.maxX - pos.x;
        const top = pos.z - b.minZ;
        const bottom = b.maxZ - pos.z;
        const m = Math.min(left, right, top, bottom);
        if (m === left) pos.x = b.minX - radius - 0.002;
        else if (m === right) pos.x = b.maxX + radius + 0.002;
        else if (m === top) pos.z = b.minZ - radius - 0.002;
        else pos.z = b.maxZ + radius + 0.002;
      }
    }
    pos.x = clamp(pos.x, -bounds, bounds);
    pos.z = clamp(pos.z, -bounds, bounds);
    if (!pushed) break;
  }
}

/** 点是否落在任一 AABB（可加 padding 与高度 y 过滤）里，用于子弹撞墙判定 */
export function pointInColliders(x, z, colliders, padding = 0, y = 1.5) {
  for (const b of colliders) {
    const maxY = b.h != null ? b.h : 3.2;
    if (y > maxY + padding) continue;
    if (x > b.minX - padding && x < b.maxX + padding && z > b.minZ - padding && z < b.maxZ + padding) {
      return true;
    }
  }
  return false;
}

/**
 * 生成一块始终面向相机的 3D 文字标签（用于入口、基站、Boss 区等）。
 * 用 CanvasTexture 绘制，不依赖任何外部字体或图片资源。
 */
export function makeLabelSprite(text, options = {}) {
  const {
    color = '#e8f7ff',
    background = 'rgba(5,14,24,0.86)',
    border = 'rgba(87,199,255,0.55)',
    fontSize = 56,
    height = 1.5,
    paddingX = 34,
    paddingY = 18,
  } = options;

  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  const font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;
  ctx.font = font;
  const textWidth = Math.ceil(ctx.measureText(text).width);
  canvas.width = textWidth + paddingX * 2;
  canvas.height = fontSize + paddingY * 2;
  // 修改 canvas 尺寸会重置上下文，这里重新获取并重设字体
  ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 圆角底板
  const r = canvas.height * 0.28;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(canvas.width - r, 0);
  ctx.quadraticCurveTo(canvas.width, 0, canvas.width, r);
  ctx.lineTo(canvas.width, canvas.height - r);
  ctx.quadraticCurveTo(canvas.width, canvas.height, canvas.width - r, canvas.height);
  ctx.lineTo(r, canvas.height);
  ctx.quadraticCurveTo(0, canvas.height, 0, canvas.height - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fillStyle = background;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(height * aspect, height, 1);
  sprite.renderOrder = 6;
  return sprite;
}

/** 敌人的血条（CanvasTexture + Sprite），数值变化时调用 bar.set(0~1) */
export function makeHealthBar(width = 1.8, height = 0.22) {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 20;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(width, height, 1);
  sprite.renderOrder = 20;

  function draw(frac) {
    const f = clamp(frac, 0, 1);
    ctx.clearRect(0, 0, 160, 20);
    ctx.fillStyle = 'rgba(3,10,18,0.88)';
    ctx.fillRect(0, 0, 160, 20);
    ctx.fillStyle = f > 0.55 ? '#58e08a' : f > 0.28 ? '#ffc857' : '#ff5c6c';
    ctx.fillRect(2, 2, 156 * f, 16);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 158, 18);
    texture.needsUpdate = true;
  }
  draw(1);
  return { sprite, set: draw };
}

/** 移除并释放一个 Three.js 对象树的几何体、材质与贴图 */
export function disposeObject(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
}
