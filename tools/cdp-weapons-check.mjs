// 额外验证：五把远程武器的开火、蓄力/切换/弹药路径，以及收枪拳击。
// 需要先启动游戏服务器与无头 Edge（CDP 9222）。

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const PORT = process.env.CDP_PORT || '9222';
const URL = process.env.GAME_URL || 'http://127.0.0.1:4173/?lowfx=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const target = list.find((t) => t.type === 'page') || list[0];
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

let id = 0;
const pending = new Map();
const errors = [];
const results = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) {
    const p = pending.get(m.id);
    if (p) {
      pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message));
      else p.resolve(m.result);
    }
  } else if (m.method === 'Runtime.exceptionThrown') {
    errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id;
  pending.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const waitFor = async (expression, timeout = 4000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return true;
    await sleep(100);
  }
  return false;
};
const key = async (code, keyName, vk) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(70);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(160);
};
const mouseMove = () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 512, y: 300 });
const mouseDown = () => send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 512, y: 300, button: 'left', buttons: 1, clickCount: 1 });
const mouseUp = () => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 512, y: 300, button: 'left', buttons: 0, clickCount: 1 });
const check = (name, ok, detail = '') => {
  results.push({ name, pass: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

async function fireAuto(weaponId) {
  const before = await evaluate(`window.__MATRIX_HUNT__.player.weapons.ammo.${weaponId}`);
  await mouseMove();
  await mouseDown();
  const changed = await waitFor(`window.__MATRIX_HUNT__.player.weapons.ammo.${weaponId} < ${before}`, 3000);
  const after = await evaluate(`window.__MATRIX_HUNT__.player.weapons.ammo.${weaponId}`);
  await mouseUp();
  await sleep(150);
  return { changed, before, after };
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL });
await sleep(1500);
await waitFor('Boolean(window.__MATRIX_HUNT__ && document.getElementById("start-btn"))', 8000);
await evaluate('localStorage.clear()');
await evaluate('document.getElementById("start-btn").click()');
await sleep(600);
await evaluate('window.__MATRIX_HUNT__.player.invuln = 999999');
await evaluate('window.__MATRIX_HUNT__.debug.addResources(5000, 0, 12, 0)');
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 3.6)');
await sleep(400);
await key('KeyE', 'e', 69);
await sleep(250);
await evaluate('document.querySelector(\'#shop-tabs button[data-tab="weapons"]\').click()');
await sleep(200);
for (const w of ['rail', 'shotgun', 'frost']) {
  await evaluate(`document.querySelector('button[data-action="unlock"][data-weapon="${w}"]')?.click()`);
  await sleep(220);
}
await key('KeyE', 'e', 69);
await sleep(250);
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 50)');
await sleep(800);

const owned = await evaluate('({ ...window.__MATRIX_HUNT__.player.weapons.owned })');
check('五把远程武器全部解锁', Object.values(owned).every(Boolean), JSON.stringify(owned));

// 主武器：脉冲步枪
await evaluate('window.__MATRIX_HUNT__.debug.equipWeapon("pulse")');
await sleep(200);
const pulse = await fireAuto('pulse');
check('脉冲步枪可连射并消耗弹药', pulse.changed && pulse.after < pulse.before, JSON.stringify(pulse));

// 主武器：磁轨炮（按住蓄力、松开射击）
await evaluate('window.__MATRIX_HUNT__.debug.equipWeapon("rail")');
await sleep(200);
const railBefore = await evaluate('window.__MATRIX_HUNT__.player.weapons.ammo.rail');
await mouseMove();
await mouseDown();
await sleep(500);
const chargeInfo = await evaluate('({ charging: window.__MATRIX_HUNT__.player.charging, charge: window.__MATRIX_HUNT__.player.chargeTime })');
await mouseUp();
await waitFor(`window.__MATRIX_HUNT__.player.weapons.ammo.rail < ${railBefore}`, 3000);
const railAfter = await evaluate('window.__MATRIX_HUNT__.player.weapons.ammo.rail');
check('磁轨炮按住时进入蓄力', chargeInfo.charging === true && chargeInfo.charge > 0, JSON.stringify(chargeInfo));
check('磁轨炮松开后发射并消耗弹药', railAfter < railBefore, `${railBefore} -> ${railAfter}`);

// 主武器：等离子霰弹
await evaluate('window.__MATRIX_HUNT__.debug.equipWeapon("shotgun")');
await sleep(200);
const shotgun = await fireAuto('shotgun');
check('等离子霰弹可发射并消耗弹药', shotgun.changed && shotgun.after < shotgun.before, JSON.stringify(shotgun));

// 副武器：追踪手枪 + 冰霜发射器
await evaluate('window.__MATRIX_HUNT__.debug.equipWeapon("tracker")');
await evaluate('window.__MATRIX_HUNT__.debug.switchWeapon("secondary")');
await sleep(200);
const tracker = await fireAuto('tracker');
check('追踪手枪可发射并消耗弹药', tracker.changed && tracker.after < tracker.before, JSON.stringify(tracker));
await evaluate('window.__MATRIX_HUNT__.debug.equipWeapon("frost")');
await sleep(200);
const frost = await fireAuto('frost');
check('冰霜发射器可发射并消耗弹药', frost.changed && frost.after < frost.before, JSON.stringify(frost));

// 收枪拳击状态
await evaluate('window.__MATRIX_HUNT__.debug.switchWeapon("melee")');
await sleep(200);
check('4 键收枪后攻击切换为近战', await evaluate('window.__MATRIX_HUNT__.player.weapons.activeSlot === "melee" && window.__MATRIX_HUNT__.player.parts.weapon.visible === false'));

console.log('\n汇总:', results.filter((r) => r.pass).length, '/', results.length);
console.log('浏览器错误:', errors.length ? errors : '无');
await mkdir(resolve(process.cwd(), 'shots'), { recursive: true });
await writeFile(
  resolve(process.cwd(), 'shots', 'weapons-check-result.json'),
  JSON.stringify({ results, errors }, null, 2),
);
ws.close();
if (results.some((r) => !r.pass) || errors.length) process.exitCode = 1;
