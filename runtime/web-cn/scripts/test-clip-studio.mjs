/**
 * 国内版 AI 长转短智能切片界面：空状态、真实接口、无假数据。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-clip-studio.mjs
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

console.log('国内版长转短智能切片界面测试');

check('视频工作室页展示智能切片工作区，不再跳回创作页', () => {
  const page = read('src/app/(main)/video-studio/page.tsx');
  assert.match(page, /LongToShortPanel/);
  assert.doesNotMatch(page, /redirect\('\/studio'\)/);
});

check('切片面板走真实接口，空状态不放假数据', () => {
  const panel = read('src/components/video/LongToShortPanel.tsx');
  assert.match(panel, /\/video\/clips\/capabilities/);
  assert.match(panel, /\/video\/clips/);
  assert.match(panel, /\/video\/jobs/);
  assert.match(panel, /还没有切片任务/);
  assert.match(panel, /黄金前 3 秒/);
  assert.match(panel, /转入多端发布草稿/);
  assert.match(panel, /抖音/);
  assert.match(panel, /小红书/);
  assert.match(panel, /视频号/);
  assert.match(panel, /B站/);
  assert.match(panel, /快手/);
  assert.doesNotMatch(panel, /placeholder\.com|假数据|示例成片|demo clip/i);
});

check('创作页保留短视频面板，并提供切片入口', () => {
  const studio = read('src/app/(main)/studio/page.tsx');
  assert.match(studio, /ShortVideoPanel/);
  assert.match(studio, /\/video-studio/);
  assert.match(studio, /AI 长转短智能切片/);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log('国内版长转短智能切片界面测试通过');
