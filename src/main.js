import * as THREE from 'three';
import {
  STORY, EQUIPMENT, SPAWNS, ARENA, COMBAT, ECONOMY, WEAPONS, WEAPON_DEFAULTS, MELEE,
  SPAWNER_RULES, KILL_FEEDBACK, EVALUATION, ENEMY_TYPES, ZONES,
} from './config.js';
import {
  clamp, dist2D, damageAfterDefense, resolveCircleCollisions, pointInColliders, disposeObject,
} from './helpers.js';
import { createWorld } from './world.js';
import {
  createPlayer, createEnemy, createProjectileMesh, createPickupMesh, createShatterPieces,
} from './entities.js';
import { drawMap } from './minimap.js';
import { SoundManager } from './audio.js';
import {
  loadMeta, saveMeta, clearMeta, isBetterGrade,
} from './meta.js';

// ============================================================
// DOM 引用
// ============================================================
const $ = (id) => document.getElementById(id);
// 低画质模式：?lowfx=1（用于自动化测试与低配设备；关闭阴影、抗锯齿、漂浮微粒）
const LOW_FX = new URLSearchParams(window.location.search).has('lowfx');
const audio = new SoundManager();

const dom = {
  canvasWrap: $('canvas-wrap'),
  start: $('start-screen'),
  startBtn: $('start-btn'),
  storyList: $('story-list'),
  bestGrade: $('best-grade'),
  bestTime: $('best-time'),
  nextSupply: $('next-supply'),
  clearMetaBtn: $('clear-meta-btn'),
  hud: $('hud'),
  hudStats: $('hud-stats'),
  statsToggleBtn: $('stats-toggle-btn'),
  hudStatsDetails: $('hud-stats-details'),
  levelChip: $('level-chip'),
  soundBtn: $('sound-btn'),
  hpFill: $('hp-fill'),
  hpText: $('hp-text'),
  xpFill: $('xp-fill'),
  xpText: $('xp-text'),
  atkText: $('atk-text'),
  defText: $('def-text'),
  spdText: $('spd-text'),
  crystalCount: $('crystal-count'),
  blueprintCount: $('blueprint-count'),
  weaponCoreCount: $('weapon-core-count'),
  beaconCount: $('beacon-count'),
  equipArm: $('equip-arm'),
  equipChest: $('equip-chest'),
  equipLeg: $('equip-leg'),
  minimapWrap: $('minimap-wrap'),
  minimapToggleBtn: $('minimap-toggle-btn'),
  minimap: $('minimap'),
  controlsHint: $('controls-hint'),
  controlsToggleBtn: $('controls-toggle-btn'),
  bossBar: $('boss-bar'),
  bossName: $('boss-name'),
  bossPhase: $('boss-phase'),
  bossFill: $('boss-fill'),
  bossShieldRow: $('boss-shield-row'),
  bossShieldFill: $('boss-shield-fill'),
  bossStatusBadge: $('boss-status-badge'),
  cameraModeLabel: $('camera-mode'),
  lockHint: $('lock-hint'),
  sniperScope: $('sniper-scope'),
  scopeChargeText: $('scope-charge-text'),
  weaponPrimary: $('weapon-primary'),
  weaponPrimaryName: $('weapon-primary-name'),
  weaponPrimaryAmmo: $('weapon-primary-ammo'),
  weaponSecondary: $('weapon-secondary'),
  weaponSecondaryName: $('weapon-secondary-name'),
  weaponSecondaryAmmo: $('weapon-secondary-ammo'),
  weaponMelee: $('weapon-melee'),
  weaponMeleeLabel: $('weapon-melee-label'),
  weaponStatus: $('weapon-status'),
  dashSkill: $('dash-skill'),
  dashCd: $('dash-cd'),
  ultSkill: $('ult-skill'),
  ultCd: $('ult-cd'),
  prompt: $('prompt'),
  shop: $('shop-screen'),
  shopClose: $('shop-close'),
  shopTabs: $('shop-tabs'),
  shopRes: $('shop-res'),
  shopList: $('shop-list'),
  healBtn: $('heal-btn'),
  shopHint: $('shop-hint'),
  mapOverlay: $('map-screen'),
  bigMap: $('big-map'),
  mapClose: $('map-close'),
  bountyList: $('bounty-list'),
  death: $('death-screen'),
  deathCount: $('death-count'),
  victory: $('victory-screen'),
  victoryStory: $('victory-story'),
  victoryRating: $('victory-rating'),
  victoryStats: $('victory-stats'),
  defeat: $('defeat-screen'),
  defeatRating: $('defeat-rating'),
  defeatStats: $('defeat-stats'),
  toast: $('toast'),
  hurt: $('hurt-vignette'),
  adsVignette: $('ads-vignette'),
  floatLayer: $('float-layer'),
  killPop: $('kill-pop'),
  crosshair: $('crosshair'),
  chRingFill: $('ch-ring-fill'),
  chHit: $('ch-hit'),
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
  cameraMode: 'shoulder', // 默认正后方 TPS；按 C 切换跟随俯视
  damageTaken: 0,
  combo: 0,
  comboTimer: 0,
  maxCombo: 0,
  bountyClaimed: new Set(),
  shopTab: 'gear',
  statsExpanded: false,
  minimapMinimized: false,
  controlsMinimized: true,
};

// 正后方第三人称 TPS 相机与分化开镜射击状态
const tps = {
  yaw: Math.PI,          // Math.PI 朝北（-Z），鼠标右移 yaw 减小转向东（+X）
  pitch: -0.06,          // 负值俯看、正值仰看
  ads: false,            // 右键按住开镜（仅步枪全息镜 / 磁轨高倍狙击镜支持）
  adsMode: null,         // 'holo' | 'scope' | null
  adsBlend: 0,
  pointerLocked: false,
  recoilPitch: 0,
  recoilSpread: 0,
  sensitivity: 0.0022,
  aimingEnemy: false,
  hitMarkerTimer: 0,
  hitMarkerKill: false,
  moveForward: 0,
  moveStrafe: 0,
  isMoving: false,
  moveSpeedRatio: 0,
};

const keys = new Set();
const mouse = { ndc: new THREE.Vector2(0, 0.35), down: false, rightDown: false };

const raycaster = new THREE.Raycaster();
const camRaycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();
const tmpVec = new THREE.Vector3();
const tmpVec2 = new THREE.Vector3();
const tmpVec3 = new THREE.Vector3();
const muzzlePos = new THREE.Vector3();
const yAxis = new THREE.Vector3(0, 1, 0);
const centerNdc = new THREE.Vector2(0, 0);

// 俯视跟随视角参数（按 C 切换）
const FOLLOW_CAMERA = {
  offset: new THREE.Vector3(0, 23, 24),
  look: new THREE.Vector3(0, 1.4, -6),
  fov: 50,
};
const camTarget = new THREE.Vector3();
const CH_RING_CIRCUMFERENCE = 150.8;

let toastTimer = 0;
let killPopTimer = 0;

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
  updateMetaDisplay();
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
  renderer.toneMappingExposure = 1.06;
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
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.12, 420);
  camera.position.set(0, 34, 58);

  // 明快白昼三点光照（投影仪高对比、阴影通透不死黑）
  const hemi = new THREE.HemisphereLight(0xd4f0ff, 0x8ea9bd, 1.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5e2, 2.75);
  sun.position.set(42, 68, 34);
  sun.castShadow = !LOW_FX;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.04;
  const sc = sun.shadow.camera;
  const shadowExtent = ARENA.halfSize + 10;
  sc.left = -shadowExtent;
  sc.right = shadowExtent;
  sc.top = shadowExtent;
  sc.bottom = -shadowExtent;
  sc.near = 1;
  sc.far = 250;
  sc.updateProjectionMatrix();
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x9bd4ff, 0.85);
  fill.position.set(-36, 30, -38);
  scene.add(fill);

  world = createWorld(scene, { lowFx: LOW_FX });
  player = createPlayer(scene);
  camTarget.copy(player.pos).add(new THREE.Vector3(0, 1.8, -10));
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
    world.update(dt, player.pos, state.cameraMode);
    updateEffects(dt);
  }

  if (state.phase === 'playing') {
    if (!state.paused) {
      state.time += dt;
      updateTpsRecoil(dt);
      updatePlayer(dt);
      updateEnemies(dt);
      resolveEntitySeparations();
      updateSpawners(dt);
      updateProjectiles(dt);
      updatePickups(dt);

      if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) state.combo = 0;
      }

      if (state.victoryTimer > 0) {
        state.victoryTimer -= dt;
        if (state.victoryTimer <= 0) showVictory();
      }
    }
  } else if (state.phase === 'dead') {
    state.respawnTimer -= dt;
    if (state.respawnTimer <= 0) respawnPlayer();
  }

  if (tps.hitMarkerTimer > 0) {
    tps.hitMarkerTimer = Math.max(0, tps.hitMarkerTimer - dt);
  }

  state.shake = Math.max(0, state.shake - dt * 2.5);
  updateCamera(dt);
  updateEnemyLabelScales();
  syncHud();
  updateMapViews();
}

// ============================================================
// TPS 后坐力与 3D 准星瞄准
// ============================================================
function updateTpsRecoil(dt) {
  tps.recoilPitch = Math.max(0, tps.recoilPitch - dt * (0.28 + tps.recoilPitch * 6.5));
  tps.recoilSpread = Math.max(0, tps.recoilSpread - dt * (26 + tps.recoilSpread * 5.2));
}

function getActiveAdsConfig() {
  if (!player || player.weapons.activeSlot === 'melee') return null;
  const id = getActiveGunId();
  const w = id ? WEAPONS[id] : null;
  return w?.ads || null;
}

function isAdsActive() {
  return state.phase === 'playing'
    && !state.paused
    && state.cameraMode === 'shoulder'
    && tps.ads
    && Boolean(getActiveAdsConfig())
    && player.alive
    && player.weapons.activeSlot !== 'melee'
    && player.reloadTimer <= 0;
}

/** 射线与敌人圆柱/包围球求交（极快，保证正后方 TPS 中心准星精准锁定目标） */
function raycastEnemies(ray) {
  let closestT = Infinity;
  let hitEnemy = null;

  for (const e of enemies) {
    if (!e.alive) continue;
    const h = e.height * (e.baseScale || 1);
    const r = Math.max(0.7, e.radius * 1.12);
    const centerY = h * 0.52;
    const cx = e.pos.x;
    const cz = e.pos.z;

    // 射线到垂直轴 (cx, y, cz) 的最近点投影
    const ox = ray.origin.x - cx;
    const oz = ray.origin.z - cz;
    const dx = ray.direction.x;
    const dz = ray.direction.z;
    const a = dx * dx + dz * dz;
    let t = 0;
    if (a > 1e-6) {
      t = -(ox * dx + oz * dz) / a;
    }
    if (t < 1.2 || t >= closestT) continue;

    const px = ox + dx * t;
    const pz = oz + dz * t;
    const d2 = px * px + pz * pz;
    if (d2 > r * r) continue;

    const hitY = ray.origin.y + ray.direction.y * t;
    if (hitY < -0.25 || hitY > h + 0.45) continue;

    // 略微前移到圆柱表面，让瞄准落点贴近敌人身体正面
    const surfaceT = Math.max(1.2, t - Math.sqrt(Math.max(0, r * r - d2)) * 0.45);
    if (surfaceT < closestT) {
      closestT = surfaceT;
      hitEnemy = e;
    }
  }

  if (!hitEnemy) return null;
  return {
    enemy: hitEnemy,
    distance: closestT,
    point: ray.origin.clone().addScaledVector(ray.direction, closestT),
  };
}

function updateAimPoint() {
  const p = player;
  tps.aimingEnemy = false;

  const useCenterAim = state.cameraMode === 'shoulder' || tps.pointerLocked;
  if (useCenterAim) {
    raycaster.setFromCamera(centerNdc, camera);
    const ray = raycaster.ray;

    // 最小有效落点距离：正后方 TPS 过滤身后，超广角下允许直接瞄准角色近身目标
    const minDist = state.cameraMode === 'shoulder'
      ? camera.position.distanceTo(tmpVec2.set(p.pos.x, 1.5, p.pos.z)) + 1.4
      : 2.0;
    let bestDist = 85;
    let bestPoint = ray.origin.clone().addScaledVector(ray.direction, bestDist);

    // 1. 检测敌人
    const enemyHit = raycastEnemies(ray);
    if (enemyHit && enemyHit.distance >= minDist * 0.65 && enemyHit.distance < bestDist) {
      bestDist = enemyHit.distance;
      bestPoint.copy(enemyHit.point);
      tps.aimingEnemy = true;
    }

    // 2. 检测场景实心掩体/墙体
    if (world.shootableObstacles && world.shootableObstacles.length > 0) {
      const obsHits = raycaster.intersectObjects(world.shootableObstacles, false);
      for (const h of obsHits) {
        if (h.distance < minDist * 0.7) continue;
        if (h.distance < bestDist) {
          bestDist = h.distance;
          bestPoint.copy(h.point);
          tps.aimingEnemy = false;
        }
        break;
      }
    }

    // 3. 检测地面 y = 0
    const groundHit = ray.intersectPlane(groundPlane, tmpVec3);
    if (groundHit) {
      const gd = camera.position.distanceTo(groundHit);
      if (gd >= minDist * 0.7 && gd < bestDist) {
        bestDist = gd;
        bestPoint.copy(groundHit);
        tps.aimingEnemy = false;
      }
    }

    aimPoint.copy(bestPoint);

    // 角色朝向：优先对准瞄准点水平方向，近距离时对齐镜头前向
    const adx = aimPoint.x - p.pos.x;
    const adz = aimPoint.z - p.pos.z;
    if (adx * adx + adz * adz > 2.25) {
      p.facing.set(adx, 0, adz).normalize();
    } else {
      p.facing.set(Math.sin(tps.yaw), 0, Math.cos(tps.yaw)).normalize();
    }
    p.group.rotation.y = Math.atan2(p.facing.x, p.facing.z);
    return;
  }

  // 未锁鼠时的自由鼠标地面瞄准
  raycaster.setFromCamera(mouse.ndc, camera);
  const hit = raycaster.ray.intersectPlane(groundPlane, aimPoint);
  if (!hit) aimPoint.copy(p.pos).addScaledVector(p.facing, 10);
  const adx = aimPoint.x - p.pos.x;
  const adz = aimPoint.z - p.pos.z;
  if (adx * adx + adz * adz > 0.25) {
    p.facing.set(adx, 0, adz).normalize();
  }
  p.group.rotation.y = Math.atan2(p.facing.x, p.facing.z);

  // 未锁鼠模式下悬停敌人也高亮准星
  for (const e of enemies) {
    if (!e.alive) continue;
    if (dist2D(aimPoint, e.pos) <= e.radius + 1.1) {
      tps.aimingEnemy = true;
      break;
    }
  }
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
  p.punchCooldown = Math.max(0, p.punchCooldown - dt);
  p.punchTimer = Math.max(0, p.punchTimer - dt);
  if (p.punchTimer <= 0) p.punchCombo = 0;
  p.hitFlash = Math.max(0, p.hitFlash - dt * 2.2);
  if (!p.alive) return;

  updateAimPoint();

  const mv = getMoveDir();
  const adsNow = isAdsActive();
  const speedScale = adsNow ? 0.72 : 1.0;

  if (p.dashTime > 0) {
    p.dashTime -= dt;
    // 分步解算高速冲刺，防止帧间隔偏大时穿进障碍或立柱
    const dashSubSteps = 3;
    const stepX = (p.dashDir.x * p.dashSpeed * dt) / dashSubSteps;
    const stepZ = (p.dashDir.z * p.dashSpeed * dt) / dashSubSteps;
    for (let s = 0; s < dashSubSteps; s += 1) {
      p.pos.x += stepX;
      p.pos.z += stepZ;
      resolveCircleCollisions(p.pos, COMBAT.playerRadius, world.colliders, ARENA.bounds);
    }
    if (p.dashTime <= 0) p.dashTime = 0;

    p.trailTimer -= dt;
    if (p.trailTimer <= 0) {
      p.trailTimer = 0.045;
      spawnRing(p.pos, p.equipment.leg ? 0x4dffaa : 0x38d0ff, 1.5, 0.24);
    }
  } else if (mv.moving) {
    p.pos.x += mv.x * p.speed * speedScale * dt;
    p.pos.z += mv.z * p.speed * speedScale * dt;
    resolveCircleCollisions(p.pos, COMBAT.playerRadius, world.colliders, ARENA.bounds);
  }
  p.pos.y = 0;

  // 计算角色本地前向/侧向移动分量，驱动关节步态动画
  tps.isMoving = mv.moving || p.dashTime > 0;
  if (mv.moving) {
    const fx = p.facing.x;
    const fz = p.facing.z;
    const rx = -fz;
    const rz = fx;
    tps.moveForward = mv.x * fx + mv.z * fz;
    tps.moveStrafe = mv.x * rx + mv.z * rz;
    tps.moveSpeedRatio = (p.speed * speedScale) / PLAYER_BASE_SPEED;
  } else {
    tps.moveForward = 0;
    tps.moveStrafe = 0;
    tps.moveSpeedRatio = 0;
  }

  // 当前武器逻辑（射击、蓄力、换弹、拳击）
  updateWeapons(dt);

  // 驱动玩家 Low-Poly 关节动画
  const activeGunId = getActiveGunId();
  const reloadDuration = p.reloadWeapon ? weaponReloadTime(p.reloadWeapon) : 1;
  const reloadProgress = p.reloadTimer > 0 ? clamp(1 - p.reloadTimer / reloadDuration, 0, 1) : 0;
  const chargeMax = activeGunId && WEAPONS[activeGunId]?.chargeTime ? WEAPONS[activeGunId].chargeTime : 1;
  const chargeRatio = p.charging ? clamp(p.chargeTime / chargeMax, 0, 1) : 0;
  const aimPitch = state.cameraMode === 'shoulder'
    ? clamp(tps.pitch + tps.recoilPitch * 0.6, -0.45, 0.45)
    : 0;

  p.animate(dt, {
    moving: tps.isMoving,
    moveSpeedRatio: p.dashTime > 0 ? 1.8 : tps.moveSpeedRatio,
    moveForward: tps.moveForward,
    moveStrafe: tps.moveStrafe,
    aimPitch,
    aiming: adsNow,
    dashing: p.dashTime > 0,
    reloading: p.reloadTimer > 0,
    reloadProgress,
    charging: p.charging,
    chargeRatio,
    melee: p.weapons.activeSlot === 'melee',
    hitFlash: p.hitFlash,
    time: state.time,
  });

  // 蓝图箱：靠近自动开启
  for (const crate of world.crates) {
    if (crate.opened) continue;
    if (dist2D(p.pos, crate.pos) < COMBAT.crateOpenRadius) openCrate(crate);
  }

  state.nearBase = dist2D(p.pos, world.basePosition) < COMBAT.baseInteractRadius;
}

const PLAYER_BASE_SPEED = 6.2;

function getMoveDir() {
  let forwardInput = 0;
  let rightInput = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) forwardInput += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) forwardInput -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rightInput += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rightInput -= 1;

  if (forwardInput === 0 && rightInput === 0) {
    return { x: 0, z: 0, moving: false };
  }

  // 双视角统一相对当前镜头水平朝向（tps.yaw）移动，切换视角方向 100% 一致
  const fx = Math.sin(tps.yaw);
  const fz = Math.cos(tps.yaw);
  const rx = -fz;
  const rz = fx;
  let x = fx * forwardInput + rx * rightInput;
  let z = fz * forwardInput + rz * rightInput;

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
  audio.play('dash');
}

// ============================================================
// 武器系统
// ============================================================
function getActiveGunId() {
  const slot = player.weapons.activeSlot;
  if (slot === 'primary') return player.weapons.primary;
  if (slot === 'secondary') return player.weapons.secondary;
  return null;
}

function weaponLevel(weaponId) {
  return player.weapons.levels[weaponId] || 1;
}

function weaponReloadTime(weaponId) {
  const w = WEAPONS[weaponId];
  const lvl = weaponLevel(weaponId);
  return Math.max(0.35, w.reloadTime * (1 - ECONOMY.weaponReloadPerLevel * (lvl - 1)));
}

function weaponDamage(weaponId, chargeRatio = 1, adsActive = false) {
  const w = WEAPONS[weaponId];
  const lvl = weaponLevel(weaponId);
  const levelMult = 1 + ECONOMY.weaponDamagePerLevel * (lvl - 1);
  const chargeMult = w.fireMode === 'charge' ? 0.6 + 0.4 * chargeRatio : 1;
  const adsMult = adsActive && w.ads?.damageMult ? w.ads.damageMult : 1;
  return player.atk * w.damage * levelMult * chargeMult * adsMult;
}

function cancelCharge() {
  player.charging = false;
  player.chargeTime = 0;
}

function cancelReload() {
  player.reloadTimer = 0;
  player.reloadWeapon = null;
}

function startReload() {
  if (state.phase !== 'playing' || state.paused) return;
  const p = player;
  const id = getActiveGunId();
  if (!id) return;
  if (p.reloadTimer > 0) return;
  if ((p.weapons.ammo[id] ?? 0) >= WEAPON_DEFAULTS.magSize) return;
  cancelCharge();
  p.reloadWeapon = id;
  p.reloadTimer = weaponReloadTime(id);
  p.fireCooldown = Math.max(p.fireCooldown, 0.12);
  audio.play('reload_start');
}

function switchWeaponSlot(slot) {
  if (state.phase !== 'playing' || state.paused) return;
  const p = player;
  if (!['primary', 'secondary', 'melee'].includes(slot)) return;
  if (p.weapons.activeSlot === slot) return;
  if (slot !== 'melee') p.weapons.lastGunSlot = slot;
  p.weapons.activeSlot = slot;
  cancelCharge();
  cancelReload();
  const nextAds = getActiveAdsConfig();
  if (!nextAds) {
    if (tps.ads) audio.play(tps.adsMode === 'scope' ? 'scope_out' : 'ads_out');
    tps.ads = false;
  } else if (tps.ads) {
    tps.adsMode = nextAds.mode;
  }
  p.fireCooldown = Math.max(p.fireCooldown, 0.12);
  p.setWeaponVisual();
  audio.play('weapon_switch');
}

function toggleMelee() {
  if (state.phase !== 'playing' || state.paused) return;
  const p = player;
  if (p.weapons.activeSlot === 'melee') {
    switchWeaponSlot(p.weapons.lastGunSlot || 'primary');
  } else {
    p.weapons.lastGunSlot = p.weapons.activeSlot;
    switchWeaponSlot('melee');
  }
}

function equipWeapon(id) {
  const w = WEAPONS[id];
  if (!w || !player.weapons.owned[id]) return;
  const p = player;
  const slot = w.slot;
  if (p.weapons[slot] === id) return;
  p.weapons[slot] = id;
  if (p.weapons.activeSlot === slot) {
    cancelCharge();
    cancelReload();
    if (!getActiveAdsConfig()) {
      tps.ads = false;
    }
    p.fireCooldown = Math.max(p.fireCooldown, 0.15);
  }
  p.setWeaponVisual();
  audio.play('weapon_switch');
  showToast(`${w.name} 已装备到${slot === 'primary' ? '主武器' : '副武器'}栏位`, 1400);
}

function unlockWeapon(id) {
  const w = WEAPONS[id];
  if (!w || player.weapons.owned[id]) return;
  if (player.crystals < ECONOMY.weaponUnlockCost || player.weaponCores < 1) return;
  player.crystals -= ECONOMY.weaponUnlockCost;
  player.weaponCores -= 1;
  player.weapons.owned[id] = true;
  player.weapons.ammo[id] = WEAPON_DEFAULTS.magSize;
  equipWeapon(id);
  audio.play('shop_buy');
  showToast(`已解锁 ${w.name}`, 1600);
  renderShop();
  syncHud();
}

function upgradeWeapon(id) {
  const w = WEAPONS[id];
  if (!w || !player.weapons.owned[id]) return;
  const lvl = weaponLevel(id);
  if (lvl >= ECONOMY.weaponMaxLevel) return;
  const cost = ECONOMY.weaponUpgradeCosts[lvl] || 0;
  if (player.crystals < cost) return;
  player.crystals -= cost;
  player.weapons.levels[id] = lvl + 1;
  audio.play('shop_upgrade');
  showToast(`${w.name} 升级到 Lv.${lvl + 1}`, 1600);
  renderShop();
  syncHud();
}

function weaponAction(action, id) {
  if (state.phase !== 'playing') return;
  if (action === 'unlock') {
    if (!player.weapons.owned[id]) unlockWeapon(id);
  } else if (action === 'equip') {
    equipWeapon(id);
    renderShop();
    syncHud();
  } else if (action === 'upgrade') {
    upgradeWeapon(id);
  }
}

function tryFireGun(weaponId, chargeRatio = 1) {
  if (state.phase !== 'playing' || state.paused) return false;
  const p = player;
  const w = WEAPONS[weaponId];
  if (!w || p.fireCooldown > 0 || p.reloadTimer > 0) return false;
  const ammo = p.weapons.ammo[weaponId] ?? 0;
  if (ammo <= 0) {
    audio.play('empty');
    startReload();
    return false;
  }

  const adsNow = isAdsActive();
  const adsCfg = adsNow ? w.ads : null;
  const atkValue = weaponDamage(weaponId, chargeRatio, adsNow);
  const pellets = w.pellets || 1;
  const spread = w.spread || 0;

  // 精确从当前武器枪口发射
  p.getMuzzleWorldPos(muzzlePos);
  let baseDir;
  if (state.cameraMode === 'shoulder' || tps.pointerLocked) {
    baseDir = aimPoint.clone().sub(muzzlePos);
    if (baseDir.lengthSq() < 0.01) baseDir.copy(p.facing).setY(0);
    baseDir.normalize();
  } else {
    muzzlePos.set(p.pos.x + p.facing.x * 1.1, 1.45, p.pos.z + p.facing.z * 1.1);
    baseDir = p.facing.clone().setY(0).normalize();
  }

  for (let i = 0; i < pellets; i += 1) {
    const dir = baseDir.clone();
    if (pellets > 1) {
      const yawSpread = (i - (pellets - 1) / 2) * spread * (adsNow ? 0.72 : 1.0);
      dir.applyAxisAngle(yAxis, yawSpread);
      if (state.cameraMode === 'shoulder') {
        dir.y += (Math.random() - 0.5) * 0.045;
      }
      dir.normalize();
    } else if (state.cameraMode === 'shoulder' && weaponId === 'pulse') {
      // 腰射极轻微自然散布，全息开镜绝对零散布
      const spreadMult = adsCfg && typeof adsCfg.spreadMult === 'number' ? adsCfg.spreadMult : 1;
      if (spreadMult > 0) {
        dir.applyAxisAngle(yAxis, (Math.random() - 0.5) * 0.018 * spreadMult);
        dir.y += (Math.random() - 0.5) * 0.012 * spreadMult;
        dir.normalize();
      }
    }

    const mesh = createProjectileMesh(
      scene,
      w.color,
      w.radius + (w.fireMode === 'charge' ? chargeRatio * 0.14 : 0),
      false,
      weaponId,
    );
    mesh.position.copy(muzzlePos);
    const vel = dir.clone().multiplyScalar(w.speed);
    mesh.lookAt(tmpVec2.copy(muzzlePos).add(vel));

    projectiles.push({
      mesh,
      owner: 'player',
      atk: atkValue,
      radius: w.radius,
      vel,
      life: w.life,
      ultimate: false,
      knockback: w.knockback || 0,
      exploded: false,
      pierceLeft: w.pierce || 0,
      hitSet: new Set(),
      homing: w.homing || 0,
      speed: w.speed,
      slow: w.slow || 0,
      slowDuration: w.slowDuration || 0,
      shieldMult: w.shieldMult || 1,
      weaponId,
    });
  }

  p.weapons.ammo[weaponId] = ammo - 1;
  const fireRateMult = adsCfg?.fireRateMult || 1;
  p.fireCooldown = w.cooldown / fireRateMult;

  // 角色枪械后坐力动画 + TPS 镜头后坐力 + 准星扩散 + 武器专属枪口特效
  const recoilMult = adsCfg?.recoilMult ?? (adsNow ? 0.65 : 1.0);
  if (weaponId === 'rail') {
    p.triggerRecoil(1.45);
    tps.recoilPitch = Math.min(0.14, tps.recoilPitch + (0.042 + chargeRatio * 0.032) * recoilMult);
    tps.recoilSpread = Math.min(20, tps.recoilSpread + 13 * recoilMult);
    spawnRing(p.pos, w.color, 2.3, 0.25);
    const beamEnd = muzzlePos.clone().addScaledVector(baseDir, 44);
    spawnBeam(muzzlePos, beamEnd, w.color, 0.11 + chargeRatio * 0.1, 0.26);
    state.shake = Math.max(state.shake, 0.2);
  } else if (weaponId === 'shotgun') {
    p.triggerRecoil(1.3);
    tps.recoilPitch = Math.min(0.13, tps.recoilPitch + 0.045 * recoilMult);
    tps.recoilSpread = Math.min(22, tps.recoilSpread + 15 * recoilMult);
    spawnHitParticles(muzzlePos, 0xffc67a, 6);
    state.shake = Math.max(state.shake, 0.11);
  } else {
    p.triggerRecoil(weaponId === 'pulse' ? 0.72 : 0.62);
    tps.recoilPitch = Math.min(0.08, tps.recoilPitch + 0.011 * recoilMult);
    tps.recoilSpread = Math.min(18, tps.recoilSpread + 4.4 * recoilMult);
    state.shake = Math.max(state.shake, 0.025);
  }

  audio.play(w.sfx);
  if (p.weapons.ammo[weaponId] <= 0) startReload();
  return true;
}

function updateWeapons(dt) {
  const p = player;
  if (p.reloadTimer > 0) {
    p.reloadTimer -= dt;
    if (p.reloadTimer <= 0) {
      const id = p.reloadWeapon;
      p.reloadTimer = 0;
      p.reloadWeapon = null;
      if (id) {
        p.weapons.ammo[id] = WEAPON_DEFAULTS.magSize;
        audio.play('reload_done');
      }
    }
  }

  const slot = p.weapons.activeSlot;
  if (slot === 'melee') {
    cancelCharge();
    if (mouse.down) tryPunch();
    return;
  }

  const id = getActiveGunId();
  const w = WEAPONS[id];
  if (!w) return;

  if (p.reloadTimer > 0) {
    cancelCharge();
    return;
  }

  if (w.fireMode === 'charge') {
    if (mouse.down) {
      if ((p.weapons.ammo[id] ?? 0) <= 0) {
        startReload();
        return;
      }
      const chargeSpeedMult = isAdsActive() && w.ads?.chargeSpeedMult ? w.ads.chargeSpeedMult : 1;
      p.charging = true;
      p.chargeTime = Math.min(w.chargeTime, p.chargeTime + dt * chargeSpeedMult);
    } else if (p.charging) {
      const ratio = clamp(p.chargeTime / w.chargeTime, 0, 1);
      p.charging = false;
      p.chargeTime = 0;
      tryFireGun(id, ratio);
    }
  } else {
    p.charging = false;
    p.chargeTime = 0;
    if (mouse.down) {
      if (p.fireCooldown <= 0) tryFireGun(id);
    }
  }
}

function tryPunch() {
  const p = player;
  if (p.punchCooldown > 0) return;
  const baseDir = p.facing.clone().setY(0).normalize();
  if (p.punchTimer <= 0) p.punchCombo = 0;
  const index = Math.min(p.punchCombo, MELEE.combos.length - 1);
  const combo = MELEE.combos[index];
  p.punchCombo = (index + 1) % MELEE.combos.length;
  p.punchCooldown = MELEE.cooldown;
  p.punchTimer = MELEE.resetTime;
  p.triggerPunch(index);

  const atk = p.atk * combo.mult * (p.equipment.arm ? MELEE.armBonus : 1);
  const range = MELEE.range + (p.equipment.arm ? 0.2 : 0);
  let hitAny = false;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.pos.x - p.pos.x;
    const dz = e.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    if (d > range + e.radius) continue;
    const dot = (dx * baseDir.x + dz * baseDir.z) / d;
    if (dot < MELEE.arcDot) continue;
    damageEnemy(e, damageAfterDefense(atk, e.def), '拳击', MELEE.shieldMult || 2.0);
    if (e.alive && !e.isBoss) {
      e.pos.x += (dx / d) * combo.knockback;
      e.pos.z += (dz / d) * combo.knockback;
      resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
    }
    spawnHitParticles(new THREE.Vector3(e.pos.x, 1.4, e.pos.z), 0xffd08a, 7);
    hitAny = true;
  }
  spawnRing(
    { x: p.pos.x + baseDir.x * 1.3, z: p.pos.z + baseDir.z * 1.3 },
    0xffc46b,
    1.7,
    0.22,
  );
  if (hitAny) {
    audio.play('punch_hit');
    state.shake = Math.max(state.shake, 0.18);
  } else {
    audio.play('punch_swing');
  }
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
  const startPos = new THREE.Vector3(p.pos.x + p.facing.x * 1.1, 1.85, p.pos.z + p.facing.z * 1.1);
  let dir;
  if (state.cameraMode === 'shoulder' || tps.pointerLocked) {
    dir = aimPoint.clone().sub(startPos);
    if (dir.lengthSq() < 0.01) dir.copy(p.facing).setY(0);
    dir.normalize();
  } else {
    dir = p.facing.clone().setY(0).normalize();
  }

  const mesh = createProjectileMesh(scene, 0xff7a2f, 0.62, true);
  mesh.position.copy(startPos);
  const vel = dir.multiplyScalar(28);
  mesh.lookAt(tmpVec2.copy(startPos).add(vel));

  projectiles.push({
    mesh,
    owner: 'player',
    atk: p.atk * COMBAT.ultimateAtkMultiplier,
    radius: 0.7,
    vel,
    life: 1.4,
    ultimate: true,
    knockback: 0,
    exploded: false,
  });
  spawnRing(p.pos, 0xffa63d, 2.4, 0.35);
  state.shake = Math.max(state.shake, 0.22);
  audio.play('ult');
  showToast('龙息弹！', 700);
}

// ============================================================
// 敌人 AI 与关节动画
// ============================================================
function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;

    if (e.slowTime > 0) e.slowTime = Math.max(0, e.slowTime - dt);
    const slow = e.slowTime > 0 ? (e.slowFactor || 1) : 1;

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

    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    e.group.scale.setScalar(e.baseScale * (1 + e.hitFlash * 0.06));

    const prevX = e.pos.x;
    const prevZ = e.pos.z;
    const dx = player.pos.x - e.pos.x;
    const dz = player.pos.z - e.pos.z;
    const d = Math.max(0.001, Math.hypot(dx, dz));

    if (e.isBoss) {
      updateBoss(e, dt, d, dx, dz, slow);
    } else if (!e.aggro) {
      if (player.alive && d < e.aggroRange) e.aggro = true;
    } else if (player.alive) {
      if (d > 76) {
        e.aggro = false;
      } else {
        e.attackTimer -= dt;
        e.group.rotation.y = Math.atan2(dx, dz);
        const ux = dx / d;
        const uz = dz / d;

        if (e.ranged) {
          if (e.burst) e.burstTimer -= dt;
          const sp = e.speed * slow;
          if (d > e.preferredRange + 2) moveEnemyDir(e, ux, uz, sp * dt);
          else if (d < e.preferredRange - 2) moveEnemyDir(e, -ux, -uz, sp * dt);
          else moveEnemyDir(e, -uz * e.strafeDir, ux * e.strafeDir, sp * 0.55 * dt);

          if (e.burst && e.burstTimer <= 0 && d < e.attackRange) {
            e.burstTimer = e.burstCooldown;
            e.attackTimer = Math.max(e.attackTimer, 0.65);
            e.triggerAttackAnim();
            fireEnemySpread(e, e.burstCount, e.burstSpread);
          } else if (e.attackTimer <= 0 && d < e.attackRange) {
            e.attackTimer = e.attackCooldown;
            e.triggerAttackAnim();
            spawnEnemyProjectileDir(e, ux, uz, 0.9);
          }
        } else {
          let sp = e.speed * slow;
          if (e.enrage && !e.enraged && e.hp <= e.maxHp * e.enrageThreshold) {
            e.enraged = true;
            spawnRing(e.pos, 0xff6b4a, 2.2, 0.4);
          }
          if (e.enraged) sp *= e.enrageSpeed;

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

          if (e.leaper) {
            e.leapTimer -= dt;
            if (e.leaping) {
              e.leapTime -= dt;
              if (e.leapTime <= 0) e.leaping = false;
              sp *= e.leapMultiplier;
            } else if (e.leapTimer <= 0 && d > 3.5 && d < 12) {
              e.leaping = true;
              e.leapTime = e.leapDuration;
              e.leapTimer = e.leapCooldown;
            }
          }

          if (d > e.attackRange * 0.85) moveEnemyDir(e, ux, uz, sp * dt);
          if (d <= e.attackRange && e.attackTimer <= 0) {
            e.attackTimer = e.attackCooldown * (e.enraged ? e.enrageCooldown : 1);
            e.triggerAttackAnim();
            const dmg = damageAfterDefense(e.atk, player.def);
            damagePlayer(dmg, e.name);
            spawnRing(player.pos, 0xff5c6c, 1.8, 0.28);
            spawnHitParticles(new THREE.Vector3(player.pos.x, 1.6, player.pos.z), 0xff6b7a, 5);
            state.shake = Math.max(state.shake, 0.18);
          }
        }
      }
    }

    // 驱动敌人 Low-Poly 关节动画
    const moved = Math.hypot(e.pos.x - prevX, e.pos.z - prevZ);
    const speedRatio = clamp((moved / Math.max(0.001, dt)) / Math.max(1, e.speed), 0, 2.2);
    e.animate(dt, {
      moving: moved > 0.002,
      speedRatio,
      leaping: Boolean(e.leaping),
      dashing: Boolean(e.dashing),
      enraged: Boolean(e.enraged),
      slowed: e.slowTime > 0,
      burning: e.burnTime > 0,
      phase: e.phase || 1,
      hitFlash: e.hitFlash,
      time: state.time,
      shieldFrac: e.isBoss && e.maxShield > 0 ? clamp(e.shield / e.maxShield, 0, 1) : 0,
      stunned: Boolean(e.isBoss && e.stunTimer > 0),
      charging: Boolean(e.isBoss && e.action === 'charging'),
      lasering: Boolean(e.isBoss && e.action === 'lasering'),
    });
  }
}

function moveEnemyDir(e, dx, dz, distance) {
  e.pos.x += dx * distance;
  e.pos.z += dz * distance;
  resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
  e.pos.y = 0;
}

/**
 * 实体间防穿模刚体分离（敌人之间、玩家与敌人之间），
 * 解决近战怪堆叠成一团以及贴身钻进玩家/Boss 身体内部的问题。
 */
function resolveEntitySeparations() {
  const aliveEnemies = enemies.filter((e) => e.alive);
  const n = aliveEnemies.length;

  // 1. 敌人之间分离（2 轮迭代）
  for (let iter = 0; iter < 2; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = aliveEnemies[i];
      for (let j = i + 1; j < n; j += 1) {
        const b = aliveEnemies[j];
        const minDist = a.radius + b.radius;
        let dx = b.pos.x - a.pos.x;
        let dz = b.pos.z - a.pos.z;
        let d2 = dx * dx + dz * dz;
        if (d2 >= minDist * minDist) continue;

        let d = Math.sqrt(d2);
        if (d < 1e-4) {
          dx = 1;
          dz = 0;
          d = 1;
        }
        const overlap = minDist - d;
        const invMa = a.isBoss ? 0.02 : a.elite ? 0.45 : 1.0;
        const invMb = b.isBoss ? 0.02 : b.elite ? 0.45 : 1.0;
        const invSum = invMa + invMb;
        const nx = dx / d;
        const nz = dz / d;

        a.pos.x -= nx * overlap * (invMa / invSum);
        a.pos.z -= nz * overlap * (invMa / invSum);
        b.pos.x += nx * overlap * (invMb / invSum);
        b.pos.z += nz * overlap * (invMb / invSum);

        resolveCircleCollisions(a.pos, a.radius, world.colliders, world.bounds);
        resolveCircleCollisions(b.pos, b.radius, world.colliders, world.bounds);
        if (a.isBoss) {
          a.pos.x = clamp(a.pos.x, world.bossArena.minX, world.bossArena.maxX);
          a.pos.z = clamp(a.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
        }
        if (b.isBoss) {
          b.pos.x = clamp(b.pos.x, world.bossArena.minX, world.bossArena.maxX);
          b.pos.z = clamp(b.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
        }
      }
    }
  }

  // 2. 玩家与敌人分离（避免近战贴脸或 Boss 贴身穿模）
  if (!player.alive) return;
  for (let i = 0; i < n; i += 1) {
    const e = aliveEnemies[i];
    const slip = player.dashTime > 0 && !e.isBoss ? 0.65 : 1.0;
    const minDist = (COMBAT.playerRadius + e.radius) * slip;
    let dx = player.pos.x - e.pos.x;
    let dz = player.pos.z - e.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minDist * minDist) continue;

    let d = Math.sqrt(d2);
    if (d < 1e-4) {
      dx = 0;
      dz = 1;
      d = 1;
    }
    const overlap = minDist - d;
    const nx = dx / d;
    const nz = dz / d;
    const playerShare = e.isBoss ? 0.92 : e.elite ? 0.62 : 0.45;
    const enemyShare = 1 - playerShare;

    player.pos.x += nx * overlap * playerShare;
    player.pos.z += nz * overlap * playerShare;
    e.pos.x -= nx * overlap * enemyShare;
    e.pos.z -= nz * overlap * enemyShare;

    resolveCircleCollisions(player.pos, COMBAT.playerRadius, world.colliders, ARENA.bounds);
    resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
    if (e.isBoss) {
      e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
      e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
    }
  }
}

function initBossRuntime(e) {
  e.shield = 0;
  e.maxShield = 0;
  e.shieldCooldown = 14;
  e.phaseInvuln = 0;
  e.stunTimer = 0;
  e.action = 'idle'; // idle | charge_windup | charging | laser_windup | lasering
  e.actionTimer = 0;
  e.chargeDir = new THREE.Vector3(0, 0, 1);
  e.chargeHitPlayer = false;
  e.chargeTrailTimer = 0;
  e.chargeCooldown = 6.5;
  e.barrageCooldown = 8.0;
  e.laserCooldown = 10.5;
  e.doubleWaveTimer = 0;
  e.doubleWaveCount = 0;
  e.doubleWaveSpread = 0;
  e.spiralAngle = 0;
  e.laserAngle = 0;
  e.laserDirSign = 1;
  e.laserTick = 0;
  e.strafeSign = 1;
  e.strafeFlipTimer = 2.2;
  e.telegraphStrip = null;
  e.laserMesh = null;
  e.laserCoreMesh = null;
}

function clearBossVisuals(e) {
  if (!e) return;
  for (const key of ['telegraphStrip', 'laserMesh', 'laserCoreMesh']) {
    if (e[key]) {
      scene.remove(e[key]);
      disposeObject(e[key]);
      e[key] = null;
    }
  }
}

function updateBossChargeStrip(e) {
  const len = 18;
  const width = 3.6;
  if (!e.telegraphStrip) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff3b52,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    e.telegraphStrip = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, len), mat);
    scene.add(e.telegraphStrip);
  }
  e.telegraphStrip.position.set(
    e.pos.x + e.chargeDir.x * (len * 0.5),
    0.16,
    e.pos.z + e.chargeDir.z * (len * 0.5),
  );
  e.telegraphStrip.rotation.y = Math.atan2(e.chargeDir.x, e.chargeDir.z);
  e.telegraphStrip.material.opacity = 0.28 + 0.24 * Math.sin(state.time * 28);
}

function computeBossLaserLen(corePos, angle, maxRange) {
  const dirX = Math.sin(angle);
  const dirZ = Math.cos(angle);
  if (world.shootableObstacles && world.shootableObstacles.length > 0) {
    camRaycaster.set(
      tmpVec2.set(corePos.x, 1.8, corePos.z),
      tmpVec3.set(dirX, 0, dirZ),
    );
    camRaycaster.far = maxRange;
    const hits = camRaycaster.intersectObjects(world.shootableObstacles, false);
    if (hits.length > 0 && hits[0].distance < maxRange) {
      return Math.max(0.5, hits[0].distance);
    }
  }
  return maxRange;
}

function updateBossLaserVisual(e, corePos, angle, beamLen, isWarning) {
  const dirX = Math.sin(angle);
  const dirZ = Math.cos(angle);
  const dirVec = tmpVec2.set(dirX, 0, dirZ);
  const midX = corePos.x + dirX * (beamLen * 0.5);
  const midY = 2.15;
  const midZ = corePos.z + dirZ * (beamLen * 0.5);

  if (isWarning) {
    if (!e.laserMesh) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff526e,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      e.laserMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1, 8), mat);
      scene.add(e.laserMesh);
    }
    e.laserMesh.scale.set(1, Math.max(0.2, beamLen), 1);
    e.laserMesh.position.set(midX, midY, midZ);
    e.laserMesh.quaternion.setFromUnitVectors(yAxis, dirVec);
    e.laserMesh.material.opacity = 0.52 + 0.4 * Math.sin(state.time * 32);
    return;
  }

  if (!e.laserMesh) {
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff3b5c,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    e.laserMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1, 12), outerMat);
    scene.add(e.laserMesh);
  }
  if (!e.laserCoreMesh) {
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff0f5,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    e.laserCoreMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1, 10), coreMat);
    scene.add(e.laserCoreMesh);
  }
  const pulse = 0.9 + 0.18 * Math.sin(state.time * 42);
  e.laserMesh.scale.set(pulse, Math.max(0.2, beamLen), pulse);
  e.laserMesh.position.set(midX, midY, midZ);
  e.laserMesh.quaternion.setFromUnitVectors(yAxis, dirVec);

  e.laserCoreMesh.scale.set(1, Math.max(0.2, beamLen), 1);
  e.laserCoreMesh.position.set(midX, midY, midZ);
  e.laserCoreMesh.quaternion.setFromUnitVectors(yAxis, dirVec);
}

function scheduleBossBarrage(e) {
  const count = e.phase >= 3 ? 5 : 3;
  audio.play('boss_missile');
  showToast(`${e.name} 发射背部导弹齐射！保持移动躲避落点！`, 1500);
  for (let i = 0; i < count; i += 1) {
    effects.push({
      type: 'delayed_barrage',
      bossRef: e,
      t: 0,
      delay: i * 0.28,
      index: i,
    });
  }
}

function startBossCharge(e, dx, dz, d) {
  const cfg = ENEMY_TYPES.boss;
  clearBossVisuals(e);
  e.action = 'charge_windup';
  e.actionTimer = cfg.chargeWindup || 0.75;
  e.chargeCooldown = cfg.chargeCooldown || 9.5;
  e.chargeDir.set(dx / d, 0, dz / d).normalize();
  e.group.rotation.y = Math.atan2(e.chargeDir.x, e.chargeDir.z);
  updateBossChargeStrip(e);
  showToast(`${e.name} 锁定推进路线！准备侧闪或引诱撞柱！`, 1300);
}

function startBossLaser(e, dx, dz) {
  const cfg = ENEMY_TYPES.boss;
  clearBossVisuals(e);
  e.action = 'laser_windup';
  e.actionTimer = cfg.laserWindup || 1.0;
  e.laserCooldown = cfg.laserCooldown || 12.5;
  e.laserDirSign = Math.random() < 0.5 ? 1 : -1;
  const sweep = cfg.laserSweepAngle || 1.35;
  e.laserAngle = Math.atan2(dx, dz) - e.laserDirSign * (sweep * 0.45);
  e.group.rotation.y = e.laserAngle;
  audio.play('boss_laser_charge');
  showToast(`${e.name} 蓄能矩阵激光横扫！快躲到立柱掩体后！`, 1600);
}

function updateBoss(e, dt, d, dx, dz, slow = 1) {
  const cfg = ENEMY_TYPES.boss;
  e.phaseInvuln = Math.max(0, (e.phaseInvuln || 0) - dt);
  e.stunTimer = Math.max(0, (e.stunTimer || 0) - dt);
  e.attackTimer -= dt;
  e.burstTimer -= dt;
  e.chargeCooldown -= dt;
  e.barrageCooldown -= dt;
  e.laserCooldown -= dt;
  if (e.shield <= 0 && e.phase >= 2) {
    e.shieldCooldown -= dt;
  }

  const inArena = player.alive && player.pos.z < world.bossZoneMinZ;
  if (!inArena) {
    clearBossVisuals(e);
    e.action = 'idle';
    e.actionTimer = 0;
    e.stunTimer = 0;
    e.doubleWaveTimer = 0;
    e.shield = 0;
    e.maxShield = 0;
    if (e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.02 * dt);
    }
    const hdx = e.home.x - e.pos.x;
    const hdz = e.home.z - e.pos.z;
    const hd = Math.hypot(hdx, hdz);
    if (hd > 0.4) {
      e.group.rotation.y = Math.atan2(hdx, hdz);
      moveEnemyDir(e, hdx / hd, hdz / hd, e.speed * 1.1 * slow * dt);
    }
    e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
    e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
    e.active = false;
    return;
  }

  e.active = true;

  // 阶段转换（65% -> P2, 30% -> P3）
  const frac = e.hp / e.maxHp;
  const newPhase = frac < 0.30 ? 3 : frac < 0.65 ? 2 : 1;
  if (newPhase > e.phase) {
    e.phase = newPhase;
    onBossPhase(e);
  }

  // 过载瘫痪状态：无法移动或攻击，玩家可尽情输出（+35% 易伤）
  if (e.stunTimer > 0) {
    if (e.telegraphStrip || e.laserMesh || e.laserCoreMesh) clearBossVisuals(e);
    return;
  }

  // 2/3 阶段周期性重新激活矩阵力场护盾
  if (e.phase >= 2 && e.shield <= 0 && e.shieldCooldown <= 0 && e.action === 'idle') {
    const sh = (cfg.shieldHp && cfg.shieldHp[e.phase - 1]) || (e.phase >= 3 ? 720 : 520);
    e.shield = sh;
    e.maxShield = sh;
    e.shieldCooldown = cfg.shieldCooldown || 22;
    audio.play('boss_shield_up');
    spawnRing(e.pos, 0x7fe9ff, 5.5, 0.55);
    showToast(`${e.name} 重新激活矩阵力场护盾！`, 1800);
  }

  // 交错二段散射弹幕
  if (e.doubleWaveTimer > 0) {
    e.doubleWaveTimer -= dt;
    if (e.doubleWaveTimer <= 0 && e.action === 'idle') {
      fireEnemySpread(e, e.doubleWaveCount, e.doubleWaveSpread, e.doubleWaveSpread * 0.5);
    }
  }

  // 1. 冲锋蓄力（前 0.25s 追踪，后 0.5s 锁定方向供玩家读招躲避）
  if (e.action === 'charge_windup') {
    const windup = cfg.chargeWindup || 0.75;
    e.actionTimer -= dt;
    if (e.actionTimer > windup - 0.25) {
      e.chargeDir.set(dx / d, 0, dz / d).normalize();
      e.group.rotation.y = Math.atan2(e.chargeDir.x, e.chargeDir.z);
    }
    updateBossChargeStrip(e);
    if (e.actionTimer <= 0) {
      clearBossVisuals(e);
      e.action = 'charging';
      e.actionTimer = cfg.chargeDuration || 0.75;
      e.chargeHitPlayer = false;
      e.chargeTrailTimer = 0;
      e.triggerAttackAnim();
      audio.play('boss_charge');
      showToast('高健启动推进器冲锋！引诱撞柱可破防！', 1400);
    }
    return;
  }

  // 2. 推进器高速冲锋 + 撞柱破防反制机制（分步移动避免穿柱/穿墙）
  if (e.action === 'charging') {
    e.actionTimer -= dt;
    const totalStep = (cfg.chargeSpeed || 24) * slow * dt;
    const subSteps = 3;
    const subStep = totalStep / subSteps;
    let crashedPillar = null;

    for (let s = 0; s < subSteps; s += 1) {
      e.pos.x += e.chargeDir.x * subStep;
      e.pos.z += e.chargeDir.z * subStep;
      e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
      e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);

      if (!crashedPillar && world.bossPillarColliders && world.bossPillarColliders.length > 0) {
        const checkR = e.radius + 0.28;
        for (const box of world.bossPillarColliders) {
          const cx = clamp(e.pos.x, box.minX, box.maxX);
          const cz = clamp(e.pos.z, box.minZ, box.maxZ);
          const pdx = e.pos.x - cx;
          const pdz = e.pos.z - cz;
          if (pdx * pdx + pdz * pdz < checkR * checkR) {
            crashedPillar = box;
            break;
          }
        }
      }

      resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
      e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
      e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
      e.pos.y = 0;
      if (crashedPillar) break;
    }

    if (crashedPillar) {
      clearBossVisuals(e);
      e.action = 'idle';
      e.actionTimer = 0;
      e.stunTimer = cfg.stunDuration || 2.2;
      e.attackTimer = Math.max(e.attackTimer, 1.0);
      spawnRing(e.pos, 0xff9248, 6.2, 0.65);
      spawnHitParticles(new THREE.Vector3(crashedPillar.x, 2.2, crashedPillar.z), 0xffa63d, 22);
      state.shake = Math.max(state.shake, 0.5);
      audio.play('boss_stun');
      showToast('高健撞上高压立柱！陷入过载眩晕 2.2 秒（易伤 +35%）！', 2200);
      return;
    }

    e.chargeTrailTimer -= dt;
    if (e.chargeTrailTimer <= 0) {
      e.chargeTrailTimer = 0.12;
      spawnRing(e.pos, 0xff6b3d, 2.8, 0.3);
    }

    if (!e.chargeHitPlayer && player.alive && dist2D(e.pos, player.pos) < e.radius + COMBAT.playerRadius + 0.6) {
      e.chargeHitPlayer = true;
      if (player.invuln <= 0) {
        damagePlayer(damageAfterDefense(e.atk * 1.25, player.def), e.name);
      }
      const kx = player.pos.x - e.pos.x;
      const kz = player.pos.z - e.pos.z;
      const kd = Math.hypot(kx, kz) || 1;
      player.pos.x += (kx / kd) * 3.4;
      player.pos.z += (kz / kd) * 3.4;
      resolveCircleCollisions(player.pos, COMBAT.playerRadius, world.colliders, ARENA.bounds);
      spawnRing(player.pos, 0xff4d6d, 2.8, 0.35);
      state.shake = Math.max(state.shake, 0.42);
    }

    if (e.actionTimer <= 0) {
      e.action = 'idle';
      e.actionTimer = 0;
      e.attackTimer = Math.max(e.attackTimer, 0.85);
    }
    return;
  }

  // 3. 激光横扫蓄力预警
  if (e.action === 'laser_windup') {
    e.actionTimer -= dt;
    e.group.rotation.y = e.laserAngle;
    const corePos = e.getCoreWorldPos
      ? e.getCoreWorldPos(tmpVec)
      : tmpVec.set(e.pos.x, 3.0, e.pos.z);
    const beamLen = computeBossLaserLen(corePos, e.laserAngle, cfg.laserRange || 36);
    updateBossLaserVisual(e, corePos, e.laserAngle, beamLen, true);

    if (e.actionTimer <= 0) {
      clearBossVisuals(e);
      e.action = 'lasering';
      e.actionTimer = cfg.laserDuration || 1.6;
      e.laserTick = 0;
      audio.play('boss_laser_fire');
      state.shake = Math.max(state.shake, 0.28);
    }
    return;
  }

  // 4. 矩阵激光横扫（立柱/掩体可实心遮挡）
  if (e.action === 'lasering') {
    const dur = cfg.laserDuration || 1.6;
    const sweep = cfg.laserSweepAngle || 1.35;
    e.actionTimer -= dt;
    e.laserAngle += e.laserDirSign * (sweep / dur) * dt;
    e.group.rotation.y = e.laserAngle;

    const corePos = e.getCoreWorldPos
      ? e.getCoreWorldPos(tmpVec)
      : tmpVec.set(e.pos.x, 3.0, e.pos.z);
    const beamLen = computeBossLaserLen(corePos, e.laserAngle, cfg.laserRange || 36);
    updateBossLaserVisual(e, corePos, e.laserAngle, beamLen, false);

    e.laserTick -= dt;
    if (e.laserTick <= 0) {
      e.laserTick = 0.22;
      const dirX = Math.sin(e.laserAngle);
      const dirZ = Math.cos(e.laserAngle);
      const px = player.pos.x - corePos.x;
      const pz = player.pos.z - corePos.z;
      const proj = px * dirX + pz * dirZ;
      const perp = Math.abs(px * (-dirZ) + pz * dirX);
      if (player.alive && player.invuln <= 0 && proj >= 0.5 && proj <= beamLen + 0.4 && perp < 1.15) {
        damagePlayer(damageAfterDefense(e.atk * 0.55, player.def), e.name);
        spawnHitParticles(new THREE.Vector3(player.pos.x, 1.5, player.pos.z), 0xff5c7c, 8);
      }
    }

    if (e.actionTimer <= 0) {
      clearBossVisuals(e);
      e.action = 'idle';
      e.actionTimer = 0;
      e.attackTimer = Math.max(e.attackTimer, 0.8);
    }
    return;
  }

  // 5. 高机动常规游走 + 技能优先级调度
  e.group.rotation.y = Math.atan2(dx, dz);
  const phaseMult = (cfg.phaseSpeedMult && cfg.phaseSpeedMult[e.phase - 1]) || 1;
  const sp = e.speed * phaseMult * slow;
  const ux = dx / d;
  const uz = dz / d;
  const sx = -uz * e.strafeSign;
  const sz = ux * e.strafeSign;

  e.strafeFlipTimer -= dt;
  if (e.strafeFlipTimer <= 0) {
    e.strafeFlipTimer = 1.8 + Math.random() * 1.4;
    e.strafeSign *= -1;
  }

  let mx = 0;
  let mz = 0;
  if (d > 14) {
    mx = ux * 0.88 + sx * 0.35;
    mz = uz * 0.88 + sz * 0.35;
  } else if (d < 7) {
    mx = -ux * 0.52 + sx * 0.78;
    mz = -uz * 0.52 + sz * 0.78;
  } else {
    mx = ux * 0.14 + sx * 0.92;
    mz = uz * 0.14 + sz * 0.92;
  }
  const mLen = Math.hypot(mx, mz) || 1;
  moveEnemyDir(e, mx / mLen, mz / mLen, sp * dt);
  e.pos.x = clamp(e.pos.x, world.bossArena.minX, world.bossArena.maxX);
  e.pos.z = clamp(e.pos.z, world.bossArena.minZ, world.bossArena.maxZ);
  e.pos.y = 0;

  // 优先级 1：P2/P3 矩阵激光横扫
  if (e.phase >= 2 && e.laserCooldown <= 0 && d > 7 && d < 32) {
    startBossLaser(e, dx, dz);
    return;
  }
  // 优先级 2：全阶段推进器冲锋（可引诱撞柱破防）
  if (e.chargeCooldown <= 0 && d > 8 && d < 28) {
    startBossCharge(e, dx, dz, d);
    return;
  }
  // 优先级 3：P2/P3 背部导弹齐射
  if (e.phase >= 2 && e.barrageCooldown <= 0) {
    e.barrageCooldown = cfg.barrageCooldown || 10.0;
    e.attackTimer = Math.max(e.attackTimer, 1.0);
    e.triggerAttackAnim();
    scheduleBossBarrage(e);
    return;
  }
  // 优先级 4：P2 环形弹幕 / P3 双螺旋旋转弹幕
  if (e.phase >= 2 && e.burstTimer <= 0) {
    e.burstTimer = e.phase >= 3 ? 6.5 : 7.5;
    e.triggerAttackAnim();
    if (e.phase === 2) {
      fireEnemyRadial(e, 12);
      showToast(`${e.name} 释放环形弹幕！`, 1200);
    } else {
      e.spiralAngle += 0.35;
      fireEnemyRadial(e, 10, e.spiralAngle);
      effects.push({
        type: 'delayed_spiral',
        bossRef: e,
        t: 0,
        delay: 0.32,
        count: 10,
        angleOffset: e.spiralAngle + Math.PI / 10,
      });
      showToast(`${e.name} 释放双螺旋旋转弹幕！`, 1300);
    }
    return;
  }
  // 优先级 5：常规近距重砸 / 远程快速扇形（P2/P3 附带交错二段连射）
  if (e.attackTimer <= 0) {
    const rate = 1 + 0.15 * (e.phase - 1);
    if (d < 9.5) {
      e.attackTimer = e.attackCooldown / rate;
      e.triggerAttackAnim();
      const tx = e.pos.x;
      const tz = e.pos.z;
      telegraphCircle(tx, tz, 6.0, 0.85, () => {
        if (e.alive && player.alive && dist2D(player.pos, { x: tx, z: tz }) < 6.0 + 0.5) {
          damagePlayer(damageAfterDefense(e.atk * 1.3, player.def), e.name);
        }
        spawnRing({ x: tx, z: tz }, 0xff5c6c, 6.0, 0.45);
        state.shake = Math.max(state.shake, 0.4);
        audio.play('boss_slam');
        spawnHitParticles(new THREE.Vector3(tx, 0.6, tz), 0xff8a3d, 14);
      });
    } else {
      e.attackTimer = (e.attackCooldown * 0.9) / rate;
      e.triggerAttackAnim();
      const count = 3 + (e.phase - 1) * 2;
      fireEnemySpread(e, count, 0.22);
      if (e.phase >= 2) {
        e.doubleWaveTimer = 0.35;
        e.doubleWaveCount = count;
        e.doubleWaveSpread = 0.22;
      }
    }
  }
}

function onBossPhase(e) {
  const cfg = ENEMY_TYPES.boss;
  clearBossVisuals(e);
  e.action = 'idle';
  e.actionTimer = 0;
  e.stunTimer = 0;
  e.phaseInvuln = 1.2;
  const sh = (cfg.shieldHp && cfg.shieldHp[e.phase - 1]) || (e.phase >= 3 ? 720 : 520);
  e.shield = sh;
  e.maxShield = sh;
  e.shieldCooldown = cfg.shieldCooldown || 22;
  e.burstTimer = 6.0;
  e.chargeCooldown = Math.max(e.chargeCooldown, 3.0);
  e.laserCooldown = Math.max(e.laserCooldown, 4.5);

  showToast(`${e.name} 进入第 ${e.phase} 阶段，展开矩阵力场护盾！（磁轨炮/龙息弹/拳击 2×破盾）`, 2600);
  state.shake = Math.max(state.shake, 0.5);
  audio.play('boss_phase');
  audio.play('boss_shield_up');
  spawnRing(e.pos, 0xff7a2f, 6.5, 0.6);
  spawnRing(e.pos, 0x7fe9ff, 5.2, 0.55);
  fireEnemyRadial(e, e.phase === 3 ? 14 : 10);
}

function spawnEnemyProjectileDir(e, dirx, dirz, factor) {
  const mesh = createProjectileMesh(scene, 0xff465c, e.isBoss ? 0.5 : 0.4, false, null);
  const start = e.getMuzzleWorldPos ? e.getMuzzleWorldPos(tmpVec2) : tmpVec2.set(e.pos.x + dirx * 1.4, e.isBoss ? 2.6 : 1.6, e.pos.z + dirz * 1.4);
  mesh.position.set(start.x, e.isBoss ? 2.3 : 1.5, start.z);
  const speed = e.isBoss ? (ENEMY_TYPES.boss.projectileSpeed || 22) : 15;
  const vel = new THREE.Vector3(dirx, 0, dirz).multiplyScalar(speed);
  mesh.lookAt(tmpVec3.copy(mesh.position).add(vel));
  projectiles.push({
    mesh,
    owner: 'enemy',
    atk: e.atk * factor,
    radius: 0.45,
    vel,
    life: 4.0,
    ultimate: false,
    knockback: 0,
    exploded: false,
  });
  audio.play('enemy_shot');
}

function fireEnemySpread(e, count, spread, angleOffset = 0) {
  const dx = player.pos.x - e.pos.x;
  const dz = player.pos.z - e.pos.z;
  const base = Math.atan2(dx, dz) + angleOffset;
  for (let i = 0; i < count; i += 1) {
    const a = base + (i - (count - 1) / 2) * spread;
    spawnEnemyProjectileDir(e, Math.sin(a), Math.cos(a), 0.85);
  }
}

function fireEnemyRadial(e, count, angleOffset = 0) {
  for (let i = 0; i < count; i += 1) {
    const a = angleOffset + (i / count) * Math.PI * 2;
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

    if (pr.owner === 'player' && pr.homing) {
      let best = null;
      let bestDist = Infinity;
      for (const e of enemies) {
        if (!e.alive) continue;
        if (pr.hitSet && pr.hitSet.has(e)) continue;
        const d = dist2D(pos, e.pos);
        if (d < bestDist && d < 32) {
          best = e;
          bestDist = d;
        }
      }
      if (best) {
        const targetY = (best.height * (best.baseScale || 1)) * 0.55;
        const desired = tmpVec.set(best.pos.x - pos.x, targetY - pos.y, best.pos.z - pos.z);
        if (desired.lengthSq() > 0.001) {
          desired.normalize().multiplyScalar(pr.speed || 30);
          const turn = Math.min(1, (pr.homing || 4) * dt);
          pr.vel.lerp(desired, turn);
          if (pr.vel.lengthSq() > 0.0001) pr.vel.setLength(pr.speed || 30);
        }
      }
    }

    pos.addScaledVector(pr.vel, dt);
    if (pr.vel.lengthSq() > 0.001) {
      pr.mesh.lookAt(tmpVec2.copy(pos).add(pr.vel));
    }

    let dead = false;
    let hitWallOrGround = false;

    const maxCoord = ARENA.halfSize + 6;
    if (pr.life <= 0) dead = true;
    if (Math.abs(pos.x) > maxCoord || Math.abs(pos.z) > maxCoord || pos.y > 42) dead = true;
    if (!dead && pos.y <= 0.08) {
      dead = true;
      hitWallOrGround = true;
    }
    if (!dead && pointInColliders(pos.x, pos.z, world.colliders, pr.radius, pos.y)) {
      dead = true;
      hitWallOrGround = true;
    }

    if (!dead && pr.owner === 'player') {
      for (const e of enemies) {
        if (!e.alive) continue;
        if (pr.hitSet && pr.hitSet.has(e)) continue;
        const rr = e.radius + pr.radius + 0.42;
        if (dist2D(pos, e.pos) > rr) continue;
        const maxY = e.height * (e.baseScale || 1) + 0.85;
        if (pos.y < -0.35 || pos.y > maxY) continue;

        if (pr.ultimate) {
          explodeUltimate(pr, pos);
          dead = true;
          break;
        }

        damageEnemy(e, damageAfterDefense(pr.atk, e.def), '武器', pr.shieldMult || 1);
        if (e.alive && pr.slow) {
          const slowFactor = e.isBoss ? (WEAPONS.frost.bossSlow || 0.75) : pr.slow;
          const slowDuration = e.isBoss ? (WEAPONS.frost.bossSlowDuration || 1.25) : pr.slowDuration;
          e.slowTime = Math.max(e.slowTime, slowDuration);
          e.slowFactor = Math.min(e.slowFactor || 1, slowFactor);
        }
        if (e.alive && pr.knockback && !e.isBoss) {
          const kd = tmpVec.copy(pr.vel).setY(0);
          if (kd.lengthSq() > 0) kd.normalize();
          e.pos.x += kd.x * pr.knockback;
          e.pos.z += kd.z * pr.knockback;
          resolveCircleCollisions(e.pos, e.radius, world.colliders, world.bounds);
        }
        if (pr.hitSet) pr.hitSet.add(e);
        const sparkColor = pr.weaponId === 'frost' ? 0x9ef4ff : pr.weaponId === 'shotgun' ? 0xffb86b : 0x7fe8ff;
        spawnHitParticles(new THREE.Vector3(pos.x, pos.y, pos.z), sparkColor, 6);

        if (pr.pierceLeft > 0) {
          pr.pierceLeft -= 1;
        } else {
          dead = true;
          break;
        }
      }
    } else if (!dead && pr.owner === 'enemy') {
      if (player.alive && player.invuln <= 0 && dist2D(pos, player.pos) < COMBAT.playerRadius + pr.radius + 0.1) {
        damagePlayer(damageAfterDefense(pr.atk, player.def), '敌方弹幕');
        dead = true;
      }
    }

    if (dead) {
      if (pr.ultimate && !pr.exploded) explodeUltimate(pr, pos);
      else if (hitWallOrGround && pr.owner === 'player') {
        spawnHitParticles(new THREE.Vector3(pos.x, Math.max(0.15, pos.y), pos.z), 0xd8f0ff, 3);
      }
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

  spawnRing(center, 0xff8a3d, radius, 0.52);
  spawnHitParticles(new THREE.Vector3(pos.x, 1.5, pos.z), 0xffb067, 24);
  state.shake = Math.max(state.shake, 0.35);

  for (const e of [...enemies]) {
    if (!e.alive) continue;
    if (dist2D(center, e.pos) > radius + e.radius) continue;
    damageEnemy(e, damageAfterDefense(pr.atk, e.def), '龙息弹', COMBAT.ultimateShieldMult || 2.0);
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

function neutralizeEnemyProjectiles() {
  for (const pr of projectiles) {
    if (pr.owner === 'enemy') pr.life = 0;
  }
}

function triggerHitMarker(isKill = false) {
  tps.hitMarkerTimer = isKill ? 0.22 : 0.13;
  tps.hitMarkerKill = Boolean(isKill);
}

function damageEnemy(e, amount, source = '', shieldMult = 1) {
  if (!e.alive) return;
  let finalAmount = amount;

  if (e.isBoss && source !== '测试') {
    if (e.phaseInvuln > 0) {
      finalAmount = Math.max(1, Math.round(finalAmount * 0.2));
    }
    if (e.stunTimer > 0) {
      finalAmount = Math.max(1, Math.round(finalAmount * (ENEMY_TYPES.boss.stunVulnMult || 1.35)));
    }
    if (e.shield > 0) {
      const effShieldDmg = shieldMult > 1
        ? Math.round(finalAmount * shieldMult)
        : Math.max(1, Math.round(finalAmount * (ENEMY_TYPES.boss.shieldNormalDamageMult || 0.5)));
      e.shield -= effShieldDmg;
      e.hitFlash = 0.7;
      if (source !== '灼烧') {
        audio.play('hit');
        triggerHitMarker(false);
      }
      spawnFloatText(
        shieldMult > 1 ? `破盾 ${effShieldDmg}` : `护盾 -${effShieldDmg}`,
        new THREE.Vector3(e.pos.x, 7.2, e.pos.z),
        shieldMult > 1 ? '#ffe066' : '#7fe9ff',
        shieldMult > 1,
      );
      if (e.shield <= 0) {
        const overflow = Math.max(0, Math.round(-e.shield / Math.max(1, shieldMult)));
        e.shield = 0;
        e.maxShield = 0;
        e.shieldCooldown = ENEMY_TYPES.boss.shieldCooldown || 22;
        clearBossVisuals(e);
        e.action = 'idle';
        e.actionTimer = 0;
        e.stunTimer = 2.5;
        audio.play('boss_shield_break');
        spawnRing(e.pos, 0x7fe9ff, 7.5, 0.7);
        spawnRing(e.pos, 0xffe066, 5.2, 0.55);
        spawnHitParticles(new THREE.Vector3(e.pos.x, 3.0, e.pos.z), 0x7fe9ff, 20);
        spawnHitParticles(new THREE.Vector3(e.pos.x, 3.2, e.pos.z), 0xffe066, 16);
        state.shake = Math.max(state.shake, 0.45);
        showToast('力场护盾击破！高健过载瘫痪 2.5 秒（易伤 +35%）！', 2200);
        if (overflow <= 0) return;
        finalAmount = overflow;
      } else {
        return;
      }
    }
  }

  e.hp = Math.max(0, e.hp - finalAmount);
  e.hitFlash = 1;
  if (!e.isBoss) e.bar.set(e.hp / e.maxHp);

  if (source !== '灼烧' && source !== '测试') {
    audio.play('hit');
    triggerHitMarker(e.hp <= 0);
  }

  const isStunBonus = e.isBoss && e.stunTimer > 0 && source !== '灼烧' && source !== '测试';
  const color = isStunBonus
    ? '#ffe066'
    : source === '灼烧' ? '#ffb067' : source === '龙息弹' ? '#ffcf7a' : source === '拳击' ? '#ffc46b' : '#ffffff';
  spawnFloatText(
    `${finalAmount}`,
    new THREE.Vector3(e.pos.x, e.isBoss ? 7.2 : 2.9, e.pos.z),
    color,
    source === '龙息弹' || isStunBonus,
  );

  if (e.hp <= 0) killEnemy(e);
}

function formatReward(reward) {
  if (!reward) return '';
  const parts = [];
  if (reward.crystals) parts.push(`${reward.crystals} 晶体`);
  if (reward.blueprints) parts.push(`${reward.blueprints} 外骨骼蓝图`);
  if (reward.weaponCores) parts.push(`${reward.weaponCores} 武器核心`);
  if (reward.bossCores) parts.push(`${reward.bossCores} 首领核心`);
  return parts.join(' + ');
}

function claimBounty(e) {
  if (!e.bounty || state.bountyClaimed.has(e.name)) return null;
  state.bountyClaimed.add(e.name);
  const reward = e.isBoss
    ? ECONOMY.bounty.boss
    : e.elite
      ? ECONOMY.bounty.elite
      : ECONOMY.bounty.normal;
  if (reward.crystals) player.crystals += reward.crystals;
  if (reward.blueprints) player.blueprints += reward.blueprints;
  if (reward.weaponCores) player.weaponCores += reward.weaponCores;
  if (reward.bossCores) player.bossCores += reward.bossCores;
  audio.play('shop_upgrade');
  return reward;
}

function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  e.aggro = false;
  state.kills += 1;

  state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
  state.comboTimer = 4;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;

  if (e.isBoss) clearBossVisuals(e);
  e.bar.sprite.visible = false;
  scene.remove(e.group);
  if (e.cage) {
    e.cage.enemy = null;
    e.cage.timer = getCageCooldown(e.cage);
  }

  const rank = e.rank || (e.isBoss ? 4 : e.elite ? 3 : e.bounty ? 2 : 1);
  const feedback = KILL_FEEDBACK[rank] || KILL_FEEDBACK[1];
  const isBoss = e.isBoss;
  spawnRing(e.pos, isBoss ? 0xff7a2f : rank >= 3 ? 0xffb067 : 0xff5c6c, isBoss ? 8 : 2.3, isBoss ? 0.9 : 0.45);
  spawnHitParticles(
    new THREE.Vector3(e.pos.x, isBoss ? 2.5 : 1.3, e.pos.z),
    isBoss ? 0xffb067 : 0xff6b7a,
    isBoss ? 26 : 10,
  );
  // Low-Poly 碎裂解体方块特效
  spawnShatter(
    new THREE.Vector3(e.pos.x, 0.2, e.pos.z),
    e.shatterColor || (isBoss ? 0xff3b5c : 0xff8a3d),
    isBoss ? 2.1 : e.elite ? 1.35 : 1.0,
    isBoss ? 22 : 10,
  );

  state.shake = Math.max(state.shake, feedback.shake);
  showKillPopup(rank);
  audio.playKill(rank);

  const beforeLevel = player.level;
  gainXp(e.xp);
  const leveled = player.level > beforeLevel;

  if (isBoss) {
    player.crystals += e.crystals;
    const reward = claimBounty(e);
    player.invuln = Math.max(player.invuln, 5);
    state.victoryTimer = 2.4;
    neutralizeEnemyProjectiles();
    if (boss === e) boss.active = false;
    showToast(
      leveled
        ? `击败 ${e.name}！回收矩阵核心，等级提升到 Lv.${player.level}${reward ? '，悬赏奖励已发放' : ''}`
        : `击败 ${e.name}！回收矩阵核心${reward ? '，悬赏奖励已发放' : ''}`,
      3200,
    );
  } else {
    spawnCrystalPickups(e.pos, e.crystals);
    if (e.elite) spawnPickup('core', e.pos, ECONOMY.eliteCoreDrop);
    const reward = claimBounty(e);
    let text = `${e.name} 已击败，获得 ${e.xp} 经验`;
    if (reward) text += ` · 悬赏：${formatReward(reward)}`;
    if (e.elite) text += ' · 掉落武器核心';
    if (leveled) text += ` · 等级提升到 Lv.${player.level}`;
    showToast(text, 1900);
  }
}

function damagePlayer(amount) {
  const p = player;
  if (!p.alive || p.invuln > 0) return;
  const actual = Math.min(p.hp, amount);
  p.hp = Math.max(0, p.hp - amount);
  state.damageTaken += actual;
  p.hitFlash = 1;
  state.shake = Math.max(state.shake, 0.22);
  audio.play('hurt');

  spawnFloatText(
    `-${amount}`,
    new THREE.Vector3(p.pos.x, 3.2, p.pos.z),
    '#ff5c6c',
  );

  if (p.hp <= 0) onPlayerDeath();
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
    audio.play('shop_upgrade');
  }
  return gained;
}

// ============================================================
// 刷怪笼（前期偏慢，随刷新次数逐步加快并强化血攻与晶体，至顶点封顶）
// ============================================================
function getCageCooldown(cage) {
  const base = cage.cooldown || 14;
  const minCd = cage.minCooldown ?? Math.max(4, base * 0.45);
  const step = cage.cooldownStep ?? 1.2;
  const count = cage.spawnCount || 0;
  return Math.max(minCd, base - count * step);
}

function resetSpawners() {
  for (const cage of world.spawners) {
    cage.enemy = null;
    cage.nameIndex = 0;
    cage.spawnCount = 0;
    cage.timer = SPAWNER_RULES.initialDelay + Math.random() * 1.4;
  }
}

function updateSpawners(dt) {
  if (!player.alive || state.victoryTimer > 0) return;
  for (const cage of world.spawners) {
    if (cage.enemy && !cage.enemy.alive) {
      cage.enemy = null;
    }
    if (cage.enemy) continue;
    if (dist2D(player.pos, cage.pos) > SPAWNER_RULES.activateRadius) continue;
    cage.timer -= dt;
    if (cage.timer <= 0) spawnFromCage(cage);
  }
}

function spawnFromCage(cage) {
  if (!cage.names || cage.names.length === 0) return;
  if (cage.enemy && cage.enemy.alive) return;
  const name = cage.names[cage.nameIndex % cage.names.length];
  cage.nameIndex += 1;
  cage.spawnCount = (cage.spawnCount || 0) + 1;
  const maxTier = SPAWNER_RULES.maxTier || 6;
  const tier = Math.min(maxTier, cage.spawnCount - 1);
  const enemy = createEnemy(scene, {
    type: cage.type,
    x: cage.spawnPos.x,
    z: cage.spawnPos.z,
    elite: Boolean(cage.elite),
    name,
    bounty: false,
    tier,
    cage,
  });
  enemies.push(enemy);
  cage.enemy = enemy;
  spawnRing(cage.spawnPos, cage.area === 'elite' ? 0xff8a3d : 0x9d86ff, 2.1, 0.5);
  spawnHitParticles(
    new THREE.Vector3(cage.spawnPos.x, 1.6, cage.spawnPos.z),
    cage.area === 'elite' ? 0xffb067 : 0xb6a5ff,
    12,
  );
  if (tier > 0 && cage.spawnCount <= maxTier + 1) {
    const label = tier >= maxTier ? '已达满阶顶点' : `强+${tier}`;
    showToast(`${cage.label}刷新加快：${enemy.name}（${label}，晶体产量提升）`, 1800);
  }
  audio.play('spawn');
}

// ============================================================
// 掉落物与补给箱
// ============================================================
function spawnPickup(type, pos, value = 1) {
  const group = createPickupMesh(scene, type);
  group.position.set(pos.x, 0, pos.z);
  pickups.push({ group, pos: group.position, type, value, age: 0, life: 60 });
}

function spawnCrystalPickups(pos, total) {
  if (!total || total <= 0) return;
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
  switch (pk.type) {
    case 'crystal':
      player.crystals += pk.value;
      spawnFloatText(
        `+${pk.value} 晶体`,
        new THREE.Vector3(pk.pos.x, 1.6, pk.pos.z),
        '#7fe9ff',
      );
      audio.play('pickup_crystal');
      break;
    case 'blueprint':
      player.blueprints += pk.value;
      showToast('获得外骨骼蓝图 ×' + pk.value, 1300);
      spawnFloatText(
        `+${pk.value} 蓝图`,
        new THREE.Vector3(pk.pos.x, 1.8, pk.pos.z),
        '#ffe066',
        true,
      );
      audio.play('pickup_blueprint');
      break;
    case 'core':
      player.weaponCores += pk.value;
      showToast('获得武器核心 ×' + pk.value, 1300);
      spawnFloatText(
        `+${pk.value} 武器核心`,
        new THREE.Vector3(pk.pos.x, 1.9, pk.pos.z),
        '#d8b4ff',
        true,
      );
      audio.play('pickup_core');
      break;
    case 'boss':
      player.bossCores += pk.value;
      showToast('获得首领核心 ×' + pk.value, 1600);
      spawnFloatText(
        `+${pk.value} 首领核心`,
        new THREE.Vector3(pk.pos.x, 1.9, pk.pos.z),
        '#ff8a99',
        true,
      );
      audio.play('pickup_core');
      break;
    default:
      break;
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
  if (crate.weaponCores) player.weaponCores += crate.weaponCores;
  spawnRing(crate.pos, 0x7fe9ff, 3, 0.6);
  spawnHitParticles(new THREE.Vector3(crate.pos.x, 1.2, crate.pos.z), 0x7fe9ff, 12);
  spawnFloatText(
    `+${crate.crystals} 晶体 / +${crate.blueprints} 蓝图${crate.weaponCores ? ` / +${crate.weaponCores} 核心` : ''}`,
    new THREE.Vector3(crate.pos.x, 2.8, crate.pos.z),
    '#7fe9ff',
    true,
  );
  showToast(
    `已开启 ${crate.name}：晶体 +${crate.crystals}，外骨骼蓝图 +${crate.blueprints}${crate.weaponCores ? `，武器核心 +${crate.weaponCores}` : ''}`,
    1800,
  );
  audio.play('pickup_blueprint');
}

// ============================================================
// 死亡、召回与结算
// ============================================================
function exitPointerLockSafe() {
  if (document.pointerLockElement && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch { /* ignore */ }
  }
}

function requestPointerLockSafe() {
  if (state.phase !== 'playing' || state.paused) return;
  if (document.pointerLockElement === renderer.domElement) return;
  try {
    const res = renderer.domElement.requestPointerLock?.();
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch {
    // 忽略无头浏览器或被用户策略拒绝的情况
  }
}

function onPlayerDeath() {
  const p = player;
  if (!p.alive) return;
  p.alive = false;
  p.hp = 0;
  state.deaths += 1;
  state.combo = 0;
  state.comboTimer = 0;
  tps.ads = false;
  cancelCharge();
  cancelReload();

  spawnRing(p.pos, 0xff4d6d, 4, 0.8);
  spawnHitParticles(new THREE.Vector3(p.pos.x, 1.4, p.pos.z), 0xff6b7a, 18);
  state.shake = Math.max(state.shake, 0.5);
  neutralizeEnemyProjectiles();
  if (boss) {
    clearBossVisuals(boss);
    boss.action = 'idle';
    boss.active = false;
  }
  mouse.down = false;
  mouse.rightDown = false;
  audio.play('death');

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
  p.punchCooldown = 0;
  tps.yaw = Math.PI;
  tps.pitch = -0.06;
  tps.ads = false;
  cancelCharge();
  cancelReload();
  dom.death.classList.add('hidden');

  clearEnemyProjectiles();
  for (const e of enemies) {
    if (!e.alive) continue;
    e.aggro = false;
    e.attackTimer = Math.max(e.attackTimer, 1.8);
    if (e.isBoss) {
      clearBossVisuals(e);
      e.action = 'idle';
      e.active = false;
    }
  }

  snapCamera();
  audio.play('recall');
  showToast('召回成功：已部署至矩阵基站，获得 3.5 秒无敌。', 2600);
}

function computeRating() {
  const timeScore = EVALUATION.time.find((t) => state.time <= t.max)?.score ?? 0;
  const damageRatio = player.maxHp > 0 ? state.damageTaken / player.maxHp : 0;
  const damageScore = EVALUATION.damage.find((d) => damageRatio <= d.max)?.score ?? 0;
  const comboScore = EVALUATION.combo.find((c) => state.maxCombo >= c.min)?.score ?? 0;
  const total = timeScore + damageScore + comboScore;
  const grade = EVALUATION.grades.find((g) => total >= g.min)?.grade ?? 'C';
  return {
    total, grade, timeScore, damageScore, comboScore, damageRatio,
  };
}

function ratingMarkup(rating, isVictory) {
  const bonus = ECONOMY.gradeSupply[rating.grade] || { crystals: 0, weaponCores: 0 };
  let tip;
  if (!isVictory) {
    tip = '失败不发放下一局补给。';
  } else if (bonus.crystals || bonus.weaponCores) {
    const parts = [];
    if (bonus.crystals) parts.push(`${bonus.crystals} 晶体`);
    if (bonus.weaponCores) parts.push(`${bonus.weaponCores} 武器核心`);
    tip = `下一局初始补给：${parts.join(' + ')}`;
  } else {
    tip = '本局没有额外初始补给，继续提升评级吧。';
  }
  return `
    <div class="rating-main">
      <span class="rating-grade">${rating.grade}</span>
      <span class="rating-caption">回收评级 · 总分 ${rating.total} / 100</span>
    </div>
    <div class="rating-breakdown">
      <span>用时 <b>${rating.timeScore}</b> / 40</span>
      <span>受伤 <b>${rating.damageScore}</b> / 30</span>
      <span>最高连杀 <b>${rating.comboScore}</b> / 30</span>
    </div>
    <div class="rating-tip">${tip}</div>
  `;
}

function applyVictoryMeta(rating) {
  const meta = loadMeta();
  const supply = ECONOMY.gradeSupply[rating.grade] || { crystals: 0, weaponCores: 0 };
  meta.nextCrystals = (meta.nextCrystals || 0) + supply.crystals;
  meta.nextCores = (meta.nextCores || 0) + supply.weaponCores;
  if (isBetterGrade(rating.grade, meta.bestGrade)) meta.bestGrade = rating.grade;
  if (meta.bestTime == null || state.time < meta.bestTime) meta.bestTime = state.time;
  saveMeta(meta);
  updateMetaDisplay();
}

function showVictory() {
  if (state.phase !== 'playing') return;
  state.phase = 'victory';
  exitPointerLockSafe();
  keys.clear();
  mouse.down = false;
  mouse.rightDown = false;
  tps.ads = false;
  cancelCharge();
  dom.toast.classList.remove('show');
  const rating = computeRating();
  applyVictoryMeta(rating);
  dom.victoryStory.textContent = STORY.ending;
  dom.victoryRating.innerHTML = ratingMarkup(rating, true);
  dom.victoryStats.innerHTML = statsMarkup();
  dom.victory.classList.remove('hidden');
  dom.killPop.classList.remove('show');
  audio.play('victory');
}

function showDefeat() {
  state.phase = 'defeat';
  exitPointerLockSafe();
  keys.clear();
  mouse.down = false;
  mouse.rightDown = false;
  tps.ads = false;
  cancelCharge();
  dom.toast.classList.remove('show');
  const rating = computeRating();
  dom.defeatRating.innerHTML = ratingMarkup(rating, false);
  dom.defeatStats.innerHTML = statsMarkup();
  dom.defeat.classList.remove('hidden');
  dom.killPop.classList.remove('show');
  audio.play('defeat');
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function statsMarkup() {
  const equipped = Object.values(player.equipment).filter(Boolean).length;
  const rows = [
    ['用时', formatTime(state.time)],
    ['等级', `Lv.${player.level}`],
    ['击败', `${state.kills}`],
    ['晶体', `${player.crystals}`],
    ['装备', `${equipped} / 3`],
    ['武器核心', `${player.weaponCores}`],
    ['阵亡', `${state.deaths}`],
    ['首领核心', `${player.bossCores}`],
  ];
  return rows
    .map(([k, v]) => `<div class="stat-cell"><span>${k}</span><b>${v}</b></div>`)
    .join('');
}

function startGame() {
  audio.unlock();
  clearDynamics();
  world.resetCrates();
  player.reset();
  player.pos.set(ZONES.entrance.x, 0, ZONES.entrance.z);
  player.setOpacity?.(1);
  resetSpawners();

  const meta = loadMeta();
  const bonusCrystals = Math.max(0, meta.nextCrystals || 0);
  const bonusCores = Math.max(0, meta.nextCores || 0);
  if (bonusCrystals > 0) player.crystals += bonusCrystals;
  if (bonusCores > 0) player.weaponCores += bonusCores;
  if (bonusCrystals > 0 || bonusCores > 0) {
    meta.nextCrystals = 0;
    meta.nextCores = 0;
    saveMeta(meta);
    updateMetaDisplay();
  }

  state.phase = 'playing';
  state.time = 0;
  state.kills = 0;
  state.deaths = 0;
  state.damageTaken = 0;
  state.combo = 0;
  state.comboTimer = 0;
  state.maxCombo = 0;
  state.bountyClaimed = new Set();
  state.shake = 0;
  state.shopOpen = false;
  state.mapOpen = false;
  state.paused = false;
  state.respawnTimer = 0;
  state.victoryTimer = 0;
  state.nearBase = false;
  state.shopTab = 'gear';

  tps.yaw = Math.PI;
  tps.pitch = -0.06;
  tps.ads = false;
  tps.adsMode = null;
  tps.adsBlend = 0;
  tps.recoilPitch = 0;
  tps.recoilSpread = 0;
  tps.hitMarkerTimer = 0;

  keys.clear();
  mouse.down = false;
  mouse.rightDown = false;
  mouse.ndc.set(0, 0.35);
  player.invuln = 1.2;

  dom.start.classList.add('hidden');
  dom.shop.classList.add('hidden');
  dom.mapOverlay.classList.add('hidden');
  dom.death.classList.add('hidden');
  dom.victory.classList.add('hidden');
  dom.defeat.classList.add('hidden');
  dom.killPop.classList.remove('show');
  dom.hud.classList.remove('hidden');

  spawnEnemies();
  snapCamera();
  syncHud();

  if (state.cameraMode === 'shoulder') {
    requestPointerLockSafe();
  }

  const supplyText = (bonusCrystals > 0 || bonusCores > 0)
    ? `（已领取上局补给：${bonusCrystals > 0 ? `${bonusCrystals} 晶体` : ''}${bonusCrystals > 0 && bonusCores > 0 ? ' + ' : ''}${bonusCores > 0 ? `${bonusCores} 武器核心` : ''}）`
    : '';
  showToast(`任务开始：搜集纳米晶体与蓝图，步枪/磁轨右键开镜。${supplyText}`, 3000);
  audio.play('ui');
}

function spawnEnemies() {
  boss = null;
  for (const spawn of SPAWNS) {
    const enemy = createEnemy(scene, spawn);
    if (enemy.isBoss) {
      initBossRuntime(enemy);
      boss = enemy;
    }
    enemies.push(enemy);
  }
}

function clearDynamics() {
  for (const e of enemies) {
    if (e.isBoss) clearBossVisuals(e);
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
  dom.killPop.classList.remove('show');
}

// ============================================================
// 特效（光环 / 粒子 / 预警圈 / 磁轨光束 / Low-Poly 碎裂）
// ============================================================
function spawnRing(pos, color, radius, duration) {
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.14, pos.z);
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

function spawnBeam(start, end, color, radius = 0.14, duration = 0.24) {
  const delta = tmpVec.copy(end).sub(start);
  const len = Math.max(0.2, delta.length());
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.92, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.65, len, 8), mat);
  mesh.position.copy(start).addScaledVector(delta, 0.5);
  mesh.quaternion.setFromUnitVectors(yAxis, delta.clone().normalize());
  scene.add(mesh);
  effects.push({
    type: 'beam',
    mesh,
    mat,
    t: 0,
    duration,
  });
}

function spawnHitParticles(pos, color, count = 8) {
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.08 + Math.random() * 0.06, 0), mat);
    mesh.position.copy(pos);
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.2 + Math.random() * 4.5;
    scene.add(mesh);
    items.push({
      mesh,
      mat,
      vel: new THREE.Vector3(Math.cos(angle) * speed, 2 + Math.random() * 4, Math.sin(angle) * speed),
    });
  }
  effects.push({ type: 'particles', items, t: 0, duration: 0.48 });
}

function spawnShatter(pos, color, scale = 1, count = 10) {
  if (LOW_FX) return;
  const pieces = createShatterPieces(scene, pos, color, scale, count);
  effects.push({ type: 'shatter', pieces, t: 0, duration: 0.95 });
}

function telegraphCircle(x, z, radius, duration, onComplete) {
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff3b4e, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.93, radius, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.16, z);
  scene.add(ring);

  const discMat = new THREE.MeshBasicMaterial({
    color: 0xff3b4e, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(x, 0.15, z);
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
    } else if (fx.type === 'beam') {
      const p = clamp(fx.t / fx.duration, 0, 1);
      fx.mat.opacity = 0.92 * (1 - p);
      const s = 1 - p * 0.72;
      fx.mesh.scale.set(s, 1, s);
      if (p >= 1) {
        removeEffect(fx);
        effects.splice(i, 1);
      }
    } else if (fx.type === 'telegraph') {
      const p = clamp(fx.t / fx.duration, 0, 1);
      fx.discMat.opacity = 0.15 + 0.24 * p;
      const pulse = 0.55 + 0.45 * Math.sin(fx.t * 26);
      fx.mat.opacity = 0.48 + 0.45 * pulse;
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
    } else if (fx.type === 'shatter') {
      const p = clamp(fx.t / fx.duration, 0, 1);
      for (const piece of fx.pieces) {
        piece.vel.y -= 18 * dt;
        piece.mesh.position.addScaledVector(piece.vel, dt);
        if (piece.mesh.position.y < 0.14) {
          piece.mesh.position.y = 0.14;
          piece.vel.y = Math.abs(piece.vel.y) * 0.35;
          piece.vel.x *= 0.72;
          piece.vel.z *= 0.72;
        }
        piece.mesh.rotation.x += piece.rotVel.x * dt;
        piece.mesh.rotation.y += piece.rotVel.y * dt;
        piece.mesh.rotation.z += piece.rotVel.z * dt;
        if (p > 0.55) {
          const fade = 1 - (p - 0.55) / 0.45;
          piece.mat.opacity = clamp(fade, 0, 1);
          piece.mesh.scale.setScalar(Math.max(0.05, fade));
        }
      }
      if (p >= 1) {
        removeEffect(fx);
        effects.splice(i, 1);
      }
    } else if (fx.type === 'delayed_barrage') {
      if (fx.t >= fx.delay) {
        effects.splice(i, 1);
        const e = fx.bossRef;
        if (e && e.alive && e.active && player.alive && e.stunTimer <= 0) {
          const scatter = fx.index === 0 ? 0.6 : 2.6;
          const tx = clamp(
            player.pos.x + (Math.random() - 0.5) * scatter * 2,
            world.bossArena.minX + 2,
            world.bossArena.maxX - 2,
          );
          const tz = clamp(
            player.pos.z + (Math.random() - 0.5) * scatter * 2,
            world.bossArena.minZ + 2,
            world.bossArena.maxZ - 2,
          );
          telegraphCircle(tx, tz, 3.6, 0.85, () => {
            if (e.alive && player.alive && dist2D(player.pos, { x: tx, z: tz }) < 3.6 + COMBAT.playerRadius) {
              damagePlayer(damageAfterDefense(e.atk * 0.95, player.def), e.name);
            }
            spawnRing({ x: tx, z: tz }, 0xff6b3d, 3.8, 0.42);
            spawnHitParticles(new THREE.Vector3(tx, 0.8, tz), 0xffa63d, 12);
            state.shake = Math.max(state.shake, 0.24);
            audio.play('boss_slam');
          });
        }
      }
    } else if (fx.type === 'delayed_spiral') {
      if (fx.t >= fx.delay) {
        effects.splice(i, 1);
        const e = fx.bossRef;
        if (e && e.alive && e.active && player.alive && e.stunTimer <= 0) {
          fireEnemyRadial(e, fx.count || 10, fx.angleOffset || 0);
        }
      }
    }
  }
}

function removeEffect(fx) {
  if (fx.type === 'ring' || fx.type === 'beam') {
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
  } else if (fx.type === 'shatter') {
    for (const piece of fx.pieces) {
      scene.remove(piece.mesh);
      disposeObject(piece.mesh);
    }
  }
}

// ============================================================
// 相机（正后方 TPS + 防穿墙 + 分化开镜 ADS + 跟随俯视）
// ============================================================
function computeTpsCameraVectors(outPos, outLook) {
  const ads = tps.adsBlend;
  const adsCfg = getActiveAdsConfig();
  const mode = adsCfg?.mode || tps.adsMode;
  const effPitch = clamp(tps.pitch + tps.recoilPitch, -0.62, 0.56);
  const cosP = Math.cos(effPitch);
  const sinP = Math.sin(effPitch);
  const sinY = Math.sin(tps.yaw);
  const cosY = Math.cos(tps.yaw);

  // 相机前向（正后方严格居中，side = 0）
  const fwdX = sinY * cosP;
  const fwdY = sinP;
  const fwdZ = cosY * cosP;

  const targetPivotY = mode === 'scope' ? 2.40 : 2.38;
  const targetDist = mode === 'scope' ? 1.65 : 3.25;
  const targetHeight = mode === 'scope' ? 0.25 : 0.58;

  const pivotY = 2.34 + (targetPivotY - 2.34) * ads;
  const dist = 5.65 + (targetDist - 5.65) * ads;
  const height = 0.85 + (targetHeight - 0.85) * ads;

  const pivot = tmpVec.set(player.pos.x, pivotY, player.pos.z);

  outPos.set(
    pivot.x - fwdX * dist,
    Math.max(0.55, pivot.y - fwdY * dist + height),
    pivot.z - fwdZ * dist,
  );

  // 防穿墙碰撞检测：从正后方枢轴向理想镜头发射射线
  if (world.cameraColliders && world.cameraColliders.length > 0) {
    const toCam = tmpVec2.copy(outPos).sub(pivot);
    const fullDist = toCam.length();
    if (fullDist > 0.2) {
      camRaycaster.set(pivot, toCam.divideScalar(fullDist));
      camRaycaster.far = fullDist;
      const hits = camRaycaster.intersectObjects(world.cameraColliders, false);
      if (hits.length > 0 && hits[0].distance < fullDist) {
        const safeDist = Math.max(0.95, hits[0].distance - 0.45);
        outPos.copy(pivot).addScaledVector(camRaycaster.ray.direction, safeDist);
        if (outPos.y < 0.55) outPos.y = 0.55;
      }
    }
  }

  outLook.set(
    pivot.x + fwdX * 48,
    pivot.y + fwdY * 48,
    pivot.z + fwdZ * 48,
  );
}

/**
 * 超广角跟随视角：与正后方 TPS 共享同一套 tps.yaw / tps.pitch 朝向。
 * 锁鼠时 360° 丝滑绕角色旋转且上下调节瞄准距离；未锁鼠时支持对称全向鼠标前瞻（无朝北死锁）。
 */
function computeFollowCameraVectors(outPos, outLook) {
  const sinY = Math.sin(tps.yaw);
  const cosY = Math.cos(tps.yaw);
  const fx = sinY;
  const fz = cosY;
  const rx = -cosY;
  const rz = sinY;

  const backDist = 20.5;
  const baseHeight = 18.2;

  if (tps.pointerLocked) {
    const pitchNorm = clamp((tps.pitch + 0.62) / 1.14, 0, 1);
    const lookForward = 4.0 + pitchNorm * 22.0;
    const camHeight = clamp(baseHeight - tps.pitch * 4.5, 13.5, 22.5);
    outPos.set(
      player.pos.x - fx * backDist,
      camHeight,
      player.pos.z - fz * backDist,
    );
    outLook.set(
      player.pos.x + fx * lookForward,
      1.4,
      player.pos.z + fz * lookForward,
    );
  } else {
    // 未锁鼠模式：使用屏幕空间光标对称前瞻（无论在地图北端还是南端，向任意方向瞄准都顺滑）
    const panRight = clamp(mouse.ndc.x, -1, 1) * 8.5;
    const panForward = clamp(mouse.ndc.y, -1, 1) * 8.5;
    outPos.set(
      player.pos.x - fx * backDist + rx * panRight * 0.45 + fx * panForward * 0.45,
      baseHeight,
      player.pos.z - fz * backDist + rz * panRight * 0.45 + fz * panForward * 0.45,
    );
    outLook.set(
      player.pos.x + rx * panRight * 0.85 + fx * (3.0 + panForward * 0.85),
      1.4,
      player.pos.z + rz * panRight * 0.85 + fz * (3.0 + panForward * 0.85),
    );
  }
}

function updateCamera(dt) {
  if (state.phase === 'menu') {
    player.setOpacity?.(1);
    const t = performance.now() / 1000;
    camera.position.set(Math.sin(t * 0.08) * 38, 28 + Math.sin(t * 0.12) * 3, 52 + Math.cos(t * 0.08) * 10);
    camera.lookAt(0, 3.2, -4);
    if (Math.abs(camera.fov - 52) > 0.05) {
      camera.fov = 52;
      camera.updateProjectionMatrix();
    }
    return;
  }

  if (state.cameraMode === 'shoulder') {
    const adsNow = isAdsActive();
    const adsCfg = getActiveAdsConfig();
    if (adsNow && adsCfg) tps.adsMode = adsCfg.mode;
    const adsTarget = adsNow ? 1 : 0;
    tps.adsBlend += (adsTarget - tps.adsBlend) * (1 - Math.exp(-dt * 14));
    if (!adsNow && tps.adsBlend < 0.005) {
      tps.adsBlend = 0;
      tps.adsMode = null;
    }

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();
    computeTpsCameraVectors(desiredPos, desiredLook);

    const smoothPos = 1 - Math.exp(-dt * 20);
    camera.position.lerp(desiredPos, smoothPos);
    camTarget.lerp(desiredLook, 1 - Math.exp(-dt * 24));

    const dashBoost = player.dashTime > 0 ? 4.5 : 0;
    const baseFov = 60 + dashBoost;
    const adsFov = adsCfg?.fov ?? (tps.adsMode === 'scope' ? 26 : 38);
    const targetFov = baseFov + (adsFov - baseFov) * tps.adsBlend;
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 12));
      camera.updateProjectionMatrix();
    }

    // 开镜人物透明度渐隐（方案 A：狙击镜全隐，全息镜半透）
    if (tps.adsBlend > 0.02) {
      const mode = adsCfg?.mode || tps.adsMode;
      if (mode === 'scope') {
        player.setOpacity?.(tps.adsBlend > 0.45 ? 0 : clamp(1 - tps.adsBlend * 1.8, 0, 1));
      } else {
        player.setOpacity?.(clamp(1 - tps.adsBlend * 0.65, 0.35, 1));
      }
    } else {
      player.setOpacity?.(1);
    }
  } else {
    player.setOpacity?.(1);
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();
    computeFollowCameraVectors(desiredPos, desiredLook);

    const smoothPos = 1 - Math.exp(-dt * 12);
    const smoothLook = 1 - Math.exp(-dt * 15);
    camera.position.lerp(desiredPos, smoothPos);
    camTarget.lerp(desiredLook, smoothLook);

    const targetFov = 56 + (player.dashTime > 0 ? 3.5 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 8));
      camera.updateProjectionMatrix();
    }
  }

  if (state.shake > 0) {
    const k = state.cameraMode === 'shoulder' ? 0.65 : 1.5;
    camera.position.x += (Math.random() - 0.5) * state.shake * k;
    camera.position.y += (Math.random() - 0.5) * state.shake * k * 0.7;
    camera.position.z += (Math.random() - 0.5) * state.shake * k;
  }
  camera.lookAt(camTarget);
}

function snapCamera() {
  player.setOpacity?.(1);
  if (state.cameraMode === 'shoulder') {
    tps.adsBlend = 0;
    tps.adsMode = null;
    computeTpsCameraVectors(camera.position, camTarget);
    camera.fov = 60;
  } else {
    computeFollowCameraVectors(camera.position, camTarget);
    camera.fov = 56;
  }
  camera.updateProjectionMatrix();
  camera.lookAt(camTarget);
}

function updateEnemyLabelScales() {
  if (!enemies.length) return;
  const viewportH = renderer.domElement.clientHeight || window.innerHeight || 900;
  const fovFactor = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);

  for (const e of enemies) {
    if (!e.alive) continue;
    const groupScale = e.group.scale.y || 1;
    const dist = Math.max(1.5, camera.position.distanceTo(tmpVec.set(e.pos.x, e.height + 1.2, e.pos.z)));

    const namePx = e.isBoss ? 54 : e.elite ? 38 : e.bounty ? 34 : 28;
    const nameWorld = (namePx * fovFactor * dist) / viewportH;
    const nameK = Math.min(1, nameWorld / Math.max(0.001, e.nameTagBaseHeight * groupScale));
    e.nameTag.scale.set(e.nameTagBaseWidth * nameK, e.nameTagBaseHeight * nameK, 1);

    if (e.bar.sprite.visible) {
      const barPx = e.isBoss ? 120 : e.elite ? 80 : 64;
      const barWorld = (barPx * fovFactor * dist) / viewportH;
      const barK = Math.min(1, barWorld / Math.max(0.001, e.barBaseWidth * groupScale));
      e.bar.sprite.scale.set(e.barBaseWidth * barK, e.barBaseHeight * barK, 1);
    }
  }
}

function toggleCamera() {
  if (state.phase !== 'playing' || state.paused) return;
  const prevMode = state.cameraMode;
  const nextMode = prevMode === 'shoulder' ? 'follow' : 'shoulder';

  // 双向实时同步朝向：绝不保留上一次切走前的旧视角状态
  if (prevMode === 'follow' && !tps.pointerLocked && player.facing.lengthSq() > 0.01) {
    tps.yaw = Math.atan2(player.facing.x, player.facing.z);
    tps.pitch = -0.06;
  } else if (prevMode === 'shoulder' && !tps.pointerLocked) {
    mouse.ndc.set(0, 0);
  }

  state.cameraMode = nextMode;
  tps.ads = false;
  tps.adsMode = null;
  if (nextMode === 'follow') {
    player.setOpacity?.(1);
  }
  // 保持当前锁鼠状态不断开，双视角平滑无缝过渡
  audio.play('camera');
  syncHud();
}

// ============================================================
// HUD 与动态战术准星同步
// ============================================================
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
  dom.weaponCoreCount.textContent = `${p.weaponCores}`;
  dom.beaconCount.textContent = `${p.beacon}`;

  dom.equipArm.classList.toggle('owned', p.equipment.arm);
  dom.equipChest.classList.toggle('owned', p.equipment.chest);
  dom.equipLeg.classList.toggle('owned', p.equipment.leg);

  dom.hudStats.classList.toggle('low-hp', p.hp / p.maxHp < 0.3);
  dom.hudStats.classList.toggle('expanded', state.statsExpanded);
  if (dom.statsToggleBtn) {
    dom.statsToggleBtn.textContent = state.statsExpanded ? '收起 ▴' : '详情 ▾';
  }
  if (dom.minimapWrap) {
    dom.minimapWrap.classList.toggle('minimized', state.minimapMinimized);
  }
  if (dom.minimapToggleBtn) {
    dom.minimapToggleBtn.textContent = state.minimapMinimized ? '+' : '−';
  }
  if (dom.controlsHint) {
    dom.controlsHint.classList.toggle('minimized', state.controlsMinimized);
  }

  dom.cameraModeLabel.textContent = state.cameraMode === 'shoulder' ? '正后方 TPS' : '超广角跟随';
  dom.soundBtn.textContent = audio.muted ? '🔇' : '🔊';

  // 武器栏
  const primary = WEAPONS[p.weapons.primary];
  const secondary = WEAPONS[p.weapons.secondary];
  dom.weaponPrimaryName.textContent = primary?.name || '—';
  dom.weaponSecondaryName.textContent = secondary?.name || '—';
  dom.weaponPrimaryAmmo.textContent = formatAmmo(p.weapons.primary);
  dom.weaponSecondaryAmmo.textContent = formatAmmo(p.weapons.secondary);
  dom.weaponPrimary.classList.toggle('active', p.weapons.activeSlot === 'primary');
  dom.weaponSecondary.classList.toggle('active', p.weapons.activeSlot === 'secondary');
  dom.weaponMelee.classList.toggle('active', p.weapons.activeSlot === 'melee');
  dom.weaponMeleeLabel.textContent = p.weapons.activeSlot === 'melee' ? '左键拳击' : '收起';

  const activeId = getActiveGunId();
  const activeWeapon = activeId ? WEAPONS[activeId] : null;
  const adsNow = isAdsActive();
  const adsCfg = adsNow ? getActiveAdsConfig() : null;

  let status = '';
  if (p.reloadTimer > 0) {
    status = `换弹中 ${p.reloadTimer.toFixed(1)}s`;
  } else if (p.weapons.activeSlot === 'melee') {
    status = '左键拳击 · 三连击';
  } else if (adsNow && adsCfg?.mode === 'scope') {
    status = '光学狙击镜 · 蓄力+35% +22%伤';
  } else if (adsNow && adsCfg?.mode === 'holo') {
    status = '全息瞄准 · 零散布 +12%伤';
  } else if (activeWeapon?.fireMode === 'charge') {
    status = p.charging
      ? `蓄力 ${Math.round((p.chargeTime / activeWeapon.chargeTime) * 100)}%`
      : '按住左键蓄力 · 松开射击';
  }
  dom.weaponStatus.textContent = status;

  if (dom.scopeChargeText) {
    if (activeWeapon?.fireMode === 'charge') {
      const pct = p.charging ? Math.round(clamp(p.chargeTime / activeWeapon.chargeTime, 0, 1) * 100) : 0;
      if (pct >= 100) dom.scopeChargeText.textContent = '已满蓄 · 松开射击';
      else if (pct > 0) dom.scopeChargeText.textContent = `蓄力 ${pct}%`;
      else dom.scopeChargeText.textContent = '按住左键蓄力';
    } else {
      dom.scopeChargeText.textContent = '按住左键蓄力';
    }
  }

  dom.dashSkill.classList.toggle('ready', p.dashCooldown <= 0);
  dom.dashCd.textContent = p.dashCooldown > 0 ? `${p.dashCooldown.toFixed(1)}s` : '就绪';

  const allEquipped = p.equipment.arm && p.equipment.chest && p.equipment.leg;
  dom.ultSkill.classList.toggle('locked', !allEquipped);
  dom.ultSkill.classList.toggle('ready', allEquipped && p.ultimateCooldown <= 0);
  dom.ultCd.textContent = !allEquipped
    ? '未解锁'
    : p.ultimateCooldown > 0 ? `${p.ultimateCooldown.toFixed(1)}s` : '就绪';

  const bossVisible = Boolean(boss && boss.alive && boss.active);
  dom.bossBar.classList.toggle('hidden', !bossVisible);
  if (bossVisible) {
    dom.bossName.textContent = boss.name;
    dom.bossFill.style.width = `${clamp(boss.hp / boss.maxHp, 0, 1) * 100}%`;
    dom.bossPhase.textContent = `阶段 ${boss.phase} / 3`;
    dom.bossBar.dataset.phase = `${boss.phase}`;

    const hasShield = boss.maxShield > 0 && boss.shield > 0;
    if (dom.bossShieldRow) dom.bossShieldRow.classList.toggle('hidden', !hasShield);
    if (dom.bossShieldFill) {
      dom.bossShieldFill.style.width = `${hasShield ? clamp(boss.shield / boss.maxShield, 0, 1) * 100 : 0}%`;
    }

    if (dom.bossStatusBadge) {
      dom.bossStatusBadge.classList.remove('stunned', 'shielded');
      if (boss.stunTimer > 0) {
        dom.bossStatusBadge.classList.remove('hidden');
        dom.bossStatusBadge.classList.add('stunned');
        dom.bossStatusBadge.textContent = `⚡ 过载瘫痪 ${boss.stunTimer.toFixed(1)}s · 易伤 +35%`;
      } else if (hasShield) {
        dom.bossStatusBadge.classList.remove('hidden');
        dom.bossStatusBadge.classList.add('shielded');
        dom.bossStatusBadge.textContent = `力场护盾 ${Math.ceil(boss.shield)} / ${boss.maxShield}`;
      } else if (boss.action === 'laser_windup' || boss.action === 'lasering') {
        dom.bossStatusBadge.classList.remove('hidden');
        dom.bossStatusBadge.textContent = '⚠ 矩阵激光横扫 · 寻找掩体！';
      } else if (boss.action === 'charge_windup' || boss.action === 'charging') {
        dom.bossStatusBadge.classList.remove('hidden');
        dom.bossStatusBadge.textContent = '⚠ 推进器冲锋 · 引诱撞柱！';
      } else {
        dom.bossStatusBadge.classList.add('hidden');
      }
    }
  }

  const showPrompt = state.phase === 'playing' && !state.paused && state.nearBase;
  dom.prompt.classList.toggle('hidden', !showPrompt);

  dom.hurt.style.opacity = `${(p.hitFlash * 0.55).toFixed(2)}`;

  if (state.phase === 'dead') {
    dom.deathCount.textContent = Math.max(0, state.respawnTimer).toFixed(1);
  }

  const isPlaying = state.phase === 'playing' && !state.paused;
  const isTps = state.cameraMode === 'shoulder';

  document.body.classList.toggle('playing', isPlaying);
  document.body.classList.toggle('pointer-locked', isPlaying && tps.pointerLocked);
  document.body.classList.toggle('ads', adsNow);
  document.body.classList.toggle('ads-holo', Boolean(adsNow && adsCfg?.mode === 'holo'));
  document.body.classList.toggle('ads-scope', Boolean(adsNow && adsCfg?.mode === 'scope'));

  if (dom.lockHint) {
    dom.lockHint.textContent = '点击画面锁定准星 · 360° 视角转向 · 步枪/磁轨右键开镜 · Esc 释放鼠标';
    const showLockHint = isPlaying && !tps.pointerLocked;
    dom.lockHint.classList.toggle('hidden', !showLockHint);
  }

  // 动态战术准星更新
  const ch = dom.crosshair;
  if (ch) {
    ch.classList.toggle('tps', isTps || tps.pointerLocked);
    ch.classList.toggle('ads', adsNow);
    ch.classList.toggle('target-enemy', tps.aimingEnemy);

    const isReloading = p.reloadTimer > 0;
    const isCharging = p.charging && Boolean(activeWeapon?.fireMode === 'charge');
    ch.classList.toggle('reloading', isReloading);
    ch.classList.toggle('charging', isCharging);

    if (dom.chRingFill) {
      let progress = 0;
      if (isReloading && p.reloadWeapon) {
        progress = clamp(1 - p.reloadTimer / weaponReloadTime(p.reloadWeapon), 0, 1);
      } else if (isCharging) {
        progress = clamp(p.chargeTime / activeWeapon.chargeTime, 0, 1);
      }
      dom.chRingFill.style.strokeDashoffset = `${(CH_RING_CIRCUMFERENCE * (1 - progress)).toFixed(1)}`;
    }

    const baseSpread = adsNow ? 4 : (activeId === 'shotgun' ? 14 : 8);
    const moveSpread = tps.isMoving ? (adsNow ? 1.8 : 4.5) : 0;
    const totalSpread = clamp(baseSpread + moveSpread + tps.recoilSpread, 3.5, 28);
    ch.style.setProperty('--spread', `${totalSpread.toFixed(1)}px`);

    const showHit = tps.hitMarkerTimer > 0;
    ch.classList.toggle('hit', showHit && !tps.hitMarkerKill);
    ch.classList.toggle('hit-kill', showHit && tps.hitMarkerKill);
  }
}

function formatAmmo(id) {
  const p = player;
  if (p.reloadWeapon === id && p.reloadTimer > 0) {
    return `换弹 ${p.reloadTimer.toFixed(1)}s`;
  }
  return `${p.weapons.ammo[id] ?? 0} / ${WEAPON_DEFAULTS.magSize}`;
}

function updateMapViews() {
  if (state.phase === 'menu') return;
  const data = {
    player,
    enemies,
    crates: world.crates,
    spawners: world.spawners,
  };
  drawMap(dom.minimap, data, false);
  if (state.mapOpen) drawMap(dom.bigMap, data, true);
}

// ============================================================
// 交互与遮罩
// ============================================================
function openShop() {
  if (state.phase !== 'playing' || state.shopOpen || state.mapOpen) return;
  state.shopOpen = true;
  exitPointerLockSafe();
  keys.clear();
  mouse.down = false;
  mouse.rightDown = false;
  tps.ads = false;
  cancelCharge();
  renderShop();
  dom.shop.classList.remove('hidden');
}

function closeShop() {
  state.shopOpen = false;
  keys.clear();
  dom.shop.classList.add('hidden');
  requestPointerLockSafe();
}

function openMap() {
  if (state.phase !== 'playing' || state.shopOpen || state.mapOpen) return;
  state.mapOpen = true;
  exitPointerLockSafe();
  keys.clear();
  mouse.down = false;
  mouse.rightDown = false;
  tps.ads = false;
  cancelCharge();
  renderBountyList();
  dom.mapOverlay.classList.remove('hidden');
}

function closeMap() {
  state.mapOpen = false;
  dom.mapOverlay.classList.add('hidden');
  requestPointerLockSafe();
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
    <span>武器核心 <b>${player.weaponCores}</b></span>
    <span>首领核心 <b>${player.bossCores}</b></span>
  `;

  dom.shopTabs.querySelectorAll('button[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.shopTab);
  });

  dom.shopList.innerHTML = '';

  if (state.shopTab === 'gear') {
    dom.healBtn.classList.remove('hidden');
    dom.shopHint.textContent = '集齐臂甲 / 胸甲 / 腿甲后解锁「龙息弹」（Q）。';
    dom.healBtn.textContent = `修复 ${ECONOMY.healAmount} 生命 · ${ECONOMY.healCost} 晶体`;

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
    dom.healBtn.disabled = player.hp >= player.maxHp || player.crystals < ECONOMY.healCost;
  } else {
    dom.healBtn.classList.add('hidden');
    dom.shopHint.textContent = '解锁需要武器核心；升级消耗晶体。1 主武器 · 2 副武器 · 4 收枪拳击。';

    for (const [id, w] of Object.entries(WEAPONS)) {
      const owned = Boolean(player.weapons.owned[id]);
      const lvl = weaponLevel(id);
      const equipped = (w.slot === 'primary' ? player.weapons.primary : player.weapons.secondary) === id;
      const unlockOk = player.crystals >= ECONOMY.weaponUnlockCost && player.weaponCores >= 1;
      const upgradeCost = ECONOMY.weaponUpgradeCosts[lvl] || 0;
      const upgradeOk = owned && lvl < ECONOMY.weaponMaxLevel && player.crystals >= upgradeCost;
      const buttons = [];

      if (!owned) {
        buttons.push(`<button class="btn buy" data-action="unlock" data-weapon="${id}" ${unlockOk ? '' : 'disabled'}>解锁 · ${ECONOMY.weaponUnlockCost} 晶体 + 1 核心</button>`);
      } else {
        if (!equipped) buttons.push(`<button class="btn buy" data-action="equip" data-weapon="${id}">装备</button>`);
        if (lvl < ECONOMY.weaponMaxLevel) {
          buttons.push(`<button class="btn buy" data-action="upgrade" data-weapon="${id}" ${upgradeOk ? '' : 'disabled'}>升级 Lv.${lvl + 1} · ${upgradeCost} 晶体</button>`);
        } else {
          buttons.push('<span class="shop-tag">已满级</span>');
        }
      }

      const hex = `#${w.color.toString(16).padStart(6, '0')}`;
      const slotLabel = w.slot === 'primary' ? '主武器' : '副武器';
      const damage = w.damage * (1 + ECONOMY.weaponDamagePerLevel * (lvl - 1));
      const extraTags = [];
      if (w.ads?.label) extraTags.push(`<span class="shop-tag">${w.ads.label}</span>`);
      if ((w.shieldMult || 1) >= 2) extraTags.push('<span class="shop-tag">破盾 ×2</span>');
      const row = document.createElement('div');
      row.className = `shop-item${equipped && owned ? ' owned' : ''}`;
      row.innerHTML = `
        <div class="shop-icon" style="background: radial-gradient(circle at 35% 30%, #ffffff, ${hex} 45%, #0d2233)"></div>
        <div class="shop-info">
          <div class="shop-name">${w.name}<span class="shop-level">Lv.${lvl}</span>${equipped && owned ? ' <span class="shop-tag">已装备</span>' : ''}${extraTags.length ? ` ${extraTags.join(' ')}` : ''}</div>
          <div class="shop-desc">${slotLabel} · ${w.desc}<br>弹夹 ${WEAPON_DEFAULTS.magSize} · 伤害倍率 ×${damage.toFixed(2)}</div>
        </div>
        <div class="shop-buttons">${buttons.join('')}</div>
      `;
      dom.shopList.appendChild(row);
    }

    dom.shopList.querySelectorAll('button[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => weaponAction(btn.dataset.action, btn.dataset.weapon));
    });
  }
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
  audio.play('shop_buy');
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
  if (player.crystals < ECONOMY.healCost || player.hp >= player.maxHp) return;
  player.crystals -= ECONOMY.healCost;
  const before = player.hp;
  player.hp = Math.min(player.maxHp, player.hp + ECONOMY.healAmount);
  const healed = Math.round(player.hp - before);
  audio.play('shop_heal');
  showToast(`基质修复：生命 +${healed}`, 1200);
  spawnFloatText(
    `+${healed}`,
    new THREE.Vector3(player.pos.x, 3, player.pos.z),
    '#7dffb2',
  );
  renderShop();
  syncHud();
}

function renderBountyList() {
  const items = SPAWNS.filter((s) => s.bounty).map((s) => {
    const typeName = s.type === 'boss' ? 'Boss' : ENEMY_TYPES[s.type]?.name || s.type;
    const typeLabel = s.elite ? `精英${typeName}` : typeName;
    let reward;
    if (s.type === 'boss') reward = '200 晶体 + 首领核心';
    else if (s.elite) reward = '100 晶体 + 外骨骼蓝图 + 武器核心';
    else reward = '50 晶体';
    const done = state.bountyClaimed.has(s.name);
    return `<div class="bounty-item${done ? ' done' : ''}">
      <span class="bounty-name">${s.name}<small>${typeLabel}</small></span>
      <span class="bounty-reward">${done ? '已领取' : reward}</span>
    </div>`;
  });
  dom.bountyList.innerHTML = items.join('');
}

// ============================================================
// 击杀“掉”字、浮动文字与提示
// ============================================================
function showKillPopup(rank) {
  const tier = KILL_FEEDBACK[rank] || KILL_FEEDBACK[1];
  const el = dom.killPop;
  el.style.setProperty('--pop-size', tier.size);
  el.style.setProperty('--pop-ms', `${tier.duration}ms`);
  el.style.setProperty('--pop-color', tier.color);
  el.style.setProperty('--pop-glow', tier.glow);
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(killPopTimer);
  killPopTimer = setTimeout(() => el.classList.remove('show'), tier.duration + 120);
}

function spawnFloatText(text, worldPos, color = '#ffffff', big = false) {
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

function updateMetaDisplay() {
  const meta = loadMeta();
  dom.bestGrade.textContent = meta.bestGrade || '—';
  dom.bestTime.textContent = meta.bestTime == null ? '—' : formatTime(meta.bestTime);
  const parts = [];
  if (meta.nextCrystals) parts.push(`${meta.nextCrystals} 晶体`);
  if (meta.nextCores) parts.push(`${meta.nextCores} 武器核心`);
  dom.nextSupply.textContent = parts.length ? parts.join(' + ') : '无';
}

// ============================================================
// 输入（经典 PC TPS：Pointer Lock + 分化右键开镜 + C 切视角 + Tab/H 折叠 HUD）
// ============================================================
function setupInput() {
  document.addEventListener('pointerlockchange', () => {
    tps.pointerLocked = document.pointerLockElement === renderer.domElement;
    if (!tps.pointerLocked) {
      tps.ads = false;
      mouse.rightDown = false;
    }
    syncHud();
  });

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === 'Tab' && state.phase === 'playing') {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (state.phase === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
      startGame();
      return;
    }

    keys.add(e.code);

    if (e.code === 'KeyE') handleInteractKey();
    else if (e.code === 'KeyM') toggleMap();
    else if (e.code === 'KeyQ') tryUltimate();
    else if (e.code === 'Space') tryDash();
    else if (e.code === 'KeyC') toggleCamera();
    else if (e.code === 'Tab' && state.phase === 'playing' && !state.paused) {
      state.statsExpanded = !state.statsExpanded;
      audio.play('ui');
      syncHud();
    } else if (e.code === 'KeyH' && state.phase === 'playing' && !state.paused) {
      state.controlsMinimized = !state.controlsMinimized;
      audio.play('ui');
      syncHud();
    } else if (e.code === 'KeyR') startReload();
    else if (e.code === 'Digit1' || e.code === 'Numpad1') switchWeaponSlot('primary');
    else if (e.code === 'Digit2' || e.code === 'Numpad2') switchWeaponSlot('secondary');
    else if (e.code === 'Digit4' || e.code === 'Numpad4') toggleMelee();
    else if (e.code === 'Escape') {
      if (state.shopOpen) closeShop();
      else if (state.mapOpen) closeMap();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('mousemove', (e) => {
    if (state.phase === 'playing' && !state.paused && tps.pointerLocked) {
      const adsNow = isAdsActive();
      const adsCfg = adsNow ? getActiveAdsConfig() : null;
      const sensMult = adsCfg ? (adsCfg.mode === 'scope' ? 0.42 : 0.62) : 1.0;
      const sens = tps.sensitivity * sensMult;
      tps.yaw -= (e.movementX || 0) * sens;
      tps.pitch = clamp(tps.pitch - (e.movementY || 0) * sens, -0.62, 0.52);
      return;
    }

    mouse.ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    if (state.cameraMode !== 'shoulder' && !tps.pointerLocked) {
      dom.crosshair.style.left = `${e.clientX}px`;
      dom.crosshair.style.top = `${e.clientY}px`;
    }
  });

  renderer.domElement.addEventListener('mousedown', (e) => {
    audio.unlock();
    if (state.phase === 'playing' && !state.paused && !tps.pointerLocked) {
      requestPointerLockSafe();
    }
    if (e.button === 0) {
      mouse.down = true;
    } else if (e.button === 2) {
      mouse.rightDown = true;
      const adsCfg = getActiveAdsConfig();
      if (state.phase === 'playing' && !state.paused && state.cameraMode === 'shoulder' && adsCfg) {
        if (!tps.ads) {
          audio.play(adsCfg.mode === 'scope' ? 'scope_in' : 'ads_in');
        }
        tps.ads = true;
        tps.adsMode = adsCfg.mode;
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
      mouse.down = false;
    } else if (e.button === 2) {
      mouse.rightDown = false;
      if (tps.ads) {
        audio.play(tps.adsMode === 'scope' ? 'scope_out' : 'ads_out');
      }
      tps.ads = false;
    }
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
    mouse.rightDown = false;
    tps.ads = false;
    cancelCharge();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      keys.clear();
      mouse.down = false;
      mouse.rightDown = false;
      tps.ads = false;
      cancelCharge();
    }
  });
}

// ============================================================
// UI 事件绑定
// ============================================================
function setupUI() {
  dom.startBtn.addEventListener('click', () => {
    audio.unlock();
    startGame();
  });
  dom.shopClose.addEventListener('click', closeShop);
  dom.mapClose.addEventListener('click', closeMap);
  dom.healBtn.addEventListener('click', healAtBase);
  document.querySelectorAll('.restart-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      startGame();
    });
  });

  dom.minimap.addEventListener('click', () => {
    if (state.phase === 'playing') openMap();
  });

  dom.statsToggleBtn?.addEventListener('click', () => {
    state.statsExpanded = !state.statsExpanded;
    audio.play('ui');
    syncHud();
  });

  dom.minimapToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.minimapMinimized = !state.minimapMinimized;
    audio.play('ui');
    syncHud();
  });

  dom.controlsToggleBtn?.addEventListener('click', () => {
    state.controlsMinimized = !state.controlsMinimized;
    audio.play('ui');
    syncHud();
  });

  dom.shopTabs.querySelectorAll('button[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.shopTab = btn.dataset.tab;
      audio.play('ui');
      renderShop();
    });
  });

  dom.soundBtn.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    dom.soundBtn.textContent = muted ? '🔇' : '🔊';
    if (!muted) audio.play('ui');
  });

  dom.clearMetaBtn.addEventListener('click', () => {
    clearMeta();
    updateMetaDisplay();
    audio.play('ui');
    showToast('本地存档已清除。', 1600);
  });
}

// 调试入口：供自动化测试 / 答辩现场检查状态使用
window.__MATRIX_HUNT__ = {
  get state() { return state; },
  get tps() { return tps; },
  get player() { return player; },
  get enemies() { return enemies; },
  get boss() { return boss; },
  get world() { return world; },
  get camera() { return camera; },
  get projectiles() { return projectiles; },
  get pickups() { return pickups; },
  get audio() { return audio; },
  debug: {
    damagePlayer: (n) => damagePlayer(n, '测试'),
    teleport: (x, z) => { player.pos.set(x, 0, z); },
    setCameraAngles: (yaw, pitch = -0.06) => { tps.yaw = yaw; tps.pitch = pitch; },
    setAds: (on) => {
      const want = Boolean(on);
      const adsCfg = getActiveAdsConfig();
      if (want && adsCfg) {
        tps.ads = true;
        tps.adsMode = adsCfg.mode;
      } else {
        tps.ads = false;
      }
      syncHud();
    },
    damageEnemy: (index, n, shieldMult = 1) => {
      const e = enemies[index];
      if (e) damageEnemy(e, n, '测试', shieldMult);
    },
    triggerBossShield: (hp) => {
      if (!boss || !boss.alive) return;
      const sh = hp || (ENEMY_TYPES.boss.shieldHp && ENEMY_TYPES.boss.shieldHp[Math.max(1, boss.phase - 1)]) || 520;
      boss.shield = sh;
      boss.maxShield = sh;
      boss.active = true;
      audio.play('boss_shield_up');
      syncHud();
    },
    triggerBossCharge: () => {
      if (!boss || !boss.alive) return;
      boss.active = true;
      const dx = player.pos.x - boss.pos.x;
      const dz = player.pos.z - boss.pos.z;
      const d = Math.max(0.001, Math.hypot(dx, dz));
      startBossCharge(boss, dx, dz, d);
    },
    triggerBossLaser: () => {
      if (!boss || !boss.alive) return;
      boss.active = true;
      const dx = player.pos.x - boss.pos.x;
      const dz = player.pos.z - boss.pos.z;
      startBossLaser(boss, dx, dz);
    },
    setBossPhase: (phase) => {
      if (!boss || !boss.alive) return;
      const p = clamp(Math.round(phase), 1, 3);
      boss.active = true;
      if (p > boss.phase) {
        boss.phase = p;
        onBossPhase(boss);
      } else {
        boss.phase = p;
      }
      syncHud();
    },
    addResources: (crystals, blueprints, weaponCores = 0, bossCores = 0) => {
      player.crystals += crystals;
      player.blueprints += blueprints;
      player.weaponCores += weaponCores;
      player.bossCores += bossCores;
    },
    equipWeapon: (id) => equipWeapon(id),
    switchWeapon: (slot) => switchWeaponSlot(slot),
    cancelCharge: () => cancelCharge(),
    spawnFromCage: (idx) => {
      const cage = world.spawners[idx];
      if (!cage) return null;
      if (cage.enemy && cage.enemy.alive) killEnemy(cage.enemy);
      spawnFromCage(cage);
      return {
        spawnCount: cage.spawnCount,
        nextCooldown: getCageCooldown(cage),
        enemy: cage.enemy ? {
          name: cage.enemy.name,
          hp: cage.enemy.maxHp,
          atk: cage.enemy.atk,
          def: cage.enemy.def,
          crystals: cage.enemy.crystals,
          xp: cage.enemy.xp,
          tier: cage.enemy.spawnTier,
        } : null,
      };
    },
    clearAllEnemies: () => {
      for (const e of enemies) if (e.alive) killEnemy(e);
    },
  },
};
