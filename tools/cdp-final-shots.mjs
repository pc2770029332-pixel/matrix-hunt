// 生成 v2 默认画质交付截图：开始 / 跟随 / 越肩 / 刷怪笼 / 击杀“掉” / 商店 / 全图悬赏 / Boss / 评价 / 召回
// 用法：node tools/cdp-final-shots.mjs
// 需要先启动游戏服务器与无头 Edge（CDP 9222）。可用 GAME_URL 覆盖地址（例如 ?lowfx=1 快速预览）。

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const CDP_PORT = process.env.CDP_PORT || '9222';
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:4173/';
const OUT_DIR = resolve(process.cwd(), 'shots', process.env.SHOT_SUBDIR || 'final-v2');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
const target = list.find((t) => t.type === 'page') || list[0];
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

let nextId = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id) {
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    }
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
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
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
  return res.result?.value;
}
async function waitFor(expression, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await evaluate(expression)) return true;
    } catch { /* 页面可能正在跳转 */ }
    await sleep(200);
  }
  console.warn('等待超时:', expression);
  return false;
}
async function key(code, keyName, vk) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(100);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(250);
}
async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(resolve(OUT_DIR, name), Buffer.from(res.data, 'base64'));
  console.log('截图:', name);
}

await mkdir(OUT_DIR, { recursive: true });
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.bringToFront');
await send('Page.navigate', { url: GAME_URL });
await sleep(1800);
await waitFor('Boolean(window.__MATRIX_HUNT__ && document.getElementById("start-btn"))', 20000);
await evaluate('localStorage.clear()');
await send('Page.reload');
await sleep(1800);
await waitFor('Boolean(window.__MATRIX_HUNT__ && document.getElementById("start-btn"))', 20000);
await shot('01-start.png');

await evaluate('document.getElementById("start-btn").click()');
await sleep(1400);
await evaluate('window.__MATRIX_HUNT__.player.invuln = 999999');
await waitFor('window.__MATRIX_HUNT__.state.phase === "playing"', 12000);
await sleep(900);
await shot('02-gameplay.png');

await key('KeyC', 'c', 67);
await sleep(700);
await shot('03-shoulder.png');
await key('KeyC', 'c', 67);
await sleep(500);

// 西侧小怪刷怪区：强制刷新一次，拍到刷怪笼与专属称呼
await evaluate('window.__MATRIX_HUNT__.debug.teleport(-34, 8)');
await sleep(1300);
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  for (const c of h.world.spawners) {
    if (c.area === 'small' && (!c.enemy || !c.enemy.alive)) c.timer = 0.1;
  }
})()`);
await waitFor('window.__MATRIX_HUNT__.world.spawners.some((c) => c.area === "small" && c.enemy && c.enemy.alive)', 12000);
await sleep(900);
await shot('04-spawner.png');

// 击杀反馈“掉”
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const e = h.enemies.find((x) => x.alive && x.bounty && !x.isBoss && !x.elite) || h.enemies.find((x) => x.alive && !x.isBoss);
  if (!e) return null;
  h.debug.damageEnemy(h.enemies.indexOf(e), 99999);
  return e.name;
})()`);
await sleep(80);
await shot('05-kill-pop.png');

// 基地商店：外骨骼 + 武器
await evaluate('window.__MATRIX_HUNT__.debug.addResources(3000, 6, 6, 0)');
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 3.6)');
await evaluate('window.__MATRIX_HUNT__.player.hp = 60');
await sleep(1400);
await key('KeyE', 'e', 69);
await waitFor('!document.getElementById("shop-screen").classList.contains("hidden")', 6000);
await shot('06-shop-gear.png');
for (const part of ['arm', 'chest', 'leg']) {
  await evaluate(`document.querySelector('button[data-part="${part}"]')?.click()`);
  await sleep(180);
}
await evaluate('document.querySelector(\'#shop-tabs button[data-tab="weapons"]\').click()');
await sleep(300);
for (const w of ['rail', 'shotgun', 'frost']) {
  await evaluate(`document.querySelector('button[data-action="unlock"][data-weapon="${w}"]')?.click()`);
  await sleep(220);
}
await evaluate('document.querySelector(\'button[data-action="upgrade"][data-weapon="rail"]\')?.click()');
await sleep(300);
await shot('07-shop-weapons.png');
await key('KeyE', 'e', 69);
await waitFor('document.getElementById("shop-screen").classList.contains("hidden")', 4000);
await sleep(500);

// 全图与悬赏名册
await key('KeyM', 'm', 77);
await waitFor('!document.getElementById("map-screen").classList.contains("hidden")', 4000);
await shot('08-map-bounty.png');
await key('KeyM', 'm', 77);
await waitFor('document.getElementById("map-screen").classList.contains("hidden")', 4000);
await sleep(500);

// Boss 第二阶段
await evaluate('window.__MATRIX_HUNT__.debug.equipWeapon("rail")');
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, -43)');
await waitFor('window.__MATRIX_HUNT__.boss && window.__MATRIX_HUNT__.boss.active', 20000);
await evaluate('window.__MATRIX_HUNT__.boss.hp = window.__MATRIX_HUNT__.boss.maxHp * 0.55');
await evaluate('window.__MATRIX_HUNT__.boss.attackTimer = 0');
await evaluate('window.__MATRIX_HUNT__.boss.burstTimer = 0');
await sleep(1200);
await shot('09-boss.png');

// 通关与评价
await evaluate('window.__MATRIX_HUNT__.debug.damageEnemy(window.__MATRIX_HUNT__.enemies.findIndex((e) => e.isBoss), 999999)');
await waitFor('window.__MATRIX_HUNT__.state.phase === "victory"', 30000);
await sleep(600);
await shot('10-victory.png');

// 再次开始后展示召回倒计时
await evaluate('document.querySelector("#victory-screen .restart-btn").click()');
await sleep(1200);
await evaluate('window.__MATRIX_HUNT__.player.invuln = 0');
await evaluate('window.__MATRIX_HUNT__.debug.damagePlayer(99999)');
await waitFor('window.__MATRIX_HUNT__.state.phase === "dead"', 8000);
await sleep(700);
await shot('11-recall.png');

console.log(errors.length ? `浏览器错误：\n${errors.join('\n')}` : '浏览器错误：无');
ws.close();
if (errors.length) process.exitCode = 1;
