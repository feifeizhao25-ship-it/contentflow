/**
 * 国内版互动收件箱与团队产出看板：入口、空状态、路由保护和禁止假数据。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-inbox-board.mjs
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

console.log('互动收件箱与团队产出看板');

check('收件箱页有中文标题、筛选和真实空状态，不放假评论', () => {
  const page = read('src/app/(main)/inbox/page.tsx');
  assert.match(page, /跨平台互动收件箱/);
  assert.match(page, /inbox-empty/);
  assert.match(page, /不会展示示例评论/);
  assert.match(page, /\/inbox\/import/);
  assert.match(page, /生成回复草稿/);
  assert.match(page, /标记已回复/);
  assert.match(page, /复制回填/);
  assert.doesNotMatch(page, /示例评论列表|假评论|演示私信/);
  assert.match(page, /text-indigo-800/);
});

check('团队产出看板支持 7/30/90 天和零值空状态', () => {
  const page = read('src/app/(main)/team-board/page.tsx');
  assert.match(page, /团队产出看板/);
  assert.match(page, /近 7 天/);
  assert.match(page, /近 30 天/);
  assert.match(page, /近 90 天/);
  assert.match(page, /team-board-empty/);
  assert.match(page, /\/team\/board\?days=/);
  assert.match(page, /不会补演示数字/);
  assert.doesNotMatch(page, /模拟播放|假数据看板/);
});

check('导航、团队页和数据分析页都有清晰入口，路由受登录保护', () => {
  const nav = read('src/components/layout/MainLayout.tsx');
  const proxy = read('src/proxy.ts');
  assert.match(nav, /href="\/inbox"/);
  assert.match(nav, /href="\/team-board"/);
  assert.match(proxy, /'inbox'/);
  assert.match(proxy, /'team-board'/);
  assert.match(read('src/app/(main)/team/page.tsx'), /href="\/team-board"/);
  assert.match(read('src/app/(main)/team/page.tsx'), /href="\/inbox"/);
  assert.match(read('src/app/(main)/analytics/page.tsx'), /href="\/inbox"/);
});

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log('Inbox and team board tests passed');
