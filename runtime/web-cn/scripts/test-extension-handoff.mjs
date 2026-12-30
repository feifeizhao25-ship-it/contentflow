/**
 * 浏览器助手交接包：标题、正文、话题，以及封面、配图、视频的结构化地址。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-extension-handoff.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildExtensionHandoff } from '../src/lib/extension-handoff.ts';
import { MANUAL_PLATFORMS } from '../src/lib/manual-publish.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('Extension handoff tests');

check('交接包带封面、配图和视频的地址、文件名和类型', () => {
  const payload = buildExtensionHandoff({
    origin: 'https://fenfa.ai',
    platform: 'kuaishou',
    title: '午饭别将就',
    body: '中午吃好一点',
    hashtags: ['#午饭'],
    coverUrl: 'https://cdn.example/cover.png',
    images: [{ url: 'https://cdn.example/a.jpg' }],
    videos: [{ videoUrl: 'https://cdn.example/v.mp4' }],
  });
  assert.equal(payload.platform, 'kuaishou');
  assert.equal(payload.cover?.mimeType, 'image/png');
  assert.equal(payload.images[0].filename, 'a.jpg');
  assert.equal(payload.video?.mimeType, 'video/mp4');
  assert.equal(payload.tags, '#午饭');
});

check('人工发布清单包含快手，安装页提供一键下载和中文步骤', () => {
  assert.ok(MANUAL_PLATFORMS.some((item) => item.id === 'kuaishou' && item.publishUrl.includes('cp.kuaishou.com')));
  const page = read('src/app/(main)/extension/page.tsx');
  assert.match(page, /一键下载扩展压缩包/);
  assert.match(page, /360 极速浏览器/);
  assert.match(page, /不会读取密码或平台登录信息/);
  assert.match(page, /多端燕浏览器助手/);
  assert.match(page, /一键采集本页数据回传多端燕|采集本页可见指标/);
  const relay = read('src/components/extension/ExtensionMetricsRelay.tsx');
  assert.match(relay, /\/extension\/metrics/);
  assert.match(relay, /FENFAXIA_METRICS_RETURN/);
  const list = read('src/components/publish/PublishTaskList.tsx');
  assert.match(list, /一键填入发布页/);
  assert.match(list, /buildExtensionHandoff/);
});

if (failures) { console.error(`\n${failures} 项失败`); process.exit(1); }
console.log('All extension handoff tests passed');
