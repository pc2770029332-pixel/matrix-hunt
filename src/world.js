import * as THREE from 'three';
import {
  ARENA, ZONES, ROUTES, CRATES, OBSTACLES, BOSS_PILLARS, SPAWNERS,
} from './config.js';
import { makeLabelSprite } from './helpers.js';
import {
  createGroundTextures,
  createPanelTexture,
  createWallTexture,
  createHelipadTexture,
  createEnergyFieldTexture,
  createRoadTexture,
  createBossDeckTexture,
} from './textures.js';

/**
 * 构建明快白昼科幻能源基地单关卡世界（Peacekeeper Elite × Risk of Rain 2 Low-Poly 风格）。
 * 保持与既有玩法、碰撞盒、区域坐标及小地图 100% 兼容，同时为 TPS 越肩视角提供
 * 相机防穿模射线集合（cameraColliders）与 3D 准星命中障碍集合（shootableObstacles）。
 */
export function createWorld(scene, options = {}) {
  const lowFx = Boolean(options.lowFx);
  const colliders = [];
  const bossPillarColliders = [];
  const cameraColliders = [];
  const shootableObstacles = [];
  const crates = [];
  const spawners = [];
  const updaters = [];
  const labelItems = [];
  let clock = 0;

  // 阴影开关统一受 lowFx 控制
  const applyShadow = (mesh, cast = true, receive = true) => {
    mesh.castShadow = !lowFx && cast;
    mesh.receiveShadow = !lowFx && receive;
    return mesh;
  };

  // 将实体障碍网格注册给 TPS 相机防穿模与 3D 准星射线检测
  const registerSolidMesh = (mesh) => {
    cameraColliders.push(mesh);
    shootableObstacles.push(mesh);
    return mesh;
  };

  // ============================================================
  // 1. 明快白昼天空、太阳、大气雾与 Low-Poly 浮云
  // ============================================================
  scene.background = new THREE.Color(0x7cc4ec);
  scene.fog = new THREE.FogExp2(0xb6def4, 0.0018);
  createDaytimeSky();
  createLowPolyClouds();

  // ============================================================
  // 2. 程序化 PBR 科幻甲板地面 + 战术道路 + 区域地标
  // ============================================================
  const groundTex = createGroundTextures(55);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex.map,
    bumpMap: groundTex.bumpMap,
    bumpScale: lowFx ? 0.02 : 0.055,
    roughnessMap: groundTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.08,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(440, 440), groundMat);
  ground.rotation.x = -Math.PI / 2;
  applyShadow(ground, false, true);
  scene.add(ground);

  // 沿 ROUTES 铺设微抬升战术路面（带方向箭头与引导标线）
  buildTacticalRoads();

  // 区域圆环、柔和色块与专属地坪装饰
  buildZonePadsAndRings();

  // ============================================================
  // 3. 外围加固防线（围墙、斜撑立柱、四角雷达瞭望塔）
  // ============================================================
  buildPerimeterFortifications();

  // ============================================================
  // 4. 风格化 Low-Poly 战术掩体（严格遵循 OBSTACLES 坐标与碰撞尺寸）
  // ============================================================
  const panelTexWhiteCyan = createPanelTexture(0xdde8f0, 0x26a6ea, false);
  const panelTexSlateHazard = createPanelTexture(0x4e6d86, 0xffa73b, true);
  const panelTexOrange = createPanelTexture(0xe08238, 0xf6f9fc, true);
  const panelTexBunker = createPanelTexture(0xcbd8e3, 0x38b6f0, false);
  const panelTexRelay = createPanelTexture(0x3a546b, 0x3ddc97, false);

  OBSTACLES.forEach((o, idx) => {
    const style = idx % 3;
    if (style === 0) {
      const variant = Math.floor(idx / 3) % 3;
      addShippingContainer(o, variant);
    } else if (style === 1) {
      addTacticalBarricade(o);
    } else {
      addPowerRelayCabinet(o);
    }
  });

  // ============================================================
  // 5. Boss 场地四根重装高压能源立柱（严格遵循 BOSS_PILLARS 坐标与碰撞）
  // ============================================================
  for (const o of BOSS_PILLARS) {
    addBossEnergyPylon(o);
  }

  // ============================================================
  // 6. 中央矩阵基站（八角台阶广场 + 四翼拱架 + 水晶尖塔 + 全息环）
  // ============================================================
  buildMatrixBase();

  // ============================================================
  // 7. 分区特色地标建筑（西侧晶体矿区、东侧重工龙门架、储液罐、能源塔、管线）
  // ============================================================
  buildWestExcavationZone();
  buildEastIndustrialZone();
  buildBossArenaLandmarks();

  // 既有布局工业储液罐、导能信标塔与架空管线（适配 160x160 扩大场地）
  addTank(-28, -18, 0xd8e5ef, 0x2ea3e8);
  addTank(38, -36, 0xd8e5ef, 0xff9b3d);
  addTank(-62, -10, 0xd8e5ef, 0x8f7dff);
  addTank(62, 46, 0xd8e5ef, 0xff7b36);

  addPylon(-28, 34, 0x2ea3e8);
  addPylon(26, 40, 0x2ea3e8);
  addPylon(-28, -10, 0x2fd68e);
  addPylon(32, -32, 0x9b7cff);
  addPylon(-26, -38, 0xff9b3d);
  addPylon(46, -20, 0xff7b36);

  addPipe(-66, 56, -30, 56, 5.2, 0x8da6b8);
  addPipe(-66, 56, -66, 26, 5.2, 0x8da6b8);
  addPipe(30, 58, 66, 58, 5.2, 0x8da6b8);
  addPipe(66, 58, 66, 28, 5.2, 0x8da6b8);
  addPipe(-66, -60, -38, -60, 5.5, 0x7b95a8);
  addPipe(38, -60, 66, -60, 5.5, 0x7b95a8);

  // 区域柔和补光（控制强度避免冲淡白昼投影层次）
  const bossLight = new THREE.PointLight(0xff526e, 52, 48, 2);
  bossLight.position.set(ZONES.boss.x, 9.5, ZONES.boss.z);
  scene.add(bossLight);
  const hotLight = new THREE.PointLight(0xff8e3c, 36, 32, 2);
  hotLight.position.set(ZONES.hot.x, 7.5, ZONES.hot.z);
  scene.add(hotLight);
  const sideLight = new THREE.PointLight(0x9a7dff, 32, 30, 2);
  sideLight.position.set(ZONES.side.x, 7.2, ZONES.side.z);
  scene.add(sideLight);

  // ============================================================
  // 8. 升级版蓝图补给箱与轨道空投舱（CRATES）
  // ============================================================
  const crateHoloTexCyan = createEnergyFieldTexture(0x3ec8ff, 3, 1);
  const crateHoloTexGold = createEnergyFieldTexture(0xffc94d, 3, 1);
  for (const cfg of CRATES) {
    crates.push(createSupplyPod(cfg));
  }

  updaters.push((dt, t) => {
    for (const crate of crates) {
      if (crate.opened) continue;
      const s = 1 + 0.06 * Math.sin(t * 3 + crate.x);
      crate.ring.scale.setScalar(s);
      crate.ringMat.opacity = 0.62 + 0.22 * Math.sin(t * 3 + crate.x);
      crate.holoRing.rotation.y += dt * 1.1;
      crate.holoRing.position.y = (crate.airdrop ? 1.55 : 1.15) + Math.sin(t * 2.2 + crate.x) * 0.06;
      crate.label.position.y = (crate.airdrop ? 3.5 : 3.0) + Math.sin(t * 1.6 + crate.z) * 0.08;
      if (crate.beam) {
        crate.beam.material.opacity = 0.14 + 0.07 * Math.sin(t * 2.4);
      }
    }
  });

  // ============================================================
  // 9. 升级版科幻传送刷怪笼（SPAWNERS）
  // ============================================================
  const spawnerFieldSmall = createEnergyFieldTexture(0x9a82ff, 4, 2);
  const spawnerFieldElite = createEnergyFieldTexture(0xff8b3d, 4, 2);
  updaters.push((dt) => {
    spawnerFieldSmall.offset.y -= dt * 0.24;
    spawnerFieldElite.offset.y -= dt * 0.28;
  });
  for (const cfg of SPAWNERS) {
    spawners.push(createTeleportPod(cfg));
  }

  // ============================================================
  // 10. 远景地平线景观（Low-Poly 群山、巨型风力发电机、光伏阵、
  //     北侧巨型能源尖塔、远景建筑、空中巡逻无人机、阳光能量微尘）
  // ============================================================
  buildHorizonVista();
  createPatrolDrones();
  if (!lowFx) {
    createEnergyMotes();
  }

  // ============================================================
  // 11. 3D 区域标签（越肩视角隐藏，保持地平线清爽；跟随视角自动显隐）
  // ============================================================
  const zoneLabelSpecs = [
    { zone: 'entrance', y: 5.2, height: 1.2 },
    { zone: 'base', y: 9.6, height: 1.5 },
    { zone: 'hot', y: 7.4, height: 1.4 },
    { zone: 'side', y: 6.4, height: 1.35 },
    { zone: 'boss', y: 10.2, height: 1.7 },
  ];
  for (const spec of zoneLabelSpecs) {
    const z = ZONES[spec.zone];
    const label = makeLabelSprite(z.label, {
      height: spec.height,
      border: z.color,
      color: '#f4fbff',
      background: 'rgba(14, 30, 48, 0.84)',
    });
    label.position.set(z.x, spec.y, z.z);
    scene.add(label);
    labelItems.push({ kind: 'zone', sprite: label, x: z.x, z: z.z, hideNear: z.r + 3.5 });
  }

  // ============================================================
  // 12. 动画更新与对外接口
  // ============================================================
  function update(dt, focus = null, cameraMode = 'shoulder') {
    clock += dt;
    for (const fn of updaters) fn(dt, clock);

    // 越肩模式隐藏大号世界文字牌，避免干扰眼平视野与准星
    const showWorldLabels = cameraMode !== 'shoulder';
    for (const item of labelItems) {
      if (item.kind === 'crate' && item.crate.opened) {
        item.sprite.visible = false;
        continue;
      }
      if (!showWorldLabels) {
        item.sprite.visible = false;
        continue;
      }
      const d = focus ? Math.hypot(focus.x - item.x, focus.z - item.z) : Infinity;
      item.sprite.visible = d > item.hideNear;
    }
  }

  function setCrateOpen(crate, open) {
    crate.opened = open;
    if (crate.airdrop) {
      crate.boxMat.color.set(open ? 0x647888 : 0xe4eef6);
      crate.boxMat.emissive.set(open ? 0x000000 : 0x5c3e08);
      crate.boxMat.emissiveIntensity = open ? 0 : 0.28;
    } else {
      crate.boxMat.color.set(open ? 0x647888 : 0xdce8f2);
      crate.boxMat.emissive.set(open ? 0x000000 : 0x0d5b82);
      crate.boxMat.emissiveIntensity = open ? 0 : 0.22;
    }
    if (crate.latchMat) {
      crate.latchMat.emissiveIntensity = open ? 0.05 : 1.5;
      crate.latchMat.color.set(open ? 0x7c90a0 : (crate.airdrop ? 0xffcb4d : 0x3ec8ff));
    }
    crate.ring.visible = !open;
    crate.holoRing.visible = !open;
    crate.label.visible = !open;
    if (crate.beam) crate.beam.visible = !open;
  }

  function resetCrates() {
    for (const crate of crates) setCrateOpen(crate, false);
  }

  return {
    colliders,
    bossPillarColliders,
    cameraColliders,
    shootableObstacles,
    crates,
    spawners,
    basePosition: new THREE.Vector3(0, 0, 0),
    bossHome: ARENA.bossHome,
    bossArena: ARENA.bossArena,
    bossZoneMinZ: ARENA.bossZoneMinZ,
    bounds: ARENA.bounds,
    setCrateOpen,
    resetCrates,
    update,
  };

  // ============================================================
  // 内部搭建模块
  // ============================================================

  function createDaytimeSky() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // 明亮高对比白昼渐变：天顶深湛蓝 -> 中天明晴蓝 -> 地平线通透天蓝白
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0.0, '#2474c4');
    g.addColorStop(0.26, '#439ae0');
    g.addColorStop(0.46, '#62b8ec');
    g.addColorStop(0.60, '#cbe9fb');
    g.addColorStop(0.69, '#e8f5fc');
    g.addColorStop(0.82, '#c8dff0');
    g.addColorStop(1.0, '#9fc1d9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 柔和暖日光晕（对应右上方晴朗太阳方向）
    const glow = ctx.createRadialGradient(730, 178, 8, 730, 178, 175);
    glow.addColorStop(0.0, 'rgba(255, 250, 224, 0.96)');
    glow.addColorStop(0.22, 'rgba(255, 246, 214, 0.62)');
    glow.addColorStop(0.55, 'rgba(255, 240, 200, 0.20)');
    glow.addColorStop(1.0, 'rgba(255, 240, 200, 0.0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(320, 32, 20),
      new THREE.MeshBasicMaterial({
        map: texture, side: THREE.BackSide, depthWrite: false, fog: false,
      }),
    );
    sky.renderOrder = -12;
    scene.add(sky);

    // 右上方清晰明亮的太阳圆盘与柔光外晕（面朝北侧基地时位于右上天空）
    const sunPos = new THREE.Vector3(136, 128, -180);
    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(8.5, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff8de, fog: false }),
    );
    sunDisc.position.copy(sunPos);
    sunDisc.renderOrder = -10;
    scene.add(sunDisc);

    // 太阳柔和径向光晕 Sprite
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 256;
    haloCanvas.height = 256;
    const hctx = haloCanvas.getContext('2d');
    const hg = hctx.createRadialGradient(128, 128, 14, 128, 128, 126);
    hg.addColorStop(0, 'rgba(255, 252, 232, 0.92)');
    hg.addColorStop(0.32, 'rgba(255, 246, 214, 0.45)');
    hg.addColorStop(0.7, 'rgba(255, 236, 185, 0.12)');
    hg.addColorStop(1, 'rgba(255, 236, 185, 0.0)');
    hctx.fillStyle = hg;
    hctx.fillRect(0, 0, 256, 256);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    haloTex.colorSpace = THREE.SRGBColorSpace;
    const sunHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex, transparent: true, depthWrite: false, fog: false,
      }),
    );
    sunHalo.position.copy(sunPos);
    sunHalo.scale.set(58, 58, 1);
    sunHalo.renderOrder = -9;
    scene.add(sunHalo);
  }

  function createLowPolyClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf7fbff,
      emissive: 0xcbe6f8,
      emissiveIntensity: 0.22,
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
      fog: false,
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 0);

    const cloudSpecs = [
      [-120, 48, -110, 1.35, 0.9],
      [-55, 56, -130, 1.5, 0.7],
      [25, 50, -145, 1.65, 0.85],
      [110, 58, -100, 1.4, 0.75],
      [-135, 52, -25, 1.3, 0.8],
      [-70, 60, -10, 1.25, 0.65],
      [68, 47, -35, 1.45, 0.95],
      [135, 55, 18, 1.35, 0.72],
      [-105, 45, 65, 1.4, 0.88],
      [-28, 62, 78, 1.2, 0.68],
      [55, 51, 92, 1.5, 0.82],
      [125, 46, 110, 1.3, 0.78],
      [-15, 54, -70, 1.15, 0.92],
      [85, 61, -135, 1.25, 0.74],
    ];

    const clouds = [];
    for (const [cx, cy, cz, sc, speed] of cloudSpecs) {
      const group = new THREE.Group();
      const puffs = [
        [0, 0.4, 0, 5.2, 2.8, 3.6],
        [-4.2, -0.2, 0.5, 3.8, 2.2, 3.0],
        [4.4, -0.3, -0.4, 4.0, 2.3, 3.1],
        [-1.8, 1.3, -0.8, 3.3, 2.0, 2.6],
        [2.2, 1.0, 0.9, 3.0, 1.8, 2.4],
      ];
      for (const [px, py, pz, sx, sy, sz] of puffs) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        m.position.set(px, py, pz);
        m.scale.set(sx, sy, sz);
        group.add(m);
      }
      group.position.set(cx, cy, cz);
      group.scale.setScalar(sc);
      group.rotation.y = (cx * 0.03 + cz * 0.02);
      scene.add(group);
      clouds.push({ group, speed, baseY: cy, phase: cx * 0.07 });
    }

    updaters.push((dt, t) => {
      for (const c of clouds) {
        c.group.position.x += c.speed * dt;
        if (c.group.position.x > 210) c.group.position.x = -210;
        c.group.position.y = c.baseY + Math.sin(t * 0.35 + c.phase) * 0.35;
      }
    });
  }

  function buildTacticalRoads() {
    const roadWidths = {
      主路线: 4.0,
      西侧支线: 2.8,
      东侧支线: 2.8,
      空投支线: 2.4,
    };

    for (const route of ROUTES) {
      const width = roadWidths[route.name] || 2.8;
      const pts = route.points;

      for (let i = 0; i < pts.length - 1; i += 1) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[i + 1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;

        const repeatY = Math.max(1, Math.round(len / 6));
        const roadTex = createRoadTexture(route.color, repeatY);
        const roadMat = new THREE.MeshStandardMaterial({
          map: roadTex,
          roughness: 0.78,
          metalness: 0.14,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });

        const holder = new THREE.Group();
        holder.position.set((x1 + x2) / 2, 0.024, (z1 + z2) / 2);
        holder.rotation.y = Math.atan2(-dx, -dz);

        const strip = new THREE.Mesh(new THREE.PlaneGeometry(width, len), roadMat);
        strip.rotation.x = -Math.PI / 2;
        applyShadow(strip, false, true);
        holder.add(strip);
        scene.add(holder);
      }

      // 路线连接圆角节点，消除拐角缺口
      for (let i = 1; i < pts.length - 1; i += 1) {
        const [jx, jz] = pts[i];
        const joint = new THREE.Mesh(
          new THREE.CircleGeometry(width * 0.52, 16),
          new THREE.MeshStandardMaterial({ color: 0x384d60, roughness: 0.8, metalness: 0.12 }),
        );
        joint.rotation.x = -Math.PI / 2;
        joint.position.set(jx, 0.022, jz);
        applyShadow(joint, false, true);
        scene.add(joint);
      }

      // 保留高可见度引导虚线，方便俯视与中景快速识别
      const linePts = pts.map(([x, z]) => new THREE.Vector3(x, 0.068, z));
      const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
      const lineMat = new THREE.LineDashedMaterial({
        color: new THREE.Color(route.color),
        dashSize: 1.5,
        gapSize: 1.0,
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.computeLineDistances();
      scene.add(line);
    }
  }

  function buildZonePadsAndRings() {
    // 1) 南侧入口停机坪（ZONES.entrance）
    const helipadSize = ZONES.entrance.r * 2.04;
    const helipadTex = createHelipadTexture();
    const helipad = new THREE.Mesh(
      new THREE.PlaneGeometry(helipadSize, helipadSize),
      new THREE.MeshStandardMaterial({
        map: helipadTex,
        transparent: true,
        roughness: 0.72,
        metalness: 0.15,
      }),
    );
    helipad.rotation.x = -Math.PI / 2;
    helipad.position.set(ZONES.entrance.x, 0.042, ZONES.entrance.z);
    applyShadow(helipad, false, true);
    scene.add(helipad);

    // 停机坪四角导航信标灯（不阻挡玩家移动）
    const beaconBodyMat = new THREE.MeshStandardMaterial({ color: 0x374c5f, roughness: 0.45, metalness: 0.55 });
    const beaconLights = [];
    const beaconOff = ZONES.entrance.r * 0.74;
    for (const [bx, bz] of [[-beaconOff, -beaconOff], [beaconOff, -beaconOff], [-beaconOff, beaconOff], [beaconOff, beaconOff]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.48, 6), beaconBodyMat);
      post.position.set(ZONES.entrance.x + bx, 0.24, ZONES.entrance.z + bz);
      applyShadow(post, true, true);
      scene.add(post);

      const lampMat = new THREE.MeshStandardMaterial({
        color: 0x3ddc97, emissive: 0x22d184, emissiveIntensity: 1.5, roughness: 0.25,
      });
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), lampMat);
      lamp.position.set(ZONES.entrance.x + bx, 0.62, ZONES.entrance.z + bz);
      scene.add(lamp);
      beaconLights.push(lampMat);
    }
    updaters.push((dt, t) => {
      const pulse = 0.8 + 0.9 * (0.5 + 0.5 * Math.sin(t * 3.2));
      for (const lm of beaconLights) lm.emissiveIntensity = pulse;
    });

    // 2) 北侧 Boss 高压隔离区深岩灰八角甲板（0, -48）
    const bossDeckTex = createBossDeckTexture();
    const bossDeck = new THREE.Mesh(
      new THREE.CircleGeometry(ZONES.boss.r + 0.4, 8),
      new THREE.MeshStandardMaterial({
        map: bossDeckTex,
        transparent: true,
        roughness: 0.72,
        metalness: 0.22,
      }),
    );
    bossDeck.rotation.x = -Math.PI / 2;
    bossDeck.rotation.z = Math.PI / 8;
    bossDeck.position.set(ZONES.boss.x, 0.042, ZONES.boss.z);
    applyShadow(bossDeck, false, true);
    scene.add(bossDeck);

    // 3) 东侧精英重工业区警示工业地坪（34, 10）
    const hotDeckMat = new THREE.MeshStandardMaterial({
      color: 0x4b5c6b,
      roughness: 0.78,
      metalness: 0.18,
    });
    const hotDeck = new THREE.Mesh(new THREE.CylinderGeometry(ZONES.hot.r - 0.3, ZONES.hot.r, 0.06, 8), hotDeckMat);
    hotDeck.position.set(ZONES.hot.x, 0.028, ZONES.hot.z);
    applyShadow(hotDeck, false, true);
    scene.add(hotDeck);

    // 工业区警示黄橙分段边环
    const hotHazardRing = new THREE.Mesh(
      new THREE.RingGeometry(ZONES.hot.r - 0.75, ZONES.hot.r - 0.28, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffa63b, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    hotHazardRing.rotation.x = -Math.PI / 2;
    hotHazardRing.position.set(ZONES.hot.x, 0.064, ZONES.hot.z);
    scene.add(hotHazardRing);

    // 4) 西侧小怪晶体开采区地坪（-34, 10）
    const sideDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(ZONES.side.r - 0.4, ZONES.side.r, 0.05, 7),
      new THREE.MeshStandardMaterial({ color: 0x5c647c, roughness: 0.85, metalness: 0.12 }),
    );
    sideDeck.position.set(ZONES.side.x, 0.026, ZONES.side.z);
    applyShadow(sideDeck, false, true);
    scene.add(sideDeck);

    // 5) 空投区六角着陆标记（18, -22）
    const dropPad = new THREE.Mesh(
      new THREE.CylinderGeometry(ZONES.airdrop.r - 0.3, ZONES.airdrop.r, 0.05, 6),
      new THREE.MeshStandardMaterial({ color: 0x465969, roughness: 0.8, metalness: 0.18 }),
    );
    dropPad.position.set(ZONES.airdrop.x, 0.028, ZONES.airdrop.z);
    applyShadow(dropPad, false, true);
    scene.add(dropPad);

    // 6) 所有区域统一高对比光环与呼吸动效
    for (const [key, zone] of Object.entries(ZONES)) {
      const color = new THREE.Color(zone.color);
      const ringMat = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false,
      });
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.1, zone.r - 0.34), zone.r, 72),
        ringMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(zone.x, 0.075, zone.z);
      scene.add(ring);

      // 除已有完整贴图地坪的入口与 Boss 区外，补充淡色区域底盘提升辨识度
      if (key !== 'entrance' && key !== 'boss') {
        const discMat = new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false,
        });
        const disc = new THREE.Mesh(new THREE.CircleGeometry(zone.r - 0.2, 48), discMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(zone.x, 0.06, zone.z);
        scene.add(disc);
      }

      if (zone.r >= 8) {
        updaters.push((dt, t) => {
          ringMat.opacity = 0.56 + 0.24 * Math.sin(t * 1.8 + zone.x * 0.1);
        });
      }
    }
  }

  function buildPerimeterFortifications() {
    const wallOffset = ARENA.halfSize + 1;
    const wallLen = ARENA.halfSize * 2 + 4;
    const wallTexLong = createWallTexture(Math.round(wallLen / 5.6), 1);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTexLong,
      roughness: 0.74,
      metalness: 0.22,
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x4d667a, roughness: 0.52, metalness: 0.42 });
    const trimCyanMat = new THREE.MeshStandardMaterial({
      color: 0x3ec8ff, emissive: 0x1a96d8, emissiveIntensity: 0.85, roughness: 0.35,
    });
    const buttressMat = new THREE.MeshStandardMaterial({
      color: 0xb7c9d8, roughness: 0.68, metalness: 0.26, flatShading: true,
    });

    const wallH = 2.6;
    const addPerimeterWall = (x, z, w, d) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
      wall.position.set(x, wallH / 2, z);
      applyShadow(wall, true, true);
      scene.add(wall);
      registerSolidMesh(wall);

      // 顶部装甲压顶与青色安全灯条
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.15, 0.22, d + 0.15), capMat);
      cap.position.set(x, wallH + 0.11, z);
      applyShadow(cap, true, true);
      scene.add(cap);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(w > d ? w - 1 : 0.18, 0.12, d > w ? d - 1 : 0.18),
        trimCyanMat,
      );
      strip.position.set(x, wallH + 0.26, z);
      scene.add(strip);
    };

    addPerimeterWall(0, wallOffset, wallLen, 1.4);
    addPerimeterWall(0, -wallOffset, wallLen, 1.4);
    addPerimeterWall(wallOffset, 0, 1.4, wallLen);
    addPerimeterWall(-wallOffset, 0, 1.4, wallLen);

    // 沿外墙等距布置斜撑扶壁立柱 + 顶部安全信标
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xffa63b, emissive: 0xff8c24, emissiveIntensity: 1.0, roughness: 0.3,
    });
    const stations = [-64, -48, -32, -16, 0, 16, 32, 48, 64];
    const addButtress = (x, z, rotY) => {
      const g = new THREE.Group();
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.25, 1.9), buttressMat);
      pillar.position.set(0, 1.625, 0);
      applyShadow(pillar, true, true);
      g.add(pillar);

      const slope = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.72, 2.7, 4), buttressMat);
      slope.rotation.y = Math.PI / 4;
      slope.position.set(0, 1.35, -0.82);
      g.add(slope);

      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.42), beaconMat);
      lamp.position.set(0, 3.35, 0);
      g.add(lamp);

      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      scene.add(g);
    };

    for (const s of stations) {
      addButtress(s, wallOffset, 0);
      addButtress(s, -wallOffset, Math.PI);
      addButtress(wallOffset, s, -Math.PI / 2);
      addButtress(-wallOffset, s, Math.PI / 2);
    }

    // 四个角落的雷达瞭望塔（带旋转雷达天线）
    const towerBodyMat = new THREE.MeshStandardMaterial({ color: 0xd0dee8, roughness: 0.6, metalness: 0.28, flatShading: true });
    const towerAccentMat = new THREE.MeshStandardMaterial({ color: 0x365066, roughness: 0.45, metalness: 0.5 });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x4fc8ff, emissive: 0x1d88c9, emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.4,
    });
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xeaf2f8, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide });
    const radarHeads = [];
    const corner = ARENA.halfSize + 1.5;

    for (const [cx, cz] of [[-corner, -corner], [corner, -corner], [-corner, corner], [corner, corner]]) {
      const tower = new THREE.Group();

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.35, 7.6, 6), towerBodyMat);
      shaft.position.y = 3.8;
      applyShadow(shaft, true, true);
      tower.add(shaft);
      registerSolidMesh(shaft);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 1.85, 0.85, 6), towerAccentMat);
      collar.position.y = 7.7;
      applyShadow(collar, true, true);
      tower.add(collar);

      const cabin = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 1.65, 6), visorMat);
      cabin.position.y = 8.95;
      tower.add(cabin);

      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.45, 0.75, 6), towerAccentMat);
      roof.position.y = 10.15;
      applyShadow(roof, true, true);
      tower.add(roof);

      // 旋转雷达组件
      const radarHead = new THREE.Group();
      radarHead.position.y = 11.2;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.3, 6), towerAccentMat);
      mast.position.y = -0.35;
      radarHead.add(mast);

      const dish = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.65, 8, 1, true), dishMat);
      dish.rotation.x = Math.PI * 0.38;
      dish.position.set(0, 0.35, 0.25);
      radarHead.add(dish);

      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), beaconMat);
      tip.position.set(0, 0.45, 0.68);
      radarHead.add(tip);

      radarHead.rotation.y = (cx + cz) * 0.05;
      tower.add(radarHead);
      radarHeads.push(radarHead);

      tower.position.set(cx, 0, cz);
      scene.add(tower);
    }

    updaters.push((dt) => {
      for (let i = 0; i < radarHeads.length; i += 1) {
        radarHeads[i].rotation.y += dt * (i % 2 === 0 ? 0.55 : -0.45);
      }
    });
  }

  // ---------- 掩体样式 1：科幻工业集装箱 ----------
  function addShippingContainer(o, variant) {
    const group = new THREE.Group();
    const tex = variant === 0
      ? panelTexWhiteCyan
      : (variant === 1 ? panelTexSlateHazard : panelTexOrange);
    const frameColor = variant === 2 ? 0x3a4a58 : 0x3b5368;
    const accentColor = variant === 0 ? 0x2eb6f5 : (variant === 1 ? 0xffb338 : 0xf4f9fc);

    const bodyMat = new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.52, metalness: 0.28,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: frameColor, roughness: 0.48, metalness: 0.52,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: accentColor, emissive: accentColor, emissiveIntensity: 0.75, roughness: 0.3,
    });

    // 主体箱体（严格贴合 w × h × d 尺寸）
    const body = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.96, o.h - 0.14, o.d * 0.96), bodyMat);
    body.position.y = (o.h - 0.14) / 2 + 0.07;
    applyShadow(body, true, true);
    group.add(body);
    registerSolidMesh(body);

    // 底部重载底座与顶部护框
    const baseRim = new THREE.Mesh(new THREE.BoxGeometry(o.w, 0.16, o.d), frameMat);
    baseRim.position.y = 0.08;
    applyShadow(baseRim, true, true);
    group.add(baseRim);

    const topRim = new THREE.Mesh(new THREE.BoxGeometry(o.w, 0.14, o.d), frameMat);
    topRim.position.y = o.h - 0.07;
    applyShadow(topRim, true, true);
    group.add(topRim);

    // 四角钢柱防撞框
    const postGeo = new THREE.BoxGeometry(0.22, o.h, 0.22);
    const hx = o.w / 2 - 0.11;
    const hz = o.d / 2 - 0.11;
    for (const [px, pz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(px, o.h / 2, pz);
      group.add(post);
    }

    // 顶部波纹散热加强筋 + 顶部灯带
    const alongX = o.w >= o.d;
    const ribCount = 3;
    for (let i = 0; i < ribCount; i += 1) {
      const frac = (i + 1) / (ribCount + 1) - 0.5;
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 0.18 : o.w * 0.84, 0.1, alongX ? o.d * 0.84 : 0.18),
        frameMat,
      );
      rib.position.set(alongX ? frac * o.w * 0.72 : 0, o.h + 0.04, alongX ? 0 : frac * o.d * 0.72);
      group.add(rib);
    }

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(o.w * 0.88, 0.08, o.d * 0.88),
      glowMat,
    );
    trim.position.y = o.h + 0.02;
    group.add(trim);

    group.position.set(o.x, 0, o.z);
    scene.add(group);
    colliders.push({
      minX: o.x - o.w / 2, maxX: o.x + o.w / 2,
      minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2,
      h: o.h + 0.15,
    });
  }

  // ---------- 掩体样式 2：斜面战术混凝土防壁 ----------
  function addTacticalBarricade(o) {
    const group = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: panelTexBunker, roughness: 0.72, metalness: 0.16,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x3b5368, roughness: 0.45, metalness: 0.55,
    });
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0x3ec8ff, emissive: 0x1a9be0, emissiveIntensity: 0.9, roughness: 0.3,
    });

    // 下层厚重基座
    const lowerH = o.h * 0.52;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(o.w, lowerH, o.d), concreteMat);
    lower.position.y = lowerH / 2;
    applyShadow(lower, true, true);
    group.add(lower);
    registerSolidMesh(lower);

    // 上层收窄装甲掩体（形成 Low-Poly 阶梯斜面剪影）
    const upperH = o.h * 0.48;
    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(o.w * 0.86, upperH, o.d * 0.86),
      concreteMat,
    );
    upper.position.y = lowerH + upperH / 2;
    applyShadow(upper, true, true);
    group.add(upper);
    registerSolidMesh(upper);

    // 顶部斜角钢护顶与荧光战术指示条
    const cap = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.82, 0.14, o.d * 0.82), steelMat);
    cap.position.y = o.h + 0.04;
    group.add(cap);

    const led = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.72, 0.08, o.d * 0.88), stripMat);
    led.position.y = lowerH + upperH * 0.58;
    group.add(led);

    // 侧翼钢结构斜支撑肋板
    const bracePositions = [
      [-o.w * 0.34, 0, o.d * 0.44],
      [o.w * 0.34, 0, o.d * 0.44],
      [-o.w * 0.34, 0, -o.d * 0.44],
      [o.w * 0.34, 0, -o.d * 0.44],
    ];
    for (const [bx, , bz] of bracePositions) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.24, o.h * 0.84, 0.24), steelMat);
      brace.position.set(bx, o.h * 0.42, bz);
      brace.rotation.x = bz > 0 ? -0.18 : 0.18;
      group.add(brace);
    }

    group.position.set(o.x, 0, o.z);
    scene.add(group);
    colliders.push({
      minX: o.x - o.w / 2, maxX: o.x + o.w / 2,
      minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2,
      h: o.h + 0.15,
    });
  }

  // ---------- 掩体样式 3：科技能源中继机柜 ----------
  function addPowerRelayCabinet(o) {
    const group = new THREE.Group();
    const cabinetMat = new THREE.MeshStandardMaterial({
      map: panelTexRelay, roughness: 0.48, metalness: 0.42,
    });
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xd5e3ed, roughness: 0.55, metalness: 0.26,
    });
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x3ddc97, emissive: 0x1fd482, emissiveIntensity: 1.15, roughness: 0.25,
    });

    // 基座防震平台
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(o.w, 0.26, o.d), shellMat);
    plinth.position.y = 0.13;
    applyShadow(plinth, true, true);
    group.add(plinth);
    registerSolidMesh(plinth);

    // 主机柜体
    const coreH = o.h - 0.34;
    const core = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.92, coreH, o.d * 0.92), cabinetMat);
    core.position.y = 0.26 + coreH / 2;
    applyShadow(core, true, true);
    group.add(core);
    registerSolidMesh(core);

    // 顶部散热片组与亮白顶盖
    const finCount = 4;
    const alongX = o.w >= o.d;
    for (let i = 0; i < finCount; i += 1) {
      const frac = (i / (finCount - 1) - 0.5) * 0.65;
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 0.16 : o.w * 0.78, 0.26, alongX ? o.d * 0.78 : 0.16),
        shellMat,
      );
      fin.position.set(alongX ? frac * o.w : 0, o.h + 0.04, alongX ? 0 : frac * o.d);
      applyShadow(fin, true, false);
      group.add(fin);
    }

    // 顶部状态指示灯带
    const statusStrip = new THREE.Mesh(
      new THREE.BoxGeometry(o.w * 0.78, 0.09, o.d * 0.95),
      ledMat,
    );
    statusStrip.position.y = o.h - 0.34;
    group.add(statusStrip);

    group.position.set(o.x, 0, o.z);
    scene.add(group);
    colliders.push({
      minX: o.x - o.w / 2, maxX: o.x + o.w / 2,
      minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2,
      h: o.h + 0.2,
    });
  }

  // ---------- Boss 场地重装高压能源立柱 ----------
  function addBossEnergyPylon(o) {
    const group = new THREE.Group();
    const armorDark = new THREE.MeshStandardMaterial({
      color: 0x2d3948, roughness: 0.45, metalness: 0.58, flatShading: true,
    });
    const armorLight = new THREE.MeshStandardMaterial({
      color: 0xb9cad8, roughness: 0.5, metalness: 0.35, flatShading: true,
    });
    const crimsonGlow = new THREE.MeshStandardMaterial({
      color: 0xff526e, emissive: 0xff2b4f, emissiveIntensity: 1.75, roughness: 0.25, metalness: 0.2,
    });
    const amberGlow = new THREE.MeshStandardMaterial({
      color: 0xffa838, emissive: 0xff7b1a, emissiveIntensity: 1.3, roughness: 0.28,
    });

    // 八角/方重装底座
    const foot = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.26, 0.65, o.d + 0.26), armorLight);
    foot.position.y = 0.325;
    applyShadow(foot, true, true);
    group.add(foot);
    registerSolidMesh(foot);

    // 主立柱体
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h - 0.65, o.d), armorDark);
    shaft.position.y = 0.65 + (o.h - 0.65) / 2;
    applyShadow(shaft, true, true);
    group.add(shaft);
    registerSolidMesh(shaft);

    // 四面垂直猩红高压导流槽
    for (const [cx, cz, sx, sz] of [
      [0, o.d / 2 + 0.03, 0.32, 0.08],
      [0, -o.d / 2 - 0.03, 0.32, 0.08],
      [o.w / 2 + 0.03, 0, 0.08, 0.32],
      [-o.w / 2 - 0.03, 0, 0.08, 0.32],
    ]) {
      const conduit = new THREE.Mesh(new THREE.BoxGeometry(sx, o.h - 0.9, sz), crimsonGlow);
      conduit.position.set(cx, o.h * 0.52, cz);
      group.add(conduit);
    }

    // 中部装甲箍环
    const band = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.28, 0.32, o.d + 0.28), armorLight);
    band.position.y = o.h * 0.55;
    group.add(band);

    // 顶部高压发射冠与脉冲电弧核心
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 0.65, 4), armorLight);
    crown.rotation.y = Math.PI / 4;
    crown.position.y = o.h + 0.32;
    applyShadow(crown, true, true);
    group.add(crown);

    const arcCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), crimsonGlow);
    arcCore.position.y = o.h + 1.15;
    group.add(arcCore);

    const arcRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.06, 6, 20), amberGlow);
    arcRing.rotation.x = Math.PI / 2;
    arcRing.position.y = o.h + 1.15;
    group.add(arcRing);

    group.position.set(o.x, 0, o.z);
    scene.add(group);

    const pillarBox = {
      minX: o.x - o.w / 2, maxX: o.x + o.w / 2,
      minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2,
      h: o.h + 0.8,
    };
    colliders.push(pillarBox);
    bossPillarColliders.push({ ...pillarBox, x: o.x, z: o.z });

    updaters.push((dt, t) => {
      arcCore.rotation.y += dt * 1.9;
      arcCore.position.y = o.h + 1.15 + Math.sin(t * 3 + o.x) * 0.1;
      arcRing.rotation.z -= dt * 1.1;
    });
  }

  // ---------- 中央矩阵基站 ----------
  function buildMatrixBase() {
    const baseGroup = new THREE.Group();
    const deckLightMat = new THREE.MeshStandardMaterial({
      color: 0xd9e6f0, roughness: 0.48, metalness: 0.32, flatShading: true,
    });
    const deckDarkMat = new THREE.MeshStandardMaterial({
      color: 0x354d63, roughness: 0.45, metalness: 0.52, flatShading: true,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x45d0ff, emissive: 0x16a4ff, emissiveIntensity: 1.7, roughness: 0.25, metalness: 0.25,
    });
    const warmAccentMat = new THREE.MeshStandardMaterial({
      color: 0xffc65c, emissive: 0xff9f2e, emissiveIntensity: 1.1, roughness: 0.3,
    });

    // 八角阶梯广场（低矮台阶，不影响人物通行）
    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(4.65, 5.1, 0.18, 8), deckDarkMat);
    step1.position.y = 0.09;
    applyShadow(step1, true, true);
    baseGroup.add(step1);

    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 4.15, 0.16, 8), deckLightMat);
    step2.position.y = 0.26;
    applyShadow(step2, true, true);
    baseGroup.add(step2);

    // 广场镶嵌青色能量导槽（4 条十字能量脉络）
    for (let i = 0; i < 4; i += 1) {
      const conduit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 7.2), cyanGlowMat);
      conduit.rotation.y = (i * Math.PI) / 4;
      conduit.position.y = 0.35;
      baseGroup.add(conduit);
    }

    const baseRim = new THREE.Mesh(new THREE.TorusGeometry(4.45, 0.09, 8, 48), cyanGlowMat);
    baseRim.rotation.x = Math.PI / 2;
    baseRim.position.y = 0.22;
    baseGroup.add(baseRim);

    // 中央高耸多面体能量尖塔（注册至相机与射击碰撞网格）
    const towerLower = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.25, 3.6, 8), deckLightMat);
    towerLower.position.y = 2.1;
    applyShadow(towerLower, true, true);
    baseGroup.add(towerLower);
    registerSolidMesh(towerLower);

    const towerUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.88, 3.3, 8), deckDarkMat);
    towerUpper.position.y = 5.4;
    applyShadow(towerUpper, true, true);
    baseGroup.add(towerUpper);
    registerSolidMesh(towerUpper);

    // 4 道优雅外倾支撑拱架（支脚落在广场边缘，挑高留出通道）
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const archGroup = new THREE.Group();
      archGroup.rotation.y = a;

      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.8, 0.56), deckLightMat);
      leg.position.set(0, 1.9, 3.15);
      leg.rotation.x = -0.34;
      applyShadow(leg, true, true);
      archGroup.add(leg);
      registerSolidMesh(leg);

      // 拱架落地支脚精确碰撞盒（防止从外倾柱脚穿模穿过）
      const fx = Math.sin(a) * 3.15;
      const fz = Math.cos(a) * 3.15;
      colliders.push({
        minX: fx - 0.45, maxX: fx + 0.45,
        minZ: fz - 0.45, maxZ: fz + 0.45,
        h: 3.4,
      });

      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.8, 0.44), deckDarkMat);
      upperArm.position.set(0, 4.65, 1.65);
      upperArm.rotation.x = -0.72;
      applyShadow(upperArm, true, false);
      archGroup.add(upperArm);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.3, 0.12), cyanGlowMat);
      strip.position.set(0, 2.1, 2.85);
      strip.rotation.x = -0.34;
      archGroup.add(strip);

      baseGroup.add(archGroup);
    }

    // 旋转全息数据环（使用六边形能量网贴图）
    const holoTex = createEnergyFieldTexture(0x45d0ff, 6, 1);
    const holoMat = new THREE.MeshBasicMaterial({
      map: holoTex,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const holoRingLower = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.65, 24, 1, true), holoMat);
    holoRingLower.position.y = 3.2;
    baseGroup.add(holoRingLower);

    const holoRingUpper = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.5, 24, 1, true), holoMat);
    holoRingUpper.position.y = 5.4;
    baseGroup.add(holoRingUpper);

    // 顶部发光多面体水晶核心 + 暖金/青蓝光环
    const baseCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.08, 0), cyanGlowMat);
    baseCore.position.y = 8.05;
    baseGroup.add(baseCore);

    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.075, 8, 36), warmAccentMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 8.05;
    baseGroup.add(crownRing);

    // 3 枚环绕悬浮水晶中继体
    const orbiters = [];
    for (let i = 0; i < 3; i += 1) {
      const relay = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        i === 0 ? warmAccentMat : cyanGlowMat,
      );
      relay.userData.angle = (i * Math.PI * 2) / 3;
      relay.userData.y = 3.8 + i * 1.15;
      baseGroup.add(relay);
      orbiters.push(relay);
    }

    // 基站暖青双补光
    const baseCyanLight = new THREE.PointLight(0x49c9ff, 38, 26, 2);
    baseCyanLight.position.set(0, 5.2, 0);
    baseGroup.add(baseCyanLight);

    const baseWarmLight = new THREE.PointLight(0xffd285, 20, 18, 2);
    baseWarmLight.position.set(0, 8.2, 0);
    baseGroup.add(baseWarmLight);

    baseGroup.position.set(0, 0, 0);
    scene.add(baseGroup);
    colliders.push({ minX: -1.15, maxX: 1.15, minZ: -1.15, maxZ: 1.15, h: 7.2 });

    updaters.push((dt, t) => {
      baseCore.rotation.y += dt * 0.95;
      baseCore.position.y = 8.05 + Math.sin(t * 2.1) * 0.18;
      crownRing.rotation.z -= dt * 0.65;
      crownRing.rotation.x = Math.PI / 2 + Math.sin(t * 1.4) * 0.16;
      holoRingLower.rotation.y += dt * 0.55;
      holoRingUpper.rotation.y -= dt * 0.75;
      baseRim.rotation.z += dt * 0.25;
      baseCyanLight.intensity = 34 + Math.sin(t * 2.2) * 8;
      for (const c of orbiters) {
        c.userData.angle += dt * 0.85;
        c.position.set(
          Math.cos(c.userData.angle) * 2.45,
          c.userData.y + Math.sin(t * 2.2 + c.userData.angle) * 0.22,
          Math.sin(c.userData.angle) * 2.45,
        );
        c.rotation.x += dt * 1.3;
        c.rotation.y += dt * 1.6;
      }
    });
  }

  // ---------- 西侧小怪晶体开采区（-46, 12） ----------
  function buildWestExcavationZone() {
    // Low-Poly 多面体岩块（布置在刷怪点外围，不挡战斗路线）
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x76899c, roughness: 0.88, metalness: 0.06, flatShading: true,
    });
    const rockSpots = [
      [-57.5, 11, 1.6, 1.15, 1.45],
      [-56.5, 22.5, 1.35, 1.0, 1.25],
      [-44, 1.5, 1.25, 0.9, 1.15],
      [-35.5, 27.5, 1.4, 1.05, 1.2],
      [-55.5, 0.5, 1.2, 0.85, 1.1],
    ];
    for (const [rx, rz, sx, sy, sz] of rockSpots) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
      rock.position.set(rx, sy * 0.55, rz);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(rx * 0.2, rz * 0.3, 0.15);
      applyShadow(rock, true, true);
      scene.add(rock);
      registerSolidMesh(rock);
      const halfW = 1.05 * sx;
      const halfD = 1.05 * sz;
      colliders.push({
        minX: rx - halfW, maxX: rx + halfW,
        minZ: rz - halfD, maxZ: rz + halfD,
        h: sy * 1.55,
      });
    }

    // 裂缝涌出的发光紫晶簇
    addCrystalCluster(-56, 11, 0x8f7dff);
    addCrystalCluster(-43, 3.5, 0xa58bff);
    addCrystalCluster(-37, 28, 0x8f7dff);
    addCrystalCluster(-56.5, 21, 0xb196ff);
    addCrystalCluster(56, 21, 0xffaa4c);
    addCrystalCluster(36, 30, 0xffd166);
    addCrystalCluster(14, -18, 0x45c8ff);

    // 矿区小型采矿设备箱（装饰，贴近岩堆；加入实体碰撞避免穿模）
    const equipMat = new THREE.MeshStandardMaterial({
      map: panelTexSlateHazard, roughness: 0.55, metalness: 0.32,
    });
    for (const [mx, mz, ry] of [[-55.5, 14.5, 0.35], [-46.5, 1.5, -0.2]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.95), equipMat);
      crate.position.set(mx, 0.45, mz);
      crate.rotation.y = ry;
      applyShadow(crate, true, true);
      scene.add(crate);
      registerSolidMesh(crate);
      colliders.push({
        minX: mx - 0.72, maxX: mx + 0.72,
        minZ: mz - 0.72, maxZ: mz + 0.72,
        h: 1.05,
      });
    }
  }

  // ---------- 东侧精英重工业区（46, 12） ----------
  function buildEastIndustrialZone() {
    // 跨越精英区的高耸钢结构龙门架（柱脚设于 x=35.2 与 x=56.8, z=12，中间完全通畅）
    const steelYellowMat = new THREE.MeshStandardMaterial({
      color: 0xe89432, roughness: 0.48, metalness: 0.42, flatShading: true,
    });
    const steelDarkMat = new THREE.MeshStandardMaterial({
      color: 0x3b4f61, roughness: 0.5, metalness: 0.52,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff9f38, emissive: 0xff7b1a, emissiveIntensity: 1.5, roughness: 0.25,
    });

    const gantry = new THREE.Group();
    const span = 21.6;
    const height = 7.4;

    for (const side of [-1, 1]) {
      const lx = side * (span / 2);
      // 双柱脚框架
      for (const lz of [-0.95, 0.95]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, height, 0.42), steelDarkMat);
        leg.position.set(lx, height / 2, lz);
        applyShadow(leg, true, true);
        gantry.add(leg);
        registerSolidMesh(leg);
      }
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.5, 2.5), steelYellowMat);
      foot.position.set(lx, 0.25, 0);
      applyShadow(foot, true, true);
      gantry.add(foot);

      // 柱间横撑
      for (const hy of [2.5, 5.0]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 2.1), steelYellowMat);
        brace.position.set(lx, hy, 0);
        gantry.add(brace);
      }
    }

    // 顶部主桁架大梁与吊车小车
    const topBeamA = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.55, 0.42), steelYellowMat);
    topBeamA.position.set(0, height + 0.1, -0.95);
    applyShadow(topBeamA, true, false);
    gantry.add(topBeamA);

    const topBeamB = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.55, 0.42), steelYellowMat);
    topBeamB.position.set(0, height + 0.1, 0.95);
    applyShadow(topBeamB, true, false);
    gantry.add(topBeamB);

    for (let sx = -8; sx <= 8; sx += 4) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 2.1), steelDarkMat);
      tie.position.set(sx, height + 0.15, 0);
      gantry.add(tie);
    }

    // 吊运轨道滑车（缓慢往复移动，赋予工业区生机）
    const trolley = new THREE.Group();
    const trolleyBody = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65, 2.3), steelDarkMat);
    trolley.add(trolleyBody);
    const trolleyBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), beaconMat);
    trolleyBeacon.position.y = -0.42;
    trolley.add(trolleyBeacon);
    trolley.position.set(0, height - 0.15, 0);
    gantry.add(trolley);

    const gxCenter = ZONES.hot.x;
    const gzCenter = ZONES.hot.z;
    gantry.position.set(gxCenter, 0, gzCenter);
    scene.add(gantry);

    // 龙门柱脚避让碰撞盒（位于区域最外缘 x=35.2 与 x=56.8，不阻塞通道）
    colliders.push({ minX: 34.5, maxX: 35.9, minZ: gzCenter - 1.3, maxZ: gzCenter + 1.3, h: height });
    colliders.push({ minX: 56.1, maxX: 57.5, minZ: gzCenter - 1.3, maxZ: gzCenter + 1.3, h: height });

    // 东侧外缘增设高压储罐与连接管道
    addTank(64, 9, 0xd9e6f0, 0xff9436);
    addTank(64, 15, 0xd9e6f0, 0xff9436);
    addPipe(64, 9, 64, 15, 2.5, 0x5c778c);

    updaters.push((dt, t) => {
      trolley.position.x = Math.sin(t * 0.45) * 6.8;
    });
  }

  // ---------- 北侧 Boss 区入口警戒门柱（z = -42 两侧） ----------
  function buildBossArenaLandmarks() {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x344352, roughness: 0.48, metalness: 0.55 });
    const warnMat = new THREE.MeshStandardMaterial({
      color: 0xff526e, emissive: 0xff2b4f, emissiveIntensity: 1.5, roughness: 0.25,
    });
    const gateBeacons = [];
    for (const gx of [-14, 14]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 3.8, 6), postMat);
      pillar.position.set(gx, 1.9, ARENA.bossZoneMinZ);
      applyShadow(pillar, true, true);
      scene.add(pillar);
      registerSolidMesh(pillar);
      colliders.push({
        minX: gx - 0.72, maxX: gx + 0.72,
        minZ: ARENA.bossZoneMinZ - 0.72, maxZ: ARENA.bossZoneMinZ + 0.72,
        h: 4.0,
      });

      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.28, 6), warnMat);
      stripe.position.set(gx, 3.1, ARENA.bossZoneMinZ);
      scene.add(stripe);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), warnMat);
      orb.position.set(gx, 4.35, ARENA.bossZoneMinZ);
      scene.add(orb);
      gateBeacons.push(orb);
    }
    updaters.push((dt, t) => {
      for (const orb of gateBeacons) {
        orb.rotation.y += dt * 1.6;
        orb.position.y = 4.35 + Math.sin(t * 2.8) * 0.1;
      }
    });
  }

  // ---------- 储液罐 / 导能塔 / 晶体簇 / 管线 ----------
  function addTank(x, z, color, accent) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.25, 2.8, 12),
      new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: 0.35, flatShading: true }),
    );
    body.position.y = 1.4;
    applyShadow(body, true, true);
    group.add(body);
    registerSolidMesh(body);

    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.28, 0.45, 12),
      new THREE.MeshStandardMaterial({ color: 0x4c667c, roughness: 0.45, metalness: 0.5, flatShading: true }),
    );
    dome.position.y = 3.0;
    applyShadow(dome, true, true);
    group.add(dome);

    const bandMat = new THREE.MeshStandardMaterial({
      color: accent, emissive: accent, emissiveIntensity: 0.85, roughness: 0.3,
    });
    for (const y of [0.65, 1.45, 2.25]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(1.27, 0.06, 6, 18), bandMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      group.add(band);
    }

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), bandMat);
    lamp.position.y = 3.4;
    group.add(lamp);

    group.position.set(x, 0, z);
    scene.add(group);
    colliders.push({ minX: x - 1.4, maxX: x + 1.4, minZ: z - 1.4, maxZ: z + 1.4, h: 3.3 });
  }

  function addPylon(x, z, color) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.86, 0.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b5469, roughness: 0.5, metalness: 0.48, flatShading: true }),
    );
    base.position.y = 0.2;
    applyShadow(base, true, true);
    group.add(base);
    registerSolidMesh(base);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 4.4, 6),
      new THREE.MeshStandardMaterial({ color: 0xd0dfe9, roughness: 0.48, metalness: 0.32, flatShading: true }),
    );
    mast.position.y = 2.35;
    applyShadow(mast, true, true);
    group.add(mast);
    registerSolidMesh(mast);

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.5, roughness: 0.22, metalness: 0.25 }),
    );
    orb.position.y = 4.9;
    group.add(orb);

    const ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.05, 6, 20), ringMat);
    ring.position.y = 4.9;
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    group.position.set(x, 0, z);
    scene.add(group);
    colliders.push({ minX: x - 0.78, maxX: x + 0.78, minZ: z - 0.78, maxZ: z + 0.78, h: 4.8 });

    updaters.push((dt, t) => {
      orb.rotation.y += dt * 1.25;
      orb.position.y = 4.9 + Math.sin(t * 2.1 + x) * 0.12;
      ring.rotation.z += dt * 0.75;
      ringMat.opacity = 0.48 + 0.25 * Math.sin(t * 2 + z * 0.1);
    });
  }

  function addCrystalCluster(x, z, color) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.95, roughness: 0.22, metalness: 0.2, flatShading: true,
    });
    const rockBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 1.05, 0.24, 6),
      new THREE.MeshStandardMaterial({ color: 0x566678, roughness: 0.88, flatShading: true }),
    );
    rockBase.position.y = 0.12;
    group.add(rockBase);

    const specs = [
      [0, 0, 0.28, 1.55, 0.08, -0.06],
      [0.44, 0.18, 0.22, 1.05, 0.24, -0.26],
      [-0.4, 0.28, 0.2, 0.92, -0.22, 0.22],
      [0.14, -0.45, 0.18, 0.84, -0.28, -0.14],
      [-0.35, -0.32, 0.21, 1.15, 0.18, 0.28],
    ];
    for (const [cx, cz, r, h, rx, rz] of specs) {
      const crystal = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mat);
      crystal.position.set(cx, h / 2 + 0.06, cz);
      crystal.rotation.set(rx, cx * 2, rz);
      applyShadow(crystal, true, false);
      group.add(crystal);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.1, 18), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(ring);

    group.position.set(x, 0, z);
    scene.add(group);
    registerSolidMesh(rockBase);
    colliders.push({ minX: x - 1.0, maxX: x + 1.0, minZ: z - 1.0, maxZ: z + 1.0, h: 1.65 });
    updaters.push((dt, t) => {
      ring.scale.setScalar(1 + 0.08 * Math.sin(t * 2 + x));
    });
  }

  function addPipe(x1, z1, x2, z2, y, color) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, len, 8),
      new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: 0.45 }),
    );
    pipe.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    if (Math.abs(dx) >= Math.abs(dz)) pipe.rotation.z = Math.PI / 2;
    else pipe.rotation.x = Math.PI / 2;
    applyShadow(pipe, true, false);
    scene.add(pipe);

    const postMat = new THREE.MeshStandardMaterial({ color: 0x456075, roughness: 0.5, metalness: 0.48 });
    for (const t of [0.15, 0.85]) {
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, y, 6), postMat);
      post.position.set(px, y / 2, pz);
      applyShadow(post, true, true);
      scene.add(post);
      registerSolidMesh(post);
      colliders.push({ minX: px - 0.32, maxX: px + 0.32, minZ: pz - 0.32, maxZ: pz + 0.32, h: y });
    }
  }

  // ---------- 升级版蓝图补给箱与矩阵轨道空投舱 ----------
  function createSupplyPod(cfg) {
    const group = new THREE.Group();
    const isAir = Boolean(cfg.airdrop);
    const accentColor = isAir ? 0xffcb4d : 0x3ec8ff;

    const boxMat = new THREE.MeshStandardMaterial({
      color: isAir ? 0xe4eef6 : 0xdce8f2,
      emissive: isAir ? 0x5c3e08 : 0x0d5b82,
      emissiveIntensity: isAir ? 0.28 : 0.22,
      roughness: 0.42,
      metalness: 0.36,
      flatShading: true,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x354d62, roughness: 0.48, metalness: 0.5, flatShading: true,
    });
    const latchMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    let box;
    if (isAir) {
      // 轨道空投舱：六边形锥体舱身 + 4 枚外展气动稳定尾翼 + 顶部信标冠
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.38, 0.34, 6), darkArmorMat);
      foot.position.y = 0.17;
      applyShadow(foot, true, true);
      group.add(foot);

      box = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.12, 1.85, 6), boxMat);
      box.position.y = 1.24;
      applyShadow(box, true, true);
      group.add(box);

      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.76, 0.42, 6), darkArmorMat);
      nose.position.y = 2.38;
      applyShadow(nose, true, false);
      group.add(nose);

      // 4 枚外展稳定尾翼
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const finHolder = new THREE.Group();
        finHolder.rotation.y = a;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.72), darkArmorMat);
        fin.position.set(0, 0.78, 1.08);
        fin.rotation.x = 0.36;
        applyShadow(fin, true, true);
        finHolder.add(fin);

        const finGlow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.12), latchMat);
        finGlow.position.set(0, 0.92, 1.32);
        finGlow.rotation.x = 0.36;
        finHolder.add(finGlow);

        group.add(finHolder);
      }

      const capGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), latchMat);
      capGlow.position.y = 2.75;
      group.add(capGlow);
    } else {
      // 标准战术蓝图补给舱：切角装甲底座 + 上盖 + 发光青色锁扣灯条
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.36, 1.72), darkArmorMat);
      base.position.y = 0.18;
      applyShadow(base, true, true);
      group.add(base);

      box = new THREE.Mesh(new THREE.BoxGeometry(1.54, 1.02, 1.54), boxMat);
      box.position.y = 0.86;
      applyShadow(box, true, true);
      group.add(box);

      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.12, 0.32, 4), darkArmorMat);
      lid.rotation.y = Math.PI / 4;
      lid.position.y = 1.52;
      applyShadow(lid, true, true);
      group.add(lid);

      // 四侧发光青色锁扣条
      for (const [lx, lz, sx, sz] of [
        [0, 0.79, 1.18, 0.1],
        [0, -0.79, 1.18, 0.1],
        [0.79, 0, 0.1, 1.18],
        [-0.79, 0, 0.1, 1.18],
      ]) {
        const latch = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.14, sz), latchMat);
        latch.position.set(lx, 1.12, lz);
        group.add(latch);
      }
    }

    // 旋转全息环
    const holoMat = new THREE.MeshBasicMaterial({
      map: isAir ? crateHoloTexGold : crateHoloTexCyan,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const holoRing = new THREE.Mesh(
      new THREE.CylinderGeometry(isAir ? 1.55 : 1.32, isAir ? 1.55 : 1.32, 0.36, 18, 1, true),
      holoMat,
    );
    holoRing.position.y = isAir ? 1.55 : 1.15;
    group.add(holoRing);

    // 地面脉冲指示环
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentColor, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(isAir ? 1.55 : 1.28, isAir ? 1.82 : 1.5, 36),
      ringMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.065;
    group.add(ring);

    const label = makeLabelSprite(cfg.name, {
      height: 1.0,
      border: isAir ? 'rgba(255,209,102,0.85)' : 'rgba(62,200,255,0.8)',
      background: 'rgba(14, 30, 48, 0.84)',
    });
    label.position.set(0, isAir ? 3.5 : 3.0, 0);
    group.add(label);

    let beam = null;
    if (isAir) {
      beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.68, 38, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd166, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      beam.position.y = 19;
      group.add(beam);
    }

    group.position.set(cfg.x, 0, cfg.z);
    scene.add(group);
    registerSolidMesh(box);
    const podR = isAir ? 1.05 : 0.92;
    colliders.push({
      minX: cfg.x - podR, maxX: cfg.x + podR,
      minZ: cfg.z - podR, maxZ: cfg.z + podR,
      h: isAir ? 2.4 : 1.7,
    });

    const crate = {
      ...cfg,
      group,
      box,
      boxMat,
      latchMat,
      holoRing,
      ring,
      ringMat,
      label,
      beam,
      pos: group.position,
      opened: false,
    };
    labelItems.push({ kind: 'crate', sprite: label, crate, x: cfg.x, z: cfg.z, hideNear: 8.5 });
    return crate;
  }

  // ---------- 升级版科幻传送刷怪笼 ----------
  function createTeleportPod(cfg) {
    const isElite = cfg.area === 'elite';
    const accent = isElite ? 0xff8636 : 0x947dff;
    const group = new THREE.Group();

    const armorLight = new THREE.MeshStandardMaterial({
      color: 0xd3e0eb, roughness: 0.48, metalness: 0.34, flatShading: true,
    });
    const armorDark = new THREE.MeshStandardMaterial({
      color: 0x354c61, roughness: 0.45, metalness: 0.55, flatShading: true,
    });
    const glow = new THREE.MeshStandardMaterial({
      color: accent, emissive: accent, emissiveIntensity: 1.75, roughness: 0.25, metalness: 0.25,
    });

    // 六角装甲基座（注册实体碰撞与射线网格）
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.68, 0.42, 6), armorDark);
    base.position.y = 0.21;
    applyShadow(base, true, true);
    group.add(base);
    registerSolidMesh(base);

    const baseGlow = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.065, 6, 6), glow);
    baseGlow.rotation.x = Math.PI / 2;
    baseGlow.position.y = 0.44;
    group.add(baseGlow);

    // 3 根弧形外倾约束装甲肋臂（120° 均布）
    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI * 2) / 3;
      const ribGroup = new THREE.Group();
      ribGroup.rotation.y = a;

      const lowerRib = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.35, 0.32), armorLight);
      lowerRib.position.set(0, 1.0, 1.24);
      lowerRib.rotation.x = -0.18;
      applyShadow(lowerRib, true, true);
      ribGroup.add(lowerRib);

      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.38), armorDark);
      knee.position.set(0, 1.62, 1.34);
      ribGroup.add(knee);

      const upperRib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.28), armorLight);
      upperRib.position.set(0, 2.18, 1.12);
      upperRib.rotation.x = 0.36;
      applyShadow(upperRib, true, false);
      ribGroup.add(upperRib);

      const ribStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), glow);
      ribStrip.position.set(0, 1.05, 1.06);
      ribStrip.rotation.x = -0.18;
      ribGroup.add(ribStrip);

      group.add(ribGroup);
    }

    // 顶部发射环与脉动光环
    const topEmitter = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.11, 6, 12), armorDark);
    topEmitter.rotation.x = Math.PI / 2;
    topEmitter.position.y = 2.66;
    group.add(topEmitter);

    const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.06, 6, 24), glow);
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.y = 2.74;
    group.add(pulseRing);

    // 内部发光能量核心
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glow);
    core.position.y = 1.55;
    group.add(core);

    // 六边形全息约束能量罩（使用 createEnergyFieldTexture）
    const fieldTex = isElite ? spawnerFieldElite : spawnerFieldSmall;
    const fieldMat = new THREE.MeshBasicMaterial({
      map: fieldTex,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const field = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.14, 2.15, 12, 1, true), fieldMat);
    field.position.y = 1.48;
    group.add(field);

    group.position.set(cfg.x, 0, cfg.z);
    scene.add(group);

    colliders.push({
      minX: cfg.x - 1.48, maxX: cfg.x + 1.48,
      minZ: cfg.z - 1.48, maxZ: cfg.z + 1.48,
      h: 2.8,
    });

    updaters.push((dt, t) => {
      core.rotation.y += dt * 1.9;
      core.rotation.x += dt * 0.8;
      core.position.y = 1.55 + Math.sin(t * 2.5 + cfg.x) * 0.14;
      pulseRing.rotation.z += dt * 0.9;
      const ps = 1 + 0.06 * Math.sin(t * 3.0 + cfg.z);
      pulseRing.scale.setScalar(ps);
      fieldMat.opacity = 0.36 + 0.14 * Math.sin(t * 2.2 + cfg.z);
    });

    return {
      ...cfg,
      group,
      pos: group.position,
      spawnPos: new THREE.Vector3(cfg.spawnX, 0, cfg.spawnZ),
      timer: 2,
      enemy: null,
      nameIndex: 0,
    };
  }

  // ---------- 远景地平线：Low-Poly 群山、巨型风力发电机、光伏阵、能源巨塔 ----------
  function buildHorizonVista() {
    // 1) 环绕 360° 的明快白昼 Low-Poly 群山与阶梯台地
    const mtnFrontMat = new THREE.MeshStandardMaterial({
      color: 0x6f98b8, roughness: 0.9, metalness: 0.05, flatShading: true,
    });
    const mtnBackMat = new THREE.MeshStandardMaterial({
      color: 0x5d86a8, roughness: 0.92, metalness: 0.04, flatShading: true,
    });
    const mtnCapMat = new THREE.MeshStandardMaterial({
      color: 0xd8eaf6, roughness: 0.82, metalness: 0.05, flatShading: true,
    });

    const mountainSpecs = [
      // 北侧（Boss 方向主视野）
      [-136, -152, 38, 46, 6, true],
      [-72, -172, 48, 58, 5, true],
      [76, -166, 46, 54, 6, true],
      [142, -146, 40, 46, 5, true],
      [-24, -195, 58, 64, 7, false],
      [34, -192, 54, 60, 6, false],
      // 东西两侧层峦
      [-168, -68, 42, 48, 6, true],
      [-176, 16, 46, 52, 5, false],
      [-160, 92, 38, 42, 6, true],
      [166, -60, 42, 46, 6, true],
      [178, 22, 48, 52, 5, false],
      [158, 96, 40, 44, 6, true],
      // 南侧远山
      [-110, 160, 44, 48, 6, false],
      [-22, 180, 50, 54, 5, false],
      [60, 172, 46, 48, 6, false],
      [120, 148, 38, 42, 5, true],
    ];

    for (const [mx, mz, r, h, segs, hasCap] of mountainSpecs) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, segs), hasCap ? mtnFrontMat : mtnBackMat);
      m.position.set(mx, h * 0.46, mz);
      m.rotation.y = (mx * 0.05 + mz * 0.03);
      scene.add(m);

      if (hasCap) {
        const capH = h * 0.32;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, capH, segs), mtnCapMat);
        cap.position.set(mx, h * 0.46 + h * 0.5 - capH * 0.49, mz);
        cap.rotation.y = m.rotation.y;
        scene.add(cap);
      }
    }

    // 2) 5 座巨型未来智慧能源风力发电机（平滑旋转三叶风轮）
    const turbineWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xe6eff6, roughness: 0.45, metalness: 0.22, flatShading: true,
    });
    const turbineAccentMat = new THREE.MeshStandardMaterial({
      color: 0x2ba8ea, emissive: 0x1680c8, emissiveIntensity: 0.55, roughness: 0.35,
    });
    const turbineHubMat = new THREE.MeshStandardMaterial({
      color: 0x3b5368, roughness: 0.42, metalness: 0.45,
    });

    const turbineSpecs = [
      [-106, -70, 40, 0.38, 0.72],
      [110, -56, 44, -0.45, 0.65],
      [-112, 46, 38, 0.95, 0.8],
      [108, 64, 42, -1.1, 0.68],
      [-58, -132, 48, 0.15, 0.62],
    ];
    const rotors = [];

    for (const [tx, tz, h, yaw, speed] of turbineSpecs) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.8, 4.0, 8), turbineHubMat);
      base.position.y = 2.0;
      g.add(base);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.65, h, 8), turbineWhiteMat);
      mast.position.y = h / 2 + 2.0;
      g.add(mast);

      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 1.4, 8), turbineAccentMat);
      stripe.position.y = h * 0.72;
      g.add(stripe);

      // 机舱
      const nacelle = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.0, 4.6), turbineWhiteMat);
      nacelle.position.set(0, h + 2.2, -0.4);
      g.add(nacelle);

      // 三叶旋转风轮
      const rotor = new THREE.Group();
      rotor.position.set(0, h + 2.2, 2.1);

      const hub = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.1, 8), turbineHubMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.z = 0.65;
      rotor.add(hub);

      for (let b = 0; b < 3; b += 1) {
        const bladeHolder = new THREE.Group();
        bladeHolder.rotation.z = (b * Math.PI * 2) / 3;

        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.82, 14.2, 0.24), turbineWhiteMat);
        blade.position.y = 7.2;
        blade.rotation.y = 0.16;
        bladeHolder.add(blade);

        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, 0.26), turbineAccentMat);
        tip.position.y = 13.4;
        tip.rotation.y = 0.16;
        bladeHolder.add(tip);

        rotor.add(bladeHolder);
      }

      rotor.rotation.z = tx * 0.1;
      g.add(rotor);
      g.position.set(tx, 0, tz);
      g.rotation.y = yaw;
      scene.add(g);
      rotors.push({ rotor, speed });
    }

    updaters.push((dt) => {
      for (const r of rotors) r.rotor.rotation.z -= dt * r.speed;
    });

    // 3) 太阳能光伏阵列区（基地外围东西侧）
    const pvPanelMat = new THREE.MeshStandardMaterial({
      color: 0x1d4f82, emissive: 0x0b2a4d, emissiveIntensity: 0.25, roughness: 0.24, metalness: 0.65,
    });
    const pvFrameMat = new THREE.MeshStandardMaterial({ color: 0xc8d8e4, roughness: 0.5, metalness: 0.45 });

    const addSolarField = (cx, cz, rows, cols, yaw = 0) => {
      const field = new THREE.Group();
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const px = (c - (cols - 1) / 2) * 5.2;
          const pz = (r - (rows - 1) / 2) * 4.4;
          const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.8, 6), pvFrameMat);
          stand.position.set(px, 0.9, pz);
          field.add(stand);

          const frame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 2.8), pvFrameMat);
          frame.position.set(px, 1.9, pz);
          frame.rotation.x = 0.42;
          field.add(frame);

          const cell = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.08, 2.5), pvPanelMat);
          cell.position.set(px, 1.98, pz);
          cell.rotation.x = 0.42;
          field.add(cell);
        }
      }
      field.position.set(cx, 0, cz);
      field.rotation.y = yaw;
      scene.add(field);
    };

    addSolarField(-100, -10, 3, 3, 0.12);
    addSolarField(102, 14, 3, 3, -0.15);
    addSolarField(96, -86, 2, 3, -0.35);

    // 4) 远景科幻能源天际线建筑群
    addDistantTower(-98, -46, 26, 0xc9dae6, 0x3ec8ff);
    addDistantTower(100, -30, 24, 0xc3d5e2, 0xffa63b);
    addDistantTower(-96, 34, 20, 0xd1e0eb, 0x3ddc97);
    addDistantTower(98, 54, 28, 0xc9dae6, 0x3ec8ff);
    addDistantTower(-42, 110, 22, 0xc3d5e2, 0x3ec8ff);
    addDistantTower(46, 112, 24, 0xd1e0eb, 0xffa63b);

    // 5) 北侧 Boss 区正后方巨型矩阵能源尖塔（TPS 核心视觉锚点）
    buildNorthernEnergySpire(0, -124);
  }

  function addDistantTower(x, z, h, bodyColor, accentColor) {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: bodyColor, roughness: 0.62, metalness: 0.25, flatShading: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x3d5870, roughness: 0.5, metalness: 0.45,
    });
    const winMat = new THREE.MeshBasicMaterial({ color: accentColor });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(7.2, h * 0.65, 7.2), bodyMat);
    lower.position.y = h * 0.325;
    group.add(lower);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(4.8, h * 0.35, 4.8), trimMat);
    upper.position.y = h * 0.825;
    group.add(upper);

    for (let i = 0; i < 4; i += 1) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.36, 7.32), winMat);
      strip.position.y = h * (0.18 + i * 0.13);
      group.add(strip);
    }

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 5.5, 6), trimMat);
    antenna.position.y = h + 2.75;
    group.add(antenna);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5a6e }));
    beacon.position.y = h + 5.7;
    group.add(beacon);

    group.position.set(x, 0, z);
    scene.add(group);

    updaters.push((dt, t) => {
      beacon.scale.setScalar(1 + 0.25 * Math.sin(t * 3 + x));
    });
  }

  function buildNorthernEnergySpire(x, z) {
    const spire = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xdce8f2, roughness: 0.48, metalness: 0.32, flatShading: true,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x2e4154, roughness: 0.45, metalness: 0.55, flatShading: true,
    });
    const coreGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff5c70, emissive: 0xff3052, emissiveIntensity: 1.5, roughness: 0.25,
    });
    const ringGlowMat = new THREE.MeshStandardMaterial({
      color: 0x45d0ff, emissive: 0x169be8, emissiveIntensity: 1.2, roughness: 0.25,
    });

    // 巨型主干塔身（54 单位高）
    const base = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 11.5, 16, 8), darkMat);
    base.position.y = 8;
    spire.add(base);

    const mid = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 6.2, 26, 8), hullMat);
    mid.position.y = 28;
    spire.add(mid);

    const needle = new THREE.Mesh(new THREE.ConeGeometry(3.6, 16, 8), darkMat);
    needle.position.y = 49;
    spire.add(needle);

    // 两侧对称巨型斜撑翼
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 30, 5.2), hullMat);
      wing.position.set(side * 8.6, 14, 0);
      wing.rotation.z = side * 0.22;
      spire.add(wing);
    }

    // 垂直高能红光核心槽
    const coreBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 36, 7.6), coreGlowMat);
    coreBar.position.y = 26;
    spire.add(coreBar);

    // 巨大旋转能量光环
    const haloA = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.38, 8, 32), ringGlowMat);
    haloA.rotation.x = Math.PI / 2;
    haloA.position.y = 33;
    spire.add(haloA);

    const haloB = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.32, 8, 28), coreGlowMat);
    haloB.rotation.x = Math.PI / 2;
    haloB.position.y = 41;
    spire.add(haloB);

    spire.position.set(x, 0, z);
    scene.add(spire);

    updaters.push((dt, t) => {
      haloA.rotation.z += dt * 0.35;
      haloB.rotation.z -= dt * 0.55;
      haloB.rotation.y = Math.sin(t * 0.7) * 0.25;
    });
  }

  // ---------- 3 架高空自主巡逻无人机 ----------
  function createPatrolDrones() {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xeaf3fa, roughness: 0.4, metalness: 0.35, flatShading: true,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x355068, roughness: 0.45, metalness: 0.5, flatShading: true,
    });
    const navCyanMat = new THREE.MeshBasicMaterial({ color: 0x3ec8ff });
    const navAmberMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });

    const droneConfigs = [
      { rx: 44, rz: 38, y: 24.5, speed: 0.24, phase: 0.4, cx: 0, cz: 0 },
      { rx: 56, rz: 28, y: 28.5, speed: -0.20, phase: 2.3, cx: 0, cz: -18 },
      { rx: 34, rz: 46, y: 31.0, speed: 0.21, phase: 4.1, cx: 10, cz: 12 },
    ];

    const drones = [];
    for (const cfg of droneConfigs) {
      const d = new THREE.Group();

      const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.5, 4), bodyMat);
      fuselage.rotation.x = Math.PI / 2;
      d.add(fuselage);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.85), wingMat);
      wingL.position.set(0, 0, -0.2);
      d.add(wingL);

      const thruster = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), navCyanMat);
      thruster.position.set(0, 0, -1.28);
      d.add(thruster);

      const tipL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), navAmberMat);
      tipL.position.set(-1.42, 0, -0.2);
      d.add(tipL);

      const tipR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), navCyanMat);
      tipR.position.set(1.42, 0, -0.2);
      d.add(tipR);

      scene.add(d);
      drones.push({ group: d, ...cfg });
    }

    updaters.push((dt, t) => {
      for (const dr of drones) {
        const a = t * dr.speed + dr.phase;
        const x = dr.cx + Math.cos(a) * dr.rx;
        const z = dr.cz + Math.sin(a) * dr.rz;
        const y = dr.y + Math.sin(t * 1.4 + dr.phase) * 0.8;
        const vx = -Math.sin(a) * dr.rx * dr.speed;
        const vz = Math.cos(a) * dr.rz * dr.speed;
        dr.group.position.set(x, y, z);
        dr.group.rotation.y = Math.atan2(vx, vz);
        dr.group.rotation.z = dr.speed > 0 ? 0.18 : -0.18;
      }
    });
  }

  // ---------- 阳光能量微尘（约 180 颗柔和粒子，lowFx 时自动跳过） ----------
  function createEnergyMotes() {
    const count = 180;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    const cCyan = new THREE.Color(0x9be7ff);
    const cSun = new THREE.Color(0xfff4cf);
    const cWhite = new THREE.Color(0xffffff);

    const moteSpread = ARENA.halfSize * 2 - 8;
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * moteSpread;
      positions[i * 3 + 1] = 1.6 + Math.random() * 16.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * moteSpread;
      seeds[i] = Math.random() * Math.PI * 2;

      const pick = i % 3 === 0 ? cCyan : (i % 3 === 1 ? cSun : cWhite);
      colors[i * 3] = pick.r;
      colors[i * 3 + 1] = pick.g;
      colors[i * 3 + 2] = pick.b;
    }

    // 圆形柔光粒子贴图
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = 64;
    spriteCanvas.height = 64;
    const sctx = spriteCanvas.getContext('2d');
    const sg = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    sg.addColorStop(0, 'rgba(255,255,255,1)');
    sg.addColorStop(0.45, 'rgba(235,248,255,0.65)');
    sg.addColorStop(1, 'rgba(235,248,255,0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    const moteTex = new THREE.CanvasTexture(spriteCanvas);
    moteTex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: moteTex,
      size: 0.55,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    scene.add(points);

    updaters.push((dt, t) => {
      const posAttr = geo.attributes.position;
      for (let i = 0; i < count; i += 1) {
        let y = posAttr.getY(i) + dt * (0.28 + (i % 5) * 0.05);
        if (y > 18.5) y = 1.6;
        const x = posAttr.getX(i) + Math.sin(t * 0.6 + seeds[i]) * dt * 0.25;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    });
  }
}
