import * as THREE from 'three';
import {
  ARENA, ZONES, ROUTES, CRATES, OBSTACLES, BOSS_PILLARS,
} from './config.js';
import { makeLabelSprite } from './helpers.js';

/**
 * 构建单关卡世界：地面、边界、区域标记、路线、矩阵基站、蓝图箱、掩体与 Boss 立柱。
 * 返回碰撞盒、箱子与动画更新函数，供 main.js 做战斗/交互判定。
 */
export function createWorld(scene) {
  const colliders = [];
  const crates = [];
  const updaters = [];
  let clock = 0;

  // ---------- 地面与网格 ----------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0x08131f, roughness: 0.96, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 网格超出场地范围，避免相机在边界外看到“悬空”
  const grid = new THREE.GridHelper(240, 120, 0x1f5577, 0x102a3e);
  grid.position.y = 0.025;
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  scene.add(grid);

  // ---------- 区域圆环与地面色块 ----------
  for (const zone of Object.values(ZONES)) {
    const color = new THREE.Color(zone.color);
    const ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, zone.r - 0.35), zone.r, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.07, zone.z);
    scene.add(ring);

    const discMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(zone.r, 72), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(zone.x, 0.05, zone.z);
    scene.add(disc);

    // 大区域做呼吸效果，帮助玩家辨认热区与 Boss 区
    if (zone.r >= 9) {
      updaters.push((dt, t) => {
        ringMat.opacity = 0.38 + 0.22 * Math.sin(t * 1.8 + zone.x * 0.1);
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
      opacity: 0.85,
    });
    const line = new THREE.Line(geometry, material);
    line.computeLineDistances();
    scene.add(line);
  }

  // ---------- 外围边界墙 ----------
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b1b2c, roughness: 0.8, metalness: 0.25 });
  const wallGlowMat = new THREE.MeshStandardMaterial({
    color: 0x1d5a80, emissive: 0x0e3a55, emissiveIntensity: 0.35, roughness: 0.5, metalness: 0.3,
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
      new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.35 }),
    );
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.92, 0.08, d * 0.92),
      new THREE.MeshStandardMaterial({
        color: trimColor, emissive: trimColor, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.3,
      }),
    );
    trim.position.set(x, h + 0.02, z);
    scene.add(trim);

    colliders.push({
      minX: x - w / 2, maxX: x + w / 2,
      minZ: z - d / 2, maxZ: z + d / 2,
    });
  }
  for (const o of OBSTACLES) addBox(o.x, o.z, o.w, o.d, o.h, o.color);
  for (const o of BOSS_PILLARS) addBox(o.x, o.z, o.w, o.d, o.h, o.color, 0xff5c6c);

  // ---------- 矩阵基站（交互点） ----------
  const baseGroup = new THREE.Group();
  const platformMat = new THREE.MeshStandardMaterial({ color: 0x0d2236, roughness: 0.55, metalness: 0.55 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x12304a, roughness: 0.4, metalness: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x57c7ff, emissive: 0x1b8fff, emissiveIntensity: 1.8, roughness: 0.3, metalness: 0.4,
  });

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.35, 48), platformMat);
  platform.position.y = 0.18;
  platform.receiveShadow = true;
  platform.castShadow = true;
  baseGroup.add(platform);

  const baseRim = new THREE.Mesh(
    new THREE.TorusGeometry(4.35, 0.09, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0x57c7ff, emissive: 0x1b8fff, emissiveIntensity: 1.2 }),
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

  const baseLight = new THREE.PointLight(0x57c7ff, 60, 24, 2);
  baseLight.position.y = 4.6;
  baseGroup.add(baseLight);

  baseGroup.position.set(0, 0, 0);
  scene.add(baseGroup);
  // 塔身碰撞盒：玩家可以走上平台，但不能穿过塔身
  colliders.push({ minX: -0.9, maxX: 0.9, minZ: -0.9, maxZ: 0.9 });

  // 区域氛围灯：Boss 区与战斗热区各一盏，帮助玩家在远处辨认地点
  const bossLight = new THREE.PointLight(0xff4d6d, 80, 36, 2);
  bossLight.position.set(0, 9, -48);
  scene.add(bossLight);
  const hotLight = new THREE.PointLight(0xff8a3d, 45, 26, 2);
  hotLight.position.set(34, 7, 10);
  scene.add(hotLight);

  updaters.push((dt, t) => {
    baseCore.rotation.y += dt * 0.9;
    baseCore.position.y = 7.2 + Math.sin(t * 2) * 0.16;
    baseRim.rotation.z += dt * 0.25;
    baseLight.intensity = 55 + Math.sin(t * 2.2) * 12;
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
      color: 0x12394a, emissive: 0x0e6f8f, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.5,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), boxMat);
    box.position.y = 0.75;
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.12, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x7fe9ff, emissive: 0x2aa8d8, emissiveIntensity: 1.0 }),
    );
    top.position.y = 1.5;
    group.add(top);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7fe9ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.45, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);

    const label = makeLabelSprite(cfg.name, {
      height: 1.2, border: 'rgba(127,233,255,0.65)',
    });
    label.position.set(0, 3.0, 0);
    group.add(label);

    let beam = null;
    if (cfg.airdrop) {
      beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 36, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd166, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false,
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
  }

  updaters.push((dt, t) => {
    for (const crate of crates) {
      if (crate.opened) continue;
      const s = 1 + 0.06 * Math.sin(t * 3 + crate.x);
      crate.ring.scale.setScalar(s);
      crate.ringMat.opacity = 0.5 + 0.2 * Math.sin(t * 3 + crate.x);
      crate.label.position.y = 3.0 + Math.sin(t * 1.6 + crate.z) * 0.08;
      if (crate.beam) crate.beam.material.opacity = 0.09 + 0.05 * Math.sin(t * 2);
    }
  });

  // ---------- 3D 文字标签 ----------
  const zoneLabelSpecs = [
    { zone: 'entrance', y: 5.4, height: 1.6 },
    { zone: 'base', y: 9.0, height: 1.9 },
    { zone: 'hot', y: 7.0, height: 1.7 },
    { zone: 'side', y: 6.0, height: 1.6 },
    { zone: 'boss', y: 10.0, height: 2.0 },
  ];
  for (const spec of zoneLabelSpecs) {
    const z = ZONES[spec.zone];
    const label = makeLabelSprite(z.label, { height: spec.height, border: z.color, color: '#eefaff' });
    label.position.set(z.x, spec.y, z.z);
    scene.add(label);
  }

  // 怪物区域标签
  const monsterLabels = [
    { text: '怪物区 · 拾荒者', x: -2, z: 28, border: 'rgba(255,176,122,0.65)' },
    { text: '怪物区 · 猎犬', x: -32, z: 24, border: 'rgba(255,141,141,0.65)' },
  ];
  for (const item of monsterLabels) {
    const label = makeLabelSprite(item.text, { height: 1.15, border: item.border });
    label.position.set(item.x, 3.7, item.z);
    scene.add(label);
  }

  // ---------- 对外接口 ----------
  function setCrateOpen(crate, open) {
    crate.opened = open;
    crate.boxMat.color.set(open ? 0x18232c : 0x12394a);
    crate.boxMat.emissive.set(open ? 0x000000 : 0x0e6f8f);
    crate.boxMat.emissiveIntensity = open ? 0 : 0.9;
    crate.ring.visible = !open;
    crate.label.visible = !open;
    if (crate.beam) crate.beam.visible = !open;
  }

  function resetCrates() {
    for (const crate of crates) setCrateOpen(crate, false);
  }

  function update(dt) {
    clock += dt;
    for (const fn of updaters) fn(dt, clock);
  }

  return {
    colliders,
    crates,
    basePosition: new THREE.Vector3(0, 0, 0),
    bossHome: ARENA.bossHome,
    bossArena: ARENA.bossArena,
    bossZoneMinZ: ARENA.bossZoneMinZ,
    bounds: ARENA.bounds,
    setCrateOpen,
    resetCrates,
    update,
  };
}
