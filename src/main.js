import * as THREE from 'three';
import {
  STORY, EQUIPMENT, SPAWNS, ARENA, COMBAT,
} from './config.js';
import {
  clamp, dist2D, damageAfterDefense, resolveCircleCollisions, pointInColliders,
  disposeObject,
} from './helpers.js';
import { createWorld } from './world.js';
import {
  createPlayer, createEnemy, createProjectileMesh, createPickupMesh,
} from './entities.js';
import { drawMap } from './minimap.js';

// ============================================================
// DOM 引用
// ============================================================
const $ = (id) => document.getElementById(id);
// 低画质模式：?lowfx=1（用于自动化测试与低配设备；关闭阴影、抗锯齿，像素比固定为 1）
const LOW_FX = new URLSearchParams(window.location.search).has('lowfx');
const dom = {
  canvasWrap: $('canvas-wrap'),
  start: $('start-screen'),
  startBtn: $('start-btn'),
  storyList: $('story-list'),
  hud: $('hud'),
  hudStats: $('hud-stats'),
  levelChip: $('level-chip'),
  hpFill: $('hp-fill'),
  hpText: $('hp-text'),
  xpFill: $('xp-fill'),
  xpText: $('xp-text'),
  atkText: $('atk-text'),
  defText: $('def-text'),
  spdText: $('spd-text'),
  crystalCount: $('crystal-count'),
  blueprintCount: $('blueprint-count'),
  beaconCount: $('beacon-count'),
  equipArm: $('equip-arm'),
  equipChest: $('equip-chest'),
  equipLeg: $('equip-leg'),
  minimap: $('minimap'),
  bossBar: $('boss-bar'),
  bossName: $('boss-name'),
  bossPhase: $('boss-phase'),
  bossFill: $('boss-fill'),
  controlsHint: $('controls-hint'),
  dashSkill: $('dash-skill'),
  dashCd: $('dash-cd'),
  ultSkill: $('ult-skill'),
  ultCd: $('ult-cd'),
  prompt: $('prompt'),
  shop: $('shop-screen'),
  shopClose: $('shop-close'),
  shopRes: $('shop-res'),
  shopList: $('shop-list'),
  healBtn: $('heal-btn'),
  mapOverlay: $('map-screen'),
  bigMap: $('big-map'),
  mapClose: $('map-close'),
  death: $('death-screen'),
  deathCount: $('death-count'),
  victory: $('victory-screen'),
  victoryStory: $('victory-story'),
  victoryStats: $('victory-stats'),
  defeat: $('defeat-screen'),
  defeatStats: $('defeat-stats'),
  toast: $('toast'),
  hurt: $('hurt-vignette'),
  floatLayer: $('float-layer'),
  crosshair: $('crosshair'),
  fatal: $('fatal'),
  fatalText: $('fatal-text'),
};

// ============================================================
// 运行时状态
// ============================================================
let renderer;
let scene;
let camera;
let world;
let player;
let boss = null;

const enemies = [];
const projectiles = [];
const pickups = [];
const effects = [];

const state = {
  phase: 'menu',       // menu | playing | dead | victory | defeat
  time: 0,
  kills: 0,
  deaths: 0,
  shake: 0,
  shopOpen: false,
  mapOpen: false,
  paused: false,
  respawnTimer: 0,
  victoryTimer: 0,
  nearBase: false,
};

const keys = new Set();
const mouse = { ndc: new THREE.Vector2(0, 0.35), down: false };

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();
const tmpVec = new THREE.Vector3();

const CAM_OFFSET = new THREE.Vector3(0, 24, 26);
const CAM_LOOK_OFFSET = new THREE.Vector3(0, 1.4, -7);
const camTarget = new THREE.Vector3();

let toastTimer = 0;

// ============================================================
// 启动
// ============================================================
window.addEventListener('error', (e) => {
  if (!dom.fatal) return;
  dom.fatal.classList.remove('hidden');
  if (dom.fatalText) dom.fatalText.textContent = `${e.message}\n${e.filename || ''}:${e.lineno || ''}`;
});
window.addEventListener('unhandledrejection', (e) => {
  if (!dom.fatal) return;
  dom.fatal.classList.remove('hidden');
  if (dom.fatalText) dom.fatalText.textContent = String(e.reason && (e.reason.stack || e.reason.message || e.reason));
});

init();

function init() {
  setupRenderer();
  setupScene();
  populateStory();
  setupUI();
  setupInput();
  requestAnimationFrame(loop);
}

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ antialias: !LOW_FX, powerPreference: 'high-performance' });
  renderer.setPixelRatio(LOW_FX ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = !LOW_FX;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.id = 'game-canvas';
  dom.canvasWrap.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function setupScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050b14);
  scene.fog = new THREE.FogExp2(0x050b14, 0.0055);

  camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 40, 60);

  const hemi = new THREE.HemisphereLight(0x8fc7ff, 0x0b1018, 1.3);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xcfe6ff, 2.4);
  sun.position.set(30, 60, 20);
  sun.castShadow = !LOW_FX;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  const sc = sun.shadow.camera;
  sc.left = -62;
  sc.right = 62;
  sc.top = 62;
  sc.bottom = -62;
  sc.near = 1;
  sc.far = 200;
  sc.updateProjectionMatrix();
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x3a5cff, 0.6);
  fill.position.set(-30, 30, -30);
  scene.add(fill);

  world = createWorld(scene);
  player = createPlayer(scene);
  camTarget.copy(player.pos).add(CAM_LOOK_OFFSET);
}

function populateStory() {
  dom.storyList.innerHTML = STORY.intro
    .map(([tag, text]) => `<div class="story-item"><b>${tag}</b><span>${text}</span></div>`)
    .join('');
}

// ============================================================
// 主循环
// ============================================================
let lastTime = performance.now();

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.0001, (now - lastTime) / 1000));
  lastTime = now;
  update(dt);
  renderer.render(scene, camera);
}

function update(dt) {
  state.paused = state.shopOpen || state.mapOpen;

  if (!state.paused) {
    world.update(dt);
    updateEffects(dt);
  }

  if (state.phase === 'playing') {
    if (!state.paused) {
      state.time += dt;
      updatePlayer(dt);
      updateEnemies(dt);
      updateProjectiles(dt);
      updatePickups(dt);
      if (state.victoryTimer > 0) {
        state.victoryTimer -= dt;
        if (state.victoryTimer <= 0) showVictory();
      }
    }
  } else if (state.phase === 'dead') {
    state.respawnTimer -= dt;
    if (state.respawnTimer <= 0) respawnPlayer();
  }

  state.shake = Math.max(0, state.shake - dt * 2.4);
  updateCamera(dt);
  syncHud();
  updateMapViews();
}

// ============================================================
// 玩家更新
// ============================================================
function updatePlayer(dt) {
  const p = player;
  p.invuln = Math.max(0, p.invuln - dt);
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  p.ultimateCooldown = Math.max(0, p.ultimateCooldown - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.hitFlash = Math.max(0, p.hitFlash - dt * 2.2);
  if (!p.alive) return;

  // 鼠标瞄准点（射线与地面 y=0 求交）
  raycaster.setFromCamera(mouse.ndc, camera);
  const hit = raycaster.ray.intersectPlane(groundPlane, aimPoint);
  if (!hit) aimPoint.copy(p.pos).addScaledVector(p.facing, 10);
  const adx = aimPoint.x - p.pos.x;
  const adz = aimPoint.z - p.pos.z;
  if (adx * adx + adz * adz > 0.25) {
    p.facing.set(adx, 0, adz).normalize();
  }
  p.group.rotation.y = Math.atan2(p.facing.x, p.facing.z);

  // 移动 / 冲刺
  const mv = getMoveDir();
  if (p.dashTime > 0) {
    p.dashTime -= dt;
    p.pos.x += p.dashDir.x * p.dashSpeed * dt;
    p.pos.z += p.dashDir.z * p.dashSpeed * dt;
    resolveCircleCollisions(p.pos, COMBAT.playerRadius, world.colliders, ARENA.bounds);
    if (p.dashTime <= 0) p.dashTime = 0;

    p.trailTimer -= dt;
    if (p.trailTimer <= 0) {
      p.trailTimer = 0.05;
      spawnRing(p.pos, p.equipment.leg ? 0x7dffb2 : 0x57c7ff, 1.5, 0.24);
    }
  } else if (mv.moving) {
    p.pos.x += mv.x * p.speed * dt;
    p.pos.z += mv.z * p.speed * dt;
    resolveCircleCollisions(p.pos, COMBAT.playerRadius, world.colliders, ARENA.bounds);
  }
  p.pos.y = 0;

  // 普攻（按住左键可连续射击）
  if (mouse.down && p.fireCooldown <= 0) fireBasic();

  // 蓝图箱：靠近自动开启（与基站的 E 键交互区分）
  for (const crate of world.crates) {
    if (crate.opened) continue;
    if (dist2D(p.pos, crate.pos) < COMBAT.crateOpenRadius) openCrate(crate);
  }

  state.nearBase = dist2D(p.pos, world.basePosition) < COMBAT.baseInteractRadius;
}

function getMoveDir() {
  let x = 0;
  let z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  const len = Math.hypot(x, z);
  if (len > 0) {
    x /= len;
    z /= len;
  }
  return { x, z, moving: len > 0 };
}

function tryDash() {
  if (state.phase !== 'playing' || state.paused) return;
  const p = player;
  if (!p.alive || p.dashCooldown > 0 || p.dashTime > 0) return;

  const mv = getMoveDir();
  if (mv.moving) p.dashDir.set(mv.x, 0, mv.z);
  else p.dashDir.copy(p.facing);
  p.dashDir.normalize();

  p.dashTime = COMBAT.dashTime;
  p.dashSpeed = p.equipment.leg ? EQUIPMENT.leg.dashSpeed : COMBAT.dashSpeed;
  p.dashCooldown = p.equipment.leg ? EQUIPMENT.leg.dashCooldown : COMBAT.dashCooldown;
  p.invuln = Math.max(p.invuln, 0.3);
  p.trailTimer = 0;
}

function fireBasic() {
  const p = player;
  p.fireCooldown = COMBAT.basicCooldown;
  const dir = p.facing.clone().setY(0).normalize();
  const mesh = createProjectileMesh(scene, p.equipment.arm ? 0xffb067 : 0x6fe8ff, 0.32, false);
  mesh.position.set(p.pos.x + dir.x * 1.1, 1.5, p.pos.z + dir.z * 1.1);
  projectiles.push({
    mesh,
    owner: 'player',
    atk: p.atk,
    radius: 0.36,
    vel: dir.multiplyScalar(COMBAT.projectileSpeed),
    life: COMBAT.projectileLife,
    ultimate: false,
    knockback: p.equipment.arm ? 1.8 : 0,
    exploded: false,
  });
}

function tryUltimate() {
  if (state.phase !== 'playing' || state.paused) return;
  const p = player;
  const all = p.equipment.arm && p.equipment.chest && p.equipment.leg;
  if (!all) {
    showToast('需要集齐臂甲、胸甲、腿甲三件外骨骼才能解锁「龙息弹」。', 1800);
    return;
  }
  if (p.ultimateCooldown > 0) return;

  p.ultimateCooldown = COMBAT.ultimateCooldown;
  const dir = p.facing.clone().setY(0).normalize();
  const mesh = createProjectileMesh(scene, 0xff7a2f, 0.62, true);
  mesh.position.set(p.pos.x + dir.x * 1.3, 1.6, p.pos.z + dir.z * 1.3);
  projectiles.push({
    mesh,
    owner: 'player',
    atk: p.atk * COMBAT.ultimateAtkMultiplier,
    radius: 0.7,
    vel: dir.multiplyScalar(28),
    life: 1.3,
    ultimate: true,
    knockback: 0,
    exploded: false,
  });
  spawnRing(p.pos, 0xffa63d, 2.4, 0.35);
  state.shake = Math.max(state.shake, 0.15);
  showToast('龙息弹！', 700);
}

// ============================================================
// 敌人 AI
// ============================================================
function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;

    // 灼烧伤害：每 0.5 秒结算一次，无视防御
    if (e.burnTime > 0) {
      e.burnTime = Math.max(0, e.burnTime - dt);
      e.burnTick -= dt;
      if (e.burnTick <= 0) {
        e.burnTick = 0.5;
        damageEnemy(e, Math.max(1, Math.round(e.burnDps * 0.5)), '灼烧');
        if (!e.alive) continue;
      }
    }

    // 受击缩放反馈
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    e.group.scale.setScalar(e.baseScale * (1 + e.hitFlash * 0.07));

    const dx = player.pos.x - e.pos.x;
    const dz = player.pos.z - e.pos.z;
    const d = Math.max(0.001, Math.hypot(dx, dz));

    if (e.isBoss) {
      updateBoss(e, dt, d, dx, dz);
      continue;
    }

    if (!e.aggro) {
      if (player.alive && d < e.aggroRange) e.aggro = true;
      else continue;
    }
    if (!player.alive) continue;
    if (d > 55) {
      e.aggro = false;
      continue;
    }

    e.attackTimer -= dt;
    e.group.rotation.y = Math.atan2(dx, dz);
    const ux = dx / d;
    const uz = dz / d;

    if (e.ranged) {
      // 矩阵守卫：保持距离并射击
      if (d > e.preferredRange + 2) moveEnemyDir(e, ux, uz, e.speed * dt);
      else if (d < e.preferredRange - 2) moveEnemyDir(e, -ux, -uz, e.speed * dt);
      else moveEnemyDir(e, -uz * e.strafeDir, ux * e.strafeDir, e.speed * 0.55 * dt);

      if (e.attackTimer <= 0 && d < e.attackRange) {
        e.attackTimer = e.attackCooldown;
        spawnEnemyProjectileDir(e, ux, uz, 0.9);
      }
    } else {
      // 近战怪物：拾荒者与猎犬
      let sp = e.speed;
      if (e.dasher) {
        e.dashTimer -= dt;
        if (e.dashing) {
          e.dashTime -= dt;
          if (e.dashTime <= 0) e.dashing = false;
          sp *= e.dashMultiplier;
        } else if (e.dashTimer <= 0 && d > 4 && d < 16) {
          e.dashing = true;
          e.dashTime = 0.35;
          e.dashTimer = 3.0;
        }
      }
      if (d > e.attackRange * 0.85) moveEnemyDir(e, ux, uz, sp * dt);
      if (d <= e.attackRange && e.attackTimer <= 0) {
        e.attackTimer = e.attackCooldown;
        damagePlayer(damageAfterDefense(e.atk, player.def), e.name);
        spawnRing(player.pos, 0xff5c6c, 1.8, 0.28);
        spawnHitParticles(new THREE.Vector3(player.pos.x, 1.6, player.pos.z), 0xff6b7a, 5);
        state.shake = Math.max(state.shake, 0.18);
      }
    }
  }
}

function moveEnemyDir(e, dx, dz, distance) {
  e.pos.x += dx * distance;
  e.pos.z += dz * distance;
  resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
  e.pos.y = 0;
}

function updateBoss(e, dt, d, dx, dz) {
  e.attackTimer -= dt;
  e.burstTimer -= dt;

  const inArena = player.alive && player.pos.z < world.bossZoneMinZ;
  if (!inArena) {
    // 玩家离开 Boss 区：Boss 回到原位并缓慢回血，防止远程白嫖
    if (e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.02 * dt);
    }
    const hdx = e.home.x - e.pos.x;
    const hdz = e.home.z - e.pos.z;
    const hd = Math.hypot(hdx, hdz);
    if (hd > 0.4) {
      e.group.rotation.y = Math.atan2(hdx, hdz);
      moveEnemyDir(e, hdx / hd, hdz / hd, e.speed * 1.1 * dt);
    }
    e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
    e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
    e.active = false;
    return;
  }

  e.active = true;

  // 三阶段：100%~60% / 60%~30% / 30% 以下
  const frac = e.hp / e.maxHp;
  const newPhase = frac < 0.3 ? 3 : frac < 0.6 ? 2 : 1;
  if (newPhase > e.phase) {
    e.phase = newPhase;
    onBossPhase(e);
  }

  e.group.rotation.y = Math.atan2(dx, dz);
  if (d > 11) moveEnemyDir(e, dx / d, dz / d, e.speed * (1 + 0.15 * (e.phase - 1)) * dt);
  else if (d < 5) moveEnemyDir(e, -dx / d, -dz / d, e.speed * 0.7 * dt);
  e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
  e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
  e.pos.y = 0;

  if (e.attackTimer <= 0) {
    const rate = 1 + 0.15 * (e.phase - 1);
    if (d < 8.5) {
      // 震荡范围攻击：先出现红圈预警，0.9 秒后结算
      e.attackTimer = e.attackCooldown / rate;
      const tx = e.pos.x;
      const tz = e.pos.z;
      telegraphCircle(tx, tz, 5.5, 0.9, () => {
        if (e.alive && player.alive && dist2D(player.pos, { x: tx, z: tz }) < 5.5 + 0.5) {
          damagePlayer(damageAfterDefense(e.atk * 1.3, player.def), '重装机甲·震荡');
        }
        spawnRing({ x: tx, z: tz }, 0xff5c6c, 5.5, 0.45);
        state.shake = Math.max(state.shake, 0.4);
        spawnHitParticles(new THREE.Vector3(tx, 0.6, tz), 0xff8a3d, 14);
      });
    } else {
      e.attackTimer = (e.attackCooldown * 0.9) / rate;
      fireEnemySpread(e, 3 + (e.phase - 1) * 2, 0.22);
    }
  }

  if (e.phase >= 2 && e.burstTimer <= 0) {
    e.burstTimer = 7.0;
    fireEnemyRadial(e, 10 + (e.phase - 2) * 4);
    showToast('重装机甲释放环形弹幕！', 1200);
  }
}

function onBossPhase(e) {
  showToast(`重装机甲进入第 ${e.phase} 阶段！`, 1600);
  state.shake = Math.max(state.shake, 0.5);
  spawnRing(e.pos, 0xff7a2f, 6, 0.6);
  fireEnemyRadial(e, e.phase === 3 ? 14 : 10);
  e.burstTimer = 6.0;
}

function spawnEnemyProjectileDir(e, dirx, dirz, factor) {
  const mesh = createProjectileMesh(scene, 0xff5c6c, e.isBoss ? 0.5 : 0.4, false);
  mesh.position.set(e.pos.x + dirx * 1.4, e.isBoss ? 2.6 : 1.6, e.pos.z + dirz * 1.4);
  projectiles.push({
    mesh,
    owner: 'enemy',
    atk: e.atk * factor,
    radius: 0.45,
    vel: new THREE.Vector3(dirx, 0, dirz).multiplyScalar(e.isBoss ? 16 : 15),
    life: 4.0,
    ultimate: false,
    knockback: 0,
    exploded: false,
  });
}

function fireEnemySpread(e, count, spread) {
  const dx = player.pos.x - e.pos.x;
  const dz = player.pos.z - e.pos.z;
  const base = Math.atan2(dx, dz);
  for (let i = 0; i < count; i += 1) {
    const a = base + (i - (count - 1) / 2) * spread;
    spawnEnemyProjectileDir(e, Math.sin(a), Math.cos(a), 0.85);
  }
}

function fireEnemyRadial(e, count) {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    spawnEnemyProjectileDir(e, Math.sin(a), Math.cos(a), 0.75);
  }
}

// ============================================================
// 子弹更新与伤害结算
// ============================================================
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const pr = projectiles[i];
    pr.life -= dt;
    const pos = pr.mesh.position;
    pos.addScaledVector(pr.vel, dt);

    let dead = false;

    // 越界 / 撞掩体 / 寿命耗尽
    if (pr.life <= 0) dead = true;
    if (Math.abs(pos.x) > 64 || Math.abs(pos.z) > 64) dead = true;
    if (pointInColliders(pos.x, pos.z, world.colliders, pr.radius)) dead = true;

    if (!dead && pr.owner === 'player') {
      for (const e of enemies) {
        if (!e.alive) continue;
        const rr = e.radius + pr.radius + 0.35;
        if (dist2D(pos, e.pos) > rr) continue;

        if (pr.ultimate) {
          explodeUltimate(pr, pos);
        } else {
          damageEnemy(e, damageAfterDefense(pr.atk, e.def), '普攻');
          if (pr.knockback && e.alive && !e.isBoss) {
            const kd = tmpVec.copy(pr.vel).setY(0);
            if (kd.lengthSq() > 0) kd.normalize();
            e.pos.x += kd.x * pr.knockback;
            e.pos.z += kd.z * pr.knockback;
            resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
          }
          spawnHitParticles(new THREE.Vector3(pos.x, pos.y, pos.z), 0x6fe8ff, 6);
        }
        dead = true;
        break;
      }
    } else if (!dead && pr.owner === 'enemy') {
      if (player.alive && player.invuln <= 0 && dist2D(pos, player.pos) < COMBAT.playerRadius + pr.radius + 0.1) {
        damagePlayer(damageAfterDefense(pr.atk, player.def), '敌方弹幕');
        dead = true;
      }
    }

    if (dead) {
      if (pr.ultimate && !pr.exploded) explodeUltimate(pr, pos);
      removeProjectileAt(i);
    }
  }
}

function explodeUltimate(pr, pos) {
  if (pr.exploded) return;
  pr.exploded = true;

  const radius = COMBAT.ultimateRadius;
  const center = { x: pos.x, z: pos.z };
  const dps = Math.max(4, Math.round(player.atk * COMBAT.ultBurnDpsRatio));

  spawnRing(center, 0xff8a3d, radius, 0.5);
  spawnHitParticles(new THREE.Vector3(pos.x, 1.5, pos.z), 0xffb067, 22);
  state.shake = Math.max(state.shake, 0.35);

  // 用副本遍历：击杀会让敌人组从场景中移除，但对象仍在数组里
  for (const e of [...enemies]) {
    if (!e.alive) continue;
    if (dist2D(center, e.pos) > radius + e.radius) continue;
    damageEnemy(e, damageAfterDefense(pr.atk, e.def), '龙息弹');
    if (e.alive) applyBurn(e, dps, COMBAT.ultimateBurnSeconds);
  }
}

function applyBurn(e, dps, seconds) {
  e.burnDps = Math.max(e.burnDps || 0, dps);
  e.burnTime = Math.max(e.burnTime || 0, seconds);
  e.burnTick = 0.2;
}

function removeProjectileAt(index) {
  const pr = projectiles[index];
  scene.remove(pr.mesh);
  disposeObject(pr.mesh);
  projectiles.splice(index, 1);
}

function clearEnemyProjectiles() {
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    if (projectiles[i].owner === 'enemy') removeProjectileAt(i);
  }
}

/**
 * 让敌方子弹立刻失效但不修改数组。
 * 用于 Boss 死亡 / 玩家阵亡时（可能正处在子弹遍历过程中，不能 splice）。
 */
function neutralizeEnemyProjectiles() {
  for (const pr of projectiles) {
    if (pr.owner === 'enemy') pr.life = 0;
  }
}

function damageEnemy(e, amount, source = '') {
  if (!e.alive) return;
  e.hp = Math.max(0, e.hp - amount);
  e.hitFlash = 1;
  if (!e.isBoss) e.bar.set(e.hp / e.maxHp);

  const color = source === '灼烧' ? '#ffb067' : source === '龙息弹' ? '#ffcf7a' : '#e8f7ff';
  spawnFloatText(
    `${amount}`,
    new THREE.Vector3(e.pos.x, e.isBoss ? 7.2 : 2.9, e.pos.z),
    color,
    source === '龙息弹',
  );

  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  e.aggro = false;
  state.kills += 1;

  e.bar.sprite.visible = false;
  scene.remove(e.group);

  const isBoss = e.isBoss;
  spawnRing(e.pos, isBoss ? 0xff7a2f : 0xff5c6c, isBoss ? 8 : 2.2, isBoss ? 0.9 : 0.45);
  spawnHitParticles(
    new THREE.Vector3(e.pos.x, isBoss ? 2.5 : 1.3, e.pos.z),
    isBoss ? 0xffb067 : 0xff6b7a,
    isBoss ? 26 : 8,
  );
  state.shake = Math.max(state.shake, isBoss ? 0.8 : 0.15);

  const beforeLevel = player.level;
  gainXp(e.xp);
  const leveled = player.level > beforeLevel;

  if (isBoss) {
    player.crystals += e.crystals;
    player.invuln = Math.max(player.invuln, 5);
    state.victoryTimer = 2.4;
    neutralizeEnemyProjectiles();
    if (boss === e) boss.active = false;
    showToast(
      leveled
        ? `击败 ${e.name}！回收矩阵核心，等级提升到 Lv.${player.level}`
        : `击败 ${e.name}！回收矩阵核心`,
      3200,
    );
  } else {
    spawnCrystalPickups(e.pos, e.crystals);
    if (e.elite) spawnBlueprintPickup(e.pos);
    showToast(
      `${e.name} 已击败，获得 ${e.xp} 经验`
        + (leveled ? ` · 等级提升到 Lv.${player.level}` : '')
        + (e.elite ? ' · 掉落外骨骼蓝图' : ''),
      1800,
    );
  }
}

function damagePlayer(amount, source) {
  const p = player;
  if (!p.alive || p.invuln > 0) return;
  p.hp = Math.max(0, p.hp - amount);
  p.hitFlash = 1;
  state.shake = Math.max(state.shake, 0.22);

  spawnFloatText(
    `-${amount}`,
    new THREE.Vector3(p.pos.x, 3.2, p.pos.z),
    '#ff6b7a',
  );

  if (p.hp <= 0) onPlayerDeath(source);
}

function gainXp(amount) {
  const p = player;
  p.xp += amount;
  let gained = 0;

  while (p.xp >= p.xpToNext() && gained < 50) {
    p.xp -= p.xpToNext();
    p.level += 1;
    gained += 1;
    p.recompute();
  }

  if (gained > 0) {
    spawnRing(p.pos, 0xffe066, 3.2, 0.8);
    spawnFloatText(
      `Lv.${p.level}`,
      new THREE.Vector3(p.pos.x, 3.6, p.pos.z),
      '#ffe066',
      true,
    );
    spawnHitParticles(new THREE.Vector3(p.pos.x, 1.5, p.pos.z), 0xffe066, 14);
    state.shake = Math.max(state.shake, 0.18);
  }

  if (gained >= 2) {
    showToast(`等级连升！现在是 Lv.${p.level}，生命上限 ${p.maxHp}，攻击 ${p.atk}`, 2400);
  }
  return gained;
}

// ============================================================
// 掉落物与补给箱
// ============================================================
function spawnCrystalPickups(pos, total) {
  const count = Math.max(1, Math.min(5, Math.round(total / 40)));
  const base = Math.floor(total / count);
  for (let i = 0; i < count; i += 1) {
    const value = i === count - 1 ? total - base * (count - 1) : base;
    const group = createPickupMesh(scene, 'crystal');
    const angle = Math.random() * Math.PI * 2;
    const r = 0.8 + Math.random() * 1.4;
    group.position.set(pos.x + Math.cos(angle) * r, 0, pos.z + Math.sin(angle) * r);
    pickups.push({ group, pos: group.position, type: 'crystal', value, age: 0, life: 60 });
  }
}

function spawnBlueprintPickup(pos) {
  const group = createPickupMesh(scene, 'blueprint');
  group.position.set(pos.x, 0, pos.z);
  pickups.push({ group, pos: group.position, type: 'blueprint', value: 1, age: 0, life: 60 });
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i -= 1) {
    const pk = pickups[i];
    pk.age += dt;
    pk.group.rotation.y += dt * 2.4;
    pk.group.position.y = 0.2 + Math.sin(pk.age * 3) * 0.1;

    if (player.alive) {
      const d = dist2D(pk.pos, player.pos);
      if (d < COMBAT.pickupMagnetRadius) {
        const speed = (d < 4 ? 14 : 9) * dt;
        pk.pos.x += ((player.pos.x - pk.pos.x) / Math.max(d, 0.01)) * speed;
        pk.pos.z += ((player.pos.z - pk.pos.z) / Math.max(d, 0.01)) * speed;
      }
      if (d < COMBAT.pickupCollectRadius) {
        collectPickup(pk);
        removePickupAt(i);
        continue;
      }
    }

    if (pk.age > pk.life) removePickupAt(i);
  }
}

function collectPickup(pk) {
  if (pk.type === 'crystal') {
    player.crystals += pk.value;
    spawnFloatText(
      `+${pk.value} 晶体`,
      new THREE.Vector3(pk.pos.x, 1.6, pk.pos.z),
      '#7fe9ff',
    );
  } else {
    player.blueprints += pk.value;
    showToast('获得外骨骼蓝图 ×1', 1300);
    spawnFloatText(
      '+1 蓝图',
      new THREE.Vector3(pk.pos.x, 1.8, pk.pos.z),
      '#ffe066',
      true,
    );
  }
}

function removePickupAt(index) {
  const pk = pickups[index];
  scene.remove(pk.group);
  disposeObject(pk.group);
  pickups.splice(index, 1);
}

function openCrate(crate) {
  if (crate.opened) return;
  world.setCrateOpen(crate, true);
  player.crystals += crate.crystals;
  player.blueprints += crate.blueprints;
  spawnRing(crate.pos, 0x7fe9ff, 3, 0.6);
  spawnHitParticles(new THREE.Vector3(crate.pos.x, 1.2, crate.pos.z), 0x7fe9ff, 12);
  spawnFloatText(
    `+${crate.crystals} 晶体 / +${crate.blueprints} 蓝图`,
    new THREE.Vector3(crate.pos.x, 2.8, crate.pos.z),
    '#7fe9ff',
    true,
  );
  showToast(`已开启 ${crate.name}：晶体 +${crate.crystals}，外骨骼蓝图 +${crate.blueprints}`, 1800);
}

// ============================================================
// 死亡、召回与结算
// ============================================================
function onPlayerDeath() {
  const p = player;
  if (!p.alive) return;
  p.alive = false;
  p.hp = 0;
  state.deaths += 1;

  spawnRing(p.pos, 0xff4d6d, 4, 0.8);
  spawnHitParticles(new THREE.Vector3(p.pos.x, 1.4, p.pos.z), 0xff6b7a, 18);
  state.shake = Math.max(state.shake, 0.5);
  neutralizeEnemyProjectiles();
  if (boss) boss.active = false;
  mouse.down = false;

  if (p.beacon > 0) {
    p.beacon -= 1;
    state.phase = 'dead';
    state.respawnTimer = 3.0;
    dom.death.classList.remove('hidden');
    dom.deathCount.textContent = '3.0';
  } else {
    showDefeat();
  }
}

function respawnPlayer() {
  const p = player;
  state.phase = 'playing';
  state.respawnTimer = 0;
  p.alive = true;
  p.hp = Math.round(p.maxHp * 0.5);
  p.invuln = COMBAT.playerRespawnInvuln;
  p.pos.set(0, 0, 3.6);
  p.group.position.y = 0;
  p.hitFlash = 0;
  p.dashTime = 0;
  p.dashCooldown = 0;
  p.fireCooldown = 0;
  p.ultimateCooldown = 0;
  dom.death.classList.add('hidden');

  clearEnemyProjectiles();
  for (const e of enemies) {
    if (!e.alive) continue;
    e.aggro = false;
    e.attackTimer = Math.max(e.attackTimer, 1.8);
    if (e.isBoss) e.active = false;
  }

  snapCamera();
  showToast('召回成功：已部署至矩阵基站，获得 3.5 秒无敌。', 2600);
}

function showVictory() {
  if (state.phase !== 'playing') return;
  state.phase = 'victory';
  keys.clear();
  mouse.down = false;
  dom.toast.classList.remove('show');
  dom.victoryStory.textContent = STORY.ending;
  dom.victoryStats.innerHTML = statsMarkup();
  dom.victory.classList.remove('hidden');
}

function showDefeat() {
  state.phase = 'defeat';
  keys.clear();
  mouse.down = false;
  dom.toast.classList.remove('show');
  dom.defeatStats.innerHTML = statsMarkup();
  dom.defeat.classList.remove('hidden');
}

function statsMarkup() {
  const total = Math.floor(state.time);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  const equipped = Object.values(player.equipment).filter(Boolean).length;
  const rows = [
    ['用时', `${mm}:${ss}`],
    ['等级', `Lv.${player.level}`],
    ['击败', `${state.kills}`],
    ['晶体', `${player.crystals}`],
    ['装备', `${equipped} / 3`],
    ['阵亡', `${state.deaths}`],
  ];
  return rows
    .map(([k, v]) => `<div class="stat-cell"><span>${k}</span><b>${v}</b></div>`)
    .join('');
}

function startGame() {
  clearDynamics();
  world.resetCrates();
  player.reset();
  spawnEnemies();

  state.phase = 'playing';
  state.time = 0;
  state.kills = 0;
  state.deaths = 0;
  state.shake = 0;
  state.shopOpen = false;
  state.mapOpen = false;
  state.paused = false;
  state.respawnTimer = 0;
  state.victoryTimer = 0;
  state.nearBase = false;

  keys.clear();
  mouse.down = false;
  mouse.ndc.set(0, 0.35);
  player.invuln = 1.2;

  dom.start.classList.add('hidden');
  dom.shop.classList.add('hidden');
  dom.mapOverlay.classList.add('hidden');
  dom.death.classList.add('hidden');
  dom.victory.classList.add('hidden');
  dom.defeat.classList.add('hidden');
  dom.hud.classList.remove('hidden');

  snapCamera();
  syncHud();
  showToast('任务开始：搜集晶体与蓝图，前往北侧 Boss 区。', 3000);
}

function spawnEnemies() {
  boss = null;
  for (const spawn of SPAWNS) {
    const enemy = createEnemy(scene, spawn);
    enemies.push(enemy);
    if (enemy.isBoss) boss = enemy;
  }
}

function clearDynamics() {
  for (const e of enemies) {
    scene.remove(e.group);
    disposeObject(e.group);
  }
  for (const pr of projectiles) {
    scene.remove(pr.mesh);
    disposeObject(pr.mesh);
  }
  for (const pk of pickups) {
    scene.remove(pk.group);
    disposeObject(pk.group);
  }
  for (const fx of effects) removeEffect(fx);

  enemies.length = 0;
  projectiles.length = 0;
  pickups.length = 0;
  effects.length = 0;
  boss = null;
  dom.floatLayer.innerHTML = '';
}

// ============================================================
// 特效
// ============================================================
function spawnRing(pos, color, radius, duration) {
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.12, pos.z);
  mesh.scale.setScalar(Math.max(0.2, radius * 0.2));
  scene.add(mesh);
  effects.push({
    type: 'ring',
    mesh,
    mat,
    t: 0,
    duration: Math.max(0.1, duration),
    start: Math.max(0.2, radius * 0.2),
    end: radius,
    opacity: 0.85,
  });
}

function spawnHitParticles(pos, color, count = 8) {
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07 + Math.random() * 0.06, 5, 4), mat);
    mesh.position.copy(pos);
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 4;
    scene.add(mesh);
    items.push({
      mesh,
      mat,
      vel: new THREE.Vector3(Math.cos(angle) * speed, 2 + Math.random() * 4, Math.sin(angle) * speed),
    });
  }
  effects.push({ type: 'particles', items, t: 0, duration: 0.5 });
}

function telegraphCircle(x, z, radius, duration, onComplete) {
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff3b4e, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.93, radius, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.14, z);
  scene.add(ring);

  const discMat = new THREE.MeshBasicMaterial({
    color: 0xff3b4e, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(x, 0.13, z);
  scene.add(disc);

  effects.push({ type: 'telegraph', ring, disc, mat: ringMat, discMat, t: 0, duration, onComplete });
}

function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i -= 1) {
    const fx = effects[i];
    fx.t += dt;

    if (fx.type === 'ring') {
      const p = clamp(fx.t / fx.duration, 0, 1);
      const ease = 1 - Math.pow(1 - p, 2);
      fx.mesh.scale.setScalar(fx.start + (fx.end - fx.start) * ease);
      fx.mat.opacity = fx.opacity * (1 - p);
      if (p >= 1) {
        removeEffect(fx);
        effects.splice(i, 1);
      }
    } else if (fx.type === 'telegraph') {
      const p = clamp(fx.t / fx.duration, 0, 1);
      fx.discMat.opacity = 0.12 + 0.22 * p;
      const pulse = 0.55 + 0.45 * Math.sin(fx.t * 26);
      fx.mat.opacity = 0.45 + 0.45 * pulse;
      if (p >= 1) {
        const cb = fx.onComplete;
        removeEffect(fx);
        effects.splice(i, 1);
        if (cb) cb();
      }
    } else if (fx.type === 'particles') {
      const p = clamp(fx.t / fx.duration, 0, 1);
      for (const it of fx.items) {
        it.vel.y -= 14 * dt;
        it.mesh.position.addScaledVector(it.vel, dt);
        it.mat.opacity = 1 - p;
        it.mesh.scale.setScalar(1 - p * 0.6);
      }
      if (p >= 1) {
        removeEffect(fx);
        effects.splice(i, 1);
      }
    }
  }
}

function removeEffect(fx) {
  if (fx.type === 'ring') {
    scene.remove(fx.mesh);
    disposeObject(fx.mesh);
  } else if (fx.type === 'telegraph') {
    scene.remove(fx.ring);
    scene.remove(fx.disc);
    disposeObject(fx.ring);
    disposeObject(fx.disc);
  } else if (fx.type === 'particles') {
    for (const it of fx.items) {
      scene.remove(it.mesh);
      disposeObject(it.mesh);
    }
  }
}

// ============================================================
// 相机、HUD 与地图
// ============================================================
function updateCamera(dt) {
  if (state.phase === 'menu') {
    const t = performance.now() / 1000;
    camera.position.set(Math.sin(t * 0.07) * 36, 40, 54 + Math.cos(t * 0.07) * 8);
    camera.lookAt(0, 2.2, -8);
    return;
  }

  const desired = tmpVec.copy(player.pos).add(CAM_OFFSET).clone();
  camera.position.lerp(desired, 1 - Math.exp(-dt * 5.5));

  camTarget.lerp(
    new THREE.Vector3().copy(player.pos).add(CAM_LOOK_OFFSET),
    1 - Math.exp(-dt * 7),
  );

  if (state.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * state.shake * 2.2;
    camera.position.y += (Math.random() - 0.5) * state.shake * 1.6;
    camera.position.z += (Math.random() - 0.5) * state.shake * 2.2;
  }
  camera.lookAt(camTarget);
}

function snapCamera() {
  camera.position.copy(player.pos).add(CAM_OFFSET);
  camTarget.copy(player.pos).add(CAM_LOOK_OFFSET);
  camera.lookAt(camTarget);
}

function syncHud() {
  const p = player;
  if (!p) return;

  dom.hpFill.style.width = `${clamp(p.hp / p.maxHp, 0, 1) * 100}%`;
  dom.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
  dom.xpFill.style.width = `${clamp(p.xp / p.xpToNext(), 0, 1) * 100}%`;
  dom.xpText.textContent = `${p.xp} / ${p.xpToNext()}`;
  dom.levelChip.textContent = `Lv.${p.level}`;
  dom.atkText.textContent = `攻击 ${p.atk}`;
  dom.defText.textContent = `防御 ${p.def}`;
  dom.spdText.textContent = `速度 ${p.speed.toFixed(1)}`;
  dom.crystalCount.textContent = `${p.crystals}`;
  dom.blueprintCount.textContent = `${p.blueprints}`;
  dom.beaconCount.textContent = `${p.beacon}`;

  dom.equipArm.classList.toggle('owned', p.equipment.arm);
  dom.equipChest.classList.toggle('owned', p.equipment.chest);
  dom.equipLeg.classList.toggle('owned', p.equipment.leg);

  dom.hudStats.classList.toggle('low-hp', p.hp / p.maxHp < 0.3);

  // 技能冷却
  dom.dashSkill.classList.toggle('ready', p.dashCooldown <= 0);
  dom.dashCd.textContent = p.dashCooldown > 0 ? `${p.dashCooldown.toFixed(1)}s` : '就绪';

  const allEquipped = p.equipment.arm && p.equipment.chest && p.equipment.leg;
  dom.ultSkill.classList.toggle('locked', !allEquipped);
  dom.ultSkill.classList.toggle('ready', allEquipped && p.ultimateCooldown <= 0);
  dom.ultCd.textContent = !allEquipped
    ? '未解锁'
    : p.ultimateCooldown > 0 ? `${p.ultimateCooldown.toFixed(1)}s` : '就绪';

  // Boss 血条
  const bossVisible = Boolean(boss && boss.alive && boss.active);
  dom.bossBar.classList.toggle('hidden', !bossVisible);
  if (bossVisible) {
    dom.bossFill.style.width = `${clamp(boss.hp / boss.maxHp, 0, 1) * 100}%`;
    dom.bossPhase.textContent = `阶段 ${boss.phase} / 3`;
    dom.bossBar.dataset.phase = `${boss.phase}`;
  }

  // 交互提示
  const showPrompt = state.phase === 'playing' && !state.paused && state.nearBase;
  dom.prompt.classList.toggle('hidden', !showPrompt);

  // 受伤红晕
  dom.hurt.style.opacity = `${(p.hitFlash * 0.55).toFixed(2)}`;

  // 死亡倒计时
  if (state.phase === 'dead') {
    dom.deathCount.textContent = Math.max(0, state.respawnTimer).toFixed(1);
  }

  // 准星显示状态
  document.body.classList.toggle('playing', state.phase === 'playing' && !state.paused);
}

function updateMapViews() {
  if (state.phase === 'menu') return;
  const data = { player, enemies, crates: world.crates };
  drawMap(dom.minimap, data, false);
  if (state.mapOpen) drawMap(dom.bigMap, data, true);
}

// ============================================================
// 交互与遮罩
// ============================================================
function openShop() {
  if (state.phase !== 'playing' || state.shopOpen || state.mapOpen) return;
  state.shopOpen = true;
  keys.clear();
  mouse.down = false;
  renderShop();
  dom.shop.classList.remove('hidden');
}

function closeShop() {
  state.shopOpen = false;
  keys.clear();
  dom.shop.classList.add('hidden');
}

function openMap() {
  if (state.phase !== 'playing' || state.shopOpen || state.mapOpen) return;
  state.mapOpen = true;
  keys.clear();
  mouse.down = false;
  dom.mapOverlay.classList.remove('hidden');
}

function closeMap() {
  state.mapOpen = false;
  dom.mapOverlay.classList.add('hidden');
}

function toggleMap() {
  if (state.mapOpen) closeMap();
  else openMap();
}

function handleInteractKey() {
  if (state.phase !== 'playing') return;
  if (state.shopOpen) {
    closeShop();
    return;
  }
  if (state.mapOpen) return;
  if (state.nearBase) openShop();
}

function renderShop() {
  dom.shopRes.innerHTML = `
    <span>纳米晶体 <b>${player.crystals}</b></span>
    <span>外骨骼蓝图 <b>${player.blueprints}</b></span>
    <span>召回信标 <b>${player.beacon}</b></span>
  `;

  dom.shopList.innerHTML = '';
  for (const [key, item] of Object.entries(EQUIPMENT)) {
    const owned = player.equipment[key];
    const canBuy = !owned && player.crystals >= item.cost && player.blueprints >= 1;

    const row = document.createElement('div');
    row.className = `shop-item${owned ? ' owned' : ''}`;
    row.innerHTML = `
      <div class="shop-icon icon-${key}"></div>
      <div class="shop-info">
        <div class="shop-name">${item.name}${owned ? ' <span class="shop-tag">已装备</span>' : ''}</div>
        <div class="shop-desc">${item.desc}</div>
      </div>
      <button class="btn buy" data-part="${key}" ${canBuy ? '' : 'disabled'}>
        ${owned ? '已拥有' : `${item.cost} 晶体 + 1 蓝图`}
      </button>
    `;
    dom.shopList.appendChild(row);
  }

  dom.shopList.querySelectorAll('button[data-part]').forEach((btn) => {
    btn.addEventListener('click', () => buyPart(btn.dataset.part));
  });

  dom.healBtn.disabled = player.hp >= player.maxHp || player.crystals < 60;
}

function buyPart(key) {
  const item = EQUIPMENT[key];
  if (!item || state.phase !== 'playing') return;
  if (player.equipment[key]) return;
  if (player.crystals < item.cost || player.blueprints < 1) return;

  player.crystals -= item.cost;
  player.blueprints -= 1;
  player.equipment[key] = true;
  player.recompute();
  player.setEquipmentVisuals();

  const all = player.equipment.arm && player.equipment.chest && player.equipment.leg;
  showToast(
    all
      ? `已装备 ${item.name}！三件集齐，按 Q 释放「龙息弹」。`
      : `已装备 ${item.name}：${item.stat}`,
    2600,
  );
  spawnRing(player.pos, item.color, 3.2, 0.8);
  spawnFloatText(
    item.name,
    new THREE.Vector3(player.pos.x, 3.6, player.pos.z),
    '#ffe066',
    true,
  );
  spawnHitParticles(new THREE.Vector3(player.pos.x, 1.6, player.pos.z), item.color, 14);

  renderShop();
  syncHud();
}

function healAtBase() {
  if (state.phase !== 'playing') return;
  if (player.crystals < 60 || player.hp >= player.maxHp) return;
  player.crystals -= 60;
  const before = player.hp;
  player.hp = Math.min(player.maxHp, player.hp + 40);
  const healed = Math.round(player.hp - before);
  showToast(`基质修复：生命 +${healed}`, 1200);
  spawnFloatText(
    `+${healed}`,
    new THREE.Vector3(player.pos.x, 3, player.pos.z),
    '#7dffb2',
  );
  renderShop();
  syncHud();
}

// ============================================================
// 浮动文字与提示
// ============================================================
function spawnFloatText(text, worldPos, color = '#e8f7ff', big = false) {
  const v = tmpVec.copy(worldPos).project(camera);
  if (v.z > 1 || v.z < -1) return;

  const el = document.createElement('div');
  el.className = `float-text${big ? ' big' : ''}`;
  el.textContent = text;
  el.style.color = color;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  dom.floatLayer.appendChild(el);
  setTimeout(() => el.remove(), 950);
}

function showToast(text, ms = 1800) {
  dom.toast.textContent = text;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), ms);
}

// ============================================================
// 输入
// ============================================================
function setupInput() {
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;

    // 开始界面可用回车/空格开始
    if (state.phase === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
      startGame();
      return;
    }

    keys.add(e.code);

    if (e.code === 'KeyE') handleInteractKey();
    else if (e.code === 'KeyM') toggleMap();
    else if (e.code === 'KeyQ') tryUltimate();
    else if (e.code === 'Space') tryDash();
    else if (e.code === 'Escape') {
      if (state.shopOpen) closeShop();
      else if (state.mapOpen) closeMap();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('mousemove', (e) => {
    mouse.ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    dom.crosshair.style.left = `${e.clientX}px`;
    dom.crosshair.style.top = `${e.clientY}px`;
  });

  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button === 0) mouse.down = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });
  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      keys.clear();
      mouse.down = false;
    }
  });
}

// ============================================================
// UI 事件绑定
// ============================================================
function setupUI() {
  dom.startBtn.addEventListener('click', startGame);
  dom.shopClose.addEventListener('click', closeShop);
  dom.mapClose.addEventListener('click', closeMap);
  dom.healBtn.addEventListener('click', healAtBase);
  document.querySelectorAll('.restart-btn').forEach((btn) => {
    btn.addEventListener('click', startGame);
  });

  dom.minimap.addEventListener('click', () => {
    if (state.phase === 'playing') openMap();
  });
}

// 只读调试入口：供自动化测试 / 答辩现场检查状态使用，不参与游戏逻辑
window.__MATRIX_HUNT__ = {
  get state() { return state; },
  get player() { return player; },
  get enemies() { return enemies; },
  get boss() { return boss; },
  get world() { return world; },
  get projectiles() { return projectiles; },
  get pickups() { return pickups; },
  // 自动化测试钩子：只能在控制台/测试脚本中调用
  debug: {
    damagePlayer: (n) => damagePlayer(n, '测试'),
    teleport: (x, z) => { player.pos.set(x, 0, z); },
    damageEnemy: (index, n) => {
      const e = enemies[index];
      if (e) damageEnemy(e, n, '测试');
    },
    addResources: (crystals, blueprints) => {
      player.crystals += crystals;
      player.blueprints += blueprints;
    },
  },
};
