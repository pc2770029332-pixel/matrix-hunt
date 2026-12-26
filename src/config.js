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
    ['起因', '智慧能源实验基地的「矩阵核心」失控，重装机甲「高健」劫持了能源，回收小队失联。'],
    ['发展', '回收员少羽携带一枚召回信标进入禁区，在基地、刷怪笼与废墟之间搜集晶体、蓝图与武器核心。'],
    ['转折', '高健与矩阵核心融合，普通武器难以击穿装甲；只有集齐三件外骨骼，并升级主副武器，才能正面击败它。'],
    ['结局', '击败高健并回收核心，禁区恢复供电。每一次重试都可以选择不同路线、不同武器与装备顺序。'],
  ],
  ending: '矩阵核心回收成功。重装机甲「高健」停止运转，禁区重新接入电网。',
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
  ultimateShieldMult: 2.0,    // 龙息弹对 Boss 护盾破盾倍率
  playerRadius: 0.88,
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
  healAmount: 65,
  weaponUnlockCost: 250,
  weaponMaxLevel: 5,
  // 从当前等级升到下一级所需晶体：索引 = 当前等级
  weaponUpgradeCosts: [0, 120, 180, 260, 360],
  weaponDamagePerLevel: 0.12,
  weaponReloadPerLevel: 0.04,
  // 首杀悬赏额外奖励（精英/首领的基础掉落另算）
  bounty: {
    normal: { crystals: 75 },
    elite: { crystals: 150, blueprints: 1 },
    boss: { crystals: 260, bossCores: 1 },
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
    atk: 12,
  },
  chest: {
    name: '外骨骼胸甲', short: '胸甲', cost: ECONOMY.exoCost,
    desc: '防御 +8、生命上限 +60（满载模块）。',
    stat: '防御 +8 · 生命上限 +60',
    color: 0x57c7ff,
    def: 8,
    hp: 60,
  },
  leg: {
    name: '外骨骼腿甲', short: '腿甲', cost: ECONOMY.exoCost,
    desc: '速度 +2.4；冲刺更快、冷却更短（突刺模块）。',
    stat: '速度 +2.4 · 冲刺强化',
    color: 0x7dffb2,
    speed: 2.4,
    dashSpeed: 24,
    dashCooldown: 1.4,
  },
};

/**
 * 武器配置（主武器 3 把、副武器 2 把、近战拳击 1 种）。
 * 所有远程武器共用 41 发弹夹、备弹无限、打空自动换弹。
 */
export const WEAPONS = {
  pulse: {
    name: '脉冲步枪', short: '脉冲', slot: 'primary',
    desc: '自动连射，均衡稳妥。右键全息开镜：零散布、低后坐、精准增伤 +12%。',
    color: 0x6fe8ff, fireMode: 'auto', damage: 0.62, cooldown: 0.14,
    speed: 44, radius: 0.32, life: 1.6, pierce: 0, knockback: 0,
    reloadTime: 1.1, startOwned: true, sfx: 'shoot_pulse',
    ads: {
      mode: 'holo', fov: 38, damageMult: 1.12, recoilMult: 0.45,
      spreadMult: 0, fireRateMult: 1.08, label: '全息开镜',
    },
  },
  rail: {
    name: '磁轨炮', short: '磁轨', slot: 'primary',
    desc: '蓄力高伤且穿透 3 目标，对 Boss 护盾 2× 破盾。右键高倍光学狙击镜：蓄力 +35%、伤害 +22%。',
    color: 0xc38bff, fireMode: 'charge', damage: 4.4, cooldown: 0.45,
    chargeTime: 0.70, shieldMult: 2.0, speed: 62, radius: 0.42, life: 1.8, pierce: 3, knockback: 1.2,
    reloadTime: 1.9, startOwned: false, sfx: 'shoot_rail',
    ads: {
      mode: 'scope', fov: 26, damageMult: 1.22, chargeSpeedMult: 1.35,
      recoilMult: 0.55, spreadMult: 0, label: '高倍狙击镜',
    },
  },
  shotgun: {
    name: '等离子霰弹', short: '霰弹', slot: 'primary',
    desc: '一次喷射 6 发扇形弹丸并强击退；近战腰射爆发，无需开镜。',
    color: 0xffb067, fireMode: 'auto', damage: 0.50, cooldown: 0.60,
    speed: 38, radius: 0.28, life: 0.6, pellets: 6, spread: 0.20, knockback: 1.4,
    reloadTime: 1.5, startOwned: false, sfx: 'shoot_shotgun',
    ads: null,
  },
  tracker: {
    name: '追踪手枪', short: '追踪', slot: 'secondary',
    desc: '自动追踪最近敌人，走位拉扯专用副武器；无需开镜。',
    color: 0x7dffb2, fireMode: 'auto', damage: 0.62, cooldown: 0.22,
    speed: 34, radius: 0.3, life: 2.2, homing: 5.5,
    reloadTime: 1.0, startOwned: true, sfx: 'shoot_tracker',
    ads: null,
  },
  frost: {
    name: '冰霜发射器', short: '冰霜', slot: 'secondary',
    desc: '命中减速敌人（对 Boss 效果折减）；腰射控场，无需开镜。',
    color: 0x8fe8ff, fireMode: 'auto', damage: 0.50, cooldown: 0.30,
    speed: 32, radius: 0.5, life: 1.6, slow: 0.45, slowDuration: 2.5,
    bossSlow: 0.75, bossSlowDuration: 1.25,
    reloadTime: 1.3, startOwned: false, sfx: 'shoot_frost',
    ads: null,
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
  shieldMult: 2.0,
};

/** 敌人配置（3 种普通怪 + 1 个 Boss），v2 整体加强 */
export const ENEMY_TYPES = {
  scavenger: {
    name: '拾荒者', hp: 140, atk: 14, def: 3, speed: 3.8,
    radius: 0.86, attackRange: 2.3, attackCooldown: 1.15,
    aggroRange: 32, xp: 45, crystals: 65, height: 2.2, color: 0x9c6b4a,
    leaper: true, leapMultiplier: 2.6, leapCooldown: 4.5, leapDuration: 0.42,
    behavior: '近战追击，周期性突进。',
  },
  guard: {
    name: '矩阵守卫', hp: 190, atk: 12, def: 5, speed: 2.6,
    radius: 0.94, attackRange: 18, attackCooldown: 1.9,
    aggroRange: 34, xp: 62, crystals: 85, height: 2.5, color: 0x7d6bff,
    ranged: true, preferredRange: 9.5, projectileSpeed: 15,
    burst: true, burstCooldown: 5.5, burstCount: 3, burstSpread: 0.2,
    behavior: '远程压制，周期性发射三连散射。',
  },
  hound: {
    name: '猎犬', hp: 130, atk: 16, def: 2, speed: 5.0,
    radius: 0.9, attackRange: 2.2, attackCooldown: 1.0,
    aggroRange: 32, xp: 50, crystals: 72, height: 1.4, color: 0xc94b4b,
    dasher: true, dashMultiplier: 3.0,
    enrage: true, enrageThreshold: 0.4, enrageSpeed: 1.35, enrageCooldown: 0.8,
    behavior: '高速突进，低血量时进入狂暴。',
  },
  boss: {
    name: '高健', hp: 4500, atk: 30, def: 14, speed: 5.4,
    radius: 2.2, attackRange: 9.5, attackCooldown: 1.9,
    aggroRange: 44, xp: 300, crystals: 400, height: 6.2, color: 0xff4d6d,
    projectileSpeed: 22,
    phaseSpeedMult: [1.0, 1.18, 1.32],
    shieldHp: [0, 520, 720],
    shieldCooldown: 22,
    shieldNormalDamageMult: 0.5,
    stunDuration: 2.2,
    stunVulnMult: 1.35,
    chargeSpeed: 24,
    chargeWindup: 0.75,
    chargeDuration: 0.75,
    chargeCooldown: 9.5,
    laserWindup: 1.0,
    laserDuration: 1.6,
    laserSweepAngle: 1.35,
    laserRange: 36,
    laserCooldown: 12.5,
    barrageCooldown: 10.0,
    behavior: '三阶段高机动 Boss：推进器冲锋撞柱破防 + 力场护盾 + 横扫激光 + 导弹轰炸。',
  },
};

/**
 * 固定出生的命名怪物，同时也是悬赏目标。
 * 刷怪笼的复制体也使用这些名字，但只有固定目标首杀才结算悬赏。
 */
export const SPAWNS = [
  { type: 'scavenger', x: 10, z: 46, name: '常恒基', bounty: true },
  { type: 'scavenger', x: -10, z: 34, name: '赤牙', bounty: true },
  { type: 'scavenger', x: 7, z: 18, name: '夜枭', bounty: true },
  { type: 'guard', x: 14, z: 6, name: '潘纪儒', bounty: true },
  { type: 'guard', x: -38, z: 22, name: '北辰', bounty: true },
  { type: 'hound', x: -34, z: 40, name: '白子轩', bounty: true },
  { type: 'hound', x: -48, z: 10, name: '追风', bounty: true },
  { type: 'hound', x: 34, z: 24, name: '黑豆', bounty: true },
  { type: 'guard', x: 46, z: 12, elite: true, name: '彭程 · 矩阵裁决者', bounty: true },
  { type: 'boss', x: 0, z: -59, name: '高健', bounty: true },
];

/**
 * 刷怪笼：西侧小怪区 3 个笼子，东侧精英区 1 个笼子。
 * 前期刷新偏慢，随着刷新次数增加逐步加快并强化血量/攻击/纳米晶体产出，至顶点封顶。
 */
export const SPAWNERS = [
  { id: 'small-scavenger', area: 'small', type: 'scavenger', x: -52, z: 6, spawnX: -48, spawnZ: 8, cooldown: 14, minCooldown: 5.5, cooldownStep: 1.2, label: '拾荒者笼', names: ['常恒基', '赤牙', '夜枭'] },
  { id: 'small-guard', area: 'small', type: 'guard', x: -51, z: 17, spawnX: -47, spawnZ: 16, cooldown: 16, minCooldown: 6.5, cooldownStep: 1.3, label: '矩阵守卫笼', names: ['潘纪儒', '北辰'] },
  { id: 'small-hound', area: 'small', type: 'hound', x: -40, z: 21, spawnX: -43, spawnZ: 17, cooldown: 14, minCooldown: 5.5, cooldownStep: 1.2, label: '猎犬笼', names: ['白子轩', '追风', '黑豆'] },
  { id: 'elite-guard', area: 'elite', type: 'guard', elite: true, x: 53, z: 7, spawnX: 48, spawnZ: 10, cooldown: 36, minCooldown: 16, cooldownStep: 3.0, label: '精英守卫笼', names: ['彭程 · 矩阵裁决者'] },
];

export const SPAWNER_RULES = {
  activateRadius: 52,
  initialDelay: 3.2,
  smallAreaMaxAlive: 3,
  eliteAreaMaxAlive: 1,
  // 随刷怪波次递增的属性强化（第 1 波 tier=0 无加成，最高至 maxTier=6 封顶）
  maxTier: 6,
  hpPerTier: 0.14,       // 顶点 ×1.84
  atkPerTier: 0.10,      // 顶点 ×1.60
  defPerTwoTiers: 1,     // 顶点 +3 防
  crystalPerTier: 0.18,  // 顶点 ×2.08
  xpPerTier: 0.12,       // 顶点 ×1.72
};

/** 地图区域（同时用于 3D 地面标记与 2D 小地图） */
export const ZONES = {
  entrance: { x: 0, z: 62, r: 6.5, color: '#3ddc97', label: '入口 · 部署点', short: '入口' },
  base: { x: 0, z: 0, r: 5.5, color: '#57c7ff', label: '矩阵基站', short: '基站' },
  hot: { x: 46, z: 12, r: 11, color: '#ff8a3d', label: '精英刷怪区 · 武器核心', short: '精英区' },
  side: { x: -46, z: 12, r: 9.5, color: '#8f7dff', label: '小怪刷怪区 · 晶体', short: '小怪区' },
  boss: { x: 0, z: -59, r: 24, color: '#ff4d6d', label: 'Boss 区 · 高健', short: 'Boss' },
  airdrop: { x: 26, z: -24, r: 5.5, color: '#ffd166', label: '矩阵空投', short: '空投' },
};

/** 路线（同时用于 3D 虚线与 2D 小地图） */
export const ROUTES = [
  { name: '主路线', short: '主线', color: '#57c7ff', points: [[0, 62], [0, 0], [0, -42]] },
  { name: '西侧支线', short: '西支线', color: '#8f7dff', points: [[0, 24], [-40, 24], [-46, 18]] },
  { name: '东侧支线', short: '东支线', color: '#ffb067', points: [[0, 24], [40, 24], [46, 18]] },
  { name: '空投支线', short: '空投线', color: '#ffd166', points: [[0, -12], [26, -24]] },
];

/** 蓝图/补给箱：每个 110 纳米晶体 + 1 蓝图；空投额外给 1 个武器核心 */
export const CRATES = [
  { id: 'hot', x: 46, z: 18, name: '热区蓝图箱', airdrop: false, crystals: 110, blueprints: 1, weaponCores: 0 },
  { id: 'west', x: -46, z: 18, name: '西侧补给箱', airdrop: false, crystals: 110, blueprints: 1, weaponCores: 0 },
  { id: 'air', x: 26, z: -24, name: '矩阵空投', airdrop: true, crystals: 110, blueprints: 1, weaponCores: 1 },
];

/** 场地边界与 Boss 场地 */
export const ARENA = {
  halfSize: 80,
  bounds: 77,
  bossZoneMinZ: -42,
  bossHome: { x: 0, z: -59 },
  bossArena: { minX: -34, maxX: 34, minZ: -76, maxZ: -42 },
};

/** 关键场景物（3D 模型用的障碍物/掩体），同时生成碰撞盒 */
export const OBSTACLES = [
  // 主战场掩体（22 处：主干道两侧、东西支线、空投外围与边缘战线）
  { x: -16, z: 50, w: 4.2, d: 3.4, h: 2.4, color: 0x13283d },
  { x: 20, z: 50, w: 4.8, d: 3.2, h: 2.2, color: 0x17324a },
  { x: -22, z: 36, w: 4.0, d: 4.4, h: 2.4, color: 0x1c3349 },
  { x: 16, z: 34, w: 4.6, d: 3.2, h: 2.2, color: 0x13283d },
  { x: -14, z: 14, w: 3.2, d: 5.0, h: 2.6, color: 0x17324a },
  { x: 20, z: 14, w: 3.4, d: 4.8, h: 2.4, color: 0x1c3349 },
  { x: -20, z: -2, w: 4.0, d: 4.2, h: 2.4, color: 0x13283d },
  { x: 18, z: -4, w: 4.2, d: 4.0, h: 2.2, color: 0x17324a },
  { x: -14, z: -20, w: 4.2, d: 5.6, h: 2.4, color: 0x1c3349 },
  { x: -10, z: -34, w: 3.0, d: 4.4, h: 2.3, color: 0x13283d },
  { x: 11, z: -32, w: 3.4, d: 3.6, h: 2.2, color: 0x17324a },
  { x: 32, z: -12, w: 3.4, d: 5.0, h: 2.2, color: 0x1c3349 },
  { x: 40, z: -28, w: 4.6, d: 3.2, h: 2.3, color: 0x13283d },
  { x: -46, z: 44, w: 4.4, d: 4.0, h: 2.4, color: 0x17324a },
  { x: 46, z: 42, w: 4.4, d: 4.0, h: 2.4, color: 0x1c3349 },
  { x: -24, z: 16, w: 3.6, d: 3.2, h: 2.1, color: 0x13283d },
  { x: -62, z: 26, w: 3.4, d: 4.8, h: 2.3, color: 0x17324a },
  { x: -34, z: -2, w: 3.2, d: 5.6, h: 2.2, color: 0x1c3349 },
  { x: -34, z: -26, w: 4.4, d: 3.6, h: 2.4, color: 0x13283d },
  { x: 30, z: 34, w: 4.2, d: 3.2, h: 2.2, color: 0x17324a },
  { x: 62, z: 22, w: 3.4, d: 5.0, h: 2.3, color: 0x1c3349 },
  { x: 32, z: 2, w: 3.6, d: 3.6, h: 2.1, color: 0x13283d },
  // Boss 场地外缘战术掩体（4 处：供躲避横扫激光与拉扯换弹）
  { x: -23, z: -59, w: 2.8, d: 6.5, h: 2.8, color: 0x17324a },
  { x: 23, z: -59, w: 2.8, d: 6.5, h: 2.8, color: 0x1c3349 },
  { x: -7, z: -72, w: 5.2, d: 2.4, h: 2.6, color: 0x13283d },
  { x: 7, z: -72, w: 5.2, d: 2.4, h: 2.6, color: 0x17324a },
].map((o) => ({ ...o }));

/** Boss 场地四根重装高压立柱（可遮挡激光并用于引诱冲锋撞柱破防） */
export const BOSS_PILLARS = [
  { x: -12, z: -52, w: 2.6, d: 2.6, h: 5.4 },
  { x: 12, z: -52, w: 2.6, d: 2.6, h: 5.4 },
  { x: -12, z: -66, w: 2.6, d: 2.6, h: 5.4 },
  { x: 12, z: -66, w: 2.6, d: 2.6, h: 5.4 },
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
    { max: 0.35, score: 30 },
    { max: 0.75, score: 20 },
    { max: 1.30, score: 10 },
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
