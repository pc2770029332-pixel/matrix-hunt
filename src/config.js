// ============================================================
// 《矩阵追猎：零号协议》—— 数值与关卡配置
// 课程项目一「游戏设计与开发」的单关卡 3D 可玩原型
// 所有数值集中在文件内，方便按 PPT 的「数值系统」要求查看与调整。
// ============================================================

export const GAME_TITLE = '矩阵追猎：零号协议';

/** 故事链：起因 → 发展 → 转折 → 结局（对应 PPT 第 6 页「设计文档」） */
export const STORY = {
  subtitle: '单关卡 · 3D 可玩 · 严格对照《三项综合大作业》游戏板块',
  intro: [
    ['起因', '智慧能源实验基地的「矩阵核心」失控，动力外骨骼「零号」劫持了能源，回收小队失联。'],
    ['发展', '回收员岚携带一枚召回信标进入禁区，沿途搜集纳米晶体与外骨骼蓝图，追查核心下落。'],
    ['转折', '零号与矩阵核心融合，普通武器难以击穿装甲；只有集齐臂甲、胸甲、腿甲三件外骨骼，才能解锁「龙息弹」。'],
    ['结局', '击败重装机甲并回收核心，禁区恢复供电。每一次重试都可以选择不同路线与装备顺序。'],
  ],
  ending: '矩阵核心回收成功。重装机甲「零号」停止运转，禁区重新接入电网。',
};

/** 玩家基础属性；升级与装备会在基础值上叠加 */
export const PLAYER_BASE = { maxHp: 120, atk: 20, def: 4, speed: 6.2 };

/** 升级成长：每升一级的增量；升到下一级所需经验 = xpBase + (level-1)*xpStep */
export const LEVEL = { hp: 20, atk: 3, def: 1, xpBase: 60, xpStep: 30 };

/** 战斗与操作参数 */
export const COMBAT = {
  basicCooldown: 0.28,       // 普攻冷却（秒）
  projectileSpeed: 40,        // 普攻弹速
  projectileLife: 1.5,        // 普攻弹寿命（秒）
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
};

/** 三件外骨骼：每件 120 纳米晶体 + 1 张蓝图；对应 PPT「至少 3 件可获取或可穿戴装备」 */
export const EQUIPMENT = {
  arm: {
    name: '外骨骼臂甲', short: '臂甲', cost: 120,
    desc: '攻击 +12；普攻附带击退（重拳模块）。',
    stat: '攻击 +12 · 普攻击退',
    color: 0xffa63d,
  },
  chest: {
    name: '外骨骼胸甲', short: '胸甲', cost: 120,
    desc: '防御 +8、生命上限 +40（满载模块）。',
    stat: '防御 +8 · 生命上限 +40',
    color: 0x57c7ff,
  },
  leg: {
    name: '外骨骼腿甲', short: '腿甲', cost: 120,
    desc: '速度 +2.4；冲刺更快、冷却更短（突刺模块）。',
    stat: '速度 +2.4 · 冲刺强化',
    color: 0x7dffb2,
    speed: 2.4,
    dashSpeed: 23,
    dashCooldown: 1.6,
  },
};

/**
 * 敌人配置（3 种普通怪 + 1 个 Boss）。
 * 说明：至少 3 种普通怪、1 个 Boss，并记录生命/攻击/防御/速度等属性。
 */
export const ENEMY_TYPES = {
  scavenger: {
    name: '拾荒者', hp: 42, atk: 9, def: 1, speed: 3.4,
    radius: 0.75, attackRange: 2.2, attackCooldown: 1.35,
    aggroRange: 24, xp: 30, crystals: 40, height: 2.2, color: 0x9c6b4a,
    behavior: '近战追击：靠近后挥击。',
  },
  guard: {
    name: '矩阵守卫', hp: 66, atk: 8, def: 2, speed: 2.4,
    radius: 0.85, attackRange: 18, attackCooldown: 2.0,
    aggroRange: 28, xp: 40, crystals: 55, height: 2.5, color: 0x7d6bff,
    ranged: true, preferredRange: 9.5, projectileSpeed: 15,
    behavior: '远程压制：保持约 9 格距离并发射能量弹。',
  },
  hound: {
    name: '猎犬', hp: 48, atk: 11, def: 1, speed: 4.5,
    radius: 0.8, attackRange: 2.1, attackCooldown: 1.1,
    aggroRange: 26, xp: 35, crystals: 45, height: 1.4, color: 0xc94b4b,
    dasher: true, dashMultiplier: 3.0,
    behavior: '高速突进：周期性冲刺接近玩家。',
  },
  boss: {
    name: '重装机甲·零号', hp: 620, atk: 20, def: 6, speed: 2.6,
    radius: 2.2, attackRange: 8.5, attackCooldown: 2.7,
    aggroRange: 30, xp: 200, crystals: 250, height: 6.2, color: 0xff4d6d,
    behavior: '三阶段 Boss：震荡范围攻击 + 扇形/环形弹幕。',
  },
};

/** 关卡出生点：入口 → 主路线 → 东西支线 → 北侧 Boss 区 */
export const SPAWNS = [
  { type: 'scavenger', x: 8, z: 36 },
  { type: 'scavenger', x: -8, z: 26 },
  { type: 'scavenger', x: 5, z: 14 },
  { type: 'guard', x: 10, z: 4 },
  { type: 'guard', x: -30, z: 18 },
  { type: 'hound', x: -28, z: 30 },
  { type: 'hound', x: -36, z: 9 },
  { type: 'hound', x: 24, z: 20 },
  { type: 'guard', x: 34, z: 10, elite: true },
  { type: 'boss', x: 0, z: -48 },
];

/** 地图区域（同时用于 3D 地面标记与 2D 小地图） */
export const ZONES = {
  entrance: { x: 0, z: 48, r: 6, color: '#3ddc97', label: '入口 · 部署点', short: '入口' },
  base: { x: 0, z: 0, r: 5.5, color: '#57c7ff', label: '矩阵基站', short: '基站' },
  hot: { x: 34, z: 10, r: 10, color: '#ff8a3d', label: '战斗热区 · 高风险', short: '热区' },
  side: { x: -34, z: 10, r: 8, color: '#8f7dff', label: '西侧支线 · 蓝图箱', short: '支线' },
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

/** 蓝图补给箱：每个 80 晶体 + 1 蓝图；精英守卫也会掉落蓝图 */
export const CRATES = [
  { id: 'hot', x: 34, z: 15, name: '热区蓝图箱', airdrop: false, crystals: 80, blueprints: 1 },
  { id: 'west', x: -34, z: 15, name: '西侧补给箱', airdrop: false, crystals: 80, blueprints: 1 },
  { id: 'air', x: 18, z: -22, name: '矩阵空投', airdrop: true, crystals: 80, blueprints: 1 },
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
  { x: -18, z: 34, w: 4, d: 4, h: 2.4 },
  { x: 18, z: 38, w: 5, d: 3, h: 2.2 },
  { x: -16, z: 8, w: 3, d: 5, h: 2.6 },
  { x: 14, z: -2, w: 4, d: 4, h: 2.2 },
  { x: -12, z: -22, w: 4, d: 6, h: 2.4 },
  { x: 26, z: -12, w: 3, d: 5, h: 2.2 },
  { x: -36, z: 36, w: 4, d: 4, h: 2.4 },
  { x: 38, z: 28, w: 4, d: 4, h: 2.4 },
].map((o) => ({ ...o, color: 0x13283d }));

/** Boss 场地四根立柱 */
export const BOSS_PILLARS = [
  { x: -16, z: -40, w: 2.2, d: 2.2, h: 4.6 },
  { x: 16, z: -40, w: 2.2, d: 2.2, h: 4.6 },
  { x: -16, z: -56, w: 2.2, d: 2.2, h: 4.6 },
  { x: 16, z: -56, w: 2.2, d: 2.2, h: 4.6 },
].map((o) => ({ ...o, color: 0x3a1c2a }));
