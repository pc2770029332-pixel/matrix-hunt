// 生成默认画质（全特效）下的交付截图：开始界面 / 游玩 / 商店 / 地图 / Boss / 通关 / 召回
// 用法：node tools/cdp-final-shots.mjs   （需要先用 --remote-debugging-port=9222 启动 Edge）

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const CDP_PORT = process.env.CDP_PORT || '9222';
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:4173/';
const OUT_DIR = resolve(process.cwd(), 'shots', 'final');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
const target = list.find((t) => t.type === 'page') || list[0];
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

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
    const d = msg.params.exceptionDetails;
    errors.push(d.exception?.description || d.text);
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

async function waitFor(expression, timeoutMs = 20000) {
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
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
  });
  await sleep(80);
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
  });
  await sleep(200);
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
await sleep(2000);
await waitFor('Boolean(window.__MATRIX_HUNT__ && document.getElementById("start-btn"))', 20000);
await shot('01-start.png');

await evaluate('document.getElementById("start-btn").click()');
await sleep(1500);
await evaluate('window.__MATRIX_HUNT__.player.invuln = 999999');
await waitFor('window.__MATRIX_HUNT__.state.phase === "playing"', 10000);
await sleep(800);
await shot('02-gameplay.png');

// 走到基地附近，拍一张能看清地图结构的画面
await evaluate('window.__MATRIX_HUNT__.debug.teleport(2, 20)');
await sleep(2500);
await shot('03-explore.png');

// 商店
await evaluate('window.__MATRIX_HUNT__.debug.addResources(2000, 6)');
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 3.6)');
await evaluate('window.__MATRIX_HUNT__.player.hp = 60');
await sleep(1800);
await key('KeyE', 'e', 69);
await waitFor('!document.getElementById("shop-screen").classList.contains("hidden")', 6000);
await shot('04-shop.png');

await evaluate('document.querySelector(\'button[data-part="arm"]\').click()');
await sleep(250);
await evaluate('document.querySelector(\'button[data-part="chest"]\').click()');
await sleep(250);
await evaluate('document.querySelector(\'button[data-part="leg"]\').click()');
await sleep(400);
await shot('05-shop-equipped.png');
await key('KeyE', 'e', 69);
await waitFor('document.getElementById("shop-screen").classList.contains("hidden")', 4000);
await sleep(500);

// 地图
await key('KeyM', 'm', 77);
await waitFor('!document.getElementById("map-screen").classList.contains("hidden")', 4000);
await shot('06-map.png');
await key('KeyM', 'm', 77);
await waitFor('document.getElementById("map-screen").classList.contains("hidden")', 4000);
await sleep(500);

// Boss 区
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, -43)');
await waitFor('window.__MATRIX_HUNT__.boss && window.__MATRIX_HUNT__.boss.active', 15000);
await evaluate('window.__MATRIX_HUNT__.boss.hp = window.__MATRIX_HUNT__.boss.maxHp * 0.55');
await evaluate('window.__MATRIX_HUNT__.boss.attackTimer = 0');
await evaluate('window.__MATRIX_HUNT__.boss.burstTimer = 0');
await sleep(1200);
await shot('07-boss.png');

// 击败 Boss -> 通关
await evaluate('window.__MATRIX_HUNT__.debug.damageEnemy(window.__MATRIX_HUNT__.enemies.findIndex((e) => e.isBoss), 999999)');
await waitFor('window.__MATRIX_HUNT__.state.phase === "victory"', 25000);
await sleep(500);
await shot('08-victory.png');

// 重新挑战后展示一次召回
await evaluate('document.querySelector("#victory-screen .restart-btn").click()');
await sleep(1200);
await evaluate('window.__MATRIX_HUNT__.player.invuln = 0');
await evaluate('window.__MATRIX_HUNT__.debug.damagePlayer(99999)');
await waitFor('window.__MATRIX_HUNT__.state.phase === "dead"', 6000);
await sleep(700);
await shot('09-recall.png');

console.log(errors.length ? `浏览器错误：\n${errors.join('\n')}` : '浏览器错误：无');
ws.close();
if (errors.length) process.exitCode = 1;
