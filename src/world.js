import * as THREE from 'three';
import {
  ARENA, ZONES, ROUTES, CRATES, OBSTACLES, BOSS_PILLARS, SPAWNERS,
} from './config.js';
import { makeLabelSprite } from './helpers.js';

/**
 * 构建单关卡世界：天空、地面、区域标记、路线、矩阵基站、蓝图箱、掩体、
 * 刷怪笼与 Boss 立柱。返回碰撞盒、箱子、刷怪笼与动画更新函数。
 */
export function createWorld(scene) {
  const colliders = [];
  const crates = [];
  const spawners = [];
  const updaters = [];
  const labelItems = [];
  let clock = 0;

  // ---------- 提亮的天空与雾 ----------
  scene.background = new THREE.Color(0x1a4968);
  scene.fog = new THREE.FogExp2(0x4b88a4, 0.0032);
  createSky(scene);

  // ---------- 地面与网格 ----------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0x122a3a, roughness: 0.95, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(240, 120, 0x3a88b3, 0x24536d);
  grid.position.y = 0.025;
  grid.material.transparent = true;
  grid.material.opacity = 0.62;
  scene.add(grid);

  // ---------- 区域圆环与地面色块 ----------
  for (const zone of Object.values(ZONES)) {
    const color = new THREE.Color(zone.color);
    const ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, zone.r - 0.35), zone.r, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.07, zone.z);
    scene.add(ring);

    const discMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.11, side: THREE.DoubleSide, depthWrite: false,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(zone.r, 72), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(zone.x, 0.05, zone.z);
    scene.add(disc);

    if (zone.r >= 8) {
      updaters.push((dt, t) => {
        ringMat.opacity = 0.55 + 0.22 * Math.sin(t * 1.8 + zone.x * 0.1);
      });
    }
  }

  // ---------- 路线虚线 ----------
  for (const route of ROUTES) {
    const points = route.points.map(([x, z]) => new THREE.Vector3(x, 0.09, z));
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineDashedMaterial({
      color: new THREE.Color(route.color),
      dashSize: 1.4,
      gapSize: 0.9,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(geometry, material);
    line.computeLineDistances();
    scene.add(line);
  }

  // ---------- 外围边界墙 ----------
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x17384f, roughness: 0.75, metalness: 0.3 });
  const wallGlowMat = new THREE.MeshStandardMaterial({
    color: 0x4ca9d4, emissive: 0x1d6c9b, emissiveIntensity: 0.8, roughness: 0.45, metalness: 0.3,
  });
  function addWall(x, z, w, d, h = 1.2) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    wall.position.set(x, h / 2, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), wallGlowMat);
    strip.position.set(x, h + 0.04, z);
    scene.add(strip);
  }
  addWall(0, 61, 124, 1.2);
  addWall(0, -61, 124, 1.2);
  addWall(61, 0, 1.2, 124);
  addWall(-61, 0, 1.2, 124);

  // ---------- 掩体 / 立柱 ----------
  function addBox(x, z, w, d, h, color, trimColor = 0x57c7ff) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.4 }),
    );
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.92, 0.08, d * 0.92),
      new THREE.MeshStandardMaterial({
        color: trimColor, emissive: trimColor, emissiveIntensity: 0.75, roughness: 0.4, metalness: 0.3,
      }),
    );
    trim.position.set(x, h + 0.02, z);
    scene.add(trim);

    colliders.push({
      minX: x - w / 2, maxX: x + w / 2,
      minZ: z - d / 2, maxZ: z + d / 2,
    });
    return mesh;
  }
  for (const o of OBSTACLES) addBox(o.x, o.z, o.w, o.d, o.h, o.color);
  for (const o of BOSS_PILLARS) addBox(o.x, o.z, o.w, o.d, o.h, o.color, 0xff5c6c);

  // ---------- 额外场景装饰：储液罐、能源塔、晶体群、管道、远景建筑 ----------
  addTank(-24, -18, 0x2f6680, 0x57c7ff);
  addTank(30, -30, 0x2f6680, 0xffb067);
  addTank(-46, -8, 0x2f6680, 0x8f7dff);
  addTank(46, 36, 0x2f6680, 0xff8a3d);

  addPylon(-22, 28, 0x57c7ff);
  addPylon(22, 32, 0x57c7ff);
  addPylon(-22, -8, 0x7dffb2);
  addPylon(24, -26, 0xc38bff);
  addPylon(-20, -34, 0xffb067);
  addPylon(34, -22, 0xff8a3d);

  addPipe(-48, 43, -22, 43, 5.2, 0x4c7f9a);
  addPipe(-48, 43, -48, 20, 5.2, 0x4c7f9a);
  addPipe(22, 46, 48, 46, 5.2, 0x4c7f9a);
  addPipe(48, 46, 48, 20, 5.2, 0x4c7f9a);
  addPipe(-48, -48, -24, -48, 5.5, 0x4c7f9a);
  addPipe(24, -48, 48, -48, 5.5, 0x4c7f9a);

  addCrystalCluster(-42, 10, 0x8f7dff);
  addCrystalCluster(-30, 5, 0xa38bff);
  addCrystalCluster(-29, 24, 0x8f7dff);
  addCrystalCluster(42, 18, 0xffb067);
  addCrystalCluster(26, 26, 0xffd166);
  addCrystalCluster(10, -17, 0x57c7ff);

  addDistantTower(-70, -40, 18, 0x2d5c78);
  addDistantTower(73, -25, 16, 0x2d5c78);
  addDistantTower(-67, 28, 14, 0x375f76);
  addDistantTower(68, 44, 21, 0x2d5c78);
  addDistantTower(8, -82, 24, 0x2f5870);

  // ---------- 矩阵基站（交互点） ----------
  const baseGroup = new THREE.Group();
  const platformMat = new THREE.MeshStandardMaterial({ color: 0x16435f, roughness: 0.5, metalness: 0.55 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x1c5175, roughness: 0.4, metalness: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x57c7ff, emissive: 0x2aa7ff, emissiveIntensity: 2.1, roughness: 0.3, metalness: 0.4,
  });

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.35, 48), platformMat);
  platform.position.y = 0.18;
  platform.receiveShadow = true;
  platform.castShadow = true;
  baseGroup.add(platform);

  const baseRim = new THREE.Mesh(
    new THREE.TorusGeometry(4.35, 0.09, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0x57c7ff, emissive: 0x2aa7ff, emissiveIntensity: 1.5 }),
  );
  baseRim.rotation.x = Math.PI / 2;
  baseRim.position.y = 0.4;
  baseGroup.add(baseRim);

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 6.4, 16), towerMat);
  tower.position.y = 3.55;
  tower.castShadow = true;
  baseGroup.add(tower);

  for (const y of [2.6, 4.2, 5.6]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55 - (y - 2.6) * 0.12, 0.09, 8, 40), glowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    baseGroup.add(ring);
  }

  const baseCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 0), glowMat);
  baseCore.position.y = 7.2;
  baseGroup.add(baseCore);

  const orbiters = [];
  for (let i = 0; i < 3; i += 1) {
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), glowMat);
    cube.userData.angle = (i * Math.PI * 2) / 3;
    cube.userData.y = 3.2 + i * 1.1;
    baseGroup.add(cube);
    orbiters.push(cube);
  }

  const baseLight = new THREE.PointLight(0x57c7ff, 85, 28, 2);
  baseLight.position.y = 4.6;
  baseGroup.add(baseLight);

  baseGroup.position.set(0, 0, 0);
  scene.add(baseGroup);
  colliders.push({ minX: -0.9, maxX: 0.9, minZ: -0.9, maxZ: 0.9 });

  // 区域氛围灯
  const bossLight = new THREE.PointLight(0xff4d6d, 110, 40, 2);
  bossLight.position.set(0, 9, -48);
  scene.add(bossLight);
  const hotLight = new THREE.PointLight(0xff8a3d, 75, 30, 2);
  hotLight.position.set(34, 7, 10);
  scene.add(hotLight);
  const sideLight = new THREE.PointLight(0x9a7dff, 55, 26, 2);
  sideLight.position.set(-34, 7, 10);
  scene.add(sideLight);

  updaters.push((dt, t) => {
    baseCore.rotation.y += dt * 0.9;
    baseCore.position.y = 7.2 + Math.sin(t * 2) * 0.16;
    baseRim.rotation.z += dt * 0.25;
    baseLight.intensity = 78 + Math.sin(t * 2.2) * 16;
    for (const c of orbiters) {
      c.userData.angle += dt * 0.8;
      c.position.set(
        Math.cos(c.userData.angle) * 2.5,
        c.userData.y + Math.sin(t * 2 + c.userData.angle) * 0.2,
        Math.sin(c.userData.angle) * 2.5,
      );
      c.rotation.x += dt * 1.2;
      c.rotation.y += dt * 1.5;
    }
  });

  // ---------- 蓝图补给箱 / 矩阵空投 ----------
  for (const cfg of CRATES) {
    const group = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0x1b4f66, emissive: 0x117aa0, emissiveIntensity: 1.1, roughness: 0.35, metalness: 0.5,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), boxMat);
    box.position.y = 0.75;
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.12, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x7fe9ff, emissive: 0x3fc0ff, emissiveIntensity: 1.3 }),
    );
    top.position.y = 1.5;
    group.add(top);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7fe9ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.45, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);

    const label = makeLabelSprite(cfg.name, {
      height: 1.0, border: 'rgba(127,233,255,0.7)',
    });
    label.position.set(0, 3.0, 0);
    group.add(label);

    let beam = null;
    if (cfg.airdrop) {
      beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 36, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd166, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      beam.position.y = 18;
      group.add(beam);
    }

    group.position.set(cfg.x, 0, cfg.z);
    scene.add(group);

    const crate = {
      ...cfg,
      group,
      box,
      boxMat,
      ring,
      ringMat,
      label,
      beam,
      pos: group.position,
      opened: false,
    };
    crates.push(crate);
    labelItems.push({ kind: 'crate', sprite: label, crate, x: cfg.x, z: cfg.z, hideNear: 8.5 });
  }

  updaters.push((dt, t) => {
    for (const crate of crates) {
      if (crate.opened) continue;
      const s = 1 + 0.06 * Math.sin(t * 3 + crate.x);
      crate.ring.scale.setScalar(s);
      crate.ringMat.opacity = 0.58 + 0.2 * Math.sin(t * 3 + crate.x);
      crate.label.position.y = 3.0 + Math.sin(t * 1.6 + crate.z) * 0.08;
      if (crate.beam) crate.beam.material.opacity = 0.11 + 0.06 * Math.sin(t * 2);
    }
  });

  // ---------- 刷怪笼（西侧小怪区 / 东侧精英区） ----------
  for (const cfg of SPAWNERS) {
    const cage = createCage(cfg);
    spawners.push(cage);
  }

  // ---------- 3D 区域标签 ----------
  const zoneLabelSpecs = [
    { zone: 'entrance', y: 5.2, height: 1.2 },
    { zone: 'base', y: 8.8, height: 1.5 },
    { zone: 'hot', y: 7.0, height: 1.4 },
    { zone: 'side', y: 6.2, height: 1.35 },
    { zone: 'boss', y: 9.8, height: 1.7 },
  ];
  for (const spec of zoneLabelSpecs) {
    const z = ZONES[spec.zone];
    const label = makeLabelSprite(z.label, { height: spec.height, border: z.color, color: '#f4fbff' });
    label.position.set(z.x, spec.y, z.z);
    scene.add(label);
    labelItems.push({ kind: 'zone', sprite: label, x: z.x, z: z.z, hideNear: z.r + 3.5 });
  }

  // ---------- 动画与接口 ----------
  // focus：玩家位置；cameraMode：越肩视角时隐藏大型世界标签，避免遮挡准星与战斗画面。
  function update(dt, focus = null, cameraMode = 'follow') {
    clock += dt;
    for (const fn of updaters) fn(dt, clock);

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
    crate.boxMat.color.set(open ? 0x1a2c3a : 0x1b4f66);
    crate.boxMat.emissive.set(open ? 0x000000 : 0x117aa0);
    crate.boxMat.emissiveIntensity = open ? 0 : 1.1;
    crate.ring.visible = !open;
    crate.label.visible = !open;
    if (crate.beam) crate.beam.visible = !open;
  }

  function resetCrates() {
    for (const crate of crates) setCrateOpen(crate, false);
  }

  return {
    colliders,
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
  // 局部搭建函数
  // ============================================================
  function createSky() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#102f4d');
    g.addColorStop(0.35, '#2b6f96');
    g.addColorStop(0.56, '#7ebbd2');
    g.addColorStop(0.66, '#f0c894');
    g.addColorStop(0.76, '#43657a');
    g.addColorStop(1, '#122434');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // 地平线处的柔和日光
    const sun = ctx.createRadialGradient(760, 330, 10, 760, 330, 170);
    sun.addColorStop(0, 'rgba(255,238,190,0.65)');
    sun.addColorStop(0.35, 'rgba(255,196,120,0.25)');
    sun.addColorStop(1, 'rgba(255,196,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 16), material);
    sky.renderOrder = -10;
    scene.add(sky);
  }

  function addTank(x, z, color, accent) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.25, 2.8, 18),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.5 }),
    );
    body.position.y = 1.4;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(1.32, 1.32, 0.18, 18),
      new THREE.MeshStandardMaterial({ color: 0x7fa8bc, roughness: 0.4, metalness: 0.5 }),
    );
    top.position.y = 2.85;
    group.add(top);
    for (const y of [0.6, 1.4, 2.2]) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(1.27, 0.055, 6, 24),
        new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.8 }),
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      group.add(band);
    }
    // 顶部指示灯
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: accent }));
    lamp.position.y = 3.1;
    group.add(lamp);
    group.position.set(x, 0, z);
    scene.add(group);
    colliders.push({ minX: x - 1.4, maxX: x + 1.4, minZ: z - 1.4, maxZ: z + 1.4 });
  }

  function addPylon(x, z, color) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.8, 0.35, 12),
      new THREE.MeshStandardMaterial({ color: 0x21465e, roughness: 0.5, metalness: 0.5 }),
    );
    base.position.y = 0.18;
    group.add(base);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 4.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x3a6782, roughness: 0.45, metalness: 0.55 }),
    );
    mast.position.y = 2.3;
    mast.castShadow = true;
    group.add(mast);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.4 }),
    );
    orb.position.y = 4.8;
    group.add(orb);
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 6, 28), ringMat);
    ring.position.y = 4.8;
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    group.position.set(x, 0, z);
    scene.add(group);
    colliders.push({ minX: x - 0.65, maxX: x + 0.65, minZ: z - 0.65, maxZ: z + 0.65 });
    updaters.push((dt, t) => {
      orb.rotation.y += dt * 1.2;
      orb.position.y = 4.8 + Math.sin(t * 2 + x) * 0.12;
      ring.rotation.z += dt * 0.7;
      ringMat.opacity = 0.45 + 0.25 * Math.sin(t * 2 + z * 0.1);
    });
  }

  function addCrystalCluster(x, z, color) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.35,
    });
    const count = 5;
    for (let i = 0; i < count; i += 1) {
      const h = 0.5 + Math.random() * 1.2;
      const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.18 + Math.random() * 0.12, h, 5), mat);
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      crystal.position.set(Math.cos(a) * (0.3 + Math.random() * 0.4), h / 2, Math.sin(a) * (0.3 + Math.random() * 0.4));
      crystal.rotation.z = (Math.random() - 0.5) * 0.35;
      crystal.rotation.x = (Math.random() - 0.5) * 0.35;
      crystal.castShadow = true;
      group.add(crystal);
    }
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.08, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(ring);
    group.position.set(x, 0, z);
    scene.add(group);
    updaters.push((dt, t) => {
      ring.scale.setScalar(1 + 0.08 * Math.sin(t * 2 + x));
    });
  }

  function addPipe(x1, z1, x2, z2, y, color) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, len, 8),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.55 }),
    );
    pipe.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    if (Math.abs(dx) >= Math.abs(dz)) pipe.rotation.z = Math.PI / 2;
    else pipe.rotation.x = Math.PI / 2;
    pipe.castShadow = true;
    scene.add(pipe);
    // 支撑柱
    for (const t of [0.15, 0.85]) {
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.14, y, 8),
        new THREE.MeshStandardMaterial({ color: 0x2c4f64, roughness: 0.5, metalness: 0.5 }),
      );
      post.position.set(px, y / 2, pz);
      scene.add(post);
    }
  }

  function addDistantTower(x, z, h, color) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(5, h, 5),
      new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.25 }),
    );
    body.position.y = h / 2;
    group.add(body);
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd58a });
    for (let i = 0; i < 4; i += 1) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.08), windowMat);
      w.position.set(0, h * (0.25 + i * 0.15), 2.53);
      group.add(w);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff6b7a }));
    beacon.position.y = h + 0.4;
    group.add(beacon);
    group.position.set(x, 0, z);
    scene.add(group);
    updaters.push((dt, t) => {
      beacon.scale.setScalar(1 + 0.25 * Math.sin(t * 3 + x));
    });
  }

  function createCage(cfg) {
    const accent = cfg.area === 'elite' ? 0xff8a3d : 0x9d86ff;
    const group = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x264c63, roughness: 0.45, metalness: 0.55 });
    const glow = new THREE.MeshStandardMaterial({
      color: accent, emissive: accent, emissiveIntensity: 2.0, roughness: 0.3, metalness: 0.35,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.3, 24), metal);
    base.position.y = 0.15;
    base.receiveShadow = true;
    base.castShadow = true;
    group.add(base);

    const postCount = 6;
    for (let i = 0; i < postCount; i += 1) {
      const a = (i / postCount) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.0, 8), metal);
      post.position.set(Math.cos(a) * 1.15, 1.15, Math.sin(a) * 1.15);
      post.castShadow = true;
      group.add(post);
    }
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.08, 8, 36), glow);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = 2.2;
    group.add(topRing);
    const midRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.05, 8, 36), glow);
    midRing.rotation.x = Math.PI / 2;
    midRing.position.y = 1.25;
    group.add(midRing);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glow);
    core.position.y = 1.55;
    group.add(core);
    const fieldMat = new THREE.MeshBasicMaterial({
      color: accent, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false,
    });
    const field = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 1.9, 16, 1, true), fieldMat);
    field.position.y = 1.15;
    group.add(field);

    group.position.set(cfg.x, 0, cfg.z);
    scene.add(group);
    colliders.push({
      minX: cfg.x - 1.25, maxX: cfg.x + 1.25,
      minZ: cfg.z - 1.25, maxZ: cfg.z + 1.25,
    });

    updaters.push((dt, t) => {
      core.rotation.y += dt * 1.8;
      core.position.y = 1.6 + Math.sin(t * 2.4 + cfg.x) * 0.12;
      midRing.rotation.z += dt * 0.8;
      fieldMat.opacity = 0.07 + 0.04 * Math.sin(t * 2 + cfg.z);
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
}
