// 自动化冒烟测试：通过 Chrome DevTools Protocol 驱动无头 Edge。
// 用法：先启动 Edge --remote-debugging-port=9222，再运行 node tools/cdp-smoke.mjs
// 目的：验证启动、移动、射击、基站购买、装备属性、地图、龙息弹、召回、失败、通关等流程。

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const CDP_PORT = process.env.CDP_PORT || '9222';
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:4173/?lowfx=1';
const SHOT_DIR = resolve(process.cwd(), 'shots', 'smoke');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const errors = [];

function check(name, cond, detail = '') {
  results.push({ name, pass: Boolean(cond), detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
const target = targets.find((t) => t.type === 'page' && t.url === 'about:blank')
  || targets.find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1:4173'))
  || targets.find((t) => t.type === 'page');
if (!target) throw new Error('未找到可用的页面 target');

// 关闭多余标签页，避免多个 WebGL 页面同时渲染拖慢测试
async function closeExtraPages(keepId) {
  try {
    const version = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json();
    const bws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      bws.addEventListener('open', res, { once: true });
      bws.addEventListener('error', rej, { once: true });
    });
    let bid = 0;
    const bmap = new Map();
    bws.addEventListener('message', (event) => {
      const m = JSON.parse(event.data);
      if (!m.id) return;
      const p = bmap.get(m.id);
      if (!p) return;
      bmap.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message));
      else p.resolve(m.result);
    });
    const bsend = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++bid;
      bmap.set(id, { resolve, reject });
      bws.send(JSON.stringify({ id, method, params }));
    });
    const info = await bsend('Target.getTargets');
    for (const t of info.targetInfos) {
      if (t.type === 'page' && t.targetId !== keepId) {
        try { await bsend('Target.closeTarget', { targetId: t.targetId }); } catch { /* 忽略已关闭的页面 */ }
      }
    }
    try { await bsend('Target.activateTarget', { targetId: keepId }); } catch { /* 忽略 */ }
    bws.close();
    await sleep(300);
  } catch (err) {
    console.warn('关闭额外页面失败（忽略）：', err.message);
  }
}
await closeExtraPages(target.id);

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id) {
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else p.resolve(msg.result);
    }
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    errors.push(`exception: ${d.text} ${d.exception?.description || ''}`);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    errors.push(`log: ${msg.params.entry.text}`);
  }
});

function send(method, params = {}) {
  return new Promise((resolvePromise, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve: resolvePromise, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (res.exceptionDetails) {
    throw new Error(`evaluate 失败: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ''}`);
  }
  return res.result?.value;
}

async function waitFor(expression, timeoutMs = 6000, desc = expression) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await evaluate(expression)) return true;
    } catch {
      // 页面可能还没完成跳转
    }
    await sleep(120);
  }
  check(`等待条件：${desc}`, false, `超时 ${timeoutMs}ms`);
  return false;
}

async function key(code, keyName, vk, holdMs = 80) {
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
  });
  await sleep(holdMs);
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
  });
}

async function screenshot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(resolve(SHOT_DIR, name), Buffer.from(res.data, 'base64'));
}

await mkdir(SHOT_DIR, { recursive: true });
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
// 固定测试视口，避免被真实窗口尺寸影响
await send('Emulation.setDeviceMetricsOverride', {
  width: 1024, height: 640, deviceScaleFactor: 1, mobile: false,
});
await send('Page.bringToFront');

// 打开页面并等待模块加载
await send('Page.navigate', { url: GAME_URL });
await sleep(1200);
await waitFor('Boolean(window.__MATRIX_HUNT__ && document.getElementById("start-btn"))', 8000, '游戏模块加载完成');
await screenshot('01-start.png');

check('开始界面可见', await evaluate('!document.getElementById("start-screen").classList.contains("hidden")'));
check('菜单阶段', (await evaluate('window.__MATRIX_HUNT__.state.phase')) === 'menu');
// 清掉历史存档，保证每次测试从空档案开始（评价奖励相关用例可复现）
await evaluate('localStorage.clear()');

// 点击开始
await evaluate('document.getElementById("start-btn").click()');
await sleep(900);
check('开始后进入 playing', (await evaluate('window.__MATRIX_HUNT__.state.phase')) === 'playing');
const enemyCount = await evaluate('window.__MATRIX_HUNT__.enemies.length');
check('生成 3 种普通怪 + 精英 + Boss', enemyCount === 10, `敌人数量=${enemyCount}`);
check('Boss 存在', await evaluate('Boolean(window.__MATRIX_HUNT__.boss)'));
check('普通怪类型覆盖 3 种', await evaluate('new Set(window.__MATRIX_HUNT__.enemies.filter(e=>!e.isBoss).map(e=>e.type)).size') === 3);
check('HUD 可见', await evaluate('!document.getElementById("hud").classList.contains("hidden")'));
const bountyNames = await evaluate('window.__MATRIX_HUNT__.enemies.filter((e) => e.bounty).map((e) => e.name)');
const expectedBountyNames = ['白子轩', '潘纪儒', '夜枭', '铁砧', '北辰', '矩阵裁决者', '赤牙', '追风', '黑豆', '重装机甲·零号'];
check('固定怪物专属称呼完整（10 个悬赏目标）', bountyNames.length === 10 && expectedBountyNames.every((n) => bountyNames.includes(n)), bountyNames.join('、'));

// 测试阶段给玩家无敌，避免被随机小怪打断
await evaluate('window.__MATRIX_HUNT__.player.invuln = 999999');
await screenshot('02-gameplay.png');

// 移动测试
const zBefore = await evaluate('window.__MATRIX_HUNT__.player.pos.z');
await key('KeyW', 'w', 87, 800);
const zAfter = await evaluate('window.__MATRIX_HUNT__.player.pos.z');
check('WASD 移动（W 向北）', zAfter < zBefore - 1, `z: ${zBefore.toFixed(2)} -> ${zAfter.toFixed(2)}`);

// 视角切换测试
const cameraStart = await evaluate('({ mode: window.__MATRIX_HUNT__.state.cameraMode, label: document.getElementById("camera-mode").textContent })');
await key('KeyC', 'c', 67);
await sleep(300);
const cameraChanged = await evaluate('({ mode: window.__MATRIX_HUNT__.state.cameraMode, label: document.getElementById("camera-mode").textContent })');
check('C 键切换到越肩视角', cameraStart.mode === 'follow' && cameraChanged.mode === 'shoulder' && cameraChanged.label === '越肩', JSON.stringify({ cameraStart, cameraChanged }));
await key('KeyC', 'c', 67);
await sleep(250);
check('C 键切回跟随视角', (await evaluate('window.__MATRIX_HUNT__.state.cameraMode')) === 'follow');

// 音效开关
await evaluate('document.getElementById("sound-btn").click()');
check('音效可以静音', (await evaluate('window.__MATRIX_HUNT__.audio.muted')) === true);
await evaluate('document.getElementById("sound-btn").click()');
check('音效可以恢复', (await evaluate('window.__MATRIX_HUNT__.audio.muted')) === false);

// 武器切换与 41 发弹夹测试
const weaponInit = await evaluate(`(() => {
  const p = window.__MATRIX_HUNT__.player;
  return { ammo: { ...p.weapons.ammo }, primary: p.weapons.primary, secondary: p.weapons.secondary, active: p.weapons.activeSlot };
})()`);
check('所有远程武器开局 41 发弹夹', Object.values(weaponInit.ammo).every((v) => v === 41), JSON.stringify(weaponInit.ammo));
await key('Digit2', '2', 50);
await sleep(120);
check('2 键切换副武器', (await evaluate('window.__MATRIX_HUNT__.player.weapons.activeSlot')) === 'secondary');
await key('Digit1', '1', 49);
await sleep(120);
check('1 键切换主武器', (await evaluate('window.__MATRIX_HUNT__.player.weapons.activeSlot')) === 'primary');
await key('Digit4', '4', 52);
await sleep(120);
check('4 键收枪并切换为拳击', await evaluate('window.__MATRIX_HUNT__.player.weapons.activeSlot === "melee" && window.__MATRIX_HUNT__.player.parts.weapon.visible === false'));
await key('Digit4', '4', 52);
await sleep(120);
check('再按 4 键取出上一个武器', await evaluate('window.__MATRIX_HUNT__.player.weapons.activeSlot === "primary" && window.__MATRIX_HUNT__.player.parts.weapon.visible === true'));

// 鼠标瞄准 + 左键射击测试
const pulseAmmoBefore = await evaluate('window.__MATRIX_HUNT__.player.weapons.ammo.pulse');
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 512, y: 300 });
await send('Input.dispatchMouseEvent', {
  type: 'mousePressed', x: 512, y: 300, button: 'left', buttons: 1, clickCount: 1,
});
await sleep(90);
const fireInfo = await evaluate('({ cd: window.__MATRIX_HUNT__.player.fireCooldown, bullets: window.__MATRIX_HUNT__.projectiles.filter(p=>p.owner==="player").length, ammo: window.__MATRIX_HUNT__.player.weapons.ammo.pulse })');
await send('Input.dispatchMouseEvent', {
  type: 'mouseReleased', x: 512, y: 300, button: 'left', buttons: 0, clickCount: 1,
});
check('左键开火（冷却触发 / 生成子弹）', fireInfo.cd > 0 || fireInfo.bullets > 0, JSON.stringify(fireInfo));
check('射击消耗弹夹弹药', fireInfo.ammo < pulseAmmoBefore, `${pulseAmmoBefore} -> ${fireInfo.ammo}`);

// 手动换弹测试（直接把弹夹调低到 5 发，再按 R）
await evaluate('window.__MATRIX_HUNT__.player.weapons.ammo.pulse = 5');
await key('KeyR', 'r', 82);
await sleep(120);
check('R 键开始换弹', await evaluate('window.__MATRIX_HUNT__.player.reloadTimer > 0'));
const reloaded = await waitFor('window.__MATRIX_HUNT__.player.reloadTimer <= 0 && window.__MATRIX_HUNT__.player.weapons.ammo.pulse === 41', 9000, '换弹完成并恢复到 41 发');
check('换弹完成恢复 41 发弹夹', reloaded);

// 近战拳击命中测试：把一只拾荒者放到正前方
const meleeSetup = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const e = h.enemies.find((x) => x.alive && x.type === 'scavenger');
  if (!e) return null;
  e.pos.set(0, 0, 27);
  e.speed = 0;
  const idx = h.enemies.indexOf(e);
  h.debug.teleport(0, 29.6);
  return { idx, name: e.name, hp: e.hp, maxHp: e.maxHp };
})()`);
await sleep(800);
await key('Digit4', '4', 52);
await sleep(150);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 512, y: 300 });
await send('Input.dispatchMouseEvent', {
  type: 'mousePressed', x: 512, y: 300, button: 'left', buttons: 1, clickCount: 1,
});
await sleep(260);
await send('Input.dispatchMouseEvent', {
  type: 'mouseReleased', x: 512, y: 300, button: 'left', buttons: 0, clickCount: 1,
});
await sleep(120);
const meleeInfo = meleeSetup ? await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const e = h.enemies[${meleeSetup.idx}];
  return { hp: e.hp, alive: e.alive, activeSlot: h.player.weapons.activeSlot, weaponVisible: h.player.parts.weapon.visible };
})()`) : null;
check('收枪后左键为拳击', meleeInfo && meleeInfo.activeSlot === 'melee' && meleeInfo.weaponVisible === false, JSON.stringify(meleeInfo));
check('拳击命中造成伤害', Boolean(meleeSetup && meleeInfo) && meleeInfo.hp < meleeSetup.hp, meleeSetup && meleeInfo ? `${meleeSetup.hp} -> ${meleeInfo.hp}` : '没有可用目标');
await key('Digit1', '1', 49);
await sleep(150);
check('1 键重新取出主武器', await evaluate('window.__MATRIX_HUNT__.player.weapons.activeSlot === "primary" && window.__MATRIX_HUNT__.player.parts.weapon.visible === true'));

// 蓝图箱自动开启测试
await evaluate('window.__MATRIX_HUNT__.debug.teleport(34, 15)');
await waitFor('window.__MATRIX_HUNT__.world.crates.find((x) => x.id === "hot").opened', 5000, '蓝图箱自动开启');
const crateInfo = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const c = h.world.crates.find((x) => x.id === 'hot');
  return { opened: c.opened, crystals: h.player.crystals, blueprints: h.player.blueprints };
})()`);
check('靠近蓝图箱自动开启', crateInfo.opened === true, JSON.stringify(crateInfo));
check('蓝图箱给予晶体和蓝图', crateInfo.crystals >= 80 && crateInfo.blueprints >= 1, JSON.stringify(crateInfo));

// 敌人 AI 攻击测试（临时提高生命避免测试中途死亡）
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  h.player.hp = 9999;
  h.player.invuln = 0;
  h.debug.teleport(-28, 30);
})()`);
const gotHurt = await waitFor('window.__MATRIX_HUNT__.player.hp < 9999', 12000, '敌人 AI 造成伤害');
const hurtInfo = await evaluate('({ hp: window.__MATRIX_HUNT__.player.hp, alive: window.__MATRIX_HUNT__.player.alive })');
check('敌人 AI 会追击并造成伤害', gotHurt, JSON.stringify(hurtInfo));
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  h.player.invuln = 999999;
})()`);
await sleep(150);

// 基站商店测试
await evaluate('window.__MATRIX_HUNT__.debug.addResources(2000, 6)');
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 3.6)');
await evaluate('window.__MATRIX_HUNT__.player.hp = 30');
await sleep(700);
await key('KeyE', 'e', 69);
await sleep(350);
check('靠近基站按 E 打开商店', await evaluate('!document.getElementById("shop-screen").classList.contains("hidden")'));
await screenshot('03-shop.png');

await evaluate('document.querySelector(\'button[data-part="arm"]\').click()');
await sleep(120);
await evaluate('document.querySelector(\'button[data-part="chest"]\').click()');
await sleep(120);
await evaluate('document.querySelector(\'button[data-part="leg"]\').click()');
await sleep(150);
const equipped = await evaluate('JSON.stringify(window.__MATRIX_HUNT__.player.equipment)');
check('三件外骨骼均可购买并装备', equipped === '{"arm":true,"chest":true,"leg":true}', equipped);
const stats = await evaluate('(() => { const p = window.__MATRIX_HUNT__.player; return { atk: p.atk, def: p.def, speed: p.speed, maxHp: p.maxHp, hp: p.hp }; })()');
check('装备改变属性', stats.atk === 32 && stats.def === 12 && stats.maxHp === 160 && Math.abs(stats.speed - 8.6) < 0.01, JSON.stringify(stats));

await evaluate('document.getElementById("heal-btn").click()');
await sleep(120);
const hpAfterHeal = await evaluate('window.__MATRIX_HUNT__.player.hp');
check('基站修复生效', hpAfterHeal > 30, `生命=${hpAfterHeal}`);
await key('KeyE', 'e', 69);
await sleep(250);
check('按 E 关闭商店', await evaluate('document.getElementById("shop-screen").classList.contains("hidden")'));

// 武器商店测试：解锁、升级、切换武器
await evaluate('window.__MATRIX_HUNT__.debug.addResources(0, 0, 5, 0)');
await key('KeyE', 'e', 69);
await sleep(300);
await evaluate('document.querySelector(\'#shop-tabs button[data-tab="weapons"]\').click()');
await sleep(250);
check('商店可切换武器标签页', await evaluate('document.querySelector(\'#shop-tabs button[data-tab="weapons"]\').classList.contains("active")'));
const shopWeaponBefore = await evaluate('({ crystals: window.__MATRIX_HUNT__.player.crystals, cores: window.__MATRIX_HUNT__.player.weaponCores })');
await evaluate('document.querySelector(\'button[data-action="unlock"][data-weapon="rail"]\').click()');
await sleep(250);
const railInfo = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  return { owned: h.player.weapons.owned.rail, primary: h.player.weapons.primary, crystals: h.player.crystals, cores: h.player.weaponCores };
})()`);
check('可解锁磁轨炮并自动装备主武器', railInfo.owned === true && railInfo.primary === 'rail' && railInfo.cores === shopWeaponBefore.cores - 1, JSON.stringify(railInfo));
check('解锁武器消耗 250 晶体', railInfo.crystals === shopWeaponBefore.crystals - 250, `${shopWeaponBefore.crystals} -> ${railInfo.crystals}`);
await evaluate('document.querySelector(\'button[data-action="upgrade"][data-weapon="rail"]\').click()');
await sleep(250);
check('磁轨炮可升级到 Lv.2', (await evaluate('window.__MATRIX_HUNT__.player.weapons.levels.rail')) === 2);
await evaluate('document.querySelector(\'button[data-action="unlock"][data-weapon="frost"]\').click()');
await sleep(250);
const frostInfo = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  return { owned: h.player.weapons.owned.frost, secondary: h.player.weapons.secondary, cores: h.player.weaponCores };
})()`);
check('可解锁冰霜发射器并自动装备副武器', frostInfo.owned === true && frostInfo.secondary === 'frost', JSON.stringify(frostInfo));
await key('KeyE', 'e', 69);
await sleep(250);
check('关闭武器商店', await evaluate('document.getElementById("shop-screen").classList.contains("hidden")'));

// 经验 / 升级测试：击杀拾荒者直到升到 2 级
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  let guardCount = 0;
  while (h.player.level < 2 && guardCount < 6) {
    const e = h.enemies.find((x) => x.alive && x.type === 'scavenger');
    if (!e) break;
    h.debug.damageEnemy(h.enemies.indexOf(e), 99999);
    guardCount += 1;
  }
  return { guardCount, level: h.player.level, xp: h.player.xp };
})()`);
await sleep(250);
const levelInfo = await evaluate('({ level: window.__MATRIX_HUNT__.player.level, atk: window.__MATRIX_HUNT__.player.atk, def: window.__MATRIX_HUNT__.player.def, maxHp: window.__MATRIX_HUNT__.player.maxHp, kills: window.__MATRIX_HUNT__.state.kills, pickups: window.__MATRIX_HUNT__.pickups.length })');
check('击杀获得经验并升级', levelInfo.level === 2, JSON.stringify(levelInfo));
check('升级后属性可见增长（+3 攻 / +1 防 / +20 生命上限）', levelInfo.atk === 35 && levelInfo.def === 13 && levelInfo.maxHp === 180, JSON.stringify(levelInfo));
check('击杀后产生掉落物', levelInfo.pickups > 0, `拾取物数量=${levelInfo.pickups}`);

// 击杀“掉”字与悬赏首杀测试
const bountyKill = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const e = h.enemies.find((x) => x.alive && x.bounty && !x.elite && !x.isBoss);
  if (!e) return null;
  const info = { name: e.name, claimed: h.state.bountyClaimed.size, crystals: h.player.crystals, idx: h.enemies.indexOf(e), rank: e.rank };
  h.debug.damageEnemy(info.idx, 99999);
  return info;
})()`);
await sleep(100);
const popInfo = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const el = document.getElementById('kill-pop');
  const cs = getComputedStyle(el);
  return {
    text: el.textContent,
    show: el.classList.contains('show'),
    size: cs.getPropertyValue('--pop-size').trim(),
    position: cs.position,
    pointer: cs.pointerEvents,
    left: parseFloat(cs.left),
    top: parseFloat(cs.top),
    w: window.innerWidth,
    h: window.innerHeight,
    claimed: h.state.bountyClaimed.size,
    crystals: h.player.crystals,
    duration: cs.animationDuration,
    nameClaimed: ${bountyKill ? `h.state.bountyClaimed.has(${JSON.stringify(bountyKill.name)})` : 'false'},
  };
})()`);
check('击杀固定屏幕中央弹出“掉”字', popInfo.text === '掉' && popInfo.show && popInfo.position === 'fixed' && Math.abs(popInfo.left - popInfo.w / 2) < 2 && Math.abs(popInfo.top - popInfo.h / 2) < 2, JSON.stringify(popInfo));
check('“掉”字不接收鼠标事件（不遮挡操作）', popInfo.pointer === 'none');
check('悬赏怪“掉”字按 7.5vmin / 0.45s 档位显示', popInfo.size === '7.5vmin' && popInfo.duration === '0.45s', `size=${popInfo.size}, duration=${popInfo.duration}`);
check('悬赏目标首杀被记录并发放奖励', Boolean(bountyKill) && popInfo.claimed === bountyKill.claimed + 1 && popInfo.nameClaimed && popInfo.crystals >= bountyKill.crystals + 50, JSON.stringify({ before: bountyKill?.claimed, after: popInfo.claimed, crystals: [bountyKill?.crystals, popInfo.crystals] }));

// 地图测试
await key('KeyM', 'm', 77);
await sleep(350);
check('按 M 打开全图', await evaluate('!document.getElementById("map-screen").classList.contains("hidden")'));
check('全图显示 10 个悬赏目标名册', (await evaluate('document.querySelectorAll("#bounty-list .bounty-item").length')) === 10);
check('悬赏名册标记已领取目标', (await evaluate('document.querySelectorAll("#bounty-list .bounty-item.done").length')) > 0);
await screenshot('04-map.png');
await key('KeyM', 'm', 77);
await sleep(250);
check('按 M 关闭全图', await evaluate('document.getElementById("map-screen").classList.contains("hidden")'));

// 龙息弹与冲刺测试
await key('KeyQ', 'q', 81);
await sleep(250);
const ultCd = await evaluate('window.__MATRIX_HUNT__.player.ultimateCooldown');
check('集齐三件后 Q 释放龙息弹', ultCd > 0, `冷却=${ultCd}`);
await sleep(200);
await key('Space', ' ', 32);
await sleep(200);
const dashCd = await evaluate('window.__MATRIX_HUNT__.player.dashCooldown');
check('空格触发冲刺', dashCd > 0, `冷却=${dashCd}`);

// Boss 激活与阶段测试
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, -45)');
const bossSeen = await waitFor(
  'Boolean(window.__MATRIX_HUNT__.boss && window.__MATRIX_HUNT__.boss.active && !document.getElementById("boss-bar").classList.contains("hidden"))',
  8000,
  '进入 Boss 区后 Boss 激活并显示血条',
);
check('Boss 区激活 Boss 并显示血条', bossSeen);
await evaluate('window.__MATRIX_HUNT__.boss.hp = window.__MATRIX_HUNT__.boss.maxHp * 0.55');
await waitFor('window.__MATRIX_HUNT__.boss.phase === 2', 5000, 'Boss 进入第二阶段');
check('Boss 低血量进入第二阶段', (await evaluate('window.__MATRIX_HUNT__.boss.phase')) === 2);
await evaluate('window.__MATRIX_HUNT__.boss.hp = window.__MATRIX_HUNT__.boss.maxHp * 0.2');
await waitFor('window.__MATRIX_HUNT__.boss.phase === 3', 5000, 'Boss 进入第三阶段');
check('Boss 低血量进入第三阶段', (await evaluate('window.__MATRIX_HUNT__.boss.phase')) === 3);
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 3.6)');
const bossDisengaged = await waitFor('window.__MATRIX_HUNT__.boss.active === false', 5000, 'Boss 脱战');
check('离开 Boss 区后 Boss 脱战', bossDisengaged);

// 刷怪笼测试
const spawnerCfg = await evaluate('window.__MATRIX_HUNT__.world.spawners.map((c) => ({ id: c.id, area: c.area }))');
check('存在 3 个小怪笼和 1 个精英笼', spawnerCfg.filter((c) => c.area === 'small').length === 3 && spawnerCfg.filter((c) => c.area === 'elite').length === 1, JSON.stringify(spawnerCfg));
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  h.player.invuln = 999999;
  for (const c of h.world.spawners) {
    if (!c.enemy || !c.enemy.alive) c.timer = 0.15;
  }
  h.debug.teleport(34, 10);
})()`);
const eliteSpawned = await waitFor('Boolean(window.__MATRIX_HUNT__.world.spawners.find((c) => c.area === "elite")?.enemy?.alive)', 10000, '精英刷怪笼生成怪物');
const eliteCageInfo = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const c = h.world.spawners.find((x) => x.area === 'elite');
  const e = c && c.enemy;
  return e ? { name: e.name, elite: e.elite, bounty: e.bounty, rank: e.rank, idx: h.enemies.indexOf(e) } : null;
})()`);
check('精英刷怪笼生成专属称呼精英怪（无悬赏资格）', Boolean(eliteSpawned && eliteCageInfo && eliteCageInfo.elite && eliteCageInfo.bounty === false && eliteCageInfo.name === '矩阵裁决者'), JSON.stringify(eliteCageInfo));
if (eliteCageInfo && eliteCageInfo.idx >= 0) {
  const eliteLoot = await evaluate(`(() => {
    const h = window.__MATRIX_HUNT__;
    const count = (type) => h.pickups.filter((p) => p.type === type).length;
    const before = { crystal: count('crystal'), core: count('core') };
    h.debug.damageEnemy(${eliteCageInfo.idx}, 999999);
    return { crystalDelta: count('crystal') - before.crystal, coreDelta: count('core') - before.core };
  })()`);
  await sleep(120);
  const elitePop = await evaluate(`(() => {
    const cs = getComputedStyle(document.getElementById('kill-pop'));
    return { size: cs.getPropertyValue('--pop-size').trim(), duration: cs.animationDuration };
  })()`);
  check('精英击杀使用 9vmin / 0.6s “掉”字档位', elitePop.size === '9vmin' && elitePop.duration === '0.6s', JSON.stringify(elitePop));
  check('精英击杀掉落晶体与武器核心', eliteLoot.crystalDelta > 0 && eliteLoot.coreDelta > 0, JSON.stringify(eliteLoot));
}

// 小怪刷怪笼测试（同时覆盖普通怪 6vmin / 0.35s 档位）
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  h.player.invuln = 999999;
  for (const c of h.world.spawners) {
    if (c.area === 'small' && (!c.enemy || !c.enemy.alive)) c.timer = 0.15;
  }
  h.debug.teleport(-34, 8);
})()`);
const smallSpawned = await waitFor('window.__MATRIX_HUNT__.world.spawners.some((c) => c.area === "small" && c.enemy && c.enemy.alive)', 10000, '小怪刷怪笼生成怪物');
const smallCageInfo = await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const c = h.world.spawners.find((x) => x.area === 'small' && x.enemy && x.enemy.alive);
  const e = c && c.enemy;
  return e ? { name: e.name, elite: e.elite, bounty: e.bounty, rank: e.rank, idx: h.enemies.indexOf(e) } : null;
})()`);
check('小怪刷怪笼生成称呼副本（无悬赏资格）', Boolean(smallSpawned && smallCageInfo && smallCageInfo.bounty === false && smallCageInfo.name), JSON.stringify(smallCageInfo));
if (smallCageInfo && smallCageInfo.idx >= 0) {
  await evaluate(`window.__MATRIX_HUNT__.debug.damageEnemy(${smallCageInfo.idx}, 999999)`);
  await sleep(90);
  const smallPop = await evaluate(`(() => {
    const cs = getComputedStyle(document.getElementById('kill-pop'));
    return { size: cs.getPropertyValue('--pop-size').trim(), duration: cs.animationDuration };
  })()`);
  check('普通怪击杀使用 6vmin / 0.35s “掉”字档位', smallPop.size === '6vmin' && smallPop.duration === '0.35s', JSON.stringify(smallPop));
}

// 召回测试
await evaluate('window.__MATRIX_HUNT__.player.invuln = 0');
await evaluate('window.__MATRIX_HUNT__.debug.damagePlayer(99999)');
await sleep(250);
check('首次阵亡进入召回倒计时', (await evaluate('window.__MATRIX_HUNT__.state.phase')) === 'dead');
check('消耗 1 枚召回信标', (await evaluate('window.__MATRIX_HUNT__.player.beacon')) === 0);
check('召回遮罩显示', await evaluate('!document.getElementById("death-screen").classList.contains("hidden")'));
const respawned = await waitFor('window.__MATRIX_HUNT__.state.phase === "playing"', 12000, '召回后重新进入游戏');
check('召回完成后恢复 50% 生命', respawned && (await evaluate('window.__MATRIX_HUNT__.player.hp === Math.round(window.__MATRIX_HUNT__.player.maxHp * 0.5)')));
check('召回后位于矩阵基站', await evaluate('Math.hypot(window.__MATRIX_HUNT__.player.pos.x, window.__MATRIX_HUNT__.player.pos.z - 3.6) < 0.5'));

// 失败测试
await evaluate('window.__MATRIX_HUNT__.player.invuln = 0');
await evaluate('window.__MATRIX_HUNT__.debug.damagePlayer(99999)');
await sleep(350);
check('信标耗尽后阵亡进入失败结算', (await evaluate('window.__MATRIX_HUNT__.state.phase')) === 'defeat');
check('失败遮罩显示', await evaluate('!document.getElementById("defeat-screen").classList.contains("hidden")'));

// 重新挑战
await evaluate('document.querySelector("#defeat-screen .restart-btn").click()');
await sleep(700);
check('失败后可重新挑战', (await evaluate('window.__MATRIX_HUNT__.state.phase')) === 'playing');
check('重开后信标与敌人重置', await evaluate('window.__MATRIX_HUNT__.player.beacon === 1 && window.__MATRIX_HUNT__.enemies.length === 10'));

// 通关测试：直接击杀 Boss（通过测试钩子）
await evaluate('window.__MATRIX_HUNT__.player.invuln = 999999');
await evaluate('window.__MATRIX_HUNT__.debug.damageEnemy(window.__MATRIX_HUNT__.enemies.findIndex(e => e.isBoss), 99999)');
await sleep(120);
const bossPop = await evaluate(`(() => {
  const el = document.getElementById('kill-pop');
  const cs = getComputedStyle(el);
  return { size: cs.getPropertyValue('--pop-size').trim(), duration: cs.animationDuration, text: el.textContent, show: el.classList.contains('show') };
})()`);
check('Boss 击杀弹出 13vmin / 0.9s “掉”字', bossPop.size === '13vmin' && bossPop.duration === '0.9s' && bossPop.text === '掉' && bossPop.show, JSON.stringify(bossPop));
const victory = await waitFor('window.__MATRIX_HUNT__.state.phase === "victory"', 12000, 'Boss 击败后结算');
check('击败 Boss 后进入通关结算', victory);
check('通关遮罩显示', await evaluate('!document.getElementById("victory-screen").classList.contains("hidden")'));
check('结算包含等级/装备/时间等 8 项数据', (await evaluate('document.querySelectorAll("#victory-stats .stat-cell").length')) === 8);
const ratingInfo = await evaluate(`(() => {
  const grade = document.querySelector('#victory-rating .rating-grade')?.textContent || '';
  return {
    grade,
    breakdown: document.querySelectorAll('#victory-rating .rating-breakdown span').length,
    tip: document.querySelector('#victory-rating .rating-tip')?.textContent || '',
  };
})()`);
check('结算显示 S/A/B/C 评价与三项明细', ['S', 'A', 'B', 'C'].includes(ratingInfo.grade) && ratingInfo.breakdown === 3, JSON.stringify(ratingInfo));
const metaAfterWin = await evaluate(`(() => {
  try { return JSON.parse(localStorage.getItem('matrix-hunt-v2-meta') || 'null'); } catch { return null; }
})()`);
check('评价奖励与最佳记录写入本地存档', Boolean(metaAfterWin && metaAfterWin.bestGrade && (metaAfterWin.nextCrystals > 0 || metaAfterWin.nextCores > 0)), JSON.stringify(metaAfterWin));
await screenshot('05-victory.png');

// 再次开始
const bonusCrystals = metaAfterWin?.nextCrystals || 0;
await evaluate('document.querySelector("#victory-screen .restart-btn").click()');
await sleep(700);
check('通关后可再次挑战', (await evaluate('window.__MATRIX_HUNT__.state.phase')) === 'playing');
check('下一局领取评价初始补给', bonusCrystals > 0 && (await evaluate('window.__MATRIX_HUNT__.player.crystals')) === bonusCrystals, `bonus=${bonusCrystals}, start=${await evaluate('window.__MATRIX_HUNT__.player.crystals')}`);

await sleep(300);
const icon = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
await writeFile(resolve(SHOT_DIR, '06-restart.png'), Buffer.from(icon.data, 'base64'));

const failed = results.filter((r) => !r.pass);
console.log('\n===== 汇总 =====');
console.log(`通过 ${results.length - failed.length} / ${results.length}`);
if (errors.length) {
  console.log('浏览器错误：');
  for (const e of errors) console.log(' -', e);
} else {
  console.log('浏览器错误：无');
}
await writeFile(resolve(SHOT_DIR, 'smoke-result.json'), JSON.stringify({ results, errors }, null, 2));
ws.close();
if (failed.length || errors.length) process.exitCode = 1;
