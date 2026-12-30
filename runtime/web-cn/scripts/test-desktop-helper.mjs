/**
 * 桌面矩阵助手网页入口：中文说明、交接包不含登录信息、错误提示走中文兜底。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-desktop-helper.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDesktopHelperHandoff, DESKTOP_HELPER_BRIDGE, DESKTOP_HELPER_PROTOCOL } from '../src/lib/desktop-helper-handoff.ts';
import { safeErrorText } from '../src/lib/api-error.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('Desktop helper web tests');

check('交接包带标题正文和素材地址，不含登录字段', () => {
  const payload = buildDesktopHelperHandoff({
    origin: 'https://fenfa.ai',
    platform: 'xhs',
    title: '午饭别将就',
    body: '中午吃好一点',
    hashtags: ['#午饭'],
    coverUrl: 'https://cdn.example/cover.png',
    videos: [{ videoUrl: 'https://cdn.example/v.mp4' }],
    taskId: 'task-1',
  });
  assert.equal(payload.platform, 'xhs');
  assert.equal(payload.video?.mimeType, 'video/mp4');
  assert.equal(payload.taskId, 'task-1');
  assert.equal('cookie' in payload, false);
  assert.equal(DESKTOP_HELPER_PROTOCOL, 'duoduanyan-helper://import');
  assert.match(DESKTOP_HELPER_BRIDGE, /127\.0\.0\.1:17831/);
});

check('助手中心、发布中心和说明页使用多端燕品牌，错误提示走 safeErrorText', () => {
  const page = read('src/app/(main)/desktop-helper/page.tsx');
  const publish = read('src/app/(main)/publish/page.tsx');
  const extension = read('src/app/(main)/extension/page.tsx');
  const list = read('src/components/publish/PublishTaskList.tsx');
  assert.match(page, /多端燕桌面矩阵助手 v1.0/);
  assert.match(page, /safeErrorText/);
  assert.match(page, /\/desktop-helper\/guide/);
  assert.match(page, /不会导出平台登录信息/);
  assert.match(publish, /多端燕桌面矩阵助手 v1.0/);
  assert.match(extension, /多端燕桌面矩阵助手 v1.0/);
  assert.match(list, /下载桌面助手交接包/);
  assert.match(list, /发送到桌面矩阵助手/);
  assert.match(list, /safeErrorText/);
  assert.equal(safeErrorText(new TypeError('Failed to fetch'), '没有检测到本机助手，请先启动多端燕桌面矩阵助手'), '没有检测到本机助手，请先启动多端燕桌面矩阵助手');
});

if (failures) { console.error(`\n${failures} 项失败`); process.exit(1); }
console.log('All desktop helper web tests passed');
