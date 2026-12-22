// 额外验证：把一只拾荒者放到玩家正前方，用真实鼠标射击并击杀，确认命中/伤害/经验链路。
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const PORT = '9222';
const URL = 'http://127.0.0.1:4173/?lowfx=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const target = list.find((t) => t.type === 'page') || list[0];
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); p.resolve(m.result); } }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((resolvePromise, reject) => { const i = ++id; pending.set(i, { resolve: resolvePromise, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL });
await sleep(1400);
for (let i = 0; i < 50; i += 1) {
  if (await evaluate('Boolean(window.__MATRIX_HUNT__ && document.getElementById("start-btn"))')) break;
  await sleep(200);
}
await evaluate('document.getElementById("start-btn").click()');
await sleep(600);
await evaluate('window.__MATRIX_HUNT__.player.invuln = 999999');
await evaluate('window.__MATRIX_HUNT__.debug.teleport(0, 40)');
await evaluate(`(() => {
  const h = window.__MATRIX_HUNT__;
  const idx = h.enemies.findIndex((e) => e.alive && e.type === 'scavenger');
  const e = h.enemies[idx];
  e.pos.set(0, 0, 32);
  e.speed = 0;
  e.aggro = false;
  window.__combatTestIdx = idx;
  return { idx, hp: e.hp, maxHp: e.maxHp, xp: h.player.xp, level: h.player.level, kills: h.state.kills };
})()`);
await sleep(400);

await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 512, y: 320 });
await send('Input.dispatchMouseEvent', {
  type: 'mousePressed', x: 512, y: 320, button: 'left', buttons: 1, clickCount: 1,
});
let result = null;
for (let i = 0; i < 30; i += 1) {
  await sleep(200);
  result = await evaluate(`(() => {
    const h = window.__MATRIX_HUNT__;
    const e = h.enemies[window.__combatTestIdx];
    return { alive: e.alive, hp: e.hp, xp: h.player.xp, level: h.player.level, kills: h.state.kills, pickups: h.pickups.length };
  })()`);
  if (!result.alive) break;
}
await send('Input.dispatchMouseEvent', {
  type: 'mouseReleased', x: 512, y: 320, button: 'left', buttons: 0, clickCount: 1,
});
console.log('result:', result);
console.log('errors:', errors.length ? errors : '无');
await mkdir(resolve(process.cwd(), 'shots'), { recursive: true });
await writeFile(
  resolve(process.cwd(), 'shots', 'combat-check-result.json'),
  JSON.stringify({ result, errors }, null, 2),
);
ws.close();
if (!result || result.alive) process.exitCode = 1;
