// 截取视觉设定页（concept.html）
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const PORT = process.env.CDP_PORT || '9222';
const URL = process.env.CONCEPT_URL || 'http://127.0.0.1:4173/concept.html';
const OUT = resolve(process.cwd(), 'shots', 'final-v2', '00-concept.png');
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
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL });
await sleep(3000);
const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
await writeFile(OUT, Buffer.from(shot.data, 'base64'));
console.log('saved', OUT);
console.log(errors.length ? errors.join('\n') : '浏览器错误：无');
ws.close();
