// ============================================================
// 《矩阵追猎：零号协议》—— v2 数值与关卡配置
// 课程项目一「游戏设计与开发」的单关卡 3D 可玩原型
// 所有数值集中在文件内，方便按 PPT 的「数值系统」要求查看与调整。
// ============================================================

export const GAME_TITLE = '矩阵追猎：零号协议';

/** 故事链：起因 → 发展 → 转折 → 结局（对应 PPT 第 6 页「设计文档」） */
export const STORY = {
  subtitle: '单关卡 · 3D 可玩 · 严格对照《三项综合大作业》游戏板块',
  intro: [
    ['起因', '智慧能源实验基地的「矩阵核心」失控，动力外骨骼「零号」劫持了能源，回收小队失联。'],
    ['发展', '回收员岚携带一枚召回信标进入禁区，在基地、刷怪笼与废墟之间搜集晶体、蓝图与武器核心。'],
    ['转折', '零号与矩阵核心融合，普通武器难以击穿装甲；只有集齐三件外骨骼，并升级主副武器，才能正面击败它。'],
    ['结局', '击败重装机甲并回收核心，禁区恢复供电。每一次重试都可以选择不同路线、不同武器与装备顺序。'],
  ],
  ending: '矩阵核心回收成功。重装机甲「零号」停止运转，禁区重新接入电网。',
};

/** 玩家基础属性；升级与装备会在基础值上叠加 */
export const PLAYER_BASE = { maxHp: 120, atk: 20, def: 4, speed: 6.2 };

/** 升级成长：每升一级的增量；升到下一级所需经验 = xpBase + (level-1)*xpStep */
export const LEVEL = { hp: 20, atk: 3, def: 1, xpBase: 60, xpStep: 30 };

/** 战斗与操作参数（dash/龙息弹仍由外骨骼解锁） */
export const COMBAT = {
  dashTime: 0.18,             // 基础冲刺持续时间
  dashSpeed: 19,              // 基础冲刺速度
  dashCooldown: 2.6,          // 基础冲刺冷却
  ultimateCooldown: 10,       // 龙息弹冷却
  ultimateAtkMultiplier: 2.2, // 龙息弹攻击倍率
  ultimateRadius: 7,          // 龙息弹爆炸半径
  ultimateBurnSeconds: 4,     // 灼烧持续时间
  ultBurnDpsRatio: 0.18,      // 灼烧每秒伤害 = 攻击 * 该比例（最低 4）
  playerRadius: 0.75,
  playerRespawnInvuln: 3.5,
  baseInteractRadius: 5.6,
  crateOpenRadius: 2.8,
  pickupMagnetRadius: 7,
  pickupCollectRadius: 2.1,
  // 旧版字段保留用于兼容（新武器系统不再使用）
  basicCooldown: 0.28,
  projectileSpeed: 40,
  projectileLife: 1.5,
};

/** 经济与升级 */
export const ECONOMY = {
  exoCost: 200,
  healCost: 80,
  healAmount: 40,
  weaponUnlockCost: 250,
  weaponMaxLevel: 5,
  // 从当前等级升到下一级所需晶体：索引 = 当前等级
  weaponUpgradeCosts: [0, 120, 180, 260, 360],
  weaponDamagePerLevel: 0.18,
  weaponReloadPerLevel: 0.04,
  // 首杀悬赏额外奖励（精英/首领的基础掉落另算）
  bounty: {
    normal: { crystals: 50 },
    elite: { crystals: 100, blueprints: 1 },
    boss: { crystals: 200, bossCores: 1 },
  },
  // 每击杀一个精英守卫都掉落 1 个武器核心（固定精英与刷怪笼精英均可）
  eliteCoreDrop: 1,
  // 评价 S/A 给下一局初始补给
  gradeSupply: {
    S: { crystals: 150, weaponCores: 1 },
    A: { crystals: 80, weaponCores: 0 },
    B: { crystals: 0, weaponCores: 0 },
    C: { crystals: 0, weaponCores: 0 },
  },
};

/** 三件外骨骼：每件 200 纳米晶体 + 1 张蓝图；对应 PPT「至少 3 件可获取或可穿戴装备」 */
export const EQUIPMENT = {
  arm: {
    name: '外骨骼臂甲', short: '臂甲', cost: ECONOMY.exoCost,
    desc: '攻击 +12；普通攻击/拳击附带更强击退（重拳模块）。',
    stat: '攻击 +12 · 攻击击退',
    color: 0xffa63d,
  },
  chest: {
    name: '外骨骼胸甲', short: '胸甲', cost: ECONOMY.exoCost,
    desc: '防御 +8、生命上限 +40（满载模块）。',
    stat: '防御 +8 · 生命上限 +40',
    color: 0x57c7ff,
  },
  leg: {
    name: '外骨骼腿甲', short: '腿甲', cost: ECONOMY.exoCost,
    desc: '速度 +2.4；冲刺更快、冷却更短（突刺模块）。',
    stat: '速度 +2.4 · 冲刺强化',
    color: 0x7dffb2,
    speed: 2.4,
    dashSpeed: 23,
    dashCooldown: 1.6,
  },
};

/**
 * 武器配置（主武器 3 把、副武器 2 把、近战拳击 1 种）。
 * 所有远程武器共用 41 发弹夹、备弹无限、打空自动换弹。
 */
export const WEAPONS = {
  pulse: {
    name: '脉冲步枪', short: '脉冲', slot: 'primary',
    desc: '自动连射，均衡稳妥的默认主武器。',
    color: 0x6fe8ff, fireMode: 'auto', damage: 0.85, cooldown: 0.12,
    speed: 44, radius: 0.32, life: 1.6, pierce: 0, knockback: 0,
    reloadTime: 1.1, startOwned: true, sfx: 'shoot_pulse',
  },
  rail: {
    name: '磁轨炮', short: '磁轨', slot: 'primary',
    desc: '按住左键蓄力、松开后发射；高伤害且可穿透 3 个目标。',
    color: 0xc38bff, fireMode: 'charge', damage: 2.7, cooldown: 0.5,
    chargeTime: 0.85, speed: 62, radius: 0.42, life: 1.8, pierce: 3, knockback: 1.2,
    reloadTime: 1.9, startOwned: false, sfx: 'shoot_rail',
  },
  shotgun: {
    name: '等离子霰弹', short: '霰弹', slot: 'primary',
    desc: '一次喷射 5 发扇形弹丸，近距离爆发并击退敌人。',
    color: 0xffb067, fireMode: 'auto', damage: 0.42, cooldown: 0.55,
    speed: 38, radius: 0.28, life: 0.6, pellets: 5, spread: 0.22, knockback: 1.2,
    reloadTime: 1.5, startOwned: false, sfx: 'shoot_shotgun',
  },
  tracker: {
    name: '追踪手枪', short: '追踪', slot: 'secondary',
    desc: '自动追踪最近的敌人，单发伤害较低但命中稳定。',
    color: 0x7dffb2, fireMode: 'auto', damage: 0.7, cooldown: 0.22,
    speed: 34, radius: 0.3, life: 2.2, homing: 5.5,
    reloadTime: 1.0, startOwned: true, sfx: 'shoot_tracker',
  },
  frost: {
    name: '冰霜发射器', short: '冰霜', slot: 'secondary',
    desc: '命中后让敌人减速，适合控制精英与 Boss 的进攻节奏。',
    color: 0x8fe8ff, fireMode: 'auto', damage: 0.42, cooldown: 0.32,
    speed: 32, radius: 0.5, life: 1.6, slow: 0.45, slowDuration: 2.5,
    reloadTime: 1.3, startOwned: false, sfx: 'shoot_frost',
  },
};

export const WEAPON_DEFAULTS = {
  primary: 'pulse',
  secondary: 'tracker',
  owned: ['pulse', 'tracker'],
  magSize: 41,
};

/** 收枪后的近战拳击（三连击） */
export const MELEE = {
  name: '拳击', key: '4', range: 2.8, arcDot: 0.15,
  cooldown: 0.34, resetTime: 1.0,
  combos: [
    { mult: 1.0, knockback: 1.0 },
    { mult: 1.15, knockback: 1.2 },
    { mult: 1.7, knockback: 2.4 },
  ],
  armBonus: 1.15,
};

/** 敌人配置（3 种普通怪 + 1 个 Boss），v2 整体加强 */
export const ENEMY_TYPES = {
  scavenger: {
    name: '拾荒者', hp: 140, atk: 14, def: 3, speed: 3.8,
    radius: 0.78, attackRange: 2.2, attackCooldown: 1.15,
    aggroRange: 28, xp: 40, crystals: 45, height: 2.2, color: 0x9c6b4a,
    leaper: true, leapMultiplier: 2.6, leapCooldown: 4.5, leapDuration: 0.42,
    behavior: '近战追击，周期性突进。',
  },
  guard: {
    name: '矩阵守卫', hp: 190, atk: 12, def: 5, speed: 2.6,
    radius: 0.88, attackRange: 18, attackCooldown: 1.9,
    aggroRange: 30, xp: 55, crystals: 60, height: 2.5, color: 0x7d6bff,
    ranged: true, preferredRange: 9.5, projectileSpeed: 15,
    burst: true, burstCooldown: 5.5, burstCount: 3, burstSpread: 0.2,
    behavior: '远程压制，周期性发射三连散射。',
  },
  hound: {
    name: '猎犬', hp: 130, atk: 16, def: 2, speed: 5.0,
    radius: 0.82, attackRange: 2.1, attackCooldown: 1.0,
    aggroRange: 28, xp: 45, crystals: 50, height: 1.4, color: 0xc94b4b,
    dasher: true, dashMultiplier: 3.0,
    enrage: true, enrageThreshold: 0.4, enrageSpeed: 1.35, enrageCooldown: 0.8,
    behavior: '高速突进，低血量时进入狂暴。',
  },
  boss: {
    name: '重装机甲·零号', hp: 1600, atk: 28, def: 10, speed: 2.8,
    radius: 2.2, attackRange: 8.5, attackCooldown: 2.3,
    aggroRange: 34, xp: 300, crystals: 400, height: 6.2, color: 0xff4d6d,
    behavior: '三阶段 Boss：震荡范围攻击 + 扇形/环形弹幕。',
  },
};

/**
 * 固定出生的命名怪物，同时也是悬赏目标。
 * 刷怪笼的复制体也使用这些名字，但只有固定目标首杀才结算悬赏。
 */
export const SPAWNS = [
  { type: 'scavenger', x: 8, z: 36, name: '白子轩', bounty: true },
  { type: 'scavenger', x: -8, z: 26, name: '潘纪儒', bounty: true },
  { type: 'scavenger', x: 5, z: 14, name: '夜枭', bounty: true },
  { type: 'guard', x: 10, z: 4, name: '铁砧', bounty: true },
  { type: 'guard', x: -30, z: 18, name: '北辰', bounty: true },
  { type: 'hound', x: -28, z: 30, name: '赤牙', bounty: true },
  { type: 'hound', x: -36, z: 9, name: '追风', bounty: true },
  { type: 'hound', x: 24, z: 20, name: '黑豆', bounty: true },
  { type: 'guard', x: 34, z: 10, elite: true, name: '矩阵裁决者', bounty: true },
  { type: 'boss', x: 0, z: -48, name: '重装机甲·零号', bounty: true },
];

/**
 * 刷怪笼：西侧小怪区 3 个笼子，东侧精英区 1 个笼子。
 * names 为该笼子循环使用的专属称呼；刷出来的怪没有悬赏资格。
 */
export const SPAWNERS = [
  { id: 'small-scavenger', area: 'small', type: 'scavenger', x: -39, z: 5, spawnX: -36, spawnZ: 6, cooldown: 10, label: '拾荒者笼', names: ['白子轩', '潘纪儒', '夜枭'] },
  { id: 'small-guard', area: 'small', type: 'guard', x: -38, z: 14, spawnX: -35, spawnZ: 13, cooldown: 12, label: '矩阵守卫笼', names: ['铁砧', '北辰'] },
  { id: 'small-hound', area: 'small', type: 'hound', x: -29, z: 17, spawnX: -31, spawnZ: 14, cooldown: 10, label: '猎犬笼', names: ['赤牙', '追风', '黑豆'] },
  { id: 'elite-guard', area: 'elite', type: 'guard', elite: true, x: 40, z: 6, spawnX: 36, spawnZ: 8, cooldown: 30, label: '精英守卫笼', names: ['矩阵裁决者'] },
];

export const SPAWNER_RULES = {
  activateRadius: 42,
  initialDelay: 2.0,
  smallAreaMaxAlive: 3,
  eliteAreaMaxAlive: 1,
};

/** 地图区域（同时用于 3D 地面标记与 2D 小地图） */
export const ZONES = {
  entrance: { x: 0, z: 48, r: 6, color: '#3ddc97', label: '入口 · 部署点', short: '入口' },
  base: { x: 0, z: 0, r: 5.5, color: '#57c7ff', label: '矩阵基站', short: '基站' },
  hot: { x: 34, z: 10, r: 10, color: '#ff8a3d', label: '精英刷怪区 · 武器核心', short: '精英区' },
  side: { x: -34, z: 10, r: 8, color: '#8f7dff', label: '小怪刷怪区 · 晶体', short: '小怪区' },
  boss: { x: 0, z: -48, r: 16, color: '#ff4d6d', label: 'Boss 区 · 重装机甲', short: 'Boss' },
  airdrop: { x: 18, z: -22, r: 5, color: '#ffd166', label: '矩阵空投', short: '空投' },
};

/** 路线（同时用于 3D 虚线与 2D 小地图） */
export const ROUTES = [
  { name: '主路线', short: '主线', color: '#57c7ff', points: [[0, 48], [0, 0], [0, -36]] },
  { name: '西侧支线', short: '西支线', color: '#8f7dff', points: [[0, 20], [-30, 20], [-34, 15]] },
  { name: '东侧支线', short: '东支线', color: '#ffb067', points: [[0, 20], [30, 20], [34, 15]] },
  { name: '空投支线', short: '空投线', color: '#ffd166', points: [[0, -10], [18, -22]] },
];

/** 蓝图/补给箱：每个 80 晶体 + 1 蓝图；空投额外给 1 个武器核心 */
export const CRATES = [
  { id: 'hot', x: 34, z: 15, name: '热区蓝图箱', airdrop: false, crystals: 80, blueprints: 1, weaponCores: 0 },
  { id: 'west', x: -34, z: 15, name: '西侧补给箱', airdrop: false, crystals: 80, blueprints: 1, weaponCores: 0 },
  { id: 'air', x: 18, z: -22, name: '矩阵空投', airdrop: true, crystals: 80, blueprints: 1, weaponCores: 1 },
];

/** 场地边界与 Boss 场地 */
export const ARENA = {
  halfSize: 60,
  bounds: 57,
  bossZoneMinZ: -36,
  bossHome: { x: 0, z: -48 },
  bossArena: { minX: -27, maxX: 27, minZ: -56, maxZ: -39 },
};

/** 关键场景物（3D 模型用的障碍物/掩体），同时生成碰撞盒 */
export const OBSTACLES = [
  { x: -18, z: 34, w: 4, d: 4, h: 2.4, color: 0x13283d },
  { x: 18, z: 38, w: 5, d: 3, h: 2.2, color: 0x17324a },
  { x: -16, z: 8, w: 3, d: 5, h: 2.6, color: 0x13283d },
  { x: 14, z: -2, w: 4, d: 4, h: 2.2, color: 0x1c3349 },
  { x: -12, z: -22, w: 4, d: 6, h: 2.4, color: 0x13283d },
  { x: 26, z: -12, w: 3, d: 5, h: 2.2, color: 0x17324a },
  { x: -36, z: 36, w: 4, d: 4, h: 2.4, color: 0x1c3349 },
  { x: 38, z: 28, w: 4, d: 4, h: 2.4, color: 0x13283d },
  { x: -26, z: 2, w: 3, d: 6, h: 2.0, color: 0x17324a },
  { x: 44, z: 20, w: 3, d: 5, h: 2.2, color: 0x13283d },
  { x: -8, z: -32, w: 2.5, d: 4, h: 2.2, color: 0x1c3349 },
  { x: 10, z: -29, w: 3, d: 3, h: 2.0, color: 0x17324a },
  { x: 28, z: 2, w: 3, d: 3, h: 2.0, color: 0x13283d },
  { x: -44, z: 24, w: 3, d: 4, h: 2.2, color: 0x17324a },
].map((o) => ({ ...o }));

/** Boss 场地四根立柱 */
export const BOSS_PILLARS = [
  { x: -16, z: -40, w: 2.2, d: 2.2, h: 4.6 },
  { x: 16, z: -40, w: 2.2, d: 2.2, h: 4.6 },
  { x: -16, z: -56, w: 2.2, d: 2.2, h: 4.6 },
  { x: 16, z: -56, w: 2.2, d: 2.2, h: 4.6 },
].map((o) => ({ ...o, color: 0x3a1c2a }));

/** 击杀“掉”字：按怪物等级分档 */
export const KILL_FEEDBACK = {
  1: { size: '6vmin', duration: 350, color: '#e8f7ff', glow: 'rgba(127,233,255,0.65)', shake: 0.1 },
  2: { size: '7.5vmin', duration: 450, color: '#ffe066', glow: 'rgba(255,209,102,0.75)', shake: 0.16 },
  3: { size: '9vmin', duration: 600, color: '#ffb85c', glow: 'rgba(255,150,70,0.8)', shake: 0.25 },
  4: { size: '13vmin', duration: 900, color: '#ff7a85', glow: 'rgba(255,77,109,0.9)', shake: 0.45 },
};

/** 评价系统：每局结算时按用时、累计受伤、最高连杀计算 S/A/B/C */
export const EVALUATION = {
  time: [
    { max: 600, score: 40 },
    { max: 840, score: 30 },
    { max: 1080, score: 20 },
    { max: Infinity, score: 10 },
  ],
  damage: [
    { max: 0.10, score: 30 },
    { max: 0.30, score: 20 },
    { max: 0.60, score: 10 },
    { max: Infinity, score: 0 },
  ],
  combo: [
    { min: 10, score: 30 },
    { min: 6, score: 20 },
    { min: 3, score: 10 },
    { min: 0, score: 0 },
  ],
  grades: [
    { min: 85, grade: 'S' },
    { min: 65, grade: 'A' },
    { min: 45, grade: 'B' },
    { min: 0, grade: 'C' },
  ],
};
