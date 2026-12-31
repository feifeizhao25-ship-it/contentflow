/**
 * 国内版爆款诊断与一键复刻界面：空状态、真实接口、无假数据。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-viral-lab.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('国内版爆款诊断与一键复刻界面测试');

check('爆款实验室页展示真实工作区', () => {
  const page = read('src/app/(main)/viral-lab/page.tsx');
  assert.match(page, /ViralLabPanel/);
});

check('工作台走真实接口，空状态不放假数据', () => {
  const panel = read('src/components/viral-lab/ViralLabPanel.tsx');
  assert.match(panel, /\/viral-lab\/capabilities/);
  assert.match(panel, /\/viral-lab\/sources/);
  assert.match(panel, /\/viral-lab\/diagnose/);
  assert.match(panel, /\/viral-lab\/reports/);
  assert.match(panel, /看草稿箱/);
  assert.match(panel, /还没有诊断记录/);
  assert.match(panel, /黄金前 3 秒|前3秒钩子|前 3 秒/);
  assert.match(panel, /一键复刻并写入草稿箱/);
  assert.match(panel, /小红书图文/);
  assert.match(panel, /抖音口播/);
  assert.match(panel, /公众号长文/);
  assert.match(panel, /B站脚本/);
  assert.match(panel, /快手短文案/);
  assert.match(panel, /视频号/);
  assert.match(panel, /知乎回答/);
  assert.match(panel, /规则引擎|分析来源/);
  assert.doesNotMatch(panel, /placeholder\.com|假数据|示例报告|demo report/i);
});

check('创作页和侧栏提供高对比入口，路由受登录保护', () => {
  const studio = read('src/app/(main)/studio/page.tsx');
  const layout = read('src/components/layout/MainLayout.tsx');
  const proxy = read('src/proxy.ts');
  assert.match(studio, /\/viral-lab/);
  assert.match(studio, /爆款诊断与一键复刻/);
  assert.match(studio, /打开爆款诊断与一键复刻/);
  assert.match(layout, /\/viral-lab/);
  assert.match(proxy, /viral-lab/);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log('国内版爆款诊断与一键复刻界面测试通过');
