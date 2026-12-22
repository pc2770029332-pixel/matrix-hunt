// 从最近一次自动化测试 JSON 生成逐项明细文档。
// 用法：node tools/make-test-detail.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();

async function readJson(rel) {
  try {
    return JSON.parse(await readFile(resolve(root, rel), 'utf8'));
  } catch {
    return null;
  }
}

const smoke = await readJson('shots/smoke/smoke-result.json');
const weapons = await readJson('shots/weapons-check-result.json');
const combat = await readJson('shots/combat-check-result.json');

function cell(value, max = 220) {
  const text = String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function resultsTable(results) {
  if (!results) return '> 尚无结果 JSON。\n';
  const rows = results.map((r, i) => `| ${i + 1} | ${cell(r.name)} | ${r.pass ? 'PASS' : 'FAIL'} | ${cell(r.detail)} |`);
  return ['| # | 检查项 | 结果 | 关键证据 |', '|---|---|---|---|', ...rows].join('\n');
}

const smokeResults = smoke?.results || [];
const weaponResults = weapons?.results || [];
const smokePass = smokeResults.filter((r) => r.pass).length;
const weaponPass = weaponResults.filter((r) => r.pass).length;

const out = `# 自动化测试结果明细

> 本文件由 \`tools/make-test-detail.mjs\` 从最近一次结果 JSON 自动生成，请勿手工改表。
> 重新生成：\`node tools/make-test-detail.mjs\`

## 1. 汇总

| 套件 | 脚本 | 通过 / 总数 | 浏览器错误 |
|---|---|---|---|
| 主冒烟套件 | \`tools/cdp-smoke.mjs\` | **${smokePass} / ${smokeResults.length}** | ${smoke ? smoke.errors.length : '无数据'} |
| 武器专项 | \`tools/cdp-weapons-check.mjs\` | **${weaponPass} / ${weaponResults.length}** | ${weapons ? weapons.errors.length : '无数据'} |
| 真实输入击杀链路 | \`tools/cdp-combat-check.mjs\` | ${combat?.result && !combat.result.alive ? '通过（目标已击杀）' : '见下方结果'} | ${combat ? combat.errors.length : '无数据'} |

- 主套件使用 \`?lowfx=1\`、1024×640；武器专项同样使用低画质以加快软件渲染。
- 各套件会清空 localStorage、关闭其他页面目标，避免软件 WebGL 多页面争抢造成帧率下降。
- 结果 JSON：\`shots/smoke/smoke-result.json\`、\`shots/weapons-check-result.json\`、\`shots/combat-check-result.json\`。

## 2. 主冒烟套件（${smokeResults.length} 项）

${resultsTable(smokeResults)}

## 3. 武器专项（${weaponResults.length} 项）

${resultsTable(weaponResults)}

## 4. 真实输入击杀结果

\`\`\`json
${JSON.stringify(combat?.result || null, null, 2)}
\`\`\`

> 真实输入链条验证：进入游戏 → 将一只拾荒者放在正前方并冻结移动 → CDP 发送鼠标移动/按下 → 轮询直到敌人死亡 → 读取经验、击杀与掉落。测试中使用无敌与调试钩子布置场景，但开火是真实鼠标事件。
`;

await writeFile(resolve(root, 'docs', '测试结果明细.md'), out, 'utf8');
console.log(`生成 docs/测试结果明细.md：冒烟 ${smokePass}/${smokeResults.length}，武器 ${weaponPass}/${weaponResults.length}`);
