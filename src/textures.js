import * as THREE from 'three';

/**
 * 确定性伪随机数生成器，保证每次加载的程序化纹理细节一致且干净。
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 将 hex 数值或 CSS 颜色字符串规范为 #rrggbb */
function toCssColor(color, fallback = '#c8d7e2') {
  if (typeof color === 'number') {
    return `#${color.toString(16).padStart(6, '0')}`;
  }
  if (typeof color === 'string' && color.trim()) {
    return color;
  }
  return fallback;
}

/** 解析 #rrggbb 为 { r, g, b } */
function hexToRgb(hex) {
  const clean = toCssColor(hex).replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

/** 按比例提亮或压暗颜色 */
function shadeHex(hex, delta) {
  const { r, g, b } = hexToRgb(hex);
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clampByte(r + delta)},${clampByte(g + delta)},${clampByte(b + delta)})`;
}

function finalizeTexture(canvas, { srgb = true, repeatX = 1, repeatY = 1, repeat = false, anisotropy = 4 } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat || repeatX !== 1 || repeatY !== 1) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
  }
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 1. 明快白昼科幻基地甲板地面 PBR 纹理组（漫反射 + 凹凸 + 粗糙度）
 * 浅冷灰蓝钛合金/预制混凝土方砖 + 倒角伸缩缝 + 微螺栓 + 细微颗粒质感。
 */
export function createGroundTextures(repeat = 40) {
  const size = 512;
  const grid = 4; // 每张纹理 4x4 块甲板砖
  const tile = size / grid;
  const rand = mulberry32(104729);

  // Diffuse Canvas
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const ctx = diffCanvas.getContext('2d');

  // Bump Canvas
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  // Roughness Canvas
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  // 底层接缝底色
  ctx.fillStyle = '#9bb2c4';
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#dfdfdf';
  rctx.fillRect(0, 0, size, size);

  const tileTones = ['#c6d5e0', '#ccdbe6', '#c2d2de', '#cad9e4'];

  for (let gx = 0; gx < grid; gx += 1) {
    for (let gy = 0; gy < grid; gy += 1) {
      const x = gx * tile;
      const y = gy * tile;
      const tone = tileTones[(gx * 3 + gy * 5) % tileTones.length];
      const pad = 3;
      const inner = tile - pad * 2;

      // 主砖面
      ctx.fillStyle = tone;
      ctx.fillRect(x + pad, y + pad, inner, inner);

      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(x + pad, y + pad, inner, inner);

      rctx.fillStyle = '#c2c2c2';
      rctx.fillRect(x + pad, y + pad, inner, inner);

      // 阳光方向倒角高光（上/左）与柔和暗边（下/右）
      ctx.fillStyle = 'rgba(242, 250, 255, 0.55)';
      ctx.fillRect(x + pad, y + pad, inner, 2);
      ctx.fillRect(x + pad, y + pad, 2, inner);

      ctx.fillStyle = 'rgba(122, 148, 168, 0.45)';
      ctx.fillRect(x + pad, y + tile - pad - 2, inner, 2);
      ctx.fillRect(x + tile - pad - 2, y + pad, 2, inner);

      bctx.fillStyle = '#efefef';
      bctx.fillRect(x + pad, y + pad, inner, 2);
      bctx.fillRect(x + pad, y + pad, 2, inner);

      // 砖面内部精细科技刻线与切角几何框
      const inset = 14;
      ctx.strokeStyle = 'rgba(155, 178, 196, 0.58)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + inset + 8, y + inset);
      ctx.lineTo(x + tile - inset - 8, y + inset);
      ctx.lineTo(x + tile - inset, y + inset + 8);
      ctx.lineTo(x + tile - inset, y + tile - inset - 8);
      ctx.lineTo(x + tile - inset - 8, y + tile - inset);
      ctx.lineTo(x + inset + 8, y + tile - inset);
      ctx.lineTo(x + inset, y + tile - inset - 8);
      ctx.lineTo(x + inset, y + inset + 8);
      ctx.closePath();
      ctx.stroke();

      bctx.strokeStyle = '#929292';
      bctx.lineWidth = 1.5;
      bctx.stroke();

      // 金属镶边稍低粗糙度
      rctx.strokeStyle = '#909090';
      rctx.lineWidth = 2;
      rctx.strokeRect(x + inset, y + inset, tile - inset * 2, tile - inset * 2);

      // 部分甲板砖加装检修面板/微通风纹
      if ((gx + gy) % 3 === 0) {
        ctx.fillStyle = 'rgba(165, 187, 204, 0.36)';
        ctx.fillRect(x + tile * 0.3, y + tile * 0.36, tile * 0.4, tile * 0.28);
        ctx.strokeStyle = 'rgba(126, 152, 172, 0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + tile * 0.3, y + tile * 0.36, tile * 0.4, tile * 0.28);
        // 细微青蓝编号条
        ctx.fillStyle = 'rgba(66, 152, 206, 0.35)';
        ctx.fillRect(x + tile * 0.34, y + tile * 0.41, tile * 0.14, 3);

        bctx.fillStyle = '#b4b4b4';
        bctx.fillRect(x + tile * 0.3, y + tile * 0.36, tile * 0.4, tile * 0.28);
      }

      // 四角微螺栓孔
      const boltOffsets = [
        [pad + 7, pad + 7],
        [tile - pad - 7, pad + 7],
        [pad + 7, tile - pad - 7],
        [tile - pad - 7, tile - pad - 7],
      ];
      for (const [bx, by] of boltOffsets) {
        ctx.fillStyle = '#8da5b8';
        ctx.beginPath();
        ctx.arc(x + bx, y + by, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(240, 248, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(x + bx - 0.7, y + by - 0.7, 1.0, 0, Math.PI * 2);
        ctx.fill();

        bctx.fillStyle = '#505050';
        bctx.beginPath();
        bctx.arc(x + bx, y + by, 2.2, 0, Math.PI * 2);
        bctx.fill();

        rctx.fillStyle = '#6c6c6c';
        rctx.beginPath();
        rctx.arc(x + bx, y + by, 2.5, 0, Math.PI * 2);
        rctx.fill();
      }
    }
  }

  // 主伸缩缝十字加深（清晰但不脏）
  ctx.fillStyle = '#93abc0';
  ctx.fillRect(0, 0, size, 3);
  ctx.fillRect(0, 0, 3, size);
  ctx.fillRect(0, size / 2 - 1, size, 3);
  ctx.fillRect(size / 2 - 1, 0, 3, size);

  bctx.fillStyle = '#262626';
  bctx.fillRect(0, 0, size, 3);
  bctx.fillRect(0, 0, 3, size);
  bctx.fillRect(0, size / 2 - 1, size, 3);
  bctx.fillRect(size / 2 - 1, 0, 3, size);

  // 细微表面混凝土/拉丝颗粒（轻量噪点，提升投影仪与近景质感）
  for (let i = 0; i < 2400; i += 1) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    const w = 1 + Math.floor(rand() * 2);
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(245, 252, 255, 0.16)' : 'rgba(115, 140, 160, 0.14)';
    ctx.fillRect(px, py, w, w);

    bctx.fillStyle = light ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    bctx.fillRect(px, py, w, w);

    rctx.fillStyle = light ? 'rgba(255,255,255,0.1)' : 'rgba(90,90,90,0.1)';
    rctx.fillRect(px, py, w, w);
  }

  return {
    map: finalizeTexture(diffCanvas, { srgb: true, repeat: true, repeatX: repeat, repeatY: repeat }),
    bumpMap: finalizeTexture(bumpCanvas, { srgb: false, repeat: true, repeatX: repeat, repeatY: repeat }),
    roughnessMap: finalizeTexture(roughCanvas, { srgb: false, repeat: true, repeatX: repeat, repeatY: repeat }),
  };
}

/**
 * 2. 科幻装甲集装箱 / 掩体面板纹理
 * 含斜角装甲接缝、垂直加强筋、散热百叶、铆钉、饰条与可选高对比工业警示斜纹。
 */
export function createPanelTexture(baseHex = 0xdce7f0, trimHex = 0x2ea3e8, hazard = false) {
  const size = 512;
  const baseCss = toCssColor(baseHex, '#dce7f0');
  const trimCss = toCssColor(trimHex, '#2ea3e8');
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // 基础垂直明暗渐变，增强白昼体积感
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, shadeHex(baseCss, 14));
  bg.addColorStop(0.5, baseCss);
  bg.addColorStop(1, shadeHex(baseCss, -22));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // 外框装甲凹槽
  ctx.strokeStyle = shadeHex(baseCss, -44);
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  ctx.strokeStyle = shadeHex(baseCss, 28);
  ctx.lineWidth = 3;
  ctx.strokeRect(21, 21, size - 42, size - 42);

  // 中部垂直波纹/集装箱加强筋
  const ribTop = 104;
  const ribBottom = hazard ? 380 : 416;
  const ribCount = 7;
  const marginX = 48;
  const ribStep = (size - marginX * 2) / ribCount;
  for (let i = 0; i < ribCount; i += 1) {
    const rx = marginX + i * ribStep + 6;
    const rw = ribStep - 12;
    ctx.fillStyle = shadeHex(baseCss, -16);
    ctx.fillRect(rx, ribTop, rw, ribBottom - ribTop);
    ctx.fillStyle = shadeHex(baseCss, 18);
    ctx.fillRect(rx, ribTop, 4, ribBottom - ribTop);
    ctx.fillStyle = shadeHex(baseCss, -36);
    ctx.fillRect(rx + rw - 4, ribTop, 4, ribBottom - ribTop);
  }

  // 上部饰条 + 散热百叶窗
  ctx.fillStyle = trimCss;
  ctx.fillRect(24, 44, size - 48, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(24, 44, size - 48, 5);

  // 两侧散热百叶
  for (const vx of [44, size - 134]) {
    ctx.fillStyle = shadeHex(baseCss, -54);
    ctx.fillRect(vx, 74, 90, 22);
    ctx.fillStyle = shadeHex(baseCss, -24);
    for (let s = 0; s < 5; s += 1) {
      ctx.fillRect(vx + 6 + s * 16, 78, 10, 14);
    }
  }

  // 中央战术标号装饰线
  ctx.fillStyle = shadeHex(baseCss, -42);
  ctx.fillRect(160, 78, 192, 6);
  ctx.fillStyle = trimCss;
  ctx.fillRect(160, 88, 64, 5);

  // 底部工业斜纹警示带（高对比、投影仪清晰）
  if (hazard) {
    const bandY = 398;
    const bandH = 74;
    ctx.save();
    ctx.beginPath();
    ctx.rect(20, bandY, size - 40, bandH);
    ctx.clip();

    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(20, bandY, size - 40, bandH);

    ctx.fillStyle = '#24303c';
    const stripeW = 28;
    for (let sx = -bandH; sx < size + bandH; sx += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, bandY + bandH);
      ctx.lineTo(sx + stripeW, bandY + bandH);
      ctx.lineTo(sx + stripeW + bandH, bandY);
      ctx.lineTo(sx + bandH, bandY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = '#1e2832';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, bandY, size - 40, bandH);
  } else {
    // 非警示款：底部加强护板与装饰条
    ctx.fillStyle = shadeHex(baseCss, -28);
    ctx.fillRect(22, 430, size - 44, 56);
    ctx.fillStyle = trimCss;
    ctx.fillRect(28, 434, size - 56, 8);
  }

  // 铆钉细节
  const rivets = [
    [34, 34], [size - 34, 34], [34, size - 34], [size - 34, size - 34],
    [size / 2, 34], [size / 2, size - 34], [34, size / 2], [size - 34, size / 2],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = shadeHex(baseCss, -55);
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeHex(baseCss, 32);
    ctx.beginPath();
    ctx.arc(rx - 1.5, ry - 1.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, { srgb: true, repeat: true });
}

/**
 * 3. 外围加固混凝土/钢结构围墙纹理
 * 明亮建筑混凝土面板 + 钢肋接缝 + 底部轻微风化 + 顶部安全蓝/橙警示条。
 */
export function createWallTexture(repeatX = 16, repeatY = 1) {
  const w = 512;
  const h = 256;
  const rand = mulberry32(88211);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 混凝土基面渐变（上亮下略深）
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#d8e3ec');
  bg.addColorStop(0.62, '#c5d3de');
  bg.addColorStop(1, '#9fb3c2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 4 块预制墙板分隔与钢肋
  const panels = 4;
  const pw = w / panels;
  for (let i = 0; i < panels; i += 1) {
    const px = i * pw;
    // 垂直伸缩缝
    ctx.fillStyle = '#7f95a7';
    ctx.fillRect(px, 0, 4, h);
    ctx.fillStyle = 'rgba(245, 251, 255, 0.55)';
    ctx.fillRect(px + 4, 0, 2, h);

    // 墙板内部浅凹框
    ctx.strokeStyle = 'rgba(116, 138, 156, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 14, 78, pw - 28, 130);

    // 底部防撞钢裙边
    ctx.fillStyle = '#6f8799';
    ctx.fillRect(px + 4, 218, pw - 4, 38);
    ctx.fillStyle = '#576e80';
    ctx.fillRect(px + 4, 218, pw - 4, 5);

    // 铆钉行
    for (let r = 0; r < 3; r += 1) {
      const rx = px + 26 + r * ((pw - 52) / 2);
      ctx.fillStyle = '#667e90';
      ctx.beginPath();
      ctx.arc(rx, 236, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 上部安全蓝 + 工业橙双色识别带
  ctx.fillStyle = '#2596dc';
  ctx.fillRect(0, 26, w, 24);
  ctx.fillStyle = '#f28b30';
  ctx.fillRect(0, 50, w, 10);

  // 识别带上的白色战术刻度
  ctx.fillStyle = 'rgba(245, 252, 255, 0.82)';
  for (let x = 20; x < w; x += 64) {
    ctx.fillRect(x, 32, 24, 12);
  }

  // 轻微表面混凝土颗粒与风化
  for (let i = 0; i < 900; i += 1) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(90,112,130,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, { srgb: true, repeat: true, repeatX, repeatY });
}

/**
 * 4. 南侧入口战术部署停机坪纹理（透明圆外底色）
 * 含 H 标识、00 编号、外围翡翠绿/白分段环与方向折线。
 */
export function createHelipadTexture() {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 深岩灰战术停机坪圆盘
  ctx.fillStyle = '#2c4154';
  ctx.beginPath();
  ctx.arc(c, c, 242, 0, Math.PI * 2);
  ctx.fill();

  // 内层细微放射纹理底圈
  ctx.fillStyle = '#334c62';
  ctx.beginPath();
  ctx.arc(c, c, 210, 0, Math.PI * 2);
  ctx.fill();

  // 外圈翡翠绿亮边 + 虚线警戒环
  ctx.strokeStyle = '#3ddc97';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(c, c, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = '#e8f6ff';
  ctx.lineWidth = 7;
  ctx.setLineDash([28, 16]);
  ctx.beginPath();
  ctx.arc(c, c, 206, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 中心细科技环
  ctx.strokeStyle = 'rgba(87, 199, 255, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, 134, 0, Math.PI * 2);
  ctx.stroke();

  // 四个方位指向折线箭头（朝向北侧基地）
  const drawChevron = (angle) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, -162);
    ctx.lineTo(0, -184);
    ctx.lineTo(22, -162);
    ctx.stroke();
    ctx.restore();
  };
  drawChevron(0);
  drawChevron(Math.PI / 2);
  drawChevron(Math.PI);
  drawChevron((Math.PI * 3) / 2);

  // 粗体中央 "H"
  ctx.fillStyle = '#f0f8ff';
  const hLeft = c - 54;
  const hRight = c + 30;
  ctx.fillRect(hLeft, c - 76, 24, 152);
  ctx.fillRect(hRight, c - 76, 24, 152);
  ctx.fillRect(hLeft, c - 12, 108, 24);

  // 编号 "00" 与部署标识
  ctx.fillStyle = '#3ddc97';
  ctx.font = '700 32px "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('00', c, c - 104);
  ctx.fillStyle = 'rgba(232, 246, 255, 0.85)';
  ctx.font = '700 22px "Arial", sans-serif';
  ctx.fillText('DEPLOY', c, c + 106);

  return finalizeTexture(canvas, { srgb: true });
}

/**
 * 5. 六边形科幻能量护盾/全息网格纹理（透明填充 + 发光六边形边框）
 */
export function createEnergyFieldTexture(hexColor = 0x57c7ff, repeatX = 4, repeatY = 2) {
  const size = 256;
  const colorCss = toCssColor(hexColor, '#57c7ff');
  const { r, g, b } = hexToRgb(colorCss);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 微妙底光
  ctx.fillStyle = `rgba(${r},${g},${b},0.10)`;
  ctx.fillRect(0, 0, size, size);

  // 规则无缝六边形晶格
  const cols = 4;
  const rows = 4;
  const cellW = size / cols;
  const cellH = size / rows;
  const rad = cellW * 0.42;

  ctx.strokeStyle = `rgba(${r},${g},${b},0.92)`;
  ctx.lineWidth = 2.4;

  const drawHex = (cx, cy) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      const vx = cx + Math.cos(a) * rad;
      const vy = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.stroke();

    // 中心能量节点微点
    ctx.fillStyle = `rgba(255,255,255,0.45)`;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let row = -1; row <= rows + 1; row += 1) {
    for (let col = -1; col <= cols + 1; col += 1) {
      const offsetX = row % 2 === 0 ? 0 : cellW * 0.5;
      drawHex(col * cellW + offsetX, row * cellH);
    }
  }

  // 横向扫描亮线
  const scan = ctx.createLinearGradient(0, 0, 0, size);
  scan.addColorStop(0, `rgba(${r},${g},${b},0.0)`);
  scan.addColorStop(0.5, `rgba(255,255,255,0.28)`);
  scan.addColorStop(1, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = scan;
  ctx.fillRect(0, size * 0.42, size, size * 0.16);

  return finalizeTexture(canvas, { srgb: true, repeat: true, repeatX, repeatY });
}

/**
 * 6. 战术主干道 / 支线路面纹理（深岩灰路面 + 彩色引导边线 + 虚线 + 方向箭头）
 */
export function createRoadTexture(accentHex = '#57c7ff', repeatY = 8) {
  const w = 256;
  const h = 256;
  const accentCss = toCssColor(accentHex, '#57c7ff');
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 深岩灰钛合金沥青路基（与浅亮地面形成清晰导航对比）
  ctx.fillStyle = '#384d60';
  ctx.fillRect(0, 0, w, h);

  // 边缘亮色路缘石
  ctx.fillStyle = '#8fa8bc';
  ctx.fillRect(0, 0, 14, h);
  ctx.fillRect(w - 14, 0, 14, h);

  // 两侧彩色引导标线
  ctx.fillStyle = accentCss;
  ctx.fillRect(20, 0, 8, h);
  ctx.fillRect(w - 28, 0, 8, h);

  // 中央虚线
  ctx.fillStyle = 'rgba(236, 248, 255, 0.82)';
  ctx.fillRect(w / 2 - 4, 18, 8, 66);
  ctx.fillRect(w / 2 - 4, 146, 8, 66);

  // 方向引导折线箭头（沿路径前进方向指向 -Y）
  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 36, 128);
  ctx.lineTo(w / 2, 92);
  ctx.lineTo(w / 2 + 36, 128);
  ctx.stroke();

  // 细微横向伸缩缝
  ctx.fillStyle = 'rgba(20, 32, 44, 0.35)';
  ctx.fillRect(14, 0, w - 28, 3);
  ctx.fillRect(14, h / 2, w - 28, 2);

  return finalizeTexture(canvas, { srgb: true, repeat: true, repeatX: 1, repeatY });
}

/**
 * 7. 北侧 Boss 高压隔离区深岩灰八角甲板纹理
 */
export function createBossDeckTexture() {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 深岩灰底盘
  ctx.fillStyle = '#2b3644';
  ctx.beginPath();
  ctx.arc(c, c, 248, 0, Math.PI * 2);
  ctx.fill();

  // 放射状高能导流槽
  ctx.strokeStyle = 'rgba(255, 92, 108, 0.35)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 62, c + Math.sin(a) * 62);
    ctx.lineTo(c + Math.cos(a) * 232, c + Math.sin(a) * 232);
    ctx.stroke();
  }

  // 外围红/琥珀警示环
  ctx.strokeStyle = '#ff4d6d';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(c, c, 236, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 7;
  ctx.setLineDash([24, 14]);
  ctx.beginPath();
  ctx.arc(c, c, 214, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 内环与核心压印
  ctx.strokeStyle = 'rgba(255, 110, 125, 0.72)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, 128, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ff6b7a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, 58, 0, Math.PI * 2);
  ctx.stroke();

  return finalizeTexture(canvas, { srgb: true });
}
