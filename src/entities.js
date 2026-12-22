import * as THREE from 'three';
import {
  PLAYER_BASE, LEVEL, EQUIPMENT, ENEMY_TYPES, WEAPONS, WEAPON_DEFAULTS,
} from './config.js';
import { makeHealthBar, makeLabelSprite } from './helpers.js';

/** 每局开局时的武器状态：默认拥有脉冲步枪 + 追踪手枪，其余武器需在基地解锁 */
function makeWeaponState() {
  const ids = Object.keys(WEAPONS);
  return {
    owned: Object.fromEntries(ids.map((id) => [id, Boolean(WEAPONS[id].startOwned)])),
    levels: Object.fromEntries(ids.map((id) => [id, 1])),
    ammo: Object.fromEntries(ids.map((id) => [id, WEAPON_DEFAULTS.magSize])),
    primary: WEAPON_DEFAULTS.primary,
    secondary: WEAPON_DEFAULTS.secondary,
    activeSlot: 'primary',
    lastGunSlot: 'primary',
  };
}

// ---------- 通用材质与工具 ----------
function bodyMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.25, ...opts });
}

function glowMat(color, intensity = 1.2) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, roughness: 0.35, metalness: 0.4,
  });
}

function setShadows(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
}

function addBox(group, w, h, d, x, y, z, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  group.add(mesh);
  return mesh;
}

// ============================================================
// 玩家
// ============================================================
export function createPlayer(scene) {
  const group = new THREE.Group();
  const suit = bodyMat(0x0f2236);
  const armor = bodyMat(0x1d3b5c);
  const skin = bodyMat(0xd8a67e, { roughness: 0.8, metalness: 0 });
  const visor = glowMat(0x57c7ff, 1.6);
  const armGlow = glowMat(EQUIPMENT.arm.color, 1.0);
  const chestGlow = glowMat(EQUIPMENT.chest.color, 1.0);
  const legGlow = glowMat(EQUIPMENT.leg.color, 1.0);

  // 双腿与靴子
  for (const sx of [-0.3, 0.3]) {
    addBox(group, 0.42, 1.0, 0.46, sx, 0.55, 0, suit);
    addBox(group, 0.52, 0.22, 0.62, sx, 0.11, 0.06, armor);
  }

  // 躯干、肩甲、背包
  addBox(group, 1.05, 1.15, 0.68, 0, 1.6, 0, armor);
  addBox(group, 0.85, 0.9, 0.36, 0, 1.65, -0.52, suit);
  for (const sx of [-0.62, 0.62]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), armor);
    pad.position.set(sx, 2.08, 0);
    group.add(pad);
  }

  // 头部、头盔与面罩
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), skin);
  head.position.y = 2.42;
  group.add(head);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    suit,
  );
  helmet.position.y = 2.45;
  group.add(helmet);
  addBox(group, 0.62, 0.14, 0.08, 0, 2.44, 0.37, visor);

  // 手臂与步枪
  for (const sx of [-0.72, 0.72]) {
    addBox(group, 0.3, 0.95, 0.32, sx, 1.65, 0, suit);
  }
  const weaponGroup = new THREE.Group();
  addBox(weaponGroup, 0.2, 0.2, 1.2, 0.76, 1.5, 0.5, suit);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), visor);
  muzzle.position.set(0.76, 1.5, 1.12);
  weaponGroup.add(muzzle);
  group.add(weaponGroup);

  // 三件外骨骼的外观（默认隐藏，装备后显示）
  const chestArmor = addBox(group, 1.18, 0.85, 0.82, 0, 1.72, 0, chestGlow);
  chestArmor.visible = false;
  const armArmors = [];
  for (const sx of [-0.72, 0.72]) {
    const m = addBox(group, 0.42, 0.58, 0.42, sx, 1.76, 0, armGlow);
    m.visible = false;
    armArmors.push(m);
  }
  const legArmors = [];
  for (const sx of [-0.3, 0.3]) {
    const m = addBox(group, 0.52, 0.55, 0.54, sx, 0.72, 0, legGlow);
    m.visible = false;
    legArmors.push(m);
  }

  // 脚下光环
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x57c7ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.18, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);

  group.position.set(0, 0, 48);
  scene.add(group);
  setShadows(group);

  const player = {
    name: '回收员·岚',
    group,
    pos: group.position,
    base: { ...PLAYER_BASE },
    level: 1,
    xp: 0,
    hp: PLAYER_BASE.maxHp,
    maxHp: PLAYER_BASE.maxHp,
    atk: PLAYER_BASE.atk,
    def: PLAYER_BASE.def,
    speed: PLAYER_BASE.speed,
    crystals: 0,
    blueprints: 0,
    weaponCores: 0,
    bossCores: 0,
    equipment: { arm: false, chest: false, leg: false },
    weapons: makeWeaponState(),
    reloadTimer: 0,
    reloadWeapon: null,
    charging: false,
    chargeTime: 0,
    punchCooldown: 0,
    punchCombo: 0,
    punchTimer: 0,
    beacon: 1,
    alive: true,
    invuln: 0,
    fireCooldown: 0,
    ultimateCooldown: 0,
    dashCooldown: 0,
    dashTime: 0,
    dashSpeed: 19,
    dashDir: new THREE.Vector3(),
    facing: new THREE.Vector3(0, 0, -1),
    hitFlash: 0,
    trailTimer: 0,
    parts: { chestArmor, armArmors, legArmors, ring, weapon: weaponGroup, muzzle },
  };

  /** 升到下一级所需经验 */
  player.xpToNext = function xpToNext() {
    return LEVEL.xpBase + (this.level - 1) * LEVEL.xpStep;
  };

  /** 根据等级与装备重算属性；上限提高时同步补足生命 */
  player.recompute = function recompute() {
    const lvl = this.level - 1;
    const oldMax = this.maxHp;
    this.maxHp = this.base.maxHp
      + lvl * LEVEL.hp
      + (this.equipment.chest ? 40 : 0);
    this.atk = this.base.atk
      + lvl * LEVEL.atk
      + (this.equipment.arm ? 12 : 0);
    this.def = this.base.def
      + lvl * LEVEL.def
      + (this.equipment.chest ? 8 : 0);
    this.speed = this.base.speed + (this.equipment.leg ? EQUIPMENT.leg.speed : 0);
    if (this.maxHp > oldMax) this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - oldMax));
    this.hp = Math.min(this.hp, this.maxHp);
  };

  /** 装备外观：三件外骨骼分别点亮不同部位；集齐后光环变为橙色 */
  player.setEquipmentVisuals = function setEquipmentVisuals() {
    this.parts.chestArmor.visible = this.equipment.chest;
    this.parts.armArmors.forEach((m) => { m.visible = this.equipment.arm; });
    this.parts.legArmors.forEach((m) => { m.visible = this.equipment.leg; });
    const all = this.equipment.arm && this.equipment.chest && this.equipment.leg;
    this.parts.ring.material.color.set(all ? 0xffa63d : 0x57c7ff);
  };

  /** 一局开始时恢复初始状态 */
  player.reset = function reset() {
    this.level = 1;
    this.xp = 0;
    this.crystals = 0;
    this.blueprints = 0;
    this.weaponCores = 0;
    this.bossCores = 0;
    this.equipment = { arm: false, chest: false, leg: false };
    this.weapons = makeWeaponState();
    this.reloadTimer = 0;
    this.reloadWeapon = null;
    this.charging = false;
    this.chargeTime = 0;
    this.punchCooldown = 0;
    this.punchCombo = 0;
    this.punchTimer = 0;
    this.beacon = 1;
    this.alive = true;
    this.invuln = 0;
    this.fireCooldown = 0;
    this.ultimateCooldown = 0;
    this.dashCooldown = 0;
    this.dashTime = 0;
    this.hitFlash = 0;
    this.trailTimer = 0;
    this.maxHp = this.base.maxHp;
    this.atk = this.base.atk;
    this.def = this.base.def;
    this.speed = this.base.speed;
    this.hp = this.maxHp;
    this.pos.set(0, 0, 48);
    this.facing.set(0, 0, -1);
    this.group.rotation.y = Math.PI;
    this.parts.weapon.visible = true;
    this.setEquipmentVisuals();
  };

  /** 切换收枪/持枪时显示或隐藏步枪模型 */
  player.setWeaponVisual = function setWeaponVisual() {
    this.parts.weapon.visible = this.weapons.activeSlot !== 'melee';
  };

  return player;
}

// ============================================================
// 敌人模型
// ============================================================
function buildScavenger(group) {
  const rust = bodyMat(0x8b5a3c, { roughness: 0.9, metalness: 0.1 });
  const dark = bodyMat(0x3f2a20, { roughness: 0.95 });
  const eye = glowMat(0xff5c3d, 2.0);

  for (const sx of [-0.35, 0.35]) {
    addBox(group, 0.35, 0.7, 0.4, sx, 0.4, 0, dark);
    addBox(group, 0.42, 0.18, 0.52, sx, 0.1, 0.06, rust);
  }
  addBox(group, 1.0, 1.0, 0.7, 0, 1.25, 0, rust);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), dark);
  head.position.set(0, 1.95, 0.15);
  group.add(head);
  for (const sx of [-0.12, 0.12]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eye);
    e.position.set(sx, 1.98, 0.43);
    group.add(e);
  }
  for (const sx of [-0.66, 0.66]) {
    addBox(group, 0.28, 0.75, 0.28, sx, 1.3, 0.05, dark, [0, 0, sx > 0 ? -0.25 : 0.25]);
  }
  // 粗糙的棍棒
  const club = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 1.15, 8), dark);
  club.position.set(0.74, 1.15, 0.4);
  club.rotation.x = Math.PI / 2;
  group.add(club);
}

function buildGuard(group) {
  const metal = bodyMat(0x3b3f6f, { metalness: 0.55, roughness: 0.45 });
  const dark = bodyMat(0x1c2038, { metalness: 0.5, roughness: 0.5 });
  const glow = glowMat(0x8d7bff, 1.5);

  for (const sx of [-0.32, 0.32]) {
    addBox(group, 0.4, 0.9, 0.45, sx, 0.5, 0, dark);
  }
  addBox(group, 1.1, 1.3, 0.75, 0, 1.65, 0, metal);
  addBox(group, 0.55, 0.5, 0.55, 0, 2.5, 0, metal);
  addBox(group, 0.42, 0.1, 0.08, 0, 2.52, 0.31, glow);
  for (const sx of [-0.75, 0.75]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), metal);
    pad.position.set(sx, 2.08, 0);
    group.add(pad);
    addBox(group, 0.3, 0.9, 0.35, sx, 1.6, 0, dark);
  }
  // 护盾
  addBox(group, 0.16, 1.35, 0.95, -0.98, 1.65, 0.3, glow);
  // 能量枪
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.25, 8), dark);
  gun.position.set(0.8, 1.5, 0.55);
  gun.rotation.x = Math.PI / 2;
  group.add(gun);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), glow);
  tip.position.set(0.8, 1.5, 1.22);
  group.add(tip);
}

function buildHound(group) {
  const hide = bodyMat(0x7a2626, { roughness: 0.85 });
  const dark = bodyMat(0x2a1414, { roughness: 0.9 });
  const glow = glowMat(0xff5c4d, 2.0);

  addBox(group, 1.35, 0.7, 0.7, 0, 0.95, 0, hide);
  addBox(group, 0.62, 0.52, 0.55, 0, 1.05, 0.72, dark);
  addBox(group, 0.32, 0.24, 0.34, 0, 0.98, 1.08, dark);
  for (const sx of [-0.45, 0.45]) {
    for (const sz of [-0.25, 0.25]) {
      addBox(group, 0.22, 0.55, 0.22, sx, 0.3, sz, dark);
    }
  }
  for (const sx of [-0.17, 0.17]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), glow);
    e.position.set(sx, 1.1, 1.0);
    group.add(e);
  }
  // 背刺
  for (const sz of [-0.2, 0.08, 0.36]) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6), dark);
    spike.position.set(0, 1.42, sz);
    group.add(spike);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 6), dark);
  tail.position.set(0, 1.15, -0.62);
  tail.rotation.x = -0.7;
  group.add(tail);
}

function buildBoss(group) {
  const armor = bodyMat(0x51406e, { metalness: 0.55, roughness: 0.45 });
  const dark = bodyMat(0x2b203b, { metalness: 0.55, roughness: 0.5 });
  const red = glowMat(0xff3b4e, 2.4);

  for (const sx of [-1.1, 1.1]) {
    addBox(group, 1.2, 2.0, 1.3, sx, 1.0, 0, dark);
    addBox(group, 1.35, 0.35, 1.45, sx, 0.18, 0.08, armor);
  }
  addBox(group, 3.4, 2.8, 2.2, 0, 3.4, 0, armor);
  // 胸口与肩部的红色能量条，增强轮廓识别
  addBox(group, 2.2, 0.12, 0.1, 0, 4.25, 1.12, red);
  addBox(group, 2.8, 0.1, 0.12, 0, 2.3, 1.12, red);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.68, 16, 12), red);
  core.position.set(0, 3.6, 1.18);
  group.add(core);
  const coreLight = new THREE.PointLight(0xff4d6d, 30, 14, 2);
  coreLight.position.set(0, 3.8, 2.2);
  group.add(coreLight);

  for (const sx of [-2.35, 2.35]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), armor);
    shoulder.position.set(sx, 4.5, 0);
    group.add(shoulder);
    addBox(group, 1.0, 2.5, 1.0, sx * 1.32, 3.0, 0, dark);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 10), armor);
    fist.position.set(sx * 1.32, 1.6, 0.15);
    group.add(fist);
    // 肩部尖刺
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.1, 8), dark);
    spike.position.set(sx, 5.55, 0);
    group.add(spike);
  }
  addBox(group, 1.4, 1.2, 1.3, 0, 5.35, 0, armor);
  addBox(group, 0.95, 0.18, 0.09, 0, 5.4, 0.67, red);
  // 背部推进器
  for (const sx of [-1.0, 1.0]) {
    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.5, 1.4, 10), dark);
    thruster.position.set(sx, 4.6, -1.35);
    group.add(thruster);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 10), red);
    flame.position.set(sx, 3.6, -1.35);
    flame.rotation.x = Math.PI;
    group.add(flame);
  }
}

/** 根据出生点数据创建一个敌人对象（模型 + 数值 + 血条） */
export function createEnemy(scene, spawn) {
  const def = ENEMY_TYPES[spawn.type];
  if (!def) throw new Error(`未知敌人类型：${spawn.type}`);

  const isBoss = spawn.type === 'boss';
  const elite = Boolean(spawn.elite) && !isBoss;
  const bounty = Boolean(spawn.bounty);
  const rank = isBoss ? 4 : elite ? 3 : bounty ? 2 : 1;
  const scale = isBoss ? 0.95 : elite ? 1.32 : 1;
  const enemyName = spawn.name || def.name;

  const group = new THREE.Group();
  if (spawn.type === 'scavenger') buildScavenger(group);
  else if (spawn.type === 'guard') buildGuard(group);
  else if (spawn.type === 'hound') buildHound(group);
  else buildBoss(group);

  setShadows(group);

  // 头顶专属称呼：颜色/高度按普通、悬赏、精英、Boss 分档
  const nameStyles = {
    1: { color: '#e8f7ff', border: 'rgba(127,201,255,0.55)', height: 0.85 },
    2: { color: '#fff2b3', border: 'rgba(255,209,102,0.78)', height: 0.95 },
    3: { color: '#ffe4b0', border: 'rgba(255,176,102,0.85)', height: 1.02 },
    4: { color: '#ffdbe0', border: 'rgba(255,77,109,0.88)', height: 1.45 },
  };
  const nameStyle = nameStyles[rank];
  const nameTag = makeLabelSprite(enemyName, {
    height: nameStyle.height,
    border: nameStyle.border,
    color: nameStyle.color,
    fontSize: rank === 4 ? 60 : 48,
    paddingX: 20,
    paddingY: 8,
    background: 'rgba(5,14,24,0.78)',
  });
  nameTag.position.set(0, def.height + (isBoss ? 1.85 : elite ? 1.5 : 1.15), 0);
  group.add(nameTag);

  // 血条（Boss 同时显示在顶部 HUD，这里隐藏 3D 血条）
  const bar = makeHealthBar(isBoss ? 4.4 : elite ? 2.4 : 1.7, isBoss ? 0.32 : 0.2);
  bar.sprite.position.set(0, def.height + 0.75, 0);
  bar.sprite.visible = !isBoss;
  group.add(bar.sprite);

  group.position.set(spawn.x, 0, spawn.z);
  group.scale.setScalar(scale);
  if (isBoss) group.rotation.y = 0;
  scene.add(group);

  // 悬赏目标（固定命名怪）比普通副本略强；Boss 不额外乘算
  const bountyHp = bounty && !isBoss ? 1.2 : 1;
  const bountyAtk = bounty && !isBoss ? 1.12 : 1;
  const bountyXp = bounty && !isBoss ? 1.4 : 1;
  const bountyCrystals = bounty && !isBoss ? 1.5 : 1;
  const hp = Math.round(def.hp * (elite ? 2.2 : 1) * bountyHp);
  const enemy = {
    key: spawn.type,
    type: spawn.type,
    name: enemyName,
    isBoss,
    elite,
    bounty,
    rank,
    group,
    pos: group.position,
    home: { x: spawn.x, z: spawn.z },
    hp,
    maxHp: hp,
    atk: Math.round(def.atk * (elite ? 1.35 : 1) * bountyAtk),
    def: def.def + (elite ? 2 : 0),
    speed: def.speed,
    radius: def.radius * (elite ? 1.2 : 1),
    xp: Math.round(def.xp * (elite ? 2.2 : 1) * bountyXp),
    crystals: Math.round(def.crystals * (elite ? 2.2 : 1) * bountyCrystals),
    aggroRange: def.aggroRange,
    attackRange: def.attackRange,
    attackCooldown: def.attackCooldown,
    preferredRange: def.preferredRange || 0,
    ranged: Boolean(def.ranged),
    dasher: Boolean(def.dasher),
    dashMultiplier: def.dashMultiplier || 1,
    leaper: Boolean(def.leaper),
    leapMultiplier: def.leapMultiplier || 1,
    leapCooldown: def.leapCooldown || 4,
    leapDuration: def.leapDuration || 0.4,
    burst: Boolean(def.burst),
    burstCount: def.burstCount || 3,
    burstSpread: def.burstSpread || 0.2,
    burstCooldown: def.burstCooldown || 5.5,
    enrage: Boolean(def.enrage),
    enrageThreshold: def.enrageThreshold || 0.4,
    enrageSpeed: def.enrageSpeed || 1.3,
    enrageCooldown: def.enrageCooldown || 0.8,
    height: def.height,
    baseScale: scale,
    bar,
    barBaseWidth: bar.sprite.scale.x,
    barBaseHeight: bar.sprite.scale.y,
    nameTag,
    nameTagBaseWidth: nameTag.scale.x,
    nameTagBaseHeight: nameTag.scale.y,
    attackTimer: isBoss ? 2.2 : 0.6 + Math.random() * 0.9,
    dashTimer: 1.2 + Math.random() * 1.8,
    dashTime: 0,
    dashing: false,
    leapTimer: 1.5 + Math.random() * 1.5,
    leaping: false,
    leapTime: 0,
    burstTimer: isBoss ? 5 : 2.5 + Math.random() * 2.0,
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    aggro: false,
    active: false,
    phase: 1,
    hitFlash: 0,
    burnTime: 0,
    burnDps: 0,
    burnTick: 0,
    slowTime: 0,
    slowFactor: 1,
    enraged: false,
    alive: true,
    cage: spawn.cage || null,
  };
  bar.set(1);
  return enemy;
}

// ============================================================
// 子弹与掉落物
// ============================================================
export function createProjectileMesh(scene, color, radius, ultimate = false) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 14, 12),
    new THREE.MeshBasicMaterial({ color }),
  );
  group.add(core);

  if (ultimate) {
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.8, 14, 12),
      new THREE.MeshBasicMaterial({
        color: 0xffd08a, transparent: true, opacity: 0.35, depthWrite: false,
      }),
    );
    group.add(halo);
    const light = new THREE.PointLight(color, 18, 14, 2);
    group.add(light);
  }

  scene.add(group);
  return group;
}

export function createPickupMesh(scene, type) {
  const group = new THREE.Group();
  let haloColor = 0x7fe9ff;

  if (type === 'crystal') {
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: 0x7fe9ff, emissive: 0x1b9fff, emissiveIntensity: 1.6,
        roughness: 0.2, metalness: 0.4,
      }),
    );
    crystal.position.y = 1.0;
    group.add(crystal);
    haloColor = 0x7fe9ff;
  } else if (type === 'core') {
    // 武器核心：紫色二十面体，解锁武器用
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.4, 0),
      new THREE.MeshStandardMaterial({
        color: 0xd8b4ff, emissive: 0x8b3dff, emissiveIntensity: 1.8,
        roughness: 0.2, metalness: 0.5,
      }),
    );
    core.position.y = 1.05;
    group.add(core);
    haloColor = 0xd8b4ff;
  } else if (type === 'boss') {
    // 首领核心：Boss 掉落的红色球体
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 18, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffd0d5, emissive: 0xff3b4e, emissiveIntensity: 2.2,
        roughness: 0.15, metalness: 0.45,
      }),
    );
    orb.position.y = 1.08;
    group.add(orb);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.05, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xff8a99, transparent: true, opacity: 0.8 }),
    );
    ring.position.y = 1.08;
    ring.rotation.x = Math.PI / 3;
    group.add(ring);
    haloColor = 0xff8a99;
  } else {
    // 外骨骼蓝图：一块发光的芯片
    const chip = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.14, 0.9),
      new THREE.MeshStandardMaterial({
        color: 0xffd166, emissive: 0xc98a1a, emissiveIntensity: 1.4,
        roughness: 0.3, metalness: 0.35,
      }),
    );
    chip.position.y = 1.0;
    chip.rotation.y = Math.PI / 4;
    group.add(chip);
    haloColor = 0xffd166;
  }

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(type === 'blueprint' ? 0.62 : 0.5, type === 'blueprint' ? 0.78 : 0.66, 28),
    new THREE.MeshBasicMaterial({
      color: haloColor, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;
  group.add(halo);

  scene.add(group);
  return group;
}
